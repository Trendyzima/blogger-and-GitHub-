type Actor={id:string};
type Db=any;

function reply(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}})}
function text(value:unknown,_max:number){return typeof value==="string"?value.trim():""}
function integer(value:unknown){return typeof value==="number"&&Number.isSafeInteger(value)?value:NaN}
async function stableId(prefix:string,ownerId:string,key:string){
 const bytes=new TextEncoder().encode(ownerId+"\n"+key);
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return prefix+Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
}
function validDate(value:string){return !value||(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)&&Number.isFinite(Date.parse(value)))}
async function pricingSchemaReady(db:Db){
 const row=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ad_campaign_pricing'").first();
 return !!row;
}
function validTargeting(value:unknown){
 if(value===undefined||value===null)return "{}";
 if(typeof value!=="object"||Array.isArray(value))return null;
 const raw=JSON.stringify(value);
 return raw.length<=4000?raw:null;
}

/** Advertiser onboarding, campaign/creative management and moderation.
 * Billing preview is informational only; this module does not debit funds or settle creator revenue.
 */
export async function handleAdvertisingRequest(request:Request,db:Db,actor:Actor,moderator=false):Promise<Response|null>{
 const url=new URL(request.url),path=url.pathname,method=request.method;
 const requiredTables=["advertiser_accounts","ad_campaigns","ad_creatives","advertising_moderation_events"];
 const schema=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?,?,?)").bind(...requiredTables).all();
 const present=new Set((schema.results||[]).map((row:any)=>String(row.name)));
 if(requiredTables.some(name=>!present.has(name)))return reply({error:"Advertising setup is not provisioned yet",code:"advertising_schema_unavailable"},503);
 if(path==="/api/advertising/review/queue"){
  if(method!=="GET")return reply({error:"Method not allowed"},405);
  if(!moderator)return reply({error:"Moderator access required"},403);
   if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
  const [advertisers,campaigns,creatives]=await Promise.all([
   db.prepare("SELECT id,legal_name AS legalName,display_name AS displayName,region_code AS regionCode,currency,created_at AS createdAt FROM advertiser_accounts WHERE status='pending_review' ORDER BY created_at ASC LIMIT 50").all(),
   db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.name,c.objective,c.billing_model AS billingModel,c.currency,c.total_budget_minor AS totalBudgetMinor,c.daily_budget_minor AS dailyBudgetMinor,p.unit_rate_minor AS unitRateMinor,c.created_at AS createdAt,a.display_name AS advertiserName FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.status='pending_review' ORDER BY c.created_at ASC LIMIT 50").all(),
   db.prepare("SELECT cr.id,cr.campaign_id AS campaignId,cr.format,cr.headline,cr.body_text AS bodyText,cr.media_source AS mediaSource,cr.media_reference AS mediaReference,cr.created_at AS createdAt,c.name AS campaignName,a.display_name AS advertiserName FROM ad_creatives cr JOIN ad_campaigns c ON c.id=cr.campaign_id JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE cr.status='pending_review' ORDER BY cr.created_at ASC LIMIT 50").all()
  ]);
  return reply({advertisers:advertisers.results||[],campaigns:campaigns.results||[],creatives:creatives.results||[]});
 }
 if(path==="/api/advertising/advertisers"){
  if(method==="GET"){
   const rows=await db.prepare("SELECT id,legal_name AS legalName,display_name AS displayName,region_code AS regionCode,currency,status,verified_at AS verifiedAt,created_at AS createdAt FROM advertiser_accounts WHERE owner_id=? ORDER BY created_at DESC LIMIT 20").bind(actor.id).all();
   return reply({advertisers:rows.results||[]});
  }
  if(method!=="POST")return reply({error:"Method not allowed"},405);
  const key=text(request.headers.get("Idempotency-Key"),128);
  if(key.length<16||key.length>128)return reply({error:"A 16–128 character Idempotency-Key is required"},400);
  let body:any;try{body=await request.json()}catch{return reply({error:"Invalid JSON body"},400)}
  const legalName=text(body?.legalName,180),displayName=text(body?.displayName,80);
  const regionCode=text(body?.regionCode||"KE",2).toUpperCase(),currency=text(body?.currency||"KES",3).toUpperCase();
  if(legalName.length<2||legalName.length>180||displayName.length<2||displayName.length>80)return reply({error:"Legal name must be 2–180 characters and display name 2–80 characters"},400);
  if(regionCode.length!==2||currency.length!==3||!/^[A-Z]{2}$/.test(regionCode)||!["KES","USD"].includes(currency))return reply({error:"Supported regions require a two-letter code and currency must be KES or USD"},400);
  const id=await stableId("adv_",actor.id,key);
  const existing=await db.prepare("SELECT id,owner_id,legal_name,display_name,region_code,currency,status,verified_at FROM advertiser_accounts WHERE id=?").bind(id).first();
  if(existing){
   if(existing.owner_id!==actor.id)return reply({error:"Idempotency key conflict"},409);
   return reply({advertiser:existing,replayed:true},200);
  }
  const created=await db.prepare("INSERT INTO advertiser_accounts(id,owner_id,legal_name,display_name,region_code,currency,status) VALUES(?,?,?,?,?,?, 'pending_review') ON CONFLICT(id) DO NOTHING").bind(id,actor.id,legalName,displayName,regionCode,currency).run();
  const advertiser=await db.prepare("SELECT id,legal_name AS legalName,display_name AS displayName,region_code AS regionCode,currency,status,verified_at AS verifiedAt,created_at AS createdAt FROM advertiser_accounts WHERE id=? AND owner_id=?").bind(id,actor.id).first();
  if(!advertiser)return reply({error:"Idempotency key conflict"},409);
  if(advertiser.status==="pending_review")await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM advertising_moderation_events WHERE target_type='advertiser' AND target_id=? AND action='submitted') ON CONFLICT(id) DO NOTHING").bind("mod_"+id,"advertiser",id,actor.id,"submitted","advertiser_registration_submitted","ads-policy-v1",id).run();
  return reply({advertiser,replayed:Number(created.meta?.changes||0)!==1},Number(created.meta?.changes||0)===1?201:200);
 }
 if(path==="/api/advertising/campaigns"){
   if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned",code:"campaign_pricing_schema_unavailable"},503);
   if(method==="GET"){
    const advertiserId=text(url.searchParams.get("advertiserId"),128);
    if(!advertiserId)return reply({error:"advertiserId is required"},400);
    const owned=await db.prepare("SELECT id,currency,status FROM advertiser_accounts WHERE id=? AND owner_id=?").bind(advertiserId,actor.id).first();
    if(!owned)return reply({error:"Advertiser account not found"},404);
    const rows=await db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.name,c.objective,c.billing_model AS billingModel,c.currency,c.total_budget_minor AS totalBudgetMinor,c.daily_budget_minor AS dailyBudgetMinor,p.unit_rate_minor AS unitRateMinor,c.status,c.starts_at AS startsAt,c.ends_at AS endsAt,c.targeting_json AS targeting,c.created_at AS createdAt,c.updated_at AS updatedAt FROM ad_campaigns c LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.advertiser_id=? ORDER BY c.created_at DESC LIMIT 100").bind(advertiserId).all();
    return reply({campaigns:rows.results||[]});
   }
   if(method!=="POST")return reply({error:"Method not allowed"},405);
   const key=text(request.headers.get("Idempotency-Key"),128);
   if(key.length<16||key.length>128)return reply({error:"A 16–128 character Idempotency-Key is required"},400);
   let body:any;try{body=await request.json()}catch{return reply({error:"Invalid JSON body"},400)}
   const advertiserId=text(body?.advertiserId,128),name=text(body?.name,120);
   const objective=text(body?.objective,32),billingModel=text(body?.billingModel,8);
   const total=integer(body?.totalBudgetMinor),daily=integer(body?.dailyBudgetMinor),unitRate=integer(body?.unitRateMinor);
   const startsAt=text(body?.startsAt,40),endsAt=text(body?.endsAt,40);
   const targeting=validTargeting(body?.targeting);
   if(!advertiserId||name.length<2||name.length>120||!["reach","video_views","traffic","engagement"].includes(objective)||!["CPM","CPV","CPC"].includes(billingModel))return reply({error:"Advertiser, campaign name, objective and billing model are required and must be supported"},400);
   if(!Number.isSafeInteger(total)||!Number.isSafeInteger(daily)||total<=0||daily<=0||daily>total||total>1000000000000)return reply({error:"Budgets must be positive safe integer minor-unit amounts and daily budget cannot exceed total budget"},400);
   if(!Number.isSafeInteger(unitRate)||unitRate<=0||unitRate>1000000000)return reply({error:"unitRateMinor must be a positive integer minor-unit price no greater than 1,000,000,000"},400);
   if(!validDate(startsAt)||!validDate(endsAt)||(startsAt&&endsAt&&Date.parse(startsAt)>=Date.parse(endsAt)))return reply({error:"Campaign dates must be valid ISO timestamps with start before end"},400);
   if(targeting===null)return reply({error:"Targeting must be a JSON object no larger than 4 KB"},400);
   const advertiser=await db.prepare("SELECT id,currency,status FROM advertiser_accounts WHERE id=? AND owner_id=?").bind(advertiserId,actor.id).first();
   if(!advertiser)return reply({error:"Advertiser account not found"},404);
   if(["restricted","suspended","rejected"].includes(String(advertiser.status)))return reply({error:"This advertiser account cannot create campaigns"},403);
   const id=await stableId("camp_",actor.id,key+"\n"+advertiserId);
   const existing=await db.prepare("SELECT id,advertiser_id FROM ad_campaigns WHERE id=?").bind(id).first();
   if(existing){
    if(existing.advertiser_id!==advertiserId)return reply({error:"Idempotency key conflict"},409);
    const campaign=await db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.name,c.objective,c.billing_model AS billingModel,c.currency,c.total_budget_minor AS totalBudgetMinor,c.daily_budget_minor AS dailyBudgetMinor,p.unit_rate_minor AS unitRateMinor,c.status,c.starts_at AS startsAt,c.ends_at AS endsAt,c.targeting_json AS targeting,c.created_at AS createdAt,c.updated_at AS updatedAt FROM ad_campaigns c LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=?").bind(id).first();
    if(!campaign||!Number(campaign.unitRateMinor))return reply({error:"Existing campaign has no valid pricing"},409);
    return reply({campaign,replayed:true});
   }
   let created:any;
   try{
    const results=await db.batch([
     db.prepare("INSERT INTO ad_campaigns(id,advertiser_id,name,objective,billing_model,currency,total_budget_minor,daily_budget_minor,status,starts_at,ends_at,targeting_json) VALUES(?,?,?,?,?,?,?,?,'draft',?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,advertiserId,name,objective,billingModel,advertiser.currency,total,daily,startsAt||null,endsAt||null,targeting),
     db.prepare("INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES(?,?) ON CONFLICT(campaign_id) DO NOTHING").bind(id,unitRate)
    ]);
    created=results?.[0];
   }catch{return reply({error:"Campaign and pricing could not be created atomically"},409);}
   const campaign=await db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.name,c.objective,c.billing_model AS billingModel,c.currency,c.total_budget_minor AS totalBudgetMinor,c.daily_budget_minor AS dailyBudgetMinor,p.unit_rate_minor AS unitRateMinor,c.status,c.starts_at AS startsAt,c.ends_at AS endsAt,c.targeting_json AS targeting,c.created_at AS createdAt,c.updated_at AS updatedAt FROM ad_campaigns c LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=?").bind(id).first();
   if(!campaign||campaign.advertiserId!==advertiserId||!Number(campaign.unitRateMinor))return reply({error:"Campaign pricing was not persisted"},409);
   return reply({campaign,replayed:Number(created?.meta?.changes||0)!==1},Number(created?.meta?.changes||0)===1?201:200);
  }
  const campaignPricingMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/pricing$/);
  if(campaignPricingMatch){
   if(method!=="PATCH")return reply({error:"Method not allowed"},405);
   if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
   let body:any;try{body=await request.json()}catch{return reply({error:"Invalid JSON body"},400)}
   const unitRate=integer(body?.unitRateMinor);
   if(!Number.isSafeInteger(unitRate)||unitRate<=0||unitRate>1000000000)return reply({error:"unitRateMinor must be a positive integer minor-unit price no greater than 1,000,000,000"},400);
   const campaign=await db.prepare("SELECT id,status FROM ad_campaigns WHERE id=? AND advertiser_id IN (SELECT id FROM advertiser_accounts WHERE owner_id=?)").bind(campaignPricingMatch[1],actor.id).first();
   if(!campaign)return reply({error:"Campaign not found"},404);
   if(!["draft","rejected"].includes(String(campaign.status)))return reply({error:"Campaign pricing is locked after submission"},409);
   try{
    await db.prepare("INSERT INTO ad_campaign_pricing(campaign_id,unit_rate_minor) VALUES(?,?) ON CONFLICT(campaign_id) DO UPDATE SET unit_rate_minor=excluded.unit_rate_minor,updated_at=CURRENT_TIMESTAMP").bind(campaign.id,unitRate).run();
   }catch{return reply({error:"Campaign pricing could not be updated"},409);}
   return reply({campaignId:campaign.id,unitRateMinor:unitRate,pricingLocked:false});
  }
  const creativesMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/creatives$/);
 if(creativesMatch){
  const campaignId=creativesMatch[1];
  const campaign=await db.prepare("SELECT c.id,c.status,a.id AS advertiserId,a.status AS advertiserStatus FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE c.id=? AND a.owner_id=?").bind(campaignId,actor.id).first();
  if(!campaign)return reply({error:"Campaign not found"},404);
  if(method==="GET"){
   const rows=await db.prepare("SELECT id,campaign_id AS campaignId,format,headline,body_text AS bodyText,media_source AS mediaSource,media_reference AS mediaReference,landing_url AS landingUrl,status,created_at AS createdAt FROM ad_creatives WHERE campaign_id=? ORDER BY created_at DESC LIMIT 100").bind(campaignId).all();
   return reply({creatives:rows.results||[]});
  }
  if(method!=="POST")return reply({error:"Method not allowed"},405);
  if(["rejected","ended"].includes(String(campaign.status)))return reply({error:"This campaign cannot accept new creatives"},409);
  if(["restricted","suspended","rejected"].includes(String(campaign.advertiserStatus)))return reply({error:"This advertiser account cannot submit creatives"},403);
  const key=text(request.headers.get("Idempotency-Key"),128);
  if(key.length<16||key.length>128)return reply({error:"A 16–128 character Idempotency-Key is required"},400);
  let body:any;try{body=await request.json()}catch{return reply({error:"Invalid JSON body"},400)}
  const format=text(body?.format,16),headline=text(body?.headline,120),bodyText=text(body?.bodyText,5000);
  const assetId=text(body?.mediaAssetId,128),landingUrl=text(body?.landingUrl,2048);
  if(!["text","image","video"].includes(format)||headline.length<2||headline.length>120||bodyText.length>5000)return reply({error:"Creative format, headline or body text is invalid"},400);
  if(format==="text"&&!bodyText)return reply({error:"Text creatives require body text"},400);
  let mediaSource="advertiser_upload",mediaReference="";
  if(format==="image"||format==="video"){
   if(!assetId)return reply({error:"Image and video creatives require a verified Blogger media asset"},400);
   const asset=await db.prepare("SELECT ma.id,ma.mime_type FROM media_assets ma JOIN connected_blogs cb ON cb.blog_id=ma.blog_id AND cb.user_id=ma.owner_id JOIN blogger_media_sources bms ON bms.owner_id=ma.owner_id AND bms.blog_id=ma.blog_id AND bms.media_asset_id=ma.id AND bms.source_status='active' JOIN blogger_public_posts bp ON bp.owner_id=bms.owner_id AND bp.blog_id=bms.blog_id AND bp.blogger_post_id=bms.blogger_post_id LEFT JOIN member_profile_controls pc ON pc.user_id=ma.owner_id WHERE ma.id=? AND ma.owner_id=? AND upper(cb.role) IN ('ADMIN','AUTHOR') AND COALESCE(pc.is_private,0)=0 LIMIT 1").bind(assetId,actor.id).first();
   const mime=String(asset?.mime_type||"").toLowerCase();
   if(!asset||(format==="image"&&!mime.startsWith("image/"))||(format==="video"&&!mime.startsWith("video/")))return reply({error:"Creative media must be a public, verified asset owned by your connected Blogger account and match the selected format"},403);
   mediaSource="blogger_owned";mediaReference=assetId;
  }
  if(landingUrl){
   try{const parsed=new URL(landingUrl);if(parsed.protocol!=="https:"||parsed.username||parsed.password||!parsed.hostname.includes("."))throw Error();}catch{return reply({error:"Landing URL must be a valid HTTPS URL"},400)}
  }
  const id=await stableId("creative_",actor.id,key+"\n"+campaignId);
  const existing=await db.prepare("SELECT id,campaign_id FROM ad_creatives WHERE id=?").bind(id).first();
  if(existing){
   if(existing.campaign_id!==campaignId)return reply({error:"Idempotency key conflict"},409);
   const creative=await db.prepare("SELECT id,campaign_id AS campaignId,format,headline,body_text AS bodyText,media_source AS mediaSource,media_reference AS mediaReference,landing_url AS landingUrl,status,created_at AS createdAt FROM ad_creatives WHERE id=?").bind(id).first();
   return reply({creative,replayed:true});
  }
  const created=await db.prepare("INSERT INTO ad_creatives(id,campaign_id,format,headline,body_text,media_source,media_reference,landing_url,status) VALUES(?,?,?,?,?,?,?,?,'pending_review') ON CONFLICT(id) DO NOTHING").bind(id,campaignId,format,headline,bodyText,mediaSource,mediaReference,landingUrl||null).run();
  const creative=await db.prepare("SELECT id,campaign_id AS campaignId,format,headline,body_text AS bodyText,media_source AS mediaSource,media_reference AS mediaReference,landing_url AS landingUrl,status,created_at AS createdAt FROM ad_creatives WHERE id=? AND campaign_id=?").bind(id,campaignId).first();
  if(!creative)return reply({error:"Idempotency key conflict"},409);
  if(Number(created.meta?.changes||0)===1)await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind("mod_"+id,"creative",id,actor.id,"submitted","advertiser_creative_submitted","ads-policy-v1").run();
  return reply({creative,replayed:Number(created.meta?.changes||0)!==1},Number(created.meta?.changes||0)===1?201:200);
 }
 const reviewMatch=path.match(/^\/api\/advertising\/(advertisers|campaigns|creatives)\/([A-Za-z0-9_-]+)\/review$/);
 if(reviewMatch&&method==="POST"){
  if(!moderator)return reply({error:"Moderator access required"},403);
  let body:any;try{body=await request.json()}catch{return reply({error:"Invalid JSON body"},400)}
  const targetType=reviewMatch[1],id=reviewMatch[2],action=text(body?.action,16);
  const reasonCode=text(body?.reasonCode,80),evidenceReference=text(body?.evidenceReference,512),policyVersion=text(body?.policyVersion,64);
  if(!["approve","reject"].includes(action)||!/^[-a-zA-Z0-9_:]{3,80}$/.test(reasonCode))return reply({error:"A supported review action and reason code are required"},400);
  if(action==="approve"&&(!evidenceReference||policyVersion.length<2))return reply({error:"Approval requires an evidence reference and policy version"},400);
  if(targetType==="advertisers"){
   const row=await db.prepare("SELECT id,status FROM advertiser_accounts WHERE id=?").bind(id).first();
   if(!row)return reply({error:"Advertiser account not found"},404);
   if(row.status!=="pending_review")return reply({error:"Advertiser is not awaiting review"},409);
   const status=action==="approve"?"active":"rejected";
   const changed=await db.prepare("UPDATE advertiser_accounts SET status=?,verified_at=?,verification_policy_version=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending_review'").bind(status,action==="approve"?new Date().toISOString():null,action==="approve"?policyVersion:"",id).run();
   if(Number(changed.meta?.changes||0)!==1)return reply({error:"Advertiser review changed concurrently"},409);
   await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version,evidence_reference) VALUES(?,?,?,?,?,?,?,?)").bind("mod_"+crypto.randomUUID(),"advertiser",id,actor.id,action==="approve"?"approved":"rejected",reasonCode,policyVersion||"ads-review-v1",evidenceReference).run();
   return reply({reviewed:true,status});
  }
  if(targetType==="campaigns"){
   if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
   const row=await db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.status,c.total_budget_minor AS totalBudgetMinor,c.currency,p.unit_rate_minor AS unitRateMinor,a.status AS advertiserStatus FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=?").bind(id).first();
   if(!row)return reply({error:"Campaign not found"},404);
   if(row.status!=="pending_review")return reply({error:"Campaign is not awaiting review"},409);
   if(action==="approve"&&(!Number.isSafeInteger(Number(row.unitRateMinor))||Number(row.unitRateMinor)<=0))return reply({error:"Campaign pricing must be set before approval"},409);
   if(action==="approve"&&row.advertiserStatus!=="active")return reply({error:"Advertiser verification must complete before campaign approval"},409);
   const status=action==="approve"?"approved":"rejected";
   const eventId="mod_"+crypto.randomUUID();
   if(action==="approve"){
    const budgetSchema=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ad_campaign_budget_reservations'").first();
    if(!budgetSchema)return reply({error:"Campaign budget reservation schema is not provisioned",code:"campaign_budget_schema_unavailable"},503);
    try{
     await db.batch([
      db.prepare("UPDATE ad_campaigns SET status='approved',reviewed_by=?,reviewed_at=?,policy_version=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending_review'").bind(actor.id,new Date().toISOString(),policyVersion||"ads-review-v1",id),
      db.prepare("INSERT INTO ad_campaign_budget_reservations(id,campaign_id,advertiser_id,amount_minor,currency,idempotency_key) VALUES(?,?,?,?,?,?)").bind("budget_"+id,id,row.advertiserId,Number(row.totalBudgetMinor),row.currency,"campaign-budget-reservation:"+id),
      db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version,evidence_reference) VALUES(?,?,?,?,?,?,?,?)").bind(eventId,"campaign",id,actor.id,"approved",reasonCode,policyVersion||"ads-review-v1",evidenceReference)
     ]);
    }catch{return reply({error:"Campaign approval could not reserve its full budget from verified, unreserved advertiser funds",code:"campaign_budget_reservation_failed"},409);}
    return reply({reviewed:true,status,budgetReservedMinor:Number(row.totalBudgetMinor),currency:row.currency});
   }
   const changed=await db.prepare("UPDATE ad_campaigns SET status='rejected',reviewed_by=?,reviewed_at=?,policy_version=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending_review'").bind(actor.id,new Date().toISOString(),policyVersion||"ads-review-v1",id).run();
   if(Number(changed.meta?.changes||0)!==1)return reply({error:"Campaign review changed concurrently"},409);
   await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version,evidence_reference) VALUES(?,?,?,?,?,?,?,?)").bind(eventId,"campaign",id,actor.id,"rejected",reasonCode,policyVersion||"ads-review-v1",evidenceReference).run();
   return reply({reviewed:true,status});
  }
  const row=await db.prepare("SELECT cr.id,cr.status,c.status AS campaignStatus,a.status AS advertiserStatus FROM ad_creatives cr JOIN ad_campaigns c ON c.id=cr.campaign_id JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE cr.id=?").bind(id).first();
  if(!row)return reply({error:"Creative not found"},404);
  if(row.status!=="pending_review")return reply({error:"Creative is not awaiting review"},409);
  if(action==="approve"&&(row.advertiserStatus!=="active"||row.campaignStatus!=="approved"))return reply({error:"Advertiser and campaign must be approved before creative approval"},409);
  const status=action==="approve"?"approved":"rejected";
  const changed=await db.prepare("UPDATE ad_creatives SET status=?,reviewed_by=?,reviewed_at=?,policy_version=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending_review'").bind(status,actor.id,new Date().toISOString(),policyVersion||"ads-review-v1",id).run();
  if(Number(changed.meta?.changes||0)!==1)return reply({error:"Creative review changed concurrently"},409);
  await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version,evidence_reference) VALUES(?,?,?,?,?,?,?,?)").bind("mod_"+crypto.randomUUID(),"creative",id,actor.id,action==="approve"?"approved":"rejected",reasonCode,policyVersion||"ads-review-v1",evidenceReference).run();
  return reply({reviewed:true,status});
 }
 const campaignBudgetMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/budget$/);
 if(campaignBudgetMatch&&method==="GET"){
  if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
  const id=campaignBudgetMatch[1];
  const campaign=await db.prepare("SELECT c.id,c.advertiser_id AS advertiserId,c.total_budget_minor AS totalBudgetMinor,c.currency,c.status,p.unit_rate_minor AS unitRateMinor FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=? AND a.owner_id=?").bind(id,actor.id).first();
  if(!campaign)return reply({error:"Campaign not found"},404);
  const ready=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ad_campaign_budget_reservations'").first();
  if(!ready)return reply({error:"Campaign budget reservation schema is not provisioned"},503);
  const [reservation,funds,reserved]=await Promise.all([
   db.prepare("SELECT id,status,amount_minor AS amountMinor,currency,release_reason AS releaseReason,released_at AS releasedAt FROM ad_campaign_budget_reservations WHERE campaign_id=?").bind(id).first(),
   db.prepare("SELECT COALESCE(SUM(CASE WHEN j.status='posted' THEN l.credit_minor-l.debit_minor ELSE 0 END),0) AS balanceMinor FROM creator_economic_accounts a LEFT JOIN creator_economic_journal_lines l ON l.account_id=a.id LEFT JOIN creator_economic_journals j ON j.id=l.journal_id WHERE a.owner_type='advertiser' AND a.owner_id=? AND a.account_code='advertiser_funds_liability' AND a.currency=?").bind(campaign.advertiserId,campaign.currency).first(),
   db.prepare("SELECT COALESCE(SUM(amount_minor),0) AS reservedMinor FROM ad_campaign_budget_reservations WHERE advertiser_id=? AND currency=? AND status='reserved'").bind(campaign.advertiserId,campaign.currency).first()
  ]);
  const balanceMinor=Number(funds?.balanceMinor||0),reservedMinor=Number(reserved?.reservedMinor||0);
  return reply({campaignId:id,currency:campaign.currency,totalBudgetMinor:Number(campaign.totalBudgetMinor),unitRateMinor:Number(campaign.unitRateMinor||0),reservationStatus:reservation?.status||"not_reserved",campaignReservedMinor:reservation?.status==="reserved"?Number(reservation.amountMinor):0,verifiedFundsMinor:balanceMinor,allCampaignsReservedMinor:reservedMinor,availableUnreservedMinor:balanceMinor-reservedMinor});
 }
 const billingPreviewMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/billing-preview$/);
 if(billingPreviewMatch&&method==="GET"){
  if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
  const id=billingPreviewMatch[1],from=text(url.searchParams.get("from"),40),to=text(url.searchParams.get("to"),40);
  if(!from||!to||!validDate(from)||!validDate(to))return reply({error:"Valid ISO from and to timestamps are required"},400);
  const fromMs=Date.parse(from),toMs=Date.parse(to),now=Date.now();
  if(!Number.isFinite(fromMs)||!Number.isFinite(toMs)||fromMs>=toMs||toMs>now||toMs-fromMs>31*24*60*60*1000)return reply({error:"Billing preview period must be past, ordered and no longer than 31 days"},400);
  const campaign=await db.prepare("SELECT c.id,c.billing_model AS billingModel,c.currency,c.total_budget_minor AS totalBudgetMinor,p.unit_rate_minor AS unitRateMinor FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=? AND a.owner_id=?").bind(id,actor.id).first();
  if(!campaign)return reply({error:"Campaign not found"},404);
  if(!Number.isSafeInteger(Number(campaign.unitRateMinor))||Number(campaign.unitRateMinor)<=0)return reply({error:"Campaign pricing is not configured"},409);
  const deliveryTables=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ad_delivery_events','ad_delivery_decisions')").all();
  const present=new Set((deliveryTables.results||[]).map((x:any)=>String(x.name)));
  if(!present.has("ad_delivery_events")||!present.has("ad_delivery_decisions"))return reply({error:"Verified delivery measurement schema is not provisioned"},503);
  const counts=await db.prepare("SELECT SUM(CASE WHEN e.event_type='impression' THEN 1 ELSE 0 END) AS impressions,SUM(CASE WHEN e.event_type='view' THEN 1 ELSE 0 END) AS views,SUM(CASE WHEN e.event_type='click' THEN 1 ELSE 0 END) AS clicks FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.campaign_id=? AND d.decision='qualified' AND e.occurred_at>=? AND e.occurred_at<?").bind(id,new Date(fromMs).toISOString(),new Date(toMs).toISOString()).first();
  const impressions=Number(counts?.impressions||0),views=Number(counts?.views||0),clicks=Number(counts?.clicks||0),rate=Number(campaign.unitRateMinor);
  if(![impressions,views,clicks].every(Number.isSafeInteger))return reply({error:"Qualified event counts exceed safe billing limits"},409);
  const model=String(campaign.billingModel),billableType=model==="CPM"?"impression":model==="CPV"?"view":"click",billableCount=model==="CPM"?impressions:model==="CPV"?views:clicks;
  const chargeBig=model==="CPM"?(BigInt(impressions)*BigInt(rate))/1000n:BigInt(billableCount)*BigInt(rate);
  if(chargeBig>BigInt(Number.MAX_SAFE_INTEGER))return reply({error:"Estimated charge exceeds safe integer limits"},409);
  const grossChargeMinor=Number(chargeBig),budgetMinor=Number(campaign.totalBudgetMinor);
  return reply({campaignId:id,currency:campaign.currency,billingModel:model,unitRateMinor:rate,period:{from:new Date(fromMs).toISOString(),to:new Date(toMs).toISOString()},qualifiedEvents:{impressions,views,clicks},billableEventType:billableType,billableEventCount:billableCount,grossChargeMinor,budgetMinor,estimatedBudgetOverrun:grossChargeMinor>budgetMinor,estimateOnly:true,billable:false,statementCreated:false,reconciliationStatus:"estimate_only",creatorRevenueMinor:null});
 }
 const campaignControl=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/(pause|resume|end)$/);
 if(campaignControl&&method==="POST"){
  const id=campaignControl[1],action=campaignControl[2];
  const campaign=await db.prepare("SELECT c.id,c.status,c.advertiser_id AS advertiserId FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE c.id=? AND a.owner_id=?").bind(id,actor.id).first();
  if(!campaign)return reply({error:"Campaign not found"},404);
  const ready=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ad_campaign_budget_reservations'").first();
  if(!ready)return reply({error:"Campaign budget reservation schema is not provisioned"},503);
  const reservation=await db.prepare("SELECT id,status FROM ad_campaign_budget_reservations WHERE campaign_id=? AND advertiser_id=?").bind(id,campaign.advertiserId).first();
  if(!reservation)return reply({error:"Campaign has no verified-funds budget reservation"},409);
  const now=new Date().toISOString();
  if(action==="pause"){
   if(campaign.status!=="approved"||reservation.status!=="reserved")return reply({error:"Only an approved, funded campaign can be paused"},409);
   await db.batch([
    db.prepare("UPDATE ad_campaigns SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='approved'").bind(id),
    db.prepare("UPDATE ad_campaign_budget_reservations SET status='released',release_reason='campaign_paused',released_at=?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='reserved'").bind(now,id),
    db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) VALUES(?, 'campaign', ?, ?, 'paused', 'owner_paused_campaign', 'ads-owner-controls-v1')").bind("mod_"+crypto.randomUUID(),id,actor.id)
   ]);
   return reply({campaignId:id,status:"paused",budgetReservation:"released"});
  }
  if(action==="resume"){
   if(campaign.status!=="paused"||reservation.status!=="released")return reply({error:"Only a paused campaign with a released reservation can be resumed"},409);
   try{
    await db.batch([
     db.prepare("UPDATE ad_campaigns SET status='approved',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='paused'").bind(id),
     db.prepare("UPDATE ad_campaign_budget_reservations SET status='reserved',release_reason='',released_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='released'").bind(id),
     db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) VALUES(?, 'campaign', ?, ?, 'resumed', 'owner_resumed_campaign', 'ads-owner-controls-v1')").bind("mod_"+crypto.randomUUID(),id,actor.id)
    ]);
   }catch{return reply({error:"Campaign cannot resume because its full budget is no longer available"},409);}
   return reply({campaignId:id,status:"approved",budgetReservation:"reserved"});
  }
  if(!["approved","paused"].includes(String(campaign.status)))return reply({error:"Only approved or paused campaigns can be ended"},409);
  const statements=[db.prepare("UPDATE ad_campaigns SET status='ended',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('approved','paused')").bind(id)];
  if(reservation.status==="reserved")statements.push(db.prepare("UPDATE ad_campaign_budget_reservations SET status='released',release_reason='campaign_ended',released_at=?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='reserved'").bind(now,id));
  statements.push(db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) VALUES(?, 'campaign', ?, ?, 'removed', 'owner_ended_campaign', 'ads-owner-controls-v1')").bind("mod_"+crypto.randomUUID(),id,actor.id));
  await db.batch(statements);
  return reply({campaignId:id,status:"ended",budgetReservation:"released"});
 }
 const campaignMatch=path.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/submit$/);
 if(campaignMatch&&method==="POST"){
  if(!await pricingSchemaReady(db))return reply({error:"Campaign pricing schema is not provisioned"},503);
  const id=campaignMatch[1];
  const owned=await db.prepare("SELECT c.id,c.status,p.unit_rate_minor AS unitRateMinor FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id LEFT JOIN ad_campaign_pricing p ON p.campaign_id=c.id WHERE c.id=? AND a.owner_id=?").bind(id,actor.id).first();
  if(!owned)return reply({error:"Campaign not found"},404);
  if(owned.status==="pending_review")return reply({submitted:true,status:"pending_review",replayed:true});
  if(owned.status!=="draft"&&owned.status!=="rejected")return reply({error:"Only draft or rejected campaigns can be submitted"},409);
  if(!Number.isSafeInteger(Number(owned.unitRateMinor))||Number(owned.unitRateMinor)<=0)return reply({error:"Set a positive campaign unit rate before submission"},409);
  const changed=await db.prepare("UPDATE ad_campaigns SET status='pending_review',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('draft','rejected')").bind(id).run();
  if(Number(changed.meta?.changes||0)!==1)return reply({error:"Campaign changed concurrently; reload and retry"},409);
  await db.prepare("INSERT INTO advertising_moderation_events(id,target_type,target_id,actor_id,action,reason_code,policy_version) VALUES(?,?,?,?,?,?,?)").bind("mod_"+crypto.randomUUID(),"campaign",id,actor.id,"submitted","advertiser_campaign_submitted","ads-policy-v1").run();
  return reply({submitted:true,status:"pending_review"});
 }
 return null;
}
