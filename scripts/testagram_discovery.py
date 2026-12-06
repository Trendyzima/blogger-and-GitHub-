#!/usr/bin/env python3
"""Build static Testagram discovery intelligence from the canonical public Blogger feed.

No Testagram API, database, or VPS access. Output is a static JSON asset consumed by
the existing frontend. Signals are content frequency and recency only; never engagement.
"""
from __future__ import annotations
import argparse, html, json, re, sys, urllib.error, urllib.parse, urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOG_URL = "https://hotladiesprettynyash.blogspot.com"
OUTPUT = ROOT / "public" / "discovery" / "trending.json"
STOP = set("""about after again against all also although always among an and any are around as at away back be because been before being below between both but by can could did do does doing down during each either else ever every few for from further get got had has have having he her here hers herself him himself his how however i if in into is it its itself just less many may me might more most much must my myself neither no nor not of off on once one only or other our ours ourselves out over own same she should since so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with within without would you your yours yourself yourselves the a an""".split())

class StripHTML(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts=[]
    def handle_data(self, data): self.parts.append(data)
    def text(self): return " ".join(self.parts)

def clean_text(value: str) -> str:
    parser=StripHTML()
    try: parser.feed(value or "")
    except Exception: pass
    return html.unescape(" ".join(parser.parts))

def parse_feed_payload(raw: str):
    try:
        data=json.loads(raw)
    except json.JSONDecodeError:
        match=re.match(r"^\s*[A-Za-z_$][\w.$]*\s*\((.*)\)\s*;?\s*$",raw,re.S)
        if not match: raise RuntimeError("Blogger returned an unrecognized feed response (expected JSON or JSONP)")
        data=json.loads(match.group(1))
    feed=data.get("feed") if isinstance(data,dict) else None
    if not isinstance(feed,dict): raise RuntimeError("Blogger feed response did not contain a feed object")
    entries=feed.get("entry",[])
    if not isinstance(entries,list): raise RuntimeError("Blogger feed entries were not a list")
    return entries

def fetch_feed():
    base=BLOG_URL+"/feeds/posts/default?"
    common={"max-results":100,"orderby":"published"}
    last_error=None
    for alt in ("json-in-script","json"):
        params={**common,"alt":alt}
        if alt=="json-in-script": params["callback"]="testagramDiscovery"
        url=base+urllib.parse.urlencode(params)
        req=urllib.request.Request(url,headers={"User-Agent":"Testagram-Discovery/1.0","Accept":"application/javascript, application/json"})
        try:
            with urllib.request.urlopen(req,timeout=25) as response:
                if response.status != 200: raise RuntimeError(f"Blogger feed returned HTTP {response.status}")
                content_type=response.headers.get("Content-Type","unknown")
                raw=response.read(4_000_000).decode("utf-8")
            try:
                entries=parse_feed_payload(raw)
            except Exception as parse_error:
                sample=raw[:180].replace("\\n"," ").replace("\\r"," ")
                raise RuntimeError(f"{parse_error}; content-type={content_type}; response-start={sample!r}") from parse_error
            if entries: return entries
        except Exception as exc:
            last_error=exc
    if last_error: raise RuntimeError(f"Could not read the canonical public Blogger feed: {last_error}") from last_error
    return []

def build_snapshot(entries, now=None):
    now=now or datetime.now(timezone.utc)
    tags=defaultdict(lambda:{"count":0,"score":0.0,"last_seen":""})
    words=defaultdict(lambda:{"count":0,"score":0.0,"last_seen":""})
    analyzed=0
    for entry in entries:
        published=(entry.get("published") or {}).get("$t","")
        try: age=max(0.0,(now-datetime.fromisoformat(published.replace("Z","+00:00"))).total_seconds()/86400)
        except (ValueError,TypeError): age=30.0
        # Recency decay gives newer discussions more weight without fabricating popularity.
        weight=1.0/(1.0+age/7.0)
        last_seen=published
        analyzed+=1
        for category in entry.get("category",[]) or []:
            raw=(category.get("term") or "").strip()
            tag=re.sub(r"[^\w-]","",raw,flags=re.UNICODE).strip("-_")
            if len(tag)<2: continue
            key=tag.casefold()
            tags[key]["tag"]=tag; tags[key]["count"]+=1; tags[key]["score"]+=weight
            if last_seen>tags[key]["last_seen"]: tags[key]["last_seen"]=last_seen
        title=clean_text((entry.get("title") or {}).get("$t","")).casefold()
        for token in re.findall(r"[\w-]{3,}",title,flags=re.UNICODE):
            if token in STOP or token.isdigit(): continue
            words[token]["term"]=token; words[token]["count"]+=1; words[token]["score"]+=weight
            if last_seen>words[token]["last_seen"]: words[token]["last_seen"]=last_seen
    top_tags=sorted(tags.values(),key=lambda x:(x["score"],x["count"],x["tag"].casefold()),reverse=True)[:30]
    top_words=sorted(words.values(),key=lambda x:(x["score"],x["count"],x["term"]),reverse=True)[:30]
    for group in (top_tags,top_words):
        for item in group: item["score"]=round(item["score"],3)
    return {
      "schema_version":1,"generated_at":now.isoformat(),"source":"public Blogger feed",
      "signals":"content label/title frequency with recency decay; no likes, comments, followers or synthetic engagement",
      "posts_analyzed":analyzed,
      "trending_hashtags":top_tags,
      "trending_topics":top_words,
      "suggested_hashtags":[{"tag":x["tag"],"reason":"Frequently used on recent public posts","post_count":x["count"]} for x in top_tags[:15]]
    }

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--check",action="store_true"); args=parser.parse_args()
    entries=fetch_feed(); snapshot=build_snapshot(entries)
    if args.check:
        if snapshot["posts_analyzed"]<1: raise RuntimeError("Blogger feed returned no posts; refusing to replace discovery snapshot")
        print(f"Validated {snapshot['posts_analyzed']} Blogger posts; {len(snapshot['trending_hashtags'])} tags and {len(snapshot['trending_topics'])} topics.")
        return
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUTPUT.with_suffix(".json.tmp"); tmp.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+"\n",encoding="utf-8"); tmp.replace(OUTPUT)
    print(f"Wrote {OUTPUT.relative_to(ROOT)} from {snapshot['posts_analyzed']} canonical Blogger posts.")
if __name__=="__main__":
    try: main()
    except Exception as exc:
        print(f"Discovery refresh failed: {exc}",file=sys.stderr); raise
