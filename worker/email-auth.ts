import { deriveAppCryptoSecret } from "./app-crypto-secret";
import { isD1WriteCapacityError } from "./d1-quota";
import { createStatelessAuthToken } from "./auth-session";

interface EmailAuthEnv {
  DB: D1Database;
  API_RATE_LIMITER?: { limit(input: { key: string; delta?: number }): Promise<{ success: boolean }> };
  APP_CRYPTO_SECRET: string;
  APP_ORIGIN: string;
  APP_BASE_PATH: string;
  SESSION_TTL_SECONDS?: string;
  EMAIL_AUTH_ENABLED?: string;
  EMAIL_AUTH_SCHEMA_READY?: string;
  AUTH_EMAIL_API_KEY?: string;
  AUTH_EMAIL_FROM?: string;
}

const te = new TextEncoder();
const EMAIL_AUTH_ITERATIONS = 310000;
const VERIFY_TTL = 24 * 60 * 60;
const RESET_TTL = 30 * 60;
const MOBILE_ACCESS_TTL = 900;
const MOBILE_REFRESH_TTL = 30 * 24 * 60 * 60;
const AUTH_BODY_MAX_BYTES = 16 * 1024;
const authFallbackBuckets = new Map<string, { windowStart: number; hits: number }>();

function localAuthRateLimited(scope: string, subject: string, limit: number, seconds: number, now = Math.floor(Date.now() / 1000)) {
  const windowStart = Math.floor(now / seconds) * seconds;
  const key = scope + "|" + subject;
  const current = authFallbackBuckets.get(key);
  if (!current || current.windowStart !== windowStart) authFallbackBuckets.set(key, { windowStart, hits: 1 });
  else { current.hits += 1; authFallbackBuckets.set(key, current); }
  if (authFallbackBuckets.size > 5000) {
    for (const [entryKey, value] of authFallbackBuckets) if (value.windowStart + seconds <= now) authFallbackBuckets.delete(entryKey);
    while (authFallbackBuckets.size > 5000) authFallbackBuckets.delete(authFallbackBuckets.keys().next().value as string);
  }
  return (authFallbackBuckets.get(key)?.hits || 0) > limit;
}

async function authBodyWithinLimit(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > AUTH_BODY_MAX_BYTES) return false;
  const stream = request.clone().body;
  if (!stream) return true;
  const reader = stream.getReader();
  let total = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return true;
      total += chunk.value.byteLength;
      if (total > AUTH_BODY_MAX_BYTES) {
        await reader.cancel();
        return false;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

const b64 = (value: Uint8Array) =>
  btoa(String.fromCharCode(...value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)), char => char.charCodeAt(0));
};
const randomToken = (size = 32) => {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return b64(bytes);
};
const digest = async (value: string) =>
  b64(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(value))));
const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...Object.fromEntries(new Headers(headers).entries()) },
  });
const failure = (code: string, message: string, status: number) =>
  json({ ok: false, error: { code, message } }, status);

function emailEnabled(env: EmailAuthEnv) {
  return env.EMAIL_AUTH_ENABLED === "true" &&
    env.EMAIL_AUTH_SCHEMA_READY === "true" &&
    Boolean(env.AUTH_EMAIL_API_KEY?.trim()) &&
    Boolean(env.AUTH_EMAIL_FROM?.trim());
}

async function derivePassword(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    256,
  );
  return b64(new Uint8Array(bits));
}

async function passwordHash(password: string, saltValue: string, iterations = EMAIL_AUTH_ITERATIONS) {
  return derivePassword(password, un64(saltValue), iterations);
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPassword(value: string) {
  const size = te.encode(value).length;
  return size >= 12 && size <= 128;
}
function validHandle(value: string) {
  return /^[a-z0-9_]{3,24}$/.test(value);
}
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
function authLink(env: EmailAuthEnv, mode: "verify-email" | "reset-password", token: string) {
  const base = (env.APP_ORIGIN + (env.APP_BASE_PATH || "/")).replace(/\/$/, "");
  return base + "/#/" + mode + "?token=" + encodeURIComponent(token);
}

async function sendAuthEmail(
  env: EmailAuthEnv,
  to: string,
  subject: string,
  html: string,
  text: string,
  idempotencyKey: string,
) {
  if (!emailEnabled(env)) throw new Error("email_delivery_not_configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.AUTH_EMAIL_API_KEY,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify({
      from: env.AUTH_EMAIL_FROM,
      to: [to],
      subject,
      html,
      text,
      tags: [{ name: "product", value: "testagram" }, { name: "purpose", value: "account-auth" }],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const code = "resend_http_" + response.status;
    console.warn("Testagram auth email delivery failed", code);
    throw new Error("email_delivery_failed");
  }
  const result = await response.json().catch(() => ({})) as { id?: string };
  if (!result.id) throw new Error("email_delivery_unconfirmed");
  return result.id;
}

async function createEmailToken(
  env: EmailAuthEnv,
  userId: string,
  email: string,
  purpose: "verify_email" | "password_reset",
) {
  const token = randomToken(32);
  const code = purpose === "verify_email"
    ? String((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % 1000000).padStart(6, "0")
    : null;
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + (purpose === "verify_email" ? VERIFY_TTL : RESET_TTL);
  await env.DB.prepare("DELETE FROM email_auth_tokens WHERE user_id=? AND purpose=? AND consumed_at IS NULL")
    .bind(userId, purpose).run();
  await env.DB.prepare(
    "INSERT INTO email_auth_tokens(id,user_id,email,purpose,token_hash,code_hash,expires_at,created_at,consumed_at) VALUES(?,?,?,?,?,?,?,?,NULL)",
  ).bind(
    "eat_" + randomToken(12), userId, email.toLowerCase(), purpose,
    await digest(token), code ? await digest(code) : null, expiresAt, now,
  ).run();
  return { token, code };
}

async function sendVerificationEmail(env: EmailAuthEnv, userId: string, email: string, displayName: string) {
  const { token, code } = await createEmailToken(env, userId, email, "verify_email");
  const link = authLink(env, "verify-email", token);
  const appLink = "testagram://auth/verify-email?token=" + encodeURIComponent(token);
  const name = escapeHtml(displayName || "there");
  const subject = "Verify your Testagram email";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h1>Welcome to Testagram</h1><p>Hello ${name},</p><p>Confirm your email address to activate your account.</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p><a href="${link}" style="display:inline-block;background:#1769e0;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none">Verify email address</a></p><p>You can also open the verification link in the Testagram app: <a href="${appLink}">Open Testagram</a>.</p><p>This code expires in 24 hours. If you did not create this account, ignore this email.</p></div>`;
  const text = `Hello ${displayName || "there"},\n\nYour Testagram verification code is: ${code}\n\nVerify your email: ${link}\nOpen in the Testagram app: ${appLink}\n\nThis code expires in 24 hours. If you did not create this account, ignore this email.`;
  await sendAuthEmail(env, email, subject, html, text, "testagram-verify-" + await digest(token));
}

async function sendPasswordResetEmail(env: EmailAuthEnv, userId: string, email: string, displayName: string) {
  const { token } = await createEmailToken(env, userId, email, "password_reset");
  const link = authLink(env, "reset-password", token);
  const appLink = "testagram://auth/reset-password?token=" + encodeURIComponent(token);
  const name = escapeHtml(displayName || "there");
  const subject = "Reset your Testagram password";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h1>Reset your password</h1><p>Hello ${name},</p><p>We received a request to reset your Testagram password.</p><p><a href="${link}" style="display:inline-block;background:#1769e0;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none">Choose a new password</a></p><p>You can also open the reset link in the Testagram app: <a href="${appLink}">Open Testagram</a>.</p><p>This link expires in 30 minutes. If you did not request a reset, ignore this email. Your password will not change.</p></div>`;
  const text = `Hello ${displayName || "there"},\n\nReset your Testagram password: ${link}\nOpen in the Testagram app: ${appLink}\n\nThis link expires in 30 minutes. If you did not request a reset, ignore this email.`;
  await sendAuthEmail(env, email, subject, html, text, "testagram-reset-" + await digest(token));
}

async function rateLimited(env: EmailAuthEnv, scope: string, subject: string, limit: number, seconds: number) {
  const bucket = await digest(scope + "|" + subject);
  const now = Math.floor(Date.now() / 1000);
  // Use the configured edge limiter for every authentication attempt. A small
  // isolate-local window adds the longer login/signup policy without D1 writes.
  if (env.API_RATE_LIMITER) {
    try {
      const edge = await env.API_RATE_LIMITER.limit({ key: bucket, delta: 1 });
      if (!edge.success) return true;
    } catch (error) {
      console.warn("Authentication edge limiter unavailable; using bounded local throttle", error instanceof Error ? error.name : "unknown");
    }
    return localAuthRateLimited(scope, subject, limit, seconds, now);
  }
  const start = Math.floor(now / seconds) * seconds;
  try {
    await env.DB.prepare(
      "INSERT INTO rate_limits(bucket_key,window_start,hits) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET window_start=CASE WHEN rate_limits.window_start<? THEN excluded.window_start ELSE rate_limits.window_start END,hits=CASE WHEN rate_limits.window_start<? THEN 1 ELSE rate_limits.hits+1 END",
    ).bind(bucket, start, start, start).run();
    const row = await env.DB.prepare("SELECT hits FROM rate_limits WHERE bucket_key=?").bind(bucket).first<{ hits: number }>();
    return Number(row?.hits || 0) > limit;
  } catch (error) {
    // A daily D1 write ceiling must not prevent an existing member from signing in.
    // Use a bounded per-isolate guard only for the explicitly classified quota error;
    // all other database failures remain fail-closed.
    if (isD1WriteCapacityError(error)) return localAuthRateLimited(scope, subject, limit, seconds, now);
    throw error;
  }
}

async function issueMobileSession(env: EmailAuthEnv, userId: string) {
  const now = Math.floor(Date.now() / 1000);
  const sessionId = "ms_" + randomToken(18);
  const accessToken = randomToken(32);
  const refreshToken = randomToken(48);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO mobile_sessions(session_id,user_id,access_token_hash,access_expires_at,created_at,revoked_at) VALUES(?,?,?,?,?,NULL)")
        .bind(sessionId, userId, await digest(accessToken), now + MOBILE_ACCESS_TTL, now),
      env.DB.prepare("INSERT INTO mobile_refresh_tokens(token_hash,session_id,expires_at,created_at,consumed_at,revoked_at) VALUES(?,?,?,?,NULL,NULL)")
        .bind(await digest(refreshToken), sessionId, now + MOBILE_REFRESH_TTL, now),
    ]);
    return { access_token: accessToken, refresh_token: refreshToken, expires_in: MOBILE_ACCESS_TTL,
      refresh_expires_in: MOBILE_REFRESH_TTL, token_type: "Bearer", session_mode: "durable" };
  } catch (error) {
    if (!isD1WriteCapacityError(error)) throw error;
    // D1 remains the session authority when available. During its daily write
    // ceiling, issue short-lived signed credentials without creating session rows.
    const fallbackRefreshTtl = 60 * 60;
    const access = await createStatelessAuthToken(env, { typ: "access", sub: userId, iat: now, exp: now + MOBILE_ACCESS_TTL });
    const refresh = await createStatelessAuthToken(env, { typ: "refresh", sub: userId, iat: now, exp: now + fallbackRefreshTtl });
    return { access_token: access, refresh_token: refresh, expires_in: MOBILE_ACCESS_TTL,
      refresh_expires_in: fallbackRefreshTtl, token_type: "Bearer", session_mode: "stateless-degraded" };
  }
}

async function issueWebSession(env: EmailAuthEnv, userId: string) {
  const raw = randomToken(32);
  const now = Math.floor(Date.now() / 1000);
  const configured = Number(env.SESSION_TTL_SECONDS || 604800);
  const ttl = Math.max(300, Math.min(Number.isFinite(configured) ? configured : 604800, 2592000));
  const key = await deriveAppCryptoSecret(env, "session-signing");
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = b64(new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, te.encode(raw))));
  try {
    await env.DB.prepare("INSERT INTO sessions(id_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)")
      .bind(await digest(raw), userId, now + ttl, now).run();
    return `flixnet_session=${raw}.${signature}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${ttl}`;
  } catch (error) {
    if (!isD1WriteCapacityError(error)) throw error;
    const fallbackTtl = Math.min(ttl, 60 * 60);
    const token = await createStatelessAuthToken(env, { typ: "web", sub: userId, iat: now, exp: now + fallbackTtl });
    return `flixnet_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${fallbackTtl}`;
  }
}

async function handleSignup(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return failure("INVALID_REQUEST", "Enter your registration details and try again.", 400);
  const email = String(body.email || "").trim().toLowerCase();
  const username = String(body.username || "").trim().replace(/^@/, "").toLowerCase();
  const displayName = String(body.display_name || username).trim().slice(0, 80);
  const password = String(body.password || "");
  if (!validEmail(email)) return failure("INVALID_EMAIL", "Enter a valid email address.", 400);
  if (!validHandle(username)) return failure("INVALID_USERNAME", "Use a username with 3–24 lowercase letters, numbers or underscores.", 400);
  if (displayName.length < 2) return failure("INVALID_NAME", "Enter your name.", 400);
  if (!validPassword(password)) return failure("WEAK_PASSWORD", "Use a password between 12 and 128 bytes.", 400);
  if (body.terms_accepted !== true || body.privacy_accepted !== true || body.age_confirmed !== true) {
    return failure("LEGAL_CONSENT_REQUIRED", "Confirm that you meet the minimum age required by applicable law and Google services, and accept the current Terms and Privacy Policy.", 400);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-signup-ip", ip, 5, 3600) ||
      await rateLimited(env, "email-auth-signup-email", email, 3, 3600)) {
    return failure("AUTH_RATE_LIMITED", "Too many account creation attempts. Try again later.", 429);
  }
  const existing = await env.DB.prepare("SELECT id FROM users WHERE lower(email)=? LIMIT 1").bind(email).first<{ id: string }>();
  const linkedEmail = await env.DB.prepare("SELECT user_id FROM testagram_email_identities WHERE email=? COLLATE NOCASE LIMIT 1").bind(email).first<{ user_id: string }>();
  const existingCredential = await env.DB.prepare("SELECT user_id FROM email_auth_credentials WHERE email=? COLLATE NOCASE LIMIT 1").bind(email).first<{ user_id: string }>();
  if (existing || linkedEmail || existingCredential) {
    return failure("ACCOUNT_EXISTS", "An account already uses this email. Sign in or request a password reset.", 409);
  }
  const handle = await env.DB.prepare("SELECT user_id FROM testagram_profiles WHERE handle=? COLLATE NOCASE LIMIT 1")
    .bind(username).first();
  if (handle) return failure("USERNAME_TAKEN", "That username is already in use. Choose another username.", 409);

  const userId = "usr_" + randomToken(18);
  const salt = randomToken(16);
  const hash = await passwordHash(password, salt);
  const now = Math.floor(Date.now() / 1000);
  let currentTermsVersion = "";
  let currentPrivacyVersion = "";
  try {
    const [termsDocument, privacyDocument] = await Promise.all([
      env.DB.prepare("SELECT version FROM legal_documents WHERE slug='terms' AND published=1").first<{ version: string }>(),
      env.DB.prepare("SELECT version FROM legal_documents WHERE slug='privacy' AND published=1").first<{ version: string }>(),
    ]);
    currentTermsVersion = String(termsDocument?.version || "");
    currentPrivacyVersion = String(privacyDocument?.version || "");
  } catch {
    return failure("LEGAL_DOCUMENTS_UNAVAILABLE", "Testagram cannot verify the current Terms and Privacy Policy. Please try again later.", 503);
  }
  if (!currentTermsVersion || !currentPrivacyVersion) {
    return failure("LEGAL_DOCUMENTS_UNAVAILABLE", "The current Terms and Privacy Policy are temporarily unavailable. Please try again later.", 503);
  }
  const termsVersion = String(body.terms_version || "").trim().slice(0, 32);
  const privacyVersion = String(body.privacy_version || "").trim().slice(0, 32);
  if (termsVersion !== currentTermsVersion || privacyVersion !== currentPrivacyVersion) {
    return failure("LEGAL_DOCUMENTS_UPDATED", "Review and accept the current Testagram Terms of Service and Privacy Policy before creating your account.", 409);
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users(id,google_sub,email,email_verified,display_name,avatar_url,locale) VALUES(?,?,?,0,?,NULL,NULL)")
      .bind(userId, "local:" + userId, email, displayName),
    env.DB.prepare("INSERT INTO email_auth_credentials(user_id,email,password_hash,password_salt,password_iterations,status,failed_attempts,locked_until,created_at,updated_at) VALUES(?,?,?,?,?,'pending_verification',0,NULL,?,?)")
      .bind(userId, email, hash, salt, EMAIL_AUTH_ITERATIONS, now, now),
    env.DB.prepare("INSERT INTO email_auth_consents(user_id,terms_version,privacy_version,age_confirmed_at) VALUES(?,?,?,CURRENT_TIMESTAMP)")
      .bind(userId, termsVersion, privacyVersion),
    env.DB.prepare("INSERT INTO testagram_profiles(user_id,handle) VALUES(?,?)")
      .bind(userId, username),
  ]);
  try {
    await sendVerificationEmail(env, userId, email, displayName);
  } catch {
    return failure("EMAIL_DELIVERY_UNAVAILABLE", "Your account details were saved securely, but Testagram could not send the verification email. Try signing in to request another verification email.", 503);
  }
  return json({ ok: true, data: { verification_required: true, email_sent: true } }, 202);
}

async function handleVerify(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return failure("INVALID_REQUEST", "Enter the verification code or open the link from your email.", 400);
  const token = String(body.token || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const isCode = /^\d{6}$/.test(token);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-verify-ip", ip, 20, 900) || (isCode && await rateLimited(env, "email-auth-verify-email", email, 8, 900))) return failure("AUTH_RATE_LIMITED", "Too many verification attempts. Request a fresh code and try again later.", 429);
  if ((!isCode && (token.length < 32 || token.length > 128)) || (isCode && !validEmail(email))) {
    return failure("VERIFICATION_INVALID", "That verification code or link is invalid or has expired.", 400);
  }
  const now = Math.floor(Date.now() / 1000);
  const tokenHash = isCode ? "" : await digest(token);
  const codeHash = isCode ? await digest(token) : "";
  const pending = await env.DB.prepare(
    "SELECT t.id,t.user_id,t.email FROM email_auth_tokens t JOIN email_auth_credentials c ON c.user_id=t.user_id WHERE t.purpose='verify_email' AND t.consumed_at IS NULL AND t.expires_at>? AND ((?<>'' AND t.token_hash=?) OR (?<>'' AND t.code_hash=? AND lower(t.email)=?)) ORDER BY t.created_at DESC LIMIT 1",
  ).bind(now, tokenHash, tokenHash, codeHash, codeHash, email).first<{ id: string; user_id: string; email: string }>();
  if (!pending) return failure("VERIFICATION_INVALID", "That verification code or link is invalid or has expired.", 400);
  const emailOwner = await env.DB.prepare("SELECT user_id FROM testagram_email_identities WHERE email=? COLLATE NOCASE LIMIT 1").bind(pending.email).first<{ user_id: string }>();
  if (emailOwner && emailOwner.user_id !== pending.user_id) return failure("EMAIL_ALREADY_LINKED", "This email is already linked to another Testagram account. Contact support to recover access.", 409);
  const user = await env.DB.prepare("SELECT display_name FROM users WHERE id=?").bind(pending.user_id).first<{ display_name: string }>();
  // Atomically claim the one-time capability before changing account state.
  // Concurrent replays see consumed_at already set and cannot verify twice.
  const claimed = await env.DB.prepare(
    "UPDATE email_auth_tokens SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>? RETURNING id",
  ).bind(now, pending.id, now).first<{ id: string }>();
  if (!claimed) return failure("VERIFICATION_INVALID", "That verification code or link is invalid or has expired.", 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(pending.user_id),
    env.DB.prepare("UPDATE email_auth_credentials SET status='active',failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?").bind(now, pending.user_id),
    env.DB.prepare("INSERT INTO testagram_email_identities(id,user_id,email,is_primary,verified_at,source) VALUES(?,?,?,1,CURRENT_TIMESTAMP,'email_password') ON CONFLICT(email) DO NOTHING")
      .bind("eid_" + randomToken(12), pending.user_id, pending.email),
    env.DB.prepare("INSERT INTO testagram_media_identities(id,user_id,identity_key,status) VALUES(?,?,?,'active') ON CONFLICT(user_id) DO NOTHING")
      .bind("mid_" + pending.user_id, pending.user_id, "testagram:user:" + pending.user_id),
    env.DB.prepare("INSERT INTO blogger_onboarding(user_id,status) VALUES(?,'authorization_required') ON CONFLICT(user_id) DO NOTHING")
      .bind(pending.user_id),
  ]);
  const emailIdentity = await env.DB.prepare("SELECT user_id FROM testagram_email_identities WHERE email=? COLLATE NOCASE").bind(pending.email).first<{ user_id: string }>();
  if (emailIdentity?.user_id !== pending.user_id) {
    return failure("EMAIL_ALREADY_LINKED", "This email is already linked to another Testagram account. Contact support to recover access.", 409);
  }
  return json({ ok: true, data: { verified: true, email: pending.email, display_name: user?.display_name || "" } });
}

async function handleResend(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const email = String(body?.email || "").trim().toLowerCase();
  if (!validEmail(email)) return failure("INVALID_EMAIL", "Enter a valid email address.", 400);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-resend-ip", ip, 10, 3600) ||
      await rateLimited(env, "email-auth-resend-email", email, 3, 3600)) {
    return failure("AUTH_RATE_LIMITED", "Too many verification requests. Try again later.", 429);
  }
  const user = await env.DB.prepare(
    "SELECT u.id,u.display_name,u.email,c.status FROM email_auth_credentials c JOIN users u ON u.id=c.user_id WHERE lower(c.email)=? LIMIT 1",
  ).bind(email).first<{ id: string; display_name: string; email: string; status: string }>();
  if (user?.status === "pending_verification") {
    try { await sendVerificationEmail(env, user.id, user.email, user.display_name); }
    catch { return failure("EMAIL_DELIVERY_UNAVAILABLE", "Testagram could not send the verification email. Try again later.", 503); }
  }
  return json({ ok: true, data: { message: "If an unverified account exists for this email, a new verification email has been sent." } });
}

async function handleForgot(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const email = String(body?.email || "").trim().toLowerCase();
  if (!validEmail(email)) return failure("INVALID_EMAIL", "Enter a valid email address.", 400);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-reset-ip", ip, 10, 3600) ||
      await rateLimited(env, "email-auth-reset-email", email, 3, 3600)) {
    return failure("AUTH_RATE_LIMITED", "Too many password reset requests. Try again later.", 429);
  }
  const user = await env.DB.prepare(
    "SELECT u.id,u.display_name,u.email,c.status FROM email_auth_credentials c JOIN users u ON u.id=c.user_id WHERE lower(c.email)=? LIMIT 1",
  ).bind(email).first<{ id: string; display_name: string; email: string; status: string }>();
  if (user?.status === "active") {
    try { await sendPasswordResetEmail(env, user.id, user.email, user.display_name); }
    catch (error) { console.warn("Testagram recovery email deferred", error instanceof Error ? error.message : "unknown"); }
  }
  return json({ ok: true, data: { message: "If an account with this email can use a password, a reset link has been sent." } });
}

async function handleReset(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const token = String(body?.token || "").trim();
  const password = String(body?.password || "");
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-reset-complete-ip", ip, 10, 900)) return failure("AUTH_RATE_LIMITED", "Too many password reset attempts. Try again later.", 429);
  if (token.length < 32 || token.length > 128 || !validPassword(password)) {
    return failure("RESET_INVALID", "The reset link is invalid or expired, or the new password does not meet the requirements.", 400);
  }
  const now = Math.floor(Date.now() / 1000);
  const pending = await env.DB.prepare(
    "SELECT id,user_id FROM email_auth_tokens WHERE purpose='password_reset' AND token_hash=? AND consumed_at IS NULL AND expires_at>? LIMIT 1",
  ).bind(await digest(token), now).first<{ id: string; user_id: string }>();
  if (!pending) return failure("RESET_INVALID", "This password reset link is invalid or has expired. Request a new one.", 400);
  const salt = randomToken(16);
  const hash = await passwordHash(password, salt);
  // Claim this reset token with a conditional write. Only the request that
  // changes the row may proceed to replace the password and revoke sessions.
  const claimed = await env.DB.prepare(
    "UPDATE email_auth_tokens SET consumed_at=? WHERE id=? AND purpose='password_reset' AND consumed_at IS NULL AND expires_at>? RETURNING id",
  ).bind(now, pending.id, now).first<{ id: string }>();
  if (!claimed) return failure("RESET_INVALID", "This password reset link is invalid or has expired. Request a new one.", 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE email_auth_tokens SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL").bind(now, pending.user_id),
    env.DB.prepare("UPDATE email_auth_credentials SET password_hash=?,password_salt=?,password_iterations=?,status='active',failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?")
      .bind(hash, salt, EMAIL_AUTH_ITERATIONS, now, pending.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(pending.user_id),
    env.DB.prepare("UPDATE mobile_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(now, pending.user_id),
    env.DB.prepare("UPDATE mobile_refresh_tokens SET revoked_at=? WHERE session_id IN (SELECT session_id FROM mobile_sessions WHERE user_id=?) AND revoked_at IS NULL")
      .bind(now, pending.user_id),
  ]);
  return json({ ok: true, data: { password_updated: true, sign_in_required: true } });
}

async function handleLogin(request: Request, env: EmailAuthEnv) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (!validEmail(email) || !password || te.encode(password).length > 128) return failure("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (await rateLimited(env, "email-auth-login-ip", ip, 30, 900) ||
      await rateLimited(env, "email-auth-login-email", email, 10, 900)) {
    return failure("AUTH_RATE_LIMITED", "Too many sign-in attempts. Wait before trying again.", 429);
  }
  const row = await env.DB.prepare(
    "SELECT u.id,u.email,u.email_verified,u.display_name,c.password_hash,c.password_salt,c.password_iterations,c.status,c.failed_attempts,c.locked_until FROM email_auth_credentials c JOIN users u ON u.id=c.user_id WHERE lower(c.email)=? LIMIT 1",
  ).bind(email).first<{
    id: string; email: string; email_verified: number; display_name: string;
    password_hash: string; password_salt: string; password_iterations: number;
    status: string; failed_attempts: number; locked_until: number | null;
  }>();
  if (!row) {
    // Keep unknown-account sign-in attempts on the same expensive password-hash path.
    // This reduces account-enumeration timing differences without changing the response.
    await passwordHash(password, "AAAAAAAAAAAAAAAAAAAAAA", EMAIL_AUTH_ITERATIONS);
    return failure("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }
  const now = Math.floor(Date.now() / 1000);
  if (row.locked_until && row.locked_until > now) {
    return failure("AUTH_RATE_LIMITED", "Too many sign-in attempts. Wait before trying again.", 429);
  }
  const candidate = await passwordHash(password, row.password_salt, row.password_iterations);
  if (!constantTimeEqual(candidate, row.password_hash)) {
    const attempts = Number(row.failed_attempts || 0) + 1;
    try {
      await env.DB.prepare("UPDATE email_auth_credentials SET failed_attempts=?,locked_until=?,updated_at=? WHERE user_id=?")
        .bind(attempts >= 10 ? 0 : attempts, attempts >= 10 ? now + 900 : null, now, row.id).run();
    } catch (error) {
      if (!isD1WriteCapacityError(error)) throw error;
      // The in-memory quota fallback rate limiter still throttles repeated attempts.
    }
    return failure("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }
  if (row.status !== "active" || !row.email_verified) {
    return failure("EMAIL_VERIFICATION_REQUIRED", "Verify your Testagram email address before signing in. You can request a fresh verification email.", 403);
  }
  try {
    await env.DB.prepare("UPDATE email_auth_credentials SET failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?")
      .bind(now, row.id).run();
  } catch (error) {
    if (!isD1WriteCapacityError(error)) throw error;
  }
  if (request.headers.get("X-Testagram-Client") === "mobile") {
    const data = await issueMobileSession(env, row.id);
    return json({ ok: true, data });
  }
  const cookie = await issueWebSession(env, row.id);
  const headers = new Headers({ "set-cookie": cookie });
  return json({ ok: true, data: { user: { id: row.id, email: row.email, email_verified: true, display_name: row.display_name } } }, 200, headers);
}

export async function handleEmailAuthRequest(request: Request, env: EmailAuthEnv): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (path === "/api/auth/capabilities" && request.method === "GET") {
    return json({ ok: true, data: { emailPasswordEnabled: emailEnabled(env), googleSignInEnabled: true, emailVerificationRequired: true, passwordRecoveryEnabled: emailEnabled(env) } });
  }
  if (!path.startsWith("/api/auth/")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (!emailEnabled(env)) return failure("EMAIL_AUTH_DISABLED", "Email and password authentication is not available yet. Google sign-in remains available.", 503);
  if (request.method !== "POST") return failure("METHOD_NOT_ALLOWED", "This authentication method is not supported.", 405);
  if (!await authBodyWithinLimit(request)) return failure("REQUEST_TOO_LARGE", "That authentication request is too large. Check the details and try again.", 413);
  try {
    switch (path) {
      case "/api/auth/signup": return await handleSignup(request, env);
      case "/api/auth/login": return await handleLogin(request, env);
      case "/api/auth/verify-email": return await handleVerify(request, env);
      case "/api/auth/resend-verification": return await handleResend(request, env);
      case "/api/auth/forgot-password": return await handleForgot(request, env);
      case "/api/auth/reset-password": return await handleReset(request, env);
      default: return failure("AUTH_ROUTE_NOT_FOUND", "This authentication route does not exist.", 404);
    }
  } catch (error) {
    const code = error instanceof Error ? error.message : "unknown";
    console.error("Testagram email authentication request failed", code);
    return failure("AUTH_SERVICE_UNAVAILABLE", "Testagram could not complete that authentication request. Please try again.", 503);
  }
}
