import React from "react";

type AuthMode = "signin" | "signup" | "verify" | "forgot" | "reset";

type AuthPanelProps = {
  apiBase: string;
  googleUrl: string;
  onAuthenticated: () => void;
};

type ApiError = { code?: string; message?: string };
type AuthFailure = Error & { code?: string; status?: number; requestId?: string };

export function AuthPanel({ apiBase, googleUrl, onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = React.useState<AuthMode>("signin");
  const [email, setEmail] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [token, setToken] = React.useState("");
  const [ageConfirmed, setAgeConfirmed] = React.useState(false);
  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [privacyAccepted, setPrivacyAccepted] = React.useState(false);
  const [emailEnabled, setEmailEnabled] = React.useState(false);
  const [autoVerifyLink, setAutoVerifyLink] = React.useState(false);
  const autoVerificationAttempted = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");

  React.useEffect(() => {
    if (!apiBase) return;
    let active = true;
    fetch(apiBase + "/api/auth/capabilities", { credentials: "include", cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(payload => {
        if (active) setEmailEnabled(payload?.ok === true && payload?.data?.emailPasswordEnabled === true);
      })
      .catch(() => { if (active) setEmailEnabled(false); });
    const rawHash = window.location.hash || "";
    if (rawHash.startsWith("#/verify-email") || rawHash.startsWith("#/reset-password")) {
      try {
        const route = new URL(rawHash.slice(1), window.location.origin);
        const incomingToken = route.searchParams.get("token") || "";
        const incomingEmail = route.searchParams.get("email") || "";
        if (incomingEmail) setEmail(incomingEmail);
        if (incomingToken) setToken(incomingToken);
        if (rawHash.startsWith("#/verify-email") && incomingToken) {
          autoVerificationAttempted.current = false;
          setAutoVerifyLink(true);
        }
        setMode(rawHash.startsWith("#/verify-email") ? "verify" : "reset");
      } catch { /* Ignore malformed deep links; the sign-in page remains usable. */ }
    }
    return () => { active = false; };
  }, [apiBase]);

  const clearFeedback = () => { setError(""); setNotice(""); };
  const request = async (path: string, body: Record<string, unknown>) => {
    const response = await fetch(apiBase + path, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) {
      const apiError = payload?.error as ApiError | string | undefined;
      const message = typeof apiError === "string" ? apiError : apiError?.message;
      const code = (typeof apiError === "object" ? apiError?.code : undefined) || payload?.diagnosticCode || undefined;
      const requestId = typeof payload?.requestId === "string" ? payload.requestId : undefined;
      const failure = new Error(message || "Testagram could not complete that request.") as AuthFailure;
      failure.code = code;
      failure.status = response.status;
      failure.requestId = requestId;
      throw failure;
    }
    return payload.data || {};
  };

  React.useEffect(() => {
    if (!autoVerifyLink || mode !== "verify" || !token || !emailEnabled || !apiBase || autoVerificationAttempted.current) return;
    autoVerificationAttempted.current = true;
    setBusy(true);
    setError("");
    setNotice("Verifying your email address…");
    fetch(apiBase + "/api/auth/verify-email", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: token.trim() }),
    }).then(async response => {
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.ok !== true) {
        const apiError = payload?.error as ApiError | string | undefined;
        const message = typeof apiError === "string" ? apiError : apiError?.message;
        throw new Error(message || "Testagram could not verify this email link.");
      }
      setToken("");
      setMode("signin");
      setNotice("Your email is verified. Sign in to continue.");
      window.history.replaceState({}, "", window.location.pathname + window.location.search + "#/home");
    }).catch(failure => {
      setAutoVerifyLink(false);
      setError((failure as Error).message || "This verification link is invalid or expired. Request a new verification email.");
      setNotice("");
    }).finally(() => {
      setBusy(false);
    });
  }, [apiBase, autoVerifyLink, emailEnabled, mode, token]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearFeedback();
    if (!apiBase) { setError("The Testagram sign-in service is temporarily unavailable."); return; }
    if (mode !== "signin" && mode !== "signup" && mode !== "verify" && mode !== "forgot" && mode !== "reset") return;
    if ((mode === "signup" || mode === "forgot" || mode === "verify" || mode === "reset") && !emailEnabled) {
      setError("Email and password authentication is not enabled yet. Google sign-in remains available.");
      return;
    }
    if (mode === "signup") {
      if (displayName.trim().length < 2 || displayName.trim().length > 80) { setError("Enter your name (2–80 characters)."); return; }
      if (!/^[a-z0-9_]{3,24}$/.test(username.trim().replace(/^@/, "").toLowerCase())) { setError("Choose a username with 3–24 letters, numbers or underscores."); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
      if (new TextEncoder().encode(password).length < 12 || new TextEncoder().encode(password).length > 128) { setError("Use a password between 12 and 128 bytes."); return; }
      if (password !== confirmPassword) { setError("Your passwords do not match."); return; }
      if (!ageConfirmed || !termsAccepted || !privacyAccepted) { setError("Confirm that you meet the minimum age required by applicable law and Google services, and accept the current Terms and Privacy Policy."); return; }
    }
    if (mode === "signin" && (!email.trim() || !password)) { setError("Enter your email and password."); return; }
    if (mode === "verify" && (!token.trim() || (/^\d{6}$/.test(token.trim()) && !email.trim()))) { setError("Enter the email verification link token or six-digit code and email address."); return; }
    if (mode === "forgot" && !email.trim()) { setError("Enter your email address."); return; }
    if (mode === "reset" && (token.trim().length < 32 || new TextEncoder().encode(password).length < 12 || password !== confirmPassword)) { setError("Use the reset link and enter matching passwords of at least 12 bytes."); return; }

    setBusy(true);
    try {
      if (mode === "signin") {
        try {
          await request("/api/auth/login", { email: email.trim().toLowerCase(), password });
          onAuthenticated();
          return;
        } catch (failure) {
          if ((failure as Error & { code?: string }).code === "EMAIL_VERIFICATION_REQUIRED") {
            setMode("verify");
            setNotice("Verify your email address before signing in. Enter the code from your inbox or open the verification link.");
            return;
          }
          throw failure;
        }
      }
      if (mode === "signup") {
        const readPublishedVersion = async (slug: "terms" | "privacy") => {
          const response = await fetch(apiBase + "/api/legal-documents/" + slug, {
            credentials: "omit",
            cache: "no-store",
            headers: { accept: "application/json" },
          });
          const document = await response.json().catch(() => ({}));
          if (!response.ok || typeof document?.version !== "string" || !document.version.trim()) {
            throw new Error("Testagram could not load the current Terms and Privacy Policy. Please try again later.");
          }
          return document.version.trim();
        };
        const [termsVersion, privacyVersion] = await Promise.all([
          readPublishedVersion("terms"),
          readPublishedVersion("privacy"),
        ]);
        await request("/api/auth/signup", {
          email: email.trim().toLowerCase(),
          username: username.trim().replace(/^@/, "").toLowerCase(),
          display_name: displayName.trim(),
          password,
          terms_accepted: true,
          privacy_accepted: true,
          age_confirmed: true,
          terms_version: termsVersion,
          privacy_version: privacyVersion,
        });
        setPassword("");
        setConfirmPassword("");
        setMode("verify");
        setNotice("Your account is pending email verification. Check your inbox and spam folder, then enter the six-digit code or open the verification link.");
        return;
      }
      if (mode === "verify") {
        await request("/api/auth/verify-email", {
          token: token.trim(),
          ...(token.trim().length === 6 ? { email: email.trim().toLowerCase() } : {}),
        });
        setToken("");
        setMode("signin");
        setNotice("Your email is verified. Sign in to continue.");
        window.history.replaceState({}, "", window.location.pathname + window.location.search + "#/home");
        return;
      }
      if (mode === "forgot") {
        await request("/api/auth/forgot-password", { email: email.trim().toLowerCase() });
        setNotice("If a password account exists for this email, a reset link has been sent. Check your inbox and spam folder.");
        return;
      }
      if (mode === "reset") {
        await request("/api/auth/reset-password", { token: token.trim(), password });
        setPassword("");
        setConfirmPassword("");
        setToken("");
        setMode("signin");
        setNotice("Your password has been updated. Sign in with your new password.");
        window.history.replaceState({}, "", window.location.pathname + window.location.search + "#/home");
      }
    } catch (failure) {
      const errorValue = failure as AuthFailure;
      const message = errorValue.message || "Testagram could not complete that request.";
      const reference = [errorValue.code, errorValue.requestId].filter(Boolean).join(" · ");
      setError(reference ? message + " (Reference: " + reference + ")" : message);
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "signin" ? "Welcome to Testagram"
    : mode === "signup" ? "Create your Testagram account"
    : mode === "verify" ? "Verify your email"
    : mode === "forgot" ? "Reset your password"
    : "Choose a new password";
  const subtitle = mode === "signin" ? "Sign in securely to your Testagram account."
    : mode === "signup" ? "Your account is yours. Verify your email to activate it."
    : mode === "verify" ? "Confirm that you own the email address on this account."
    : mode === "forgot" ? "We will send a one-time reset link if a password account exists."
    : "Choose a new password. Existing sessions will be signed out.";

  return <section className="auth-panel" aria-label="Testagram authentication">
    {mode !== "signin" && <div className="auth-panel__heading">
      <span className="auth-panel__eyebrow">YOUR WORLD. YOUR COMMUNITY.</span>
      <h2>{title}</h2>
      <p>{subtitle}</p>
    </div>}
    {error && <div className="auth-panel__message auth-panel__message--error" role="alert">{error}</div>}
    {notice && <div className="auth-panel__message" role="status">{notice}</div>}
    <form className="auth-panel__form" onSubmit={submit}>
      {mode === "signup" && <>
        <label>Your name<input autoComplete="name" maxLength={80} value={displayName} onChange={event => setDisplayName(event.target.value)} required /></label>
        <label>Username<input autoComplete="username" maxLength={24} value={username} onChange={event => setUsername(event.target.value.toLowerCase())} required /></label>
      </>}
      {((mode === "signin" && emailEnabled) || mode === "signup" || mode === "forgot" || (mode === "verify" && (!token || /^\d{6}$/.test(token.trim())))) && <label>Email address<input type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} required /></label>}
      {((mode === "signin" && emailEnabled) || mode === "signup" || mode === "reset") && <label>{mode === "signin" ? "Password" : mode === "signup" ? "Create password" : "New password"}<input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={mode === "signin" ? 1 : 12} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required /></label>}
      {(mode === "signup" || mode === "reset") && <label>Confirm password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /></label>}
      {mode === "verify" && <label>Verification code or link token<input inputMode="text" autoComplete="one-time-code" maxLength={256} value={token} onChange={event => setToken(event.target.value)} required /></label>}
      {mode === "reset" && !token && <label>Reset link token<input type="text" autoComplete="off" maxLength={256} value={token} onChange={event => setToken(event.target.value)} required /></label>}
      {mode === "signup" && <div className="auth-panel__consents">
        <label><input type="checkbox" checked={ageConfirmed} onChange={event => setAgeConfirmed(event.target.checked)} /> I confirm that I meet the minimum age required by applicable law and Google services.</label>
        <label><input type="checkbox" checked={termsAccepted} onChange={event => setTermsAccepted(event.target.checked)} /> I accept the <a href="/terms/" target="_blank" rel="noreferrer">Terms of Service</a>.</label>
        <label><input type="checkbox" checked={privacyAccepted} onChange={event => setPrivacyAccepted(event.target.checked)} /> I agree to the <a href="/privacy/" target="_blank" rel="noreferrer">Privacy Policy</a>.</label>
      </div>}
      {(mode !== "signin" || emailEnabled) && <button className="account-option auth-panel__submit" type="submit" disabled={busy || !apiBase}>
        {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : mode === "verify" ? "Verify email" : mode === "forgot" ? "Send reset link" : "Update password"}
      </button>}
    </form>
    {mode === "signin" && emailEnabled && <div className="auth-panel__links">
      <button type="button" onClick={() => { clearFeedback(); setMode("forgot"); }}>Forgot password?</button>
      <button type="button" onClick={() => { clearFeedback(); setMode("signup"); }}>Create account</button>
    </div>}
    {mode === "signin" && <div className={emailEnabled ? "auth-panel__google" : "auth-panel__google auth-panel__google--primary"}>
      {emailEnabled && <span>OR</span>}
      <a className="account-option account-link" href={googleUrl} aria-label="Continue securely with Google">Continue with Google <span>Existing members sign in; new members get a Testagram profile automatically.</span></a>
      {!emailEnabled && <p>Email/password registration and recovery will appear here once secure email delivery is enabled.</p>}
    </div>}
    {mode === "verify" && <div className="auth-panel__links">
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); clearFeedback(); try { await request("/api/auth/resend-verification", { email: email.trim().toLowerCase() }); setNotice("If an unverified account exists for this email, a new verification email has been sent."); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); } }}>Resend verification email</button>
    </div>}
    {mode !== "signin" && <div className="auth-panel__links">
      <button type="button" onClick={() => { clearFeedback(); setMode("signin"); }}>Back to sign in</button>
    </div>}
  </section>;
}
