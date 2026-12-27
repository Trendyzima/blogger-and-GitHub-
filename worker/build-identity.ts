// Replaced by worker/generate-build-identity.mjs immediately before a Wrangler deployment.
// Keep null defaults for local development and typechecking.
export const WORKER_BUILD_IDENTITY = {
  buildSha: null as string | null,
  sourceFingerprint: null as string | null,
};
