import assert from "node:assert/strict";
import { prepareWorkerSecrets } from "../scripts/prepare_worker_secrets.mjs";

const base = {
  BLOGGER_CLIENT_ID: "123456789-test.apps.googleusercontent.com",
  BLOGGER_CLIENT_SECRET: "blogger-secret",
  APP_CRYPTO_SECRET: "a".repeat(48)
};
const vps = {
  VIDEO_INGEST_URL: "https://ingest.blueski.top",
  VIDEO_INGEST_ACCESS_CLIENT_ID: "access-client-id",
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: "access-client-secret",
  VIDEO_INGEST_HMAC_KEY: "v".repeat(64)
};
const wake = {
  BLUESKI_ACTIONS_WEBHOOK_TOKEN: "fine-grained-test-token-with-enough-length"
};
const journal = {
  D1_JOURNAL_ENABLED: "true",
  D1_JOURNAL_URL: "https://ingest.blueski.top",
  D1_JOURNAL_ACCESS_CLIENT_ID: "journal-access-client-id",
  D1_JOURNAL_ACCESS_CLIENT_SECRET: "journal-access-client-secret",
  D1_JOURNAL_HMAC_KEY: "j".repeat(64)
};
const bloggerPublish = {
  ENABLE_BLOGGER_PUBLISH_RELAY: "true",
  BLOGGER_PUBLISH_ACCESS_CLIENT_ID: "blogger-publish-access-id",
  BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: "blogger-publish-access-secret",
  BLOGGER_PUBLISH_HMAC_KEY: "b".repeat(64)
};
const relay = {
  FEDERATION_RELAY_URL: "https://ingest.blueski.top",
  FEDERATION_RELAY_HMAC_KEY: "r".repeat(64),
  FEDERATION_RELAY_ACCESS_CLIENT_ID: "relay-access-client-id",
  FEDERATION_RELAY_ACCESS_CLIENT_SECRET: "relay-access-client-secret"
};

{
  const secrets = await prepareWorkerSecrets([], { ...base, ...vps });
  assert.equal(secrets.VIDEO_INGEST_URL, "https://ingest.blueski.top");
  assert.equal(secrets.VIDEO_INGEST_ACCESS_CLIENT_ID, vps.VIDEO_INGEST_ACCESS_CLIENT_ID);
  assert.equal(secrets.VIDEO_INGEST_ACCESS_CLIENT_SECRET, vps.VIDEO_INGEST_ACCESS_CLIENT_SECRET);
  assert.equal(secrets.VIDEO_INGEST_HMAC_KEY, vps.VIDEO_INGEST_HMAC_KEY);
  assert.equal(Object.hasOwn(secrets, "ACTIONS_RANK_DISPATCH_TOKEN"), false);
  assert.equal(Object.hasOwn(secrets, "BLUESKI_ACTIONS_WEBHOOK_TOKEN"), false);
}

{
  const secrets = await prepareWorkerSecrets(
    ["BLOGGER_CLIENT_ID", "APP_CRYPTO_SECRET"],
    {
      ...base,
      BLOGGER_CLIENT_ID: "987654321-existing.apps.googleusercontent.com",
      BLOGGER_CLIENT_SECRET: "new-source-secret"
    }
  );
  assert.equal(secrets.BLOGGER_CLIENT_ID, undefined, "an existing Blogger client ID must never be replaced");
  assert.equal(secrets.BLOGGER_CLIENT_SECRET, "new-source-secret", "only the missing Blogger client secret should be staged");
}

{
  const secrets = await prepareWorkerSecrets(
    ["VIDEO_INGEST_URL", "VIDEO_INGEST_ACCESS_CLIENT_ID", "VIDEO_INGEST_ACCESS_CLIENT_SECRET", "VIDEO_INGEST_HMAC_KEY"],
    { ...base, ...vps }
  );
  assert.equal(Object.keys(secrets).some((key) => key.startsWith("VIDEO_INGEST_")), false);
}

await assert.rejects(
  prepareWorkerSecrets([], { ...base, VIDEO_INGEST_URL: vps.VIDEO_INGEST_URL }),
  /source secret set is incomplete/
);
await assert.rejects(
  prepareWorkerSecrets(["VIDEO_INGEST_URL"], { ...base, ...vps }),
  /partial VPS ingestion secret set/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...vps, VIDEO_INGEST_URL: "https://other.example" }),
  /approved private HTTPS origin/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...vps, VIDEO_INGEST_ACCESS_CLIENT_SECRET: "bad secret" }),
  /must not contain whitespace/
);

{
  const secrets = await prepareWorkerSecrets([], { ...base, ...relay });
  assert.equal(secrets.FEDERATION_RELAY_URL, relay.FEDERATION_RELAY_URL);
  assert.equal(secrets.FEDERATION_RELAY_HMAC_KEY, relay.FEDERATION_RELAY_HMAC_KEY);
  assert.equal(secrets.FEDERATION_RELAY_ACCESS_CLIENT_ID, relay.FEDERATION_RELAY_ACCESS_CLIENT_ID);
  assert.equal(secrets.FEDERATION_RELAY_ACCESS_CLIENT_SECRET, relay.FEDERATION_RELAY_ACCESS_CLIENT_SECRET);
}

{
  const secrets = await prepareWorkerSecrets(
    ["FEDERATION_RELAY_URL", "FEDERATION_RELAY_HMAC_KEY", "FEDERATION_RELAY_ACCESS_CLIENT_ID", "FEDERATION_RELAY_ACCESS_CLIENT_SECRET"],
    { ...base, ...relay, FEDERATION_RELAY_HMAC_KEY: "replacement-must-not-be-used" }
  );
  assert.equal(Object.keys(secrets).some((key) => key.startsWith("FEDERATION_RELAY_")), false,
    "existing relay secrets must never be overwritten");
}

await assert.rejects(
  prepareWorkerSecrets([], { ...base, FEDERATION_RELAY_URL: relay.FEDERATION_RELAY_URL, FEDERATION_RELAY_HMAC_KEY: relay.FEDERATION_RELAY_HMAC_KEY }),
  /federation relay source secret set is incomplete/
);
await assert.rejects(
  prepareWorkerSecrets(["FEDERATION_RELAY_URL"], { ...base, ...relay }),
  /partial federation relay secret set/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, FEDERATION_RELAY_URL: "https://other.example" }),
  /approved private HTTPS origin/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, FEDERATION_RELAY_HMAC_KEY: "short" }),
  /at least 32 UTF-8 bytes/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, ...vps, FEDERATION_RELAY_ACCESS_CLIENT_ID: vps.VIDEO_INGEST_ACCESS_CLIENT_ID }),
  /distinct from video-ingest Access credentials/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, FEDERATION_RELAY_ACCESS_CLIENT_SECRET: "bad secret" }),
  /must not contain whitespace/
);


{
  const secrets = await prepareWorkerSecrets([], { ...base, ...wake, ...journal });
  assert.equal(secrets.BLUESKI_ACTIONS_WEBHOOK_TOKEN, wake.BLUESKI_ACTIONS_WEBHOOK_TOKEN);
  for (const [name, value] of Object.entries(journal)) assert.equal(secrets[name], value);
}
{
  const names = ["BLUESKI_ACTIONS_WEBHOOK_TOKEN", ...Object.keys(journal)];
  const secrets = await prepareWorkerSecrets(names, {
    ...base,
    BLUESKI_ACTIONS_WEBHOOK_TOKEN: "replacement-wake-token",
    ...journal,
  });
  assert.equal(Object.keys(secrets).some((name) => name === "BLUESKI_ACTIONS_WEBHOOK_TOKEN" || name.startsWith("D1_JOURNAL_")), false,
    "existing wake and journal Worker secrets must never be overwritten");
}
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...journal, D1_JOURNAL_ACCESS_CLIENT_SECRET: "" }),
  /D1 journal source secret set is incomplete/
);
await assert.rejects(
  prepareWorkerSecrets(["D1_JOURNAL_URL"], { ...base, ...journal }),
  /partial D1 journal secret set/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...journal, D1_JOURNAL_URL: "https://other.example" }),
  /D1 journal source configuration is invalid/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...wake, BLUESKI_ACTIONS_WEBHOOK_TOKEN: "token with whitespace" }),
  /BLUESKI_ACTIONS_WEBHOOK_TOKEN/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...vps, VIDEO_INGEST_HMAC_KEY: "short" }),
  /VIDEO_INGEST_HMAC_KEY must contain at least 32 UTF-8 bytes/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...vps, ...journal, VIDEO_INGEST_HMAC_KEY: journal.D1_JOURNAL_HMAC_KEY }),
  /HMAC keys must be distinct/
);

{
  const secrets = await prepareWorkerSecrets([], { ...base, ...vps, ...journal, ...relay, ...bloggerPublish });
  assert.equal(secrets.BLOGGER_PUBLISH_RELAY_ENABLED, "true");
  assert.equal(secrets.BLOGGER_PUBLISH_VPS_URL, "https://ingest.blueski.top");
  assert.equal(secrets.BLOGGER_PUBLISH_ACCESS_CLIENT_ID, bloggerPublish.BLOGGER_PUBLISH_ACCESS_CLIENT_ID);
  assert.equal(secrets.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET, bloggerPublish.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET);
  assert.equal(secrets.BLOGGER_PUBLISH_HMAC_KEY, bloggerPublish.BLOGGER_PUBLISH_HMAC_KEY);
}
{
  const names = ["BLOGGER_PUBLISH_RELAY_ENABLED", "BLOGGER_PUBLISH_VPS_URL", "BLOGGER_PUBLISH_ACCESS_CLIENT_ID", "BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET", "BLOGGER_PUBLISH_HMAC_KEY"];
  const secrets = await prepareWorkerSecrets(names, { ...base, ...bloggerPublish, BLOGGER_PUBLISH_HMAC_KEY: "must-not-overwrite" });
  assert.equal(Object.keys(secrets).some((name) => name.startsWith("BLOGGER_PUBLISH_")), false, "existing Blogger relay bindings must never be overwritten");
}
await assert.rejects(prepareWorkerSecrets([], { ...base, ENABLE_BLOGGER_PUBLISH_RELAY: "true", BLOGGER_PUBLISH_ACCESS_CLIENT_ID: bloggerPublish.BLOGGER_PUBLISH_ACCESS_CLIENT_ID }), /requires all three dedicated/);
await assert.rejects(prepareWorkerSecrets(["BLOGGER_PUBLISH_ACCESS_CLIENT_ID"], { ...base, ...bloggerPublish }), /partial Blogger publishing relay secret set/);
await assert.rejects(prepareWorkerSecrets([], { ...base, ...vps, ...bloggerPublish, BLOGGER_PUBLISH_HMAC_KEY: vps.VIDEO_INGEST_HMAC_KEY }), /must be distinct from video-ingest/);
await assert.rejects(prepareWorkerSecrets([], { ...base, ...vps, ...bloggerPublish, BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: "invalid secret with spaces" }), /failed validation/);
const duplicateAccessId = "video-ingest-access-client-id";
await assert.rejects(prepareWorkerSecrets([], {
  ...base,
  VIDEO_INGEST_URL: "https://ingest.blueski.top",
  VIDEO_INGEST_ACCESS_CLIENT_ID: duplicateAccessId,
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: vps.VIDEO_INGEST_ACCESS_CLIENT_SECRET,
  VIDEO_INGEST_HMAC_KEY: vps.VIDEO_INGEST_HMAC_KEY,
  ENABLE_BLOGGER_PUBLISH_RELAY: "true",
  BLOGGER_PUBLISH_ACCESS_CLIENT_ID: duplicateAccessId,
  BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: bloggerPublish.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET,
  BLOGGER_PUBLISH_HMAC_KEY: bloggerPublish.BLOGGER_PUBLISH_HMAC_KEY
}), /must be distinct from video-ingest/);
{
  const warnings = [];
  const secrets = await prepareWorkerSecrets([], base, undefined, warnings);
  assert.equal(Object.keys(secrets).some((name) => name.startsWith("BLOGGER_PUBLISH_")), false);
  assert.ok(warnings.some((warning) => warning.includes("Blogger VPS publishing relay remains disabled")));
}

process.stdout.write("PASS optional VPS/federation secrets, authenticated wake and D1 journal staging, all-or-none validation and immutable existing secrets.\n");