import React from "react";
import { toCsv } from "./csv-export";
import "./monetization.css";

type Offer={id:string;title:string;description:string;price_kes:number;billing_interval:"monthly"|"yearly"|"one_time";perks_json:string;status:string;display_name?:string;avatar_url?:string|null;username?:string|null};
type Transaction={id:string;amount_kes:number;platform_fee_kes:number;creator_net_kes:number;status:string;created_at:string;supporter_name:string;offer_title:string|null;ledger_posted?:number};
type Dashboard={offers:Offer[];totals:{supporters:number;gross_kes:number;fees_kes:number;earned_kes:number;pending_kes:number};transactions:Transaction[];memberships:CreatorMembership[];paymentsConfigured:boolean;payoutsEnabled:boolean;payoutMessage:string};
type Analytics={totals:{posts:number;followers:number;following:number;likes:number;reposts:number;comments:number;bookmarks:number};topPosts:Array<{post_key:string;title:string;likes:number;reposts:number;comments:number}>;dailyPosts:Array<{day:string;posts:number}>;dailyFollowers:Array<{day:string;followers:number}>;measuredMetrics:string[]};
type ExclusiveItem={id:string;creator_id:string;offer_id:string;title:string;preview:string;status:string;published_at:string|null;created_at:string;offer_title:string;creator_name?:string;creator_username?:string};
type ExclusiveDetail=ExclusiveItem&{body:string};
type CreatorMembership={id:string;member_id:string;member_name:string;starts_at:string;ends_at:string|null;status:string;offer_title:string|null};
type SupporterMembership={id:string;creator_id:string;creator_name:string;creator_avatar?:string|null;creator_username?:string|null;offer_title:string|null;offer_description:string;perks_json:string;starts_at:string;ends_at:string|null;status:string;accessActive:boolean};
type MonetizationCatalogueItem={content_key:string;source_type:string;content_type:string;source_id:string;content_title:string;eligibility_state:string;creator_enabled:number;rights_attested_at:string|null;rights_verified_at:string|null;eligibility_reason:string};
type WalletSummary={currency:string;availableMinor:number;reservedMinor:number;pendingMinor:number;lifetimeEarnedMinor:number;lifetimePaidMinor:number;asOf:string;payoutsEnabled:boolean;payoutStatus:string;sources:{supporterPayments:string;advertising:string}};
const money=(value:number)=>"KES "+Number(value||0).toLocaleString("en-KE",{minimumFractionDigits:0,maximumFractionDigits:2});
const moneyIfLoaded=(value:number|undefined|null)=>value==null?"—":money(value);
const countIfLoaded=(value:number|undefined|null)=>value==null?"—":Number(value).toLocaleString("en-KE");
const intervalLabel=(value:string)=>value==="monthly"?"/ month":value==="yearly"?"/ year":" one-time";
const parsePerks=(value:string):string[]=>{try{const parsed=JSON.parse(value||"[]");return Array.isArray(parsed)?parsed.filter((item):item is string=>typeof item==="string"):[]}catch{return[]}};
const createIdempotencyKey=()=>{const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join("")};
export function Monetization({apiBase,signedIn,accountId,onSignIn,onCreateContent,onManagePosts}:{apiBase:string;signedIn:boolean;accountId:string;onSignIn:()=>void;onCreateContent:()=>void;onManagePosts:()=>void}){
 const [dashboard,setDashboard]=React.useState<Dashboard|null>(null),[analytics,setAnalytics]=React.useState<Analytics|null>(null),[myMemberships,setMyMemberships]=React.useState<SupporterMembership[]>([]),[offers,setOffers]=React.useState<Offer[]>([]),[loading,setLoading]=React.useState(true),[busy,setBusy]=React.useState(false),[message,setMessage]=React.useState("");
 const [title,setTitle]=React.useState("Supporter"),[description,setDescription]=React.useState("Help me create more useful stories and community content."),[price,setPrice]=React.useState("200"),[interval,setInterval]=React.useState<"monthly"|"yearly"|"one_time">("monthly"),[perks,setPerks]=React.useState("Behind-the-scenes updates\nSupporter badge\nEarly previews");
 const [paymentsEnabled,setPaymentsEnabled]=React.useState(false),[loadError,setLoadError]=React.useState("");
 const [catalogue,setCatalogue]=React.useState<MonetizationCatalogueItem[]>([]),[catalogueTermsAccepted,setCatalogueTermsAccepted]=React.useState(false),[catalogueEnabled,setCatalogueEnabled]=React.useState(false),[catalogueAdsEnabled,setCatalogueAdsEnabled]=React.useState(false),[catalogueCursor,setCatalogueCursor]=React.useState<string|null>(null),[catalogueHasMore,setCatalogueHasMore]=React.useState(false),[catalogueLoadingMore,setCatalogueLoadingMore]=React.useState(false),[wallet,setWallet]=React.useState<WalletSummary|null>(null),[monetizationBusy,setMonetizationBusy]=React.useState(false);
 const [myExclusive,setMyExclusive]=React.useState<ExclusiveItem[]>([]),[accessibleExclusive,setAccessibleExclusive]=React.useState<ExclusiveItem[]>([]),[openedExclusive,setOpenedExclusive]=React.useState<ExclusiveDetail|null>(null);
 const [exclusiveTitle,setExclusiveTitle]=React.useState(""),[exclusivePreview,setExclusivePreview]=React.useState(""),[exclusiveBody,setExclusiveBody]=React.useState(""),[exclusiveOfferId,setExclusiveOfferId]=React.useState(""),[exclusiveStatus,setExclusiveStatus]=React.useState<"draft"|"published">("draft"),[exclusiveBusy,setExclusiveBusy]=React.useState(false);
 const [selectedOffer,setSelectedOffer]=React.useState(""),[phone,setPhone]=React.useState(""),[checkoutBusy,setCheckoutBusy]=React.useState(false),[transactionQuery,setTransactionQuery]=React.useState(""),[transactionStatus,setTransactionStatus]=React.useState("all"),[transactionSort,setTransactionSort]=React.useState<"newest"|"oldest"|"amount">("newest");
 const refreshRevision=React.useRef(0),catalogueSentinelRef=React.useRef<HTMLDivElement|null>(null);
 const accountIdRef=React.useRef(accountId);
 accountIdRef.current=accountId;
 const accountRevision=React.useRef(0);
 const checkoutKeysRef=React.useRef<Map<string,string>>(new Map());
 const refresh=React.useCallback(async()=>{
  const revision=++refreshRevision.current;
  const accountGeneration=accountRevision.current;
  const requestAccountId=accountId;
  setLoading(true);
  setLoadError("");
  try{
   const [mine,publicOffers,engagement,membershipResponse,myExclusiveResponse,accessibleResponse]=await Promise.all([
    signedIn?fetch(apiBase+"/api/creator/monetization",{credentials:"include",cache:"no-store"}):Promise.resolve(null),
    fetch(apiBase+"/api/creator/offers",{credentials:"include",cache:"no-store"}),
    signedIn?fetch(apiBase+"/api/creator/analytics",{credentials:"include",cache:"no-store"}).catch(()=>null):Promise.resolve(null),
    signedIn?fetch(apiBase+"/api/creator/memberships",{credentials:"include",cache:"no-store"}).catch(()=>null):Promise.resolve(null),
    signedIn?fetch(apiBase+"/api/creator/exclusive-content?mine=1",{credentials:"include",cache:"no-store"}).catch(()=>null):Promise.resolve(null),
    signedIn?fetch(apiBase+"/api/creator/exclusive-content",{credentials:"include",cache:"no-store"}).catch(()=>null):Promise.resolve(null)
   ]);
   const [mineData,publicData,analyticsData,membershipData,mineExclusiveData,accessibleData]=await Promise.all([
    mine?mine.json():Promise.resolve(null),publicOffers.json(),
    engagement?engagement.json().catch(()=>null):Promise.resolve(null),
    membershipResponse?membershipResponse.json().catch(()=>null):Promise.resolve(null),
    myExclusiveResponse?myExclusiveResponse.json().catch(()=>null):Promise.resolve(null),
    accessibleResponse?accessibleResponse.json().catch(()=>null):Promise.resolve(null)
   ]);
   const current=revision===refreshRevision.current&&accountGeneration===accountRevision.current&&accountIdRef.current===requestAccountId;
   if(!current)return;
   if(mine){if(!mine.ok)throw Error(mineData?.error||"Creator dashboard could not load");setDashboard(mineData)}
   if(engagement?.ok&&analyticsData)setAnalytics(analyticsData);
   if(membershipResponse?.ok&&membershipData)setMyMemberships(membershipData.memberships||[]);else setMyMemberships([]);
   if(myExclusiveResponse&&accessibleResponse){if(!myExclusiveResponse.ok||!accessibleResponse.ok)throw Error(mineExclusiveData?.error||accessibleData?.error||"Exclusive content could not load");setMyExclusive(mineExclusiveData?.content||[]);setAccessibleExclusive(accessibleData?.content||[])}else{setMyExclusive([]);setAccessibleExclusive([])}
   if(publicOffers.ok){setOffers(publicData.offers||[]);setPaymentsEnabled(!!publicData.paymentsEnabled)}else throw Error(publicData?.error||"Creator offers could not load");
   const [catalogueResponse,walletResponse]=await Promise.all([
    fetch(apiBase+"/api/creator/monetization/catalogue?limit=200",{credentials:"include",cache:"no-store"}),
    fetch(apiBase+"/api/me/wallet",{credentials:"include",cache:"no-store"})
   ]);
   const [catalogueData,walletData]=await Promise.all([catalogueResponse.json(),walletResponse.json()]);
   if(!catalogueResponse.ok)throw Error(catalogueData?.error||"Monetization catalogue could not load");
   if(!walletResponse.ok)throw Error(walletData?.error||"Creator wallet could not load");
   setCatalogue(catalogueData.items||[]);setCatalogueCursor(catalogueData.nextCursor||null);setCatalogueHasMore(catalogueData.hasMore===true);setCatalogueTermsAccepted(!!catalogueData.termsAccepted);setCatalogueEnabled(!!catalogueData.enabled);setCatalogueAdsEnabled(!!catalogueData.adsEnabled);setWallet(walletData);
  }catch(error){
   if(revision===refreshRevision.current&&accountGeneration===accountRevision.current&&accountIdRef.current===requestAccountId){const reason=error instanceof Error?error.message:"Creator platform is temporarily unavailable";setLoadError(reason);setMessage(reason)}
  }finally{
   if(revision===refreshRevision.current&&accountGeneration===accountRevision.current&&accountIdRef.current===requestAccountId)setLoading(false);
  }
 },[apiBase,signedIn,accountId]);
 React.useLayoutEffect(()=>{
  accountRevision.current++;
  checkoutKeysRef.current.clear();
  setDashboard(null);setAnalytics(null);setMyMemberships([]);setOffers([]);setPaymentsEnabled(false);setCatalogue([]);setCatalogueCursor(null);setCatalogueHasMore(false);setCatalogueTermsAccepted(false);setCatalogueEnabled(false);setCatalogueAdsEnabled(false);setWallet(null);
  setMyExclusive([]);setAccessibleExclusive([]);setOpenedExclusive(null);
  setBusy(false);setExclusiveBusy(false);setCheckoutBusy(false);setSelectedOffer("");setPhone("");
  setMessage("");setLoadError("");setTitle("Supporter");setDescription("Help me create more useful stories and community content.");setPrice("200");setInterval("monthly");setPerks("Behind-the-scenes updates\nSupporter badge\nEarly previews");
  setExclusiveTitle("");setExclusivePreview("");setExclusiveBody("");setExclusiveOfferId("");setExclusiveStatus("draft");
  void refresh();
  const onFocus=()=>{if(document.visibilityState==="visible")void refresh()};
  const onVisibility=()=>{if(document.visibilityState==="visible")void refresh()};
  const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void refresh()},60000);
  window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onVisibility);
  return()=>{accountRevision.current++;refreshRevision.current++;window.clearInterval(timer);window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onVisibility)};
 },[refresh]);
 const transactions=dashboard?.transactions||[];
 const transactionStatuses=Array.from(new Set(transactions.map(tx=>tx.status).filter(Boolean))).sort();
 const visibleTransactions=transactions.filter(tx=>{const term=transactionQuery.trim().toLowerCase();const matchesText=!term||[tx.supporter_name,tx.offer_title||"",tx.id].some(value=>value.toLowerCase().includes(term));return matchesText&&(transactionStatus==="all"||tx.status===transactionStatus)}).sort((a,b)=>{if(transactionSort==="amount"){const amountDelta=(Number(b.amount_kes)||0)-(Number(a.amount_kes)||0);return amountDelta||a.id.localeCompare(b.id)}const aTime=Date.parse(a.created_at),bTime=Date.parse(b.created_at),safeATime=Number.isFinite(aTime)?aTime:0,safeBTime=Number.isFinite(bTime)?bTime:0;return (transactionSort==="oldest"?safeATime-safeBTime:safeBTime-safeATime)||a.id.localeCompare(b.id)});
 const exportTransactions=()=>{const columns=["Transaction ID","Supporter","Offer","Amount KES","Platform fee KES","Creator net KES","Status","Created at"];const rows=[columns,...visibleTransactions.map(tx=>[tx.id,tx.supporter_name,tx.offer_title||"",tx.amount_kes,tx.platform_fee_kes,tx.creator_net_kes,tx.status,tx.created_at])];const csv=toCsv(rows);const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const anchor=document.createElement("a");anchor.href=url;anchor.download="testagram-creator-transactions.csv";anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)};
 const loadMoreCatalogue=async()=>{
  if(!catalogueCursor||!catalogueHasMore||catalogueLoadingMore)return;
  const requestAccountId=accountId,generation=accountRevision.current;setCatalogueLoadingMore(true);
  try{
   const response=await fetch(apiBase+"/api/creator/monetization/catalogue?limit=200&cursor="+encodeURIComponent(catalogueCursor),{credentials:"include",cache:"no-store"});
   const data=await response.json();if(!response.ok)throw Error(data.error||"More creator content could not load");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setCatalogue(current=>[...current,...(data.items||[]).filter((item:MonetizationCatalogueItem)=>!current.some(existing=>existing.content_key===item.content_key))]);
   setCatalogueCursor(data.nextCursor||null);setCatalogueHasMore(data.hasMore===true);
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"More creator content could not load")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setCatalogueLoadingMore(false)}
 };
 React.useEffect(()=>{if(!catalogueHasMore||catalogueLoadingMore||loading)return;const node=catalogueSentinelRef.current;if(!node||typeof IntersectionObserver==="undefined")return;const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void loadMoreCatalogue()}},{rootMargin:"700px 0px",threshold:0.01});observer.observe(node);return()=>observer.disconnect()},[catalogueHasMore,catalogueLoadingMore,loading,catalogueCursor,catalogue.length,accountId]);
 const saveMonetizationSettings=async(acceptTerms:boolean,enabled:boolean,adsEnabled?:boolean)=>{
  const requestAccountId=accountId,generation=accountRevision.current;setMonetizationBusy(true);setMessage("");
  try{
   const response=await fetch(apiBase+"/api/creator/monetization/settings",{method:"PATCH",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({acceptTerms,enabled,...(typeof adsEnabled==="boolean"?{adsEnabled}:{})})});
   const data=await response.json();if(!response.ok)throw Error(data.error||"Monetization settings could not be saved");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setCatalogueTermsAccepted(!!data.termsAccepted);setCatalogueEnabled(!!data.enabled);setCatalogueAdsEnabled(!!data.adsEnabled);setMessage("Creator monetization preferences updated.");await refresh();
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Monetization settings could not be saved")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMonetizationBusy(false)}
 };
 const setContentMonetization=async(item:MonetizationCatalogueItem,enabled?:boolean,rightsAttested?:boolean)=>{
  const requestAccountId=accountId,generation=accountRevision.current;setMonetizationBusy(true);setMessage("");
  try{
   const response=await fetch(apiBase+"/api/creator/monetization/content/"+encodeURIComponent(item.content_key),{method:"PATCH",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({...((typeof enabled==="boolean")?{enabled}:{}),...((typeof rightsAttested==="boolean")?{rightsAttested}:{})})});
   const data=await response.json();if(!response.ok)throw Error(data.error||"Content preference could not be saved");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setCatalogue(current=>current.map(row=>row.content_key===item.content_key?{...row,...(typeof enabled==="boolean"?{creator_enabled:enabled?1:0}:{}),...(typeof rightsAttested==="boolean"?{rights_attested_at:rightsAttested?new Date().toISOString():null}:{})}:row));setMessage("Content monetization preference updated.");
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Content preference could not be saved")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMonetizationBusy(false)}
 };
 const createOffer=async(event:React.FormEvent)=>{
  event.preventDefault();
  const requestAccountId=accountId,generation=accountRevision.current;
  setBusy(true);setMessage("");
  try{
   const response=await fetch(apiBase+"/api/creator/offers",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({title,description,priceKes:Number(price),billingInterval:interval,perks:perks.split("\n").map(x=>x.trim()).filter(Boolean)})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"Offer could not be saved");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setMessage("Your creator offer is live on Testagram.");setTitle("Supporter");await refresh();
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Offer could not be saved")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setBusy(false)}
 };
 const updateOffer=async(offer:Offer,status:string)=>{
  const requestAccountId=accountId,generation=accountRevision.current;
  setBusy(true);
  try{
   const response=await fetch(apiBase+"/api/creator/offers",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({id:offer.id,title:offer.title,description:offer.description,priceKes:offer.price_kes,billingInterval:offer.billing_interval,perks:parsePerks(offer.perks_json),status})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"Offer could not be updated");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setMessage("Offer updated.");await refresh();
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Offer could not be updated")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setBusy(false)}
 };
 const saveExclusive=async(event:React.FormEvent)=>{
  event.preventDefault();
  const requestAccountId=accountId,generation=accountRevision.current;
  setExclusiveBusy(true);setMessage("");
  try{
   const response=await fetch(apiBase+"/api/creator/exclusive-content",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({offerId:exclusiveOfferId,title:exclusiveTitle,preview:exclusivePreview,body:exclusiveBody,status:exclusiveStatus})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"Exclusive content could not be saved");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   setMessage(exclusiveStatus==="published"?"Exclusive content published to eligible members.":"Exclusive content saved as a draft.");
   setExclusiveTitle("");setExclusivePreview("");setExclusiveBody("");await refresh();
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Exclusive content could not be saved")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setExclusiveBusy(false)}
 };
 const readExclusive=async(item:ExclusiveItem)=>{
  const requestAccountId=accountId,generation=accountRevision.current;
  try{
   const response=await fetch(apiBase+"/api/creator/exclusive-content?contentId="+encodeURIComponent(item.id),{credentials:"include",cache:"no-store"});
   const data=await response.json();
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   if(!response.ok)throw Error(data.error||"Exclusive content is unavailable");
   setOpenedExclusive(data.content);
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Exclusive content is unavailable")}
 };
 const checkout=async()=>{
  if(!selectedOffer)return;
  const requestAccountId=accountId,generation=accountRevision.current;
  const intent=selectedOffer+"|"+phone.replace(/\D/g,"");
  const idempotencyKey=checkoutKeysRef.current.get(intent)||createIdempotencyKey();
  checkoutKeysRef.current.set(intent,idempotencyKey);
  setCheckoutBusy(true);setMessage("");
  try{
   const response=await fetch(apiBase+"/api/creator/checkout",{method:"POST",credentials:"include",headers:{"content-type":"application/json","Idempotency-Key":idempotencyKey},body:JSON.stringify({offerId:selectedOffer,phone})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||"Payment could not be started");
   if(generation!==accountRevision.current||accountIdRef.current!==requestAccountId)return;
   checkoutKeysRef.current.delete(intent);
   setMessage(data.message||"M-Pesa prompt sent. Complete payment on your phone.");setSelectedOffer("");setPhone("");await refresh();
  }catch(error){if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setMessage(error instanceof Error?error.message:"Payment could not be started")}
  finally{if(generation===accountRevision.current&&accountIdRef.current===requestAccountId)setCheckoutBusy(false)}
 };
 if(!apiBase)return <section className="directory-panel monetization-page"><h2>Creator Studio</h2><p>Creator monetization is unavailable until the Testagram API is configured.</p></section>;
 if(!signedIn)return <section className="directory-panel monetization-page"><div className="monetization-hero"><span className="monetization-kicker">TESTAGRAM CREATOR ECONOMY</span><h2>Turn your community into a creative livelihood.</h2><p>Create supporter offers, invite direct support and build a sustainable relationship with the people who value your work.</p><button type="button" onClick={onSignIn}>Sign in to open Creator Studio</button></div><div className="monetization-principles"><article><b>Direct support</b><p>Let your community support your work with transparent one-time, monthly or yearly offers.</p></article><article><b>Honest earnings</b><p>Only confirmed payments count. Pending M-Pesa requests never appear as earned income.</p></article><article><b>Creator control</b><p>You choose your price, benefits and whether an offer is active.</p></article></div></section>;
 return <section className="directory-panel monetization-page"><div className="monetization-hero"><span className="monetization-kicker">TESTAGRAM CREATOR STUDIO</span><h2>Build a community that supports your work.</h2><p>Create clear supporter offers, understand your earnings and grow without engagement traps.</p><div className="monetization-hero-meta"><span>Kenyan shillings · payment activation gated</span><span>Transparent 5% platform fee · provider fees may apply</span></div><div className="monetization-hero-actions"><button type="button" onClick={onCreateContent}>＋ Create a post</button><button type="button" className="monetization-secondary-action" onClick={onManagePosts}>Manage published posts</button></div></div>
 {message&&<p className="monetization-message" role="status">{message}</p>}
 <section className="monetization-card blueski-wallet-card">
  <div className="monetization-section-head"><div><h3>Your Blueski creator wallet</h3><p>Profile-linked balances are read from the server-side creator ledger. Pending amounts are not withdrawable.</p></div><span>KES</span></div>
  <div className="monetization-metrics">
   <article><small>Available</small><b>{wallet?money(wallet.availableMinor/100):"—"}</b></article>
   <article><small>Reserved</small><b>{wallet?money(wallet.reservedMinor/100):"—"}</b></article>
   <article><small>Pending</small><b>{wallet?money(wallet.pendingMinor/100):"—"}</b></article>
   <article><small>Lifetime earned</small><b>{wallet?money(wallet.lifetimeEarnedMinor/100):"—"}</b></article>
  </div>
  <p className="monetization-disclaimer">Advertising earnings: {wallet?.sources.advertising==="posted_balanced_ledger"?"posted and reconciled earnings recorded":wallet?.sources.advertising==="no_posted_ad_earnings"?"no posted ad earnings yet":"status unavailable"}. Ad delivery: not active. Withdrawals: {wallet?.payoutsEnabled?"enabled":"not enabled"} · lifetime withdrawn: {wallet?money(wallet.lifetimePaidMinor/100):"—"}.</p>
 </section>
 <section className="monetization-card blueski-catalogue-card">
  <div className="monetization-section-head"><div><h3>Articles and videos eligible for monetization</h3><p>Owned public Blogger posts, native articles and eligible public videos are catalogued automatically. Items remain pending until policy and rights checks pass.</p></div><span>{catalogue.length}</span></div>
  {!catalogueTermsAccepted?<div className="monetization-payment-state"><b>Creator terms required</b><p>Accept the Blueski creator monetization terms to activate your creator preference. Advertising remains separately opt-in and payouts remain disabled.</p><button type="button" disabled={monetizationBusy} onClick={()=>void saveMonetizationSettings(true,true)}>Accept terms and enable monetization</button></div>:<><div className="monetization-catalogue-controls"><span>Creator monetization {catalogueEnabled?"enabled":"paused"}</span><button type="button" disabled={monetizationBusy} onClick={()=>void saveMonetizationSettings(false,!catalogueEnabled)}>{catalogueEnabled?"Pause all":"Enable all"}</button></div><div className="monetization-catalogue-controls"><span><b>Advertising on eligible content</b><small>{catalogueAdsEnabled?"Ads opt-in enabled":"Ads opt-in disabled"} · requires verified creator programme checks</small></span><button type="button" disabled={monetizationBusy||(!catalogueAdsEnabled&&!catalogueEnabled)} onClick={()=>void saveMonetizationSettings(false,catalogueEnabled,!catalogueAdsEnabled)}>{catalogueAdsEnabled?"Turn ads off":"Opt in to ads"}</button></div></>}
  <div className="monetization-catalogue-list">{catalogue.length?catalogue.map(item=><article className="monetization-catalogue-item" key={item.content_key}><div><b>{item.content_title||((item.content_type==="video"?"Video":"Article")+" · "+item.source_type)}</b><small>{item.content_type} · {item.source_type} · {item.eligibility_state.replaceAll("_"," ")} · {item.eligibility_reason.replaceAll("_"," ")}</small><small>{item.rights_verified_at?"Rights verified by Blueski review":item.rights_attested_at?"Creator rights attested · policy review pending":"Creator rights attestation required"}</small></div><div className="monetization-catalogue-actions"><button type="button" disabled={monetizationBusy||!catalogueTermsAccepted} onClick={()=>void setContentMonetization(item,undefined,!item.rights_attested_at)}>{item.rights_attested_at?"Withdraw rights":"Confirm rights"}</button><button type="button" disabled={monetizationBusy||!catalogueTermsAccepted} onClick={()=>void setContentMonetization(item,!item.creator_enabled)}>{item.creator_enabled?"Exclude":"Include"}</button></div></article>):<p className="panel-empty">Your published articles and videos will appear here as the catalogue synchronizes.</p>}</div>
  {catalogueHasMore&&<div ref={catalogueSentinelRef} className="monetization-load-more-sentinel" data-testid="monetization-catalogue-pagination" role="status" aria-live="polite"><span>{catalogueLoadingMore?"Loading more articles and videos…":"More articles and videos will load as you scroll"}</span><button type="button" className="monetization-load-more" disabled={catalogueLoadingMore} onClick={()=>void loadMoreCatalogue()}>{catalogueLoadingMore?"Loading…":"Load more articles and videos"}</button></div>}
  <p className="monetization-disclaimer">No ad is served and no advertising revenue is credited by this catalogue-only release. Eligibility and rights review must complete before an item can become active.</p>
 </section>{!paymentsEnabled&&<section className="monetization-payment-state"><b>Creator payments are not active yet</b><p>You can prepare offers and review your audience. No creator charges or withdrawals are being processed. Payment activation requires a verified payment partner, safeguarded settlement and a working payout route.</p></section>}
 {loading?<p className="panel-empty" role="status">Loading your creator dashboard…</p>:loadError?<div className="panel-empty" role="alert"><p>{loadError}</p><button type="button" onClick={()=>void refresh()}>Retry creator dashboard</button></div>:<>
 <section className="monetization-card monetization-analytics"><div className="monetization-section-head"><div><h3>Audience & engagement</h3><p>Engagement analytics only — these figures are not revenue or payout estimates.</p></div><span>↗</span></div><div className="monetization-analytics-grid"><article><small>Published posts</small><b>{countIfLoaded(analytics?.totals.posts)}</b></article><article><small>Followers</small><b>{countIfLoaded(analytics?.totals.followers)}</b></article><article><small>Likes</small><b>{countIfLoaded(analytics?.totals.likes)}</b></article><article><small>Reposts</small><b>{countIfLoaded(analytics?.totals.reposts)}</b></article><article><small>Replies & comments</small><b>{countIfLoaded(analytics?.totals.comments)}</b></article><article><small>Bookmarks</small><b>{countIfLoaded(analytics?.totals.bookmarks)}</b></article></div><div className="creator-analytics-details"><section><div className="creator-analytics-subhead"><b>Top-performing posts</b><small>Actual likes, reposts and visible comments</small></div>{analytics?.topPosts.length?analytics.topPosts.map(post=><article className="creator-analytics-post" key={post.post_key}><div><b>{post.title||"Untitled post"}</b><small>{post.likes} likes · {post.reposts} reposts · {post.comments} comments</small></div><strong>{post.likes+post.reposts+post.comments}</strong></article>):<p className="panel-empty">Top posts will appear as engagement is recorded.</p>}</section><section><div className="creator-analytics-subhead"><b>Publishing activity</b><small>Daily published posts · last 30 days</small></div>{analytics?.dailyPosts.length?<div className="creator-analytics-bars">{analytics.dailyPosts.map(item=><div key={item.day} title={item.day+": "+item.posts+" posts"}><span style={{height:Math.max(4,item.posts/Math.max(1,...analytics.dailyPosts.map(x=>x.posts))*100)+"%"}}/><small>{item.day.slice(5)}</small></div>)}</div>:<p className="panel-empty">Publishing activity will appear here.</p>}</section><section><div className="creator-analytics-subhead"><b>Audience growth</b><small>New followers per day · last 30 days</small></div>{analytics?.dailyFollowers.length?<div className="creator-analytics-bars">{analytics.dailyFollowers.map(item=><div key={item.day} title={item.day+": "+item.followers+" new followers"}><span style={{height:Math.max(4,item.followers/Math.max(1,...analytics.dailyFollowers.map(x=>x.followers))*100)+"%"}}/><small>{item.day.slice(5)}</small></div>)}</div>:<p className="panel-empty">Follower growth will appear here as your audience grows.</p>}</section></div></section>
 <div className="monetization-metrics"><article><small>Confirmed supporters</small><b>{countIfLoaded(dashboard?.totals.supporters)}</b></article><article><small>Gross paid</small><b>{moneyIfLoaded(dashboard?.totals.gross_kes)}</b></article><article><small>Platform fee</small><b>{moneyIfLoaded(dashboard?.totals.fees_kes)}</b></article><article><small>Creator share recorded</small><b>{moneyIfLoaded(dashboard?.totals.earned_kes)}</b></article></div>
 <section className="monetization-payout-note"><div><b>Creator payout status</b><p>{dashboard?.payoutMessage||"Payouts are not enabled yet."}</p></div><span className="monetization-status">{dashboard?.payoutsEnabled?"Enabled":"Not enabled"}</span></section><p className="monetization-pending-note">Awaiting provider confirmation: {moneyIfLoaded(dashboard?.totals.pending_kes)}. These are payment requests, not confirmed income or available funds.</p>
 <div className="monetization-columns"><section className="monetization-card"><div className="monetization-section-head"><div><h3>Create a supporter offer</h3><p>Make the price and benefits clear before anyone pays. Benefits are descriptions, not locked content access.</p></div><span>＋</span></div><form className="monetization-form" onSubmit={createOffer}><label>Offer name<input value={title} onChange={e=>setTitle(e.target.value)} minLength={3} maxLength={64} required placeholder="e.g. Community supporter"/></label><label>What supporters receive<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3} maxLength={500}/></label><div className="monetization-form-row"><label>Price (KES)<input type="number" min="20" max="1000000" step="1" value={price} onChange={e=>setPrice(e.target.value)} required/></label><label>Billing<select value={interval} onChange={e=>setInterval(e.target.value as typeof interval)}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="one_time">One-time</option></select></label></div><label>Benefits <small>One per line, up to 8</small><textarea value={perks} onChange={e=>setPerks(e.target.value)} rows={4} maxLength={800}/></label><button type="submit" disabled={busy}>{busy?"Saving…":"Publish supporter offer"}</button></form><aside className="monetization-guidance"><b>Offer setup checklist</b><ul><li>Describe a benefit you can reliably deliver.</li><li>Choose a price that is fair to your community.</li><li>Explain when supporters should expect updates.</li></ul><small>Benefits are descriptions only. Do not promise locked posts, automatic renewal or cash payouts until those features are activated.</small></aside></section>
 <section className="monetization-card"><div className="monetization-section-head"><div><h3>Your offers</h3><p>Pause an offer at any time. Existing confirmed transactions remain in your ledger.</p></div><span>{dashboard?.offers.length||0}</span></div>{dashboard?.offers.length?dashboard.offers.map(offer=><article className="monetization-offer-row" key={offer.id}><div><b>{offer.title}</b><strong>{money(offer.price_kes)}{intervalLabel(offer.billing_interval)}</strong><p>{offer.description}</p><small>{offer.status} · {parsePerks(offer.perks_json).join(" · ")}</small></div><button type="button" disabled={busy} onClick={()=>void updateOffer(offer,offer.status==="active"?"paused":"active")}>{offer.status==="active"?"Pause":"Activate"}</button></article>):<div className="monetization-empty"><b>Your first offer starts here.</b><p>Create a supporter offer to let your community contribute directly to your work.</p></div>}</section></div>
 <section className="monetization-card monetization-market"><div className="monetization-section-head"><div><h3>Discover creator offers</h3><p>Support creators and communities you value.</p></div><span>♡</span></div>{!paymentsEnabled&&<p className="monetization-payment-gate">Creator offers are visible, but payment collection is not active yet. We will enable checkout only after the payment partner, safeguarded settlement and creator payout process are verified.</p>}{offers.length?offers.filter(o=>o.status==="active").map(offer=><article className="monetization-public-offer" key={offer.id}><div className="monetization-avatar">{offer.avatar_url?<img src={offer.avatar_url} alt=""/>:(offer.display_name||"C").slice(0,1).toUpperCase()}</div><div className="monetization-public-copy"><b>{offer.display_name||"Testagram creator"} {offer.username?"@"+offer.username:""}</b><strong>{offer.title} · {money(offer.price_kes)}{intervalLabel(offer.billing_interval)}</strong><p>{offer.description}</p></div><button type="button" disabled={!paymentsEnabled} onClick={()=>{setSelectedOffer(offer.id);setMessage("")}}>{paymentsEnabled?"Support creator":"Payments coming soon"}</button></article>):<p className="panel-empty">No public creator offers yet. Once creators publish, their offers appear here.</p>}</section>
 {selectedOffer&&<div className="monetization-checkout"><div><b>Support this creator</b><p>Testagram will send an M-Pesa STK prompt. Confirm the amount on your phone before authorizing payment.</p></div><label>Safaricom number<input disabled={checkoutBusy} value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX or 2547XXXXXXXX"/></label><button type="button" disabled={checkoutBusy||phone.replace(/\D/g,"").length<9} onClick={()=>void checkout()}>{checkoutBusy?"Requesting…":"Send M-Pesa prompt"}</button><button type="button" className="monetization-cancel" disabled={checkoutBusy} onClick={()=>{setSelectedOffer("");setPhone("")}}>Cancel</button></div>}
 <section className="monetization-card"><div className="monetization-section-head"><div><h3>Membership access</h3><p>Monthly and yearly members appear after a confirmed payment and balanced journal. One-time support does not create a membership.</p></div><span>{dashboard?.memberships?.filter(m=>m.status==="active"&&(!m.ends_at||Date.parse(m.ends_at.replace(" ","T")+"Z")>Date.now())).length||0}</span></div>{dashboard?.memberships?.length?dashboard.memberships.map(m=>{const active=m.status==="active"&&(!m.ends_at||Date.parse(m.ends_at.replace(" ","T")+"Z")>Date.now());return <article className="monetization-transaction" key={m.id}><div><b>{m.member_name}</b><small>{m.offer_title||"Creator offer"} · Started {new Date(m.starts_at.replace(" ","T")+"Z").toLocaleDateString()}</small></div><span className={"transaction-status "+(active?"status-paid":"status-failed")}>{active?"Access active":"Access ended"}</span></article>}):<p className="panel-empty">No confirmed memberships yet. Pending payment requests do not grant membership access.</p>}</section>
 <section className="monetization-card"><div className="monetization-section-head"><div><h3>Your memberships</h3><p>Supporter memberships you purchase from creators appear here.</p></div><span>{myMemberships.filter(m=>m.accessActive).length}</span></div>{myMemberships.length?myMemberships.map(m=><article className="monetization-transaction" key={m.id}><div><b>{m.creator_name}{m.creator_username?" @"+m.creator_username:""}</b><small>{m.offer_title||"Creator offer"} · {m.ends_at?"Access through "+new Date(m.ends_at.replace(" ","T")+"Z").toLocaleDateString():"No expiry"}</small></div><span className={"transaction-status "+(m.accessActive?"status-paid":"status-failed")}>{m.accessActive?"Access active":"Access ended"}</span></article>):<p className="panel-empty">Memberships you purchase will appear here after payment reconciliation.</p>}</section>
 <section className="monetization-card monetization-ledger"><div className="monetization-section-head"><div><h3>Recent supporter activity</h3><p>Search and review the recent payment records returned by your creator ledger. Only provider-confirmed states are represented as paid.</p></div><span>{transactions.length}</span></div><div className="monetization-ledger-tools"><label><span>Search supporter, offer or ID</span><input type="search" value={transactionQuery} onChange={event=>setTransactionQuery(event.currentTarget.value)} placeholder="Find a supporter or transaction…" aria-label="Search creator transactions"/></label><label><span>Payment status</span><select value={transactionStatus} onChange={event=>setTransactionStatus(event.currentTarget.value)} aria-label="Filter creator transactions by status"><option value="all">All statuses</option>{transactionStatuses.map(status=><option key={status} value={status}>{status.replaceAll("_"," ")}</option>)}</select></label><label><span>Sort records</span><select value={transactionSort} onChange={event=>setTransactionSort(event.currentTarget.value as typeof transactionSort)} aria-label="Sort creator transactions"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="amount">Highest amount</option></select></label><button type="button" onClick={exportTransactions} disabled={!visibleTransactions.length}>Export CSV</button><small>{visibleTransactions.length} of {transactions.length} recent records</small></div>{visibleTransactions.length?visibleTransactions.map(tx=><article className="monetization-transaction" key={tx.id}><div><b>{tx.supporter_name}</b><small>{tx.offer_title||"Creator support"} · {new Date(tx.created_at).toLocaleDateString()} · ID {tx.id}</small></div><strong>{money(tx.amount_kes)}</strong><span className={"transaction-status status-"+(tx.status==="paid"&&!tx.ledger_posted?"reconciliation_hold":tx.status)}>{tx.status==="paid"&&!tx.ledger_posted?"ledger reconciliation pending":tx.status.replaceAll("_"," ")}</span></article>):transactions.length?<p className="panel-empty">No transactions match these filters. Clear the search or choose another status.</p>:<p className="panel-empty">No supporter payments yet. Your first confirmed supporter will appear here.</p>}</section>
  <section className="monetization-card"><div className="monetization-section-head"><div><h3>Publish exclusive content</h3><p>Write member-only updates for one specific offer. Full content is returned only to you or members with a current entitlement.</p></div><span>✦</span></div><form className="monetization-form" onSubmit={saveExclusive}><label>Membership offer<select value={exclusiveOfferId} onChange={e=>setExclusiveOfferId(e.target.value)} required><option value="">Choose an offer</option>{dashboard?.offers.map(offer=><option key={offer.id} value={offer.id}>{offer.title} · {offer.status}</option>)}</select></label><label>Title<input value={exclusiveTitle} onChange={e=>setExclusiveTitle(e.target.value)} minLength={3} maxLength={120} required placeholder="A members-only update"/></label><label>Member teaser<textarea value={exclusivePreview} onChange={e=>setExclusivePreview(e.target.value)} rows={2} maxLength={500} placeholder="A short summary shown with this membership content"/></label><label>Full member-only content<textarea value={exclusiveBody} onChange={e=>setExclusiveBody(e.target.value)} rows={7} maxLength={30000} required placeholder="Write the full exclusive update…"/></label><label>Publishing state<select value={exclusiveStatus} onChange={e=>setExclusiveStatus(e.target.value as "draft"|"published")}><option value="draft">Save draft</option><option value="published">Publish to eligible members</option></select></label><button type="submit" disabled={exclusiveBusy||!exclusiveOfferId||exclusiveTitle.trim().length<3||!exclusiveBody.trim()}>{exclusiveBusy?"Saving…":exclusiveStatus==="published"?"Publish exclusive content":"Save exclusive draft"}</button></form></section>
 <section className="monetization-card"><div className="monetization-section-head"><div><h3>Your exclusive content</h3><p>Drafts remain private. Published items are accessible only to members with an active matching offer entitlement.</p></div><span>{myExclusive.length}</span></div>{myExclusive.length?myExclusive.map(item=><article className="monetization-offer-row" key={item.id}><div><b>{item.title}</b><strong>{item.offer_title}</strong><p>{item.preview||"No public preview"}</p><small>{item.status.replaceAll("_"," ")} · {item.published_at?new Date(item.published_at.replace(" ","T")+"Z").toLocaleDateString():"Not published"}</small></div><button type="button" onClick={()=>void readExclusive(item)}>Preview</button></article>):<p className="panel-empty">Your member-only posts and drafts will appear here.</p>}</section>
 <section className="monetization-card"><div className="monetization-section-head"><div><h3>Exclusive content for your memberships</h3><p>Only content covered by your current memberships appears here.</p></div><span>{accessibleExclusive.length}</span></div>{accessibleExclusive.length?accessibleExclusive.map(item=><article className="monetization-offer-row" key={item.id}><div><b>{item.title}</b><strong>{item.creator_name||"Testagram creator"} · {item.offer_title}</strong><p>{item.preview||"Members-only content"}</p></div><button type="button" onClick={()=>void readExclusive(item)}>Read</button></article>):<p className="panel-empty">No exclusive posts are currently available to your memberships.</p>}</section>
 {openedExclusive&&<section className="monetization-card monetization-exclusive-reader"><div className="monetization-section-head"><div><h3>{openedExclusive.title}</h3><p>{openedExclusive.creator_name||"Your creator content"} · {openedExclusive.offer_title}</p></div><button type="button" className="monetization-cancel" onClick={()=>setOpenedExclusive(null)}>Close</button></div><p className="monetization-exclusive-body">{openedExclusive.body}</p></section>}
 </>}
 <p className="monetization-disclaimer">Payments use the platform's configured M-Pesa merchant account. The 5% platform fee is disclosed before checkout; provider fees and applicable taxes may also apply. Offer benefits are descriptive only; membership records are active for monthly/yearly plans after ledger confirmation, but paid-post/video access gating is not implemented yet. Monthly and yearly support offers are not auto-renewing subscriptions; supporters must approve each payment. Creator earnings are recorded only after callback validation, transaction-query reconciliation and balanced journal posting. Withdrawals are intentionally unavailable until a compliant, verified creator payout process is implemented.</p>
 </section>;
}
