#!/usr/bin/env bash
set -euo pipefail

# Authentication-only schema audit; all remote statements below are SELECT-only.
DB_ARGS=(d1 execute blueski-core --remote --config ./wrangler.toml)
echo "Authentication migration ledger (migration names and timestamps only):"
npx wrangler "${DB_ARGS[@]}" --json --command="SELECT name, applied_at FROM d1_migrations ORDER BY name"
missing=0
probe() {
  local label="$1" sql="$2" output
  if output=$(npx wrangler "${DB_ARGS[@]}" --command="$sql" 2>&1); then
    echo "PASS: $label"
  elif grep -Eqi "no such table|no such column|no such index|has no column named" <<<"$output"; then
    echo "MISSING/DRIFT: $label"
    missing=$((missing+1))
  else
    echo "AUDIT ERROR: $label"
    printf '%s\n' "$output"
    exit 1
  fi
}
probe "email credential storage" "SELECT user_id,email,password_hash,password_salt,password_iterations,status,failed_attempts,locked_until,created_at,updated_at FROM email_auth_credentials LIMIT 0"
probe "email verification and password-reset tokens" "SELECT id,user_id,email,purpose,token_hash,code_hash,expires_at,created_at,consumed_at FROM email_auth_tokens LIMIT 0"
probe "email terms and privacy consents" "SELECT user_id,terms_version,privacy_version,age_confirmed_at,accepted_at FROM email_auth_consents LIMIT 0"
probe "Google OAuth single-use transactions" "SELECT state_hash,encrypted_code_verifier,expires_at,created_at FROM google_oauth_transactions LIMIT 0"
probe "Blogger onboarding and Google identity state" "SELECT user_id,status,last_error_code,google_email,google_identity_verified_at,created_at,updated_at FROM blogger_onboarding LIMIT 0"
probe "server-side session-family revocations" "SELECT revocation_key,user_id,expires_at,revoked_at FROM auth_session_revocations LIMIT 0"
probe "cookie sessions" "SELECT id_hash,user_id,expires_at,created_at FROM sessions LIMIT 0"
probe "mobile session and refresh-token durability" "SELECT s.session_id,s.user_id,s.access_token_hash,s.access_expires_at,s.revoked_at,r.token_hash,r.expires_at,r.consumed_at,r.revoked_at FROM mobile_sessions s LEFT JOIN mobile_refresh_tokens r ON r.session_id=s.session_id LIMIT 0"
echo "Authentication schema missing/incompatible contracts: $missing"
if [[ "$missing" -gt 0 ]]; then exit 1; fi
