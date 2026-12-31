type Actor={id:string};
type Env={
 ADVERTISER_FUNDING_ENABLED?:string;
 ADVERTISER_MPESA_CALLBACK_URL?:string;
 ADVERTISER_MPESA_CALLBACK_TOKEN?:string;
 MPESA_CONSUMER_KEY?:string;
 MPESA_CONSUMER_SECRET?:string;
 MPESA_SHORTCODE?:string;
 MPESA_PASSKEY?:string;
 MPESA_ENV?:string;
};
type Db=any;
type RateLimit=()=>Promise<boolean>;

function reply(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}})}
function str(value:unknown,max:number){return typeof value==="string"?value.trim().slice(0,max):""}
function constantTimeEqual(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function normalizePhone(value:string){
 const raw=value.replace(/[\s()+-]/g,"");
 const phone=raw.startsWith("0")?"254"+raw.slice(1):raw.startsWith("254")?raw:/^[17]/.test(raw)?"254"+raw:"";
 return /^254[17][0-9]{8}$/.test(phone)?phone:"";
}
async function stableId(prefix:string,ownerId:string,key:string){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ownerId+"\n"+key));
 return prefix+Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
}
function mpesaConfigError(env:Env){
 if(!env.MPESA_CONSUMER_KEY||!env.MPESA_CONSUMER_SECRET||!env.MPESA_SHORTCODE||!env.MPESA_PASSKEY||!env.ADVERTISER_MPESA_CALLBACK_URL||!env.ADVERTISER_MPESA_CALLBACK_TOKEN||env.ADVERTISER_MPESA_CALLBACK_TOKEN.length<32)return "Advertiser M-Pesa credentials and a dedicated callback token of at least 32 characters are required.";
 try{const callback=new URL(env.ADVERTISER_MPESA_CALLBACK_URL);if(callback.origin!=="https://api.blueski.top"||callback.pathname!=="/api/advertising/funding/callback"||callback.searchParams.get("token")!==env.ADVERTISER_MPESA_CALLBACK_TOKEN)return "Advertiser M-Pesa callback URL must use the verified api.blueski.top HTTPS endpoint and dedicated callback token.";}catch{return "Advertiser M-Pesa callback URL is invalid."}
 return "";
}
async function mpesaToken(env:Env){
 const configError=mpesaConfigError(env);if(configError)throw Error(configError);
 const base=env.MPESA_ENV==="production"?"https://api.safaricom.co.ke":"https://sandbox.safaricom.co.ke";
 const auth=btoa(env.MPESA_CONSUMER_KEY+":"+env.MPESA_CONSUMER_SECRET);
 const response=await fetch(base+"/oauth/v1/generate?grant_type=client_credentials",{headers:{authorization:"Basic "+auth}});
 const data:any=await response.json().catch(()=>null);
 if(!response.ok||!data?.access_token)throw Error("Safaricom OAuth token request failed.");
 return {base,token:String(data.access_token)};
}
async function queryStk(env:Env,checkoutId:string){
 const {base,token}=await mpesaToken(env),now=new Date();
 const stamp=now.getUTCFullYear()+String(now.getUTCMonth()+1).padStart(2,"0")+String(now.getUTCDate()).padStart(2,"0")+String(now.getUTCHours()).padStart(2,"0")+String(now.getUTCMinutes()).padStart(2,"0")+String(now.getUTCSeconds()).padStart(2,"0");
 const password=btoa(env.MPESA_SHORTCODE!+env.MPESA_PASSKEY!+stamp);
 const response=await fetch(base+"/mpesa/stkpushquery/v1/query",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({BusinessShortCode:env.MPESA_SHORTCODE,Password:password,Timestamp:stamp,CheckoutRequestID:checkoutId})});
 const data:any=await response.json().catch(()=>null);
 return {ok:response.ok&&String(data?.ResultCode)==="0",resultCode:String(data?.ResultCode??""),description:str(data?.ResultDesc,300)};
}
async function postFundingJournal(db:Db,request:any,eventId:string,receipt:string){
 const amount=Number(request.amount_minor);
 if(!Number.isSafeInteger(amount)||amount<100)throw Error("Confirmed funding amount is invalid.");
 const clearingId=await stableId("eca_","provider:mpesa","payment_clearing:KES");
 const liabilityId=await stableId("eca_","advertiser:"+request.advertiser_id,"advertiser_funds_liability:KES");
 await db.batch([
  db.prepare("INSERT OR IGNORE INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,'provider','mpesa','payment_clearing','KES','debit')").bind(clearingId),
  db.prepare("INSERT OR IGNORE INTO creator_economic_accounts(id,owner_type,owner_id,account_code,currency,normal_balance) VALUES(?,'advertiser',?,'advertiser_funds_liability','KES','credit')").bind(liabilityId,request.advertiser_id)
 ]);
 const clearing=await db.prepare("SELECT id FROM creator_economic_accounts WHERE owner_type='provider' AND owner_id='mpesa' AND account_code='payment_clearing' AND currency='KES'").first();
 const liability=await db.prepare("SELECT id FROM creator_economic_accounts WHERE owner_type='advertiser' AND owner_id=? AND account_code='advertiser_funds_liability' AND currency='KES'").bind(request.advertiser_id).first();
 if(!clearing||!liability)throw Error("Advertiser funding ledger accounts could not be resolved.");
 const journalId="aej_"+request.id;
 const existing=await db.prepare("SELECT id,status FROM creator_economic_journals WHERE id=?").bind(journalId).first();
 if(!existing){
  await db.prepare("INSERT INTO creator_economic_journals(id,source_type,source_id,entry_type,currency,description,idempotency_key) VALUES(?,'advertiser_funding',?,'advertiser_funding_confirmed','KES',?,?) ON CONFLICT(id) DO NOTHING")
   .bind(journalId,eventId,"Confirmed advertiser M-Pesa funding "+receipt,"advertiser-funding-journal:"+request.id).run();
 }
 const journal=await db.prepare("SELECT id,status FROM creator_economic_journals WHERE id=?").bind(journalId).first();
 if(!journal)throw Error("Funding journal could not be created.");
 if(journal.status==="draft"){
  await db.batch([
   db.prepare("INSERT OR IGNORE INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',?,0)").bind("ael_"+request.id+"_debit",journalId,clearing.id,amount),
   db.prepare("INSERT OR IGNORE INTO creator_economic_journal_lines(id,journal_id,account_id,currency,debit_minor,credit_minor) VALUES(?,?,?,'KES',0,?)").bind("ael_"+request.id+"_credit",journalId,liability.id,amount)
  ]);
  await db.prepare("UPDATE creator_economic_journals SET status='posted',posted_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'").bind(journalId).run();
 }else if(journal.status!=="posted")throw Error("Funding journal is in an unsupported state.");
 const balance=await db.prepare("SELECT debit_total_minor,credit_total_minor,line_count,status FROM creator_economic_journal_balances WHERE journal_id=?").bind(journalId).first();
 if(!balance||Number(balance.debit_total_minor)!==amount||Number(balance.credit_total_minor)!==amount||Number(balance.line_count)<2||balance.status!=="posted")throw Error("Advertiser funding journal failed balanced-posting verification.");
 return journalId;
}
async function callback(request:Request,db:Db,env:Env){
 if(request.method!=="POST")return reply({ResultCode:1,ResultDesc:"Method not allowed"},405);
 const token=new URL(request.url).searchParams.get("token")||"";
 if(!env.ADVERTISER_MPESA_CALLBACK_TOKEN||!constantTimeEqual(token,env.ADVERTISER_MPESA_CALLBACK_TOKEN))return reply({ResultCode:1,ResultDesc:"Callback authorization failed"},403);
 const raw=await request.text();
 if(raw.length>12000)return reply({ResultCode:1,ResultDesc:"Callback payload too large"},413);
 let body:any;try{body=JSON.parse(raw)}catch{return reply({ResultCode:1,ResultDesc:"Invalid callback payload"},400)}
 const cb=body?.Body?.stkCallback,checkoutId=str(cb?.CheckoutRequestID,160);
 if(!checkoutId)return reply({ResultCode:0,ResultDesc:"Callback received"});
 const funding=await db.prepare("SELECT * FROM advertiser_funding_requests WHERE checkout_request_id=?").bind(checkoutId).first();
 if(!funding)return reply({ResultCode:0,ResultDesc:"Unknown funding request"});
 if(["confirmed","failed"].includes(String(funding.status)))return reply({ResultCode:0,ResultDesc:"Already reconciled"});
 const resultCode=Number(cb?.ResultCode);
 if(cb?.ResultCode===undefined||cb?.ResultCode===null||!Number.isFinite(resultCode))return reply({ResultCode:0,ResultDesc:"Incomplete callback retained for provider retry"});
 const now=new Date().toISOString();
 if(resultCode!==0){
  const description=str(cb?.ResultDesc,300)||"Safaricom rejected the funding request";
  await db.prepare("UPDATE advertiser_funding_requests SET status='failed',result_code=?,result_description=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending','reconciliation_hold')")
   .bind(String(cb?.ResultCode??""),description,funding.id).run();
  await db.prepare("INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) VALUES(?,?,'mpesa',?,'funds_rejected',?,'KES',?,'advertiser-funding-v1',?) ON CONFLICT(id) DO NOTHING")
   .bind("afe_rejected_"+funding.id,funding.advertiser_id,checkoutId,funding.amount_minor,"advertiser-funding-rejected:"+funding.id,now).run();
  return reply({ResultCode:0,ResultDesc:"Funding rejection recorded"});
 }
 const items=Array.isArray(cb?.CallbackMetadata?.Item)?cb.CallbackMetadata.Item:[];
 const get=(name:string)=>items.find((x:any)=>x?.Name===name)?.Value;
 const amount=Number(get("Amount")),receipt=str(get("MpesaReceiptNumber"),40),phone=String(get("PhoneNumber")??"");
 const summary=JSON.stringify({checkoutRequestId:checkoutId,resultCode:0,amount,receipt,phoneLast4:phone.slice(-4)});
 if(amount*100!==Number(funding.amount_minor)||phone!==funding.phone||!receipt){
  await db.prepare("UPDATE advertiser_funding_requests SET status='reconciliation_hold',result_code='metadata_mismatch',result_description='Safaricom callback metadata did not match the expected amount, phone or receipt',callback_summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
   .bind(summary,funding.id).run();
  return reply({ResultCode:0,ResultDesc:"Funding retained for reconciliation"});
 }
 try{
  const query=await queryStk(env,checkoutId);
  if(!query.ok){
   await db.prepare("UPDATE advertiser_funding_requests SET status='reconciliation_hold',result_code='awaiting_provider_query',result_description=?,callback_summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
    .bind(query.description||"Safaricom query did not confirm payment",summary,funding.id).run();
   return reply({ResultCode:0,ResultDesc:"Funding retained pending Safaricom reconciliation"});
  }
  const eventId="afe_confirmed_"+funding.id;
  await db.prepare("INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,reconciliation_reference,policy_version,occurred_at) VALUES(?,?,'mpesa',?,'funds_confirmed',?,'KES',?,?,'advertiser-funding-v1',?) ON CONFLICT(id) DO NOTHING")
   .bind(eventId,funding.advertiser_id,checkoutId,funding.amount_minor,"advertiser-funding-confirmed:"+funding.id,receipt,now).run();
  try{
   await postFundingJournal(db,funding,eventId,receipt);
  }catch(error){
   await db.prepare("UPDATE advertiser_funding_requests SET status='reconciliation_hold',result_code='ledger_posting_pending',result_description='Safaricom confirmed funds; balanced economic journal requires reconciliation',callback_summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
    .bind(summary,funding.id).run();
   return reply({ResultCode:0,ResultDesc:"Funds confirmed; ledger reconciliation is pending"});
  }
  await db.prepare("UPDATE advertiser_funding_requests SET status='confirmed',receipt_number=?,result_code='0',result_description='Safaricom query confirmed funding and balanced economic journal posted',callback_summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('pending','reconciliation_hold')")
   .bind(receipt,summary,funding.id).run();
  return reply({ResultCode:0,ResultDesc:"Advertiser funding reconciled and posted"});
 }catch(error){
  await db.prepare("UPDATE advertiser_funding_requests SET status='reconciliation_hold',result_code='provider_query_error',result_description='Provider reconciliation is temporarily unavailable',callback_summary=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
   .bind(summary,funding.id).run();
  return reply({ResultCode:0,ResultDesc:"Funding retained pending reconciliation"});
 }
}

export async function handleAdvertiserFundingRequest(request:Request,db:Db,actor:Actor|null,env:Env,rateLimit?:RateLimit):Promise<Response|null>{
 const path=new URL(request.url).pathname,method=request.method;
 if(path==="/api/advertising/funding/callback")return callback(request,db,env);
 if(path!=="/api/advertising/funding"&&path!=="/api/advertising/funding/stk")return null;
 if(!actor)return reply({error:"Sign in required"},401);
 const schema=await db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name IN ('advertiser_funding_requests','advertiser_funding_events','creator_economic_accounts','creator_economic_journals','creator_economic_journal_lines','creator_economic_journal_balances')").all();
 const present=new Set((schema.results||[]).map((row:any)=>String(row.name)));
 const required=["advertiser_funding_requests","advertiser_funding_events","creator_economic_accounts","creator_economic_journals","creator_economic_journal_lines","creator_economic_journal_balances"];
 if(required.some(name=>!present.has(name)))return reply({error:"Advertiser funding schema is not provisioned yet",code:"advertiser_funding_schema_unavailable"},503);
 if(path==="/api/advertising/funding"&&method==="GET"){
  const advertiserId=str(new URL(request.url).searchParams.get("advertiserId"),128);
  if(!advertiserId)return reply({error:"advertiserId is required"},400);
  const account=await db.prepare("SELECT id,currency,status FROM advertiser_accounts WHERE id=? AND owner_id=?").bind(advertiserId,actor.id).first();
  if(!account)return reply({error:"Advertiser account not found"},404);
  const [requests,events,balance]=await Promise.all([
   db.prepare("SELECT id,amount_minor AS amountMinor,currency,phone,status,receipt_number AS receiptNumber,result_description AS resultDescription,created_at AS createdAt,updated_at AS updatedAt FROM advertiser_funding_requests WHERE advertiser_id=? ORDER BY created_at DESC LIMIT 50").bind(advertiserId).all(),
   db.prepare("SELECT id,provider,event_type AS eventType,amount_minor AS amountMinor,currency,reconciliation_reference AS reconciliationReference,occurred_at AS occurredAt FROM advertiser_funding_events WHERE advertiser_id=? ORDER BY created_at DESC LIMIT 50").bind(advertiserId).all(),
   db.prepare("SELECT COALESCE(SUM(CASE WHEN j.status='posted' THEN l.credit_minor-l.debit_minor ELSE 0 END),0) AS balanceMinor FROM creator_economic_accounts a LEFT JOIN creator_economic_journal_lines l ON l.account_id=a.id LEFT JOIN creator_economic_journals j ON j.id=l.journal_id WHERE a.owner_type='advertiser' AND a.owner_id=? AND a.account_code='advertiser_funds_liability' AND a.currency=?").bind(advertiserId,account.currency).first()
  ]);
  return reply({requests:requests.results||[],events:events.results||[],balanceMinor:Number(balance?.balanceMinor||0),currency:account.currency,fundingEnabled:env.ADVERTISER_FUNDING_ENABLED==="true"&&!mpesaConfigError(env)});
 }
 if(method!=="POST")return reply({error:"Method not allowed"},405);
 if(path!=="/api/advertising/funding/stk")return null;
 if(env.ADVERTISER_FUNDING_ENABLED!=="true")return reply({error:"Advertiser funding is not activated. No M-Pesa request was sent."},503);
 const configError=mpesaConfigError(env);if(configError)return reply({error:configError},503);
 if(rateLimit&&await rateLimit())return reply({error:"Too many advertiser funding attempts. Please wait before retrying."},429);
 const key=request.headers.get("Idempotency-Key")||"";
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(key))return reply({error:"A valid 16–128 character Idempotency-Key is required"},400);
 const requestText=await request.text();if(requestText.length>4096)return reply({error:"Funding request payload is too large"},413);
 let body:any;try{body=JSON.parse(requestText)}catch{return reply({error:"Invalid JSON body"},400)}
 const advertiserId=str(body?.advertiserId,128),amountMinor=Number(body?.amountMinor),phone=normalizePhone(str(body?.phone,32));
 if(!advertiserId||!Number.isSafeInteger(amountMinor)||amountMinor<100||amountMinor%100!==0||amountMinor>100000000)return reply({error:"Funding amount must be a whole KES amount in integer minor units"},400);
 if(!phone)return reply({error:"Enter a valid Kenyan Safaricom phone number"},400);
 const advertiser=await db.prepare("SELECT id,currency,status FROM advertiser_accounts WHERE id=? AND owner_id=?").bind(advertiserId,actor.id).first();
 if(!advertiser)return reply({error:"Advertiser account not found"},404);
 if(advertiser.status!=="active"||advertiser.currency!=="KES")return reply({error:"Only verified active KES advertiser accounts can request M-Pesa funding"},403);
 const storedKey="advertiser-funding:"+await stableId("",actor.id,key+"\n"+advertiserId);
 const existing=await db.prepare("SELECT id,status,checkout_request_id AS checkoutRequestId,amount_minor AS amountMinor,phone FROM advertiser_funding_requests WHERE idempotency_key=?").bind(storedKey).first();
 if(existing){
  if(Number(existing.amountMinor)!==amountMinor||existing.phone!==phone)return reply({error:"This idempotency key was already used for a different amount or phone number"},409);
  return reply({fundingRequestId:existing.id,status:existing.status,checkoutRequestId:existing.checkoutRequestId||null,replayed:true},existing.status==="pending"?202:200);
 }
 const pending=await db.prepare("SELECT id,status FROM advertiser_funding_requests WHERE advertiser_id=? AND status IN ('initiated','pending','reconciliation_hold') ORDER BY created_at DESC LIMIT 1").bind(advertiserId).first();
 if(pending)return reply({error:"An advertiser funding request is already being processed. Check its status before starting another."},409);
 const id=await stableId("fund_",actor.id,key+"\n"+advertiserId);
 const created=await db.prepare("INSERT INTO advertiser_funding_requests(id,advertiser_id,amount_minor,phone,idempotency_key) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,advertiserId,amountMinor,phone,storedKey).run();
 const funding=await db.prepare("SELECT id,status,amount_minor AS amountMinor FROM advertiser_funding_requests WHERE id=? AND advertiser_id=?").bind(id,advertiserId).first();
 if(!funding)return reply({error:"Funding request idempotency conflict"},409);
 if(Number(created.meta?.changes||0)!==1)return reply({fundingRequestId:id,status:funding.status,replayed:true},202);
 let providerCallStarted=false,checkoutRequestId="",merchantRequestId="";
 try{
  await db.prepare("INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) VALUES(?,?,'mpesa',?,'funding_intent',?,'KES',?,'advertiser-funding-v1',CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING").bind("afe_intent_"+id,advertiserId,id,amountMinor,"advertiser-funding-intent:"+id).run();
  const {base,token}=await mpesaToken(env),now=new Date();
  const stamp=now.getUTCFullYear()+String(now.getUTCMonth()+1).padStart(2,"0")+String(now.getUTCDate()).padStart(2,"0")+String(now.getUTCHours()).padStart(2,"0")+String(now.getUTCMinutes()).padStart(2,"0")+String(now.getUTCSeconds()).padStart(2,"0");
  const password=btoa(env.MPESA_SHORTCODE!+env.MPESA_PASSKEY!+stamp);
  providerCallStarted=true;
  const response=await fetch(base+"/mpesa/stkpush/v1/processrequest",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({BusinessShortCode:env.MPESA_SHORTCODE,Password:password,Timestamp:stamp,TransactionType:"CustomerPayBillOnline",Amount:amountMinor/100,PartyA:phone,PartyB:env.MPESA_SHORTCODE,PhoneNumber:phone,CallBackURL:env.ADVERTISER_MPESA_CALLBACK_URL,AccountReference:id.slice(-12),TransactionDesc:"Blueski advertiser funding"})});
  const data:any=await response.json().catch(()=>null);
  checkoutRequestId=str(data?.CheckoutRequestID,160);merchantRequestId=str(data?.MerchantRequestID,160);
  if(!response.ok||!checkoutRequestId){
   const definitiveReject=response.status>=400&&response.status<500;
   const description=str(data?.errorMessage||data?.ResponseDescription||"Safaricom response did not provide a confirmed checkout request",300);
   const status=definitiveReject?"failed":"reconciliation_hold";
   await db.prepare("UPDATE advertiser_funding_requests SET status=?,merchant_request_id=?,checkout_request_id=?,result_description=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='initiated'").bind(status,merchantRequestId,checkoutRequestId||null,description,id).run();
   if(definitiveReject)await db.prepare("INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) VALUES(?,?,'mpesa',?,'funds_rejected',?,'KES',?,'advertiser-funding-v1',CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING").bind("afe_rejected_"+id,advertiserId,id,amountMinor,"advertiser-funding-rejected:"+id).run();
   return reply({error:definitiveReject?"Safaricom rejected the advertiser funding request. No payment was confirmed.":"The provider response is ambiguous. This request is held for reconciliation; do not retry or create another charge."},definitiveReject?502:202);
  }
  await db.prepare("UPDATE advertiser_funding_requests SET status='pending',merchant_request_id=?,checkout_request_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='initiated'").bind(merchantRequestId,checkoutRequestId,id).run();
  return reply({fundingRequestId:id,status:"pending",checkoutRequestId,message:"M-Pesa prompt sent. Funding is credited only after Safaricom query reconciliation and a balanced economic journal."},202);
 }catch(error){
  const status=providerCallStarted?"reconciliation_hold":"failed";
  await db.prepare("UPDATE advertiser_funding_requests SET status=?,merchant_request_id=?,checkout_request_id=?,result_description=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('initiated','pending')").bind(status,merchantRequestId,checkoutRequestId,str(error instanceof Error?error.message:"M-Pesa request failed",300),id).run();
  if(!providerCallStarted)await db.prepare("INSERT INTO advertiser_funding_events(id,advertiser_id,provider,provider_reference,event_type,amount_minor,currency,idempotency_key,policy_version,occurred_at) VALUES(?,?,'mpesa',?,'funds_rejected',?,'KES',?,'advertiser-funding-v1',CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING").bind("afe_rejected_"+id,advertiserId,id,amountMinor,"advertiser-funding-rejected:"+id).run();
  return reply({error:providerCallStarted?"M-Pesa request may have reached Safaricom; funding is held for reconciliation and no duplicate request will be sent.":"Advertiser funding could not be started. No M-Pesa request was sent."},503);
 }
}
