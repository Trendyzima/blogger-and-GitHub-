from pathlib import Path
import re
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[1]


class SocialDiscoveryPersonalizedFeedsTests(unittest.TestCase):
    def setUp(self):
        self.worker = (ROOT / "worker" / "index.ts").read_text(encoding="utf-8")
        self.schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
        self.app = (ROOT / "src" / "main.tsx").read_text(encoding="utf-8")
        self.feed_directory = (ROOT / "src" / "feed-directory.tsx").read_text(encoding="utf-8")
        self.deploy = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")

    def test_home_exposes_distinct_first_party_and_federated_timelines(self):
        self.assertIn('"local" | "federated"', self.app)
        self.assertIn('view==="local"', self.app)
        self.assertIn('view==="federated"', self.app)
        self.assertIn('(view==="latest"||view==="local"||(view==="following"&&followingProfiles.includes(p.authorUrl))', self.app)
        self.assertIn('(view==="latest"||(view==="following"&&post.personalized)||view==="federated"||(view==="saved"&&saved.includes(post.url)))', self.app)
        self.assertIn('return combined.filter(entry=>entry.source==="blogger")', self.app)
        self.assertIn('return combined.filter(entry=>entry.source==="federation")', self.app)
        self.assertIn('setView("local")', self.app)
        self.assertIn('onClick={()=>selectMoreFeed("local")}', self.app)
        self.assertIn('setView("federated")', self.app)
        self.assertIn('onClick={()=>selectMoreFeed("federated")}', self.app)

    def test_user_feed_preferences_are_account_scoped_and_persisted(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS user_feed_preferences", self.schema)
        self.assertIn('if(p==="/api/feed-preferences"&&(r.method==="GET"||r.method==="PUT"))', self.worker)
        self.assertIn('if(!me)return json({error:"Sign in required"},401)', self.worker)
        self.assertIn('Only feeds you own or follow can be pinned', self.worker)
        self.assertIn('The default feed must be one of your pinned feeds', self.worker)
        self.assertIn("ON CONFLICT(user_id) DO UPDATE SET pinned_feed_ids_json=excluded.pinned_feed_ids_json", self.worker)
        self.assertIn("user_feed_preferences", self.deploy)

    def test_gemini_semantic_feed_cache_is_shared_content_only_and_expiring(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS feed_topic_annotations", self.schema)
        self.assertIn("idx_feed_topic_annotations_expiry", self.schema)
        self.assertIn("feedTopicCacheKey", self.worker)
        self.assertIn("expires_at>CURRENT_TIMESTAMP", self.worker)
        self.assertIn("datetime('now','+7 days')", self.worker)
        self.assertIn("cachedCount", self.worker)
        self.assertIn("infer sensitive personal traits", self.worker)
        self.assertIn("feed_topic_annotations", self.deploy)

    def test_account_feed_learning_sync_is_scoped_bounded_and_time_limited(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS user_feed_learning", self.schema)
        self.assertIn("reading_signals_json", self.schema)
        self.assertIn('if(p==="/api/feed-learning"&&(r.method==="GET"||r.method==="PUT"))', self.worker)
        start = self.worker.index('if(p==="/api/feed-learning"')
        end = self.worker.index('if(p==="/api/custom-feeds"', start)
        route = self.worker[start:end]
        self.assertIn("WHERE user_id=?", route)
        self.assertIn("readAuthors", route)
        self.assertIn("engagedTopics", route)
        self.assertIn("24*60*60*1000", route)
        self.assertIn("slice(-500)", route)
        self.assertIn("slice(-300)", route)
        self.assertIn("credentials:\"include\"", self.app)
        self.assertIn('"/api/feed-learning"', self.app)
        self.assertIn("feedLearningReadyUser", self.app)
        self.assertIn("syncedReadAuthors", self.app)
        self.assertIn("user_feed_learning", self.deploy)

        match = re.search(r"CREATE TABLE IF NOT EXISTS user_feed_learning\([\s\S]*?\);", self.schema)
        self.assertIsNotNone(match)
        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE users(id TEXT PRIMARY KEY)")
        db.executescript(match.group(0))
        db.executemany("INSERT INTO users(id) VALUES(?)", [("member-a",), ("member-b",)])
        db.execute("INSERT INTO user_feed_learning(user_id,not_interested_ids_json) VALUES(?,?)", ("member-a", '["post-a"]'))
        self.assertEqual(db.execute("SELECT not_interested_ids_json FROM user_feed_learning WHERE user_id=?", ("member-a",)).fetchone()[0], '["post-a"]')
        self.assertIsNone(db.execute("SELECT not_interested_ids_json FROM user_feed_learning WHERE user_id=?", ("member-b",)).fetchone())
        db.close()

    def test_feed_preferences_are_validated_and_bounded(self):
        self.assertIn('.slice(0,12)', self.worker)
        self.assertIn('length<=128', self.worker)
        self.assertIn('JSON.stringify(pinnedFeedIds)', self.worker)
        self.assertIn('json_each(?)', self.worker)

    def test_community_directory_supports_bounded_sorted_pages(self):
        route = self.worker[self.worker.index('if(p==="/api/communities"&&r.method==="GET"){'):]
        route = route[:route.index('if(p==="/api/communities"&&r.method==="POST")')]
        self.assertIn('u.searchParams.get("limit")||24', route)
        self.assertIn('u.searchParams.get("cursor")||0', route)
        self.assertIn('"popular","active","newest"', route)
        self.assertIn('LIMIT ? OFFSET ?', route)
        self.assertIn('nextCursor:hasMore?String(offset+limit):null', route)
        self.assertIn('aps.status=\'visible\'', route)

    def test_question_directory_uses_stable_keyset_pagination_and_whitelisted_sorts(self):
        route = self.worker[self.worker.index('if(p==="/api/questions"&&r.method==="GET"){'):]
        route = route[:route.index('if(p==="/api/questions"&&r.method==="POST")')]
        for sort in ('popular', 'newest', 'unanswered', 'votes'):
            self.assertIn(f'"{sort}"', route)
        self.assertIn('parts.length!==5', route)
        self.assertIn('cursorWhere="(created_at<? OR (created_at=? AND id<?))"', route)
        self.assertIn('cursorWhere="(answers>? OR (answers=? AND (created_at<? OR (created_at=? AND id<?))))"', route)
        self.assertIn('LIMIT ?', route)
        self.assertIn('nextCursor', route)
        self.assertIn("c.privacy='private'", route)
        self.assertIn("community_members m WHERE m.community_id=c.id AND m.user_id=?", route)
        self.assertIn("b.blocker_id=? AND b.blocked_id=q.user_id", route)
        self.assertIn("b.blocker_id=q.user_id AND b.blocked_id=?", route)
        related = self.worker[self.worker.index('if(p==="/api/questions/related"&&r.method==="GET"){'):]
        related = related[:related.index('if(p==="/api/answers/vote"')]
        self.assertIn("b.blocker_id=? AND b.blocked_id=q.user_id", related)
        self.assertIn("b.blocker_id=q.user_id AND b.blocked_id=?", related)

    def test_q_and_a_mutations_enforce_two_way_blocks(self):
        post_marker = self.worker.index("blockedQuestionAuthor")
        vote_marker = self.worker.index("blockedAnswerAuthor")
        answer_post = self.worker[max(0, post_marker - 450):post_marker + 450]
        answer_vote = self.worker[max(0, vote_marker - 450):vote_marker + 450]
        for route, marker in ((answer_post, "blockedQuestionAuthor"), (answer_vote, "blockedAnswerAuthor")):
            self.assertIn(marker, route)
            self.assertIn("SELECT 1 FROM user_blocks", route)
            self.assertIn("blocker_id=? AND blocked_id=?", route)
            self.assertIn("This discussion is unavailable", route)

        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE user_blocks(blocker_id TEXT,blocked_id TEXT)")
        db.executemany("INSERT INTO user_blocks VALUES(?,?)", [
            ("viewer", "question-author"), ("answer-author", "viewer")
        ])
        blocked = "SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)"
        self.assertIsNotNone(db.execute(blocked, ("viewer", "question-author", "question-author", "viewer")).fetchone())
        self.assertIsNotNone(db.execute(blocked, ("viewer", "answer-author", "answer-author", "viewer")).fetchone())
        self.assertIsNone(db.execute(blocked, ("other", "question-author", "question-author", "other")).fetchone())
        db.close()

    def test_question_keyset_query_executes_and_excludes_private_nonmember_content(self):
        route = self.worker[self.worker.index('if(p==="/api/questions"&&r.method==="GET"){'):]
        query_start = route.index('e.DB.prepare("WITH question_rows AS (') + len('e.DB.prepare("')
        query_end = route.index('").bind(', query_start)
        query = route[query_start:query_end].replace('"+cursorWhere+"', '1=1').replace('"+orderBy+"', 'answers DESC,upvotes DESC,created_at DESC,id DESC')
        db = sqlite3.connect(":memory:")
        db.executescript("""
          CREATE TABLE users(id TEXT PRIMARY KEY,display_name TEXT,avatar_url TEXT);
          CREATE TABLE member_profile_branding(user_id TEXT PRIMARY KEY,avatar_url TEXT);
          CREATE TABLE testagram_member_profiles(user_id TEXT PRIMARY KEY,username TEXT);
          CREATE TABLE questions(id TEXT PRIMARY KEY,user_id TEXT,title TEXT,body TEXT,topics TEXT,created_at TEXT,status TEXT);
          CREATE TABLE answers(id TEXT PRIMARY KEY,question_id TEXT,status TEXT);
          CREATE TABLE answer_votes(answer_id TEXT,user_id TEXT,value INTEGER);
          CREATE TABLE community_question_links(question_id TEXT,community_id TEXT);
          CREATE TABLE communities(id TEXT PRIMARY KEY,privacy TEXT);
          CREATE TABLE community_members(community_id TEXT,user_id TEXT);
          CREATE TABLE question_follows(question_id TEXT,user_id TEXT);
          CREATE TABLE followed_topics(user_id TEXT,topic_key TEXT,topic_name TEXT);
          CREATE TABLE user_blocks(blocker_id TEXT,blocked_id TEXT);
          INSERT INTO users VALUES
            ('author','Author',NULL),('viewer','Viewer',NULL),
            ('blocked-author','Blocked author',NULL),('blocking-author','Blocking author',NULL);
          INSERT INTO testagram_member_profiles VALUES
            ('author','author'),('viewer','viewer'),('blocked-author','blocked-author'),('blocking-author','blocking-author');
          INSERT INTO communities VALUES('private-room','private');
          INSERT INTO questions VALUES
            ('q1','author','Two answers','Body','topic','2026-12-08 08:00:00','open'),
            ('q2','author','One answer','Body','topic','2026-12-08 08:30:00','open'),
            ('q3','author','No answers A','Body','topic','2026-12-08 08:45:00','open'),
            ('q4','author','No answers B','Body','topic','2026-12-08 08:50:00','open'),
            ('private-q','author','Private question','Body','topic','2026-12-08 08:59:00','open'),
            ('q-blocked','blocked-author','Blocked author question','Body','topic','2026-12-07 08:00:00','open'),
            ('q-blocking','blocking-author','Blocking author question','Body','topic','2026-12-07 07:00:00','open');
          INSERT INTO user_blocks VALUES('viewer','blocked-author'),('blocking-author','viewer');
          INSERT INTO answers VALUES('a1','q1','visible'),('a2','q1','visible'),('a3','q2','visible');
          INSERT INTO answer_votes VALUES('a1','viewer',1),('a2','viewer',1),('a3','viewer',1);
          INSERT INTO community_question_links VALUES('private-q','private-room');
        """)
        common = ("viewer","viewer","","","%","%","%","%",0,"viewer",0,"viewer",0,"viewer","","%","viewer","viewer","viewer")
        first = db.execute(query, (*common, 3)).fetchall()
        self.assertEqual([row[0] for row in first], ["q1","q2","q4"])
        first_page, has_more = first[:2], len(first) > 2
        self.assertTrue(has_more)
        last = first_page[-1]
        cursor_where = "(answers<? OR (answers=? AND upvotes<?) OR (answers=? AND upvotes=? AND (created_at<? OR (created_at=? AND id<?))))"
        cursor_query = query.replace("WHERE 1=1 ORDER BY", "WHERE "+cursor_where+" ORDER BY")
        cursor_order = "answers DESC,upvotes DESC,created_at DESC,id DESC"
        cursor_query = cursor_query.replace("answers DESC,upvotes DESC,created_at DESC,id DESC LIMIT ?", cursor_order+" LIMIT ?")
        cursor_binds = (last[9],last[9],last[10],last[9],last[10],last[4],last[4],last[0])
        second = db.execute(cursor_query, (*common,*cursor_binds,3)).fetchall()
        self.assertEqual([row[0] for row in second], ["q4","q3"])
        self.assertNotIn("private-q", [row[0] for row in first+second])
        complete = db.execute(query, (*common, 20)).fetchall()
        visible_ids = [row[0] for row in complete]
        self.assertNotIn("q-blocked", visible_ids)
        self.assertNotIn("q-blocking", visible_ids)
        self.assertNotIn("private-q", visible_ids)

    def test_community_sorted_offset_query_executes_with_bounded_pages(self):
        route = self.worker[self.worker.index('if(p==="/api/communities"&&r.method==="GET"){'):]
        query_start = route.index('e.DB.prepare("SELECT c.id,c.name') + len('e.DB.prepare("')
        query_end = route.index('").bind(', query_start)
        query = route[query_start:query_end]
        db = sqlite3.connect(":memory:")
        db.executescript("""
          CREATE TABLE users(id TEXT PRIMARY KEY,display_name TEXT);
          CREATE TABLE communities(id TEXT PRIMARY KEY,name TEXT,slug TEXT,description TEXT,topic TEXT,privacy TEXT,created_at TEXT,status TEXT,owner_id TEXT);
          CREATE TABLE community_members(community_id TEXT,user_id TEXT);
          CREATE TABLE community_join_requests(community_id TEXT,user_id TEXT,status TEXT);
          CREATE TABLE community_settings(community_id TEXT,guidelines TEXT,welcome_message TEXT,allow_questions INTEGER,allow_member_posts INTEGER);
          CREATE TABLE community_posts(id TEXT,community_id TEXT,created_at TEXT);
          CREATE TABLE community_post_states(post_id TEXT,status TEXT);
          INSERT INTO users VALUES('owner','Owner'),('viewer','Viewer');
          INSERT INTO communities VALUES
            ('c1','Popular','popular','Desc','Tech','public','2026-12-01','active','owner'),
            ('c2','Active','active','Desc','Tech','public','2026-12-02','active','owner'),
            ('c3','Private','private','Desc','Tech','private','2026-12-03','active','owner');
          INSERT INTO community_members VALUES('c1','owner'),('c1','viewer'),('c2','owner'),('c2','viewer'),('c3','owner');
          INSERT INTO community_posts VALUES('p1','c2',datetime('now')),('p2','c2',datetime('now'));
          INSERT INTO community_post_states VALUES('p1','visible'),('p2','visible');
        """)
        binds = ("viewer","viewer","viewer","viewer","viewer","viewer",0,0,"viewer","viewer","viewer","","%%","%%","%%","","","","","popular","popular","popular",2,0)
        first = db.execute(query, binds).fetchall()
        self.assertEqual(len(first), 2)
        self.assertEqual(first[0][0], "c2")
        next_page = db.execute(query, (*binds[:-2],2,2)).fetchall()
        self.assertEqual(len(next_page), 1)
        self.assertEqual(next_page[0][0], "c3")

    def test_frontend_offers_pin_reorder_default_and_independent_timelines(self):
        for token in ('pinnedFeedIds', 'defaultFeedId', 'movePinnedFeed', 'chooseDefaultFeed', 'Pin to Home', 'Your pinned timelines'):
            self.assertIn(token, self.app + self.feed_directory)
        self.assertIn('customFeeds.filter((feed:any)=>pinnedFeedIds.includes(feed.id)||feed.id===activeFeedId)', self.app)
        self.assertIn('.sort((a:any,b:any)=>{const ai=pinnedFeedIds.indexOf(a.id),bi=pinnedFeedIds.indexOf(b.id);return (ai<0?Number.MAX_SAFE_INTEGER:ai)-(bi<0?Number.MAX_SAFE_INTEGER:bi)})', self.app)
        self.assertIn('onClick={()=>selectCustomFeed(feed.id)}', self.app)
        self.assertIn('className="pinned-feed-manager feed-management-panel"', self.app)
        self.assertNotIn('home-feed-more-rail', self.app)
        self.assertNotIn('home-feed-more-label', self.app)
        self.assertNotIn('<select className="home-feed-more-select"', self.app)
        self.assertIn('className="feed-tabs home-category-tabs"', self.app)
        self.assertIn('fetch(API_BASE+"/api/feed-preferences"', self.app)

    def test_home_discovery_studio_merges_sources_and_prioritizes_member_interests(self):
        home = (ROOT / "src" / "home-discovery.tsx").read_text(encoding="utf-8")
        self.assertEqual(home.count('safeGet<{ pages?: Page[] }>("/api/pages")'), 1)
        self.assertEqual(home.count('safeGet<{ recommendedCommunities?: Community[]; trendingQuestions?: Question[] }>("/api/communities/discovery")'), 1)
        self.assertIn("questionsNear", home)
        self.assertIn("offersNear", home)
        self.assertIn("publicationsNear", home)
        self.assertIn("const publicationJobs: Array<Promise<Publication[]>> = [", home)
        self.assertIn("Promise.allSettled(publicationJobs)", home)
        self.assertIn("setPublications(current => allPublications.length ? allPublications : current)", home)
        self.assertIn("orderedPages.map(async page", home)
        self.assertIn("orderedCommunities.map(async community", home)
        self.assertIn("result.status === \"fulfilled\"", home)
        self.assertIn("if (controller.signal.aborted) return", home)
        self.assertIn("Number(Boolean(b.is_following))", home)
        self.assertIn('normalized.includes(" " + topic + " ")', home)
        self.assertIn('followedTopics={topics.filter(topic=>topic.following).map(topic=>topic.name)}', self.app)
        self.assertIn('accountKey={accountUser?.id||"anonymous"}', self.app)
        self.assertIn("[apiBase, signedIn, accountKey, refreshKey]", home)
        self.assertIn("loadedAccountKey !== accountKey", home)
        page_route = self.worker[self.worker.index('if(p==="/api/pages"&&r.method==="GET")'):self.worker.index('if(p==="/api/pages"&&r.method==="POST")')]
        self.assertIn("AS is_following", page_route)
        self.assertIn("page_follows f WHERE f.page_id=p.id AND f.user_id=?", page_route)
        self.assertIn(".bind(me?.id||null,me?.id||null,me?.id||null,me?.id||null,slug,slug)", page_route)
        self.assertIn("pagesData.pages.some(page => Number(page.is_following) !== 0)", self.deploy)

    def test_gemini_semantic_topics_feed_trending_velocity_uses_source_scoped_cache_keys(self):
        self.assertIn('function feedAiKey(source:"blogger"|"federation",id:string,title:string,labels:string[],excerptText:string){return feedTopicCandidateId(source,id,title,labels,excerptText)}', self.app)
        self.assertIn('geminiFeedTopics[feedAiKey(entry.source,entry.source==="blogger"?entry.post.id:entry.post.url,entry.post.title,entry.post.labels||[],entry.source==="blogger"?excerpt(entry.post.html).slice(0,240):"")]', self.app)
        self.assertIn('id:feedAiKey("blogger",post.id,post.title,post.labels||[],excerpt(post.html).slice(0,240))', self.app)
        self.assertIn('id:feedAiKey("federation",post.url,post.title,post.labels||[],"")', self.app)
        topic_key = (ROOT / "src" / "feed-topic-ai.ts").read_text(encoding="utf-8")
        self.assertIn("source,", topic_key)
        self.assertIn("title:", topic_key)
        self.assertIn("excerpt:", topic_key)
        self.assertIn('excludeIds:exposureSignals.recentlySeenIds', self.app)
        self.assertIn("const freshInventory = deduplicated.filter((entry) => !recentlySeen.has(entry.item.id)).length", (ROOT / "src" / "social-feed-ranking.ts").read_text(encoding="utf-8"))
        self.assertIn("const prioritizeFresh = freshInventory >= Math.min(8, deduplicated.length)", (ROOT / "src" / "social-feed-ranking.ts").read_text(encoding="utf-8"))
        self.assertIn('testagram:video-history:"+encodeURIComponent(accountKey)', self.app)
        self.assertIn("videoHistoryAccount===activeAccountKey?videoHistory:[]", self.app)
        self.assertIn("notInterestedIds:accountLearningReady?notInterestedIds:[]", self.app)
        self.assertIn("preferredMedia:accountLearningReady?preferredMedia:[]", self.app)
        self.assertIn('sourceKey:entry.source==="blogger"?(entry.post.provider||"blogger"):entry.source', self.app)
        self.assertIn("videoTimelinePosts", self.app)
        self.assertIn('loadBloggerVideoFeedBatch(20,1,API_BASE)', self.app)
        self.assertIn('includes(page)||loading)return', self.app)
        self.assertIn('window.setTimeout(load,1200)', self.app)
        self.assertIn("setVideoTimelinePosts(result.posts)", self.app)
        self.assertNotIn('result.posts.filter(post=>post.provider==="youtube")', self.app)
        self.assertIn("const videoTimelineBase=React.useMemo", self.app)
        self.assertIn('view==="following"&&!followingProfiles.includes(post.authorUrl)', self.app)
        self.assertNotIn("maxPerSource:6", self.app, "the default social timeline must not cap posts by publishing provider")
        self.assertIn("options.maxPerSource === undefined ? Number.POSITIVE_INFINITY", (ROOT / "src" / "social-feed-ranking.ts").read_text(encoding="utf-8"))
        self.assertIn("const sourceCounts = new Map<string, number>()", (ROOT / "src" / "social-feed-ranking.ts").read_text(encoding="utf-8"))
        self.assertIn('document.addEventListener("visibilitychange",handleVisibility)', self.app)
        self.assertIn('document.visibilityState==="visible"', self.app)

    def test_for_you_ranking_uses_explicit_affinity_and_keeps_following_separate(self):
        self.assertIn('rankSocialFeed', self.app)
        self.assertIn('followedAuthors:followingProfiles', self.app)
        self.assertIn('followedTopics:topics.filter(topic=>topic.following)', self.app)
        self.assertIn('const feedEligibleEntries=activeCustomFeed?filterCustomFeedPosts(mixedFeed,activeCustomFeed.rules||{}):mixedFeed', self.app)
        self.assertIn('const shouldMixCommunityFeed=(page==="home"||page==="posts"||page==="desk"||page==="saved"||(page==="profile"&&!!selectedProfile))', self.app)
        self.assertIn('explainSocialFeedItem', self.app)
        self.assertIn('view==="following"?sortCommunityFeedChronologically(combined):combined', self.app)

    def test_community_and_question_pages_expose_sort_and_load_more(self):
        for token in ('Most active', 'Recently created', 'Most answered', 'Needs answers', 'Most upvoted', 'loadMoreCommunities', 'loadMoreQuestions'):
            self.assertIn(token, self.app)
        self.assertIn('Load more communities', self.app)
        self.assertIn('Load more questions', self.app)

    def test_desktop_rail_has_discovery_and_mobile_breakpoints(self):
        css = (ROOT / "src" / "x-social-experience.css").read_text(encoding="utf-8")
        self.assertIn('social-discovery-rail', self.app)
        self.assertIn('.app-shell .right-rail{display:grid', css)
        self.assertIn('@media(min-width:1360px)', css)
        self.assertIn('@media(max-width:1199px)', css)
        self.assertIn('overscroll-behavior:contain', css)

    def test_feed_loading_uses_small_batches_append_cursor_and_infinite_scroll(self):
        self.assertIn('loadBloggerFeedBatch(12,1,API_BASE)', self.app)
        self.assertIn('loadBloggerFeedBatch(30,feedCursor,API_BASE)', self.app)
        self.assertIn('nextStartIndex:safeStart+safeSize', (ROOT / "src" / "blogger.ts").read_text(encoding="utf-8"))
        self.assertIn('feed-infinite-sentinel', self.app)
        self.assertIn('Keep scrolling · more stories are on the way', self.app)
        self.assertIn('Retry loading stories', self.app)
        self.assertIn('IntersectionObserver', self.app)
        self.assertIn('rootMargin:"900px 0px"', self.app)
        self.assertIn('feedLoadError', self.app)


    def test_worker_deploy_runs_specialized_feed_schema_probes_once(self):
        deploy = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        start = deploy.index("table_list=$(printf")
        end = deploy.index('SELECT not_interested_ids_json,preferred_media_json,reading_signals_json FROM user_feed_learning LIMIT 0', start)
        schema_probe = deploy[start:end]
        self.assertIn("FROM sqlite_master WHERE type='table'", schema_probe)
        self.assertIn("name IN (${table_list})) <> ${expected_count}", schema_probe)
        self.assertNotIn("FROM user_feed_learning", schema_probe)
        self.assertNotIn("FROM feed_topic_annotations", schema_probe)
        self.assertIn("SELECT not_interested_ids_json,preferred_media_json,reading_signals_json FROM user_feed_learning LIMIT 0", deploy[end:])
        self.assertIn("SELECT cache_key,topics_json,expires_at FROM feed_topic_annotations LIMIT 0", deploy[end:])
        self.assertIn("for attempt in 1 2 3; do", deploy)
        self.assertIn("Verify shared creator-owned public posts no-store behavior", deploy)
        self.assertIn('[[ "$CACHE_CONTROL" == *no-store* ]]', deploy)
        self.assertIn('[[ "$APP_STATUS" == "BYPASS" ]]', deploy)
        self.assertIn('[[ "$CF_STATUS" != "HIT" ]]', deploy)
        self.assertNotIn("CACHE_REUSED=false", deploy)


if __name__ == "__main__":
    unittest.main()
