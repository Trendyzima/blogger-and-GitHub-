import { isGeneralAudienceContentAllowed } from "./content-safety";
import { hasBloggerNativeVideoMarkup, isBloggerNativeVideoUrl } from "./blogger-video";

export const BLOG_URL = "https://hotladiesprettynyash.blogspot.com";
export const BLOG_HOME = BLOG_URL + "/";
export const BLOG_ID = import.meta.env.VITE_BLOGGER_BLOG_ID || "1886380885620318522";

type BloggerEntry = {
  provider?: string;
  id?: { $t?: string }; title?: { $t?: string }; content?: { $t?: string }; summary?: { $t?: string };
  published?: { $t?: string }; updated?: { $t?: string };
  author?: Array<{ name?: { $t?: string }; uri?: { $t?: string }; "gd$image"?: { src?: string } }>;
  category?: Array<{ term?: string }>;
  link?: Array<{ rel?: string; type?: string; href?: string }>;
  "media$thumbnail"?: { url?: string; width?: string; height?: string };
  "media$content"?: Array<{ url?: string; type?: string }>;
};
type BloggerFeed = { feed?: { entry?: BloggerEntry[]; title?: { $t?: string }; "openSearch$totalResults"?: { $t?: string } }; error?: { message?: string } };
export type VideoCaptionTrack = { src:string; srclang:string; label:string; kind:"captions"|"subtitles"; default?:boolean };
export type SocialPost = { provider?:"blogger"|"youtube"|"testagram"; id:string; title:string; html:string; author:string; authorUrl:string; authorImage?:string; published:string; url:string; labels:string[]; image?:string; images?:string[]; linkPreview?:{url:string;title:string;domain:string}; video?:string; captionTracks?:VideoCaptionTrack[]; commentsUrl:string };
declare global { interface Window { [key:string]: unknown } }
function text(value?:{ $t?:string },fallback=""){return value?.$t?.trim()||fallback;}
function safeLink(entry:BloggerEntry,rel:string){return entry.link?.find(item=>item.rel===rel)?.href||BLOG_HOME;}
function bloggerVideoDeliveryUrl(value:string|undefined,_apiBase:string){if(!value)return value;try{const url=new URL(value),host=url.hostname.toLowerCase(),allowed=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");if(url.protocol!=="https:"||!allowed||url.username||url.password||url.port)return value;return url.href}catch{return value}}
function isBloggerDirectVideoUrl(value:string|undefined):boolean{if(!value)return false;try{const url=new URL(value),host=url.hostname.toLowerCase(),allowed=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");return url.protocol==="https:"&&allowed&&!url.username&&!url.password&&!url.port&&!url.hash&&(/\.(mp4|m4v|webm|ogg|ogv)$/i.test(url.pathname)||url.pathname.toLowerCase().includes("/video/"))}catch{return false}}
function isBloggerHostedVideoUrl(value:string|undefined):boolean{return isBloggerNativeVideoUrl(value)||isBloggerDirectVideoUrl(value)}
function hasBloggerDirectVideoMarkup(html:string):boolean{const matches=html.matchAll(/(?:src|href|data|value)\s*=\s*["']([^"']+)["']/gi);for(const match of matches)if(isBloggerDirectVideoUrl(match[1]))return true;return false}
function hasBloggerVideoMarkup(html:string):boolean{return hasBloggerNativeVideoMarkup(html)||hasBloggerDirectVideoMarkup(html)}
async function fetchJsonWithTimeout<T>(url:string,init:RequestInit={},timeoutMs=12000):Promise<{response:Response;data:T}>{
 const controller=new AbortController();
 const timeout=window.setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetch(url,{...init,signal:controller.signal});
  const data=await response.json() as T;
  return {response,data};
 }catch(error){
  if(controller.signal.aborted)throw new Error("Request timed out after "+Math.round(timeoutMs/1000)+" seconds.");
  throw error;
 }finally{window.clearTimeout(timeout)}
}
async function parseFeedEntries(entries:BloggerEntry[],apiBase:string):Promise<SocialPost[]>{
 const posts=entries.map(entry=>parseEntry(entry,apiBase));
 if(!apiBase)return posts;
 for(let offset=0;offset<posts.length;offset+=4){
  await Promise.all(posts.slice(offset,offset+4).map(async(post,index)=>{
  if(!hasBloggerVideoMarkup(post.html)||isBloggerHostedVideoUrl(post.video))return;
  try{
   const {response,data}=await fetchJsonWithTimeout<{videoUrl?:string;provider?:string;resolved?:boolean;playerMode?:string;rangeVerified?:boolean}>(apiBase.replace(/\/+$/,"")+"/api/public/blogger-video?postKey="+encodeURIComponent(post.url),{credentials:"omit",headers:{accept:"application/json"},cache:"no-store"},12000);
   if(!response.ok||data.provider!=="blogger"||data.resolved!==true)return;
    if(typeof data.videoUrl==="string"){
     try{const url=new URL(data.videoUrl);const native=data.playerMode==="native"&&data.rangeVerified===true&&isBloggerDirectVideoUrl(url.href);const providerNative=data.playerMode==="blogger_native"&&isBloggerNativeVideoUrl(url.href);if(native||providerNative)posts[offset+index]={...post,video:url.href,provider:"blogger"}}catch{}
    }
   }catch(error){console.warn("Blogger native video player resolution deferred",error)}
  }));
 }
 return posts;
}

export function parseEntry(entry:BloggerEntry,apiBase=""):SocialPost{
 const html=text(entry.content)||text(entry.summary);
 const media=document.createElement("div");media.innerHTML=html;
 const imageCandidates=[...(entry["media$content"]||[]).filter(item=>!!item.type?.startsWith("image/")||/\.(jpe?g|png|gif|webp|avif)(?:$|[?#])/i.test(item.url||"")).map(item=>item.url||""),...Array.from(media.querySelectorAll("img[src]")).map(node=>node.getAttribute("src")||""),entry["media$thumbnail"]?.url||""];
 const images=Array.from(new Set(imageCandidates.filter(value=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port}catch{return false}}))).slice(0,10);
 const image=images[0];
 const firstExternalLink=Array.from(media.querySelectorAll("a[href]")).map(node=>({url:node.getAttribute("href")||"",title:(node.textContent||"").trim()})).find(item=>{try{const u=new URL(item.url);return !/(appcreator24\.com|caster\.fm|download our app now|shoutcast hosting|radio server hosting|adprovider|adconfig)/i.test(item.title+" "+u.hostname+" "+u.pathname)&&u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!/(^|\.)blogger\.com$|(^|\.)blogspot\.com$|(^|\.)testagram\.site$/i.test(u.hostname)&&! /\.(jpe?g|png|gif|webp|avif|mp4|webm)(?:$|\?)/i.test(u.pathname)}catch{return false}});
 const linkPreview=firstExternalLink?{url:firstExternalLink.url,title:firstExternalLink.title||new URL(firstExternalLink.url).hostname,domain:new URL(firstExternalLink.url).hostname.replace(/^www\./i,"")}:undefined;
 const videoNode=media.querySelector("video[src],video source[src]");const mediaVideo=(entry["media$content"]||[]).find(item=>["video/mp4","video/webm","video/ogg"].includes((item.type||"").split(";")[0].trim().toLowerCase())||/\.(mp4|webm|og[gv])(?:$|[?#])/i.test(item.url||""))?.url;const embedNode=Array.from(media.querySelectorAll("iframe[src],embed[src],a[href]")).find(node=>{try{const raw=node.getAttribute("src")||node.getAttribute("href")||"",url=new URL(raw,safeLink(entry,"alternate")),host=url.hostname.toLowerCase();const parts=url.pathname.split("/").filter(Boolean),youtubeHost=["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com","youtu.be"].includes(host),youtubeVideo=youtubeHost&&(host==="youtu.be"?/^[A-Za-z0-9_-]{11}$/.test(parts[0]||""):url.pathname==="/watch"?/^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get("v")||""):parts.length>1&&["embed","shorts","live"].includes(parts[0])&&/^[A-Za-z0-9_-]{11}$/.test(parts[1])),vimeoHost=["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(host),vimeoVideo=vimeoHost&&(host==="player.vimeo.com"?parts[0]==="video"&&/^[0-9]+$/.test(parts[1]||""):/^[0-9]+$/.test(parts[0]||""));return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&(youtubeVideo||vimeoVideo||(host==="www.blogger.com"&&url.pathname==="/video.g"&&!!url.searchParams.get("token")))}catch{return false}});const directVideoLink=Array.from(media.querySelectorAll("a[href]")).map(node=>node.getAttribute("href")||"").find(value=>/\.(?:mp4|webm|og[gv])(?:$|[?#])/i.test(value));const directVideoUrl=(html.match(/https?:\/\/[^"'\s<>]+\.(?:mp4|webm|og[gv])(?:[?#][^"'\s<>]*)?/i)||[])[0];const rawVideoValue=videoNode?.getAttribute("src")||videoNode?.closest("video")?.getAttribute("src")||mediaVideo||embedNode?.getAttribute("src")||embedNode?.getAttribute("href")||directVideoLink||directVideoUrl||undefined;const rawVideo=rawVideoValue?.startsWith("//")?"https:"+rawVideoValue:rawVideoValue;const video=bloggerVideoDeliveryUrl(rawVideo,apiBase);
 const captionTracks:VideoCaptionTrack[]=[];const captionLanguages=new Set<string>();const canonicalCaptionLanguage=(value:string)=>{try{return (Intl.getCanonicalLocales(value)[0]||"").toLowerCase()}catch{return ""}};const isCaptionLanguage=(value:string)=>!!canonicalCaptionLanguage(value);if(videoNode&&rawVideo){for(const node of Array.from(media.querySelectorAll("video track[src]"))){if(captionTracks.length>=8)break;const kind=(node.getAttribute("kind")||"subtitles").toLowerCase();const srclang=(node.getAttribute("srclang")||"").trim();const label=(node.getAttribute("label")||srclang).trim().slice(0,48);try{const trackUrl=new URL(node.getAttribute("src")||"",safeLink(entry,"alternate"));if((kind!=="captions"&&kind!=="subtitles")||!isCaptionLanguage(srclang)||!label||captionLanguages.has(canonicalCaptionLanguage(srclang))||trackUrl.protocol!=="https:"||trackUrl.username||trackUrl.password||trackUrl.port||!trackUrl.pathname.toLowerCase().endsWith(".vtt"))continue;captionLanguages.add(canonicalCaptionLanguage(srclang));captionTracks.push({src:trackUrl.href,srclang,label,kind,default:node.hasAttribute("default")&&captionTracks.every(track=>!track.default)})}catch{continue}}}
 const entryId=text(entry.id,safeLink(entry,"alternate"));const provider=entry.provider==="youtube"?"youtube":entry.provider==="testagram"?"testagram":entry.provider==="blogger"?"blogger":/^https:\/\/(?:www\.)?youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}(?:&|$)/i.test(entryId)?"youtube":undefined;return {provider,id:entryId,title:text(entry.title,"Untitled update"),html,
 author:text(entry.author?.[0]?.name,"Blogger member"),authorUrl:entry.author?.[0]?.uri?.$t||BLOG_HOME,authorImage:entry.author?.[0]?.["gd$image"]?.src,
 published:text(entry.published,text(entry.updated)),url:safeLink(entry,"alternate"),
 labels:entry.category?.map(item=>item.term||"").filter(Boolean)||[],image,images:images.length?images:image?[image]:[],linkPreview,video,captionTracks:captionTracks.length?captionTracks:undefined,
 commentsUrl:safeLink(entry,"alternate")+"#comment-form"};
}
function loadBloggerFeedPage(maxResults:number,startIndex:number,apiBase=""):Promise<{posts:SocialPost[];total:number}>{
 if(apiBase){return fetchJsonWithTimeout<BloggerFeed>(apiBase.replace(/\/+$/,"" )+"/api/public/feed?maxResults="+maxResults+"&startIndex="+startIndex,{credentials:"omit",headers:{accept:"application/json"},cache:"no-store"},12000).then(async ({response,data:payload})=>{if(!response.ok)throw new Error(payload.error?.message||"Blogger feed temporarily unavailable.");const feed=payload.feed;return {posts:await parseFeedEntries(feed?.entry||[],apiBase),total:Number(feed?.["openSearch$totalResults"]?.$t||feed?.entry?.length||0)}})}
 return new Promise((resolve,reject)=>{
  const callback="__flixnetBloggerFeed",script=document.createElement("script");
  const cleanup=()=>{Reflect.deleteProperty(window,callback);script.remove();};
  const timeout=window.setTimeout(()=>{cleanup();reject(new Error("Blogger feed request timed out."));},12000);
  window[callback]=(payload:BloggerFeed)=>{
   window.clearTimeout(timeout);cleanup();
   if(payload.error){reject(new Error(payload.error.message||"Blogger feed unavailable."));return;}
   const feed=payload.feed;
   void parseFeedEntries(feed?.entry||[],apiBase).then(posts=>resolve({posts,total:Number(feed?.["openSearch$totalResults"]?.$t||feed?.entry?.length||0)}),reject);
  };
  script.onerror=()=>{window.clearTimeout(timeout);cleanup();reject(new Error("Could not load the Blogger feed. Check the blog's public visibility and feed settings."));};
  script.src=BLOG_URL+"/feeds/posts/default?alt=json-in-script&max-results="+maxResults+"&start-index="+startIndex+"&orderby=published&callback="+callback;
  document.head.appendChild(script);
 });
}
// Conservative text/label gate for a general-audience feed. Visual review is still
// required for media whose captions and labels do not describe the image itself.
function isGeneralAudiencePost(post:SocialPost):boolean{
 if(post.labels.some(label=>!isGeneralAudienceContentAllowed(label)))return false;
 const textContent=[post.title,post.html.replace(/<[^>]*>/g," "),post.html].join(" ");
 return isGeneralAudienceContentAllowed(textContent);
}
async function loadTestagramPostsPage(maxResults:number,startIndex:number,apiBase:string):Promise<{posts:SocialPost[];total:number}>{
 const {response,data:payload}=await fetchJsonWithTimeout<BloggerFeed>(apiBase.replace(/\/+$/,"")+"/api/public/posts?maxResults="+maxResults+"&startIndex="+startIndex,{credentials:"omit",headers:{accept:"application/json"},cache:"no-store"},12000);
 if(!response.ok)throw new Error(payload.error?.message||"Testagram posts are temporarily unavailable.");
 const feed=payload.feed;
 return {posts:await parseFeedEntries(feed?.entry||[],apiBase),total:Number(feed?.["openSearch$totalResults"]?.$t||feed?.entry?.length||0)};
}
export async function loadBloggerVideoFeedBatch(pageSize=30,startIndex=1,apiBase=""):Promise<{posts:SocialPost[];total:number;hasMore:boolean;nextStartIndex:number}>{
 const safeSize=Math.max(1,Math.min(50,Math.floor(Number(pageSize)||30))),safeStart=Math.max(1,Math.floor(Number(startIndex)||1));
 if(!apiBase)throw new Error("Unified member-owned video discovery requires the Testagram API; refusing to substitute a single Blogger account.");
 const base=apiBase.endsWith("/")?apiBase.slice(0,-1):apiBase;
 const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),12000);
 let response:Response,payload:BloggerFeed|undefined;
 try{
  response=await fetch(base+"/api/public/videos?maxResults="+safeSize+"&startIndex="+safeStart,{credentials:"omit",headers:{accept:"application/json"},cache:"no-store",signal:controller.signal});
  if(response.status!==404)payload=await response.json() as BloggerFeed;
 }catch(error){if(controller.signal.aborted)throw new Error("Public video feed request timed out after 12 seconds.");throw error}
 finally{window.clearTimeout(timeout)}
 if(response.status===404){
  // Older production Worker revisions may not yet expose the dedicated indexed
  // Reels route. Keep the all-creator index authoritative, while supplementing
  // it with the canonical public Blogger feed so native video embeds are not lost
  // when older shared-index rows contain only quoted-post text.
  const fallbackPageSize=100;
  const shared=await loadTestagramPostsPage(fallbackPageSize,safeStart,base);
  const seen=new Set<string>();
  const posts=shared.posts.filter(post=>{
   const key=post.url||post.id;
   if(post.provider!=="blogger"||!isBloggerHostedVideoUrl(post.video)||!isGeneralAudiencePost(post)||seen.has(key))return false;
   seen.add(key);return true;
  });
  // The shared public-post index already represents all connected members'
  // own Blogger publications. Never supplement it with BLOG_URL, which is a
  // legacy single-account constant and cannot represent the decentralized feed.
  return {posts,total:shared.total,hasMore:safeStart+fallbackPageSize<=shared.total,nextStartIndex:safeStart+fallbackPageSize};
 }
 if(!response.ok)throw new Error(payload?.error?.message||"Public videos are temporarily unavailable.");
 const feed=payload?.feed,total=Number(feed?.["openSearch$totalResults"]?.$t||0),posts=(await parseFeedEntries(feed?.entry||[],apiBase)).filter(post=>post.provider==="blogger"&&isBloggerHostedVideoUrl(post.video)&&isGeneralAudiencePost(post));
 return {posts,total,hasMore:safeStart+safeSize<=total,nextStartIndex:safeStart+safeSize};
}
export async function loadBloggerFeedBatch(pageSize=30,startIndex=1,apiBase=""):Promise<{posts:SocialPost[];total:number;hasMore:boolean;nextStartIndex:number}>{
 const safeSize=Math.max(1,Math.min(50,Math.floor(Number(pageSize)||30))),safeStart=Math.max(1,Math.floor(Number(startIndex)||1));
 // The shared index is the canonical public inventory across connected creators.
 // Do not merge two independently paginated sources at the same offset: doing so
 // creates gaps and repeats as their totals diverge.
 if(apiBase){
  try{
   const shared=await loadTestagramPostsPage(safeSize,safeStart,apiBase);
   const seen=new Set<string>();
   const posts=shared.posts.filter(isGeneralAudiencePost).filter(post=>{
    const key=post.url||[post.authorUrl,post.title,post.html].join("|");
    if(seen.has(key))return false;seen.add(key);return true;
   }).sort((a,b)=>Date.parse(b.published||"")-Date.parse(a.published||""));
   return {posts,total:shared.total,hasMore:safeStart+posts.length<=shared.total,nextStartIndex:safeStart+safeSize};
  }catch(error){
   // Never silently replace the shared all-creator inventory with the legacy
   // single-blog feed: that would hide other creators and make discovery appear
   // healthy while returning an incomplete public ecosystem.
   console.warn("Shared public feed unavailable",error);
   throw error;
  }
 }
 const fallback=await loadBloggerFeedPage(safeSize,safeStart,apiBase);
 const posts=fallback.posts.filter(isGeneralAudiencePost);
 return {posts,total:fallback.total,hasMore:safeStart+posts.length<=fallback.total,nextStartIndex:safeStart+safeSize};
}

export async function loadBloggerFeed(maxResults=30,apiBase=""):Promise<{posts:SocialPost[];total:number}>{
 const targetCount=Math.max(1,Math.min(5000,Math.floor(Number(maxResults)||30))),pageSize=Math.min(500,targetCount);
 const firstPromise=loadBloggerFeedPage(pageSize,1,apiBase);
 const testagramPromise=apiBase?loadTestagramPostsPage(pageSize,1,apiBase):Promise.resolve({posts:[],total:0});
 const [firstResult,testagramResult]=await Promise.allSettled([firstPromise,testagramPromise]);
 if(firstResult.status==="rejected"&&testagramResult.status==="rejected"){
  throw new Error("Neither Blogger nor the Testagram social feed is reachable. Blogger: "+String(firstResult.reason instanceof Error?firstResult.reason.message:firstResult.reason)+"; Testagram: "+String(testagramResult.reason instanceof Error?testagramResult.reason.message:testagramResult.reason));
 }
 const first=firstResult.status==="fulfilled"?firstResult.value:{posts:[],total:0};
 const testagramFirst=testagramResult.status==="fulfilled"?testagramResult.value:{posts:[],total:0};
 if(firstResult.status==="rejected")console.warn("Blogger source unavailable; continuing with Testagram-owned posts",firstResult.reason);
 if(testagramResult.status==="rejected")console.warn("Testagram-owned feed index unavailable; continuing with Blogger posts",testagramResult.reason);
 const posts=[...first.posts.filter(isGeneralAudiencePost),...testagramFirst.posts.filter(isGeneralAudiencePost)];
 for(let startIndex=pageSize+1;startIndex<=Math.min(first.total,targetCount);startIndex+=pageSize){
  try{
   const page=await loadBloggerFeedPage(pageSize,startIndex,apiBase);
   if(!page.posts.length)break;
   posts.push(...page.posts.filter(isGeneralAudiencePost));
  }catch(error){console.warn("Blogger pagination stopped after a source error; retaining retrieved posts",error);break;}
 }
 for(let startIndex=pageSize+1;startIndex<=Math.min(testagramFirst.total,targetCount);startIndex+=pageSize){
  try{
   const page=await loadTestagramPostsPage(pageSize,startIndex,apiBase);
   if(!page.posts.length)break;
   posts.push(...page.posts.filter(isGeneralAudiencePost));
  }catch(error){console.warn("Testagram pagination stopped after a source error; retaining retrieved posts",error);break;}
 }
 const unique=new Map<string,SocialPost>();
 for(const post of posts){if(!unique.has(post.url))unique.set(post.url,post)}
 const sorted=[...unique.values()].sort((a,b)=>Date.parse(b.published||"")-Date.parse(a.published||""));
 // The same Blogger article can appear in both the native feed and Testagram's
 // indexed feed under different canonical URLs. Collapse exact same-author,
 // same-title and same-body copies published within 48 hours; keep the newest.
 const contentSeen=new Map<string,number>();
 const deduplicated=sorted.filter(post=>{
  const plain=(post.html||"").replace(/<\/(?:p|div|li|br|h[1-6])\s*>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g," ").trim().toLowerCase();
  const normalize=(value:string)=>value.normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const key=[normalize(post.authorUrl||post.author),normalize(post.title),normalize(plain)].join("|");
  if(!plain||!post.title.trim())return true;
  const timestamp=Date.parse(post.published||"");
  if(!Number.isFinite(timestamp))return true;
  const previous=contentSeen.get(key);
  if(previous!==undefined&&Math.abs(previous-timestamp)<=48*60*60*1000)return false;
  contentSeen.set(key,timestamp);
  return true;
 });
 return {posts:deduplicated.slice(0,targetCount),total:first.total+testagramFirst.total};
}
