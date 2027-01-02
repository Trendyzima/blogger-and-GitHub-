import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const auth = readFileSync("worker/email-auth.ts", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const migration = readFileSync("worker/migrations/20261220_email_password_auth.sql", "utf8");
const sessionMigration = readFileSync("worker/migrations/20270101_auth_session_revocations.sql", "utf8");
const policyMigration = readFileSync("worker/migrations/20261222_dynamic_legal_documents.sql", "utf8");
const panel = readFileSync("src/auth-panel.tsx", "utf8");
const wrangler = readFileSync("wrangler.toml", "utf8");

test("Main owns the email/password endpoints and exposes an explicit capability gate", () => {
  for (const route of ["/api/auth/capabilities", "/api/auth/signup", "/api/auth/login", "/api/auth/verify-email", "/api/auth/resend-verification", "/api/auth/forgot-password", "/api/auth/reset-password"]) {
    assert.ok(auth.includes(route), `missing Main auth route: ${route}`);
  }
  assert.ok(worker.includes("handleEmailAuthRequest(r,e)"));
  assert.match(auth, /EMAIL_AUTH_ENABLED === "true"/);
  assert.match(auth, /EMAIL_AUTH_SCHEMA_READY === "true"/);
  assert.match(worker, /handleEmailAuthRequest\(r,e\)/);
  assert.match(worker, /additive email-auth migration is deliberately operator-applied/);
  assert.match(wrangler, /EMAIL_AUTH_ENABLED = "false"/);
});

test("passwords are salted PBKDF2 hashes and login has lockout/rate limits", () => {
  assert.match(auth, /PBKDF2/);
  assert.match(auth, /SHA-256/);
  assert.match(auth, /EMAIL_AUTH_ITERATIONS = 310000/);
  assert.match(auth, /constantTimeEqual\(candidate, row\.password_hash\)/);
  assert.match(auth, /email-auth-login-ip/);
  assert.match(auth, /email-auth-login-email/);
  assert.match(auth, /env\.API_RATE_LIMITER\.limit\(\{ key: bucket, delta: 1 \}\)/);
  assert.match(auth, /localAuthRateLimited\(scope, subject, limit, seconds, now\)/);
  assert.doesNotMatch(auth, /UPDATE email_auth_credentials SET failed_attempts/);
  assert.match(auth, /email-auth-login-ip/);
  assert.match(auth, /email-auth-login-email/);
  assert.doesNotMatch(auth, /console\.(log|warn|error)\([^\n]*password/i);
});

test("verification and reset capabilities are hashed, expiring and one-time", () => {
  assert.match(migration, /token_hash TEXT NOT NULL UNIQUE/);
  assert.match(migration, /code_hash TEXT/);
  assert.match(migration, /consumed_at INTEGER/);
  assert.match(auth, /VERIFY_TTL = 24 \* 60 \* 60/);
  assert.match(auth, /RESET_TTL = 30 \* 60/);
  assert.match(auth, /consumed_at IS NULL AND t\.expires_at>\?/);
  assert.match(auth, /UPDATE email_auth_tokens SET consumed_at=\?/);
  assert.match(auth, /consumed_at IS NULL AND expires_at>\? RETURNING id/);
  assert.match(auth, /DELETE FROM sessions WHERE user_id=\?/);
  assert.match(auth, /UPDATE mobile_sessions SET revoked_at=\?/);
});

test("registration records age and legal consent and does not activate before email verification", () => {
  assert.match(auth, /body\.terms_accepted !== true \|\| body\.privacy_accepted !== true \|\| body\.age_confirmed !== true/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS email_auth_consents/);
  assert.ok(auth.includes("VALUES(?,?,?,?,?,'pending_verification'"));
  assert.match(auth, /email_verified=1/);
  assert.match(auth, /status='active'/);
  assert.match(auth, /LEGAL_DOCUMENTS_UPDATED/);
  assert.match(auth, /SELECT version FROM legal_documents WHERE slug='terms' AND published=1/);
  assert.match(auth, /SELECT version FROM legal_documents WHERE slug='privacy' AND published=1/);
  assert.ok(auth.includes("termsVersion !== currentTermsVersion || privacyVersion !== currentPrivacyVersion"));
  assert.match(auth, /LEGAL_DOCUMENTS_UNAVAILABLE/);
  assert.match(worker, /startsWith\("local:"\)/);
  assert.match(worker, /if\(passwordUser&&!googleUser\)/);
  assert.match(worker, /Persisting the optional Google-subject link is deferred\s*\/\/\s*until D1 can accept writes; login itself must remain read-only/);
});

test("forgot-password responses do not reveal whether an account exists", () => {
  assert.match(auth, /If an account with this email can use a password, a reset link has been sent\./);
  assert.match(auth, /If an unverified account exists for this email, a new verification email has been sent\./);
});

test("email sign-in creates revocable durable web and mobile sessions", () => {
  assert.match(auth, /X-Testagram-Client/);
  assert.match(auth, /INSERT INTO sessions\(id_hash,user_id,expires_at,created_at\)/);
  assert.match(auth, /INSERT INTO mobile_sessions\(session_id,user_id,access_token_hash,access_expires_at,created_at,revoked_at\)/);
  assert.match(auth, /INSERT INTO mobile_refresh_tokens\(token_hash,session_id,expires_at,created_at,consumed_at,revoked_at\)/);
  assert.match(auth, /session_mode: "durable"/);
  assert.match(auth, /flixnet_session=/);
  assert.doesNotMatch(auth, /createStatelessAuthToken/);
  assert.match(worker, /mobileEmailAuth=p\.startsWith\("\/api\/auth\/"\)/);
  assert.match(sessionMigration, /CREATE TABLE IF NOT EXISTS auth_session_revocations/);
});

test("registration consent versions match the currently published dynamic legal documents", () => {
  assert.match(policyMigration, /Effective date: 5 December 2026/);
  assert.match(policyMigration, /Effective date: 12 December 2026/);
  assert.ok(policyMigration.includes("'2026-12-22.1'"));
  assert.ok(auth.includes("SELECT version FROM legal_documents WHERE slug='terms' AND published=1"));
  assert.ok(auth.includes("SELECT version FROM legal_documents WHERE slug='privacy' AND published=1"));
  assert.ok(auth.includes("termsVersion !== currentTermsVersion || privacyVersion !== currentPrivacyVersion"));
  assert.ok(panel.includes('readPublishedVersion("terms")'));
  assert.ok(panel.includes('readPublishedVersion("privacy")'));
  assert.ok(panel.includes("terms_version: termsVersion"));
  assert.ok(panel.includes("privacy_version: privacyVersion"));
  assert.ok(panel.includes("payload?.diagnosticCode"));
  assert.ok(panel.includes("payload?.requestId"));
  assert.ok(panel.includes("Reference: "));
  assert.ok(panel.includes('mode === "signin" && emailEnabled'));
  assert.ok(panel.includes('mode !== "signin" || emailEnabled'));
});

test("authentication request boundaries reject oversized payloads and credential inputs", () => {
  assert.match(auth, /AUTH_BODY_MAX_BYTES = 16 \* 1024/);
  assert.match(auth, /async function authBodyWithinLimit\(request: Request\)/);
  assert.match(auth, /if \(!await authBodyWithinLimit\(request\)\) return failure\("REQUEST_TOO_LARGE".*413\)/);
  assert.match(auth, /token\.length < 32 \|\| token\.length > 128/);
  assert.match(auth, /te\.encode\(password\)\.length > 128/);
  assert.match(auth, /passwordHash\(password, "AAAAAAAAAAAAAAAAAAAAAA", EMAIL_AUTH_ITERATIONS\)/);
});

test("hardening is server-side only and preserves the working authentication interface", () => {
  assert.match(auth, /\/api\/auth\/login/);
  assert.match(auth, /\/api\/auth\/signup/);
  assert.match(auth, /\/api\/auth\/verify-email/);
  assert.match(auth, /\/api\/auth\/reset-password/);
  assert.match(auth, /flixnet_session=/);
  assert.match(auth, /MOBILE_ACCESS_TTL = 900/);
  assert.match(auth, /const refreshTtl = 30 \* 24 \* 60 \* 60/);
  assert.match(auth, /session_mode: "durable"/);
  assert.match(auth, /INSERT INTO sessions/);
  assert.match(auth, /INSERT INTO mobile_sessions/);
});

test("email verification links automatically verify and return members to sign-in", () => {
  assert.ok(panel.includes("setAutoVerifyLink(true)"));
  assert.ok(panel.includes('fetch(apiBase + "/api/auth/verify-email"'));
  assert.ok(panel.includes("autoVerificationAttempted.current = true"));
  assert.ok(panel.includes('setMode("signin")'));
  assert.ok(panel.includes("Your email is verified. Sign in to continue."));
  assert.ok(panel.includes('window.history.replaceState({}, "", window.location.pathname + window.location.search + "#/home")'));
  assert.ok(panel.includes("This verification link is invalid or expired"));
});

test("email web sign-out confirms server-side revocation before clearing the browser session", () => {
  const start = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/me")', start);
  assert.ok(start >= 0 && end > start);
  const logout = worker.slice(start, end);
  assert.ok(logout.includes("revokeAuthSession(e,claims.sub,claims)"));
  assert.ok(logout.includes("},503)"), "failed server-side revocation must not be reported as successful logout");
  assert.ok(logout.includes("flixnet_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"));
  assert.ok(logout.includes("return new Response(null,{status:204"));
});

test("verification and password-reset deep links open the account modal before AuthPanel mounts", () => {
  const app = readFileSync("src/main.tsx", "utf8");
  assert.ok(app.includes('[accountOpen,setAccountOpen]=React.useState(()=>/^#\\/(?:verify-email|reset-password)(?:[?&]|$)/.test(window.location.hash||""))'));
  assert.ok(app.includes("{accountOpen&&"));
  assert.ok(app.includes("<AuthPanel apiBase={API_BASE}"));
  const panel = readFileSync("src/auth-panel.tsx", "utf8");
  assert.ok(panel.includes('rawHash.startsWith("#/verify-email") || rawHash.startsWith("#/reset-password")'));
  assert.ok(panel.includes('setMode(rawHash.startsWith("#/verify-email") ? "verify" : "reset")'));
  assert.ok(panel.includes('route.searchParams.get("token")'));
});
