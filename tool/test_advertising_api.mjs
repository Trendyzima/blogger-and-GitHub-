import test from "node:test";
import assert from "node:assert/strict";
import { handleAdvertisingRequest } from "../worker/advertising.ts";

const actor={id:"user-1"};
function responseBody(response){return response.json()}
function mockDb(overrides={}){
 const calls=[];
 return {
  calls,
  async batch(statements){
   calls.push({kind:"batch",count:statements.length,statements:statements.map(x=>({sql:x.sql,values:x.values}))});
   if(overrides.batch)return overrides.batch(statements);
   return statements.map(()=>({meta:{changes:1}}));
  },
  prepare(sql){
   let values=[];
   const statement={
    sql,
    get values(){return values;},
    bind(...args){values=args;return statement;},
    async all(){
     calls.push({kind:"all",sql,values});
     if(sql.includes("sqlite_master")&&sql.includes("ad_delivery_events"))return {results:[{name:"ad_delivery_events"},{name:"ad_delivery_decisions"}]};
      if(sql.includes("sqlite_master"))return {results:["advertiser_accounts","ad_campaigns","ad_creatives","advertising_moderation_events","ad_campaign_pricing","ad_campaign_budget_reservations"].map(name=>({name}))};
     return {results:[]};
    },
    async first(){
     calls.push({kind:"first",sql,values});
     const result=overrides.first?overrides.first(sql,values):null;
     if(result)return result;
     if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_pricing"))return {name:"ad_campaign_pricing"};
     if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_budget_reservations"))return {name:"ad_campaign_budget_reservations"};
     return null;
    },
    async run(){
     calls.push({kind:"run",sql,values});
     return overrides.run?overrides.run(sql,values):{meta:{changes:1}};
    }
   };
   return statement;
  }
 };
}
function req(path,method="POST",body={},headers={}){
 return new Request("https://api.blueski.top"+path,{method,headers:{"content-type":"application/json",...headers},body:method==="GET"?undefined:JSON.stringify(body)});
}

test("advertiser onboarding requires idempotency key",async()=>{
 const db=mockDb();
 const response=await handleAdvertisingRequest(req("/api/advertising/advertisers"),db,actor);
 assert.equal(response.status,400);
 assert.match((await responseBody(response)).error,/Idempotency-Key/);
});

test("advertiser onboarding creates a pending-review account only",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT id,legal_name AS legalName"))return {id:"adv_123",owner_id:"user-1",status:"pending_review"};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/advertisers","POST",{legalName:"Example Limited",displayName:"Example",regionCode:"KE",currency:"KES"},{"Idempotency-Key":"advertiser-registration-0001"}),db,actor);
 assert.equal(response.status,201);
 const body=await responseBody(response);
 assert.equal(body.advertiser.status,"pending_review");
 assert.equal(db.calls.filter(x=>x.kind==="run").length,2);
 assert.match(db.calls.find(x=>x.kind==="run").sql,/pending_review/);
});

test("campaign drafts inherit advertiser currency and cannot exceed their total budget",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"pending_review"};
  if(sql.includes("SELECT id,advertiser_id FROM ad_campaigns"))return null;
  if(sql.includes("SELECT c.id,c.advertiser_id AS advertiserId,c.name"))return {id:"camp_123",advertiserId:"adv-1",currency:"KES",status:"draft",unitRateMinor:100};
  return null;
 }});
 const invalid=await handleAdvertisingRequest(req("/api/advertising/campaigns","POST",{advertiserId:"adv-1",name:"Campaign",objective:"reach",billingModel:"CPM",totalBudgetMinor:100,dailyBudgetMinor:101},{"Idempotency-Key":"campaign-draft-0000001"}),db,actor);
 assert.equal(invalid.status,400);
 const valid=await handleAdvertisingRequest(req("/api/advertising/campaigns","POST",{advertiserId:"adv-1",name:"Campaign",objective:"reach",billingModel:"CPM",totalBudgetMinor:10000,dailyBudgetMinor:1000,unitRateMinor:100},{"Idempotency-Key":"campaign-draft-0000002"}),db,actor);
 assert.equal(valid.status,201);
  const batch=db.calls.find(x=>x.kind==="batch"&&x.count===2);
  assert.ok(batch);
  assert.match(batch.statements[0].sql,/INSERT INTO ad_campaigns/);
  assert.equal(batch.statements[0].values[5],"KES");
  assert.match(batch.statements[1].sql,/INSERT INTO ad_campaign_pricing/);
  assert.equal(batch.statements[1].values[1],100);
});

test("campaign creation requires a positive advertiser-selected unit rate",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"active"};return null;}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns","POST",{advertiserId:"adv-1",name:"Unpriced campaign",objective:"reach",billingModel:"CPM",totalBudgetMinor:10000,dailyBudgetMinor:1000},{"Idempotency-Key":"campaign-unpriced-000001"}),db,actor);
 assert.equal(response.status,400);
 assert.match((await responseBody(response)).error,/unitRateMinor/);
 assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("campaign submission does not duplicate review events after a concurrent state change",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT c.id,c.status"))return {id:"camp-1",status:"draft",unitRateMinor:100};return null;},run(){return {meta:{changes:0}};}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/submit"),db,actor);
 assert.equal(response.status,409);
 assert.equal(db.calls.filter(x=>x.kind==="run"&&x.sql.includes("INSERT INTO advertising_moderation_events")).length,0);
});

test("missing advertising schema fails closed with 503",async()=>{
 const db=mockDb();
 db.prepare=(sql)=>({bind(){return this;},async all(){return {results:[]};}});
 const response=await handleAdvertisingRequest(req("/api/advertising/advertisers","GET"),db,actor);
 assert.equal(response.status,503);
 assert.equal((await responseBody(response)).code,"advertising_schema_unavailable");
});

test("advertising review queue is restricted to moderators",async()=>{
 const db=mockDb();
 const response=await handleAdvertisingRequest(req("/api/advertising/review/queue","GET"),db,actor,false);
 assert.equal(response.status,403);
});

test("advertiser approval requires evidence and records verified status",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,status FROM advertiser_accounts"))return {id:"adv-1",status:"pending_review"};return null;}});
 const missingEvidence=await handleAdvertisingRequest(req("/api/advertising/advertisers/adv-1/review","POST",{action:"approve",reasonCode:"identity_verified",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(missingEvidence.status,400);
 const approved=await handleAdvertisingRequest(req("/api/advertising/advertisers/adv-1/review","POST",{action:"approve",reasonCode:"identity_verified",evidenceReference:"kyb-case-2026-01",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(approved.status,200);
 assert.equal((await responseBody(approved)).status,"active");
 const update=db.calls.find(x=>x.kind==="run"&&x.sql.startsWith("UPDATE advertiser_accounts"));
 assert.ok(update);
 assert.equal(update.values[0],"active");
});

test("campaign approval is blocked until advertiser verification is complete",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT c.id,c.advertiser_id AS advertiserId,c.status"))return {id:"camp-1",status:"pending_review",advertiserStatus:"pending_review"};return null;}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/review","POST",{action:"approve",reasonCode:"campaign_policy_pass",evidenceReference:"review-case-1",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(response.status,409);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("text creative submission remains pending review and creates an audit event",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.status,a.id AS advertiserId"))return {id:"camp-1",status:"draft",advertiserId:"adv-1",advertiserStatus:"active"};
  if(sql.includes("SELECT id,campaign_id FROM ad_creatives"))return null;
  if(sql.includes("SELECT id,campaign_id AS campaignId,format"))return {id:"creative-1",campaignId:"camp-1",format:"text",status:"pending_review"};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/creatives","POST",{format:"text",headline:"A clear offer",bodyText:"Learn more about our product."},{"Idempotency-Key":"creative-draft-0000001"}),db,actor,false);
 assert.equal(response.status,201);
 assert.equal((await responseBody(response)).creative.status,"pending_review");
 assert.equal(db.calls.filter(x=>x.kind==="run"&&x.sql.includes("INSERT INTO advertising_moderation_events")).length,1);
});

test("image and video creatives reject media without verified public Blogger ownership",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.status,a.id AS advertiserId"))return {id:"camp-1",status:"draft",advertiserId:"adv-1",advertiserStatus:"active"};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/creatives","POST",{format:"image",headline:"A product image",mediaAssetId:"asset-foreign"},{"Idempotency-Key":"creative-media-0000001"}),db,actor,false);
 assert.equal(response.status,403);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("creative approval is blocked until its campaign and advertiser are approved",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT cr.id,cr.status,c.status AS campaignStatus"))return {id:"creative-1",status:"pending_review",campaignStatus:"pending_review",advertiserStatus:"active"};return null;}});
 const response=await handleAdvertisingRequest(req("/api/advertising/creatives/creative-1/review","POST",{action:"approve",reasonCode:"creative_policy_pass",evidenceReference:"creative-review-1",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(response.status,409);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("campaign approval atomically reserves its full verified budget",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.advertiser_id AS advertiserId"))return {id:"camp-1",advertiserId:"adv-1",status:"pending_review",totalBudgetMinor:50000,currency:"KES",unitRateMinor:100,advertiserStatus:"active"};
  if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_budget_reservations"))return {name:"ad_campaign_budget_reservations"};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/review","POST",{action:"approve",reasonCode:"campaign_policy_pass",evidenceReference:"review-case-1",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(response.status,200);
 assert.equal((await responseBody(response)).budgetReservedMinor,50000);
 assert.equal(db.calls.find(x=>x.kind==="batch").count,3);
});

test("campaign approval fails closed when verified unreserved funds are insufficient",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.advertiser_id AS advertiserId"))return {id:"camp-1",advertiserId:"adv-1",status:"pending_review",totalBudgetMinor:50000,currency:"KES",unitRateMinor:100,advertiserStatus:"active"};
  if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_budget_reservations"))return {name:"ad_campaign_budget_reservations"};
  return null;
 },batch(){throw new Error("advertiser has insufficient unreserved verified funds for this campaign budget");}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/review","POST",{action:"approve",reasonCode:"campaign_policy_pass",evidenceReference:"review-case-1",policyVersion:"ads-policy-v1"}),db,actor,true);
 assert.equal(response.status,409);
 assert.equal((await responseBody(response)).code,"campaign_budget_reservation_failed");
});

test("campaign budget view derives reserved and available funds from posted journals",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.advertiser_id AS advertiserId,c.total_budget_minor"))return {id:"camp-1",advertiserId:"adv-1",totalBudgetMinor:50000,currency:"KES",status:"approved",unitRateMinor:100};
  if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_budget_reservations"))return {name:"ad_campaign_budget_reservations"};
  if(sql.includes("FROM ad_campaign_budget_reservations WHERE campaign_id"))return {id:"budget-camp-1",status:"reserved",amountMinor:50000};
  if(sql.includes("balanceMinor FROM creator_economic_accounts"))return {balanceMinor:100000};
  if(sql.includes("reservedMinor FROM ad_campaign_budget_reservations"))return {reservedMinor:50000};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/budget","GET"),db,actor);
 assert.equal(response.status,200);
 const body=await responseBody(response);
 assert.equal(body.campaignReservedMinor,50000);
 assert.equal(body.availableUnreservedMinor,50000);
});

test("pausing an approved campaign releases its reservation without enabling delivery",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.status,c.advertiser_id AS advertiserId"))return {id:"camp-1",status:"approved",advertiserId:"adv-1"};
  if(sql.includes("sqlite_master")&&sql.includes("ad_campaign_budget_reservations"))return {name:"ad_campaign_budget_reservations"};
  if(sql.includes("SELECT id,status FROM ad_campaign_budget_reservations"))return {id:"budget-camp-1",status:"reserved"};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/pause","POST",{}),db,actor);
 assert.equal(response.status,200);
 assert.equal((await responseBody(response)).budgetReservation,"released");
 assert.equal(db.calls.find(x=>x.kind==="batch").count,3);
});


test("campaign pricing can be updated only while a campaign is draft or rejected",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,status FROM ad_campaigns"))return {id:"camp-1",status:"draft"};return null;}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/pricing","PATCH",{unitRateMinor:175}),db,actor);
 assert.equal(response.status,200);
 assert.equal((await responseBody(response)).unitRateMinor,175);
 assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("INSERT INTO ad_campaign_pricing")));
});

test("campaign pricing is locked after submission",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,status FROM ad_campaigns"))return {id:"camp-1",status:"pending_review"};return null;}});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/pricing","PATCH",{unitRateMinor:175}),db,actor);
 assert.equal(response.status,409);
 assert.equal(db.calls.some(x=>x.kind==="run"&&x.sql.includes("ad_campaign_pricing")),false);
});

test("campaign billing preview computes CPM charges without posting a financial entry",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT c.id,c.billing_model AS billingModel"))return {id:"camp-1",billingModel:"CPM",currency:"KES",totalBudgetMinor:10000,unitRateMinor:250};
  if(sql.includes("SELECT SUM(CASE WHEN e.event_type='impression'"))return {impressions:1000,views:50,clicks:20};
  return null;
 }});
 const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/billing-preview?from=2026-12-30T00%3A00%3A00.000Z&to=2026-12-31T00%3A00%3A00.000Z","GET"),db,actor);
 assert.equal(response.status,200);
 const body=await responseBody(response);
 assert.equal(body.grossChargeMinor,250);
 assert.equal(body.billableEventCount,1000);
 assert.equal(body.estimateOnly,true);
 assert.equal(body.billable,false);
 assert.equal(body.creatorRevenueMinor,null);
 assert.equal(db.calls.some(x=>x.kind==="run"||x.kind==="batch"),false);
});

test("campaign billing preview uses the selected CPV or CPC unit",async()=>{
 for(const [billingModel,rate,expected] of [["CPV",5,250],["CPC",10,200]]){
  const db=mockDb({first(sql){
   if(sql.includes("SELECT c.id,c.billing_model AS billingModel"))return {id:"camp-1",billingModel,currency:"KES",totalBudgetMinor:10000,unitRateMinor:rate};
   if(sql.includes("SELECT SUM(CASE WHEN e.event_type='impression'"))return {impressions:1000,views:50,clicks:20};
   return null;
  }});
  const response=await handleAdvertisingRequest(req("/api/advertising/campaigns/camp-1/billing-preview?from=2026-12-30T00%3A00%3A00.000Z&to=2026-12-31T00%3A00%3A00.000Z","GET"),db,actor);
  assert.equal(response.status,200);
  const body=await responseBody(response);
  assert.equal(body.grossChargeMinor,expected);
  assert.equal(body.billableEventType,billingModel==="CPV"?"view":"click");
  assert.equal(body.billable,false);
 }
});
