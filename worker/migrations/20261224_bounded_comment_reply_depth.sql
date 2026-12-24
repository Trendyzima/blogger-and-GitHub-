-- Bound recursive local comment replies to eight levels.
-- Top-level replies are level 1; replies to a level-8 item are rejected.
-- This protects recursive reads, moderation traversal, deletion and notification work.
CREATE TRIGGER IF NOT EXISTS social_comment_replies_depth_limit_insert
BEFORE INSERT ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND (
 WITH RECURSIVE ancestors(id,parent_reply_id,depth) AS (
  SELECT id,parent_reply_id,1 FROM social_comment_replies
  WHERE id=NEW.parent_reply_id AND status='visible'
  UNION ALL
  SELECT parent.id,parent.parent_reply_id,ancestors.depth+1
  FROM social_comment_replies parent
  JOIN ancestors ON parent.id=ancestors.parent_reply_id
  WHERE parent.status='visible'
 )
 SELECT COALESCE(MAX(depth),0) FROM ancestors
) >= 8
BEGIN
 SELECT RAISE(ABORT,'reply nesting exceeds maximum depth of 8');
END;

CREATE TRIGGER IF NOT EXISTS social_comment_replies_depth_limit_update
BEFORE UPDATE OF parent_reply_id ON social_comment_replies
WHEN NEW.parent_reply_id IS NOT NULL AND (
 WITH RECURSIVE ancestors(id,parent_reply_id,depth) AS (
  SELECT id,parent_reply_id,1 FROM social_comment_replies
  WHERE id=NEW.parent_reply_id AND status='visible'
  UNION ALL
  SELECT parent.id,parent.parent_reply_id,ancestors.depth+1
  FROM social_comment_replies parent
  JOIN ancestors ON parent.id=ancestors.parent_reply_id
  WHERE parent.status='visible'
 )
 SELECT COALESCE(MAX(depth),0) FROM ancestors
) >= 8
BEGIN
 SELECT RAISE(ABORT,'reply nesting exceeds maximum depth of 8');
END;
