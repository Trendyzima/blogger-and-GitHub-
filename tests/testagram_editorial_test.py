import importlib.util, os, unittest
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
  self.assertTrue(MODULE.marker_exists([{"content":"<p>Editorial</p>"+marker} ],marker))
  self.assertFalse(MODULE.marker_exists([{"content":"ordinary post"}],marker))
 def test_payload_hash_is_deterministic(self):
  item={"title":"A title","content":"<p>Text</p>","labels":["Community"]}
  self.assertEqual(MODULE.payload_hash(item),MODULE.payload_hash(dict(item)))
if __name__=="__main__": unittest.main()
