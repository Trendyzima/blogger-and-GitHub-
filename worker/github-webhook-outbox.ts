export interface GitHubWebhookOutboxEnv {
 DB: D1Database;
 ACTIONS_RANK_DISPATCH_TOKEN?: string;
 GITHUB_WEBHOOK_CONTROLLED_TEST?: string;
 GITHUB_WEBHOOK_LOCAL_D1_TEST?: string;
}

const NODES = [
 ["main","Trendyzima/blogger-and-GitHub-"],
 ["flutter","Trendyzima/testagram-flutter-client-"],
 ["api-contracts","Trendyzima/testagram-api"],
 ["actions-rank","Trendyzima/actions-rank"],
 ["federation","Trendyzima/federation"],
 ["cdn-compat","Trendyzima/cdn-"],
 ["algorithm","Trendyzima/the-algorithm"],
 ["community-notes","Trendyzima/communitynotes"],
 ["video-staging","Trendyzima/Testagram-backend-"],
 ["data-centre","Trendyzima/Testagram-data-centre-"],
] as const;

type OutboxRow = { delivery_id:string; event_metadata:string; status:string; attempts:number };
type MeshEvent = { schema_version:number; event_id:string; event_type:string; producer:string; source_commit:string; contract_version:string; occurred_at:string; correlation_id:string; payload_ref?:string };
type Ack = { schema_version:number; event_id:string; event_digest:string; node_id:string; repository:string; ack_status:string; received_at:string; source_commit:string; receiver_commit:string; verifier_commit:string; correlation_id:string; rejection_code?:string };

function expectedPayloadRef(meta:any):string|null {
 const sourceRepository=typeof meta?.repository==="string"&&meta.repository?meta.repository:"Trendyzima/blogger-and-GitHub-";
 const node=NODES.find(([,repository])=>repository===sourceRepository)?.[0];
 if(!node||typeof meta?.deliveryId!=="string"||typeof meta?.eventName!=="string"||typeof meta?.digest!=="string"||!/^[a-f0-9]{64}$/.test(meta.digest))return null;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(meta.deliveryId)||!/^[a-z_]+$/.test(meta.eventName))return null;
 return "blueski:webhook:"+node+":"+meta.deliveryId+":"+meta.eventName+":"+meta.digest;
}
function canonical(value:any):string {
 if (Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
 if (value && typeof value==="object") return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k])).join(",")+"}";
 return JSON.stringify(value);
}
async function sha256Hex(value:string):Promise<string> {
 const bytes=new TextEncoder().encode(value);
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return Array.from(digest).map(v=>v.toString(16).padStart(2,"0")).join("");
}
async function readJson(url:string):Promise<any|null> {
 try {
  const r=await fetch(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(5000),cf:{cacheTtl:0}});
  if(!r.ok)return null;
  return await r.json();
 } catch { return null; }
}
async function publishToActionsRank(token:string,meta:any,controlledTest:boolean,localD1Test:boolean):Promise<void> {
 if(localD1Test)return;
 const response=await fetch("https://api.github.com/repos/Trendyzima/actions-rank/dispatches",{
  method:"POST",
  headers:{accept:"application/vnd.github+json",authorization:"Bearer "+token,"content-type":"application/json","x-github-api-version":"2022-11-28","user-agent":"Blueski-Webhook-Outbox"},
  body:JSON.stringify({event_type:"blueski-webhook-outbox",client_payload:{
   delivery_id:meta.deliveryId,event_id:meta.eventId,event_name:meta.eventName,
   repository:typeof meta.repository==="string"&&meta.repository?meta.repository:"Trendyzima/blogger-and-GitHub-",payload_sha256:meta.digest,correlation_id:"blueski-webhook:"+meta.deliveryId,controlled_test:controlledTest,
  }}),
  signal:AbortSignal.timeout(8000),
 });
 if(response.status!==204){
  const responseDetail=(await response.text().catch(()=>"")).slice(0,400).replace(/[\r\n\t]/g," ");
  console.warn("Actions Rank repository_dispatch rejected",JSON.stringify({
   status:response.status,
   responseDetail,
   tokenConfigured:Boolean(token),
   tokenLength:token.length,
  }));
  throw new Error("actions_rank_dispatch_http_"+response.status);
 }
}
async function reconcileReceipts(eventId:string,meta:any):Promise<"missing"|"complete"|"conflict"> {
 if(!/^[0-9a-f-]{36}$/i.test(eventId))return "conflict";
 const event=await readJson("https://raw.githubusercontent.com/Trendyzima/actions-rank/testagram-mesh-events/mesh/events/"+eventId+".json") as MeshEvent|null;
 if(!event)return "missing";
 const expectedRef=expectedPayloadRef(meta);
 if(!expectedRef||event.schema_version!==1||event.event_id!==eventId||event.event_type!=="webhook.received"||event.producer!=="actions-rank"||event.contract_version!=="v1"||!/^[a-f0-9]{40}$/.test(event.source_commit)||typeof event.occurred_at!=="string"||!Number.isFinite(Date.parse(event.occurred_at))||event.payload_ref!==expectedRef||event.correlation_id!=="blueski-webhook:"+meta.deliveryId)return "conflict";
 const digest=await sha256Hex(canonical(event));
 const receipts=await Promise.all(NODES.map(async([node,repository])=>{
  const ack=await readJson("https://raw.githubusercontent.com/"+repository+"/testagram-mesh-acknowledgments/.testagram/mesh/acks/"+eventId+".json") as Ack|null;
  if(!ack)return null;
  if(ack.schema_version!==1||ack.event_id!==eventId||ack.event_digest!==digest||ack.node_id!==node||ack.repository!==repository||ack.ack_status!=="accepted"||ack.source_commit!==event.source_commit||ack.correlation_id!==event.correlation_id||!/^[a-f0-9]{40}$/.test(ack.receiver_commit)||!/^[a-f0-9]{40}$/.test(ack.verifier_commit)||typeof ack.received_at!=="string"||!Number.isFinite(Date.parse(ack.received_at))||"rejection_code" in ack)return "conflict";
  return "accepted";
 }));
 if(receipts.includes("conflict"))return "conflict";
 return receipts.every(x=>x==="accepted")?"complete":"missing";
}
function backoffSeconds(attempt:number):number {
 return Math.min(3600,Math.max(60,30*Math.pow(2,Math.min(attempt,6))));
}
async function pruneWebhookRecords(env:GitHubWebhookOutboxEnv):Promise<void> {
 await env.DB.batch([
  env.DB.prepare(`UPDATE github_webhook_outbox SET status='dead_letter',last_error_code='retention_timeout',lease_until=NULL,updated_at=CURRENT_TIMESTAMP
   WHERE status IN ('pending','retry','dispatched','processing') AND created_at<datetime('now','-90 days')`),
  env.DB.prepare(`DELETE FROM github_webhook_deliveries
   WHERE EXISTS (
    SELECT 1 FROM github_webhook_outbox o WHERE o.delivery_id=github_webhook_deliveries.delivery_id
     AND ((o.status IN ('acknowledged','ignored') AND o.updated_at<datetime('now','-30 days'))
       OR (o.status='dead_letter' AND o.updated_at<datetime('now','-90 days')))
   )
   OR (github_webhook_deliveries.created_at<datetime('now','-90 days')
    AND NOT EXISTS (SELECT 1 FROM github_webhook_outbox o WHERE o.delivery_id=github_webhook_deliveries.delivery_id))`)
 ]);
}

export async function processGitHubWebhookOutbox(env:GitHubWebhookOutboxEnv,limit=3):Promise<{claimed:number;dispatched:number;acknowledged:number;pending:number;deadLettered:number}> {
 await pruneWebhookRecords(env);
 const token=env.ACTIONS_RANK_DISPATCH_TOKEN;
 if(!token || token.length > 512)return {claimed:0,dispatched:0,acknowledged:0,pending:0,deadLettered:0};
 const due=await env.DB.prepare(`SELECT delivery_id,event_metadata,status,attempts
  FROM github_webhook_outbox
  WHERE status IN ('pending','retry','dispatched') AND available_at<=CURRENT_TIMESTAMP
   AND (lease_until IS NULL OR lease_until<CURRENT_TIMESTAMP)
  ORDER BY created_at LIMIT ?`).bind(Math.max(1,Math.min(limit,5))).all<OutboxRow>();
 const result={claimed:0,dispatched:0,acknowledged:0,pending:0,deadLettered:0};
 for(const row of due.results||[]){
  const lease=await env.DB.prepare(`UPDATE github_webhook_outbox SET lease_until=datetime('now','+2 minutes'),updated_at=CURRENT_TIMESTAMP
   WHERE delivery_id=? AND status=? AND (lease_until IS NULL OR lease_until<CURRENT_TIMESTAMP)`).bind(row.delivery_id,row.status).run();
  if(!(lease.meta?.changes||0))continue;
  result.claimed++;
  let meta:any;
  try { meta=JSON.parse(row.event_metadata); }
  catch { await env.DB.prepare("UPDATE github_webhook_outbox SET status='dead_letter',last_error_code='invalid_event_metadata',lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();result.deadLettered++;continue; }
  if(typeof meta.eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(meta.eventId)||typeof meta.deliveryId!=="string"||meta.deliveryId!==row.delivery_id||!expectedPayloadRef(meta)){
   await env.DB.prepare("UPDATE github_webhook_outbox SET status='dead_letter',last_error_code='invalid_event_identity',lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();result.deadLettered++;continue;
  }
  try {
   if(row.status==="pending"||row.status==="retry"){
    await publishToActionsRank(token,meta,env.GITHUB_WEBHOOK_CONTROLLED_TEST==="true",env.GITHUB_WEBHOOK_LOCAL_D1_TEST==="true");
    await env.DB.prepare(`UPDATE github_webhook_outbox SET status='dispatched',attempts=attempts+1,available_at=datetime('now','+1 minute'),lease_until=NULL,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?`).bind(row.delivery_id).run();
    result.dispatched++;
    continue;
   }
   const receiptState=await reconcileReceipts(meta.eventId,meta);
   if(receiptState==="complete"){
    await env.DB.prepare("UPDATE github_webhook_outbox SET status='acknowledged',lease_until=NULL,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();
    result.acknowledged++;
   } else if(receiptState==="conflict"){
    await env.DB.prepare("UPDATE github_webhook_outbox SET status='dead_letter',lease_until=NULL,last_error_code='mesh_receipt_conflict',updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();
    result.deadLettered++;
   } else if(row.attempts>=72){
    await env.DB.prepare("UPDATE github_webhook_outbox SET status='dead_letter',lease_until=NULL,last_error_code='mesh_event_or_receipts_timeout',updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();
    result.deadLettered++;
   } else {
    await env.DB.prepare("UPDATE github_webhook_outbox SET attempts=attempts+1,available_at=datetime('now','+1 minute'),lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?").bind(row.delivery_id).run();
    result.pending++;
   }
  } catch(error) {
   const attempts=row.attempts+1;
   const seconds=backoffSeconds(attempts);
   const message=error instanceof Error?error.message.toLowerCase():"";
   const dispatchStatus=message.match(/^actions_rank_dispatch_http_(\d{3})$/)?.[1];
   const diagnosticCode=dispatchStatus?"actions_rank_dispatch_http_"+dispatchStatus:
    /timeout|timed out|abort/.test(message)?"actions_rank_dispatch_timeout":"dispatch_or_reconciliation_error";
   await env.DB.prepare(`UPDATE github_webhook_outbox SET status='retry',attempts=attempts+1,available_at=datetime('now',?),lease_until=NULL,last_error_code=?,updated_at=CURRENT_TIMESTAMP WHERE delivery_id=?`).bind("+"+seconds+" seconds",diagnosticCode,row.delivery_id).run().catch(()=>undefined);
   result.pending++;
   console.warn("Webhook outbox processing deferred",JSON.stringify({diagnosticCode,errorName:error instanceof Error?error.name:"unknown"}));
  }
 }
 return result;
}
