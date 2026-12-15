export type TrustedVideoEmbed={provider:"YouTube"|"Blogger"|"Vimeo";url:string;watchUrl:string};
export function resolveTrustedVideoEmbed(value:string,muted:boolean,origin:string):TrustedVideoEmbed|null{
 try{
  const url=new URL(value),host=url.hostname.toLowerCase(),parts=url.pathname.split("/").filter(Boolean);
  if(url.protocol!=="https:"||url.username||url.password||url.port)return null;
  const youtubeHosts=["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com","youtu.be"];
  if(youtubeHosts.includes(host)){
   const id=host==="youtu.be"?(parts.length===1?parts[0]:""):url.pathname==="/watch"&&parts.length===1?url.searchParams.get("v")||"":parts.length===2&&["embed","shorts","live"].includes(parts[0])?parts[1]:"";
   if(!/^[A-Za-z0-9_-]{11}$/.test(id))return null;
   const params=new URLSearchParams({autoplay:"1",mute:muted?"1":"0",playsinline:"1",controls:"1",loop:"1",playlist:id,enablejsapi:"1",origin});
   return {provider:"YouTube",url:"https://www.youtube-nocookie.com/embed/"+encodeURIComponent(id)+"?"+params.toString(),watchUrl:"https://www.youtube.com/watch?v="+encodeURIComponent(id)};
  }
  if(host==="www.blogger.com"&&url.pathname==="/video.g"){
   const token=url.searchParams.get("token")||"";
   if(token.length<8||token.length>4096)return null;
   // Blogger documents the native tokenized iframe and its built-in controls,
   // but not YouTube-style autoplay/mute/playsinline URL parameters. Preserve
   // only the signed token and optional blog origin; let Blogger own playback.
   const params=new URLSearchParams({token});
   const sourceOrigin=url.searchParams.get("origin")||"";
   if(sourceOrigin&&/^[a-z0-9.-]{1,253}$/i.test(sourceOrigin))params.set("origin",sourceOrigin);
   const nativeUrl="https://www.blogger.com/video.g?"+params.toString();
   return {provider:"Blogger",url:nativeUrl,watchUrl:nativeUrl};
  }
  if(["vimeo.com","www.vimeo.com"].includes(host)&&parts.length===1&&/^[0-9]+$/.test(parts[0])){
   const params=new URLSearchParams({autoplay:"1",muted:muted?"1":"0",playsinline:"1",controls:"1",loop:"1"});
   return {provider:"Vimeo",url:"https://player.vimeo.com/video/"+parts[0]+"?"+params.toString(),watchUrl:"https://vimeo.com/"+parts[0]};
  }
  if(host==="player.vimeo.com"&&parts.length===2&&parts[0]==="video"&&/^[0-9]+$/.test(parts[1])){
   const params=new URLSearchParams({autoplay:"1",muted:muted?"1":"0",playsinline:"1",controls:"1",loop:"1"});
   return {provider:"Vimeo",url:"https://player.vimeo.com/video/"+parts[1]+"?"+params.toString(),watchUrl:"https://vimeo.com/"+parts[1]};
  }
  return null;
 }catch{return null}
}
