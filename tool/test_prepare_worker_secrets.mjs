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
  /ACTIONS_RANK_DISPATCH_TOKEN is malformed/
);

process.stdout.write("PASS optional VPS secret staging, all-or-none validation, immutable existing secrets and dispatch-token wiring.\n");
