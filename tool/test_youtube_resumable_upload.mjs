import test from "node:test";
import assert from "node:assert/strict";
import { createYouTubeResumableSession, inspectYouTubeUploadedVideo, isSafeYouTubeResumableSessionUrl, sendYouTubeResumableChunk, validateYouTubeUploadMetadata, YOUTUBE_UPLOAD_CHUNK_BYTES } from "../worker/youtube-upload.ts";
import { readFileSync } from "node:fs";
const workerSource = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");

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
 assert.ok(workerSource.includes("inspectYouTubeUploadedVideo"));
 assert.ok(workerSource.includes("is_testagram_upload=1"));
 assert.ok(workerSource.includes("OR is_testagram_upload=1"));
 assert.ok(workerSource.includes("uploadEnabled:!!connection"));
 assert.ok(workerSource.includes("declaredLength!==null&&Number(declaredLength)!==length"));
 assert.ok(workerSource.includes("Video chunk exceeded its declared byte range"));
 assert.ok(workerSource.includes("is_testagram_upload=1"));
});
