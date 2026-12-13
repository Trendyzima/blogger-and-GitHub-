export interface YouTubeSyncEnv {
  DB: D1Database;
  BLOGGER_CLIENT_ID: string;
  BLOGGER_CLIENT_SECRET: string;
}
export interface YouTubeSyncDeps {
  youtubeAccessToken(userId: string): Promise<string>;
  bloggerAccessToken(userId: string): Promise<string>;
}
type Channel = { id: string; title: string; uploadsPlaylistId: string };
type YouTubePage = { nextPageToken?: string; items?: Array<{ snippet?: { resourceId?: { videoId?: string }; title?: string; description?: string; publishedAt?: string; thumbnails?: Record<string,{url?:string}> }; contentDetails?: { videoId?: string } }> };
type Video = { id: string; snippet?: { title?: string; description?: string; publishedAt?: string; channelId?: string; thumbnails?: Record<string,{url?:string}> }; status?: { privacyStatus?: string; embeddable?: boolean } };

const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const API = "https://www.googleapis.com/youtube/v3/";

async function youtubeJson<T>(url: URL, token: string): Promise<T> {
  const response = await fetch(url.href, { headers: { authorization: "Bearer " + token, accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(12000) });
  if (!response.ok) { await response.body?.cancel(); throw new Error("youtube_http_" + response.status); }
  if (!response.body) throw new Error("youtube_response_empty");
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>MAX_PAGE_BYTES){await reader.cancel();throw new Error("youtube_response_too_large")}chunks.push(part.value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(bytes)) as T;
}
function apiUrl(path: string, params: Record<string,string>) {
  const url = new URL(path, API);
  for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
  return url;
}
export async function discoverYouTubeChannel(accessToken: string): Promise<Channel> {
  const data = await youtubeJson<{items?:Array<{id?:string;snippet?:{title?:string};contentDetails?:{relatedPlaylists?:{uploads?:string}}}>}>(apiUrl("channels", {part:"id,snippet,contentDetails",mine:"true",maxResults:"1"}), accessToken);
  const channel = data.items?.[0];
  const id = String(channel?.id || ""), uploadsPlaylistId = String(channel?.contentDetails?.relatedPlaylists?.uploads || "");
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(id) || !/^[A-Za-z0-9_-]{10,80}$/.test(uploadsPlaylistId)) throw new Error("youtube_channel_not_found");
  return { id, title: String(channel?.snippet?.title || "").slice(0,160), uploadsPlaylistId };
}
function escapeHtml(value: string) {
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function chooseThumbnail(video: Video) {
  const t=video.snippet?.thumbnails||{};
  return t.maxres?.url||t.standard?.url||t.high?.url||t.medium?.url||t.default?.url||"";
}
function bloggerContent(video: Video) {
  const id=String(video.id);
  const title=String(video.snippet?.title||"YouTube video").slice(0,300);
  const description=String(video.snippet?.description||"").slice(0,5000);
  const safeDescription=escapeHtml(description).replace(/\r?\n/g,"<br>");
  const thumbnail=chooseThumbnail(video);
  const image=thumbnail && /^https:\/\//i.test(thumbnail) ? '<p><img src="'+escapeHtml(thumbnail)+'" alt="'+escapeHtml(title)+'"></p>' : "";
  return '<div class="testagram-youtube-video" data-youtube-video-id="'+id+'"><iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/'+id+'" title="'+escapeHtml(title)+'" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>'+image+(description?'<p>'+safeDescription+'</p>':"")+'<p>Originally published on <a href="https://www.youtube.com/watch?v='+id+'" rel="nofollow noopener">YouTube</a>.</p>';
}
async function bloggerRequest(url: URL, token: string, init: RequestInit = {}) {
  const response = await fetch(url.href,{...init,headers:{authorization:"Bearer "+token,accept:"application/json",...(init.headers||{})},redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!response.ok){await response.body?.cancel();throw new Error("blogger_http_"+response.status)}
  return response;
}
async function listPublicVideos(ids: string[], token: string): Promise<Video[]> {
  if(!ids.length)return [];
  const data=await youtubeJson<{items?:Video[]}>(apiUrl("videos",{part:"id,snippet,status",id:ids.join(","),maxResults:String(Math.min(50,ids.length))}),token);
  return (data.items||[]).filter(v=>VIDEO_ID.test(String(v.id||"")));
}
async function setBloggerPostVisibility(blogId:string,postId:string,token:string,publish:boolean) {
  const url=new URL("https://www.googleapis.com/blogger/v3/blogs/"+encodeURIComponent(blogId)+"/posts/"+encodeURIComponent(postId)+(publish?"/publish":"/revert"));
  await bloggerRequest(url,token,{method:"POST"});
}
async function publishVideoToBlogger(env: YouTubeSyncEnv,userId: string,blogId: string,token: string,video: Video) {
  const id=String(video.id),title=String(video.snippet?.title||"YouTube video").slice(0,300);
  const content=bloggerContent(video);
  const url=new URL("https://www.googleapis.com/blogger/v3/blogs/"+encodeURIComponent(blogId)+"/posts/");
  url.searchParams.set("isDraft","false");url.searchParams.set("fetchBody","true");
  const response=await bloggerRequest(url,token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind:"blogger#post",title,content,labels:["Testagram","YouTube","YouTube Sync"]})});
  const post=await response.json() as {id?:string;url?:string};
  const postId=String(post.id||"");
  if(!/^\d{5,30}$/.test(postId))throw new Error("blogger_post_id_missing");
  await env.DB.prepare("INSERT INTO youtube_video_posts(owner_id,blog_id,video_id,blogger_post_id,blogger_post_url,title,source_updated_at,source_status) VALUES(?,?,?,?,?,?,?,'public') ON CONFLICT(owner_id,blog_id,video_id) DO UPDATE SET blogger_post_id=excluded.blogger_post_id,blogger_post_url=excluded.blogger_post_url,title=excluded.title,source_updated_at=excluded.source_updated_at,source_status='public',last_seen_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP")
    .bind(userId,blogId,id,postId,String(post.url||""),title,String(video.snippet?.publishedAt||"")).run();
}
export async function syncYouTubeCreatorContent(env: YouTubeSyncEnv,deps: YouTubeSyncDeps,options: {limit?:number;pagesPerBlog?:number} = {}) {
  const limit=Math.max(1,Math.min(20,Math.floor(options.limit||5)));
  const pagesPerBlog=Math.max(1,Math.min(3,Math.floor(options.pagesPerBlog||2)));
  const accounts=await env.DB.prepare("SELECT y.user_id,y.channel_id,y.uploads_playlist_id,cb.blog_id FROM youtube_credentials y JOIN (SELECT user_id,MIN(blog_id) AS blog_id FROM connected_blogs GROUP BY user_id) cb ON cb.user_id=y.user_id WHERE y.sync_enabled=1 ORDER BY y.updated_at LIMIT ?").bind(limit).all<{user_id:string;channel_id:string;uploads_playlist_id:string;blog_id:string}>();
  let scanned=0,published=0,skipped=0,failed=0;
  for(const account of accounts.results||[]){
    const lease=await env.DB.prepare("INSERT INTO youtube_sync_state(user_id,blog_id,lease_until) VALUES(?,?,?) ON CONFLICT(user_id,blog_id) DO UPDATE SET lease_until=excluded.lease_until,updated_at=CURRENT_TIMESTAMP WHERE youtube_sync_state.lease_until<?")
      .bind(account.user_id,account.blog_id,Math.floor(Date.now()/1000)+240,Math.floor(Date.now()/1000)).run();
    if(Number(lease.meta?.changes||0)!==1)continue;
    try{
      const youtubeToken=await deps.youtubeAccessToken(account.user_id),bloggerToken=await deps.bloggerAccessToken(account.user_id);
      const state=await env.DB.prepare("SELECT page_token,backfill_complete FROM youtube_sync_state WHERE user_id=? AND blog_id=?").bind(account.user_id,account.blog_id).first<{page_token:string|null;backfill_complete:number}>();
      let pageToken=Number(state?.backfill_complete||0)===1?null:String(state?.page_token||"")||null,complete=Number(state?.backfill_complete||0)===1;
      for(let page=0;page<pagesPerBlog;page++){
        const params:Record<string,string>={part:"snippet,contentDetails",playlistId:account.uploads_playlist_id,maxResults:"50"};
        if(pageToken)params.pageToken=pageToken;
        const data=await youtubeJson<YouTubePage>(apiUrl("playlistItems",params),youtubeToken);
        const ids=(data.items||[]).map(item=>String(item.contentDetails?.videoId||item.snippet?.resourceId?.videoId||"")).filter(id=>VIDEO_ID.test(id));
        scanned+=ids.length;
        const videos=await listPublicVideos(ids,youtubeToken);
        const byId=new Map(videos.map(video=>[video.id,video]));
        for(const videoId of ids){
          const video=byId.get(videoId);
          const existing=await env.DB.prepare("SELECT blogger_post_id,source_status FROM youtube_video_posts WHERE owner_id=? AND blog_id=? AND video_id=?").bind(account.user_id,account.blog_id,videoId).first<{blogger_post_id:string;source_status:string}>();
          const eligible=!!video&&video.status?.privacyStatus==="public"&&video.status?.embeddable===true;
          if(!eligible){
            skipped++;
            if(existing&&existing.source_status!=="unavailable"){
              await setBloggerPostVisibility(account.blog_id,existing.blogger_post_id,bloggerToken,false);
              await env.DB.prepare("UPDATE youtube_video_posts SET source_status='unavailable',updated_at=CURRENT_TIMESTAMP WHERE owner_id=? AND blog_id=? AND video_id=?").bind(account.user_id,account.blog_id,videoId).run();
            }
            continue;
          }
          if(existing){
            if(existing.source_status==="unavailable")await setBloggerPostVisibility(account.blog_id,existing.blogger_post_id,bloggerToken,true);
            await env.DB.prepare("UPDATE youtube_video_posts SET last_seen_at=CURRENT_TIMESTAMP,source_status='public',updated_at=CURRENT_TIMESTAMP WHERE owner_id=? AND blog_id=? AND video_id=?").bind(account.user_id,account.blog_id,videoId).run();
            continue;
          }
          await publishVideoToBlogger(env,account.user_id,account.blog_id,bloggerToken,video!);published++;
        }
        const next=String(data.nextPageToken||"");
        if(next&&next===pageToken)throw new Error("youtube_pagination_cursor_did_not_advance");
        pageToken=next||null;
        if(!pageToken){complete=true;break}
      }
      await env.DB.prepare("UPDATE youtube_sync_state SET page_token=?,backfill_complete=?,lease_until=0,last_synced_at=CURRENT_TIMESTAMP,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND blog_id=?")
        .bind(pageToken,complete?1:0,account.user_id,account.blog_id).run();
    }catch(error){
      failed++;
      await env.DB.prepare("UPDATE youtube_sync_state SET lease_until=0,last_error_code=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND blog_id=?")
        .bind((error instanceof Error?error.message:"youtube_sync_failed").slice(0,100),account.user_id,account.blog_id).run().catch(()=>{});
      console.warn("YouTube creator synchronization failed",error instanceof Error?error.message:"unknown");
    }
  }
  return {accounts:(accounts.results||[]).length,scanned,published,skipped,failed};
}
