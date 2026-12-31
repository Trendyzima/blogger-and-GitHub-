type Actor={id:string};
type Env={AD_DELIVERY_ENABLED?:string;AD_DELIVERY_HMAC_KEYS?:string;AD_DELIVERY_ACTIVE_KEY_ID?:string};
type Db=any;
type RateLimit=()=>Promise<boolean>;
type KeyRing={active:string;keys:Record<string,string>};

function reply(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}})}
function str(value:unknown,max:number){return typeof value==="string"?value.trim().slice(0,max):""}
function b64url(bytes:Uint8Array){let binary="";for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}
function unb64url(value:string){const base=value.replace(/-/g,"+").replace(/_/g,"/");const padded=base+"=".repeat((4-base.length%4)%4);const binary=atob(padded);return Uint8Array.from(binary,x=>x.charCodeAt(0))}
function hex(bytes:Uint8Array){return Array.from(bytes).map(x=>x.toString(16).padStart(2,"0")).join("")}
async function sha(value:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))}
async function mac(secret:string,value:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)))}
function equal(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
function keyRing(env:Env):KeyRing|null{
 try{
  const keys=JSON.parse(env.AD_DELIVERY_HMAC_KEYS||"{}");
  const active=env.AD_DELIVERY_ACTIVE_KEY_ID||"";
  if(!keys||typeof keys!=="object"||Array.isArray(keys)||!/^[A-Za-z0-9_-]{1,32}$/.test(active)||typeof keys[active]!=="string"||keys[active].length<32)return null;
  if(Object.values(keys).some(value=>typeof value!=="string"||value.length<32))return null;
  return {active,keys};
 }catch{return null}
}
async function viewerHash(secret:string,actorId:string,day:string){return hex(await mac(secret,"viewer:"+actorId+":"+day))}
async function makeToken(payload:any,secret:string){
 const encoded=b64url(new TextEncoder().encode(JSON.stringify(payload)));
 return encoded+"."+b64url(await mac(secret,encoded));
}
async function readToken(token:string,ring:KeyRing,actorId:string){
 const parts=token.split(".");
 if(parts.length!==2||parts[0].length>4096||parts[1].length>256)throw Error("Invalid delivery token");
 let payload:any;try{payload=JSON.parse(new TextDecoder().decode(unb64url(parts[0])))}catch{throw Error("Invalid delivery token")};
 const secret=ring.keys[String(payload?.kid||"")];
 if(!secret)throw Error("Unknown delivery signing key");
 const expected=b64url(await mac(secret,parts[0]));
 if(!equal(expected,parts[1]))throw Error("Invalid delivery token signature");
 const now=Date.now();
 if(payload.v!==1||!["impression","view","click"].includes(payload.eventType)||!Number.isSafeInteger(payload.issuedAt)||!Number.isSafeInteger(payload.expiresAt)||payload.expiresAt-payload.issuedAt>120000||payload.issuedAt>now+30000||payload.expiresAt<now)throw Error("Delivery token expired or invalid");
 if(!/^[A-Za-z0-9_-]{16,64}$/.test(String(payload.nonce||""))||!/^[0-9a-f]{64}$/.test(String(payload.viewerSessionHash||""))||!/^\d{4}-\d{2}-\d{2}$/.test(String(payload.viewerDay||"")))throw Error("Delivery token payload is invalid");
 const expectedViewer=await viewerHash(secret,actorId,payload.viewerDay);
 if(!equal(expectedViewer,payload.viewerSessionHash))throw Error("Delivery token belongs to another viewer session");
 return {payload,secret};
}
async function loadPlacement(db:Db,id:string){
 return await db.prepare("SELECT p.id AS placementId,p.campaign_id AS campaignId,p.creative_id AS creativeId,p.placement_kind AS placementKind,p.status AS placementStatus,c.status AS campaignStatus,c.starts_at AS startsAt,c.ends_at AS endsAt,a.id AS advertiserId,a.owner_id AS advertiserOwnerId,a.status AS advertiserStatus,cr.status AS creativeStatus,cr.format,cr.headline,cr.body_text AS bodyText,cr.landing_url AS landingUrl,cr.media_source AS mediaSource,ma.media_url AS mediaUrl,r.status AS reservationStatus FROM ad_placements p JOIN ad_campaigns c ON c.id=p.campaign_id JOIN advertiser_accounts a ON a.id=c.advertiser_id JOIN ad_creatives cr ON cr.id=p.creative_id LEFT JOIN media_assets ma ON ma.id=cr.media_reference AND ((cr.media_source='blogger_owned' AND ma.storage_provider='blogger') OR (cr.media_source='advertiser_upload' AND ma.owner_id=a.owner_id)) JOIN ad_campaign_budget_reservations r ON r.campaign_id=c.id AND r.advertiser_id=a.id WHERE p.id=?").bind(id).first();
}
async function loadCreatorAttribution(db:Db,contentKey:string){
 if(!contentKey)return null;
 try{
  return await db.prepare("SELECT mc.content_key AS contentKey,mc.owner_id AS creatorId FROM creator_monetization_content mc JOIN creator_monetization_settings ms ON ms.creator_id=mc.owner_id JOIN creator_program_enrollments pe ON pe.creator_id=mc.owner_id WHERE mc.content_key=? AND mc.eligibility_state IN ('eligible','active') AND mc.creator_enabled=1 AND mc.rights_attested_at IS NOT NULL AND mc.rights_verified_at IS NOT NULL AND mc.policy_reviewed_at IS NOT NULL AND ms.enabled=1 AND ms.ads_enabled=1 AND ms.terms_accepted_at IS NOT NULL AND length(trim(ms.terms_version))>0 AND pe.status='eligible' AND pe.age_verified=1 AND pe.identity_verified=1 AND pe.payee_verified=1 AND ((mc.source_type='blogger' AND EXISTS(SELECT 1 FROM blogger_public_posts b JOIN blogger_post_owners o ON o.post_key=b.post_key AND o.owner_id=b.owner_id JOIN connected_blogs cb ON cb.blog_id=b.blog_id AND cb.user_id=b.owner_id AND upper(cb.role) IN ('ADMIN','AUTHOR') LEFT JOIN member_profile_controls pc ON pc.user_id=b.owner_id WHERE b.post_key=mc.source_id AND b.owner_id=mc.owner_id AND COALESCE(pc.is_private,0)=0)) OR (mc.source_type='native' AND EXISTS(SELECT 1 FROM testagram_native_posts n LEFT JOIN member_profile_controls pc ON pc.user_id=n.owner_id WHERE n.post_key=mc.source_id AND n.owner_id=mc.owner_id AND n.status='published' AND COALESCE(pc.is_private,0)=0)))").bind(contentKey).first();
 }catch{return null;}
}
async function creatorAttributionStillValid(db:Db,payload:any){
 if(!payload.contentKey)return !payload.creatorId;
 const row=await loadCreatorAttribution(db,String(payload.contentKey));
 return !!row&&row.creatorId===payload.creatorId&&row.contentKey===payload.contentKey;
}
function campaignInWindow(row:any,at=Date.now()){
 const hasStart=!!row?.startsAt,hasEnd=!!row?.endsAt;
 const start=hasStart?Date.parse(String(row.startsAt)):NaN,end=hasEnd?Date.parse(String(row.endsAt)):NaN;
 if(hasStart&&!Number.isFinite(start)||hasEnd&&!Number.isFinite(end))return false;
 return (!hasStart||at>=start)&&(!hasEnd||at<=end);
}
async function schemaReady(db:Db){
 const rows=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ad_placements','ad_campaigns','ad_creatives','advertiser_accounts','ad_campaign_budget_reservations','ad_delivery_events','ad_delivery_decisions')").all();
 const names=new Set((rows.results||[]).map((x:any)=>String(x.name)));
 return ["ad_placements","ad_campaigns","ad_creatives","advertiser_accounts","ad_campaign_budget_reservations","ad_delivery_events","ad_delivery_decisions"].every(name=>names.has(name));
}
async function selectDeliverySlot(request:Request,db:Db,actor:Actor,env:Env,rateLimit?:RateLimit){
 if(request.method!=="GET")return reply({error:"Method not allowed"},405);
 if(env.AD_DELIVERY_ENABLED!=="true")return reply({error:"Ad delivery is not activated"},503);
 if(rateLimit&&await rateLimit())return reply({error:"Ad slot rate limit reached"},429);
 const ring=keyRing(env);if(!ring)return reply({error:"Ad delivery signing keys are not configured"},503);
 const url=new URL(request.url),kind=str(url.searchParams.get("kind"),24);
 if(!["feed","video","short_video"].includes(kind))return reply({error:"A supported placement kind is required"},400);
 const day=new Date().toISOString().slice(0,10),sessionHash=await viewerHash(ring.keys[ring.active],actor.id,day);
 const videoClause=kind==="feed"?"":" AND cr.format='video' AND ma.media_url IS NOT NULL";
 const row=await db.prepare("SELECT p.id AS placementId,p.placement_kind AS placementKind,c.id AS campaignId,cr.id AS creativeId,cr.format,cr.headline,cr.body_text AS bodyText,cr.landing_url AS landingUrl,ma.media_url AS mediaUrl FROM ad_placements p JOIN ad_campaigns c ON c.id=p.campaign_id JOIN advertiser_accounts a ON a.id=c.advertiser_id JOIN ad_creatives cr ON cr.id=p.creative_id LEFT JOIN media_assets ma ON ma.id=cr.media_reference AND ((cr.media_source='blogger_owned' AND ma.storage_provider='blogger') OR (cr.media_source='advertiser_upload' AND ma.owner_id=a.owner_id)) JOIN ad_campaign_budget_reservations r ON r.campaign_id=c.id AND r.advertiser_id=a.id WHERE p.placement_kind=? AND p.status='active' AND c.status='approved' AND a.status='active' AND cr.status='approved' AND r.status='reserved' AND a.owner_id<>? AND (c.starts_at IS NULL OR c.starts_at<=CURRENT_TIMESTAMP) AND (c.ends_at IS NULL OR c.ends_at>CURRENT_TIMESTAMP) AND NOT EXISTS(SELECT 1 FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.viewer_session_hash=? AND e.campaign_id=c.id AND e.event_type='impression' AND d.decision='qualified' AND e.received_at>=datetime('now','-10 minutes')) AND (SELECT COUNT(*) FROM ad_delivery_events recent JOIN ad_delivery_decisions decision ON decision.delivery_event_id=recent.id WHERE recent.viewer_session_hash=? AND recent.event_type='impression' AND decision.decision='qualified' AND recent.received_at>=datetime('now','-60 seconds'))<3"+videoClause+" ORDER BY RANDOM() LIMIT 1").bind(kind,actor.id,sessionHash,sessionHash).first();
 if(!row)return reply({ad:null,placementKind:kind,reason:"no_eligible_ad"});
 return reply({ad:{placement:{id:row.placementId,kind:row.placementKind},creative:{id:row.creativeId,format:row.format,headline:row.headline,bodyText:row.bodyText,mediaUrl:row.mediaUrl||null,landingUrl:row.landingUrl||null}}});
}
async function createPlacement(request:Request,db:Db,actor:Actor){
 const match=new URL(request.url).pathname.match(/^\/api\/advertising\/campaigns\/([A-Za-z0-9_-]+)\/placements$/);
 if(!match)return null;
 if(request.method==="GET"){
  const rows=await db.prepare("SELECT p.id,p.campaign_id AS campaignId,p.creative_id AS creativeId,p.placement_kind AS placementKind,p.status,p.created_at AS createdAt FROM ad_placements p JOIN ad_campaigns c ON c.id=p.campaign_id JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE c.id=? AND a.owner_id=? ORDER BY p.created_at DESC LIMIT 100").bind(match[1],actor.id).all();
  return reply({placements:rows.results||[]});
 }
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 let body:any;try{const raw=await request.text();if(raw.length>2048)return reply({error:"Placement request too large"},413);body=JSON.parse(raw)}catch{return reply({error:"Invalid JSON body"},400)}
 const campaignId=match[1],creativeId=str(body?.creativeId,128),kind=str(body?.placementKind,24);
 if(!creativeId||!["feed","short_video","video"].includes(kind))return reply({error:"Creative and supported placement kind are required"},400);
 const campaign=await db.prepare("SELECT c.id,c.status,a.status AS advertiserStatus FROM ad_campaigns c JOIN advertiser_accounts a ON a.id=c.advertiser_id WHERE c.id=? AND a.owner_id=?").bind(campaignId,actor.id).first();
 if(!campaign)return reply({error:"Campaign not found"},404);
 if(campaign.status!=="approved"||campaign.advertiserStatus!=="active")return reply({error:"Only approved campaigns owned by active advertisers can create placements"},409);
 const reservation=await db.prepare("SELECT status FROM ad_campaign_budget_reservations WHERE campaign_id=?").bind(campaignId).first();
 if(reservation?.status!=="reserved")return reply({error:"Campaign must have a reserved verified budget"},409);
 const creative=await db.prepare("SELECT id,status FROM ad_creatives WHERE id=? AND campaign_id=?").bind(creativeId,campaignId).first();
 if(!creative||creative.status!=="approved")return reply({error:"An approved campaign creative is required"},409);
 const existing=await db.prepare("SELECT id,status FROM ad_placements WHERE campaign_id=? AND creative_id=? AND placement_kind=?").bind(campaignId,creativeId,kind).first();
 if(existing)return reply({placement:existing,replayed:true});
 const key=request.headers.get("Idempotency-Key")||"";
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(key))return reply({error:"A valid Idempotency-Key is required"},400);
 const id="adp_"+await sha(actor.id+"\n"+key+"\n"+campaignId+"\n"+creativeId+"\n"+kind);
 try{await db.prepare("INSERT INTO ad_placements(id,campaign_id,creative_id,placement_kind,status) VALUES(?,?,?,?,'paused') ON CONFLICT(id) DO NOTHING").bind(id,campaignId,creativeId,kind).run();}
 catch(error){
  const duplicate=await db.prepare("SELECT id,status FROM ad_placements WHERE campaign_id=? AND creative_id=? AND placement_kind=?").bind(campaignId,creativeId,kind).first();
  if(duplicate)return reply({placement:duplicate,replayed:true});
  return reply({error:"Placement could not be created"},/unique|constraint/i.test(String(error))?409:503);
 }
 const placement=await db.prepare("SELECT id,campaign_id AS campaignId,creative_id AS creativeId,placement_kind AS placementKind,status FROM ad_placements WHERE id=?").bind(id).first();
 return reply({placement,replayed:false},201);
}
async function controlPlacement(request:Request,db:Db,actor:Actor,env:Env){
 const match=new URL(request.url).pathname.match(/^\/api\/advertising\/placements\/([A-Za-z0-9_-]+)\/(activate|pause|end)$/);
 if(!match)return null;
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 const id=match[1],action=match[2],row=await loadPlacement(db,id);
 if(!row||row.advertiserOwnerId!==actor.id)return reply({error:"Placement not found"},404);
 if(action==="activate"){
  if(env.AD_DELIVERY_ENABLED!=="true"||!keyRing(env))return reply({error:"Ad delivery activation is disabled or signing keys are not configured"},503);
  if(row.campaignStatus!=="approved"||row.creativeStatus!=="approved"||row.advertiserStatus!=="active"||row.reservationStatus!=="reserved")return reply({error:"Activation requires an active advertiser, approved assets and reserved campaign budget"},409);
  if(!campaignInWindow(row))return reply({error:"Campaign is outside its scheduled delivery window"},409);
  if(row.placementStatus!=="paused")return reply({error:"Only paused placements can be activated"},409);
  try{await db.prepare("UPDATE ad_placements SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='paused'").bind(id).run();}catch{return reply({error:"Placement activation was rejected by delivery safeguards"},409);}
  return reply({placementId:id,status:"active"});
 }
 if(action==="pause"){
  if(row.placementStatus!=="active")return reply({error:"Only active placements can be paused"},409);
  await db.prepare("UPDATE ad_placements SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'").bind(id).run();
  return reply({placementId:id,status:"paused"});
 }
 if(!["active","paused"].includes(String(row.placementStatus)))return reply({error:"Placement cannot be ended from its current state"},409);
 await db.prepare("UPDATE ad_placements SET status='ended',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('active','paused')").bind(id).run();
 return reply({placementId:id,status:"ended"});
}
async function issueToken(request:Request,db:Db,actor:Actor,env:Env,rateLimit?:RateLimit){
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 if(env.AD_DELIVERY_ENABLED!=="true")return reply({error:"Ad delivery is not activated"},503);
 if(rateLimit&&await rateLimit())return reply({error:"Ad delivery token rate limit reached"},429);
 const ring=keyRing(env);if(!ring)return reply({error:"Ad delivery signing keys are not configured"},503);
 let body:any;try{const raw=await request.text();if(raw.length>2048)return reply({error:"Delivery token request too large"},413);body=JSON.parse(raw)}catch{return reply({error:"Invalid JSON body"},400)}
 const placementId=str(body?.placementId,128),eventType=str(body?.eventType,16),contentKey=str(body?.contentKey,1024);
 if(!placementId||!["impression","view","click"].includes(eventType))return reply({error:"Placement and supported event type are required"},400);
 if(body?.contentKey!==undefined&&(!contentKey||contentKey.length>1024))return reply({error:"A valid creator content key is required"},400);
 const placement=await loadPlacement(db,placementId);
 if(!placement||placement.placementStatus!=="active"||placement.campaignStatus!=="approved"||placement.creativeStatus!=="approved"||placement.advertiserStatus!=="active"||placement.reservationStatus!=="reserved"||!campaignInWindow(placement))return reply({error:"No eligible active ad placement is available"},404);
 if(placement.advertiserOwnerId===actor.id)return reply({error:"Advertiser self-traffic is not eligible"},403);
 let attribution:any=null;
 if(contentKey){
  attribution=await loadCreatorAttribution(db,contentKey);
  if(!attribution)return reply({error:"Creator content is not eligible for verified ad revenue attribution"},409);
 }
 const now=Date.now(),day=new Date(now).toISOString().slice(0,10),nonce=b64url(crypto.getRandomValues(new Uint8Array(24)));
 const payload={v:1,kid:ring.active,nonce,placementId,campaignId:placement.campaignId,creativeId:placement.creativeId,eventType,creatorId:attribution?.creatorId||null,contentKey:attribution?.contentKey||null,viewerDay:day,viewerSessionHash:await viewerHash(ring.keys[ring.active],actor.id,day),issuedAt:now,expiresAt:now+120000,policyVersion:"ads-delivery-v1"};
 const token=await makeToken(payload,ring.keys[ring.active]);
 return reply({token,expiresAt:new Date(payload.expiresAt).toISOString(),eventType,clickUrl:eventType==="click"?new URL(request.url).origin+"/api/advertising/delivery/click?token="+encodeURIComponent(token):null,placement:{id:placement.placementId,kind:placement.placementKind},creative:{format:placement.format,headline:placement.headline,bodyText:placement.bodyText,mediaUrl:placement.mediaUrl||null,landingUrl:placement.landingUrl||null}});
}
async function recordClickRedirect(request:Request,db:Db,actor:Actor,env:Env,rateLimit?:RateLimit){
 if(request.method!=="GET")return reply({error:"Method not allowed"},405);
 if(env.AD_DELIVERY_ENABLED!=="true")return reply({error:"Ad delivery is not activated"},503);
 if(rateLimit&&await rateLimit())return reply({error:"Ad click rate limit reached"},429);
 const ring=keyRing(env);if(!ring)return reply({error:"Ad delivery signing keys are not configured"},503);
 let verified:any;try{verified=await readToken(str(new URL(request.url).searchParams.get("token"),8192),ring,actor.id)}catch(error){return reply({error:error instanceof Error?error.message:"Invalid delivery token"},401)}
 const payload=verified.payload;
 if(payload.eventType!=="click")return reply({error:"A signed click token is required"},400);
 const placement=await loadPlacement(db,String(payload.placementId));
 if(!placement||placement.placementStatus!=="active"||placement.campaignStatus!=="approved"||placement.creativeStatus!=="approved"||placement.advertiserStatus!=="active"||placement.reservationStatus!=="reserved"||placement.campaignId!==payload.campaignId||placement.creativeId!==payload.creativeId||!campaignInWindow(placement))return reply({error:"Placement is no longer eligible for this signed click"},409);
 if(!await creatorAttributionStillValid(db,payload))return reply({error:"Creator content eligibility changed before click recording"},409);
 const selfTraffic=placement.advertiserOwnerId===actor.id;
 const prior=await db.prepare("SELECT e.id FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.viewer_session_hash=? AND e.placement_id=? AND e.event_type='impression' AND d.decision='qualified' AND e.received_at>=datetime('now','-30 minutes') LIMIT 1").bind(payload.viewerSessionHash,placement.placementId).first();
 const repeated=await db.prepare("SELECT e.id FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.viewer_session_hash=? AND e.placement_id=? AND e.event_type='click' AND d.decision='qualified' AND e.received_at>=datetime('now','-10 minutes') LIMIT 1").bind(payload.viewerSessionHash,placement.placementId).first();
 if(!placement.landingUrl||!String(placement.landingUrl).startsWith("https://"))return reply({error:"Creative landing URL is unavailable"},409);
 const decision=selfTraffic||!prior||repeated?"rejected":"qualified";
 const reason=selfTraffic?"advertiser_self_traffic":!prior?"click_without_qualified_impression":repeated?"repeated_click_frequency":"signed_click_redirect";
 const nonceHash=await sha(payload.nonce),eventKeyHash=await sha(payload.nonce+":click:"+payload.placementId),eventId="ade_"+eventKeyHash.slice(0,40),now=new Date().toISOString();
 try{
  await db.batch([
   db.prepare("INSERT INTO ad_delivery_events(id,event_key_hash,event_nonce_hash,campaign_id,creative_id,placement_id,creator_id,content_key,event_type,viewable_ms,visible_ratio_bp,viewer_session_hash,signature_key_id,signature_verified_at,occurred_at,policy_version) VALUES(?,?,?,?,?,?,?,?, 'click',0,0,?,?,?,?,?)")
    .bind(eventId,eventKeyHash,nonceHash,placement.campaignId,placement.creativeId,placement.placementId,payload.creatorId||null,payload.contentKey||null,payload.viewerSessionHash,payload.kid,now,now,payload.policyVersion),
   db.prepare("INSERT INTO ad_delivery_decisions(id,delivery_event_id,decision,reason_code,verifier_version) VALUES(?,?,?,?,?)").bind("add_"+eventKeyHash.slice(0,40),eventId,decision,reason,"ads-verifier-v1")
  ]);
 }catch(error){const message=String(error);return /unique|constraint/i.test(message)?reply({error:"Ad click was already recorded or failed integrity checks"},409):reply({error:"Ad click could not be durably recorded"},503);}
 return new Response(null,{status:302,headers:{location:String(placement.landingUrl), "cache-control":"no-store","referrer-policy":"no-referrer"}});
}
async function recordEvent(request:Request,db:Db,actor:Actor,env:Env,rateLimit?:RateLimit){
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 if(env.AD_DELIVERY_ENABLED!=="true")return reply({error:"Ad delivery is not activated"},503);
 if(rateLimit&&await rateLimit())return reply({error:"Ad delivery event rate limit reached"},429);
 const ring=keyRing(env);if(!ring)return reply({error:"Ad delivery signing keys are not configured"},503);
 let body:any;try{const raw=await request.text();if(raw.length>4096)return reply({error:"Delivery event payload too large"},413);body=JSON.parse(raw)}catch{return reply({error:"Invalid JSON body"},400)}
 let verified:any;try{verified=await readToken(str(body?.token,8192),ring,actor.id)}catch(error){return reply({error:error instanceof Error?error.message:"Invalid delivery token"},401)}
 const payload=verified.payload;
 if(payload.eventType==="click")return reply({error:"Clicks must use the signed server redirect endpoint"},400);
 const placement=await loadPlacement(db,String(payload.placementId));
 if(!placement||placement.placementStatus!=="active"||placement.campaignStatus!=="approved"||placement.creativeStatus!=="approved"||placement.advertiserStatus!=="active"||placement.reservationStatus!=="reserved"||placement.campaignId!==payload.campaignId||placement.creativeId!==payload.creativeId||!campaignInWindow(placement))return reply({error:"Placement is no longer eligible for this signed delivery token"},409);
 if(!await creatorAttributionStillValid(db,payload))return reply({error:"Creator content eligibility changed before event recording"},409);
 const occurredAt=str(body?.occurredAt,64),occurredMs=Date.parse(occurredAt),now=Date.now();
 if(!Number.isFinite(occurredMs)||occurredMs<payload.issuedAt-1000||occurredMs>now+30000||occurredMs>payload.expiresAt)return reply({error:"Event time is outside the signed delivery window"},400);
 const viewableMs=Number(body?.viewableMs??0),visibleRatioBp=Number(body?.visibleRatioBp??0);
 if(!Number.isSafeInteger(viewableMs)||viewableMs<0||viewableMs>600000||!Number.isSafeInteger(visibleRatioBp)||visibleRatioBp<0||visibleRatioBp>10000)return reply({error:"Viewability metrics are invalid"},400);
 if(placement.advertiserOwnerId===actor.id)return reply({error:"Advertiser self-traffic is not eligible"},403);
 const frequency=await db.prepare("SELECT e.id FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.viewer_session_hash=? AND e.placement_id=? AND e.event_type=? AND d.decision='qualified' AND e.received_at>=datetime('now','-10 minutes') LIMIT 1").bind(payload.viewerSessionHash,placement.placementId,payload.eventType).first();
 if(frequency)return reply({error:"Repeated ad event is rate limited"},429);
 let decision="qualified",reason="verified_signed_event";
 if(payload.eventType==="impression"&&(viewableMs<1000||visibleRatioBp<5000)){decision="rejected";reason="insufficient_viewability";}
 if(payload.eventType==="view"&&(viewableMs<2000||visibleRatioBp<5000)){decision="rejected";reason="insufficient_viewability";}
 if(payload.eventType==="view"||payload.eventType==="click"){
  const prior=await db.prepare("SELECT e.id FROM ad_delivery_events e JOIN ad_delivery_decisions d ON d.delivery_event_id=e.id WHERE e.viewer_session_hash=? AND e.placement_id=? AND e.event_type='impression' AND d.decision='qualified' AND e.received_at>=datetime('now','-30 minutes') LIMIT 1").bind(payload.viewerSessionHash,placement.placementId).first();
  if(!prior){decision="rejected";reason=payload.eventType==="view"?"view_without_qualified_impression":"click_without_qualified_impression";}
 }
 const nonceHash=await sha(payload.nonce),eventKeyHash=await sha(payload.nonce+":"+payload.eventType+":"+payload.placementId),eventId="ade_"+eventKeyHash.slice(0,40);
 try{
  await db.batch([
   db.prepare("INSERT INTO ad_delivery_events(id,event_key_hash,event_nonce_hash,campaign_id,creative_id,placement_id,creator_id,content_key,event_type,viewable_ms,visible_ratio_bp,viewer_session_hash,signature_key_id,signature_verified_at,occurred_at,policy_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(eventId,eventKeyHash,nonceHash,placement.campaignId,placement.creativeId,placement.placementId,payload.creatorId||null,payload.contentKey||null,payload.eventType,viewableMs,visibleRatioBp,payload.viewerSessionHash,payload.kid,new Date().toISOString(),new Date(occurredMs).toISOString(),payload.policyVersion),
   db.prepare("INSERT INTO ad_delivery_decisions(id,delivery_event_id,decision,reason_code,verifier_version) VALUES(?,?,?,?,?)").bind("add_"+eventKeyHash.slice(0,40),eventId,decision,reason,"ads-verifier-v1")
  ]);
 }catch(error){const message=String(error);return /unique|constraint/i.test(message)?reply({error:"Delivery event was already received or failed integrity checks"},409):reply({error:"Delivery event could not be durably recorded"},503);}
 return reply({eventId,eventType:payload.eventType,decision,reasonCode:reason},201);
}
export async function handleAdDeliveryRequest(request:Request,db:Db,actor:Actor,env:Env,rateLimit?:RateLimit):Promise<Response|null>{
 const path=new URL(request.url).pathname;
 const supported=path==="/api/advertising/delivery/slot"||path==="/api/advertising/delivery/token"||path==="/api/advertising/delivery/events"||path==="/api/advertising/delivery/click"||/^\/api\/advertising\/campaigns\/[A-Za-z0-9_-]+\/placements$/.test(path)||/^\/api\/advertising\/placements\/[A-Za-z0-9_-]+\/(activate|pause|end)$/.test(path);
 if(!supported)return null;
 if(!await schemaReady(db))return reply({error:"Ad delivery schema is not provisioned",code:"ad_delivery_schema_unavailable"},503);
 if(request.method==="POST"&&(/^\/api\/advertising\/campaigns\/[A-Za-z0-9_-]+\/placements$/.test(path)||/^\/api\/advertising\/placements\/[A-Za-z0-9_-]+\/(activate|pause|end)$/.test(path))&&rateLimit&&await rateLimit())return reply({error:"Ad placement control rate limit reached"},429);
 if(path==="/api/advertising/delivery/slot")return selectDeliverySlot(request,db,actor,env,rateLimit);
 const placementCreate=await createPlacement(request,db,actor);if(placementCreate)return placementCreate;
 const placementControl=await controlPlacement(request,db,actor,env);if(placementControl)return placementControl;
 if(path==="/api/advertising/delivery/token")return issueToken(request,db,actor,env,rateLimit);
 if(path==="/api/advertising/delivery/events")return recordEvent(request,db,actor,env,rateLimit);
 if(path==="/api/advertising/delivery/click")return recordClickRedirect(request,db,actor,env,rateLimit);
 return null;
}
