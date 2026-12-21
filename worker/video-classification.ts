/** Classify only media whose canonical host is Blogger. External providers are not Testagram media. */
function isBloggerMediaUrl(value:unknown):boolean{
 if(typeof value!=="string"||value.length>2048)return false;
 try{
  const raw=value.trim(),url=new URL(raw.startsWith("//")?"https:"+raw:raw);
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash)return false;
  const host=url.hostname.toLowerCase();
  if(host==="www.blogger.com")return url.pathname==="/video.g"&&Boolean(url.searchParams.get("token"));
  const bloggerCdn=host==="blogger.googleusercontent.com"||host.endsWith(".blogger.googleusercontent.com")||host==="bp.blogspot.com"||host.endsWith(".bp.blogspot.com");
  if(!bloggerCdn)return false;
  return /\.(?:mp4|m4v|webm|ogg|ogv)$/i.test(url.pathname)||url.pathname.toLowerCase().includes("/video/");
 }catch{return false}
}

function hasBloggerVideoMarkup(html:string):boolean{
 const patterns=[/(?:src|href|data|value)\s*=\s*["']([^"']+)["']/gi];
 for(const pattern of patterns){
  let match:RegExpExecArray|null;
  while((match=pattern.exec(html)))if(isBloggerMediaUrl(match[1]))return true;
 }
 return false;
}

/** Accept Blogger native player tokens or direct, canonical Blogger CDN video URLs only. */
export function isBloggerVideoPost(post:unknown):boolean{
 if(!post||typeof post!=="object")return false;
 const value=post as Record<string,unknown>;
 const html=typeof value.content==="string"?value.content:typeof value.content_html==="string"?value.content_html:"";
 // Blogger's legacy uploaded-video object is an authoritative marker in content
 // fetched from the connected Blogger API. Some historical posts expose only
 // BLOG_video_class/contentid (no src/data URL), so URL-only classification
 // silently drops genuine Blogger-hosted videos.
 if(/<(?:object|iframe|embed|div|video)\b[^>]*\bclass\s*=\s*["'][^"']*(?:BLOG_video_class|b-hbp-video)[^"']*["']/i.test(html))return true;
 if(hasBloggerVideoMarkup(html))return true;
 const candidates=[value.video,value.mediaContent,value["media$content"],value.attachments,value.media];
 for(const candidate of candidates){
  if(Array.isArray(candidate)){
   for(const item of candidate){
    if(isBloggerMediaUrl(item))return true;
    if(item&&typeof item==="object"){
     const media=item as Record<string,unknown>;
     if(isBloggerMediaUrl(media.url)||isBloggerMediaUrl(media.src))return true;
    }
   }
  }else if(isBloggerMediaUrl(candidate))return true;
  else if(candidate&&typeof candidate==="object"){
   const media=candidate as Record<string,unknown>;
   if(isBloggerMediaUrl(media.url)||isBloggerMediaUrl(media.src))return true;
  }
 }
 return false;
}
