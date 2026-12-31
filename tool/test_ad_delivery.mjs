import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleAdDeliveryRequest } from "../worker/ad-delivery.ts";

const viewer={id:"viewer-user"};
const secret="0123456789abcdef0123456789abcdef0123456789";
const env={AD_DELIVERY_ENABLED:"true",AD_DELIVERY_HMAC_KEYS:JSON.stringify({"test-key":secret}),AD_DELIVERY_ACTIVE_KEY_ID:"test-key"};
const schema=["ad_placements","ad_campaigns","ad_creatives","advertiser_accounts","ad_campaign_budget_reservations","ad_delivery_events","ad_delivery_decisions"];
function placement(overrides={}){return {placementId:"placement-1",campaignId:"campaign-1",creativeId:"creative-1",placementKind:"feed",placementStatus:"active",campaignStatus:"approved",startsAt:null,endsAt:null,advertiserId:"adv-1",advertiserOwnerId:"advertiser-owner",advertiserStatus:"active",creativeStatus:"approved",format:"text",headline:"Approved ad",bodyText:"A useful product",landingUrl:"https://example.test/offer",mediaUrl:null,reservationStatus:"reserved",...overrides};}
function dbMock(overrides={}){
 const calls=[];
 return {calls,async batch(statements){calls.push({kind:"batch",count:statements.length,statements:statements.map(x=>({sql:x.sql,values:x.values}))});if(overrides.batch)return overrides.batch(statements);return statements.map(()=>({meta:{changes:1}}));},prepare(sql){let values=[];const statement={sql,get values(){return values;},bind(...args){values=args;return statement;},async all(){calls.push({kind:"all",sql,values});return overrides.all?overrides.all(sql,values):{results:schema.map(name=>({name}))};},async first(){calls.push({kind:"first",sql,values});return overrides.first?overrides.first(sql,values):null;},async run(){calls.push({kind:"run",sql,values});return overrides.run?overrides.run(sql,values):{meta:{changes:1}};}};return statement;}};
}
function req(path,method="POST",body={},headers={}){return new Request("https://api.blueski.top"+path,{method,headers:{"content-type":"application/json",...headers},body:method==="GET"?undefined:JSON.stringify(body)});}
async function issueToken(db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}}),actor=viewer,envValue=env){
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression"}),db,actor,envValue);
 return {response,body:await response.json(),db};
}

test("eligible feed ad slot discovery returns only active approved funded placements",async()=>{
 const row={placementId:"placement-1",placementKind:"feed",campaignId:"campaign-1",creativeId:"creative-1",format:"text",headline:"Approved ad",bodyText:"A useful product",landingUrl:"https://example.test/offer",mediaUrl:null};
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return row;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/slot?kind=feed","GET"),db,viewer,env);
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.ad.placement.id,"placement-1");
 assert.equal(body.ad.creative.headline,"Approved ad");
 const query=db.calls.find(x=>x.kind==="first"&&x.sql.includes("FROM ad_placements p"));
 assert.ok(query.sql.includes("r.status='reserved'"));
 assert.ok(query.sql.includes("d.decision='qualified'"));
 assert.ok(query.sql.includes("a.owner_id<>?"));
 assert.ok(query.sql.includes("e.campaign_id=c.id"));
 assert.ok(query.sql.includes("recent.received_at>=datetime('now','-60 seconds')"));
 assert.ok(query.sql.includes("ma.owner_id=a.owner_id"));
});
test("video ad slot discovery is restricted to playable approved video media",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return null;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/slot?kind=video","GET"),db,viewer,env);
 assert.equal(response.status,200);
 const query=db.calls.find(x=>x.kind==="first"&&x.sql.includes("FROM ad_placements p"));
 assert.ok(query.sql.includes("cr.format='video'"));
 assert.ok(query.sql.includes("ma.media_url IS NOT NULL"));
 assert.equal((await response.json()).ad,null);
});
test("delivery tokens remain disabled until the explicit feature flag is enabled",async()=>{
 const db=dbMock();
 const result=await issueToken(db,viewer,{...env,AD_DELIVERY_ENABLED:"false"});
 assert.equal(result.response.status,503);
});

test("delivery token issuance requires a configured signing key ring",async()=>{
 const result=await issueToken(dbMock(),viewer,{...env,AD_DELIVERY_HMAC_KEYS:"{}",AD_DELIVERY_ACTIVE_KEY_ID:""});
 assert.equal(result.response.status,503);
});

test("only active, approved and funded placements receive signed tokens",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement({placementStatus:"paused"});return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression"}),db,viewer,env);
 assert.equal(response.status,404);
});

test("signed delivery token is bound to the authenticated viewer and placement",async()=>{
 const result=await issueToken();
 assert.equal(result.response.status,200);
 assert.ok(result.body.token.includes("."));
 assert.equal(result.body.placement.id,"placement-1");
 assert.equal(result.body.creative.headline,"Approved ad");
 assert.ok(result.body.expiresAt);
});

test("signed delivery tokens cannot be replayed by another authenticated viewer",async()=>{
 const issued=await issueToken();
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:issued.body.token,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),db,{id:"different-viewer"},env);
 assert.equal(response.status,401);
});

test("tampered signed delivery token is rejected",async()=>{
 const issued=await issueToken();
 const parts=issued.body.token.split(".");
 const altered=parts[0]+"."+(parts[1][0]==="A"?"B":"A")+parts[1].slice(1);
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:altered,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),db,viewer,env);
 assert.equal(response.status,401);
});

test("a valid signed impression is recorded with a qualified decision",async()=>{
 const issued=await issueToken();
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:issued.body.token,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),db,viewer,env);
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.decision,"qualified");
 assert.ok(db.calls.some(x=>x.kind==="batch"&&x.count===2));
});

test("low-viewability impressions are recorded as rejected and never qualified",async()=>{
 const issued=await issueToken();
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:issued.body.token,occurredAt:new Date().toISOString(),viewableMs:200,visibleRatioBp:1000}),db,viewer,env);
 assert.equal(response.status,201);
 const body=await response.json();
 assert.equal(body.decision,"rejected");
 assert.equal(body.reasonCode,"insufficient_viewability");
});

test("views and clicks without a qualified impression are rejected",async()=>{
 const issuedView=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"view"}),dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}}),viewer,env);
 const viewToken=(await issuedView.json()).token;
 const viewDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const viewResponse=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:viewToken,occurredAt:new Date().toISOString(),viewableMs:2500,visibleRatioBp:7000}),viewDb,viewer,env);
 assert.equal(viewResponse.status,201);
 assert.equal((await viewResponse.json()).decision,"rejected");
 const issuedClick=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"click"}),dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}}),viewer,env);
 const clickToken=(await issuedClick.json()).token;
 const clickDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const clickResponse=await handleAdDeliveryRequest(req("/api/advertising/delivery/click?token="+clickToken,"GET"),clickDb,viewer,env);
 assert.equal(clickResponse.status,302);
 assert.equal(clickResponse.headers.get("location"),"https://example.test/offer");
 assert.equal(clickDb.calls.find(x=>x.kind==="batch").statements[1].values[2],"rejected");
});

test("advertiser self-traffic cannot receive delivery tokens",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement({advertiserOwnerId:viewer.id});return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression"}),db,viewer,env);
 assert.equal(response.status,403);
});

test("delivery event replay is rejected by the unique event ledger",async()=>{
 const issued=await issueToken();
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;},batch(){throw new Error("UNIQUE constraint failed");}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token:issued.body.token,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),db,viewer,env);
 assert.equal(response.status,409);
});

test("ad placement creation is paused by default and does not activate delivery",async()=>{
 const db=dbMock({first(sql){
  if(sql.includes("FROM ad_campaigns c JOIN advertiser_accounts"))return {id:"campaign-1",status:"approved",advertiserStatus:"active"};
  if(sql.includes("SELECT status FROM ad_campaign_budget_reservations"))return {status:"reserved"};
  if(sql.includes("SELECT id,status FROM ad_creatives"))return {id:"creative-1",status:"approved"};
  if(sql.includes("SELECT id,status FROM ad_placements"))return null;
  if(sql.includes("WHERE id=?"))return {id:"placement-new",campaignId:"campaign-1",creativeId:"creative-1",placementKind:"feed",status:"paused"};
  return null;
 }});
 const response=await handleAdDeliveryRequest(req("/api/advertising/campaigns/campaign-1/placements","POST",{creativeId:"creative-1",placementKind:"feed"},{"Idempotency-Key":"placement-create-key-0001"}),db,{id:"advertiser-owner"},env);
 assert.equal(response.status,201);
 assert.equal((await response.json()).placement.status,"paused");
 assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("VALUES(?,?,?,?,'paused')")));
});

test("placement activation remains disabled without explicit delivery activation",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement({placementStatus:"paused"});return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/placements/placement-1/activate"),db,{id:"advertiser-owner"},{...env,AD_DELIVERY_ENABLED:"false"});
 assert.equal(response.status,503);
});

test("placement activation requires approved assets, reserved budget and schedule",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement({placementStatus:"paused"});return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/placements/placement-1/activate"),db,{id:"advertiser-owner"},env);
 assert.equal(response.status,200);
 assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("SET status='active'")));
});

test("placement control and delivery routes enforce rate limits",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/placements/placement-1/pause"),db,viewer,env,async()=>true);
 assert.equal(response.status,429);
});

test("qualified clicks are recorded by the signed redirect endpoint",async()=>{
 const issued=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"click"}),dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}}),viewer,env);
 const issuedBody=await issued.json();
 const token=issuedBody.token;
 assert.ok(issuedBody.clickUrl.includes("/api/advertising/delivery/click?token="));
 const db=dbMock({first(sql){
  if(sql.includes("FROM ad_placements p"))return placement();
  if(sql.includes("event_type='impression'"))return {id:"qualified-impression"};
  return null;
 }});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/click?token="+token,"GET"),db,viewer,env);
 assert.equal(response.status,302);
 assert.equal(response.headers.get("location"),"https://example.test/offer");
 assert.equal(db.calls.find(x=>x.kind==="batch").statements[1].values[2],"qualified");
});

test("creator attribution token binds only currently eligible, verified creator-owned content",async()=>{
 const attribution={creatorId:"creator-1",contentKey:"blogger:post-1"};
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return attribution;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression",contentKey:attribution.contentKey}),db,viewer,env);
 assert.equal(response.status,200);
 const body=await response.json();
 const payload=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.token.split(".")[0].replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-body.token.split(".")[0].length%4)%4)),x=>x.charCodeAt(0))));
 assert.equal(payload.creatorId,attribution.creatorId);
 assert.equal(payload.contentKey,attribution.contentKey);
});

test("creator attribution fails closed for ineligible or stale content",async()=>{
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return null;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression",contentKey:"blogger:private-post"}),db,viewer,env);
 assert.equal(response.status,409);
 assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("qualified ad events persist server-derived creator and content attribution",async()=>{
 const attribution={creatorId:"creator-1",contentKey:"blogger:post-1"};
 const issueDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return attribution;return null;}});
 const issued=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression",contentKey:attribution.contentKey}),issueDb,viewer,env);
 const token=(await issued.json()).token;
 const eventDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return attribution;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),eventDb,viewer,env);
 assert.equal(response.status,201);
 const insert=eventDb.calls.find(x=>x.kind==="batch").statements[0];
 assert.equal(insert.values[6],attribution.creatorId);
 assert.equal(insert.values[7],attribution.contentKey);
});

test("creator attribution is revalidated before recording and stale content is rejected",async()=>{
 const attribution={creatorId:"creator-1",contentKey:"blogger:post-1"};
 const issueDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return attribution;return null;}});
 const issued=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"impression",contentKey:attribution.contentKey}),issueDb,viewer,env);
 const token=(await issued.json()).token;
 const eventDb=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();if(sql.includes("FROM creator_monetization_content mc"))return null;return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token,occurredAt:new Date().toISOString(),viewableMs:1200,visibleRatioBp:6000}),eventDb,viewer,env);
 assert.equal(response.status,409);
 assert.equal(eventDb.calls.some(x=>x.kind==="batch"),false);
});

test("client event submission cannot fabricate a click",async()=>{
 const issued=await handleAdDeliveryRequest(req("/api/advertising/delivery/token","POST",{placementId:"placement-1",eventType:"click"}),dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}}),viewer,env);
 const token=(await issued.json()).token;
 const db=dbMock({first(sql){if(sql.includes("FROM ad_placements p"))return placement();return null;}});
 const response=await handleAdDeliveryRequest(req("/api/advertising/delivery/events","POST",{token,occurredAt:new Date().toISOString(),viewableMs:0,visibleRatioBp:0}),db,viewer,env);
 assert.equal(response.status,400);
});

const adSlotSource=readFileSync(new URL('../src/ad-slot.tsx',import.meta.url),'utf8');
const mainSource=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
assert.match(adSlotSource,/IntersectionObserver/);
assert.match(adSlotSource,/eventType==="impression"\?1200:2500/);
assert.match(adSlotSource,/autoPlay=\{visible&&pageVisible\}/);
assert.match(adSlotSource,/muted playsInline/);
assert.match(adSlotSource,/delivery\/token/);
assert.match(adSlotSource,/delivery\/events/);
assert.match(adSlotSource,/eventType:"click"/);
assert.match(adSlotSource,/data\.clickUrl/);
assert.match(mainSource,/import \{ AdSlot \} from "\.\/ad-slot"/);
assert.match(mainSource,/kind=\{page==="videos"\?"short_video"/);
console.log("PASS: sponsored content screens use viewability-aware signed ad events and muted viewport-gated video ads");
