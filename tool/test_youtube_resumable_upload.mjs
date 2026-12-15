import test from "node:test";
import assert from "node:assert/strict";
import { createYouTubeResumableSession, inspectYouTubeUploadedVideo, isSafeYouTubeResumableSessionUrl, sendYouTubeResumableChunk, validateYouTubeUploadMetadata, YOUTUBE_UPLOAD_CHUNK_BYTES } from "../worker/youtube-upload.ts";
import { extractBloggerMediaReferences, extractYouTubeVideoIds, validateBloggerPostInput } from "../worker/publishing.ts";
import { fingerprintYouTubeFile, YOUTUBE_FILE_FINGERPRINT_CHUNK_BYTES } from "../src/youtube-file-fingerprint.ts";
import { readFileSync } from "node:fs";
const workerSource = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const composerSource = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const uploaderSource = readFileSync(new URL("../src/YouTubeVideoUploader.tsx", import.meta.url), "utf8");

test("file fingerprint is stable, content-sensitive and bounded to upload-sized blocks",async()=>{
 const first=new Blob([new Uint8Array([1,2,3,4,5])]);
 const same=new Blob([new Uint8Array([1,2,3,4,5])]);
 const different=new Blob([new Uint8Array([1,2,3,4,6])]);
 const a=await fingerprintYouTubeFile(first);
 assert.match(a,/^[a-f0-9]{64}$/);
 assert.equal(await fingerprintYouTubeFile(same),a);
 assert.notEqual(await fingerprintYouTubeFile(different),a);
 const large=new Blob([new Uint8Array(YOUTUBE_FILE_FINGERPRINT_CHUNK_BYTES+3)]);
 assert.match(await fingerprintYouTubeFile(large),/^[a-f0-9]{64}$/);
});
test("upload metadata is bounded and privacy is explicit",()=>{
 assert.deepEqual(validateYouTubeUploadMetadata({title:"  A video  ",description:"hello",privacyStatus:"public"}),{title:"A video",description:"hello",privacyStatus:"public",madeForKids:false});
 assert.equal(validateYouTubeUploadMetadata({title:"",description:"",privacyStatus:"public"}),null);
 assert.equal(validateYouTubeUploadMetadata({title:"x",description:"",privacyStatus:"everyone"}),null);
 assert.equal(validateYouTubeUploadMetadata({title:"x",description:"",privacyStatus:"public",madeForKids:"yes"}),null);
});
test("resumable session URL is restricted to the exact Google upload endpoint",()=>{
 assert.equal(isSafeYouTubeResumableSessionUrl("https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc"),true);
 assert.equal(isSafeYouTubeResumableSessionUrl("https://attacker.example/upload/youtube/v3/videos?upload_id=abc"),false);
 assert.equal(isSafeYouTubeResumableSessionUrl("http://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc"),false);
});
test("creates a YouTube session with member channel metadata and byte contract",async()=>{
 let call;
 const session="https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc";
 const url=await createYouTubeResumableSession({accessToken:"token",channelId:"UC_creator_123",metadata:{title:"Video",description:"Desc",privacyStatus:"public",madeForKids:false},mimeType:"video/mp4",totalBytes:123456,fetcher:async(u,i)=>{call={url:u,init:i};return new Response(null,{status:200,headers:{location:session}})}});
 assert.equal(url,session);
 assert.equal(call.init.headers["x-upload-content-length"],"123456");
 assert.equal(call.init.headers["x-upload-content-type"],"video/mp4");
 assert.equal(validateYouTubeUploadMetadata({title:"x",description:"",privacyStatus:"public"}).title,"x");
 assert.equal(JSON.parse(call.init.body).status.privacyStatus,"public");
 assert.equal(new URL(call.url).searchParams.get("uploadType"),"resumable");
});
test("chunk acknowledgement parses YouTube Range and validates byte alignment",async()=>{
 const result=await sendYouTubeResumableChunk({sessionUrl:"https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc",accessToken:"token",contentRange:"bytes 0-8388607/16777216",contentLength:YOUTUBE_UPLOAD_CHUNK_BYTES,body:new ReadableStream({start(c){c.enqueue(new Uint8Array(1));c.close()}}),fetcher:async()=>new Response(null,{status:308,headers:{range:"bytes=0-8388607"}})});
 assert.deepEqual(result,{complete:false,acknowledgedBytes:YOUTUBE_UPLOAD_CHUNK_BYTES});
});
test("completed upload returns only a syntactically valid provider video ID",async()=>{
 const result=await sendYouTubeResumableChunk({sessionUrl:"https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc",accessToken:"token",contentRange:"bytes 0-3/4",contentLength:4,body:new ReadableStream({start(c){c.enqueue(new Uint8Array(4));c.close()}}),fetcher:async()=>Response.json({id:"abcdefghijk"},{status:201})});
 assert.deepEqual(result,{complete:true,videoId:"abcdefghijk"});
});
test("video verification fails closed on a different channel and waits for processing",async()=>{
 const response={items:[{snippet:{channelId:"UC_creator_123"},status:{privacyStatus:"public",embeddable:true,uploadStatus:"uploaded"},processingDetails:{processingStatus:"processing"}}]};
 const result=await inspectYouTubeUploadedVideo({accessToken:"token",videoId:"abcdefghijk",expectedChannelId:"UC_creator_123",fetcher:async()=>Response.json(response)});
 assert.equal(result.state,"processing");
 await assert.rejects(()=>inspectYouTubeUploadedVideo({accessToken:"token",videoId:"abcdefghijk",expectedChannelId:"UC_other_123",fetcher:async()=>Response.json(response)}),/does not belong/);
});
test("verified public media requires processed, embeddable provider status",async()=>{
 const response={items:[{snippet:{channelId:"UC_creator_123",title:"Uploaded",description:"Desc",channelTitle:"Creator",publishedAt:"2026-12-15T00:00:00Z",thumbnails:{high:{url:"https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"}}},status:{privacyStatus:"public",embeddable:true,uploadStatus:"processed",madeForKids:false},processingDetails:{processingStatus:"succeeded"}}]};
 const result=await inspectYouTubeUploadedVideo({accessToken:"token",videoId:"abcdefghijk",expectedChannelId:"UC_creator_123",fetcher:async()=>Response.json(response)});
 assert.equal(result.state,"succeeded");assert.equal(result.title,"Uploaded");assert.equal(result.privacyStatus,"public");assert.equal(result.embeddable,true);assert.equal(result.madeForKids,false);
});

test("Worker requires member upload scope and exposes verified upload-to-feed contract",()=>{
 assert.ok(workerSource.includes('scope:YOUTUBE_READONLY_SCOPE+" "+YOUTUBE_UPLOAD_SCOPE'));
 assert.ok(workerSource.includes("youtubeUploadAccessToken"));
 assert.ok(workerSource.includes("encrypted_session_url"));
 assert.ok(workerSource.includes("file_fingerprint"));
 assert.ok(workerSource.includes("prior.file_fingerprint!==fileFingerprint"));
 assert.ok(workerSource.includes("Number(prior.made_for_kids)!==(metadata.madeForKids?1:0)"));
 assert.ok(workerSource.includes("prior.channel_id!==connection.channel_id"));
 assert.ok(workerSource.includes("youtubeUploadTokenCache.size>2000"));
 assert.ok(workerSource.includes("fileFingerprint:job.file_fingerprint||\"\""));
 assert.ok(workerSource.includes("channelId:job.channel_id"));
 assert.ok(workerSource.includes("mimeType:job.mime_type"));
 assert.ok(uploaderSource.includes("file.type.toLowerCase() + \":\" + encodeURIComponent(title.trim()"));
 assert.ok(workerSource.includes("inspectYouTubeUploadedVideo"));
 assert.ok(workerSource.includes("is_testagram_upload=1"));
 assert.ok(workerSource.includes("OR is_testagram_upload=1"));
 assert.ok(workerSource.includes("uploadEnabled:!!connection"));
 assert.ok(workerSource.includes('String(connection.granted_scopes||"").trim().split(" ").filter(Boolean).includes(YOUTUBE_UPLOAD_SCOPE)'));
 assert.ok(workerSource.includes("declaredLength!==null&&Number(declaredLength)!==length"));
 assert.ok(workerSource.includes("Video chunk exceeded its declared byte range"));
 assert.ok(workerSource.includes("is_testagram_upload=1"));
});

test("verified YouTube videos can be embedded in a member-owned Blogger post without pretending to be Blogger assets",()=>{
 const embed="https://www.youtube-nocookie.com/embed/abcdefghijk";
 const html='<p>My new video</p><p><iframe src="'+embed+'" title="My video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></p>';
 const checked=validateBloggerPostInput({blogId:"123456789",title:"My video",content:html,labels:[],draft:false});
 assert.equal(checked.ok,true);
 assert.deepEqual(extractYouTubeVideoIds(html),["abcdefghijk"]);
 assert.deepEqual(extractBloggerMediaReferences(html),[]);
 assert.equal(validateBloggerPostInput({blogId:"123456789",title:"Unsafe",content:'<iframe src="https://attacker.example/embed/abcdefghijk"></iframe>',labels:[]}).ok,false);
});

test("Blogger Worker verifies YouTube video ownership, public processing and the connected member channel",()=>{
 assert.match(workerSource,/extractYouTubeVideoIds\(b\.content\)/);
 assert.match(workerSource,/JOIN youtube_connections c ON c\.user_id=v\.owner_id AND c\.channel_id=v\.channel_id/);
 assert.match(workerSource,/v\.owner_id=\? AND v\.privacy_status='public' AND v\.embeddable=1 AND v\.is_testagram_upload=1/);
});

test("successful public YouTube upload is carried into the Blogger composer and auto-published",()=>{
 assert.ok(composerSource.includes('setDraftVideoUrl("https://www.youtube-nocookie.com/embed/"+result.videoId)'));
 assert.match(composerSource,/setPublishAfterUpload\(true\)/);
 assert.match(composerSource,/result\.privacyStatus!=="public"\|\|!result\.listedInPublicFeed/);
 assert.match(composerSource,/if\(videoUrl&&!videoUrl\.startsWith\("https:\/\/www\.youtube-nocookie\.com\/embed\/"\)\)/);
});
