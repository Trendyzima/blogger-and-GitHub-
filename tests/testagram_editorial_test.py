import importlib.util, os, unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

SPEC=importlib.util.spec_from_file_location("testagram_editorial",Path(__file__).parents[1]/"scripts"/"testagram_editorial_publish.py")
MODULE=importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(MODULE)

class EditorialSafetyTests(unittest.TestCase):
 @patch.dict(os.environ,{"TESTAGRAM_AUTOMATION_ENABLED":"false","TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED":"true","DRY_RUN":"false"},clear=True)
 def test_global_stop_prevents_any_publish(self): self.assertIsNone(MODULE.run())
 @patch.dict(os.environ,{"TESTAGRAM_AUTOMATION_ENABLED":"true","TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED":"false","DRY_RUN":"false"},clear=True)
 def test_editorial_switch_prevents_publish(self): self.assertIsNone(MODULE.run())
 @patch.dict(os.environ,{"TESTAGRAM_AUTOMATION_ENABLED":"true","TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED":"true","DRY_RUN":"true"},clear=True)
 def test_dry_run_prevents_publish(self): self.assertIsNone(MODULE.run())
 def test_editorial_marker_reconciliation(self):
  marker=MODULE.marker_for("sample-id")
  self.assertTrue(MODULE.marker_exists([{"content":"<p>Editorial</p>"+marker}],marker))
  self.assertFalse(MODULE.marker_exists([{"content":"ordinary post"}],marker))
 def test_payload_hash_is_deterministic(self):
  item={"title":"A title","content":"<p>Text</p>","labels":["Community"]}
  self.assertEqual(MODULE.payload_hash(item),MODULE.payload_hash(dict(item)))
 def test_two_hour_cooldown_blocks_early_mix(self):
  now=datetime(2026,12,6,10,0,tzinfo=timezone.utc)
  ledger={"jobs":[{"status":"published","published_at":(now-timedelta(minutes=90)).isoformat(),"local_published_date":"2026-12-06","content_id":"old","category":"community"}]}
  items=[{"id":"new","category":"learning","labels":["Learning"]}]
  with patch.object(MODULE,"utcnow",return_value=now):
   self.assertIsNone(MODULE.choose_item(items,ledger,"2026-12-06"))
 def test_two_hour_cooldown_allows_next_mix(self):
  now=datetime(2026,12,6,10,0,tzinfo=timezone.utc)
  ledger={"jobs":[{"status":"published","published_at":(now-timedelta(hours=2,minutes=1)).isoformat(),"local_published_date":"2026-12-06","content_id":"old","category":"community"}]}
  items=[{"id":"new","category":"learning","labels":["Learning"]}]
  with patch.object(MODULE,"utcnow",return_value=now):
   self.assertEqual(MODULE.choose_item(items,ledger,"2026-12-06")["id"],"new")
 def test_category_rotation_prefers_a_different_recent_category(self):
  now=datetime(2026,12,6,12,0,tzinfo=timezone.utc)
  ledger={"jobs":[
   {"status":"published","published_at":(now-timedelta(hours=2)).isoformat(),"local_published_date":"2026-12-06","content_id":"a","category":"community"},
   {"status":"published","published_at":(now-timedelta(hours=4)).isoformat(),"local_published_date":"2026-12-06","content_id":"b","category":"learning"}
  ]}
  items=[{"id":"c","category":"community","labels":[]},{"id":"d","category":"questions","labels":[]}]
  with patch.object(MODULE,"utcnow",return_value=now):
   self.assertEqual(MODULE.choose_item(items,ledger,"2026-12-06")["category"],"questions")
 def test_category_rotation_uses_previous_posts_across_day_boundary(self):
  now=datetime(2026,12,6,5,17,tzinfo=timezone.utc)
  ledger={"jobs":[
   {"status":"published","published_at":(now-timedelta(hours=2)).isoformat(),"local_published_date":"2026-12-06","content_id":"a","category":"community"},
   {"status":"published","published_at":(now-timedelta(hours=26)).isoformat(),"local_published_date":"2026-12-05","content_id":"b","category":"learning"}
  ]}
  items=[{"id":"c","category":"community","labels":[]},{"id":"d","category":"learning","labels":[]},{"id":"e","category":"questions","labels":[]}]
  with patch.object(MODULE,"utcnow",return_value=now):
   self.assertEqual(MODULE.choose_item(items,ledger,"2026-12-06")["category"],"questions")
 def test_daily_limit_is_six(self):
  now=datetime(2026,12,6,18,0,tzinfo=timezone.utc)
  jobs=[{"status":"published","published_at":(now-timedelta(hours=i+3)).isoformat(),"local_published_date":"2026-12-06","content_id":str(i),"category":str(i)} for i in range(6)]
  with patch.object(MODULE,"utcnow",return_value=now):
   self.assertIsNone(MODULE.choose_item([{"id":"next","category":"new","labels":[]}],{"jobs":jobs},"2026-12-06"))

if __name__=="__main__": unittest.main()
