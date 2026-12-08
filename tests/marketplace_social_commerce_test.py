import pathlib
import sqlite3
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
SCHEMA=(ROOT/"worker/schema.sql").read_text()
MIGRATION=(ROOT/"worker/migrations/20261209_marketplace_social_commerce.sql").read_text()
WORKER=(ROOT/"worker/index.ts").read_text()
UI=(ROOT/"src/marketplace.tsx").read_text()

class MarketplaceSocialCommerceTests(unittest.TestCase):
    def test_fresh_schema_and_upgrade_migration_are_idempotent(self):
        for source in (SCHEMA,MIGRATION):
            db=sqlite3.connect(":memory:")
            db.execute("PRAGMA foreign_keys=ON")
            if source is MIGRATION:
                db.executescript("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE market_products(id TEXT PRIMARY KEY,seller_id TEXT REFERENCES users(id),title TEXT); CREATE TABLE market_orders(id TEXT PRIMARY KEY,buyer_id TEXT REFERENCES users(id),status TEXT); CREATE TABLE market_order_items(id TEXT PRIMARY KEY,order_id TEXT REFERENCES market_orders(id),product_id TEXT REFERENCES market_products(id));")
            db.executescript(source)
            db.executescript(source)
            names={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertTrue({"market_saved_products","market_collections","market_collection_items","market_product_questions","market_product_reviews","market_review_helpful"}.issubset(names))
            db.close()

    def test_wishlist_collections_and_review_constraints(self):
        db=sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE market_products(id TEXT PRIMARY KEY,seller_id TEXT REFERENCES users(id)); CREATE TABLE market_orders(id TEXT PRIMARY KEY,buyer_id TEXT REFERENCES users(id),status TEXT);")
        db.executescript(MIGRATION)
        db.executemany("INSERT INTO users(id) VALUES(?)",[("buyer",),("seller",)])
        db.execute("INSERT INTO market_products(id,seller_id) VALUES('p1','seller')")
        db.execute("INSERT INTO market_saved_products(user_id,product_id) VALUES('buyer','p1')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO market_saved_products(user_id,product_id) VALUES('buyer','p1')")
        db.execute("INSERT INTO market_collections(id,owner_id,name,visibility) VALUES('c1','buyer','Gift ideas','public')")
        db.execute("INSERT INTO market_collection_items(collection_id,product_id,added_by) VALUES('c1','p1','buyer')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO market_collection_items(collection_id,product_id,added_by) VALUES('c1','p1','buyer')")
        db.execute("INSERT INTO market_orders(id,buyer_id,status) VALUES('o1','buyer','delivered')")
        db.execute("INSERT INTO market_product_reviews(id,product_id,order_id,reviewer_id,rating,review) VALUES('r1','p1','o1','buyer',5,'Excellent')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO market_product_reviews(id,product_id,order_id,reviewer_id,rating) VALUES('r2','p1','o1','buyer',6)")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO market_product_reviews(id,product_id,order_id,reviewer_id,rating) VALUES('r3','p1','o1','buyer',5)")
        db.execute("DELETE FROM market_products WHERE id='p1'")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM market_saved_products").fetchone()[0],0)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM market_collection_items").fetchone()[0],0)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM market_product_questions").fetchone()[0],0)
        db.close()

    def test_verified_review_and_seller_only_answers_are_server_enforced(self):
        self.assertIn("o.status='delivered' AND i.product_id=?",WORKER)
        self.assertIn("q.seller_id!==me.id",WORKER)
        self.assertIn("Only buyers with a delivered order containing this product can review it.",WORKER)
        self.assertIn("Only the product seller can answer this question.",WORKER)

    def test_wishlist_and_collection_access_is_account_scoped(self):
        self.assertIn("WHERE s.user_id=?",WORKER)
        self.assertIn("c.visibility='public' OR c.owner_id=?",WORKER)
        self.assertIn("WHERE id=? AND owner_id=?",WORKER)

    def test_social_commerce_and_seller_tools_are_connected_to_ui(self):
        for token in ("Saved (","Questions & answers","Buyer reviews","Verified-purchase review","Seller workspace","Your listings","Submit for review","View products","/api/market/wishlist","/api/market/collections","/api/market/seller/insights","/api/market/seller/products"):
            self.assertIn(token,UI)

if __name__=="__main__":
    unittest.main()
