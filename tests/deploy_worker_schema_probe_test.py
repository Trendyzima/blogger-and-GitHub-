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
        dns_workflow = (ROOT / ".github" / "workflows" / "reconcile-spaceship-dns.yml").read_text(encoding="utf-8")
        self.assertNotIn("inputs.reconcile_dns", pages_workflow)
        self.assertIn("api.flixnet.testagram.site", worker_workflow)
        self.assertIn("api.flixnet.testagram.site", dns_workflow)
        self.assertIn("default: false", dns_workflow)
        self.assertIn("SPACESHIP_API_KEY", dns_workflow)
        self.assertIn("SPACESHIP_API_SECRET", dns_workflow)
        self.assertIn("CLOUDFLARE_API_ZONE_ID", worker_workflow)
        self.assertIn("Verify Cloudflare child zone is active and authoritative before Worker release", worker_workflow)

    def test_spaceship_dns_reconciliation_is_explicit_and_preserves_unrelated_records(self):
        dns_workflow = (ROOT / ".github" / "workflows" / "reconcile-spaceship-dns.yml").read_text(encoding="utf-8")
        provision_workflow = (ROOT / ".github" / "workflows" / "provision-api-dns-zone.yml").read_text(encoding="utf-8")
        self.assertIn("default: false", dns_workflow)
        self.assertIn('if [[ "$APPLY_CHANGES" != "true" ]]', dns_workflow)
        self.assertIn("SPACESHIP_API_KEY", dns_workflow)
        self.assertIn("SPACESHIP_API_SECRET", dns_workflow)
        self.assertIn("MX/TXT/CAA/SRV", dns_workflow)
        self.assertIn('.group.type != "custom"', dns_workflow)
        self.assertIn('{type, name, cname}', dns_workflow)
        self.assertIn('{type, name, nameserver}', dns_workflow)
        self.assertIn("take=100&skip=$SKIP", dns_workflow)
        self.assertIn("api.flixnet.testagram.site", dns_workflow)
        self.assertIn("api.flixnet.testagram.site", provision_workflow)
        self.assertIn("Do not change the parent domain nameservers", provision_workflow)
        self.assertNotIn("api.flixnet.testagram.site/nameservers", provision_workflow)

    def test_code_only_release_preflights_every_existing_runtime_secret_before_worker_deployment(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        preflight = workflow.index("- name: Preflight existing Worker secrets without changing them")
        deploy = workflow.index("- name: Deploy Cloudflare Worker")
        block = workflow[preflight:deploy]
        self.assertLess(preflight, deploy, "Existing secret names must be verified before deploying code")
        self.assertIn('SYNC_WORKER_SECRETS: ${{ inputs.sync_worker_secrets }}', block)
        for name in ("APP_CRYPTO_SECRET", "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET", "GEMINI_API_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"):
            self.assertIn(name, block)
        self.assertIn('if [[ "$SYNC_WORKER_SECRETS" != "true" ]] ; then'.replace(" ]] ;", " ]];"), block)
        self.assertIn("no secret will be created, overwritten or rotated", block)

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
