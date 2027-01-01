#!/usr/bin/env bash
set -euo pipefail

D1_CONFIG_PATH="${D1_CONFIG_PATH:-./wrangler.toml}"
DB_ARGS=(d1 execute blueski-core --remote --config "$D1_CONFIG_PATH")
echo "Production D1 object inventory (schema metadata only; no member records):"
npx wrangler "${DB_ARGS[@]}" --command="SELECT type,name,tbl_name FROM sqlite_master WHERE type IN ('table','view','index','trigger') AND name NOT LIKE 'sqlite_%' ORDER BY type,name"

echo "Checking critical Worker schema contracts using SELECT-only probes:"
missing=0
: > "$RUNNER_TEMP/d1-missing.txt"
probe() {
  local label="$1" migration="$2" sql="$3" result
  if result=$(npx wrangler "${DB_ARGS[@]}" --command="$sql" 2>&1); then
    echo "PASS: $label"
  elif grep -Eqi "no such table|no such column|no such index|has no column named|malformed JSON" <<<"$result"; then
    echo "MISSING/DRIFT: $label | candidate repair: $migration"
    missing=$((missing+1))
    printf -- '- %s -> %s\n' "$label" "$migration" >> "$RUNNER_TEMP/d1-missing.txt"
  else
    echo "AUDIT ERROR while checking $label:"
    printf '%s\n' "$result"
    exit 1
  fi
}

probe "users account identity and public feed author projection" "worker/schema.sql" "SELECT id,google_sub,email,email_verified,display_name,avatar_url FROM users LIMIT 0"
probe "cookie session storage" "worker/schema.sql" "SELECT id_hash,user_id,expires_at,created_at FROM sessions LIMIT 0"
probe "permanent Testagram handles" "20261210_testagram_permanent_handles.sql" "SELECT user_id,handle,bio FROM testagram_profiles LIMIT 0"
probe "unified member profile view" "20261210_testagram_permanent_handles.sql" "SELECT user_id,username,bio,blogger_profile_url FROM testagram_member_profiles LIMIT 0"
probe "verified email identity" "20261209_testagram_universal_identity.sql" "SELECT id,user_id,email,is_primary,verified_at FROM testagram_email_identities LIMIT 0"
probe "Blogger media identity" "20261209_testagram_universal_identity.sql" "SELECT id,user_id,identity_key,status FROM testagram_media_identities LIMIT 0"
probe "Blogger media destinations" "20261209_testagram_universal_identity.sql" "SELECT id,media_identity_id,provider,blog_id,status FROM testagram_media_storage_destinations LIMIT 0"
probe "native mobile sessions" "20261216_mobile_auth.sql" "SELECT session_id,user_id,access_token_hash,access_expires_at,revoked_at FROM mobile_sessions LIMIT 0"
probe "native mobile refresh tokens" "20261216_mobile_auth.sql" "SELECT token_hash,session_id,expires_at,consumed_at,revoked_at FROM mobile_refresh_tokens LIMIT 0"
probe "mobile Blogger OAuth transactions" "20261218_mobile_blogger_oauth_transactions.sql" "SELECT state_hash,user_id,encrypted_code_verifier,expires_at FROM mobile_blogger_oauth_transactions LIMIT 0"
probe "member profile details base table" "worker/schema.sql" "SELECT user_id,website,location,cover_url FROM member_profile_details LIMIT 0"
probe "member profile presentation columns" "20261219_member_profile_details.sql (only if the base table exists)" "SELECT headline,pronouns,profile_category,profile_fields_json,social_links_json FROM member_profile_details LIMIT 0"
probe "published policy document records" "20261222_dynamic_legal_documents.sql" "SELECT slug,version,published,updated_at FROM legal_documents LIMIT 0"
probe "local comment reply hierarchy" "20261208_recursive_social_comment_replies.sql" "SELECT id,parent_reply_id FROM social_comment_replies LIMIT 0"
probe "bounded comment reply triggers" "20261224_bounded_comment_reply_depth.sql" "SELECT CASE WHEN COUNT(*)=2 THEN 1 ELSE json_extract('invalid-json', char(36)) END FROM sqlite_master WHERE type='trigger' AND name IN ('social_comment_replies_depth_limit_insert','social_comment_replies_depth_limit_update')"
probe "connected member-owned Blogger blogs" "worker/schema.sql" "SELECT blog_id,user_id,role FROM connected_blogs LIMIT 0"
probe "encrypted Blogger OAuth credentials" "worker/schema.sql" "SELECT user_id,encrypted_refresh_token FROM oauth_credentials LIMIT 0"
probe "Blogger post ownership map" "worker/schema.sql" "SELECT post_key,owner_id,blog_id,blogger_post_id FROM blogger_post_owners LIMIT 0"
probe "Blogger video sync lease and retry state" "20261211_public_video_discovery.sql / 20261218_blogger_sync_lease_retry.sql" "SELECT page_token,completed,last_synced_at,lease_token,lease_expires_at,retry_after,failure_count,last_error_code FROM blogger_video_sync_state LIMIT 0"
probe "Blogger public feed schema" "20261211_public_video_discovery.sql / 20261211_indexed_public_video_classification.sql" "SELECT post_key,owner_id,blog_id,content_html,thumbnail_url,has_video FROM blogger_public_posts LIMIT 0"

# Probe every table/view and column touched by /api/public/posts. These SELECT-only
# checks distinguish a stale Worker from a D1 schema that cannot execute the live
# unified-feed query. LIMIT 0 reads schema metadata without returning member rows.
probe "unified public feed Blogger projection" "20261211_public_video_discovery.sql / 20261211_shared_public_ingestion_topics.sql" "SELECT post_key,title,content_html,labels_json,published_at,source_updated_at,owner_id,blog_id FROM blogger_public_posts LIMIT 0"
probe "Public feed generation revision table" "20261231_public_feed_generation.sql" "SELECT id, revision, updated_at FROM blogger_public_feed_revision LIMIT 0"
probe "Public feed generation singleton revision row" "20261231_public_feed_generation.sql" "SELECT CASE WHEN COUNT(*) = 1 AND MIN(revision) >= 1 THEN 1 ELSE json_extract('invalid-json', 'probe "unified public feed native-post projection" "worker/schema.sql and native-post migrations" "SELECT post_key,title,content_html,labels_json,published_at,updated_at,owner_id,status FROM testagram_native_posts LIMIT 0"
probe "unified public feed YouTube projection" "20261213_youtube_source_sync.sql and follow-up YouTube migrations" "SELECT canonical_url,title,published_at,metadata_refreshed_at,owner_id,video_id,thumbnail_url,excluded_at,privacy_status,embeddable,is_testagram_upload FROM youtube_public_videos LIMIT 0"
probe "unified public feed account and privacy joins" "worker/schema.sql" "SELECT u.id,u.display_name,c.user_id,c.is_private FROM users u LEFT JOIN member_profile_controls c ON c.user_id=u.id LIMIT 0"
probe "unified public feed connected-blog ownership join" "worker/schema.sql" "SELECT blog_id,user_id,role FROM connected_blogs LIMIT 0"
probe "unified public feed member profile view" "20261210_testagram_permanent_handles.sql" "SELECT user_id,blogger_profile_url FROM testagram_member_profiles LIMIT 0"
probe "unified public feed profile branding join" "member profile branding migration" "SELECT user_id,avatar_url FROM member_profile_branding LIMIT 0"
probe "dynamic legal document publication rows" "20261222_dynamic_legal_documents.sql" "SELECT slug,version,published,updated_at FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy') LIMIT 0"
# The row-count assertion is read-only and reports aggregate metadata only.
if result=$(npx wrangler "${DB_ARGS[@]}" --json --command="SELECT COUNT(*) AS total, SUM(CASE WHEN published=1 AND version='2026-12-22.1' AND length(content_html)>0 THEN 1 ELSE 0 END) AS approved FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy')" 2>&1); then
  if jq -e '[.. | objects | select(has("total") and has("approved")) | select(.total == 3 and .approved == 3)] | length > 0' <<<"$result" >/dev/null; then
    echo "PASS: all three approved legal documents are published."
  else
    echo "MISSING/DRIFT: legal_documents must contain all three published version 2026-12-22.1 rows."
    missing=$((missing+1))
    printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
  fi
elif grep -Eqi "no such table|no such column" <<<"$result"; then
  echo "MISSING/DRIFT: legal-document publication rows cannot be queried."
  missing=$((missing+1))
  printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
else
  echo "AUDIT ERROR while checking published legal-document rows:"
  printf '%s\n' "$result"
  exit 1
fi
probe "temporary VPS video-ingest state" "20261221_vps_video_ingest_state.sql" "SELECT user_id,blog_id,lease_token,lease_expires_at,retry_after FROM blogger_vps_video_ingest_state LIMIT 0"
probe "temporary VPS video-ingest candidates" "20261221_vps_video_ingest_state.sql" "SELECT id,user_id,blog_id,status,expires_at FROM blogger_vps_video_ingest_candidates LIMIT 0"

echo "Read-only schema contract audit finished. Missing/incompatible probes: $missing"
{
  echo "## Production D1 read-only schema audit"
  echo
  echo "Missing/incompatible contracts: **$missing**"
  if [[ "$missing" -gt 0 ]]; then
    cat "$RUNNER_TEMP/d1-missing.txt"
  else
    echo "All selected critical schema contracts passed."
  fi
  echo
  echo "This audit used read-only queries and did not apply migrations or modify production."
} >> "$GITHUB_STEP_SUMMARY"
echo "d1_schema_missing_contract_count=$missing" >> "$GITHUB_OUTPUT"
echo "d1_schema_audit_complete=true" >> "$GITHUB_OUTPUT"
if [[ "$missing" -gt 0 ]]; then
  echo "FAIL: the dedicated Blueski database is missing $missing required schema contracts."
  exit 1
fi
) END FROM blogger_public_feed_revision WHERE id = 1"
probe "Public feed generation invalidation triggers" "20261231_public_feed_generation.sql" "SELECT CASE WHEN COUNT(*) = 20 THEN 1 ELSE json_extract('invalid-json', 'probe "unified public feed native-post projection" "worker/schema.sql and native-post migrations" "SELECT post_key,title,content_html,labels_json,published_at,updated_at,owner_id,status FROM testagram_native_posts LIMIT 0"
probe "unified public feed YouTube projection" "20261213_youtube_source_sync.sql and follow-up YouTube migrations" "SELECT canonical_url,title,published_at,metadata_refreshed_at,owner_id,video_id,thumbnail_url,excluded_at,privacy_status,embeddable,is_testagram_upload FROM youtube_public_videos LIMIT 0"
probe "unified public feed account and privacy joins" "worker/schema.sql" "SELECT u.id,u.display_name,c.user_id,c.is_private FROM users u LEFT JOIN member_profile_controls c ON c.user_id=u.id LIMIT 0"
probe "unified public feed connected-blog ownership join" "worker/schema.sql" "SELECT blog_id,user_id,role FROM connected_blogs LIMIT 0"
probe "unified public feed member profile view" "20261210_testagram_permanent_handles.sql" "SELECT user_id,blogger_profile_url FROM testagram_member_profiles LIMIT 0"
probe "unified public feed profile branding join" "member profile branding migration" "SELECT user_id,avatar_url FROM member_profile_branding LIMIT 0"
probe "dynamic legal document publication rows" "20261222_dynamic_legal_documents.sql" "SELECT slug,version,published,updated_at FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy') LIMIT 0"
# The row-count assertion is read-only and reports aggregate metadata only.
if result=$(npx wrangler "${DB_ARGS[@]}" --json --command="SELECT COUNT(*) AS total, SUM(CASE WHEN published=1 AND version='2026-12-22.1' AND length(content_html)>0 THEN 1 ELSE 0 END) AS approved FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy')" 2>&1); then
  if jq -e '[.. | objects | select(has("total") and has("approved")) | select(.total == 3 and .approved == 3)] | length > 0' <<<"$result" >/dev/null; then
    echo "PASS: all three approved legal documents are published."
  else
    echo "MISSING/DRIFT: legal_documents must contain all three published version 2026-12-22.1 rows."
    missing=$((missing+1))
    printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
  fi
elif grep -Eqi "no such table|no such column" <<<"$result"; then
  echo "MISSING/DRIFT: legal-document publication rows cannot be queried."
  missing=$((missing+1))
  printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
else
  echo "AUDIT ERROR while checking published legal-document rows:"
  printf '%s\n' "$result"
  exit 1
fi
probe "temporary VPS video-ingest state" "20261221_vps_video_ingest_state.sql" "SELECT user_id,blog_id,lease_token,lease_expires_at,retry_after FROM blogger_vps_video_ingest_state LIMIT 0"
probe "temporary VPS video-ingest candidates" "20261221_vps_video_ingest_state.sql" "SELECT id,user_id,blog_id,status,expires_at FROM blogger_vps_video_ingest_candidates LIMIT 0"

echo "Read-only schema contract audit finished. Missing/incompatible probes: $missing"
{
  echo "## Production D1 read-only schema audit"
  echo
  echo "Missing/incompatible contracts: **$missing**"
  if [[ "$missing" -gt 0 ]]; then
    cat "$RUNNER_TEMP/d1-missing.txt"
  else
    echo "All selected critical schema contracts passed."
  fi
  echo
  echo "This audit used read-only queries and did not apply migrations or modify production."
} >> "$GITHUB_STEP_SUMMARY"
echo "d1_schema_missing_contract_count=$missing" >> "$GITHUB_OUTPUT"
echo "d1_schema_audit_complete=true" >> "$GITHUB_OUTPUT"
if [[ "$missing" -gt 0 ]]; then
  echo "FAIL: the dedicated Blueski database is missing $missing required schema contracts."
  exit 1
fi
) END FROM sqlite_master WHERE type = 'trigger' AND name IN ('trg_public_feed_gen_blog_connect', 'trg_public_feed_gen_blog_update', 'trg_public_feed_gen_blog_disconnect', 'trg_public_feed_gen_privacy_insert', 'trg_public_feed_gen_privacy_update', 'trg_public_feed_gen_privacy_delete', 'trg_public_feed_gen_author_update', 'trg_public_feed_gen_branding_insert', 'trg_public_feed_gen_branding_update', 'trg_public_feed_gen_branding_delete', 'trg_public_feed_gen_profile_update', 'trg_public_feed_gen_social_profile_update', 'trg_public_feed_gen_profile_insert', 'trg_public_feed_gen_profile_delete', 'trg_public_feed_gen_social_profile_insert', 'trg_public_feed_gen_social_profile_delete', 'trg_public_feed_gen_native_insert', 'trg_public_feed_gen_native_update', 'trg_public_feed_gen_native_delete', 'trg_public_feed_gen_youtube_visibility_update')"
probe "unified public feed native-post projection" "worker/schema.sql and native-post migrations" "SELECT post_key,title,content_html,labels_json,published_at,updated_at,owner_id,status FROM testagram_native_posts LIMIT 0"
probe "unified public feed YouTube projection" "20261213_youtube_source_sync.sql and follow-up YouTube migrations" "SELECT canonical_url,title,published_at,metadata_refreshed_at,owner_id,video_id,thumbnail_url,excluded_at,privacy_status,embeddable,is_testagram_upload FROM youtube_public_videos LIMIT 0"
probe "unified public feed account and privacy joins" "worker/schema.sql" "SELECT u.id,u.display_name,c.user_id,c.is_private FROM users u LEFT JOIN member_profile_controls c ON c.user_id=u.id LIMIT 0"
probe "unified public feed connected-blog ownership join" "worker/schema.sql" "SELECT blog_id,user_id,role FROM connected_blogs LIMIT 0"
probe "unified public feed member profile view" "20261210_testagram_permanent_handles.sql" "SELECT user_id,blogger_profile_url FROM testagram_member_profiles LIMIT 0"
probe "unified public feed profile branding join" "member profile branding migration" "SELECT user_id,avatar_url FROM member_profile_branding LIMIT 0"
probe "dynamic legal document publication rows" "20261222_dynamic_legal_documents.sql" "SELECT slug,version,published,updated_at FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy') LIMIT 0"
# The row-count assertion is read-only and reports aggregate metadata only.
if result=$(npx wrangler "${DB_ARGS[@]}" --json --command="SELECT COUNT(*) AS total, SUM(CASE WHEN published=1 AND version='2026-12-22.1' AND length(content_html)>0 THEN 1 ELSE 0 END) AS approved FROM legal_documents WHERE slug IN ('privacy','terms','blogger-media-policy')" 2>&1); then
  if jq -e '[.. | objects | select(has("total") and has("approved")) | select(.total == 3 and .approved == 3)] | length > 0' <<<"$result" >/dev/null; then
    echo "PASS: all three approved legal documents are published."
  else
    echo "MISSING/DRIFT: legal_documents must contain all three published version 2026-12-22.1 rows."
    missing=$((missing+1))
    printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
  fi
elif grep -Eqi "no such table|no such column" <<<"$result"; then
  echo "MISSING/DRIFT: legal-document publication rows cannot be queried."
  missing=$((missing+1))
  printf -- '- legal-document published rows -> 20261222_dynamic_legal_documents.sql (preserves existing rows)\n' >> "$RUNNER_TEMP/d1-missing.txt"
else
  echo "AUDIT ERROR while checking published legal-document rows:"
  printf '%s\n' "$result"
  exit 1
fi
probe "temporary VPS video-ingest state" "20261221_vps_video_ingest_state.sql" "SELECT user_id,blog_id,lease_token,lease_expires_at,retry_after FROM blogger_vps_video_ingest_state LIMIT 0"
probe "temporary VPS video-ingest candidates" "20261221_vps_video_ingest_state.sql" "SELECT id,user_id,blog_id,status,expires_at FROM blogger_vps_video_ingest_candidates LIMIT 0"

echo "Read-only schema contract audit finished. Missing/incompatible probes: $missing"
{
  echo "## Production D1 read-only schema audit"
  echo
  echo "Missing/incompatible contracts: **$missing**"
  if [[ "$missing" -gt 0 ]]; then
    cat "$RUNNER_TEMP/d1-missing.txt"
  else
    echo "All selected critical schema contracts passed."
  fi
  echo
  echo "This audit used read-only queries and did not apply migrations or modify production."
} >> "$GITHUB_STEP_SUMMARY"
echo "d1_schema_missing_contract_count=$missing" >> "$GITHUB_OUTPUT"
echo "d1_schema_audit_complete=true" >> "$GITHUB_OUTPUT"
if [[ "$missing" -gt 0 ]]; then
  echo "FAIL: the dedicated Blueski database is missing $missing required schema contracts."
  exit 1
fi
