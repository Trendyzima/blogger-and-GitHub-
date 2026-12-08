import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class WorkerDeploymentSchemaProbeTests(unittest.TestCase):
    def test_required_d1_table_loop_is_one_valid_shell_word_list(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match, "Worker deployment must keep its required D1 table array")
        table_list = match.group(1)
        self.assertNotIn(";", table_list)
        self.assertRegex(workflow, r'for table in "\$\{required_tables\[@\]\}"; do')
        self.assertTrue(table_list.split(), "The required D1 table list must not be empty")

    def test_every_probed_table_exists_in_authoritative_schema(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match)
        tables = match.group(1).split()
        declared = set(re.findall(r"CREATE TABLE IF NOT EXISTS ([A-Za-z0-9_]+)", schema, re.IGNORECASE))
        missing = sorted(set(tables) - declared)
        self.assertEqual(missing, [], f"Deployment probes tables absent from worker/schema.sql: {missing}")


if __name__ == "__main__":
    unittest.main()
