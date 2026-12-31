export type TrustedVideoEmbed={provider:"Blogger";url:string;watchUrl:string};

/**
 * Testagram-authored video playback is Blogger-only.
 * YouTube and Vimeo URLs are never converted into embedded players.
 */
export function resolveTrustedVideoEmbed(value:string,_muted:boolean,_origin:string):TrustedVideoEmbed|null{
 try{
  if(value!==value.trim())return null;
  const url=new URL(value),host=url.hostname.toLowerCase();
  if(url.protocol!=="https:"||url.username||url.password||url.port)return null;
  if(host!=="www.blogger.com"||url.pathname!=="/video.g")return null;
  const tokens=url.searchParams.getAll("token");
  const token=tokens.length===1?tokens[0]:"";
  if(token.length<8||token.length>4096)return null;
  // Blogger owns this signed/opaque URL. Validate its origin and token, but
  // Do not rebuild it with new URLSearchParams({token}); that would discard opaque provider fields.
  // pass the exact caller-supplied URL through: rebuilding its query string
  // can silently discard provider-added signature or routing parameters.
  return {provider:"Blogger",url:value,watchUrl:value};
 }catch{return null}
}