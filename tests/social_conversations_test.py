"""D1 schema contract for recursively nested Testagram conversations."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))

db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('u1','s1','one@example.test',1,'One')")
db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES('u2','s2','two@example.test',1,'Two')")
db.execute("INSERT INTO social_comments(id,user_id,post_key,body) VALUES('root','u1','https://testagram.site/post/1','Root comment')")
db.execute("INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body) VALUES('r1','root',NULL,'u2','First level')")
db.execute("INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body) VALUES('r2','root','r1','u1','Second level')")
db.execute("INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body) VALUES('r3','root','r2','u2','Third level')")
db.execute("INSERT INTO social_comment_replies(id,parent_comment_id,parent_reply_id,user_id,body) VALUES('r4','root','r3','u1','Fourth level')")

tree = db.execute("""WITH RECURSIVE reply_tree(root_id,id,depth) AS (
 SELECT parent_comment_id,id,1 FROM social_comment_replies WHERE status='visible' AND parent_reply_id IS NULL
 UNION ALL
 SELECT child.parent_comment_id,child.id,parent.depth+1 FROM social_comment_replies child
 JOIN reply_tree parent ON child.parent_reply_id=parent.id WHERE child.status='visible'
) SELECT id,depth FROM reply_tree WHERE root_id='root' ORDER BY depth,id""").fetchall()
assert tree == [('r1', 1), ('r2', 2), ('r3', 3), ('r4', 4)]

direct = db.execute("SELECT COUNT(*) FROM social_comment_replies WHERE parent_comment_id='root' AND parent_reply_id IS NULL AND status='visible'").fetchone()[0]
total = db.execute("WITH RECURSIVE t(id) AS (SELECT id FROM social_comment_replies WHERE parent_comment_id='root' AND parent_reply_id IS NULL AND status='visible' UNION ALL SELECT c.id FROM social_comment_replies c JOIN t ON c.parent_reply_id=t.id WHERE c.status='visible') SELECT COUNT(*) FROM t").fetchone()[0]
assert direct == 1 and total == 4

db.execute("""WITH RECURSIVE t(id) AS (
 SELECT id FROM social_comment_replies WHERE id='r2' AND status='visible'
 UNION ALL SELECT c.id FROM social_comment_replies c JOIN t ON c.parent_reply_id=t.id WHERE c.status='visible'
) UPDATE social_comment_replies SET status='deleted' WHERE id IN (SELECT id FROM t)""")
remaining = db.execute("""WITH RECURSIVE t(id) AS (
 SELECT id FROM social_comment_replies WHERE parent_comment_id='root' AND parent_reply_id IS NULL AND status='visible'
 UNION ALL SELECT c.id FROM social_comment_replies c JOIN t ON c.parent_reply_id=t.id WHERE c.status='visible'
) SELECT COUNT(*) FROM t""").fetchone()[0]
assert remaining == 1
