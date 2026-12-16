export type TrustedVideoEmbed={provider:"Blogger";url:string;watchUrl:string};

/**
 * Resolve Blogger's signed native player only.
 * Direct Blogger CDN MP4/WebM/Ogg URLs are intentionally not embeds: they
 * are rendered by Testagram's own HTMLMediaElement player.
 * YouTube and third-party iframe providers are not playback dependencies.
 */
export function resolveTrustedVideoEmbed(value:string,_muted:boolean,_origin:string):TrustedVideoEmbed|null{
 try{
  const url=new URL(value),host=url.hostname.toLowerCase();
  if(url.protocol!=="https:"||url.username||url.password||url.port)return null;
  if(host!=="www.blogger.com"||url.pathname!=="/video.g")return null;
  const token=url.searchParams.get("token")||"";
  if(token.length<8||token.length>4096)return null;
  const params=new URLSearchParams({token});
  const sourceOrigin=url.searchParams.get("origin")||"";
  if(sourceOrigin&&/^[a-z0-9.-]{1,253}$/i.test(sourceOrigin))params.set("origin",sourceOrigin);
  const nativeUrl="https://www.blogger.com/video.g?"+params.toString();
  return {provider:"Blogger",url:nativeUrl,watchUrl:nativeUrl};
 }catch{return null}
}
