import test from "node:test";
import assert from "node:assert/strict";
import { handleAdvertiserFundingRequest } from "../worker/advertiser-funding.ts";

const actor={id:"advertiser-user"};
const schemaNames=["advertiser_funding_requests","advertiser_funding_events","creator_economic_accounts","creator_economic_journals","creator_economic_journal_lines","creator_economic_journal_balances"];
function mockDb(overrides={}){
 const calls=[];
 return {
  calls,
  prepare(sql){
   let values=[];
   const statement={
    bind(...args){values=args;return statement;},
    async all(){calls.push({kind:"all",sql,values});return overrides.all?overrides.all(sql,values):{results:schemaNames.map(name=>({name}))};},
    async first(){calls.push({kind:"first",sql,values});return overrides.first?overrides.first(sql,values):null;},
    async run(){calls.push({kind:"run",sql,values});return overrides.run?overrides.run(sql,values):{meta:{changes:1}};}
   };
   return statement;
  },
  async batch(statements){calls.push({kind:"batch",statements:statements.length});return statements.map(()=>({meta:{changes:1}}));}
 };
}
function req(path,method="POST",body={},headers={}){
 return new Request("https://api.blueski.top"+path,{method,headers:{"content-type":"application/json",...headers},body:method==="GET"?undefined:JSON.stringify(body)});
}
const env={ADVERTISER_FUNDING_ENABLED:"true",ADVERTISER_MPESA_CALLBACK_URL:"https://api.blueski.top/api/advertising/funding/callback?token=callback-secret-0123456789abcdef0123456789",ADVERTISER_MPESA_CALLBACK_TOKEN:"callback-secret-0123456789abcdef0123456789",MPESA_CONSUMER_KEY:"consumer",MPESA_CONSUMER_SECRET:"secret",MPESA_SHORTCODE:"123456",MPESA_PASSKEY:"passkey",MPESA_ENV:"sandbox"};

test("advertiser funding is closed unless explicitly enabled",async()=>{
 const db=mockDb();
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"}),db,actor,{...env,ADVERTISER_FUNDING_ENABLED:"false"});
 assert.equal(response.status,503);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("advertiser funding requires a valid idempotency key",async()=>{
 const db=mockDb();
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"}),db,actor,env);
 assert.equal(response.status,400);
 assert.match((await response.json()).error,/Idempotency-Key/);
});

test("advertiser funding rejects unverified accounts",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"pending_review"};return null;}});
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"},{"Idempotency-Key":"advertiser-funding-key-0001"}),db,actor,env);
 assert.equal(response.status,403);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("advertiser funding sends a separate M-Pesa STK request and records a pending intent",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"active"};
  if(sql.includes("WHERE idempotency_key=?"))return null;
  if(sql.includes("WHERE advertiser_id=? AND status IN"))return null;
  if(sql.includes("SELECT id,status,amount_minor AS amountMinor FROM advertiser_funding_requests"))return {id:"fund-test",status:"initiated",amountMinor:10000};
  return null;
 }});
 const originalFetch=globalThis.fetch;
 const calls=[];
 globalThis.fetch=async(url,init)=>{
  calls.push({url:String(url),body:init?.body});
  if(String(url).includes("/oauth/v1/generate"))return new Response(JSON.stringify({access_token:"test-token"}),{status:200,headers:{"content-type":"application/json"}});
  if(String(url).includes("/mpesa/stkpush/v1/processrequest"))return new Response(JSON.stringify({CheckoutRequestID:"ws_CO_123",MerchantRequestID:"mr_123"}),{status:200,headers:{"content-type":"application/json"}});
  throw new Error("Unexpected provider endpoint");
 };
 try{
  const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"},{"Idempotency-Key":"advertiser-funding-key-0002"}),db,actor,env);
  assert.equal(response.status,202);
  assert.equal((await response.json()).status,"pending");
  assert.equal(calls.length,2);
  const stk=JSON.parse(calls[1].body);
  assert.equal(stk.Amount,100);
  assert.equal(stk.CallBackURL,env.ADVERTISER_MPESA_CALLBACK_URL);
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("INSERT INTO advertiser_funding_requests")));
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("funding_intent")));
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("checkout_request_id")));
 }finally{globalThis.fetch=originalFetch;}
});

test("advertiser funding callback requires its dedicated secret",async()=>{
 const db=mockDb();
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/callback?token=wrong"),db,null,env);
 assert.equal(response.status,403);
});

test("callback metadata mismatch is held without crediting funds",async()=>{
 const db=mockDb({first(sql){if(sql.includes("WHERE checkout_request_id=?"))return {id:"fund-1",advertiser_id:"adv-1",amount_minor:10000,phone:"254712345678",status:"pending"};return null;}});
 const callback={Body:{stkCallback:{CheckoutRequestID:"ws_CO_123",ResultCode:0,CallbackMetadata:{Item:[{Name:"Amount",Value:90},{Name:"MpesaReceiptNumber",Value:"QAB1234567"},{Name:"PhoneNumber",Value:254712345678}]}}}};
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/callback?token=callback-secret-0123456789abcdef0123456789","POST",callback),db,null,env);
 assert.equal(response.status,200);
 assert.match((await response.json()).ResultDesc,/retained for reconciliation/);
 assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("status='reconciliation_hold'")));
 assert.equal(db.calls.filter(x=>x.kind==="run"&&x.sql.includes("INSERT INTO advertiser_funding_events")).length,0);
});

test("rate limiting stops advertiser funding before creating a request",async()=>{
 const db=mockDb({first(sql){if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"active"};return null;}});
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"},{"Idempotency-Key":"advertiser-funding-key-0003"}),db,actor,env,async()=>true);
 assert.equal(response.status,429);
 assert.equal(db.calls.filter(x=>x.kind==="run").length,0);
});

test("Safaricom-confirmed advertiser funding posts a balanced economic journal",async()=>{
 const funding={id:"fund-2",advertiser_id:"adv-1",amount_minor:10000,phone:"254712345678",status:"pending"};
 let journalReads=0;
 const db=mockDb({first(sql){
  if(sql.includes("WHERE checkout_request_id=?"))return funding;
  if(sql.includes("owner_type='provider'"))return {id:"clearing-account"};
  if(sql.includes("owner_type='advertiser'"))return {id:"advertiser-liability"};
  if(sql.includes("SELECT id,status FROM creator_economic_journals")){journalReads++;return journalReads===1?null:{id:"aej_fund-2",status:"draft"};}
  if(sql.includes("creator_economic_journal_balances"))return {debit_total_minor:10000,credit_total_minor:10000,line_count:2,status:"posted"};
  return null;
 }});
 const originalFetch=globalThis.fetch;
 const calls=[];
 globalThis.fetch=async(url)=>{
  calls.push(String(url));
  if(String(url).includes("/oauth/v1/generate"))return new Response(JSON.stringify({access_token:"test-token"}),{status:200,headers:{"content-type":"application/json"}});
  if(String(url).includes("/mpesa/stkpushquery/v1/query"))return new Response(JSON.stringify({ResultCode:"0",ResultDesc:"The service request is processed successfully"}),{status:200,headers:{"content-type":"application/json"}});
  throw new Error("Unexpected provider endpoint");
 };
 const callback={Body:{stkCallback:{CheckoutRequestID:"ws_CO_456",ResultCode:0,CallbackMetadata:{Item:[{Name:"Amount",Value:100},{Name:"MpesaReceiptNumber",Value:"QAB7654321"},{Name:"PhoneNumber",Value:254712345678}]}}}};
 try{
  const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/callback?token=callback-secret-0123456789abcdef0123456789","POST",callback),db,null,env);
  assert.equal(response.status,200);
  assert.match((await response.json()).ResultDesc,/reconciled and posted/);
  assert.equal(calls.length,2);
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("INSERT INTO advertiser_funding_events")));
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("INSERT INTO creator_economic_journals")));
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("SET status='posted'")));
  assert.ok(db.calls.some(x=>x.kind==="run"&&x.sql.includes("SET status='confirmed'")));
 }finally{globalThis.fetch=originalFetch;}
});

test("confirmed funding callbacks are idempotent and do not query Safaricom again",async()=>{
 const db=mockDb({first(sql){if(sql.includes("WHERE checkout_request_id=?"))return {id:"fund-done",status:"confirmed"};return null;}});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw new Error("No provider call expected");};
 try{
  const callback={Body:{stkCallback:{CheckoutRequestID:"ws_CO_done",ResultCode:0}}};
  const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/callback?token=callback-secret-0123456789abcdef0123456789","POST",callback),db,null,env);
  assert.equal(response.status,200);
  assert.match((await response.json()).ResultDesc,/Already reconciled/);
 }finally{globalThis.fetch=originalFetch;}
});

test("ambiguous Safaricom network failure is held instead of marked rejected or retried",async()=>{
 const db=mockDb({first(sql){
  if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"active"};
  if(sql.includes("WHERE idempotency_key=?"))return null;
  if(sql.includes("WHERE advertiser_id=? AND status IN"))return null;
  if(sql.includes("SELECT id,status,amount_minor AS amountMinor FROM advertiser_funding_requests"))return {id:"fund-ambiguous",status:"initiated",amountMinor:10000};
  return null;
 }});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async(url)=>{
  if(String(url).includes("/oauth/v1/generate"))return new Response(JSON.stringify({access_token:"test-token"}),{status:200,headers:{"content-type":"application/json"}});
  throw new Error("network timeout after request dispatch");
 };
 try{
  const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding/stk","POST",{advertiserId:"adv-1",amountMinor:10000,phone:"0712345678"},{"Idempotency-Key":"advertiser-funding-key-0004"}),db,actor,env);
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/may have reached Safaricom/);
  const hold=db.calls.find(x=>x.kind==="run"&&x.sql.includes("SET status=?,merchant_request_id"));
  assert.equal(hold.values[0],"reconciliation_hold");
  assert.equal(db.calls.filter(x=>x.kind==="run"&&x.sql.includes("funds_rejected")).length,0);
 }finally{globalThis.fetch=originalFetch;}
});

test("advertiser funding balance is derived only from posted economic journals",async()=>{
 const db=mockDb({
  all(sql){
   if(sql.includes("sqlite_master"))return {results:schemaNames.map(name=>({name}))};
   if(sql.includes("advertiser_funding_requests"))return {results:[{id:"fund-1",status:"confirmed"}]};
   if(sql.includes("advertiser_funding_events"))return {results:[{id:"event-1",eventType:"funds_confirmed"}]};
   return {results:[]};
  },
  first(sql){
   if(sql.includes("SELECT id,currency,status FROM advertiser_accounts"))return {id:"adv-1",currency:"KES",status:"active"};
   if(sql.includes("balanceMinor FROM creator_economic_accounts"))return {balanceMinor:10000};
   return null;
  }
 });
 const response=await handleAdvertiserFundingRequest(req("/api/advertising/funding?advertiserId=adv-1","GET"),db,actor,env);
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.balanceMinor,10000);
 assert.equal(body.currency,"KES");
 const balanceQuery=db.calls.find(x=>x.kind==="first"&&x.sql.includes("balanceMinor FROM creator_economic_accounts"));
 assert.match(balanceQuery.sql,/j\.status='posted'/);
});
