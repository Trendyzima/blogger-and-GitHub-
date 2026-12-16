/** Classify only media whose binary/player is owned by Blogger. */
const VIDEO_HTML_PATTERN=/<(?:object|iframe|embed|div)\\b[^>]*class\\s*=\\s*["'][^"']*\\b(?:BLOG_video_class|b-hbp-video)\\b/i;
const VIDEO_EXT=/\\.(?:mp4|m4v|webm|ogv|ogg)(?:$|[?#])/i;
const VIDEO_MIME_TYPES=new Set(["video/mp4","video/webm","video/ogg","video/quicktime"]);

function isBloggerMediaUrl(value:unknown):boolean{
 if(typeof value!=="string"||value.length>4096)return false;
 try{
  const url=new URL(value);
  const host=url.hostname.toLowerCase();
  return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&
   (host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||
    host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com"));
 }catch{return false}
}
function hasBloggerVideoUrl(value:unknown):boolean{
 if(typeof value!=="string")return false;
 const candidates=value.match(/https:\/\/[^"'\\s<>]+/gi)||[];
 return candidates.some(candidate=>{try{const url=new URL(candidate);return isBloggerMediaUrl(url.href)&&VIDEO_EXT.test(url.pathname)}catch{return false}});
}
function isSupportedVideoEmbed(value:string):boolean{
 try{
  const url=new URL(value.trim());
  return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&
   url.hostname.toLowerCase()==="www.blogger.com"&&url.pathname==="/video.g"&&
   (url.searchParams.get("token")||"").length>=8;
 }catch{return false}
}
function hasSupportedVideoEmbed(html:string):boolean{
 const patterns=[/<iframe\\b[^>]*\\bsrc\\s*=\\s*["']([^"']+)["']/gi,/<a\\b[^>]*\\bhref\\s*=\\s*["']([^"']+)["']/gi];
 for(const pattern of patterns){let match:RegExpExecArray|null;while((match=pattern.exec(html)))if(isSupportedVideoEmbed(match[1]))return true;}
 return false;
}
function hasVideoMime(value:unknown):boolean{
 if(typeof value!=="string")return false;
 return VIDEO_MIME_TYPES.has(value.split(";")[0].trim().toLowerCase());
}
/** Accept Blogger API fields and Blogger-owned HTML only; never classify YouTube/Vimeo as Testagram media. */
export function isBloggerVideoPost(post:unknown):boolean{
 if(!post||typeof post!=="object")return false;
 const value=post as Record<string,unknown>;
 const html=typeof value.content==="string"?value.content:typeof value.content_html==="string"?value.content_html:"";
 if(VIDEO_HTML_PATTERN.test(html)||hasBloggerVideoUrl(html)||hasSupportedVideoEmbed(html))return true;
 const candidates=[value.video,value.mediaContent,value["media$content"],value.attachments,value.media];
 for(const candidate of candidates){
  if(Array.isArray(candidate)){
   for(const item of candidate){
    if(typeof item==="string"&&hasBloggerVideoUrl(item))return true;
    if(item&&typeof item==="object"){
     const media=item as Record<string,unknown>;
     if((hasVideoMime(media.type)||hasVideoMime(media.mimeType))&&
       (hasBloggerVideoUrl(media.url)||hasBloggerVideoUrl(media.src)))return true;
    }
   }
  }else if(typeof candidate==="string"&&hasBloggerVideoUrl(candidate))return true;
  else if(candidate&&typeof candidate==="object"){
   const media=candidate as Record<string,unknown>;
   if((hasVideoMime(media.type)||hasVideoMime(media.mimeType))&&
     (hasBloggerVideoUrl(media.url)||hasBloggerVideoUrl(media.src)))return true;
  }
 }
 return false;
}
