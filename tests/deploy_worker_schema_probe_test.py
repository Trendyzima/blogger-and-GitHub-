import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class WorkerDeploymentSchemaProbeTests(unittest.TestCase):
    def test_production_deployment_runs_on_main_push_and_manual_release_only(self):
        worker_workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        pages_workflow = (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        self.assertIn("workflow_dispatch:", worker_workflow)
        self.assertNotRegex(worker_workflow, r"(?m)^  push:")
        self.assertIn("if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')", pages_workflow)
        self.assertIn("if: github.event_name != 'pull_request'", pages_workflow)
        self.assertIn("if: github.event_name == 'workflow_dispatch' && inputs.reconcile_dns == true", pages_workflow)

    def test_required_d1_table_loop_is_one_valid_shell_word_list(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match, "Worker deployment must keep its required D1 table array")
        table_list = match.group(1)
        self.assertNotIn(";", table_list)
        self.assertRegex(workflow, r'for table in "\$\{required_tables\[@\]\}"; do')
        self.assertTrue(table_list.split(), "The required D1 table list must not be empty")

    def test_required_d1_probe_block_passes_bash_syntax_validation(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        lines = workflow.splitlines()
        start = next(i for i, line in enumerate(lines) if line.strip() == "- name: Verify required D1 social tables")
        run = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
        end = next((i for i in range(run + 1, len(lines)) if lines[i].startswith("      - name: ")), len(lines))
        script = "\n".join(line[10:] if line.startswith("          ") else line for line in lines[run + 1:end]) + "\n"
        result = subprocess.run(["bash", "-n"], input=script, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_every_probed_table_exists_in_authoritative_schema(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
        federated_media_migration = (ROOT / "worker" / "migrations" / "20261213_federated_media_import_jobs.sql").read_text(encoding="utf-8")
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match)
        tables = match.group(1).split()
        declared = set(re.findall(r"CREATE TABLE IF NOT EXISTS ([A-Za-z0-9_]+)", schema + "\n" + federated_media_migration, re.IGNORECASE))
        missing = sorted(set(tables) - declared)
        self.assertEqual(missing, [], f"Deployment probes tables absent from worker/schema.sql and ordered release migrations: {missing}")


if __name__ == "__main__":
    unittest.main()
