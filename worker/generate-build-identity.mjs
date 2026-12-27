import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const commitSha = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || "";
if (!/^[a-f0-9]{40}$/i.test(commitSha)) {
  if (process.env.WORKERS_CI === "1" || process.env.CI === "true") {
    throw new Error("A valid WORKERS_CI_COMMIT_SHA or GITHUB_SHA is required for an immutable production Worker build.");
  }
  console.log("No CI commit SHA detected; retaining the local development Worker identity placeholder.");
  process.exit(0);
}

const workerTree = execFileSync("git", ["rev-parse", "HEAD:worker"], { encoding: "utf8" }).trim();
const wranglerBlob = execFileSync("git", ["rev-parse", "HEAD:wrangler.toml"], { encoding: "utf8" }).trim();
if (!/^[a-f0-9]{40}$/i.test(workerTree) || !/^[a-f0-9]{40}$/i.test(wranglerBlob)) {
  throw new Error("Could not resolve immutable Worker source and Wrangler configuration Git objects.");
}

const sourceFingerprint = createHash("sha256")
  .update(workerTree + "\n" + wranglerBlob + "\n", "utf8")
  .digest("hex");
const outputPath = process.env.WORKER_BUILD_IDENTITY_OUTPUT || fileURLToPath(new URL("./build-identity.ts", import.meta.url));
const generated = [
  "// Generated at deploy time; do not edit by hand.",
  "export const WORKER_BUILD_IDENTITY = {",
  `  buildSha: ${JSON.stringify(commitSha.toLowerCase())},`,
  `  sourceFingerprint: ${JSON.stringify(sourceFingerprint)},`,
  "} as const;",
  "",
].join("\n");

writeFileSync(outputPath, generated, { encoding: "utf8" });
console.log("Generated immutable Worker build identity for commit " + commitSha.toLowerCase() + ".");
console.log("Worker source fingerprint: " + sourceFingerprint);
