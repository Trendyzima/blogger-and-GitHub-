import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const component=readFileSync(new URL("../src/ProfileAvatarUpload.tsx",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const orchestrator=readFileSync(new URL("../src/media-upload-orchestrator.ts",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
test("profile avatar delegates to the shared Blogger media picker",()=>{
 assert.match(component,/BloggerMediaPicker/);
 assert.match(component,/purpose="Profile avatar"/);
 assert.match(component,/onSelect=\{onSelect\}/);
 assert.ok(!component.includes("fetch("));
 assert.ok(!component.includes("body:file"));
 assert.match(component,/onSelect=\{onSelect\}/);
});
test("profile avatar only receives verified owned Blogger media",()=>{
 for(const value of ["/api/media/draft-sync","/api/media/upload-status?key=","/api/media?blogId=",'statusData.uploadStatus !== "verified"',"item.blog_id === pending.blogId",'item.mime_type.startsWith(pending.mediaType + "/")',"https:"]) assert.ok(orchestrator.includes(value),"missing verification guard: "+value);
 assert.ok(component.includes("BloggerMediaAsset"));
 assert.ok(component.includes("onSelect={onSelect}"));
 assert.ok(!component.includes("onSelect(preview"));
 assert.match(worker,/avatarMediaAssetId\?:string;coverMediaAssetId\?:string/);
 assert.match(worker,/resolveOwnedProfileImage=async\(assetId\?:string,legacyUrl\?:string,previousUrl\?:string\)/);
 assert.match(worker,/Profile photos and covers must be selected from your verified Blogger image library/);
});

test("profile studio supports member-owned Blogger avatar and cover uploads end to end",()=>{
 assert.match(app,/purpose="Profile cover image" mediaType="image"/);
 assert.match(app,/ProfileAvatarUpload apiBase=\{API_BASE\} ownerId=\{accountUser\.id\}/);
 assert.match(app,/avatarMediaAssetId:profileAvatarMediaAssetId\|\|undefined/);
 assert.match(app,/coverMediaAssetId:profileCoverMediaAssetId\|\|undefined/);
 assert.match(app,/Use \"\+a\.filename\+\" as profile cover/);
 assert.match(worker,/b\.clearAvatar\?null:await resolveOwnedProfileImage\(b\.avatarMediaAssetId,b\.avatarUrl,existingBranding\?\.avatar_url\)/);
 assert.match(worker,/b\.clearCover\?null:await resolveOwnedProfileImage\(b\.coverMediaAssetId,b\.coverUrl,existingDetails\?\.cover_url\)/);
 assert.match(worker,/if\(avatarUrl\)statements\.push\(e\.DB\.prepare\("INSERT INTO member_profile_branding/);
 assert.match(worker,/else statements\.push\(e\.DB\.prepare\("DELETE FROM member_profile_branding/);
 assert.match(worker,/customAvatarUrl:profile\?\.profile_avatar_url\|\|""/);
 assert.match(app,/clearAvatar:profileAvatarCleared,clearCover:profileCoverCleared/);
 assert.match(app,/setProfileAvatarUrl\(d\.customAvatarUrl\|\|""\)/);
 assert.match(app,/setProfileCoverUrl\(d\.coverUrl\|\|""\)/);
 assert.match(app,/accountUser\?\.customAvatarUrl\]\)/,"profile editor must resync when the canonical custom avatar changes even if the Google fallback URL is unchanged");
 assert.match(app,/setProfileAvatarCleared\(true\)/);
 assert.match(app,/setProfileCoverCleared\(true\)/);
 assert.match(worker,/member_profile_details\(user_id,website,location,cover_url\)/);
});


test("saving a profile photo broadcasts the canonical avatar update to mounted profile surfaces",()=>{
 assert.match(app,/new CustomEvent\("testagram:profile-updated"/);
 assert.match(app,/userId:accountUser\.id,profileUrl:d\.profileUrl[\s\S]*?avatarUrl:d\.customAvatarUrl\|\|d\.avatarUrl/);
 const profiles=readFileSync(new URL("../src/member-pages.tsx",import.meta.url),"utf8");
 assert.match(profiles,/window\.addEventListener\("testagram:profile-updated"/);
 assert.match(profiles,/setProfileRefreshKey\(value=>value\+1\)/);
 assert.match(profiles,/\[apiBase,signedIn,query,profileRefreshKey\]/);
 assert.match(profiles,/\[apiBase,userId,profileRefreshKey\]/);
 assert.match(profiles,/cache:"no-store"/);
 assert.match(profiles,/setInterval\(\(\)=>void refresh\(\),30000\)/);
 assert.match(profiles,/window\.addEventListener\("focus",onFocus\)/);
 assert.match(profiles,/document\.addEventListener\("visibilitychange",onVisibility\)/);
 assert.match(profiles,/setInterval\(refresh,60000\)/);

});

test("profile avatar updates synchronize all mounted first-party surfaces",()=>{
 assert.match(app,/setAccountUser\(v=>v\?\{\.\.\.v,[\s\S]*?avatarUrl:d\.customAvatarUrl\|\|d\.avatarUrl/);
 assert.match(app,/setPosts\(items=>items\.map\(post=>post\.authorUrl===\(detail\.profileUrl\|\|accountUser\.profileUrl\)\?/);
 assert.match(app,/setComments\(items=>items\.map\(comment=>comment\.user_id===detail\.userId\?/);
 assert.match(app,/setNotifications\(items=>items\.map\(notification=>notification\.actor_id===detail\.userId\?/);
 assert.match(app,/setMessages\(items=>items\.map\(message=>message\.user_id===detail\.userId/);
 assert.match(app,/setMessageMembers\(items=>items\.map\(member=>member\.id===detail\.userId\?/);
 assert.match(app,/setMutedUsers\(items=>items\.map\(member=>member\.id===detail\.userId\?/);
 const profiles=readFileSync(new URL("../src/member-pages.tsx",import.meta.url),"utf8");
 assert.match(profiles,/setConnections\(items=>items\.map\(item=>item\.id===userId\?/);
});

test("Worker member-generated avatar responses always prefer the custom Blogger profile photo",()=>{
 assert.match(worker,/COALESCE\(pb\.avatar_url,u\.avatar_url\) AS avatar_url,'local' AS source/);
 assert.match(worker,/FROM social_comments c JOIN users u ON u\.id=c\.user_id LEFT JOIN member_profile_branding pb ON pb\.user_id=u\.id/);
 assert.match(worker,/COALESCE\(pb\.avatar_url,u\.avatar_url\) AS avatar_url,1 AS event_count/);
 assert.match(worker,/LEFT JOIN member_profile_branding pb ON pb\.user_id=u\.id WHERE n\.user_id/);
 assert.match(worker,/COALESCE\(usrpb\.avatar_url,usr\.avatar_url\) AS avatar_url FROM notification_events/);
 assert.match(worker,/LEFT JOIN member_profile_branding usrpb ON usrpb\.user_id=usr\.id/);
 assert.match(worker,/COALESCE\(pb\.avatar_url,u\.avatar_url\) AS avatar_url,sp\.username/);
});
test("nested conversation replies refresh a member avatar without reopening the thread",()=>{
 assert.match(app,/setItems\(items=>items\.map\(item=>item\.user_id===accountUserId/);
});

test("every Worker SQL projection of a local user's avatar resolves the custom profile image first",()=>{
 const statements=[...worker.matchAll(/e\.DB\.prepare\("((?:\\.|[^"\\])*)"\)/g)].map(match=>match[1]);
 const projections=statements.filter(sql=>sql.includes("u.avatar_url"));
 assert.ok(projections.length>=25,"expected broad coverage of member avatar queries");
 for(const sql of projections) assert.match(sql,/COALESCE\((?:pb|b)\.avatar_url,u\.avatar_url\)/,"stale Google-only avatar query: "+sql.slice(0,180));
});

test("profile save queues a current ActivityPub actor Update without changing actor identity",()=>{
 assert.match(worker,/publishLocalActorProfileUpdate\(e,me\.id\)/);
 assert.match(worker,/federationActorUpdateQueued/);
 const federation=readFileSync(new URL("../worker/federation.ts",import.meta.url),"utf8");
 assert.match(federation,/type:"Update",[\s\S]*?object:actor/);
 assert.match(federation,/cc:\[profile\.actor_url\+"\/followers"\]/);
 assert.match(federation,/caches\.default\.delete\(publicDiscoveryCacheKey/);
});

assert.match(app,/detail\.customAvatarUrl\|\|detail\.avatarUrl\|\|null/,'mounted views must prefer the canonical custom Blogger avatar over the Google fallback');
assert.match(app,/customAvatarUrl\|\|accountUser\.avatarUrl/,'web navigation and profile previews must render the canonical custom avatar first');

test("profile changes synchronize across tabs and refresh from the member API when Android or desktop returns to the app",()=>{
 assert.match(app,/new BroadcastChannel\(PROFILE_SYNC_CHANNEL\)/);
 assert.match(app,/channel\.postMessage\(detail\)/);
 assert.match(app,/const applyRemoteProfileUpdate=\(raw:unknown\)=>\{applyProfileUpdate\(raw\);window\.dispatchEvent\(new CustomEvent\("testagram:profile-updated"/);
 assert.match(app,/window\.addEventListener\("storage",handleStorage\)/);
 assert.match(app,/window\.addEventListener\("focus",refreshFromServer\)/);
 assert.match(app,/window\.addEventListener\("pageshow",refreshFromServer\)/);
 assert.match(app,/document\.addEventListener\("visibilitychange",onVisibility\)/);
 assert.match(app,/fetch\(API_BASE\+"\/api\/me",\{credentials:"include",cache:"no-store"\}\)/);
 assert.match(app,/previousProfileUrl:accountUser\.profileUrl/);
 assert.match(app,/previousUsername:accountUser\.username/);
 assert.match(app,/previousUrls\.has\(post\.authorUrl\)/);
 assert.match(app,/previousNames\.has\(post\.handle\.replace/);
});
test("completed YouTube uploads clear their persisted resume token even when recovered as already succeeded",()=>{
 const uploader=readFileSync(new URL("../src/YouTubeVideoUploader.tsx",import.meta.url),"utf8");
 assert.match(uploader,/if \(status\.status === "succeeded"\) \{\s*try \{ localStorage\.removeItem\(uploadStorageKey\); localStorage\.removeItem\(uploadStorageKey \+ ":key"\); \} catch \{\}/);
 assert.match(uploader,/aria-live="polite" aria-atomic="true"/);
});
