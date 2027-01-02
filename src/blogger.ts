import { isGeneralAudienceContentAllowed } from "./content-safety";
import { isBloggerNativeVideoUrl } from "./blogger-video";

const TESTAGRAM_HOME = "https://blueski.top/";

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
type BloggerFeed = { feed?: { entry?: BloggerEntry[]; title?: { $t?: string }; "openSearch$totalResults"?: { $t?: string } }; error?: unknown; code?: string; message?: string };
function publicFeedErrorMessage(payload:BloggerFeed|undefined,fallback:string):string{
 if(!payload)return fallback;
 const errorPayload:unknown=payload.error;
 const errorMessage=typeof errorPayload==="string"?errorPayload:errorPayload&&typeof errorPayload==="object"&&"message" in errorPayload&&typeof errorPayload.message==="string"?errorPayload.message:undefined;
 const diagnosticCode=typeof payload.code==="string"?payload.code:"";
 return errorMessage||payload.message||(diagnosticCode?fallback+" ("+diagnosticCode+").":fallback);
}
export type VideoCaptionTrack = { src:string; srclang:string; label:string; kind:"captions"|"subtitles"; default?:boolean };
export type SocialPost = { provider?:"blogger"|"youtube"|"testagram"; id:string; title:string; html:string; author:string; authorUrl:string; authorImage?:string; published:string; url:string; labels:string[]; image?:string; images?:string[]; linkPreview?:{url:string;title:string;domain:string}; video?:string; captionTracks?:VideoCaptionTrack[]; commentsUrl:string };
declare global { interface Window { [key:string]: unknown } }
function text(value?:{ $t?:string },fallback=""){return value?.$t?.trim()||fallback;}
function safeLink(entry:BloggerEntry,rel:string){return entry.link?.find(item=>item.rel===rel)?.href||TESTAGRAM_HOME;}
function bloggerVideoDeliveryUrl(value:string|undefined,_apiBase:string):string|undefined{if(!value)return undefined;try{const url=new URL(value),host=url.hostname.toLowerCase(),safe=url.protocol==="https:"&&!url.username&&!url.password&&!url.port;if(!safe)return undefined;const direct=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");const native=host==="www.blogger.com"&&url.pathname==="/video.g"&&!!url.searchParams.get("token");if(direct||native)return url.href;return undefined}catch{return undefined}}
function isBloggerDirectVideoUrl(value:string|undefined):boolean{if(!value)return false;try{const url=new URL(value),host=url.hostname.toLowerCase(),allowed=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");return url.protocol==="https:"&&allowed&&!url.username&&!url.password&&!url.port&&!url.hash&&(/\.(mp4|m4v|webm|ogg|ogv)$/i.test(url.pathname)||url.pathname.toLowerCase().includes("/video/"))}catch{return false}}
function isBloggerHostedVideoUrl(value:string|undefined):boolean{return isBloggerNativeVideoUrl(value)||isBloggerDirectVideoUrl(value)}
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
async function parseFeedEntries(entries:BloggerEntry[],apiBase:string,resolveVideoSources=false):Promise<SocialPost[]>{
 const posts=entries.map(entry=>parseEntry(entry,apiBase));
 // Normal timelines must render from the feed response alone. Resolving every
 // embedded video here adds one Worker request per matching post and can block
 // the entire feed behind several sequential batches of 12-second timeouts.
 // Opt in only for the dedicated video inventory, where resolved playback URLs
 // are required and video discovery is already a secondary/page-scoped task.
 if(!apiBase||!resolveVideoSources)return posts;
 for(let offset=0;offset<posts.length;offset+=4){
  await Promise.all(posts.slice(offset,offset+4).map(async(post,index)=>{
  // Tokenized video.g URLs still need the owner-authorized resolver: it may prove that the same post has a range-playable direct CDN source.
  if(isBloggerDirectVideoUrl(post.video))return;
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
 const firstExternalLink=Array.from(media.querySelectorAll("a[href]")).map(node=>({url:node.getAttribute("href")||"",title:(node.textContent||"").trim()})).find(item=>{try{const u=new URL(item.url);return !/(appcreator24\.com|caster\.fm|download our app now|shoutcast hosting|radio server hosting|adprovider|adconfig)/i.test(item.title+" "+u.hostname+" "+u.pathname)&&u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!/(^|\.)blogger\.com$|(^|\.)blogspot\.com$|(^|\.)blueski\.top$|(^|\.)testagram\.site$/i.test(u.hostname)&&! /\.(jpe?g|png|gif|webp|avif|mp4|webm)(?:$|\?)/i.test(u.pathname)}catch{return false}});
 const linkPreview=firstExternalLink?{url:firstExternalLink.url,title:firstExternalLink.title||new URL(firstExternalLink.url).hostname,domain:new URL(firstExternalLink.url).hostname.replace(/^www\./i,"")}:undefined;
 const videoNode=media.querySelector("video[src],video source[src]");const mediaVideo=(entry["media$content"]||[]).find(item=>["video/mp4","video/webm","video/ogg"].includes((item.type||"").split(";")[0].trim().toLowerCase())||/\.(mp4|webm|og[gv])(?:$|[?#])/i.test(item.url||""))?.url;const embedNode=Array.from(media.querySelectorAll("iframe[src],embed[src],a[href]")).find(node=>{try{const raw=node.getAttribute("src")||node.getAttribute("href")||"",url=new URL(raw,safeLink(entry,"alternate")),host=url.hostname.toLowerCase();return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&host==="www.blogger.com"&&url.pathname==="/video.g"&&!!url.searchParams.get("token")}catch{return false}});const directVideoLink=Array.from(media.querySelectorAll("a[href]")).map(node=>node.getAttribute("href")||"").find(value=>/\.(?:mp4|webm|og[gv])(?:$|[?#])/i.test(value));const directVideoUrl=(html.match(/https?:\/\/[^"'\s<>]+\.(?:mp4|webm|og[gv])(?:[?#][^"'\s<>]*)?/i)||[])[0];const rawVideoValue=videoNode?.getAttribute("src")||videoNode?.closest("video")?.getAttribute("src")||mediaVideo||embedNode?.getAttribute("src")||embedNode?.getAttribute("href")||directVideoLink||directVideoUrl||undefined;const rawVideo=rawVideoValue?.startsWith("//")?"https:"+rawVideoValue:rawVideoValue;const video=bloggerVideoDeliveryUrl(rawVideo,apiBase);
 const captionTracks:VideoCaptionTrack[]=[];const captionLanguages=new Set<string>();const canonicalCaptionLanguage=(value:string)=>{try{return (Intl.getCanonicalLocales(value)[0]||"").toLowerCase()}catch{return ""}};const isCaptionLanguage=(value:string)=>!!canonicalCaptionLanguage(value);if(videoNode&&rawVideo){for(const node of Array.from(media.querySelectorAll("video track[src]"))){if(captionTracks.length>=8)break;const kind=(node.getAttribute("kind")||"subtitles").toLowerCase();const srclang=(node.getAttribute("srclang")||"").trim();const label=(node.getAttribute("label")||srclang).trim().slice(0,48);try{const trackUrl=new URL(node.getAttribute("src")||"",safeLink(entry,"alternate"));if((kind!=="captions"&&kind!=="subtitles")||!isCaptionLanguage(srclang)||!label||captionLanguages.has(canonicalCaptionLanguage(srclang))||trackUrl.protocol!=="https:"||trackUrl.username||trackUrl.password||trackUrl.port||!trackUrl.pathname.toLowerCase().endsWith(".vtt"))continue;captionLanguages.add(canonicalCaptionLanguage(srclang));captionTracks.push({src:trackUrl.href,srclang,label,kind,default:node.hasAttribute("default")&&captionTracks.every(track=>!track.default)})}catch{continue}}}
 const entryId=text(entry.id,safeLink(entry,"alternate"));const provider=entry.provider==="youtube"?"youtube":entry.provider==="testagram"?"testagram":entry.provider==="blogger"?"blogger":/^https:\/\/(?:www\.)?youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}(?:&|$)/i.test(entryId)?"youtube":undefined;return {provider,id:entryId,title:text(entry.title,"Untitled update"),html,
 author:text(entry.author?.[0]?.name,"Blogger member"),authorUrl:entry.author?.[0]?.uri?.$t||TESTAGRAM_HOME,authorImage:entry.author?.[0]?.["gd$image"]?.src,
 published:text(entry.published,text(entry.updated)),url:safeLink(entry,"alternate"),
 labels:entry.category?.map(item=>item.term||"").filter(Boolean)||[],image,images:images.length?images:image?[image]:[],linkPreview,video,captionTracks:captionTracks.length?captionTracks:undefined,
 commentsUrl:safeLink(entry,"alternate")+"#comment-form"};
}
// Conservative text/label gate for a general-audience feed. Visual review is still
// required for media whose captions and labels do not describe the image itself.
function isGeneralAudiencePost(post:SocialPost):boolean{
 if(post.labels.some(label=>!isGeneralAudienceContentAllowed(label)))return false;
 const textContent=[post.title,post.html.replace(/<[^>]*>/g," "),post.html].join(" ");
 return isGeneralAudienceContentAllowed(textContent);
}
async function loadTestagramPostsPage(maxResults:number,startIndex:number,apiBase:string,resolveVideoSources=false):Promise<{posts:SocialPost[];total:number}>{
 const {response,data:payload}=await fetchJsonWithTimeout<BloggerFeed>(apiBase.replace(/\/+$/,"")+"/api/public/posts?maxResults="+maxResults+"&startIndex="+startIndex,{credentials:"omit",headers:{accept:"application/json"},cache:"no-store"},12000);
 if(!response.ok)throw new Error(publicFeedErrorMessage(payload,"Testagram posts are temporarily unavailable."));
 const feed=payload.feed;
 return {posts:await parseFeedEntries(feed?.entry||[],apiBase,resolveVideoSources),total:Number(feed?.["openSearch$totalResults"]?.$t||feed?.entry?.length||0)};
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
  const shared=await loadTestagramPostsPage(fallbackPageSize,safeStart,base,true);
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
 if(!response.ok)throw new Error(publicFeedErrorMessage(payload,"Public videos are temporarily unavailable."));
 const feed=payload?.feed,total=Number(feed?.["openSearch$totalResults"]?.$t||0),posts=(await parseFeedEntries(feed?.entry||[],apiBase,true)).filter(post=>post.provider==="blogger"&&isBloggerHostedVideoUrl(post.video)&&isGeneralAudiencePost(post));
 return {posts,total,hasMore:safeStart+safeSize<=total,nextStartIndex:safeStart+safeSize};
}
export async function loadBloggerFeedBatch(pageSize=30,startIndex=1,apiBase=""):Promise<{posts:SocialPost[];total:number;hasMore:boolean;nextStartIndex:number}>{
 const safeSize=Math.max(1,Math.min(50,Math.floor(Number(pageSize)||30))),safeStart=Math.max(1,Math.floor(Number(startIndex)||1));
 if(!apiBase)throw new Error("The unified public feed requires the Testagram API; refusing to substitute a single Blogger account.");
 const shared=await loadTestagramPostsPage(safeSize,safeStart,apiBase);
 const seen=new Set<string>();
 const posts=shared.posts.filter(isGeneralAudiencePost).filter(post=>{
  const key=post.url||post.id;
  if(seen.has(key))return false;seen.add(key);return true;
 }).sort((a,b)=>Date.parse(b.published||"")-Date.parse(a.published||""));
 return {posts,total:shared.total,hasMore:safeStart+safeSize<=shared.total,nextStartIndex:safeStart+safeSize};
}

export async function loadPublicPosts(maxResults=30,apiBase=""):Promise<{posts:SocialPost[];total:number}>{
 const targetCount=Math.max(1,Math.min(5000,Math.floor(Number(maxResults)||30))),pageSize=Math.min(500,targetCount);
 if(!apiBase)throw new Error("The unified public feed requires the Testagram API; refusing to substitute a single Blogger account.");
 const posts:SocialPost[]=[];
 let total=0;
 for(let startIndex=1;startIndex<=targetCount;startIndex+=pageSize){
  const page=await loadTestagramPostsPage(pageSize,startIndex,apiBase);
  total=page.total;
  posts.push(...page.posts.filter(isGeneralAudiencePost));
  if(!page.posts.length||startIndex+pageSize>total)break;
 }
 const unique=new Map<string,SocialPost>();
 for(const post of posts){const key=post.url||post.id;if(!unique.has(key))unique.set(key,post)}
 const sorted=[...unique.values()].sort((a,b)=>Date.parse(b.published||"")-Date.parse(a.published||""));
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
 return {posts:deduplicated.slice(0,targetCount),total};
}
export const loadBloggerFeed = loadPublicPosts;
