CREATE TABLE IF NOT EXISTS answer_citations (
 id TEXT PRIMARY KEY,
 answer_id TEXT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
 submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 url TEXT NOT NULL CHECK(length(url) BETWEEN 8 AND 2048),
 title TEXT NOT NULL DEFAULT '' CHECK(length(title)<=180),
 source_name TEXT NOT NULL DEFAULT '' CHECK(length(source_name)<=120),
 excerpt TEXT NOT NULL DEFAULT '' CHECK(length(excerpt)<=600),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(answer_id,url)
);
CREATE INDEX IF NOT EXISTS idx_answer_citations_answer_created
 ON answer_citations(answer_id,created_at ASC);
