#!/usr/bin/env python3
"""Scheduled curated editorial publishing through the repository's existing Blogger OAuth integration.

No Testagram API, D1, SQL, or VPS access. A content marker plus a Git-versioned ledger
makes crash recovery conservative. Ambiguous outcomes are reconciled, never blindly replayed.
"""
from __future__ import annotations
import hashlib, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
CONTENT=ROOT/"content"/"editorial"
LEDGER=ROOT/"state"/"editorial-publishing.json"
BLOGGER="https://www.googleapis.com/blogger/v3"

def env(name,default=""): return os.environ.get(name,default).strip()
def utcnow(): return datetime.now(timezone.utc)
def load_ledger():
    if not LEDGER.exists(): return {"version":1,"jobs":[]}
    data=json.loads(LEDGER.read_text(encoding="utf-8"))
    if data.get("version")!=1 or not isinstance(data.get("jobs"),list): raise RuntimeError("Editorial ledger malformed; fail closed")
    return data
def save_ledger(data,message):
    LEDGER.parent.mkdir(parents=True,exist_ok=True)
    LEDGER.write_text(json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    if env("GITHUB_ACTIONS")=="true":
        import subprocess
        subprocess.run(["git","add","state/editorial-publishing.json"],cwd=ROOT,check=True)
        if subprocess.run(["git","diff","--cached","--quiet"],cwd=ROOT).returncode==0: return
        subprocess.run(["git","config","user.name","github-actions[bot]"],cwd=ROOT,check=True)
        subprocess.run(["git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com"],cwd=ROOT,check=True)
        subprocess.run(["git","commit","-m",message],cwd=ROOT,check=True)
        subprocess.run(["git","push"],cwd=ROOT,check=True)
def http_json(url,data=None,headers=None,method=None):
    req=urllib.request.Request(url,data=data,headers=headers or {},method=method or ("POST" if data is not None else "GET"))
    try:
        with urllib.request.urlopen(req,timeout=30) as response:
            raw=response.read(2_000_000)
            return response.status,json.loads(raw.decode("utf-8")) if raw else {}
    except urllib.error.HTTPError as exc:
        detail=exc.read(4000).decode("utf-8","replace")
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc
def access_token():
    required=("BLOGGER_BLOG_ID","BLOGGER_CLIENT_ID","BLOGGER_CLIENT_SECRET","BLOGGER_REFRESH_TOKEN")
    missing=[k for k in required if not env(k)]
    if missing: raise RuntimeError("Missing Blogger secrets: "+", ".join(missing))
    body=urllib.parse.urlencode({"client_id":env("BLOGGER_CLIENT_ID"),"client_secret":env("BLOGGER_CLIENT_SECRET"),"refresh_token":env("BLOGGER_REFRESH_TOKEN"),"grant_type":"refresh_token"}).encode()
    _,data=http_json("https://oauth2.googleapis.com/token",body,{"Content-Type":"application/x-www-form-urlencoded"})
    if not data.get("access_token"): raise RuntimeError("OAuth refresh did not return an access token")
    return data["access_token"]
def blogger_posts(token):
    blog=urllib.parse.quote(env("BLOGGER_BLOG_ID"),safe="")
    url=f"{BLOGGER}/blogs/{blog}/posts?maxResults=100&fetchBodies=true&status=live"
    _,data=http_json(url,headers={"Authorization":"Bearer "+token})
    return data.get("items",[])
def marker_for(item_id): return "<!-- testagram-editorial-id:"+item_id+" -->"
def marker_exists(posts,marker):
    return any(marker in (p.get("content") or "") for p in posts)
def load_content(today):
    items=[]
    for path in sorted(CONTENT.glob("*.json")):
        item=json.loads(path.read_text(encoding="utf-8"))
        required=("id","status","approved_by","approved_at","review_after","title","content","labels")
        if not all(k in item for k in required): continue
        if item["status"]!="approved" or not item.get("editorial_identity_confirmed"): continue
        if date.fromisoformat(item["approved_at"])>today or date.fromisoformat(item["review_after"])<today: continue
        if not item["title"].strip() or not item["content"].strip() or len(item["content"])>20000: continue
        if not isinstance(item["labels"],list) or any(not isinstance(x,str) for x in item["labels"]): continue
        item["_path"]=str(path.relative_to(ROOT)); items.append(item)
    if len({x["id"] for x in items})!=len(items): raise RuntimeError("Duplicate editorial IDs; refusing to publish")
    return items
def choose_item(items,ledger,local_date):
    published=[j for j in ledger["jobs"] if j.get("status")=="published"]
    if sum(j.get("published_at","").startswith(local_date) for j in published)>=3: return None
    if published:
        last=max(datetime.fromisoformat(j["published_at"].replace("Z","+00:00")) for j in published)
        if (utcnow()-last).total_seconds()<4*3600: return None
    used={j.get("content_id") for j in published if (utcnow()-datetime.fromisoformat(j["published_at"].replace("Z","+00:00"))).days<14}
    eligible=[x for x in items if x["id"] not in used and not any(j.get("content_id")==x["id"] and j.get("status") in ("pending","uncertain","manual_review_required") for j in ledger["jobs"])]
    if not eligible: return None
    slot=utcnow().astimezone(ZoneInfo("Africa/Nairobi")).strftime("%Y-%m-%d-%H")
    eligible.sort(key=lambda x:x["id"])
    index=int(hashlib.sha256(slot.encode()).hexdigest(),16)%len(eligible)
    return eligible[index]
def run(dry_run=False):
    if env("TESTAGRAM_AUTOMATION_ENABLED").lower()!="true": print("GLOBAL STOP active; no automation writes."); return
    if env("TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED").lower()!="true": print("Editorial publishing disabled; no Blogger write."); return
    if dry_run: print("Dry run: no Blogger write."); return
    local=utcnow().astimezone(ZoneInfo("Africa/Nairobi"))
    if not 8<=local.hour<21: print("Outside Nairobi publishing window."); return
    token=access_token(); posts=blogger_posts(token); ledger=load_ledger()
    # Reconcile any earlier ambiguous submission before selecting new content.
    for job in ledger["jobs"]:
        if job.get("status") in ("pending","uncertain","manual_review_required"):
            marker=marker_for(job["content_id"])
            if marker_exists(posts,marker):
                job["status"]="published"; job["published_at"]=utcnow().isoformat().replace("+00:00","Z"); job["reconciled"]=True
                save_ledger(ledger,"chore: reconcile Testagram editorial post")
                print("Reconciled an existing Blogger post; no duplicate created."); return
            if job.get("attempted_at"):
                age=(utcnow()-datetime.fromisoformat(job["attempted_at"].replace("Z","+00:00"))).total_seconds()
                job["status"]="manual_review_required" if age>1800 else "uncertain"
                save_ledger(ledger,"chore: record uncertain Testagram editorial outcome")
                print("Previous Blogger outcome is ambiguous and no marker was found. Automatic retry is blocked to prevent duplicates."); return
    items=load_content(local.date()); item=choose_item(items,ledger,local.strftime("%Y-%m-%d"))
    if not item: print("No due approved editorial item or publishing limit reached."); return
    marker=marker_for(item["id"]); job={"content_id":item["id"],"source":item["_path"],"status":"pending","created_at":utcnow().isoformat(),"attempted_at":None}
    ledger["jobs"].append(job); ledger["jobs"]=ledger["jobs"][-300:]; save_ledger(ledger,"chore: reserve Testagram editorial post")
    # Reserve the attempt before sending the request. If the runner dies mid-flight,
    # the next run checks Blogger for the marker and never blindly sends a second POST.
    job["attempted_at"]=utcnow().isoformat().replace("+00:00","Z"); job["status"]="uncertain"
    save_ledger(ledger,"chore: mark Testagram editorial attempt")
    blog=urllib.parse.quote(env("BLOGGER_BLOG_ID"),safe="")
    body={"kind":"blogger#post","title":item["title"],"content":item["content"]+"\n"+marker,"labels":item["labels"]}
    try:
        status,result=http_json(f"{BLOGGER}/blogs/{blog}/posts",json.dumps(body).encode(),{"Authorization":"Bearer "+token,"Content-Type":"application/json"})
        if status not in (200,201) or not result.get("id"): raise RuntimeError("Blogger did not confirm a created post")
        job.update({"status":"published","blogger_post_id":result["id"],"url":result.get("url",""),"published_at":utcnow().isoformat().replace("+00:00","Z")})
        save_ledger(ledger,"chore: record Testagram editorial publication")
        print(json.dumps({"status":"published","title":item["title"],"url":result.get("url","")}))
    except Exception:
        # Keep uncertain; next run performs a read-only marker reconciliation.
        save_ledger(ledger,"chore: preserve uncertain Testagram editorial outcome")
        raise
if __name__=="__main__":
    try:
        run(dry_run="--dry-run" in sys.argv or env("DRY_RUN").lower()=="true")
    except Exception as exc:
        print("Editorial automation failed: "+str(exc),file=sys.stderr); raise
