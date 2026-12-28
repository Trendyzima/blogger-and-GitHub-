import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { GITHUB_WEBHOOK_EVENTS, readBoundedRequestBody, verifyGitHubWebhookSignature } from "../worker/github-webhook.ts";

globalThis.crypto ??= webcrypto;

test("gateway catalog covers well beyond the original 13 event families",()=>{
 assert.equal(GITHUB_WEBHOOK_EVENTS.length,58);
 for (const event of ["push","pull_request","workflow_run","workflow_job","check_suite","deployment_status","issues","release","repository_dispatch","installation_repositories","discussion","secret_scanning_alert","merge_group","projects_v2","projects_v2_item"]) {
  assert.ok(GITHUB_WEBHOOK_EVENTS.includes(event), event);
 }
});

test("streaming request reader rejects oversized chunked bodies before full buffering",async()=>{
 const stream=new ReadableStream({
  start(controller){
   controller.enqueue(new Uint8Array(700_000));
   controller.enqueue(new Uint8Array(400_001));
   controller.close();
  }
 });
 const request=new Request("https://api.blueski.top/api/webhooks/github",{
  method:"POST",headers:{"content-type":"application/json"},body:stream,duplex:"half"
 });
 assert.equal(await readBoundedRequestBody(request,1_000_000),null);
});

test("streaming request reader accepts bounded chunked bodies and joins exact bytes",async()=>{
 const stream=new ReadableStream({
  start(controller){
   controller.enqueue(new Uint8Array([1,2,3]));
   controller.enqueue(new Uint8Array([4,5]));
   controller.close();
  }
 });
 const request=new Request("https://api.blueski.top/api/webhooks/github",{
  method:"POST",headers:{"content-type":"application/json"},body:stream,duplex:"half"
 });
 assert.deepEqual(Array.from(await readBoundedRequestBody(request,8)||[]),[1,2,3,4,5]);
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

function makeDatabase() {
 const deliveries=new Map(),outbox=new Map();
 return {
  deliveries,outbox,
  prepare(sql) {
   return {bind:(...args)=>({
    sql,args,
    run:async()=>{
     if(sql.includes("INSERT OR IGNORE INTO github_webhook_deliveries")){
      if(deliveries.has(args[0]))return {meta:{changes:0}};
      deliveries.set(args[0],{delivery_id:args[0],event_name:args[1],repository:args[2],action:args[3],sender:args[4],installation_id:args[5],payload_sha256:args[6],received_at:args[7]});
      return {meta:{changes:1}};
     }
     if(sql.includes("INSERT OR IGNORE INTO github_webhook_outbox")){
      if(!outbox.has(args[1])&&deliveries.has(args[1]))outbox.set(args[1],{status:"pending",event_metadata:args[0]});
      return {meta:{changes:outbox.has(args[1])?1:0}};
     }
     throw new Error("Unexpected write SQL in webhook test fake");
    },
    first:async()=>{
     if(sql.includes("SELECT delivery_id,payload_sha256"))return deliveries.get(args[0])||null;
     if(sql.includes("SELECT status,event_metadata"))return outbox.get(args[0])||null;
     throw new Error("Unexpected read SQL in webhook test fake");
    }
   })};
  }
 };
}
async function signedRequest({body,deliveryId,event="push",secret="test-only-secret-that-is-long-enough-for-hmac"}) {
 const bytes=new TextEncoder().encode(body);
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,bytes));
 const signature="sha256="+Array.from(mac).map(x=>x.toString(16).padStart(2,"0")).join("");
 return new Request("https://api.blueski.top/api/webhooks/github",{method:"POST",headers:{
  "content-type":"application/json","x-hub-signature-256":signature,
  "x-github-delivery":deliveryId,"x-github-event":event
 },body:bytes});
}
const gatewaySecret="test-only-secret-that-is-long-enough-for-hmac";
const gatewayPayload=JSON.stringify({
 repository:{full_name:"Trendyzima/blogger-and-GitHub-"},
 sender:{login:"test-actor"},ref:"refs/heads/main",commits:[{message:"private commit text must not be persisted"}]
});
const gatewayDelivery="123e4567-e89b-12d3-a456-426614174010";

test("webhook gateway is disabled by default and ping never enters the project outbox",async()=>{
 let touched=false;
 const DB={batch:async()=>{touched=true;throw Error("must not persist")},prepare(){touched=true;throw Error("must not persist")}};
 const disabled=await (await import("../worker/github-webhook.ts")).handleGitHubWebhook(
  await signedRequest({body:gatewayPayload,deliveryId:gatewayDelivery,secret:gatewaySecret}),
  {DB,GITHUB_WEBHOOK_SECRET:gatewaySecret}
 );
 assert.equal(disabled.status,503);
 const ping=await (await import("../worker/github-webhook.ts")).handleGitHubWebhook(
  await signedRequest({body:"{}",deliveryId:"123e4567-e89b-12d3-a456-426614174011",event:"ping",secret:gatewaySecret}),
  {DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"}
 );
 assert.equal(ping.status,200);
 assert.equal(touched,false);
});

test("signed webhook intake is idempotent and persists metadata only",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"};
 const first=await handleGitHubWebhook(await signedRequest({body:gatewayPayload,deliveryId:gatewayDelivery,secret:gatewaySecret}),env);
 assert.equal(first.status,202);
 assert.equal((await first.json()).duplicate,false);
 const duplicate=await handleGitHubWebhook(await signedRequest({body:gatewayPayload,deliveryId:gatewayDelivery,secret:gatewaySecret}),env);
 assert.equal(duplicate.status,202);
 assert.equal((await duplicate.json()).duplicate,true);
 assert.equal(DB.deliveries.size,1);
 assert.equal(DB.outbox.size,1);
 const metadata=JSON.parse(DB.outbox.get(gatewayDelivery).event_metadata);
 assert.equal(metadata.deliveryId,gatewayDelivery);
 assert.equal(metadata.eventName,"push");
 assert.equal(metadata.repository,"Trendyzima/blogger-and-GitHub-");
 assert.equal(typeof metadata.digest,"string");
 assert.equal(JSON.stringify(metadata).includes("private commit text"),false);
});

test("webhook gateway rejects a delivery-id body conflict and out-of-project repositories",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"};
 await handleGitHubWebhook(await signedRequest({body:gatewayPayload,deliveryId:gatewayDelivery,secret:gatewaySecret}),env);
 const changedBody=JSON.stringify({repository:{full_name:"Trendyzima/blogger-and-GitHub-"},sender:{login:"changed"},ref:"refs/heads/other"});
 const conflict=await handleGitHubWebhook(await signedRequest({body:changedBody,deliveryId:gatewayDelivery,secret:gatewaySecret}),env);
 assert.equal(conflict.status,409);
 const outside=await handleGitHubWebhook(await signedRequest({body:JSON.stringify({repository:{full_name:"Trendyzima/unrelated"}}),deliveryId:"123e4567-e89b-12d3-a456-426614174012",secret:gatewaySecret}),env);
 assert.equal(outside.status,403);
 assert.equal(DB.deliveries.size,1);
});

test("webhook gateway rejects invalid signatures and unsupported event families before persistence",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"};
 const bad=await signedRequest({body:gatewayPayload,deliveryId:"123e4567-e89b-12d3-a456-426614174013",secret:"different-secret-that-is-also-long-enough"});
 assert.equal((await handleGitHubWebhook(bad,env)).status,401);
 const unsupported=await handleGitHubWebhook(await signedRequest({body:gatewayPayload,deliveryId:"123e4567-e89b-12d3-a456-426614174014",event:"unknown_event",secret:gatewaySecret}),env);
 assert.equal(unsupported.status,422);
 assert.equal(DB.deliveries.size,0);
});

test("enabled intake refuses to accept deliveries when cross-repository dispatch is unavailable",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true"};
 const response=await handleGitHubWebhook(await signedRequest({body:gatewayPayload,deliveryId:"123e4567-e89b-12d3-a456-426614174019",secret:gatewaySecret}),env);
 assert.equal(response.status,503);
 assert.equal(DB.deliveries.size,0);
});

test("production webhook gateway remains opt-in and the canonical endpoint is not duplicated",async()=>{
 const [worker,wrangler,blueskiWrangler,webhookSource]=await Promise.all([
  readFile(new URL("../worker/index.ts",import.meta.url),"utf8"),
  readFile(new URL("../wrangler.toml",import.meta.url),"utf8"),
  readFile(new URL("../wrangler.blueski.toml",import.meta.url),"utf8"),
  readFile(new URL("../worker/github-webhook.ts",import.meta.url),"utf8")
 ]);
 assert.equal((worker.match(/if\(p===\"\/api\/webhooks\/github\"\)/g)||[]).length,1);
 assert.doesNotMatch(wrangler,/GITHUB_WEBHOOK_ENABLED\s*=\s*[\"']true/);
 assert.doesNotMatch(blueskiWrangler,/GITHUB_WEBHOOK_ENABLED\s*=\s*[\"']true/);
 const names=[...webhookSource.matchAll(/"(Trendyzima\/[A-Za-z0-9._-]+)"/g)].map(match=>match[1]);
 assert.equal(new Set(names).size,10,"webhook allowlist must preserve exactly ten unique repositories");
});

test("owner-level GitHub events validate the organization identity without requiring an installation object",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"};
 const body=JSON.stringify({organization:{login:"Trendyzima"},action:"created",sender:{login:"owner-admin"}});
 const response=await handleGitHubWebhook(await signedRequest({body,deliveryId:"123e4567-e89b-12d3-a456-426614174015",event:"organization",secret:gatewaySecret}),env);
 assert.equal(response.status,202);
 assert.equal(DB.deliveries.size,1);
 const metadata=JSON.parse(DB.outbox.get("123e4567-e89b-12d3-a456-426614174015").event_metadata);
 assert.equal(metadata.repository,null);
 assert.equal(metadata.eventName,"organization");
});

test("marketplace and team webhooks bind to the Trendyzima account and reject foreign owners",async()=>{
 const {handleGitHubWebhook}=await import("../worker/github-webhook.ts");
 const DB=makeDatabase(),env={DB,GITHUB_WEBHOOK_SECRET:gatewaySecret,GITHUB_WEBHOOK_ENABLED:"true",ACTIONS_RANK_DISPATCH_TOKEN:"test-dispatch-token"};
 const cases=[
  {event:"marketplace_purchase",payload:{marketplace_purchase:{account:{login:"Trendyzima"}}},id:"123e4567-e89b-12d3-a456-426614174016"},
  {event:"team_add",payload:{organization:{login:"Trendyzima"}},id:"123e4567-e89b-12d3-a456-426614174017"},
 ];
 for(const item of cases){
  const response=await handleGitHubWebhook(await signedRequest({body:JSON.stringify(item.payload),deliveryId:item.id,event:item.event,secret:gatewaySecret}),env);
  assert.equal(response.status,202,item.event);
 }
 const foreign=await handleGitHubWebhook(await signedRequest({body:JSON.stringify({organization:{login:"not-trendyzima"}}),deliveryId:"123e4567-e89b-12d3-a456-426614174018",event:"team_add",secret:gatewaySecret}),env);
 assert.equal(foreign.status,400);
 assert.equal(DB.deliveries.size,2);
});
