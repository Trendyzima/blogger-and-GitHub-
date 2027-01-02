import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class WorkerDeploymentSchemaProbeTests(unittest.TestCase):
    def test_production_deployment_runs_after_main_quality_gates_and_preserves_manual_controls(self):
        worker_workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        pages_workflow = (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        dns_workflow = (ROOT / ".github" / "workflows" / "reconcile-cloudflare-dns.yml").read_text(encoding="utf-8")
        trigger = worker_workflow.split("permissions:", 1)[0]
        self.assertIn("workflow_dispatch:", trigger)
        self.assertNotIn("  push:", trigger, "Production Worker deployment must never run automatically on main pushes")
        self.assertNotIn("branches: [main]", trigger)
        self.assertNotIn("Wait for same-commit release quality gates", worker_workflow)
        self.assertIn("apply_d1_migrations:", trigger)
        self.assertIn("apply_member_profile_details_migration:", trigger)
        self.assertIn("audit_only:", trigger)
        self.assertIn("sync_worker_secrets:", trigger)
        self.assertIn("inputs.apply_d1_migrations", worker_workflow)
        self.assertIn("!inputs.audit_only && inputs.sync_worker_secrets", worker_workflow)
        self.assertIn("if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')", pages_workflow)
        self.assertIn("if: github.event_name != 'pull_request'", pages_workflow)
        self.assertNotIn("inputs.reconcile_dns", pages_workflow)
        self.assertIn("api.blueski.top", worker_workflow)
        self.assertIn('origin = "https://blueski.top"', worker_workflow)
        self.assertIn('ORIGIN="https://blueski.top"', worker_workflow)
        self.assertIn("default: false", dns_workflow)
        self.assertIn("CLOUDFLARE_API_TOKEN", dns_workflow)
        self.assertIn("CLOUDFLARE_ZONE_ID", worker_workflow)
        self.assertIn("Verify Cloudflare parent zone mode before Worker release", worker_workflow)
        self.assertIn("EXPECTED_NS=$(jq -r '.result.name_servers[]?' <<<\"$ZONE\"", worker_workflow)
        self.assertNotIn("ernest.ns.cloudflare.com", worker_workflow)
        self.assertNotIn("melody.ns.cloudflare.com", worker_workflow)
        
        self.assertIn("Verify Worker custom domain is attached and enabled", worker_workflow)
        self.assertIn('PRODUCTION_WORKER_SERVICE="blogger-and-github"', worker_workflow)
        self.assertIn('npx wrangler secret list --name "$PRODUCTION_WORKER_SERVICE" --config wrangler.toml', worker_workflow)

    def test_production_worker_release_preserves_the_incumbent_and_does_not_transfer_the_domain(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn('npx wrangler deploy --name "$PRODUCTION_WORKER_SERVICE"', workflow)
        self.assertIn('.service == "blogger-and-github"', workflow)
        self.assertIn('select(.script == "blogger-and-github")', workflow)
        self.assertIn('workers/scripts/blogger-and-github/settings', workflow)
        self.assertIn('workers/scripts/blogger-and-github/schedules', workflow)
        self.assertIn("No route transfer was attempted", workflow)
        self.assertNotIn("Transfer api.blueski.top custom domain to blueski-api", workflow)
        self.assertNotIn("override_existing_origin:true", workflow)
        self.assertIn('APP_CRYPTO_SECRET', workflow)
        self.assertIn('Existing APP_CRYPTO_SECRET remains present and unchanged.', workflow)

    def test_crypto_audit_proves_the_live_root_without_weakening_worker_identity_gate(self):
        audit = (ROOT / ".github" / "workflows" / "crypto-root-audit.yml").read_text(encoding="utf-8")
        self.assertIn("https://api.blueski.top/health", audit)
        self.assertIn('npx wrangler secret list --name "$API_WORKER_SERVICE" --config wrangler.toml', audit)
        self.assertIn("WORKER_SECRET_BINDING", audit)
        self.assertIn("Worker release identity: NOT VERIFIED", audit)
        self.assertIn("dedicated production release gate remains blocked", audit)
        self.assertIn('PRODUCTION_WORKER_SERVICE="blogger-and-github"', audit)
        self.assertIn('Reviewed deployment target blogger-and-github matches live service', audit)

    def test_blueski_is_the_only_pages_website_domain_and_api_is_migrated(self):
        root = Path(__file__).resolve().parents[1]
        cname = (root / "CNAME").read_text(encoding="utf-8").strip()
        pages_workflow = (root / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        worker_config = (root / "wrangler.toml").read_text(encoding="utf-8")
        cors = (root / "worker" / "cors.ts").read_text(encoding="utf-8")
        self.assertEqual(cname, "blueski.top")
        self.assertIn('DOMAIN" == "blueski.top"', pages_workflow)
        self.assertIn('for HOST in blueski.top www.blueski.top', pages_workflow)
        self.assertIn('https://blueski.top/', pages_workflow)
        self.assertIn('www.blueski.top', pages_workflow)
        self.assertNotIn('"https://testagram.site/"', pages_workflow)
        self.assertIn("api.blueski.top", pages_workflow)
        self.assertIn('APP_ORIGIN = "https://blueski.top"', worker_config)
        self.assertIn('api.blueski.top', worker_config)
        self.assertIn('candidate === "https://www.blueski.top"', cors)
        self.assertNotIn('candidate === "https://www.testagram.site"', cors)

    def test_production_availability_monitors_blueski_api(self):
        root = Path(__file__).resolve().parents[1]
        availability = (root / ".github" / "workflows" / "production-availability.yml").read_text(encoding="utf-8")
        self.assertIn("https://blueski.top", availability)
        self.assertIn("https://www.blueski.top", availability)
        self.assertNotIn("https://testagram.site", availability)
        self.assertIn("https://api.blueski.top/health", availability)

    def test_cloudflare_dns_reconciliation_is_explicit_and_preserves_unrelated_records(self):
        dns_workflow = (ROOT / ".github" / "workflows" / "reconcile-cloudflare-dns.yml").read_text(encoding="utf-8")
        self.assertIn("default: false", dns_workflow)
        self.assertIn('if [[ "$APPLY_CHANGES" != "true" ]]', dns_workflow)
        self.assertIn("blueski.top", dns_workflow)
        self.assertNotIn("testagram.site", dns_workflow)
        self.assertIn("trendyzima.github.io", dns_workflow)
        self.assertIn("185.199.108.153", dns_workflow)
        self.assertIn("2606:50c0:8000::153", dns_workflow)
        self.assertIn("proxied:false", dns_workflow)
        self.assertIn('request -X DELETE "$API/zones/$ZONE_ID/dns_records/$RECORD_ID"', dns_workflow)
        self.assertIn('($r.name=="blueski.top" or $r.name=="www.blueski.top")', dns_workflow)
        self.assertIn('$r.type=="A" or $r.type=="AAAA" or $r.type=="CNAME"', dns_workflow)
        self.assertNotIn("api.blueski.top", dns_workflow)

    def test_cloudflare_dns_reconciliation_is_idempotent_and_verifies_readback(self):
        dns_workflow = (ROOT / ".github" / "workflows" / "reconcile-cloudflare-dns.yml").read_text(encoding="utf-8")
        self.assertIn("default: false", dns_workflow)
        self.assertIn('if [[ "$APPLY_CHANGES" != "true" ]]', dns_workflow)
        self.assertIn("ZONE_TYPE", dns_workflow)
        self.assertIn('"full"', dns_workflow)
        self.assertIn("trendyzima.github.io", dns_workflow)
        self.assertIn("proxied:false", dns_workflow)
        self.assertIn("action:\"unproxy\"", dns_workflow)
        self.assertIn("STALE_RECORDS", dns_workflow)
        self.assertIn('action:"delete_stale"', dns_workflow)
        self.assertIn("Only stale apex/www A/AAAA/CNAME records were replaced", dns_workflow)
        self.assertIn("Post-write DNS verification failed", dns_workflow)
        self.assertIn("NS_CLOUDFLARE=$(dig +short NS blueski.top @1.1.1.1", dns_workflow)
        self.assertIn("NS_GOOGLE=$(dig +short NS blueski.top @8.8.8.8", dns_workflow)
        self.assertIn("TOKEN_STATUS=$(request", dns_workflow)
        self.assertIn('response_file="$(mktemp)"', dns_workflow)
        self.assertIn("Cloudflare API returned HTTP $http_code.", dns_workflow)
        self.assertIn("CLOUDFLARE_API_TOKEN=", dns_workflow)
        self.assertIn("EXPECTED_NS=$(jq -r '.result.name_servers[]?' <<<\"$ZONE\"", dns_workflow)
        self.assertNotIn("ernest.ns.cloudflare.com", dns_workflow)
        self.assertNotIn("melody.ns.cloudflare.com", dns_workflow)
        
        self.assertIn('request -X DELETE "$API/zones/$ZONE_ID/dns_records/$RECORD_ID"', dns_workflow)
        self.assertIn('($r.name=="blueski.top" or $r.name=="www.blueski.top")', dns_workflow)
        self.assertIn('$r.type=="A" or $r.type=="AAAA" or $r.type=="CNAME"', dns_workflow)
        self.assertNotIn("api.blueski.top", dns_workflow)

    def test_cloudflare_dns_reconciliation_script_passes_bash_syntax_validation(self):
        workflow = (ROOT / ".github" / "workflows" / "reconcile-cloudflare-dns.yml").read_text(encoding="utf-8")
        lines = workflow.splitlines()
        start = next(i for i, line in enumerate(lines) if line.strip() == "- name: Audit and optionally reconcile GitHub Pages DNS records")
        run = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
        end = next((i for i in range(run + 1, len(lines)) if lines[i].startswith("      - name: ")), len(lines))
        script = "\n".join(line[10:] if line.startswith("          ") else line for line in lines[run + 1:end]) + "\n"
        result = subprocess.run(["bash", "-n"], input=script, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_dns_documentation_assigns_dns_control_plane_to_cloudflare(self):
        setup = (ROOT / "CLOUDFLARE_SETUP.md").read_text(encoding="utf-8")
        recovery = (ROOT / "docs" / "PRODUCTION_DNS_RECOVERY.md").read_text(encoding="utf-8")
        source = (ROOT / "PRODUCTION_DOMAIN_SOURCE_OF_TRUTH.md").read_text(encoding="utf-8")
        self.assertIn("DNS Edit", setup)
        self.assertIn("Cloudflare is the sole DNS control plane", setup)
        self.assertIn("Cloudflare is the sole authoritative DNS provider", recovery)
        self.assertIn("Cloudflare is the sole DNS management control plane", source)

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

    def test_legal_document_migration_dispatch_does_not_deploy_worker_without_explicit_opt_in(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        trigger = workflow.split("permissions:", 1)[0]
        self.assertIn("deploy_worker:", trigger)
        deploy_input = trigger.split("deploy_worker:", 1)[1].split("sync_worker_secrets:", 1)[0]
        self.assertIn("required: false", deploy_input)
        self.assertIn("default: false", deploy_input)
        self.assertIn("type: boolean", deploy_input)
        legal_migration = workflow.split("- name: Apply versioned dynamic legal documents migration", 1)[1].split("- name: Verify versioned dynamic legal documents schema", 1)[0]
        self.assertIn("inputs.apply_legal_documents_migration", legal_migration)
        self.assertNotIn("inputs.deploy_worker", legal_migration)
        deploy = workflow.split("- name: Deploy Cloudflare Worker", 1)[1].split("- name: Verify Worker custom domain", 1)[0]
        self.assertIn("if: ${{ github.event_name == 'workflow_dispatch' && inputs.deploy_worker }}", deploy)
        for step_name in (
            "Verify Worker custom domain is attached and enabled",
            "Verify all three published legal-document API responses and versions",
            "Verify deployed D1 binding and Cron Trigger from Cloudflare control plane",
            "Verify native publishing capability is deployed",
            "Verify Worker health and OAuth start redirect",
            "Smoke test public and protected API boundaries",
            "Verify live federation interoperability after Worker deployment",
        ):
            lines = workflow.splitlines()
            start = next(i for i, line in enumerate(lines) if line.strip() == f"- name: {step_name}")
            end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("      - name: ")), len(lines))
            block = "\n".join(lines[start:end])
            self.assertIn("inputs.deploy_worker", block, f"{step_name} must be gated by explicit Worker deployment approval")

    def test_required_d1_table_loop_is_one_valid_shell_word_list(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        match = re.search(r"required_tables=\(\s*(.*?)\s*\)", workflow, re.DOTALL)
        self.assertIsNotNone(match, "Worker deployment must keep its required D1 table array")
        table_list = match.group(1)
        self.assertNotIn(";", table_list)
        self.assertRegex(workflow, r'table_list=\$\(printf.*\$\{required_tables\[@\]\}.*\)')
        self.assertIn("FROM sqlite_master WHERE type='table'", workflow)
        self.assertIn("name IN (${table_list})) <> ${expected_count}", workflow)
        self.assertNotIn('for table in "${required_tables[@]}"; do', workflow)
        self.assertTrue(table_list.split(), "The required D1 table list must not be empty")

    def test_isolated_member_profile_migration_is_guarded_and_additive(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        guard = workflow.split("- name: Reject unsafe audit-only D1 mutation combination", 1)[1].split("- name: Run shared-ingestion", 1)[0]
        self.assertIn("inputs.apply_member_profile_details_migration", guard)
        self.assertIn("inputs.apply_d1_migrations", guard)
        step = workflow.split("- name: Apply isolated member profile details migration (preserve existing rows)", 1)[1].split("- name: Apply versioned dynamic legal documents migration", 1)[0]
        self.assertIn("SELECT user_id FROM member_profile_details LIMIT 0", step)
        self.assertIn("SELECT ${column} FROM member_profile_details LIMIT 0", step)
        self.assertIn("ALTER TABLE member_profile_details ADD COLUMN", step)
        self.assertNotIn("UPDATE member_profile_details", step)
        self.assertNotIn("DELETE FROM member_profile_details", step)
        self.assertNotIn("DROP TABLE", step)
        self.assertIn("SELECT user_id,headline,pronouns,profile_category,profile_fields_json,social_links_json", step)

    def test_isolated_member_profile_migration_script_passes_bash_syntax_validation(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        lines = workflow.splitlines()
        start = next(i for i, line in enumerate(lines) if line.strip() == "- name: Apply isolated member profile details migration (preserve existing rows)")
        run = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
        end = next(i for i in range(run + 1, len(lines)) if lines[i].startswith("      - name: "))
        script = "\n".join(line[10:] if line.startswith("          ") else line for line in lines[run + 1:end]) + "\n"
        result = subprocess.run(["bash", "-n"], input=script, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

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



    def test_worker_release_uses_the_current_ten_repository_api_contract_pin(self):
        worker_workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        main_workflow = (ROOT / ".github" / "workflows" / "testagram-ci.yml").read_text(encoding="utf-8")
        pin_pattern = r"repository: Trendyzima/testagram-api\s+ref: ([a-f0-9]{40})"
        main_pin = re.search(pin_pattern, main_workflow)
        worker_pin = re.search(pin_pattern, worker_workflow)
        self.assertIsNotNone(main_pin, "Main CI must pin the central ten-repository API contract immutably")
        self.assertIsNotNone(worker_pin, "Worker release must pin the central ten-repository API contract immutably")
        self.assertEqual(worker_pin.group(1), "3c36c9a0628f25c88273d26e780f520b34413fa3", "Production Worker must remain on the accepted API mainline during candidate validation")
        self.assertNotEqual(worker_pin.group(1), main_pin.group(1), "Main CI candidate pins must not silently move the production Worker")
        self.assertEqual(main_pin.group(1), "2995cc1525990116971147c40d4ac6b3eb141812", "Main CI must pin the latest merged API source-lock snapshot")
        self.assertNotIn("ref: 31e7ab5049fd4067aee2532a0243c65bfee8c5a5", worker_workflow)

    def test_read_only_production_d1_audit_checks_public_feed_generation_contract(self):
        audit = (ROOT / "tool" / "audit-production-d1.sh").read_text(encoding="utf-8")
        self.assertIn('probe "Public feed generation revision table"', audit)
        self.assertIn('blogger_public_feed_revision', audit)
        self.assertIn('probe "Public feed generation singleton revision row"', audit)
        self.assertIn('probe "Public feed generation invalidation triggers"', audit)
        self.assertIn("COUNT(*) = 20", audit)
        self.assertIn("trg_public_feed_gen_youtube_visibility_update", audit)
        self.assertIn('probe "Transactional service-event outbox"', audit)
        self.assertIn('probe "Transactional service-event consumer deliveries"', audit)
        self.assertIn("20261231_platform_service_event_outbox.sql", audit)
        self.assertIn("platform_service_events", audit)
        self.assertIn("platform_service_event_deliveries", audit)
        self.assertIn("SELECT COUNT(*) AS recorded_migrations FROM d1_migrations", audit)
        self.assertIn("Recorded Wrangler migrations:", audit)


    def test_service_event_outbox_schema_repair_isolated_and_never_deploys_worker(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        trigger = workflow.split("permissions:", 1)[0]
        self.assertIn("apply_service_event_outbox_migration:", trigger)
        self.assertIn("default: false", trigger.split("apply_service_event_outbox_migration:", 1)[1].split("audit_only:", 1)[0])
        self.assertIn('"${{ inputs.apply_service_event_outbox_migration }}"', workflow)
        step = workflow.split("- name: Apply isolated transactional service-event outbox migration", 1)[1].split("- name: Apply isolated Blogger WebSub", 1)[0]
        self.assertIn("inputs.apply_service_event_outbox_migration", step)
        self.assertIn("worker/migrations/20261231_platform_service_event_outbox.sql", step)
        self.assertIn("SELECT event_id,event_type,producer,schema_version,canonical_payload,payload_sha256,created_at,expires_at FROM platform_service_events LIMIT 0", step)
        self.assertIn("SELECT event_id,consumer_id,state,attempt,next_attempt_at,lease_until,lease_generation,ack_digest,ack_key_id,last_error_code,terminal_at FROM platform_service_event_deliveries LIMIT 0", step)
        self.assertNotIn("inputs.deploy_worker", step)
        self.assertNotIn("inputs.sync_worker_secrets", step)
        migration = (ROOT / "worker" / "migrations" / "20261231_platform_service_event_outbox.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS platform_service_events", migration)
        self.assertIn("CREATE TABLE IF NOT EXISTS platform_service_event_deliveries", migration)
        self.assertNotIn("DROP TABLE", migration.upper())
        self.assertNotRegex(migration, r"(?im)^\s*(UPDATE|DELETE)\s+")
        lines = workflow.splitlines()
        start = next(i for i, line in enumerate(lines) if line.strip() == "- name: Apply isolated transactional service-event outbox migration")
        run = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
        end = next(i for i in range(run + 1, len(lines)) if lines[i].startswith("      - name: "))
        script = "\n".join(line[10:] if line.startswith("          ") else line for line in lines[run + 1:end]) + "\n"
        result = subprocess.run(["bash", "-n"], input=script, text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

if __name__ == "__main__":
    unittest.main()
