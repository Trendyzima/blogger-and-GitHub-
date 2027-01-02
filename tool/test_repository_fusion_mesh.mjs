import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

test("fusion mesh names exactly ten authoritative repositories and keeps Data Centre auxiliary", () => {
  const mesh = read("docs/REPOSITORY_FUSION_MESH.md");
  const expected = [
    "Trendyzima/blogger-and-GitHub-",
    "Trendyzima/testagram-flutter-client-",
    "Trendyzima/testagram-api",
    "Trendyzima/actions-rank",
    "Trendyzima/federation",
    "Trendyzima/federated-content",
    "Trendyzima/cdn-",
    "Trendyzima/the-algorithm",
    "Trendyzima/communitynotes",
    "Trendyzima/Testagram-backend-"
  ];
  for (const repository of expected) assert.ok(mesh.includes(repository), repository);
  assert.match(mesh, /ten integration nodes/i);
  assert.match(mesh, /exactly ten authoritative repositories/i);
  assert.match(mesh, /Data Centre is auxiliary read-only conformance support outside the ten/i);
  assert.match(mesh, /data-lifecycle, migration, retention, deletion, recovery, privacy/i);
  assert.match(mesh, /federated-content/);
  assert.match(mesh, /Main alone owns note records/);
  assert.match(mesh, /Main independently re-fetches and verifies/);
});

test("mesh event envelope is versioned, traceable, idempotent and non-sensitive", () => {
  const mesh = read("docs/REPOSITORY_FUSION_MESH.md");
  for (const field of [
    "schema_version", "event_id", "event_type", "producer", "source_commit",
    "contract_version", "occurred_at", "correlation_id", "payload_ref"
  ]) assert.ok(mesh.includes("`" + field + "`"), field);
  assert.match(mesh, /40-character Git commit SHA/);
  assert.match(mesh, /deduplicate by `event_id`/);
  assert.match(mesh, /Never include OAuth grants/);
  assert.match(mesh, /at-least-once/);
  assert.match(mesh, /scheduled polling/);
  assert.match(mesh, /pending\/blocked/);
});

test("mesh preserves Main as the only production runtime and deployment authority", () => {
  const mesh = read("docs/REPOSITORY_FUSION_MESH.md");
  for (const invariant of [
    "Main owns product behavior and production state",
    "never deploys Main or writes D1",
    "Main alone owns note records",
    "Production deployment remains a separate, explicitly approved Main workflow",
    "not a permanent media origin or general backend"
  ]) assert.ok(mesh.includes(invariant), invariant);
  assert.match(mesh, /No cross-repository workflow may deploy production/);
  assert.match(mesh, /least-privilege/);
  assert.match(mesh, /immutable SHAs/);
});

test("integration overview records all ten integrated repositories and the core/supporting boundary", () => {
  const integration = read("TESTAGRAM_INTEGRATION.md");
  assert.match(integration, /ten-repository/i);
  assert.match(integration, /exactly ten authoritative repositories/i);
  assert.match(integration, /auxiliary read-only conformance support outside the ten/i);
  assert.match(integration, /Trendyzima\\/federated-content/);
  assert.match(integration, /Trendyzima\/Testagram-backend-/);
  assert.match(integration, /Trendyzima\/the-algorithm/);
  assert.match(integration, /Trendyzima\/communitynotes/);
});
