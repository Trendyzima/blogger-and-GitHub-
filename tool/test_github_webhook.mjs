import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { GITHUB_WEBHOOK_EVENTS, verifyGitHubWebhookSignature } from "../worker/github-webhook.ts";

globalThis.crypto ??= webcrypto;

test("gateway catalog covers well beyond the original 13 event families",()=>{
 assert.ok(GITHUB_WEBHOOK_EVENTS.length > 40);
 for (const event of ["push","pull_request","workflow_run","workflow_job","check_suite","deployment_status","issues","release","repository_dispatch","installation_repositories","discussion","secret_scanning_alert","merge_group"]) {
  assert.ok(GITHUB_WEBHOOK_EVENTS.includes(event), event);
 }
});

test("HMAC SHA-256 accepts the exact raw body and rejects tampering",async()=>{
 const secret="test-only-secret-that-is-long-enough-for-hmac";
 const body=new TextEncoder().encode('{"repository":{"full_name":"Trendyzima/blogger-and-GitHub-"}}');
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,body));
 const signature="sha256="+Array.from(mac).map(x=>x.toString(16).padStart(2,"0")).join("");
 assert.equal(await verifyGitHubWebhookSignature(body.buffer,signature,secret),true);
 const changed=new TextEncoder().encode('{"repository":{"full_name":"Trendyzima/other"}}');
 assert.equal(await verifyGitHubWebhookSignature(changed.buffer,signature,secret),false);
 assert.equal(await verifyGitHubWebhookSignature(body.buffer,"sha1=bad",secret),false);
});
