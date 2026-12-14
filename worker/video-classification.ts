/** Classify public Blogger posts once at ingestion so feed reads use an indexed flag. */
const VIDEO_HTML_PATTERN=/<object\b[^>]*class\s*=\s*["'][^"']*\bBLOG_video_class\b|<video\b|<source\b[^>]+(?:type\s*=\s*["']video\/|src\s*=\s*["'][^"']+\.(?:mp4|webm|ogv)(?:[?#][^"']*)?["'])|<iframe\b[^>]+(?:https?:)?\/\/(?:(?:(?:www|m)\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be|vimeo\.com)|player\.vimeo\.com|www\.blogger\.com\/video\.g)|<a\b[^>]+href\s*=\s*["'](?:https?:)?\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[^"']+|(?:https?:)?[^"'\s<>]+\.(?:mp4|m4v|webm|ogv)(?:[?#][^"'\s<>]*)?(?=["'\s<>]|$)/i;
const VIDEO_MIME_TYPES=new Set(["video/mp4","video/webm","video/ogg","application/x-shockwave-flash"]);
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
 if(VIDEO_HTML_PATTERN.test(html))return true;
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
