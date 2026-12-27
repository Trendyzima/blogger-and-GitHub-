-- Idempotency ledger for the narrowly allowlisted Instabox reaction.set.v1 command.
-- This stores only command metadata; it is not a second reaction database.
CREATE TABLE IF NOT EXISTS d1_journal_applied_commands (
  command_id TEXT PRIMARY KEY,
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64),
  actor_id TEXT NOT NULL,
  post_key TEXT NOT NULL,
  liked INTEGER NOT NULL CHECK(liked IN (0,1)),
  notify_like INTEGER NOT NULL DEFAULT 0 CHECK(notify_like IN (0,1)),
  applied_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_d1_journal_applied_commands_retention
  ON d1_journal_applied_commands(applied_at);
