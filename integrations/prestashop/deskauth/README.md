# deskauth (PrestaShop module)

JSON login/register for **EDAMI Desk**. Matches Desk defaults:

- `POST /module/deskauth/login`
- `POST /module/deskauth/register`

## Install (next week)

1. Zip the **`deskauth`** folder (the folder itself must be named `deskauth` at the root of the zip).
2. In back office: **Módulos → Gestor de módulos → Subir un módulo**.
3. Install / enable **EDAMI Desk Auth**.
4. Open module config:
   - Set **API key** to the same value as the PrestaShop **webservice key**.
5. Note the login/register URLs shown on the config page (friendly URLs may differ slightly).

## Desk env

```env
PRESTASHOP_BASE_URL=https://YOUR-SHOP
PRESTASHOP_WEBSERVICE_KEY=same-as-module-api-key
PRESTASHOP_MEMBER_GROUP_IDS=<numeric id of EDAMI group>
PRESTASHOP_AUTH_LOGIN_PATH=/module/deskauth/login
PRESTASHOP_AUTH_REGISTER_PATH=/module/deskauth/register
```

## Contract

**Request**

```json
{ "email": "user@example.com", "password": "password1" }
```

Auth: `Authorization: Bearer <API_KEY>` or HTTP Basic with API key as username.

**Success (200)**

```json
{
  "customer_id": 123,
  "email": "user@example.com",
  "group_ids": [3, 1]
}
```

**Errors**

- 401 login failure / bad API key  
- 409 email already registered  
- 400 validation  
- 503 module API key not configured  

Register creates a shop customer with firstname `EDAMI` / lastname `Member` (Desk only sends email + password).

## Make the zip

From this directory’s parent:

```bash
cd integrations/prestashop
zip -r deskauth.zip deskauth -x '*/.DS_Store' -x '*README.md'
```
