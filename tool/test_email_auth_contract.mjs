import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const auth = readFileSync("worker/email-auth.ts", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const migration = readFileSync("worker/migrations/20261220_email_password_auth.sql", "utf8");
const wrangler = readFileSync("wrangler.toml", "utf8");
const flutter = readFileSync("../testagram-flutter-client-/lib/core/auth/native_auth_client.dart", "utf8");

test("Main owns the email/password endpoints and exposes an explicit capability gate", () => {
  for (const route of ["/api/auth/capabilities", "/api/auth/signup", "/api/auth/login", "/api/auth/verify-email", "/api/auth/resend-verification", "/api/auth/forgot-password", "/api/auth/reset-password"]) {
    assert.ok(auth.includes(route), `missing Main auth route: ${route}`);
  }
  assert.ok(worker.includes("handleEmailAuthRequest(r,e)"));
  assert.match(auth, /EMAIL_AUTH_ENABLED === "true"/);
  assert.match(wrangler, /EMAIL_AUTH_ENABLED = "false"/);
});

test("passwords are salted PBKDF2 hashes and login has lockout/rate limits", () => {
  assert.match(auth, /PBKDF2/);
  assert.match(auth, /SHA-256/);
  assert.match(auth, /EMAIL_AUTH_ITERATIONS = 310000/);
  assert.match(auth, /constantTimeEqual\(candidate, row\.password_hash\)/);
  assert.match(auth, /attempts >= 10 \? now \+ 900/);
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
  assert.match(auth, /DELETE FROM sessions WHERE user_id=\?/);
  assert.match(auth, /UPDATE mobile_sessions SET revoked_at=\?/);
});

test("registration records age and legal consent and does not activate before email verification", () => {
  assert.match(auth, /body\.terms_accepted !== true \|\| body\.privacy_accepted !== true \|\| body\.age_confirmed !== true/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS email_auth_consents/);
  assert.match(auth, /status='pending_verification'/);
  assert.match(auth, /email_verified=1/);
  assert.match(auth, /status='active'/);
  assert.match(auth, /EMAIL_VERIFICATION_REQUIRED/);
});

test("forgot-password responses do not reveal whether an account exists", () => {
  assert.match(auth, /If an account with this email can use a password, a reset link has been sent\./);
  assert.match(auth, /If an unverified account exists for this email, a new verification email has been sent\./);
});

test("mobile login uses Main rotating sessions and browser login uses the existing signed cookie", () => {
  assert.match(auth, /X-Testagram-Client/);
  assert.match(auth, /INSERT INTO mobile_sessions/);
  assert.match(auth, /INSERT INTO mobile_refresh_tokens/);
  assert.match(auth, /flixnet_session=/);
  assert.match(worker, /mobileEmailAuth=p\.startsWith\("\/api\/auth\/"\)/);
});

test("Flutter Main auth client is prepared to use Main email/password contracts", () => {
  assert.match(flutter, /class MainMobileAuthClient implements NativeAuthSession/);
  assert.match(flutter, /\/api\/mobile\/auth\/refresh/);
  assert.match(flutter, /\/api\/auth\/signup/);
});
