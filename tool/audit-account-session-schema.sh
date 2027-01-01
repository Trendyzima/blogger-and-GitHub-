#!/usr/bin/env bash
set -euo pipefail

: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is required for the read-only production D1 audit}"
: "${CLOUDFLARE_ACCOUNT_ID:?CLOUDFLARE_ACCOUNT_ID is required for the read-only production D1 audit}"

DB_ARGS=(d1 execute blueski-core --remote --config ./wrangler.toml)
missing=0
: > "$RUNNER_TEMP/account-session-schema-missing.txt"

probe() {
  local label="$1"
  local sql="$2"
  local result
  if result=$(npx wrangler "${DB_ARGS[@]}" --command="$sql" 2>&1); then
    echo "PASS: $label"
  elif grep -Eqi "no such table|no such column|no such view|has no column named" <<<"$result"; then
    echo "MISSING/DRIFT: $label"
    printf -- '- %s\n' "$label" >> "$RUNNER_TEMP/account-session-schema-missing.txt"
    missing=$((missing+1))
  else
    echo "AUDIT ERROR: $label"
    printf '%s\n' "$result"
    exit 1
  fi
}

echo "Checking only schema metadata used by web Google OAuth start/callback and the signed-in /api/me account bootstrap."
echo "Every query is SELECT ... LIMIT 0; no member rows or Blogger records are read or changed."
probe "users account identity columns" "SELECT id,google_sub,email,email_verified,display_name,avatar_url,locale FROM users LIMIT 0"
probe "web Google OAuth transaction storage" "SELECT state_hash,encrypted_code_verifier,expires_at,created_at FROM google_oauth_transactions LIMIT 0"
probe "database-backed OAuth start rate-limit storage" "SELECT bucket_key,window_start,hits FROM rate_limits LIMIT 0"
probe "cookie session storage" "SELECT id_hash,user_id,expires_at,created_at FROM sessions LIMIT 0"
probe "mobile access session storage" "SELECT session_id,user_id,access_token_hash,access_expires_at,created_at,revoked_at FROM mobile_sessions LIMIT 0"
probe "mobile refresh rotation storage" "SELECT token_hash,session_id,expires_at,created_at,consumed_at,revoked_at FROM mobile_refresh_tokens LIMIT 0"
probe "signed session-family revocation ledger" "SELECT revocation_key,user_id,expires_at,revoked_at FROM auth_session_revocations LIMIT 0"
probe "verified email identity" "SELECT id,user_id,email,is_primary,verified_at,source FROM testagram_email_identities LIMIT 0"
probe "media identity" "SELECT id,user_id,identity_key,status,created_at FROM testagram_media_identities LIMIT 0"
probe "Blogger OAuth grant lookup" "SELECT user_id,encrypted_refresh_token FROM oauth_credentials LIMIT 0"
probe "member-owned Blogger connections" "SELECT blog_id,user_id,name,url,role FROM connected_blogs LIMIT 0"
probe "Blogger onboarding state" "SELECT user_id,status,last_error_code,google_sub,google_email,google_identity_verified_at,updated_at FROM blogger_onboarding LIMIT 0"
probe "permanent Testagram profile" "SELECT user_id,handle,bio FROM testagram_profiles LIMIT 0"
probe "Testagram member-profile read model" "SELECT user_id,username,bio,blogger_profile_url FROM testagram_member_profiles LIMIT 0"
probe "member profile details" "SELECT user_id,website,location,cover_url FROM member_profile_details LIMIT 0"
probe "member profile branding" "SELECT user_id,avatar_url FROM member_profile_branding LIMIT 0"
probe "member profile privacy and verification controls" "SELECT user_id,is_private,pinned_post_key,verified_at FROM member_profile_controls LIMIT 0"

{
  echo "## Production account-session D1 schema audit"
  echo
  echo "- Missing/incompatible account-bootstrap contracts: **$missing**"
  if [[ "$missing" -gt 0 ]]; then
    cat "$RUNNER_TEMP/account-session-schema-missing.txt"
  else
    echo "All account-bootstrap schema contracts passed."
  fi
  echo
  echo "Read-only schema probes only; no account/member rows, Blogger ownership, or routes were modified."
} >> "$GITHUB_STEP_SUMMARY"

if [[ "$missing" -gt 0 ]]; then
  echo "FAIL: production D1 is missing $missing account-session schema contracts."
  exit 1
fi
echo "PASS: all signed-in account-bootstrap schema contracts are present."
