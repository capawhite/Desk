"""PrestaShop credential + customer-group bridge.

When PRESTASHOP_BASE_URL is unset, Desk falls back to local bcrypt accounts.
Password verification uses a thin custom JSON endpoint on the shop (webservice
keys alone cannot check passwords). Group membership is read via webservice
or returned by the auth endpoint.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Callable, Optional

import httpx

from app import config

log = logging.getLogger("grc.prestashop")

# Test / local override: set to a callable returning PrestaShopCustomer or raising.
_authenticate_override: Optional[Callable[[str, str], "PrestaShopCustomer"]] = None
_register_override: Optional[Callable[[str, str], "PrestaShopCustomer"]] = None
_groups_override: Optional[Callable[[str], set[int]]] = None


@dataclass(frozen=True)
class PrestaShopCustomer:
    customer_id: str
    email: str
    group_ids: set[int]


class PrestaShopError(Exception):
    """Shop unreachable or misconfigured (fail closed for login)."""


class PrestaShopAuthError(Exception):
    """Invalid credentials or registration rejected by the shop."""


def configured() -> bool:
    return bool(config.PRESTASHOP_BASE_URL)


def set_authenticate_override(
    fn: Optional[Callable[[str, str], PrestaShopCustomer]],
) -> None:
    global _authenticate_override
    _authenticate_override = fn


def set_register_override(
    fn: Optional[Callable[[str, str], PrestaShopCustomer]],
) -> None:
    global _register_override
    _register_override = fn


def set_groups_override(fn: Optional[Callable[[str], set[int]]]) -> None:
    global _groups_override
    _groups_override = fn


def clear_overrides() -> None:
    set_authenticate_override(None)
    set_register_override(None)
    set_groups_override(None)


def _parse_group_ids(raw: Any) -> set[int]:
    out: set[int] = set()
    if raw is None:
        return out
    if isinstance(raw, (list, tuple, set)):
        for item in raw:
            try:
                out.add(int(item))
            except (TypeError, ValueError):
                continue
        return out
    if isinstance(raw, dict):
        # PrestaShop webservice often nests associations
        for key in ("group", "groups", "id"):
            if key in raw:
                return _parse_group_ids(raw[key])
        return out
    if isinstance(raw, (int, float)):
        return {int(raw)}
    if isinstance(raw, str):
        for part in raw.replace(";", ",").split(","):
            part = part.strip()
            if not part:
                continue
            try:
                out.add(int(part))
            except ValueError:
                continue
    return out


def _customer_from_payload(data: dict[str, Any]) -> PrestaShopCustomer:
    customer_id = data.get("customer_id") or data.get("id") or data.get("id_customer")
    email = (data.get("email") or "").strip().lower()
    if customer_id is None or not email:
        raise PrestaShopError("auth response missing customer_id/email")
    groups = _parse_group_ids(
        data.get("group_ids")
        or data.get("groups")
        or data.get("id_default_group")
        or data.get("id_group")
    )
    return PrestaShopCustomer(
        customer_id=str(customer_id),
        email=email,
        group_ids=groups,
    )


def _auth_headers() -> dict[str, str]:
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if config.PRESTASHOP_WEBSERVICE_KEY:
        headers["Authorization"] = f"Bearer {config.PRESTASHOP_WEBSERVICE_KEY}"
    return headers


def _post_auth(path: str, email: str, password: str) -> PrestaShopCustomer:
    if not configured():
        raise PrestaShopError("PrestaShop is not configured")
    url = f"{config.PRESTASHOP_BASE_URL}{path}"
    try:
        with httpx.Client(timeout=config.PRESTASHOP_TIMEOUT_S) as client:
            resp = client.post(
                url,
                json={"email": email, "password": password},
                headers=_auth_headers(),
                auth=(config.PRESTASHOP_WEBSERVICE_KEY, "")
                if config.PRESTASHOP_WEBSERVICE_KEY
                else None,
            )
    except httpx.HTTPError as exc:
        log.warning("prestashop auth transport error: %s", exc)
        raise PrestaShopError("shop unreachable") from exc

    if resp.status_code in (401, 403, 404):
        raise PrestaShopAuthError("invalid credentials")
    if resp.status_code >= 500:
        raise PrestaShopError(f"shop error {resp.status_code}")
    if resp.status_code >= 400:
        # Registration conflicts, validation, etc.
        detail = ""
        try:
            payload = resp.json()
            detail = str(payload.get("error") or payload.get("message") or "")
        except Exception:
            detail = (resp.text or "")[:200]
        raise PrestaShopAuthError(detail or f"rejected ({resp.status_code})")

    try:
        payload = resp.json()
    except Exception as exc:
        raise PrestaShopError("invalid auth JSON") from exc
    if isinstance(payload, dict) and "customer" in payload and isinstance(payload["customer"], dict):
        payload = payload["customer"]
    if not isinstance(payload, dict):
        raise PrestaShopError("unexpected auth payload")
    return _customer_from_payload(payload)


def authenticate(email: str, password: str) -> PrestaShopCustomer:
    if _authenticate_override is not None:
        return _authenticate_override(email, password)
    return _post_auth(config.PRESTASHOP_AUTH_LOGIN_PATH, email, password)


def register(email: str, password: str) -> PrestaShopCustomer:
    if _register_override is not None:
        return _register_override(email, password)
    return _post_auth(config.PRESTASHOP_AUTH_REGISTER_PATH, email, password)


def customer_groups(customer_id: str) -> set[int]:
    """Fetch group ids for a customer (webservice).

    Raises PrestaShopError when groups cannot be fetched so callers can keep a
    cached membership snapshot instead of treating "unavailable" as empty.
    """
    if _groups_override is not None:
        return _groups_override(customer_id)
    if not configured() or not config.PRESTASHOP_WEBSERVICE_KEY:
        raise PrestaShopError("groups unavailable")
    url = f"{config.PRESTASHOP_BASE_URL}/api/customers/{customer_id}"
    try:
        with httpx.Client(timeout=config.PRESTASHOP_TIMEOUT_S) as client:
            resp = client.get(
                url,
                params={"display": "full", "output_format": "JSON"},
                auth=(config.PRESTASHOP_WEBSERVICE_KEY, ""),
                headers={"Accept": "application/json"},
            )
    except httpx.HTTPError as exc:
        log.warning("prestashop groups transport error: %s", exc)
        raise PrestaShopError("shop unreachable") from exc
    if resp.status_code >= 400:
        raise PrestaShopError(f"groups fetch failed ({resp.status_code})")
    try:
        payload = resp.json()
    except Exception as exc:
        raise PrestaShopError("invalid groups JSON") from exc
    customer = payload.get("customer") if isinstance(payload, dict) else None
    if isinstance(customer, list) and customer:
        customer = customer[0]
    if not isinstance(customer, dict):
        customer = payload if isinstance(payload, dict) else {}
    associations = customer.get("associations") if isinstance(customer, dict) else {}
    groups_raw = None
    if isinstance(associations, dict):
        groups_raw = associations.get("groups") or associations.get("group")
    if groups_raw is None and isinstance(customer, dict):
        groups_raw = customer.get("id_default_group") or customer.get("group_ids")
    return _parse_group_ids(groups_raw)
