-- Social commerce: saved products, collaborative collections, product Q&A and verified reviews.
CREATE TABLE IF NOT EXISTS market_saved_products(
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_saved_user ON market_saved_products(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_collections(
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 80),
 description TEXT NOT NULL DEFAULT '',
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_collections_owner ON market_collections(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS market_collection_items(
 collection_id TEXT NOT NULL REFERENCES market_collections(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 added_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(collection_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_market_collection_items_product ON market_collection_items(product_id);
CREATE TABLE IF NOT EXISTS market_product_questions(
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 asker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 question TEXT NOT NULL CHECK(length(question) BETWEEN 8 AND 1000),
 answer TEXT,
 answered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 answered_at TEXT,
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_questions_product ON market_product_questions(product_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_questions_asker ON market_product_questions(asker_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_product_reviews(
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
 order_id TEXT NOT NULL REFERENCES market_orders(id) ON DELETE CASCADE,
 reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 review TEXT NOT NULL DEFAULT '' CHECK(length(review)<=2000),
 status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(product_id,reviewer_id,order_id)
);
CREATE INDEX IF NOT EXISTS idx_market_reviews_product ON market_product_reviews(product_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_reviews_reviewer ON market_product_reviews(reviewer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS market_review_helpful(
 review_id TEXT NOT NULL REFERENCES market_product_reviews(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(review_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_market_review_helpful_user ON market_review_helpful(user_id,created_at DESC);
