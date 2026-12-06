import importlib.util, unittest, json
from datetime import datetime, timezone, timedelta
from pathlib import Path
SPEC=importlib.util.spec_from_file_location("testagram_discovery",Path(__file__).parents[1]/"scripts"/"testagram_discovery.py")
MODULE=importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(MODULE)
class DiscoveryTests(unittest.TestCase):
 def test_labels_and_titles_are_ranked_without_engagement(self):
  now=datetime(2026,12,6,tzinfo=timezone.utc)
  entries=[
   {"published":{"$t":now.isoformat()},"title":{"$t":"Kenya technology creators"},"category":[{"term":"Kenya"},{"term":"Technology"}]},
   {"published":{"$t":(now-timedelta(days=1)).isoformat()},"title":{"$t":"Technology community learning"},"category":[{"term":"Technology"}]},
  ]
  data=MODULE.build_snapshot(entries,now)
  self.assertEqual(data["posts_analyzed"],2)
  self.assertEqual(data["trending_hashtags"][0]["tag"],"Technology")
  self.assertEqual(data["trending_hashtags"][0]["count"],2)
  self.assertIn("no likes",data["signals"])
 def test_parse_blogger_jsonp_feed(self):
  payload={"feed":{"entry":[{"title":{"$t":"A public post"}}]}}
  entries=MODULE.parse_feed_payload("testagramDiscovery("+json.dumps(payload)+");")
  self.assertEqual(len(entries),1)
  self.assertEqual(entries[0]["title"]["$t"],"A public post")
 def test_parse_blogger_json_feed(self):
  payload={"feed":{"entry":[{"title":{"$t":"A public post"}}]}}
  self.assertEqual(len(MODULE.parse_feed_payload(json.dumps(payload))),1)
 def test_empty_feed_produces_empty_rankings(self):
  data=MODULE.build_snapshot([],datetime(2026,12,6,tzinfo=timezone.utc))
  self.assertEqual(data["trending_hashtags"],[])
  self.assertEqual(data["trending_topics"],[])
if __name__=="__main__": unittest.main()
