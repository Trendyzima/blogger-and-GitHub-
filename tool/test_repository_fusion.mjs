import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

test("Go dependency cache keys off the checked-in module manifest", () => {
  const ciWorkflow = read(".github/workflows/testagram-ci.yml");
  assert.ok(ciWorkflow.includes("cache-dependency-path: cdn-compat/go.mod"));
  assert.ok(!ciWorkflow.includes("cache-dependency-path: cdn-compat/go.sum"));
});

test("critical GitHub Actions use immutable Node 24-compatible pins", () => {
  const pinnedActions = new Set([
    "actions/checkout",
    "actions/setup-node",
    "actions/setup-go",
    "actions/setup-python",
    "actions/configure-pages",
    "actions/upload-pages-artifact",
    "actions/deploy-pages",
    "actions/upload-artifact"
  ]);
  const workflowFiles = readdirSync(".github/workflows").filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
  for (const file of workflowFiles) {
    const source = read(`.github/workflows/${file}`);
    for (const line of source.split("\n")) {
      const match = line.match(/uses:\s*(actions\/(?:checkout|setup-node|setup-go|setup-python|configure-pages|upload-pages-artifact|deploy-pages|upload-artifact))@([^\s#]+)(?:\s+#\s*(v\d+\.\d+\.\d+))?/);
      if (!match || !pinnedActions.has(match[1])) continue;
      assert.match(match[2], /^[a-f0-9]{40}$/, `${file} must pin ${match[1]} to an immutable commit SHA`);
      assert.ok(match[3], `${file} must document the upstream release tag for ${match[1]}`);
    }
  }
});

const federationCommit = "220a5b621b5fc7378c829bf98a2a3405fd468bf0";

test("main runtime pins one exact federation protocol commit everywhere", () => {
  const pkg = JSON.parse(read("package.json"));
  const dependency = pkg.dependencies?.["@testagram/federation"];
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.packages?.[""]?.dependencies?.["@testagram/federation"], dependency, "package-lock root dependency must match package.json");
  assert.equal(lock.packages?.["node_modules/@testagram/federation"]?.resolved, dependency, "package-lock resolved federation tarball must match the immutable package pin");
  assert.equal(
    dependency,
    `https://github.com/Trendyzima/federation/archive/${federationCommit}.tar.gz`
  );
  const workflow = read(".github/workflows/testagram-ci.yml");
  assert.match(workflow, new RegExp(`repository: Trendyzima/federation\\n\\s+ref: ${federationCommit}`));
  const deployWorkflow = read(".github/workflows/deploy-worker.yml");
  assert.match(deployWorkflow, new RegExp(`repository: Trendyzima/federation\\n\\s+ref: ${federationCommit}`));
  const serviceLaneWorkflow = read(".github/workflows/service-lane.yml");
  assert.match(serviceLaneWorkflow, new RegExp(`repository: Trendyzima/federation\\n\\s+ref: ${federationCommit}`));
  assert.match(workflow, /npm test --prefix federation-protocol/);
  const cloudflareBlueprint = read("docs/CLOUDFLARE_TEN_REPOSITORY_BLUEPRINT.md");
  assert.match(cloudflareBlueprint, /Blogger stores the actual bytes/i);
  assert.match(cloudflareBlueprint, /Cloudflare stores and processes application metadata, not authored-media binaries/i);
  assert.match(cloudflareBlueprint, /Do not introduce R2/i);
  assert.match(cloudflareBlueprint, /Only Main deploys the application runtime to Cloudflare/i);
  assert.match(cloudflareBlueprint, /Testagram-data-centre-/);
  assert.match(cloudflareBlueprint, /maximum four-hour TTL/i);
  const mediaStorage = read("docs/MEDIA_STORAGE.md");
  assert.match(mediaStorage, /Cloudflare provides the application control plane and metadata\/API delivery/i);
  assert.match(mediaStorage, /does not deliver media bytes/i);
  const fusionDocs = read("docs/REPOSITORY_FUSION.md");
  assert.match(fusionDocs, /exactly ten integrated repositories/i);
  assert.match(fusionDocs, /Trendyzima\/the-algorithm/);
  assert.match(fusionDocs, /Trendyzima\/communitynotes/);
  assert.match(fusionDocs, /Testagram-backend-` is one of the ten bounded support organs:.*signed Route 1 Blogger publishing relay/i);
  assert.match(fusionDocs, /16 MiB\/1,000 commands/);
  assert.match(fusionDocs, /reaction\.set\.v1, blogger\.blogs\.reconcile\.v1 and blogger\.blog\.sync\.v1/);
  assert.match(fusionDocs, /distinct HMAC-SHA256 key/);
  assert.match(fusionDocs, /Auxiliary Data Centre conformance source is pinned to .* and is not a mesh receiver/i);
  assert.match(fusionDocs, /federated-content/);
  const tenRepoRegistry = JSON.parse(read("api-contracts/contracts/registry/ten-repository-architecture.json"));
  assert.equal(tenRepoRegistry.repositories.length, 10);
  assert.ok(tenRepoRegistry.repositories.some((item) => item.full_name === "Trendyzima/Testagram-backend-"));
  assert.ok(tenRepoRegistry.repositories.some((item) => item.full_name === "Trendyzima/federation"));
  assert.ok(tenRepoRegistry.repositories.some((item) => item.full_name === "Trendyzima/federated-content"));
  assert.ok(!tenRepoRegistry.repositories.some((item) => item.full_name === "Trendyzima/Testagram-data-centre-"));
  assert.ok(tenRepoRegistry.supportingIntegrationRepositories.some((item) => item.full_name === "Trendyzima/Testagram-data-centre-" && item.runtime_boundary.includes("not counted in the ten")));
  assert.deepEqual(tenRepoRegistry.excludedRepositories, []);
  assert.match(fusionDocs, /AGPL-3\.0/);
  assert.match(fusionDocs, /Apache-2\.0/);

  assert.ok(fusionDocs.includes(federationCommit), "fusion documentation must match the immutable federation dependency and CI pin");
  const actionsRankPin = workflow.match(/repository: Trendyzima\/actions-rank\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.ok(actionsRankPin, "workflow must pin Actions Rank to an immutable commit");
  assert.ok(fusionDocs.includes(actionsRankPin), "fusion documentation must match the Actions Rank CI candidate pin");
  const actionsRankContract = JSON.parse(read("actions-rank-contract/integration-contract.json"));
  assert.equal(actionsRankContract.contract_version, 126);
  assert.equal(actionsRankContract.vps_blogger_publishing.source_commit, "3216b906c30770f1c45d1fc35602472cc3ae8adf");
  assert.equal(actionsRankContract.vps_blogger_publishing.enabled_by_default, false);
  assert.equal(actionsRankContract.vps_blogger_publishing.production_enabled, false);
  assert.equal(actionsRankContract.vps_blogger_publishing.writes_d1, false);
  assert.equal(actionsRankContract.vps_blogger_publishing.shared_idempotency, "Blogger customMetaData.blueskiPublishKey");
  assert.equal(actionsRankContract.route_two_direct_blogger.bypasses_vps, true);
  assert.equal(actionsRankContract.route_two_direct_blogger.requires_main_admission_and_reconciliation, true);
  assert.equal(actionsRankContract.route_two_direct_blogger.uses_same_idempotency_key, true);
  assert.equal(actionsRankContract.route_two_direct_blogger.shared_idempotency, actionsRankContract.vps_blogger_publishing.shared_idempotency);
  assert.equal(actionsRankContract.route_two_direct_blogger.supported_content, "text and links only; no media attachments");
  assert.equal(actionsRankContract.route_two_direct_blogger.supports_media, false);
  assert.equal(actionsRankContract.route_two_direct_blogger.supports_drafts, false);
  assert.equal(actionsRankContract.route_two_direct_blogger.media_posts_require, "validated Route 1 hybrid relay or Blogger-native editor");
  assert.deepEqual(new Set(actionsRankContract.route_two_direct_blogger.main_endpoints), new Set(["/api/posts/direct-admit", "/api/posts/direct-provider-claim", "/api/posts/direct-provider-failure", "/api/posts/direct-reconcile"]));
  assert.ok(actionsRankContract.route_two_direct_blogger.may_not_bypass.includes("Blogger provider quota or rate limit"));
  assert.ok(actionsRankContract.vps_blogger_publishing.never_handoff_for.includes("ambiguous provider outcome"));
  assert.ok(actionsRankContract.integrated_repositories.some((item) => item.id === "federated-content" && item.full_name === "Trendyzima/federated-content"));
  assert.ok(!actionsRankContract.integrated_repositories.some((item) => item.id === "data-centre"));
  assert.equal(actionsRankContract.data_centre_integration.counts_as_mesh_receiver, false);
  assert.ok(workflow.includes("python3 tool/verify_integration_contract.py"), "Main CI must execute the pinned Actions Rank contract against Main and companion source trees");

  const apiContractPin = workflow.match(/repository: Trendyzima\/testagram-api\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.ok(apiContractPin, "Main CI must pin the central API contract repository to an immutable commit");
  assert.ok(fusionDocs.includes(apiContractPin), "fusion documentation must match the central API contract candidate pin");
  const deployApiPin = deployWorkflow.match(/repository: Trendyzima\/testagram-api\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.equal(deployApiPin, "3c36c9a0628f25c88273d26e780f520b34413fa3", "production Worker must remain pinned to the accepted API mainline while Main CI validates the candidate source lock");
  assert.notEqual(deployApiPin, apiContractPin, "an unmerged API candidate must never silently replace the production Worker pin");

  const domainSource = read("PRODUCTION_DOMAIN_SOURCE_OF_TRUTH.md");
  assert.ok(domainSource.includes("Production website") && domainSource.includes("blueski.top") && domainSource.includes("www.blueski.top"));
  assert.ok(domainSource.includes("https://api.blueski.top"));
  assert.ok(domainSource.includes("@handle@blueski.top"));
  const wrangler = read("wrangler.toml");
  assert.ok(wrangler.includes('APP_ORIGIN = "https://blueski.top"'));
  assert.ok(wrangler.includes('FEDERATION_ORIGIN = "https://api.blueski.top"'));
  assert.ok(wrangler.includes('pattern = "api.blueski.top"'));

  const cdnPin = workflow.match(/repository: Trendyzima\/cdn-\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.ok(cdnPin, "Main CI must pin the Blogger CDN compatibility repository to an immutable commit");
  assert.equal(cdnPin, "8567a0baf1b19813d38c83fe1bd18708c9ec6295");
  assert.ok(fusionDocs.includes(cdnPin), "fusion documentation must match the CDN compatibility pin");
  const flutterPin = workflow.match(/repository: Trendyzima\/testagram-flutter-client-\n\s+ref: ([a-f0-9]{40})/)?.[1];
  const dataCentrePin = workflow.match(/repository: Trendyzima\/Testagram-data-centre-\n\s+ref: ([a-f0-9]{40})/)?.[1];
  const federatedContentPin = workflow.match(/repository: Trendyzima\/federated-content\n\s+ref: ([a-f0-9]{40})/)?.[1];
  const algorithmPin = workflow.match(/repository: Trendyzima\/the-algorithm\n\s+ref: ([a-f0-9]{40})/)?.[1];
  const communityNotesPin = workflow.match(/repository: Trendyzima\/communitynotes\n\s+ref: ([a-f0-9]{40})/)?.[1];
  const videoWorkerPin = workflow.match(/repository: Trendyzima\/Testagram-backend-\n\s+ref: ([a-f0-9]{40})/)?.[1];
  for (const [label, pin] of [["Flutter", flutterPin], ["auxiliary Data Centre", dataCentrePin], ["Federated Content", federatedContentPin], ["Algorithm", algorithmPin], ["Community Notes", communityNotesPin], ["video worker", videoWorkerPin]]) {
    assert.match(pin || "", /^[a-f0-9]{40}$/, label + " must be pinned to an immutable commit");
  }
  const sourceLock = JSON.parse(read("api-contracts/contracts/sources.lock.json"));
  assert.equal(sourceLock.repositories["flutter-client"].ref, flutterPin);
  assert.equal(actionsRankPin, "29e8b7fd1832996b630a112c437a592b4c241d38", "Main CI checks the immutable Actions Rank v126 integration-contract source for this PR");
  assert.equal(sourceLock.repositories["actions-rank"].ref, "29e8b7fd1832996b630a112c437a592b4c241d38", "source lock records the merged Actions Rank ten-node mainline snapshot");
  assert.equal(sourceLock.repositories["actions-rank"].mainIntegratedRef, "70ba746b707f33ac78707432236997890387ac41", "Main's last accepted stable Actions Rank integration remains distinct until the candidate is merged");
  assert.equal(sourceLock.repositories["actions-rank"].candidateRef, null);
  assert.deepEqual(sourceLock.repositories["actions-rank"].candidateSourcePaths, []);
  assert.equal(sourceLock.repositories.federation.ref, federationCommit, "API source lock current Federation candidate pin must match Main package and CI");
  assert.equal(sourceLock.repositories.federation.mainIntegratedRef, "2029e9f90b5f6f3f39cececf1650f2f8622a1786", "source lock preserves the last accepted Federation baseline separately from the current candidate ref");
  assert.equal(sourceLock.repositories.cdn.ref, cdnPin);
  assert.equal(sourceLock.auxiliaryRepositories[0].fullName, "Trendyzima/Testagram-data-centre-");
  assert.equal(sourceLock.auxiliaryRepositories[0].ref, "74d19fe6ee28593bfca5b00ea6e0a78058f16912", "stable auxiliary source-lock pin remains separate from the open Data Centre documentation candidate");
  assert.equal(dataCentrePin, actionsRankContract.data_centre_integration.reviewed_source_commit);
  assert.equal(sourceLock.repositories.algorithm.ref, algorithmPin);
  assert.equal(sourceLock.repositories["community-notes"].ref, communityNotesPin);
  assert.equal(sourceLock.repositories["video-worker"].ref, videoWorkerPin);
  assert.equal(actionsRankContract.vps_video_ingestion.source_commit, videoWorkerPin, "Actions Rank video staging contract and Main checkout must use the same reviewed source");
  assert.equal(sourceLock.repositories["video-worker"].candidateRef, null);
  assert.equal(sourceLock.repositories["federated-content"].ref, federatedContentPin);
  assert.equal(Object.hasOwn(sourceLock.repositories, "data-centre"), false);
  assert.equal(sourceLock.repositories.main.ref, "afc7865acf18dfd14069c313fe37f7bf0c083186", "API registry pins the latest audited Main source snapshot");
  assert.equal(sourceLock.repositories.main.mainIntegratedRef, "8766475949841eaef9f9e1b3da60e3de10c34b50", "API registry preserves the last accepted Main integration baseline separately from the current source");
  for (const path of ["tool/test-live-content-mosaic.mjs", "tool/test_d1_quota_classifier.mjs", "tool/test_scale_readiness.mjs"]) {
    assert.ok(sourceLock.repositories.main.sourcePaths.includes(path), "Main source lock must include newly merged contract-critical test source: " + path);
  }
  assert.equal(sourceLock.repositories.main.candidateRef, null);
  assert.deepEqual(sourceLock.repositories.main.candidateSourcePaths, []);
  assert.ok(sourceLock.repositories.main.sourcePaths.includes("worker/d1-journal.ts"));
  assert.ok(sourceLock.repositories["video-worker"].sourcePaths.includes("cmd/d1-journal/main.go"));
  assert.ok(sourceLock.repositories["video-worker"].sourcePaths.includes("cmd/video-feed-ingest/main.go"));
  assert.equal(sourceLock.repositories["video-worker"].d1Journal.runtimeEnabled, false);
  assert.equal(sourceLock.repositories["video-worker"].d1Journal.hmacSha256Required, true);

  assert.equal(federatedContentPin, "99a7d91c7b0c2b7c302d59d35a5ffe8ed564ea9d");
  assert.ok(workflow.includes("federated-content-conformance:"));
  assert.ok(workflow.includes("go test -race -cover ./..."));
  assert.ok(workflow.includes('go-version: "1.27.3"'));
  assert.ok(workflow.includes("image: postgres:16-alpine"));
  assert.ok(workflow.includes("go build ./cmd/federation-api"));
  assert.ok(workflow.includes('ln -s "$GITHUB_WORKSPACE/federated-content" actions-rank-contract/federated-content-source'));
  for (const requiredPath of actionsRankContract.required_federated_content_files) {
    assert.ok(readFileSync(`actions-rank-contract/federated-content-source/${requiredPath}`, "utf8").length > 0, "Federated Content source missing: " + requiredPath);
  }
  const privateJournalContract = read("api-contracts/contracts/internal/openapi/d1-journal-v1.yaml");
  const publicApiContract = read("api-contracts/contracts/openapi/testagram-v1.yaml");
  const apiGovernance = JSON.parse(read("api-contracts/contracts/registry/api-governance.json"));
  assert.match(privateJournalContract, /reaction\.set\.v1/);
  assert.match(privateJournalContract, /CF-Access-Client-Id/);
  assert.match(privateJournalContract, /D1_JOURNAL_ENABLED/);
  assert.doesNotMatch(publicApiContract, /\/v1\/journal\//, "The D1 journal must remain a private internal protocol, never a public product API");
  assert.match(apiGovernance.api_surfaces.optional_federation_relay.status, /outside the approved VPS runtime boundary/);

  assert.ok(workflow.includes("working-directory: cdn-compat\n        run: go test ./..."), "Main CI must execute the pinned CDN compatibility test suite");
});

test("D1 continuity journal is narrow, durable, authenticated and disabled until verified", () => {
  const client = read("worker/d1-journal.ts");
  const worker = read("worker/index.ts");
  const server = read("video-worker/cmd/d1-journal/main.go");
  const videoIngest = read("video-worker/cmd/video-feed-ingest/main.go");
  const readme = read("video-worker/cmd/d1-journal/README.md");
  const migration = read("worker/migrations/20261227_d1_like_journal.sql");
  const compose = read("video-worker/docker-compose.yml");
  const wrangler = read("wrangler.toml");

  assert.match(client, /D1_JOURNAL_ENABLED !== "true"/);
  assert.match(client, /const JOURNAL_HOST = "ingest\.blueski\.top"/);
  assert.match(client, /operation: "reaction\.set\.v1"/);
  assert.match(client, /CF-Access-Client-Id/);
  assert.match(client, /CF-Access-Client-Secret/);
  assert.match(client, /X-Testagram-Nonce/);
  assert.match(worker, /cache-control":"public, max-age=15, s-maxage=30, stale-while-revalidate=30/);
  assert.match(worker, /cloudflare-cdn-cache-control":"public, max-age=30, stale-while-revalidate=30/);
  assert.match(client, /D1_JOURNAL_HMAC_KEY/);
  assert.match(client, /X-Testagram-Signature/);
  assert.match(client, /crypto\.subtle\.sign\("HMAC"/, "journal requests must use the scoped HMAC signature");
  assert.match(client, /leaseD1JournalCommands/);
  assert.match(client, /acknowledgeD1JournalCommand/);
  assert.match(worker, /replayD1Journal/);

  assert.match(server, /CF-Access-Client-Id/);
  assert.match(server, /CF-Access-Client-Secret/);
  assert.match(server, /X-Testagram-Nonce/);
  assert.match(server, /X-Testagram-Signature/);
  assert.match(server, /journalRequestSignature/);
  assert.match(videoIngest, /HMACSecret/);
  assert.match(videoIngest, /X-Testagram-Signature/);
  assert.match(videoIngest, /videoIngestRequestSignature/);
  assert.match(server, /blogger\.blog\.sync\.v1/);
  assert.match(server, /blogger\.blogs\.reconcile\.v1/);
  assert.match(server, /maxBodyBytes\s*=\s*64\s*\*\s*1024/);
  assert.match(server, /maxStateBytes\s*=\s*16\s*<<\s*20/);
  assert.match(server, /maxCommands\s*=\s*1000/);
  assert.match(server, /maxNonces\s*=\s*2000/);
  assert.match(server, /leaseDuration\s*=\s*2\s*\*\s*time\.Minute/);
  assert.match(server, /commandRetention\s*=\s*7\s*\*\s*24\s*\*\s*time\.Hour/);
  assert.match(server, /nonceRetention\s*=\s*10\s*\*\s*time\.Minute/);
  assert.match(server, /safeListenAddress\(value string, allowPrivateNetwork bool\)/);
  assert.match(server, /D1_JOURNAL_ALLOW_PRIVATE_NETWORK_BIND/);
  assert.match(server, /allowPrivateNetworkBind/);
  assert.match(server, /ip.IsLoopback\(\) \|\| \(allowPrivateNetwork && ip.Equal\(net.IPv4\(0, 0, 0, 0\)\)\)/);
  assert.match(server, /addr\s*=\s*"127\.0\.0\.1:8791"/);
  assert.doesNotMatch(server, /database\/sql|sql\.Open|postgres/i);
  assert.match(readme, /allowlisted operations/);
  assert.match(readme, /`reaction\.set\.v1`/);
  assert.match(readme, /`blogger\.blogs\.reconcile\.v1`/);
  assert.match(readme, /`blogger\.blog\.sync\.v1`/);
  assert.match(readme, /never connects to D1 and never executes SQL/);
  assert.match(readme, /one active lease at a time/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS d1_journal_applied_commands/);
  assert.match(compose, /d1-journal:/, "the bounded journal is an explicit isolated service, not a generic API backend");
  assert.match(compose, /127\.0\.0\.1:8788:8788/, "the existing tunnel gateway remains loopback-bound");
  assert.match(compose, /D1_JOURNAL_ACCESS_CLIENT_SECRET_FILE/, "journal credentials must be mounted from protected files");
  assert.ok(compose.includes('D1_JOURNAL_ALLOW_PRIVATE_NETWORK_BIND: "true"'), "private journal bind must be an explicit Compose opt-in");
  assert.match(compose, /d1-journal-private:\s*\n\s+internal:\s+true/, "journal network must be Docker-internal");
  assert.doesNotMatch(wrangler, /D1_JOURNAL_ENABLED/, "The Worker feature flag must remain disabled until private ingress and quota gates are verified");
  assert.match(worker, /VIDEO_INGEST_HMAC_KEY/);
  assert.match(worker, /D1_JOURNAL_HMAC_KEY/);
  assert.doesNotMatch(worker, /CLOUDFLARE_TUNNEL_TOKEN/, "Main must not retain a tunnel-token secret");
});

test("production Worker deployment and D1 migrations require explicit manual dispatch", () => {
  const pagesWorkflow = read(".github/workflows/deploy.yml");
  const workerWorkflow = read(".github/workflows/deploy-worker.yml");
  const gateStart = pagesWorkflow.indexOf("required_workflows=(");
  const gateEnd = pagesWorkflow.indexOf(")", gateStart);
  const gate = gateStart >= 0 && gateEnd > gateStart ? pagesWorkflow.slice(gateStart, gateEnd + 1) : "";
  assert.ok(gate, "Pages release gate must declare its required quality workflows");
  assert.doesNotMatch(gate, /"Deploy Testagram API"/,
    "Pages must not wait for a manual Worker workflow on ordinary pushes");
  assert.ok(pagesWorkflow.includes("https://api.blueski.top/health"),
    "Pages still requires the live Worker health check");
  assert.ok(pagesWorkflow.includes("/api/public/posts?maxResults=1&startIndex=1"),
    "Pages still requires the live public Blogger feed contract");
  assert.ok(workerWorkflow.includes("workflow_dispatch:"),
    "Worker deployment must remain manually dispatchable");
  const trigger = workerWorkflow.split("permissions:", 1)[0];
  assert.ok(!trigger.includes("push:"), "A main push must never automatically deploy the Worker or apply D1 migrations");
});

test("YouTube source integration remains external and policy-bounded", () => {
  const adapter = read("worker/youtube.ts");
  const migration = read("worker/migrations/20261213_youtube_source_sync.sql");
  const docs = read("docs/YOUTUBE_SOURCE_SYNC.md");
  assert.match(adapter, /youtube\.readonly/);
  assert.match(adapter, /playlistItems/);
  assert.match(adapter, /videos/);
  assert.match(adapter, /privacyStatus !== "public"/);
  assert.match(adapter, /canonicalUrl/);
  const feed = read("src/blogger.ts");
  assert.match(feed, /loadTestagramPostsPage/);
  assert.match(feed, /\/api\/public\/posts/);
  assert.doesNotMatch(feed, /youtube-nocookie\.com|youtube\.com\/embed/);
  assert.match(feed, /isBloggerNativeVideoUrl/);
  assert.match(feed, /isBloggerDirectVideoUrl/);
  assert.match(feed, /resolveVideoSources/);
  assert.match(feed, /parseFeedEntries/);

  assert.doesNotMatch(adapter, /googlevideo\.com|videoplayback|\.mp4/);
  assert.doesNotMatch(migration, /BLOB|video_bytes|media_bytes/i);
  assert.match(migration, /encrypted_refresh_token/);
  assert.match(docs, /Blogger remains the canonical permanent host/);
  assert.match(docs, /Fediverse|federation/i);
  assert.match(docs, /actions-rank/);
  assert.match(docs, /30 calendar days/);
});

test("the ten-organ platform service webhook schema is pinned and privacy-bounded", () => {
  const schema = JSON.parse(read("api-contracts/contracts/events/platform-service-webhook-v1.schema.json"));
  const registry = JSON.parse(read("api-contracts/contracts/registry/ten-repository-architecture.json"));
  assert.equal(schema.properties.version.const, 1);
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.data.additionalProperties, false);
  assert.equal(schema.properties.data.maxProperties, 14);
  assert.equal(schema.properties.producer.enum.length, 10);
  assert.deepEqual(schema.properties.producer.enum, registry.platformServiceEventContract.producers);
  assert.equal(registry.platformServiceEventContract.schema, "contracts/events/platform-service-webhook-v1.schema.json");
  assert.ok(read("docs/REPOSITORY_FUSION.md").includes("Cross-organ signed service webhooks"));
  const workflow = read(".github/workflows/testagram-ci.yml");
  const apiPin = workflow.match(/repository: Trendyzima\/testagram-api\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.ok(apiPin, "Main CI must pin the central API contract");
  assert.ok(read("docs/REPOSITORY_FUSION.md").includes(apiPin), "fusion documentation must match the current central API contract pin");
});

test("Actions Rank is checked out as a read-only contract, never a runtime", () => {
  const contract = JSON.parse(read("actions-rank-contract/integration-contract.json"));
  assert.equal(contract.source_repository, "Trendyzima/blogger-and-GitHub-");
  assert.equal(contract.source_branch, "main");
  assert.equal(contract.companion_role, "cross-repository-contract-and-ci");
  assert.equal(contract.runtime_owned_by_source, true);
  assert.equal(contract.blogger_video_delivery_policy.worker_video_bytes, "never-relay");
  assert.equal(contract.blogger_video_delivery_policy.native_player_token_cache, "no-store; no Worker Cache API or CDN edge cache");
  assert.deepEqual(contract.browser_navigation_policy, {
    blogger_is_backend_only: true,
    user_facing_blogger_navigation: false,
    post_quote_notification_profile_and_answer_links: "internal-testagram-navigation",
    video_delivery: "blogger-native-player-and-direct-blogger-cdn-byte-ranges;no-worker-video-byte-relay;native-player-token-responses-no-store;legacy-redirect-compatibility-only",
    reject_upstream_redirects: true
  });
  assert.ok(!contract.required_runtime_features["src/main.tsx"].includes("Open Blogger editor"));
  assert.ok(!contract.required_runtime_features["worker/index.ts"].some(token => token.includes("uploadUrl:") && token.includes("blogger.com")));
  for (const prohibited of [
    "worker runtime",
    "Testagram API endpoints",
    "database migrations or direct database access",
    "general-purpose VPS or always-on product runtime",
    "production credentials or publishing secrets",
    "VPS permanent video-byte storage or relay",
    "VPS federation hosting",
    "VPS OAuth/session authority"
  ]) assert.ok(contract.prohibited_capabilities.includes(prohibited), prohibited);

  const readme = read("actions-rank-contract/README.md");
  assert.match(readme, /runtime is not duplicated here/i);
  assert.match(readme, /authoritative application repository/i);
  assert.match(readme, /No VPS/i);
  const workflow = read(".github/workflows/testagram-ci.yml");
  assert.match(workflow, /repository: Trendyzima\/actions-rank/);
  assert.match(workflow, /path: actions-rank-contract/);
  assert.match(workflow, /persist-credentials: false/);
  const actionsRankPin = workflow.match(/repository: Trendyzima\/actions-rank\n\s+ref: ([a-f0-9]{40})/)?.[1];
  assert.ok(actionsRankPin, "workflow must pin Actions Rank to an immutable commit");
  assert.ok(read("docs/REPOSITORY_FUSION.md").includes(actionsRankPin));
  assert.equal(contract.contract_version, 126, "Main and the pinned Actions Rank v126 contract must share version 126");
  const mainWorker = read("worker/index.ts");
  const missingWorkerContract = (contract.required_runtime_features["worker/index.ts"] || []).filter(token => token !== "creator_rank=1" && !mainWorker.includes(token));
  assert.ok(mainWorker.includes("creator_rank<=4"), "Main Worker must use bounded multi-blog fairness instead of the superseded one-blog-per-creator limit.");
  assert.deepEqual(missingWorkerContract, [], "Main Worker is missing Actions Rank contract wiring: " + missingWorkerContract.join(" | "));
  assert.ok(Number.isSafeInteger(contract.contract_version) && contract.contract_version > 0, "Actions Rank contract version must be a positive integer");
  assert.equal(contract.contract_version, 126, "Main must pin the integrated Actions Rank v126 contract");
  const weeklyIntelligence = read(".github/workflows/weekly-intelligence.yml");
  assert.ok(weeklyIntelligence.includes("actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9"), "Main weekly intelligence must pin the Node 24 artifact action to an immutable SHA");
  assert.equal(contract.ranking_orchestration.live_ranking_authority, "Trendyzima/blogger-and-GitHub- Worker");
  assert.equal(contract.ranking_orchestration.live_ranking_authority, "Trendyzima/blogger-and-GitHub- Worker");
  assert.equal(contract.ranking_orchestration.no_vps, true);
  assert.equal(contract.required_runtime_files.includes("worker/actions-rank.ts"), false,
    "the retired cross-repository PAT dispatcher must not be a Main runtime dependency");
  assert.equal(contract.required_runtime_files.includes("tool/test_actions_rank_dispatch.mjs"), false,
    "the retired repository_dispatch test must not be required by the current contract");
  const webhookOutbox = read("worker/github-webhook-outbox.ts");
  assert.ok(mainWorker.includes("listPendingGitHubWebhookOutbox"));
  assert.ok(mainWorker.includes("/api/webhooks/github/outbox/pending"));
  assert.ok(webhookOutbox.includes("export async function listPendingGitHubWebhookOutbox"));
  assert.doesNotMatch(mainWorker, /dispatchActionsRankSignal|ACTIONS_RANK_DISPATCH_TOKEN/);
  const geminiGuide = read("docs/GEMINI_INTEGRATION.md");
  assert.doesNotMatch(geminiGuide, /ACTIONS_RANK_DISPATCH_TOKEN/);
  assert.ok(geminiGuide.includes("No cross-repository PAT or repository_dispatch bridge is required"));
  const integrationScripts = JSON.parse(read("package.json")).scripts;
  assert.match(integrationScripts["test:actions-rank-dispatch"], /test_github_webhook/,
    "the legacy contract test name must execute the signed tokenless webhook tests");
assert.ok(!("youtube_upload_contract" in contract), "Testagram-authored YouTube uploads are retired.");
assert.match(contract.dual_provider_video_policy.youtube_upload, /Disabled/);
  assert.ok(contract.dual_provider_video_policy.playback.includes("No YouTube/Vimeo embed, fallback or playback dependency"));
  assert.ok(contract.dual_provider_video_policy.playback.includes("No YouTube/Vimeo embed, fallback or playback dependency"));
  assert.deepEqual(contract.dual_provider_video_policy.providers, ["blogger"]);
  assert.equal(contract.blogger_video_delivery_policy.worker_video_bytes, "never-relay");
  assert.equal(contract.blogger_video_delivery_policy.native_player_token_cache, "no-store; no Worker Cache API or CDN edge cache");
  assert.equal(contract.browser_navigation_policy.video_delivery, "blogger-native-player-and-direct-blogger-cdn-byte-ranges;no-worker-video-byte-relay;native-player-token-responses-no-store;legacy-redirect-compatibility-only");
  assert.ok(contract.required_runtime_files.includes("tool/test-video-discovery.mjs"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("tool/test-video-discovery.mjs"));

  assert.ok(contract.dual_provider_video_policy.playback.includes("No YouTube/Vimeo embed, fallback or playback dependency"));
  assert.deepEqual(contract.dual_provider_video_policy.composer_priority, ["blogger"]);
  assert.match(contract.dual_provider_video_policy.blogger_upload, /Blogger.s native editor/);
  assert.match(contract.dual_provider_video_policy.youtube_upload, /Disabled/);
  assert.equal(contract.federation_commit, federationCommit);
  assert.ok(contract.required_runtime_files.includes("docs/COMPETITIVE_SOCIAL_CAPABILITIES.md"));
  assert.ok(contract.required_runtime_files.includes("worker/migrations/20261214_saved_searches.sql"));
  assert.ok(contract.required_runtime_files.includes("tool/test_saved_searches.mjs"));
  assert.equal(contract.youtube_source_contract.provider, "YouTube Data API v3");
  assert.equal(contract.youtube_source_contract.authorization_scope, "https://www.googleapis.com/auth/youtube.readonly");
  assert.match(contract.youtube_source_contract.playback, /No YouTube player, iframe, embed or playback fallback/);
  assert.equal(contract.youtube_source_contract.storage, "Metadata only; never audiovisual bytes or copied thumbnails.");
  assert.equal(contract.youtube_source_contract.concurrency_control.lease_seconds, 300);
  assert.equal(contract.youtube_source_contract.concurrency_control.manual_and_scheduled_runs_share_a_single_owner_lease, true);
  assert.equal(contract.youtube_source_contract.concurrency_control.post_fetch_rechecks_channel_and_sync_enabled, true);
  assert.equal(contract.youtube_source_contract.concurrency_control.post_write_rechecks_disconnect_and_channel_reconnect, true);
  assert.equal(contract.youtube_source_contract.concurrency_control.stale_runs_must_not_delete_new_channel_metadata, true);
  const youtubeWorker = read("worker/index.ts");
  assert.match(youtubeWorker, /datetime\('now','\+5 minutes'\)/);
  assert.match(youtubeWorker, /lease_until<datetime\('now'\)/);
  assert.match(youtubeWorker, /A different YouTube channel was connected during synchronization/);
  assert.match(youtubeWorker, /initiatingUserId/);
  assert.match(youtubeWorker, /initiatingUserId!==me.id/);
  const mainUi = read("src/main.tsx");
  assert.match(mainUi, /url.searchParams.get\("youtube"\)/);
  assert.match(mainUi, /account_changed:/, "account-switch outcome must be presented by the existing YouTube account panel");
  assert.match(mainUi, /Your YouTube channel is connected/);



  const federatedCard = read("src/federated-feed-card.tsx");
  const federationUi = read("src/federation.tsx");
  const federationCss = read("src/world-class-mosaic.css");
  const mediaImportUiTest = read("tool/test_federated_media_import_ui.mjs");
  const federationMediaTest = read("tool/test_federation_media.mjs");
  const federationRuntime = read("worker/federation.ts");
  const federationSecurityTest = read("tool/test_federation_security.mjs");
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("FederatedWorldPulse"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("FederatedActorProfile"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("FederatedLocalIdentityCard"));
  assert.ok(contract.required_runtime_features["src/federation.tsx"].includes("YOUR FEDIVERSE IDENTITY"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("onOpenActor={openProfile}"));
  assert.ok(contract.required_runtime_features["src/federation.tsx"].includes("webfingerHandle"), "federation contract must retain handle-based identity discovery while instance discovery remains user-directed");
  assert.ok(contract.required_runtime_features["src/world-class-mosaic.css"].includes(".federated-world-pulse"));
  for (const token of contract.required_federated_media_privacy_tokens) assert.ok(federatedCard.includes(token), token);
  for (const token of contract.required_federated_media_ui_test_tokens) assert.ok(mediaImportUiTest.includes(token), token);
  for (const token of contract.required_federation_media_test_tokens) assert.ok(federationMediaTest.includes(token), token);
  assert.deepEqual(contract.required_federated_media_status_tokens, [], "remote-media status/import lifecycle is retired");
  assert.deepEqual(contract.required_federated_media_status_runtime_tokens, [], "no remote-media import runtime may be required");
  assert.deepEqual(contract.required_federated_media_status_ui_test_tokens, [], "no remote-media import UI may be required");
  assert.ok(federatedCard.includes("src={item.url}"));
  assert.match(federatedCard, /function safeBloggerMediaUrl/);
  assert.ok(federatedCard.includes('post.avatarStorage === "blogger" ? safeBloggerMediaUrl(post.avatarUrl || "") : ""'));
  assert.match(federatedCard, /Remote media is not loaded automatically for privacy/);
  assert.match(federatedCard, /Remote avatar not loaded for privacy/);
  assert.match(federationUi, /ORIGIN-HOSTED MEDIA/);
  assert.match(federatedCard, /export function FederatedRemoteAttachment\(\{attachment\}/);
  assert.match(federationUi, /<FederatedRemoteAttachment\s+attachment=\{attachment\}\s*\/>/);
  assert.doesNotMatch(federatedCard, /src=\{attachment\.url\}/);
  assert.match(federatedCard, /does not import, proxy, cache or re-host these bytes/);
  assert.doesNotMatch(federatedCard, /onImportMedia/);
  assert.match(federationUi, /Discover a Fediverse instance/);
  assert.match(federationUi, /Fediverse instance discovery starts with 15 curated worldwide suggestions/);
  assert.match(federationUi, /public HTTPS domain exposing supported instance or NodeInfo metadata/);
  assert.match(federationUi, /CURATED_INSTANCE_CANDIDATES/);
  assert.match(federationUi, /Reachable now/);
  assert.match(federationUi, /misskey.io/);
  assert.match(federationRuntime, /discoverFederationInstance/);
  assert.match(federationRuntime, /storage:"remote-reference",importRequired:false/);
  assert.match(federationRuntime, /Federated media stays on its originating server/);
  for (const token of contract.required_federation_security_runtime_tokens || []) assert.ok(federationRuntime.includes(token), token);
  for (const token of contract.required_federation_security_test_tokens || []) assert.ok(federationSecurityTest.includes(token), token);
  assert.match(federationCss, /federated-world-pulse-grid/);
  assert.ok(mediaImportUiTest.includes("return json") && mediaImportUiTest.includes("410"));
  assert.doesNotMatch(federatedCard, /Import media to Blogger|rightsConfirmed/);
  assert.ok(mediaImportUiTest.includes("assert.doesNotMatch(card, /Import media to Blogger/)"));
  assert.ok(federationMediaTest.includes("assert.deepEqual(backendDomains, uiDomains);"));
  assert.ok(federationMediaTest.includes("local member profile exposes its own WebFinger identity"));
  assert.equal(contract.universal_media_orchestration_policy.binary_ingestion, "Mail2Blogger-images; Blogger-native-editor-videos");
  assert.equal(contract.universal_media_orchestration_policy.testagram_file_byte_transfer, true);
  assert.equal(contract.universal_media_orchestration_policy.delivered_image_limit_bytes, 3145728);
  assert.equal(contract.universal_media_orchestration_policy.source_image_limit_bytes, 12582912);
  for (const required of ["src/BloggerMail2BloggerSettings.tsx","worker/blogger-mail2blogger.ts","worker/migrations/20261212_blogger_mail2blogger.sql","worker/migrations/20261212_blogger_mail2blogger_job_columns.sql","tool/test_blogger_mail2blogger.mjs","tool/test-blogger-media-picker.mjs"]) {
    assert.ok(contract.required_runtime_files.includes(required), required);
  }
  for (const required of ["npm run test:mail2blogger","npm run test:blogger-media-picker","npm run test:composer-media-studio","npm run test:blogger-media-security"]) {
    assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  }
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
  assert.ok(contract.required_runtime_features["src/media-upload-orchestrator.ts"].includes("rotateBloggerMediaIdempotencyKeyFromMetadata"));
  assert.ok(contract.required_runtime_files.includes("tool/test_marketplace_blogger_media.mjs"));
  assert.ok(contract.required_runtime_features["src/marketplace.tsx"].includes("imageAssetId:imageAsset?.id||undefined"));
  assert.ok(contract.required_runtime_features["src/marketplace.tsx"].includes("Choose an existing Blogger photo"));
  assert.equal(contract.shared_media_picker_policy.component, "src/BloggerMediaPicker.tsx");
  assert.ok(contract.universal_media_orchestration_policy.feature_surfaces.includes("marketplace_product_photos"));
  assert.ok(contract.universal_media_orchestration_policy.feature_surfaces.includes("page_branding"));
  assert.ok(contract.universal_media_orchestration_policy.feature_surfaces.includes("media_library"));
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("Public Blogger media cannot be attached to private community discussions"));
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("media:mediaUnavailable?[]:parsed"));
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("mediaUnavailable"));
  assert.equal(contract.frontend_product_direction.primary_reference, "X.com");
  assert.equal(contract.frontend_product_direction.secondary_reference, "Bluesky");
  assert.equal(contract.frontend_product_direction.brand_identity, "Testagram");
  for (const required of ["src/action-hub.tsx", "src/action-hub.css", "src/deep-links.ts", "tool/test_action_hub.mjs", "tool/test_deep_links.mjs", "public/manifest.webmanifest", "public/sw.js"]) {
    assert.ok(contract.required_runtime_files.includes(required), required);
  }
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("<ActionHub"));
  assert.ok(contract.required_runtime_features["src/action-hub.css"].includes("bottom:92px"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:deep-links"));
  for (const required of ["src/moderation-center.tsx", "src/moderation-center.css", "tool/test-moderation-center.mjs", "tool/test-infinite-feed-ui.mjs"]) {
    assert.ok(contract.required_runtime_files.includes(required), required);
  }
  for (const required of ["npm run test:moderation-center", "node tool/test-infinite-feed-ui.mjs"]) {
    assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  }
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('page==="moderation"&&<DeferredSectionBoundary><React.Suspense'));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('page==="moderation"&&<DeferredSectionBoundary><React.Suspense'));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('if(route.page==="saved")setView("saved")'));
  assert.ok(contract.required_runtime_features["src/deep-links.ts"].includes("new Set(APP_ROUTES)"));
  assert.ok(workflow.includes("HTTP-only smoke checks"), "Main CI must use the HTTP-only frontend smoke gate retained by Actions Rank v117");


  assert.ok(contract.required_runtime_files.includes("src/app-navigation.ts"));
  assert.ok(contract.required_runtime_files.includes("tool/test-unified-navigation.mjs"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("PRIMARY_NAV_ITEMS.map("));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("MOBILE_NAV_ITEMS.map("));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("APP_NAV_ITEMS.map("));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("const navigateFeature="));
  assert.ok(contract.required_runtime_features["tool/test_social_feed_ranking.mjs"].includes("anonymous visitors receive the public discovery inventory"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:ui"));
  assert.equal(contract.federation_commit, federationCommit);
  assert.ok(contract.required_federation_protocol_tokens.includes('if(component==="@query")return url.search;'));
  assert.ok(contract.required_federation_test_tokens.includes("RFC9421 @query is the empty string when the target URI has no query component"));
  const federationSource = read("federation-protocol/src/index.js");
  const federationTests = read("federation-protocol/test/activitypub.test.js");
  assert.ok(federationSource.includes('if(component==="@query")return url.search;'));
  assert.ok(federationTests.includes("RFC9421 @query is the empty string when the target URI has no query component"));
  for (const token of [
    "const requiresDigest=method===\"POST\"||hasDigestComponent;",
    "input.algorithm===\"ed25519\"?{name:\"Ed25519\"}"
  ]) assert.ok(contract.required_federation_protocol_tokens.includes(token), token);
  for (const token of [
    "RFC9421 Ed25519 signs and verifies POST bodies and rejects tampering",
    "RFC9421 Ed25519 Authorized Fetch GET does not require Content-Digest",
    "RFC9421 parser rejects duplicate covered components, invalid timestamps and unknown algorithms"
  ]) assert.ok(contract.required_federation_test_tokens.includes(token), token);
  for (const token of [
    "if(modern.contentDigest)modernHeaders.set(\"Content-Digest\",modern.contentDigest);",
    "if(!modern.contentDigest)throw new Error(\"RFC9421 POST signature is missing Content-Digest\");"
  ]) assert.ok(contract.required_authorized_fetch_tokens.includes(token), token);
  assert.ok(federationSource.includes("const requiresDigest=method===\"POST\"||hasDigestComponent;"));
  assert.ok(federationTests.includes("RFC9421 Ed25519 Authorized Fetch GET does not require Content-Digest"));
  assert.ok(federationRuntime.includes("if(modern.contentDigest)modernHeaders.set(\"Content-Digest\",modern.contentDigest);"));
  assert.ok(federationRuntime.includes("if(!modern.contentDigest)throw new Error(\"RFC9421 POST signature is missing Content-Digest\");"));
  for (const required of [
    "docs/UNIVERSAL_IDENTITY.md",
    "worker/migrations/20261209_testagram_universal_identity.sql",
    "worker/migrations/20261209_blogger_media_upload_jobs.sql",
    "tests/media_upload_jobs_test.py"
  ]) assert.ok(contract.required_runtime_files.includes(required), required);
  for (const required of [
    "npm run test:blogger-media-security",
    "npm run test:blogger-media-bridge"
  ]) assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  const mediaFeatures = contract.required_runtime_features["worker/index.ts"];
  for (const required of [
    'if(p==="/api/media/upload"&&r.method==="POST"){',
    'if(p==="/api/media/upload-status"&&r.method==="GET")',
    "media_upload_jobs",
    'async function reconcileMediaUploadJob(',
    'if(p==="/api/media/upload-session"&&r.method==="POST"){'
  ]) assert.ok(mediaFeatures.includes(required), required);
  for (const required of ["BloggerMediaPicker","purpose=\"Testagram post video\"","purpose=\"Threaded reply attachment\"","purpose=\"Threaded reply video\"","Synchronize selected scheduled post","Verified Blogger-native video selected for this post.","setMediaAssets(current=>[{id:asset.id,blog_id:asset.blog_id,media_url:asset.media_url"]) {
    assert.ok(contract.required_runtime_features["src/main.tsx"].includes(required), required);
  }
  assert.ok(contract.required_runtime_files.includes("src/media-upload-orchestrator.ts"));
  const orchestratorFeatures = contract.required_runtime_features["src/media-upload-orchestrator.ts"];
  for (const required of ["prepareBloggerMediaUpload","verifyBloggerMediaUpload","/api/media/upload","/api/media/upload-session","/api/media/draft-sync","/api/media/upload-status?key=","owned, verified Blogger-hosted asset"]) {
    assert.ok(orchestratorFeatures.includes(required), required);
  }
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:media-upload-orchestrator"));
  assert.ok(contract.required_runtime_files.includes("docs/BLOGGER_MEDIA_BRIDGE.md"));
  assert.ok(contract.required_runtime_files.includes("tool/test_blogger_media_bridge.mjs"));
  assert.ok(contract.required_runtime_features["docs/MEDIA_STORAGE.md"].includes("D1 stores ownership, upload state, provider IDs, metadata and stable references only"));
  const actionsRankWorkflow = read("actions-rank-contract/.github/workflows/integration-contract.yml");
  assert.match(actionsRankWorkflow, new RegExp(`repository: Trendyzima/federation\\n\\s+ref: ${contract.federation_commit}`));
  assert.ok(actionsRankWorkflow.includes(`expected="${contract.federation_commit}"`));
  assert.ok(contract.required_runtime_files.includes("src/social-feed-ranking.ts"));
  for (const required of ["src/BloggerMediaPicker.tsx","src/blogger-media-picker.css","tool/test-blogger-media-picker.mjs","tool/test-marketplace-social-commerce.mjs","tool/test-pages-branding.mjs"]) {
    assert.ok(contract.required_runtime_files.includes(required), required);
  }
  for (const required of ["npm run test:profile-avatar-upload","npm run test:pages-branding","npm run test:marketplace-social-commerce","npm run test:media-upload-orchestrator","npm run test:blogger-media-bridge"]) {
    assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  }

  assert.ok(contract.required_runtime_files.includes("src/ProfileAvatarUpload.tsx"));
  for (const required of ["src/BloggerMediaPicker.tsx","src/blogger-media-picker.css","tool/test-blogger-media-picker.mjs","tool/test-marketplace-social-commerce.mjs","tool/test-pages-branding.mjs"]) {
    assert.ok(contract.required_runtime_files.includes(required), required);
  }
  for (const required of ["npm run test:profile-avatar-upload","npm run test:pages-branding","npm run test:marketplace-social-commerce","npm run test:media-upload-orchestrator","npm run test:blogger-media-bridge"]) {
    assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  }
  assert.ok(contract.required_runtime_features["src/BloggerMediaPicker.tsx"].includes("prepareBloggerMediaUpload"));
  for (const required of ["purpose=\"Community discussion photo\"","purpose=\"Community discussion video\"","selectCommunityMediaAsset","Only verified Blogger assets can be published."]) {
    assert.ok(contract.required_runtime_features["src/main.tsx"].includes(required), required);
  }
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("Public Blogger media cannot be attached to private community discussions"));
  assert.ok(contract.required_runtime_files.includes("tests/community_discussions_test.py"));

  assert.ok(contract.required_runtime_features["src/marketplace.tsx"].includes("imageAssetId:imageAsset?.id||undefined"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("purpose=\"Page square logo\""));

  assert.ok(contract.required_runtime_files.includes("tool/test-profile-avatar-upload.mjs"));
  assert.ok(contract.required_runtime_files.includes("src/media-upload-orchestrator.ts"));
  assert.ok(contract.required_runtime_files.includes("tool/test_media_upload_orchestrator.mjs"));
  assert.equal(contract.universal_media_orchestration_policy.binary_ingestion, "Mail2Blogger-images; Blogger-native-editor-videos");
  assert.equal(contract.universal_media_orchestration_policy.testagram_file_byte_transfer, true);
  assert.equal(contract.profile_avatar_media_policy.storage_provider, "blogger");
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:media-upload-orchestrator"));
  assert.ok(contract.required_runtime_files.includes("src/marketplace.tsx"));
  assert.ok(contract.required_runtime_files.includes("src/marketplace.css"));
  assert.ok(contract.required_runtime_features["src/marketplace.tsx"].includes("Compare up to three products at a time"));
  assert.ok(contract.required_runtime_features["src/marketplace.css"].includes("market-compare-grid"));
  assert.ok(contract.required_runtime_files.includes("tests/social_discovery_personalized_feeds_test.py"));
  assert.ok(contract.required_runtime_files.includes("tests/federation_update_test.py"));
  assert.ok(contract.required_runtime_files.includes("tool/test_federated_media_import_ui.mjs"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("FederatedWorldPulse"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("FederatedActorProfile"));
  assert.ok(contract.required_runtime_features["src/federation.tsx"].includes("webfingerHandle"));
  // The ORIGIN-HOSTED MEDIA label belongs to the federation panel, not the reusable feed-card renderer.

  assert.ok(contract.required_runtime_features["src/federated-feed-card.tsx"].includes("function safeHttpsUrl"));
  const rankWorkflow = read("actions-rank-contract/.github/workflows/integration-contract.yml");
  assert.match(rankWorkflow, /node --test tool\/test_federation_media\.mjs/, "Actions Rank v117 must execute the active origin-hosted federation media conformance suite, not the retired import UI test");
  assert.ok(contract.required_runtime_files.includes("tool/test_federation_security.mjs"));
  for (const required of [
    "src/notification-center.tsx", "src/notification-center.css",
    "src/direct-messages.tsx", "src/direct-messages.css",
    "tool/test_notification_center_discovery.mjs", "tool/test_direct_message_center.mjs",
    "src/page-experience.tsx", "src/page-experience.css", "tool/test-pages-experience.mjs",
    "worker/migrations/20261208_recursive_social_comment_replies.sql"
  ]) assert.ok(contract.required_runtime_files.includes(required), required);
  for (const required of [
    "npm run test:notification-center-discovery", "npm run test:direct-message-center", "npm run test:pages-ui"
  ]) assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes(required), required);
  for (const required of [
    "20261208_recursive_social_comment_replies.sql", "parent_reply_id",
    "20261208_social_action_counts.sql", "20261208_feed_engagement_versions.sql"
  ]) assert.ok(contract.required_runtime_workflows[".github/workflows/deploy-worker.yml"].includes(required), required);
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("feed-infinite-sentinel"));
  assert.ok(contract.required_federation_activity_types.includes("Update"));
  assert.ok(contract.required_authorized_fetch_tokens.includes("signHttpMessageRequest"));
  assert.ok(contract.required_federation_protocol_tokens.includes("export async function signHttpMessageRequest"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("pinnedFeedIds"));
  assert.ok(contract.required_social_discovery_tables.includes("user_feed_preferences"));
  assert.ok(contract.required_social_discovery_tables.includes("user_feed_learning"));
  assert.ok(contract.required_companion_files.includes("tool/test_feed_quality.mjs"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("federatedDiscoveryPosts.find(item=>item.url===id)"));
  assert.ok(contract.required_runtime_features["src/federated-feed-card.tsx"].includes("data-testagram-post={post.url}"));
  assert.ok(contract.required_runtime_features["src/social-feed-ranking.ts"].includes("matchesMutedTopic"));
  assert.ok(contract.required_runtime_features["src/social-feed-ranking.ts"].includes("prioritizeFresh"));
  assert.ok(contract.required_runtime_features["src/social-feed-ranking.ts"].includes("sourceCounts"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('document.addEventListener("visibilitychange",handleVisibility)'));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('geminiFeedTopics[feedAiKey("blogger",post.id,post.title,post.labels||[],excerpt(post.html).slice(0,240))]'));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('geminiFeedTopics[feedAiKey("federation",post.url,post.title,post.labels||[],"")]'));
  assert.ok(contract.required_runtime_files.includes("src/feed-topic-ai.ts"));
  assert.ok(contract.required_runtime_features["src/video-feed-ranking.ts"].includes('if (preferences.mode === "latest" || preferences.mode === "following")'));
  assert.ok(contract.required_runtime_features["tests/cache_scaling_test.py"].includes("videoHistoryAccount"));
  assert.ok(contract.required_runtime_files.includes("src/home-discovery.tsx"));
  assert.ok(contract.required_runtime_features["src/home-discovery.tsx"].includes("const publicationJobs: Array<Promise<Publication[]>> = ["));
  assert.ok(contract.required_runtime_features["src/home-discovery.tsx"].includes("loadedAccountKey !== accountKey"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('accountKey={accountUser?.id||"anonymous"}'));
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("AS is_following"));
  assert.ok(contract.required_runtime_features[".github/workflows/deploy-worker.yml"].includes("pagesData.pages.some(page => Number(page.is_following) !== 0)"));
  assert.ok(contract.required_runtime_features["tests/social_discovery_personalized_feeds_test.py"].includes("test_home_discovery_studio_merges_sources_and_prioritizes_member_interests"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("node --experimental-strip-types tool/test_social_feed_ranking.mjs"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:profile-avatar-upload"));
  assert.ok(contract.required_runtime_files.includes("src/organic-feed.ts"));
  assert.ok(contract.required_runtime_files.includes("src/federated-feed-card.tsx"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("tool/test_organic_feed.mjs"));
  assert.ok(contract.required_runtime_files.includes("tests/federation_discovery_test.py"));
  assert.ok(contract.required_runtime_features["worker/federation.ts"].includes('path === "/api/federation/discovery"'));
  assert.ok(contract.required_runtime_workflows[".github/workflows/deploy-worker.yml"].includes("/api/federation/discovery?limit=1"));
  const workerDeploymentProbe = read(".github/workflows/deploy-worker.yml");
  assert.ok(workerDeploymentProbe.includes('/api/federation/instances?domain=mastodon.social'), "production verification must prove the authenticated instance-discovery route exists");
  assert.ok(contract.required_runtime_files.includes("docs/MEDIA_STORAGE.md"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes('mediaType:"video"'));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("bloggerVideoHost"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/deploy-worker.yml"].includes("SELECT media_url,mime_type,duration_seconds,storage_provider FROM media_assets LIMIT 0"));
  assert.ok(contract.required_runtime_files.includes("tests/media_metadata_test.py"));
  assert.ok(contract.required_scaling_files.includes("worker/index.ts") && read("worker/index.ts").includes("ON CONFLICT(owner_id,blog_id,media_url) DO UPDATE SET"));
  assert.ok(contract.required_runtime_features["tests/media_metadata_test.py"].includes("test_existing_media_metadata_is_updated_without_replacing_asset_identity"));
  assert.ok(contract.required_runtime_files.includes("src/quality-polish.css"));
  assert.ok(contract.required_runtime_files.includes("tool/test_internal_post_navigation.mjs"));
  assert.ok(contract.required_runtime_files.includes("tests/media_proxy_test.py"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("function isBloggerPostUrl(value:string)"));
  assert.ok(read("worker/index.ts").includes("proxyBloggerVideo"));
  for (const required of [
    "api/public/posts?maxResults=",
    "loadTestagramPostsPage",
    "api/public/videos?maxResults=",
    "bloggerVideoDeliveryUrl",
    "parseFeedEntries"
  ]) assert.ok(contract.required_runtime_features["src/blogger.ts"].includes(required), required);
  assert.ok(contract.required_runtime_features["worker/index.ts"].includes("blogger.googleusercontent.com"));
  assert.ok(read("worker/index.ts").includes("blogger.googleusercontent.com"));
  assert.ok(contract.required_runtime_files.includes("tool/test_video_experience.mjs"));
  assert.ok(contract.required_runtime_files.includes("tool/test_question_answer_discovery.mjs"));
  assert.ok(contract.required_runtime_files.includes("tool/test_community_discussion_discovery.mjs"));
  assert.ok(contract.required_runtime_files.includes("tool/test_creator_ledger_studio.mjs"));
  assert.ok(contract.required_runtime_files.includes("src/csv-export.ts"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("node --test tool/test_video_experience.mjs"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:question-answer-discovery"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:community-discussion-discovery"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("npm run test:creator-ledger-studio"));
  assert.ok(contract.required_runtime_features["src/csv-export.ts"].includes("^[\\t\\r\\n]"));
  assert.ok(contract.required_runtime_features["src/csv-export.ts"].includes("^[\\s]*[=+\\-@]"));
  assert.ok(contract.required_runtime_features["src/monetization.tsx"].includes("toCsv(rows)"));

});

test("production federation serializers receive immutable Testagram actor URLs directly", () => {
  const runtime = read("worker/federation.ts");
  assert.ok(runtime.includes("actorUrl: profile.actor_url"), "Actor documents must be built with the stored immutable actor URL");
  assert.ok(runtime.includes("actorUrl: account.actor_url, postId:"), "published Notes must be attributed by the protocol builder to the stored immutable actor URL");
  assert.ok(runtime.includes('buildCreate({ origin: origin(env), username: account.username, actorUrl: account.actor_url'), "Create must receive the same immutable actor URL directly");
  assert.ok(runtime.includes("buildUpdate({"), "Actor and public Note updates must use the shared protocol builder");
  assert.ok(runtime.includes('buildFollow({ origin:origin(env),username:account.username,actorUrl:account.actor_url'), "Follow must receive the same immutable actor URL directly");
  assert.doesNotMatch(runtime, /bindStableActorIdentity/, "production must not mutate protocol objects after serialization");
});
test("pinned federation checkout is the protocol library, not a second service", () => {
  const pkg = JSON.parse(read("federation-protocol/package.json"));
  assert.equal(pkg.name, "@testagram/federation");
  assert.equal(pkg.private, false);
  assert.equal(pkg.scripts.test, "node --test");
  assert.equal(pkg.scripts.check, "node --check src/index.js && node --test");
  const readme = read("federation-protocol/README.md");
  assert.match(readme, /Main owns actor identity, authorization, durable federation state and public execution/i);
  assert.match(readme, /not a separately deployed social network or identity provider/i);
  assert.match(readme, /Main owns actor identity, authorization, durable federation state and public execution/i);
  assert.match(readme, /actions-rank/i);
  const protocol = read("federation-protocol/src/index.js");
  assert.ok(protocol.includes('"Update"'), "ActivityPub Update validation must be included in the pinned protocol library");
  assert.ok(protocol.includes("Only explicitly public content can be federated"), "followers-only Notes must fail closed at the protocol boundary");
  assert.ok(protocol.includes("export async function signHttpMessageRequest"), "RFC9421 signing must be included in the pinned protocol library");
  assert.ok(protocol.includes("export function getSignatureKeyId"), "RFC9421 key discovery must be included in the pinned protocol library");
  assert.ok(protocol.includes("function resolveActorId(base, username, actorUrl)"), "the pinned protocol library must support immutable Testagram actor URLs");
  for (const symbol of [
    "buildActor", "buildNote", "buildCreate", "buildUpdate", "buildFollow",
    "buildAcceptFollow", "validateInboundActivity", "verifyHttpSignature"
  ]) assert.ok(protocol.includes(`export function ${symbol}`) || protocol.includes(`export async function ${symbol}`), symbol);
});


test("canonical blueski.top WebFinger and NodeInfo routes belong to Main", () => {
  const wrangler = read("wrangler.toml");
  assert.match(wrangler, /pattern = "api\.blueski\.top", custom_domain = true/);
  assert.ok(wrangler.includes('PUBLIC_HANDLE_ORIGIN = "https://blueski.top"'), "public handles use the Blueski apex");
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/webfinger*"'));
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/nodeinfo*"'));
  assert.doesNotMatch(wrangler, /testagram\.site/);
  const runtime = read("docs/FEDERATION_RUNTIME.md");
  assert.match(runtime, /canonical public discovery routes are owned by the Main Cloudflare Worker/i);
  assert.match(runtime, /acct:alice@blueski\.top/);
  const liveWorkflow = read(".github/workflows/federation-live-smoke.yml");
  assert.match(liveWorkflow, /workflow_dispatch/);
  assert.ok(liveWorkflow.includes("node tool/test_federation_live.mjs"));
  assert.doesNotMatch(liveWorkflow, /CLOUDFLARE_API_TOKEN|apply_d1_migrations|wrangler deploy/i);
  const liveSmoke = read("tool/test_federation_live.mjs");
  for (const required of ["Gargron@mastodon.social", "syuilo@misskey.io", "application/jrd+json", "NodeInfo 2.0 document", "unsigned ActivityPub POST", 'redirect: "manual"', "TESTAGRAM_FEDERATION_SMOKE_REMOTE_POST_ID", "authenticated live federated discovery", "expected remote post has not been ingested"]) {
    assert.ok(liveSmoke.includes(required), required);
  }
  const federation = read("worker/federation.ts");
  assert.ok(federation.includes("parseLocalWebFingerTarget"));
  assert.ok(federation.includes('headers.set("vary", "Accept")'));
  assert.ok(federation.includes('headers.set("vary", "rel")'));
  assert.ok(federation.includes('"application/jrd+json, application/json"'));
});


test("signed inbound and outbound federation lifecycle is exercised against SQLite D1", () => {
  const runtimeTest = read("tool/test_federation_runtime_integration.mjs");
  const packageJson = JSON.parse(read("package.json"));
  const ci = read(".github/workflows/testagram-ci.yml");
  const federationRuntimeCommand = packageJson.scripts["test:federation-runtime"] || "";
  assert.ok(federationRuntimeCommand.startsWith("node --experimental-strip-types tool/test_federation_runtime_integration.mjs && node --test tool/test_federation_api_route_contract.mjs"), "federation runtime must execute its integration and API route tests");
  assert.ok(federationRuntimeCommand.includes("npm run test:federation-security"), "federation runtime must execute security regressions");
  assert.ok(federationRuntimeCommand.includes("npm run test:federation-delivery-reliability"), "federation runtime must execute delivery reliability regressions");
  assert.ok(ci.includes("npm run test:federation-runtime"));
  for (const required of [
    'from "node:sqlite"',
    'new DatabaseSync(":memory:")',
    "handleFederationRequest",
    "dispatchFederationJobs",
    "publishLocalReply",
    "deleteLocalReply",
    "Outbound local reply Create and Delete",
    "native post federation publish",
    "native post federation Update",
    "preserve its ActivityPub Note ID",
    "editing a native post must enqueue an ActivityPub Update",
    "verifyHttpSignature",
    "signed inbound Follow",
    "signed inbound Create",
    "duplicate Create",
    "signed inbound Update",
    "followers-only updates must be removed from public feed content",
    "signed remote Delete",
    "duplicate Follow",
    "outbound Follow retry",
    "remote Undo",
    "local unfollow delivery",
    "deliveryStatuses.push(503)",
    "application/jrd+json",
    "globalThis.fetch = async"
  ]) assert.ok(runtimeTest.includes(required), required);
  assert.doesNotMatch(runtimeTest, /api\.blueski\.top|CLOUDFLARE_API_TOKEN|wrangler deploy/i);
});

test("production Worker deployment is gated by the local signed lifecycle and public discovery smoke", () => {
  const deploy = read(".github/workflows/deploy-worker.yml");
  assert.ok(deploy.includes("npm run test:federation-runtime"));
  assert.ok(deploy.includes("name: Run read-only live federation smoke for audit-only preflight\n        if: ${{ inputs.audit_only }}\n        run: npm run test:federation-live"));
  assert.ok(deploy.includes("name: Verify live federation interoperability after Worker deployment\n        if: ${{ github.event_name == 'workflow_dispatch' && inputs.deploy_worker }}\n        env:\n          TESTAGRAM_FEDERATION_SMOKE_TOKEN: ${{ secrets.TESTAGRAM_FEDERATION_SMOKE_TOKEN }}\n        run: npm run test:federation-live"));
  for (const required of ["WebFinger must reach the federation handler", "NodeInfo discovery must return HTTP 200", "NodeInfo 2.0 must return HTTP 200"]) {
    assert.ok(deploy.includes(required), required);
  }
  assert.match(deploy, /workflow_dispatch/);
  const trigger = deploy.split("permissions:", 1)[0];
  assert.match(trigger, /workflow_dispatch/);
  assert.ok(!trigger.includes("push:"), "production Worker deployment and D1 migrations must never run automatically on main pushes");
});

test("federated discovery is authenticated, bounded and moderation-aware", () => {
  const federation = read("worker/federation.ts");
  assert.ok(federation.includes('path === "/api/federation/discovery"'));
  for (const required of [
    "services.rateLimitScoped",
    "o.deleted=0",
    "o.visibility='public'",
    "o.in_reply_to IS NULL",
    "federation_moderation",
    "federation_remote_blocks",
    "actor_rank<=4",
    "domain_rank<=20",
    "duplicate_rank=1",
    "safeRemoteUrl",
    'source: "federation" as const',
    "cache-control",
  ]) assert.ok(federation.includes(required), required);
  const deployment = read(".github/workflows/deploy-worker.yml");
  assert.match(deployment, /\/api\/federation\/discovery\?limit=1/);
});


test("Blogger remains the binary media store with Mail2Blogger images and editor videos", () => {
  const worker = read("worker/index.ts");
  for (const required of [
    "video/webm",
    "duration_seconds",
    "proxyBloggerVideo",
    'status:302',
    "location:target.href",
    "target.protocol!==\"https:\"",
    "storage_provider='blogger'",
    "Blogger API v3 does not document a supported binary media-upload operation",
    "uploadMode:\"native-blogger-editor\"",
    "ON CONFLICT(owner_id,blog_id,media_url) DO UPDATE SET",
  ]) assert.ok(worker.includes(required), required);

  const picker = read("src/BloggerMediaPicker.tsx");
  assert.ok(picker.includes('mediaType?:"image"|"video"'));
  assert.ok(picker.includes("prepareBloggerMediaUpload"));
  assert.ok(picker.includes("verifyBloggerMediaUpload"));
  assert.ok(picker.includes("video/mp4"));
  assert.ok(picker.includes("image/jpeg"));
  assert.ok(picker.includes("Upload image to Blogger"));
  assert.ok(picker.includes("writePending(result,purpose,ownerId)"));
  assert.ok(picker.includes("Open Blogger separately"));
  const orchestrator = read("src/media-upload-orchestrator.ts");
  assert.ok(orchestrator.includes('/api/media/upload'));
  assert.ok(orchestrator.includes('deliveryMode: "mail2blogger"'));
  assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
  assert.ok(worker.includes("buildMail2BloggerMimeMessage"));
  assert.ok(worker.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
  assert.ok(worker.includes("encrypted_email_address"));
  const main = read("src/main.tsx");
  const publish = main.slice(main.indexOf("const publishPost="), main.indexOf("const votePoll="));
  assert.match(publish, /mediaType:"video"/);
  assert.match(publish, /bloggerVideoHost/);
  assert.doesNotMatch(publish, /youtube\.com|youtu\.be/);
  assert.match(main, /Your registered Blogger media/);
  assert.match(main, /duration_seconds/);
  const videoEmbed = read("src/video-embed.ts");
  assert.match(videoEmbed, /provider:"Blogger"/);
  assert.doesNotMatch(videoEmbed, /youtube-nocookie|youtube\.com\/embed|vimeo\.com\/video/);
  const videoPlayer = read("src/main.tsx");
  assert.doesNotMatch(videoPlayer, /youtube-nocookie|youtube\.com\/embed|vimeo\.com\/video/);
  assert.ok(read("tool/test_video_embed.mjs").includes("YouTube and Vimeo URLs are never converted into player embeds"));
  const workerVideo = read("worker/index.ts");
  assert.match(workerVideo, /uploadEnabled:false/);
  assert.match(workerVideo, /Open external video source/);
  assert.doesNotMatch(workerVideo, /https:\/\/www\.youtube\.com\/embed/);
  assert.match(workerVideo, /p==="\/api\/youtube\/uploads"\|\|p\.startsWith\("\/api\/youtube\/uploads\/"\)/);
  const mediaDocs = read("docs/MEDIA_STORAGE.md");
  assert.match(mediaDocs, /Blogger remains the canonical binary host/);
  assert.match(mediaDocs, /Cloudflare Worker is a control-plane and metadata service; it validates Blogger media origins and issues bounded redirects, but never stores or relays video bytes/);
  assert.match(mediaDocs, /without a Worker byte proxy/);
  assert.match(mediaDocs, /directly from the creator's Blogger CDN/);
  const mediaRoute = worker.slice(worker.indexOf('if(p.startsWith("/media/")&&(r.method==="GET"||r.method==="HEAD"))'), worker.indexOf('if(p==="/api/upload"'));
  assert.match(mediaRoute, /return new Response\(null,\{status:302,headers:\{location:target\.href/);
  assert.match(mediaRoute, /cloudflare-cdn-cache-control/);
  assert.doesNotMatch(mediaRoute, /proxyBloggerVideo\(r,asset\.media_url|fetch\(asset\.media_url|arrayBuffer\(\)/);
  const blogger = read("src/blogger.ts");
  assert.ok(blogger.includes("bloggerVideoDeliveryUrl"));
  assert.ok(blogger.includes("blogger.googleusercontent.com"));
  assert.ok(!blogger.includes("/media/proxy?url="));
  assert.ok(blogger.includes("parseEntry(entry,apiBase)"));
  assert.match(mediaDocs, /Audio and arbitrary document uploads.*not supported yet/);
  const deploy = read(".github/workflows/deploy-worker.yml");
  assert.match(deploy, /SELECT media_url,mime_type,duration_seconds,storage_provider FROM media_assets LIMIT 0/);
  assert.ok(read("tests/media_metadata_test.py").includes("test_verified_import_updates_known_metadata_without_replacing_asset_identity"));
});

test("public feed CORS preflight and source degradation remain resilient", () => {
  const worker = read("worker/index.ts");
  const cors = read("worker/cors.ts");
  assert.match(cors, /"content-type", "authorization", "cache-control"/);
  assert.match(cors, /"idempotency-key"/);
  assert.match(cors, /requestedHeaders\.some\(value => !ALLOWED_HEADERS\.has\(value\)\)/);
  assert.match(worker, /if\(r\.method==="OPTIONS"\)return withCorsResponse\(new Response\(null,\{status:204\}\),r,e\.APP_ORIGIN\)/);
  assert.match(worker, /isAllowedOrigin\(origin,e\.APP_ORIGIN\)/);
  assert.doesNotMatch(worker, /access-control-allow-origin["']\s*:\s*["']\*["']/i);
  const blogger = read("src/blogger.ts");
  assert.match(blogger, /loadTestagramPostsPage\(pageSize,startIndex,apiBase\)/);
  assert.match(blogger, /Testagram posts are temporarily unavailable/);
  assert.match(blogger, /refusing to substitute a single Blogger account/);
  assert.doesNotMatch(blogger, /api\/public\/feed\?maxResults=/);
  assert.doesNotMatch(blogger, /headers:\{accept:"application\/json","cache-control":"no-cache"\}/);
});


test("community staff permissions are owner-controlled, scoped and enforced", () => {
  const schema = read("worker/schema.sql");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS community_role_permissions/);
  assert.match(schema, /idx_community_role_permissions_role/);
  assert.match(schema, /idx_community_role_permissions_role/);
  const worker = read("worker/index.ts");
  for (const required of [
    "async function hasCommunityPermission",
    'if(p==="/api/communities/permissions"',
    "staff_permission_updated",
    'hasCommunityPermission(e,id,me.id,"review_submissions")',
    'hasCommunityPermission(e,id,me.id,"moderate_content")',
    'hasCommunityPermission(e,id,me.id,"review_appeals")',
    'hasCommunityPermission(e,c.id,me.id,"manage_settings")',
    'hasCommunityPermission(e,b.communityId,me.id,"pin_posts")',
    'hasCommunityPermission(e,link.community_id,me.id,"feature_answers")'
  ]) assert.ok(worker.includes(required), required);
  const app = read("src/main.tsx");
  assert.match(app, /Staff permission controls/);
  assert.match(app, /community-role-permissions/);
  assert.match(app, /saveCommunityRolePermission/);
  const deploy = read(".github/workflows/deploy-worker.yml");
  assert.ok(deploy.includes("community_role_permissions"));
});

test("Actions Rank cache-first contract remains pinned and enforced", () => {
  const contract = JSON.parse(read("actions-rank-contract/integration-contract.json"));
  assert.ok(Number.isSafeInteger(contract.contract_version) && contract.contract_version > 0, "Actions Rank contract version must be a positive integer");
  assert.deepEqual(contract.dual_provider_video_policy.providers, ["blogger"]);
  assert.ok(contract.required_runtime_files.includes("src/social-feed-ranking.ts"));
  assert.ok(contract.required_runtime_files.includes("tests/social_discovery_personalized_feeds_test.py"));
  assert.ok(contract.required_runtime_files.includes("tests/federation_update_test.py"));
  assert.ok(contract.required_federation_activity_types.includes("Update"));
  assert.ok(contract.required_authorized_fetch_tokens.includes("signHttpMessageRequest"));
  assert.ok(contract.required_runtime_features["src/main.tsx"].includes("pinnedFeedIds"));
  assert.ok(contract.required_social_discovery_tables.includes("user_feed_preferences"));
  assert.ok(contract.required_runtime_workflows[".github/workflows/testagram-ci.yml"].includes("node --experimental-strip-types tool/test_social_feed_ranking.mjs"));
  for (const path of ["wrangler.toml", "worker/index.ts", "worker/schema.sql", "tests/cache_scaling_test.py"]) {
    assert.ok(contract.required_scaling_files.includes(path), path);
  }
  const scaling = read("tests/cache_scaling_test.py");
  for (const feature of [
    "test_public_feed_is_served_through_worker_cache_with_stale_fallback",
    "test_engagement_reads_are_batched_and_indexed",
    "test_worker_level_response_caching_is_enabled"
  ]) assert.ok(scaling.includes(feature), feature);
});

test("communities enforce private access and provide owner governance and Quora-style Q&A", () => {
  const schema = read("worker/schema.sql");
  for (const table of [
    "community_join_requests", "community_bans", "community_post_states",
    "community_audit_log", "community_question_links", "community_settings", "community_role_permissions"
  ]) assert.match(schema, new RegExp("CREATE TABLE IF NOT EXISTS " + table));

  const worker = read("worker/index.ts");
  for (const contract of [
    'p==="/api/communities/manage"',
    'p==="/api/communities/join-requests"',
    'p==="/api/communities/moderate"',
    'p==="/api/communities/members"&&r.method==="GET"',
    'p==="/api/communities/questions"&&r.method==="GET"',
    'p==="/api/communities/questions"&&r.method==="POST"',
    'c.privacy==="private"&&!member',
    "Only the owner can change community staff roles",
    "community_post_states",
    "community_audit_log",
    "community_bans",
    "Join the private community before answering",
    "Join the private community before commenting",
    "Membership required to view this community question",
    "You cannot moderate another staff member",
  ]) assert.ok(worker.includes(contract), contract);

  const app = read("src/main.tsx");
  for (const contract of [
    "Create a community", "Community guidelines", "Private · approval required",
    "Manage community", "Join requests", "Questions & answers",
    "Make moderator", "Ask question"
  ]) assert.ok(app.includes(contract), contract);
});


test("ten-repository written contracts stay aligned with implemented ownership and media boundaries", () => {
  const actionsContract = JSON.parse(read("actions-rank-contract/integration-contract.json"));
  const mainReadme = read("README.md");
  assert.match(mainReadme, /Mail2Blogger/i);
  assert.match(mainReadme, /Blogger's editor/i);
  assert.match(mainReadme, /D1 stores owner-scoped media metadata only/i);
  assert.doesNotMatch(mainReadme, /Blogger multipart draft|single-request transfer \(currently 15 MB images/);
  const actionsReadme = read("actions-rank-contract/README.md");
  assert.match(actionsReadme, /one unified video candidate pool/i);
  assert.doesNotMatch(actionsReadme, /two-minute community feed mixer/i);
  assert.ok(actionsReadme.toLowerCase().includes("machine-readable integration contract is version " + actionsContract.contract_version));
  assert.match(actionsReadme, /Testagram-authored video publishing is Blogger-only.*YouTube\/Vimeo uploads, embeds and playback fallbacks are disabled/i);
  assert.match(actionsReadme, /both Blogger-native playback modes/i);
  const actionsGuide = read("docs/ACTIONS_RANK_INTEGRATION.md");
  assert.ok(actionsGuide.includes("Machine-readable contract version: " + actionsContract.contract_version));
  assert.match(actionsGuide, /only Testagram-authored video destination is each member's own Blogger blog/i);
  assert.doesNotMatch(actionsGuide, /version 44 machine-readable ownership contract|validated by contract v39/);
  const mediaContract = read("docs/MEDIA_STORAGE.md");
  assert.match(mediaContract, /POST `\/api\/media\/upload`/);
  assert.match(mediaContract, /Mail2Blogger/);
  assert.match(mediaContract, /Each member uploads through their own connected, writable Blogger blog/);
  assert.match(mediaContract, /Optional read-only YouTube discovery is metadata-only external-link information/);
  assert.match(mediaContract, /POST `\/api\/youtube\/uploads`.*HTTP 410/);
  assert.match(read("docs/FEDERATION_RUNTIME.md"), /Public WebFinger route ownership gate/);
});


test("NodeInfo registration policy matches the live smoke and deployed Worker", () => {
  const federation = read("worker/federation.ts");
  const identity = read("tool/test_federation_identity.mjs");
  const liveSmoke = read("tool/test_federation_live.mjs");
  const deploy = read(".github/workflows/deploy-worker.yml");
  assert.match(federation, /openRegistrations:\s*true/);
  assert.match(identity, /openRegistrations,\s*true/);
  assert.match(liveSmoke, /openRegistrations,\s*true/);
  assert.match(deploy, /nodeInfoDocumentData\.openRegistrations !== true/);
  assert.doesNotMatch(deploy, /nodeInfoDocumentData\.openRegistrations !== false/);
});

test("Cloudflare blueprint remains a greenfield build with no legacy data transfer", () => {
  const blueprint = read("docs/CLOUDFLARE_TEN_REPOSITORY_BLUEPRINT.md");
  assert.match(blueprint, /Greenfield implementation contract/);
  assert.match(blueprint, /no legacy migration, data import, cutover or compatibility transition/);
  assert.match(blueprint, /fresh, dedicated Blueski D1 database/);
  assert.match(blueprint, /Do not import or transfer legacy rows/);
  assert.match(blueprint, /supporting greenfield conformance organ/);
  assert.doesNotMatch(blueprint, /Backend migration source|Release and migration gates|Cut traffic only/);
});


test("active Flutter Main API consumers match the public OpenAPI and Worker route inventory", () => {
  const flutterApi = read("flutter-client/lib/core/main_blogger_api.dart");
  const openapi = read("api-contracts/contracts/openapi/testagram-v1.yaml");
  const inventory = JSON.parse(read("api-contracts/contracts/route-inventory/backend-public-routes.json"));
  const worker = read("worker/index.ts");
  const consumerOperations = new Set();

  for (const match of flutterApi.matchAll(/_request\(\s*'([A-Z]+)'\s*,\s*'([^']+)'/g)) {
    consumerOperations.add(match[1] + " " + match[2].replace(/\$\{Uri\.encodeComponent\(([^)]+)\)\}/g, (_, variable) => variable === "id" ? "{storyId}" : "{" + variable + "}"));
  }
  for (const match of flutterApi.matchAll(/_request\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\?\s*'POST'\s*:\s*'DELETE'\s*,\s*'([^']+)'/g)) {
    const path = match[2].replace(/\$\{Uri\.encodeComponent\(([^)]+)\)\}/g, (_, variable) => variable === "id" ? "{storyId}" : "{" + variable + "}");
    consumerOperations.add("POST " + path);
    consumerOperations.add("DELETE " + path);
  }
  assert.ok(flutterApi.includes("baseUri.resolve('/api/media/upload')"));
  consumerOperations.add("POST /api/media/upload");

  const contracted = new Set(inventory.routes
    .filter((route) => route.status === "contracted")
    .map((route) => route.method + " " + route.path));
  const openapiOperations = new Set();
  const openapiLines = openapi.split(/\r?\n/);
  for (let index = 0; index < openapiLines.length; index += 1) {
    const pathMatch = openapiLines[index].match(/^  (\/[^:]+):$/);
    if (!pathMatch) continue;
    let end = index + 1;
    while (end < openapiLines.length && !/^  \//.test(openapiLines[end])) end += 1;
    for (const line of openapiLines.slice(index + 1, end)) {
      const methodMatch = line.match(/^    (get|post|put|patch|delete|options|head):$/);
      if (methodMatch) openapiOperations.add(methodMatch[1].toUpperCase() + " " + pathMatch[1]);
    }
  }

  for (const operation of consumerOperations) {
    assert.ok(contracted.has(operation), "Flutter Main API consumer is not contracted: " + operation);
    assert.ok(openapiOperations.has(operation), "Flutter Main API consumer is absent from OpenAPI: " + operation);
  }
  assert.equal(consumerOperations.size, 56, "The reviewed current Flutter Main API surface must remain stable.");
assert.ok(
  worker.includes("NOT EXISTS(SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=f.owner_id) OR (b.blocker_id=f.owner_id AND b.blocked_id=?))"),
  "Custom-feed discovery must exclude owners blocked in either direction.",
);
assert.ok(
  worker.includes("SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1"),
  "Custom-feed follows must reject blocked relationships in either direction.",
);
const customFeedBlockCleanup = "DELETE FROM custom_feed_follows WHERE user_id=? AND feed_id IN (SELECT id FROM custom_feeds WHERE owner_id=?)";
assert.ok(
  worker.split(customFeedBlockCleanup).length - 1 >= 2,
  "Blocking a member must remove custom-feed follows in both directions.",
);

});

test("all current Main web deep links resolve to a visible Flutter Main shell tab", () => {
  const appNavigation = read("src/app-navigation.ts");
  const flutterDeepLink = read("flutter-client/lib/core/testagram_deep_link.dart");
  const flutterNavigation = read("flutter-client/lib/features/main_blogger/main_blogger_navigation.dart");
  const flutterApp = read("flutter-client/lib/app.dart");
  const flutterShell = read("flutter-client/lib/features/main_blogger/main_blogger_shell.dart");
  const routeStart = appNavigation.indexOf("export const APP_ROUTES");
  const routeEnd = appNavigation.indexOf("];", routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart, "Main APP_ROUTES registry is missing.");
  const routes = [...appNavigation.slice(routeStart, routeEnd).matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const destinationStart = flutterDeepLink.indexOf("_destinations");
  const destinationEnd = flutterDeepLink.indexOf("};", destinationStart);
  const destinationRegistry = flutterDeepLink.slice(destinationStart, destinationEnd);
  for (const route of routes) {
    assert.ok(destinationRegistry.includes("'" + route + "'"), "Flutter deep-link parser does not recognize Main route: " + route);
    assert.ok(flutterNavigation.includes("'" + route + "'"), "Flutter shell has no owning tab for Main route: " + route);
  }
  assert.ok(flutterApp.includes("initialDeepLink: _pendingDeepLink"), "Main-authenticated Flutter shell must receive cold-start deep links.");
  assert.ok(flutterShell.includes("mainBloggerTabForDeepLink(TestagramDeepLink.parse(widget.initialDeepLink))"),
    "Main-authenticated Flutter shell must route the initial deep link.");
  assert.equal(routes.length, 31, "Review Main route changes against the Flutter deep-link map.");
});

test("Flutter Main route errors preserve authorization and safe failure boundaries", () => {
  const flutterApi = read("flutter-client/lib/core/main_blogger_api.dart");
  const flutterApiTests = read("flutter-client/test/core/main_blogger_api_test.dart");
  const mobileClientTests = read("flutter-client/test/main_api_client_test.dart");
  const openapi = read("api-contracts/contracts/openapi/testagram-v1.yaml");
  assert.ok(flutterApi.includes("error.statusCode"), "Flutter must preserve Main HTTP status codes.");
  assert.ok(flutterApiTests.includes("preserves Main authorization and conflict status codes for Federation failures"));
  assert.ok(mobileClientTests.includes("refreshes the Testagram session once after Main returns 401"));
  assert.ok(mobileClientTests.includes("E2EE_NOT_READY"));
  assert.ok(openapi.includes("FederationUnauthorized:") && openapi.includes("FederationConflict:"));
});


test("Main Federation discovery has one authenticated, bounded pagination handler", () => {
  const worker = read("worker/federation.ts");
  const route = 'path === "/api/federation/discovery" && request.method === "GET"';
  assert.equal(worker.split(route).length - 1, 1, "only one discovery handler may exist");
  const start = worker.indexOf(route);
  const end = worker.indexOf('if (path === "/api/federation/keys/rotate"', start);
  assert.ok(start >= 0 && end > start, "discovery handler must be the active route branch");
  const handler = worker.slice(start, end);
  for (const token of [
    "services.current()",
    "federation-discovery:",
    'searchParams.get("limit")',
    'searchParams.get("offset")',
    "nextOffset",
    "Math.min(100",
    "Math.min(50000",
    "429",
  ]) {
    assert.ok(handler.includes(token), "discovery handler is missing " + token);
  }
  assert.match(handler, /Sign in required/);
});
