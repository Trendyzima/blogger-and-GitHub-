import assert from "node:assert/strict";
import { prepareWorkerSecrets } from "../scripts/prepare_worker_secrets.mjs";

const base = {
  BLOGGER_CLIENT_ID: "123456789-test.apps.googleusercontent.com",
  BLOGGER_CLIENT_SECRET: "blogger-secret",
  APP_CRYPTO_SECRET: "a".repeat(48)
};
const vps = {
  VIDEO_INGEST_URL: "https://ingest.blueski.top",
  VIDEO_INGEST_HMAC_KEY: "h".repeat(64),
  VIDEO_INGEST_ACCESS_CLIENT_ID: "access-client-id",
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: "access-client-secret",
  ACTIONS_RANK_DISPATCH_TOKEN: "github_pat_test_dispatch_token"
};
const relay = {
  FEDERATION_RELAY_URL: "https://ingest.blueski.top",
  FEDERATION_RELAY_HMAC_KEY: "r".repeat(64),
  FEDERATION_RELAY_ACCESS_CLIENT_ID: "relay-access-client-id",
  FEDERATION_RELAY_ACCESS_CLIENT_SECRET: "relay-access-client-secret"
};

{
  const savedSecret = "github_pat_existing_webhook_dispatch_token";
  const secrets = await prepareWorkerSecrets([], { ...base, BLUESKI_ACTIONS_WEBHOOK_TOKEN: savedSecret });
  assert.equal(secrets.ACTIONS_RANK_DISPATCH_TOKEN, savedSecret,
    "the canonical Blueski GitHub secret must map to the private Worker binding");
}

{
  const legacySecret = "github_pat_legacy_dispatch_token";
  const secrets = await prepareWorkerSecrets([], { ...base, ACTIONS_RANK_WEBHOOK_DISPATCH_TOKEN: legacySecret });
  assert.equal(secrets.ACTIONS_RANK_DISPATCH_TOKEN, legacySecret,
    "legacy source names remain fallback-only during the secret rotation");
}

{
  const secrets = await prepareWorkerSecrets([], { ...base, ...vps });
  assert.equal(secrets.VIDEO_INGEST_URL, "https://ingest.blueski.top");
  assert.equal(secrets.VIDEO_INGEST_HMAC_KEY, vps.VIDEO_INGEST_HMAC_KEY);
  assert.equal(secrets.VIDEO_INGEST_ACCESS_CLIENT_ID, vps.VIDEO_INGEST_ACCESS_CLIENT_ID);
  assert.equal(secrets.VIDEO_INGEST_ACCESS_CLIENT_SECRET, vps.VIDEO_INGEST_ACCESS_CLIENT_SECRET);
  assert.equal(secrets.ACTIONS_RANK_DISPATCH_TOKEN, vps.ACTIONS_RANK_DISPATCH_TOKEN);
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
    ["VIDEO_INGEST_URL", "VIDEO_INGEST_HMAC_KEY", "VIDEO_INGEST_ACCESS_CLIENT_ID", "VIDEO_INGEST_ACCESS_CLIENT_SECRET", "ACTIONS_RANK_DISPATCH_TOKEN"],
    { ...base, ...vps, VIDEO_INGEST_HMAC_KEY: "different-source-value", ACTIONS_RANK_DISPATCH_TOKEN: "different-token" }
  );
  assert.equal(Object.keys(secrets).some((key) => key.startsWith("VIDEO_INGEST_") || key === "ACTIONS_RANK_DISPATCH_TOKEN"), false);
}

await assert.rejects(
  prepareWorkerSecrets([], { ...base, VIDEO_INGEST_URL: vps.VIDEO_INGEST_URL, VIDEO_INGEST_HMAC_KEY: vps.VIDEO_INGEST_HMAC_KEY }),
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
  prepareWorkerSecrets([], { ...base, ...vps, VIDEO_INGEST_HMAC_KEY: "short" }),
  /at least 32 UTF-8 bytes/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...vps, ACTIONS_RANK_DISPATCH_TOKEN: "token with spaces" }),
  /ACTIONS_RANK_WEBHOOK_DISPATCH_TOKEN \(or legacy ACTIONS_RANK_DISPATCH_TOKEN\) is malformed/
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
  prepareWorkerSecrets([], { ...base, ...relay, ...vps, FEDERATION_RELAY_HMAC_KEY: vps.VIDEO_INGEST_HMAC_KEY }),
  /distinct from VIDEO_INGEST_HMAC_KEY/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, ...vps, FEDERATION_RELAY_ACCESS_CLIENT_ID: vps.VIDEO_INGEST_ACCESS_CLIENT_ID }),
  /distinct from video-ingest Access credentials/
);
await assert.rejects(
  prepareWorkerSecrets([], { ...base, ...relay, FEDERATION_RELAY_ACCESS_CLIENT_SECRET: "bad secret" }),
  /must not contain whitespace/
);

process.stdout.write("PASS optional VPS and federation relay secret staging, all-or-none validation, immutable existing secrets and dispatch-token wiring.\n");
