import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import {
  getAuthMe,
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthMe,
} from "../lib/api";
import { getSfxPrefs, setSfxEnabled, unlockAudio } from "../lib/sfx/soundBus";

export function AccountPage() {
  const t = useT();
  const [me, setMe] = useState<AuthMe | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundsOn, setSoundsOn] = useState(() => getSfxPrefs().enabled);

  useEffect(() => {
    let live = true;
    getAuthMe()
      .then((row) => {
        if (live) setMe(row);
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  async function submit(mode: "login" | "register") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next =
        mode === "register"
          ? await registerAccount(email.trim(), password)
          : await loginAccount(email.trim(), password);
      setMe(next);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    await submit("login");
  }

  async function onLogout() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setMe(await logoutAccount());
      setEmail("");
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="hint">{t("common.loading")}</p>
      </div>
    );
  }

  const signedIn = Boolean(me?.authenticated);
  const tier = me?.tier ?? (signedIn ? "registered" : "guest");
  const tierLabel =
    tier === "member"
      ? t("account.tierMember")
      : tier === "registered"
        ? t("account.tierRegistered")
        : t("account.tierGuest");
  const lead =
    tier === "member"
      ? t("account.leadMember")
      : signedIn
        ? t("account.leadSignedIn")
        : t("account.leadGuest");

  return (
    <div className="page account-page">
      <header className="topbar">
        <div>
          <Link className="back" to="/">
            {t("common.backHome")}
          </Link>
          <p className="brand">{t("account.title")}</p>
          <h1>{signedIn ? me?.email : t("nav.guest")}</h1>
          <p className="lede">{lead}</p>
          <p className="hint">
            {t("account.tierLabel")}: <strong>{tierLabel}</strong>
            {me?.limits
              ? ` · ${t("account.limitsHint", {
                  cards: me.limits.personal_cards,
                  imports: me.limits.imports_per_day,
                })}`
              : null}
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <section className="account-prefs">
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={soundsOn}
            onChange={(event) => {
              unlockAudio();
              const next = setSfxEnabled(event.target.checked);
              setSoundsOn(next.enabled);
            }}
          />
          <span>
            {t("account.sounds")}
            <span className="hint">{t("account.soundsHint")}</span>
          </span>
        </label>
      </section>

      {signedIn ? (
        <div className="actions">
          <button type="button" className="ghost" disabled={busy} onClick={() => void onLogout()}>
            {t("account.signOut")}
          </button>
        </div>
      ) : (
        <form className="account-form" onSubmit={(e) => void onLogin(e)}>
          <label>
            {t("account.email")}
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            {t("account.password")}
            <input
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span className="hint">{t("account.passwordHint")}</span>
          </label>
          <div className="actions">
            <button type="submit" disabled={busy}>
              {busy ? t("account.signingIn") : t("account.signIn")}
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={() => void submit("register")}
            >
              {busy ? t("account.creating") : t("account.create")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
