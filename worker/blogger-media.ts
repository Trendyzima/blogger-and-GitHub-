export type BloggerMediaKind = "image" | "video";
export type BloggerMediaVerification = { url:string; mimeType:string; bytes:number|null; rangeVerified:boolean };

const IMAGE_MIMES = new Set(["image/jpeg","image/png","image/gif","image/webp","image/avif"]);
const VIDEO_MIMES = new Set(["video/mp4","video/webm","video/ogg"]);

export function parseBloggerMediaUrl(rawUrl:string):URL|null {
  if(typeof rawUrl!=="string"||rawUrl.length>2048)return null;
  try {
    const url=new URL(rawUrl);
    const host=url.hostname.toLowerCase();
    const allowed=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");
    if(url.protocol!=="https:"||!allowed||url.username||url.password||url.port)return null;
    return url;
  } catch { return null; }
}

export const BLOGGER_NATIVE_VIDEO_MIME = "video/x-blogger-embed";

export function parseBloggerNativeVideoEmbedUrl(rawUrl:string):URL|null {
  if(typeof rawUrl!=="string"||rawUrl.length>2048)return null;
  try {
    const url=new URL(rawUrl);
    if(url.protocol!=="https:"||url.hostname.toLowerCase()!=="www.blogger.com"||url.pathname!=="/video.g"||
       url.username||url.password||url.port||(url.searchParams.get("token")||"").length<8)return null;
    return url;
  } catch { return null; }
}

export function extractBloggerNativeVideoEmbedUrl(markup:string,expectedOrigin?:string):URL|null {
  if(typeof markup!=="string"||!markup||markup.length>16384)return null;
  const decode=(value:string)=>value
    .replace(/&amp;/gi,"&")
    .replace(/&#0*38;/gi,"&")
    .replace(/&#x0*26;/gi,"&")
    .replace(/&quot;/gi,'"')
    .replace(/&#0*39;/gi,"'");
  const attributes=/(?:\bsrc|\bdata|\bvalue)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  for(const match of markup.matchAll(attributes)){
    const candidate=decode(match[1]||match[2]||match[3]||"").trim();
    const normalized=candidate.startsWith("//")?"https:"+candidate:candidate;
    const url=parseBloggerNativeVideoEmbedUrl(normalized);
    if(!url)continue;
    const declaredOrigin=(url.searchParams.get("origin")||"").toLowerCase();
    if(declaredOrigin&&expectedOrigin&&declaredOrigin!==expectedOrigin.toLowerCase())continue;
    return url;
  }
  return null;
}

export async function verifyBloggerNativeVideoEmbed(
  rawUrl:string,
  fetcher:typeof fetch=fetch
):Promise<{url:string;mimeType:string;bytes:null;rangeVerified:false}> {
  const url=parseBloggerNativeVideoEmbedUrl(rawUrl);
  if(!url)throw new TypeError("Media must use a valid HTTPS Blogger-native video player URL");
  let response:Response;
  try {
    response=await fetcher(url.href,{method:"GET",headers:{accept:"text/html,application/xhtml+xml"},redirect: "manual",signal:AbortSignal.timeout(8000)} as RequestInit);
  } catch { throw new Error("Blogger native video player could not be reached without redirects"); }
  if(response.status!==200) { await response.body?.cancel(); throw new Error("Blogger native video player did not return HTTP 200"); }
  const actualUrl=response.url?parseBloggerNativeVideoEmbedUrl(response.url):url;
  if(!actualUrl) { await response.body?.cancel(); throw new Error("Blogger native video player redirected outside its approved URL"); }
  const mime=(response.headers.get("content-type")||"").split(";",1)[0].trim().toLowerCase();
  if(mime!=="text/html"&&mime!=="application/xhtml+xml") { await response.body?.cancel(); throw new TypeError("Blogger native video player did not return an HTML response"); }
  const reader=response.body?.getReader();
  if(!reader)throw new Error("Blogger native video player returned no readable body");
  let sample=new Uint8Array();
  try { const part=await reader.read();if(part.value)sample=part.value.slice(0,4096); }
  finally { await reader.cancel().catch(()=>{}); }
  if(!sample.length)throw new Error("Blogger native video player returned an empty response");
  return {url:url.href,mimeType:BLOGGER_NATIVE_VIDEO_MIME,bytes:null,rangeVerified:false};
}

export function bloggerMediaSignatureMatches(mimeType:string,bytes:Uint8Array):boolean {
  const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.slice(start,end));
  switch(mimeType.toLowerCase()) {
    case "image/jpeg": return bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    case "image/png": return bytes.length>=8&&bytes[0]===0x89&&ascii(1,4)==="PNG"&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a;
    case "image/gif": return bytes.length>=6&&(ascii(0,6)==="GIF87a"||ascii(0,6)==="GIF89a");
    case "image/webp": return bytes.length>=12&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP";
    case "image/avif": return bytes.length>=12&&ascii(4,8)==="ftyp"&&(ascii(8,12)==="avif"||ascii(8,12)==="avis");
    case "video/mp4": return bytes.length>=8&&ascii(4,8)==="ftyp";
    case "video/webm": return bytes.length>=4&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
    case "video/ogg": return bytes.length>=4&&ascii(0,4)==="OggS";
    default:return false;
  }
}

export async function verifyBloggerMediaReference(
  rawUrl:string,
  kind:BloggerMediaKind,
  expectedMime:string,
  expectedBytes?:number|null,
  fetcher:typeof fetch=fetch
):Promise<BloggerMediaVerification> {
  const url=parseBloggerMediaUrl(rawUrl);
  if(!url)throw new TypeError("Media must use an HTTPS Blogger-hosted media URL");
  const allowed=kind==="image"?IMAGE_MIMES:VIDEO_MIMES;
  const requestedMime=expectedMime.toLowerCase().split(";",1)[0].trim();
  if(requestedMime!=="auto"&&!allowed.has(requestedMime))throw new TypeError("Unsupported Blogger media MIME type");
  const accept=requestedMime==="auto"?(kind==="image"?"image/*":"video/*"):requestedMime;
  if(expectedBytes!==undefined&&expectedBytes!==null&&(!Number.isSafeInteger(expectedBytes)||expectedBytes<0||expectedBytes>2*1024*1024*1024))throw new TypeError("Invalid expected Blogger media size");
  let response:Response;
  try {
    response=await fetcher(url.href,{method:"GET",headers:{accept,range:"bytes=0-63"},redirect: "manual",signal:AbortSignal.timeout(8000),cf:{cacheTtl:0}} as RequestInit);
  } catch { throw new Error("Blogger media URL could not be reached without redirects"); }
  if(response.status!==200&&response.status!==206){await response.body?.cancel();throw new Error("Blogger media URL did not return a readable media response");}
  if(kind==="video"&&response.status!==206){await response.body?.cancel();throw new Error("Blogger video must support byte-range streaming (HTTP 206)");}
  const actualMime=(response.headers.get("content-type")||"").split(";",1)[0].trim().toLowerCase();
  if(!allowed.has(actualMime)||(requestedMime!=="auto"&&actualMime!==requestedMime)){await response.body?.cancel();throw new TypeError("Blogger media content type does not match the selected file type");}
  const contentRange=response.headers.get("content-range")||"";
  let totalBytes:number|null=null;
  if(response.status===206){
    const match=contentRange.match(/^bytes 0-(\d+)\/(\d+|\*)$/i);
    if(!match){await response.body?.cancel();throw new Error("Blogger media returned an invalid byte-range response");}
    if(match[2]!=="*")totalBytes=Number(match[2]);
  } else {
    const length=Number(response.headers.get("content-length")||0);
    if(Number.isFinite(length)&&length>0)totalBytes=length;
  }
  if(totalBytes!==null&&(!Number.isSafeInteger(totalBytes)||totalBytes<=0||totalBytes>2*1024*1024*1024)){
    await response.body?.cancel();throw new Error("Blogger media size is outside the supported registration range");
  }
  if(expectedBytes!==undefined&&expectedBytes!==null&&totalBytes!==null&&Number(expectedBytes)!==totalBytes){
    await response.body?.cancel();throw new Error("The selected media size does not match the Blogger-hosted file");
  }
  const reader=response.body?.getReader();
  if(!reader)throw new Error("Blogger media response has no readable body");
  let sample=new Uint8Array();
  try { const part=await reader.read();if(part.value)sample=part.value.slice(0,64); }
  finally { await reader.cancel().catch(()=>{}); }
  if(!bloggerMediaSignatureMatches(actualMime,sample))throw new TypeError("Blogger media bytes do not match the declared image/video format");
  return {url:url.href,mimeType:actualMime,bytes:totalBytes,rangeVerified:response.status===206};
}


/**
 * Extract the documented Blogger native player's stream URLs from VIDEO_CONFIG.
 * The player response is treated as untrusted HTML/JS: parse only a bounded JSON
 * object and let verifyBloggerMediaReference enforce Blogger hosts, MIME and ranges.
 */
export function extractBloggerNativeVideoStreamUrls(markup:string):string[] {
  if(typeof markup!=="string"||!markup||markup.length>3*1024*1024)return [];
  const marker=/\\bVIDEO_CONFIG\\s*=\\s*/.exec(markup);
  if(!marker)return [];
  let start=marker.index+marker[0].length;
  while(start<markup.length&&/\\s/.test(markup[start]))start++;
  if(markup[start]!=="{")return [];
  let depth=0,quote="",escaped=false,end=-1;
  for(let index=start;index<markup.length;index++){
    const char=markup[index];
    if(quote){
      if(escaped){escaped=false;continue}
      if(char==="\\\\"){escaped=true;continue}
      if(char===quote)quote="";
      continue;
    }
    if(char==='"'||char==="'"){quote=char;continue}
    if(char==="{")depth++;
    else if(char==="}"){
      depth--;
      if(depth===0){end=index+1;break}
      if(depth<0)return [];
    }
  }
  if(end<0)return [];
  let config:any;
  try{config=JSON.parse(markup.slice(start,end))}catch{return []}
  if(!config||!Array.isArray(config.streams))return [];
  const urls:string[]=[];
  for(const stream of config.streams.slice(0,8)){
    const value=stream&&typeof stream.play_url==="string"?stream.play_url.trim():"";
    if(value&&value.length<=2048&&!urls.includes(value))urls.push(value);
  }
  return urls;
}
