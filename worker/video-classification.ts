/** Classify public Blogger posts once at ingestion so feed reads use an indexed flag. */
const VIDEO_HTML_PATTERN=/<(?:object|iframe|embed|div)\b[^>]*class\s*=\s*["'][^"']*\b(?:BLOG_video_class|b-hbp-video)\b|<video\b|<source\b[^>]+(?:type\s*=\s*["']video\/|src\s*=\s*["'][^"']+\.(?:mp4|webm|ogv)(?:[?#][^"']*)?["'])|(?:https?:)?[^"'\s<>]+\.(?:mp4|m4v|webm|ogv)(?:[?#][^"'\s<>]*)?(?=["'\s<>]|$)/i;
const VIDEO_MIME_TYPES=new Set(["video/mp4","video/webm","video/ogg","application/x-shockwave-flash"]);

function isSupportedVideoEmbed(value:string):boolean{
 try{
  const raw=value.trim(),url=new URL(raw.startsWith("//")?"https:"+raw:raw);
  if(url.protocol!=="https:"||url.username||url.password)return false;
  const host=url.hostname.toLowerCase(),parts=url.pathname.split("/").filter(Boolean);
  if(["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(host)){
   const id=url.searchParams.get("v")||((parts[0]==="embed"||parts[0]==="shorts"||parts[0]==="live")?parts[1]:"");
   return /^[A-Za-z0-9_-]{11}$/.test(id||"");
  }
  if(host==="youtu.be")return /^[A-Za-z0-9_-]{11}$/.test(parts[0]||"");
  if(host==="www.blogger.com")return url.pathname==="/video.g"&&Boolean(url.searchParams.get("token"));
  if(host==="player.vimeo.com")return parts[0]==="video"&&/^\d+$/.test(parts[1]||"");
  if(host==="vimeo.com"||host==="www.vimeo.com")return /^\d+$/.test(parts[0]||"");
  return false;
 }catch{return false}
}
function hasSupportedVideoEmbed(html:string):boolean{
 const patterns=[/<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi,/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi];
 for(const pattern of patterns){let match:RegExpExecArray|null;while((match=pattern.exec(html)))if(isSupportedVideoEmbed(match[1]))return true;}
 return false;
}

function hasVideoMime(value:unknown):boolean{
 if(typeof value!=="string")return false;
 const mime=value.split(";")[0].trim().toLowerCase();
 return VIDEO_MIME_TYPES.has(mime)||/^video\//.test(mime);
}
function hasVideoUrl(value:unknown):boolean{
 if(typeof value!=="string")return false;
 return /(?:https?:)?[^\s"'<>]+\.(?:mp4|m4v|webm|ogv)(?:[?#][^\s"'<>]*)?(?=["'\s<>]|$)/i.test(value);
}
/** Accept Blogger API fields as well as the HTML body; do not infer video from image-only media. */
export function isBloggerVideoPost(post:unknown):boolean{
 if(!post||typeof post!=="object")return false;
 const value=post as Record<string,unknown>;
 const html=typeof value.content==="string"?value.content:typeof value.content_html==="string"?value.content_html:"";
 if(VIDEO_HTML_PATTERN.test(html)||hasSupportedVideoEmbed(html))return true;
 const candidates=[value.video,value.mediaContent,value.media$content,value.attachments,value.media];
 for(const candidate of candidates){
  if(Array.isArray(candidate)){
   for(const item of candidate){
    if(typeof item==="string"&&(hasVideoUrl(item)||hasVideoMime(item)))return true;
    if(item&&typeof item==="object"){
     const media=item as Record<string,unknown>;
     if(hasVideoMime(media.type)||hasVideoMime(media.mimeType)||hasVideoUrl(media.url)||hasVideoUrl(media.src))return true;
    }
   }
  }else if(typeof candidate==="string"&&(hasVideoUrl(candidate)||hasVideoMime(candidate)))return true;
  else if(candidate&&typeof candidate==="object"){
   const media=candidate as Record<string,unknown>;
   if(hasVideoMime(media.type)||hasVideoMime(media.mimeType)||hasVideoUrl(media.url)||hasVideoUrl(media.src))return true;
  }
 }
 return false;
}
