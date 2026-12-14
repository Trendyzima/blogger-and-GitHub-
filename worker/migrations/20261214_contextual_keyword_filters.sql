CREATE TABLE IF NOT EXISTS muted_keyword_rules(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 keyword TEXT NOT NULL CHECK(length(keyword)>=2 AND length(keyword)<=80),
 contexts_json TEXT NOT NULL DEFAULT '["home","public","search","notifications","threads","profiles","media","conversations"]',
 whole_word INTEGER NOT NULL DEFAULT 0 CHECK(whole_word IN (0,1)),
 expires_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,keyword)
);
CREATE INDEX IF NOT EXISTS idx_muted_keyword_rules_expiry ON muted_keyword_rules(user_id,expires_at);
INSERT OR IGNORE INTO muted_keyword_rules(user_id,keyword,contexts_json,whole_word,expires_at,created_at)
SELECT user_id,keyword,'["home","public","search","notifications","threads","profiles","media","conversations"]',0,NULL,created_at
FROM muted_keywords;
