#!/usr/bin/env python3
"""Scheduled curated editorial publishing through Testagram's existing Blogger OAuth integration.

No Testagram API, D1, SQL, or VPS access. A Git-versioned ledger and deterministic
editorial marker support safe reconciliation and retries only for definite rejections.
"""
from __future__ import annotations
import hashlib, json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
CONTENT=ROOT/"content"/"editorial"
LEDGER=ROOT/"state"/"editorial-publishing.json"
BLOGGER="https://www.googleapis.com/blogger/v3"
NAIROBI=ZoneInfo("Africa/Nairobi")
DAILY_PUBLISH_LIMIT=6
PUBLISH_COOLDOWN=timedelta(hours=2)
RECENT_CONTENT_DAYS=14
CATEGORY_ROTATION_WINDOW=2

class HTTPFailure(RuntimeError):
    def __init__(self,status,detail):
        super().__init__(f"HTTP {status}: {detail}")
        self.status=status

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
        raise HTTPFailure(exc.code,detail) from exc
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
    _,data=http_json(f"{BLOGGER}/blogs/{blog}/posts?maxResults=100&fetchBodies=true&status=live",headers={"Authorization":"Bearer "+token})
    return data.get("items",[])
def marker_for(job_id): return "<!-- testagram-editorial-job:"+job_id+" -->"
def job_key(content_id,local_slot): return "ta-"+hashlib.sha256((content_id+":"+local_slot).encode()).hexdigest()[:32]
def marker_exists(posts,marker): return any(marker in (p.get("content") or "") for p in posts)
def payload_hash(item):
    raw=json.dumps({"title":item["title"],"content":item["content"],"labels":item["labels"]},sort_keys=True,ensure_ascii=False,separators=(",",":"))
    return hashlib.sha256(raw.encode()).hexdigest()
def item_category(item):
    return item.get("category") or (item["labels"][0] if item["labels"] else "general")
def load_content(today):
    items=[]
    for path in sorted(CONTENT.glob("*.json")):
        item=json.loads(path.read_text(encoding="utf-8"))
        required=("id","status","approved_by","approved_at","review_after","title","content","labels")
        if not all(k in item for k in required): continue
        if item["status"]!="approved" or not item.get("approved_by","").strip() or not item.get("editorial_identity_confirmed"): continue
        if date.fromisoformat(item["approved_at"])>today or date.fromisoformat(item["review_after"])<today: continue
        if not item["title"].strip() or not item["content"].strip() or len(item["content"])>20000: continue
        if not isinstance(item["labels"],list) or any(not isinstance(x,str) for x in item["labels"]): continue
        item["_path"]=str(path.relative_to(ROOT)); items.append(item)
    if len({x["id"] for x in items})!=len(items): raise RuntimeError("Duplicate editorial IDs; refusing to publish")
    return items
def choose_item(items,ledger,local_date):
    published=[j for j in ledger["jobs"] if j.get("status")=="published"]
    daily=[j for j in published if j.get("local_published_date")==local_date]
    if len(daily)>=DAILY_PUBLISH_LIMIT: return None
    if published:
        last=max(datetime.fromisoformat(j["published_at"].replace("Z","+00:00")) for j in published)
        if (utcnow()-last)<PUBLISH_COOLDOWN: return None

    cutoff=utcnow()-timedelta(days=RECENT_CONTENT_DAYS)
    recent=[]
    for job in published:
        try:
            published_at=datetime.fromisoformat(job["published_at"].replace("Z","+00:00"))
        except (KeyError,ValueError):
            continue
        if published_at>=cutoff: recent.append(job)
    used={j.get("content_id") for j in recent}
    blocked_status=("pending","uncertain","manual_review_required","retryable","failed_permanent")
    blocked={j.get("content_id") for j in ledger["jobs"] if j.get("status") in blocked_status}
    eligible=[x for x in items if x["id"] not in used and x["id"] not in blocked]
    if not eligible: return None

    # Prefer a category not used in the last two posts, but do not starve a small
    # library: fall back to all eligible categories when every category is recent.
    # Category rotation spans calendar boundaries: the previous two successful
    # editorial posts remain the reference even when they were published yesterday.
    recent_posts=sorted(published,key=lambda j:j.get("published_at",""),reverse=True)
    last_categories={j.get("category") for j in recent_posts[:CATEGORY_ROTATION_WINDOW]}
    diverse=[x for x in eligible if item_category(x) not in last_categories]
    if diverse: eligible=diverse

    # Select the least recently used category first, then rotate deterministically
    # among its items. This avoids random-looking repetition while remaining reproducible.
    category_last={}
    for job in published:
        category=job.get("category","general")
        stamp=job.get("published_at","")
        if category not in category_last or stamp>category_last[category]:
            category_last[category]=stamp
    eligible.sort(key=lambda x:(category_last.get(item_category(x),""),x["id"]))
    slot=utcnow().astimezone(NAIROBI).strftime("%Y-%m-%d-%H")
    oldest=category_last.get(item_category(eligible[0]),"")
    pool=[x for x in eligible if category_last.get(item_category(x),"")==oldest]
    offset=int(hashlib.sha256(slot.encode()).hexdigest(),16)%len(pool)
    return pool[offset]
def run(dry_run=False):
    if env("TESTAGRAM_AUTOMATION_ENABLED").lower()!="true": print("GLOBAL STOP active; no automation writes."); return
    if env("TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED").lower()!="true": print("Editorial publishing disabled; no Blogger write."); return
    if dry_run or env("DRY_RUN").lower()=="true": print("Dry run: no Blogger write."); return
    local=utcnow().astimezone(NAIROBI)
    if not 8<=local.hour<21: print("Outside Nairobi publishing window."); return
    token=access_token(); posts=blogger_posts(token); ledger=load_ledger()
    items=load_content(local.date()); item_by_id={x["id"]:x for x in items}
    job=None; item=None
    # Reconcile old attempts before selecting new content.
    for previous in ledger["jobs"]:
        state=previous.get("status")
        if state not in ("pending","uncertain","manual_review_required","retryable"): continue
        if marker_exists(posts,marker_for(previous.get("job_id",previous["content_id"]))):
            previous["status"]="published"; previous["published_at"]=utcnow().isoformat().replace("+00:00","Z"); previous["local_published_date"]=previous.get("local_published_date") or datetime.fromisoformat(previous["created_at"]).astimezone(NAIROBI).strftime("%Y-%m-%d"); previous["reconciled"]=True
            save_ledger(ledger,"chore: reconcile Testagram editorial post")
            print("Reconciled an existing Blogger post; no duplicate created."); return
        if state=="manual_review_required":
            print("A previous ambiguous post needs manual reconciliation; refusing a new publication."); return
        if state=="retryable":
            retry_at=datetime.fromisoformat(previous["retry_after"].replace("Z","+00:00"))
            if utcnow()<retry_at: print("A definite Blogger rejection is waiting for its retry window."); return
            item=item_by_id.get(previous["content_id"])
            if not item or payload_hash(item)!=previous.get("payload_hash"):
                previous["status"]="manual_review_required"; save_ledger(ledger,"chore: block changed editorial retry")
                print("Approved content changed since the rejected attempt; manual review required."); return
            job=previous; break
        if not previous.get("attempted_at"):
            item=item_by_id.get(previous["content_id"])
            if not item or payload_hash(item)!=previous.get("payload_hash"):
                previous["status"]="manual_review_required"; save_ledger(ledger,"chore: reconcile unattempted editorial job")
                print("Reserved content changed or expired; manual review required."); return
            job=previous; break
        age=(utcnow()-datetime.fromisoformat(previous["attempted_at"].replace("Z","+00:00"))).total_seconds()
        previous["status"]="manual_review_required" if age>1800 else "uncertain"
        save_ledger(ledger,"chore: record uncertain Testagram editorial outcome")
        print("Previous Blogger outcome is ambiguous and no marker was found. Automatic retry is blocked to prevent duplicates."); return
    if job is None:
        item=choose_item(items,ledger,local.strftime("%Y-%m-%d"))
        if not item: print("No due approved editorial item or publishing limit reached."); return
        slot=local.strftime("%Y-%m-%d-%H")
        job={"job_id":job_key(item["id"],slot),"content_id":item["id"],"category":item_category(item),"local_published_date":local.strftime("%Y-%m-%d"),"source":item["_path"],"payload_hash":payload_hash(item),"status":"pending","created_at":utcnow().isoformat(),"attempted_at":None}
        ledger["jobs"].append(job); ledger["jobs"]=ledger["jobs"][-300:]
        save_ledger(ledger,"chore: reserve Testagram editorial post")
    # Persist attempt before POST. Every retry uses the same content marker.
    job["attempted_at"]=utcnow().isoformat().replace("+00:00","Z"); job["status"]="uncertain"
    save_ledger(ledger,"chore: mark Testagram editorial attempt")
    blog=urllib.parse.quote(env("BLOGGER_BLOG_ID"),safe="")
    body={"kind":"blogger#post","title":item["title"],"content":item["content"]+"\n"+marker_for(job["job_id"]),"labels":item["labels"]}
    try:
        status,result=http_json(f"{BLOGGER}/blogs/{blog}/posts",json.dumps(body).encode(),{"Authorization":"Bearer "+token,"Content-Type":"application/json"})
        if status not in (200,201) or not result.get("id"): raise RuntimeError("Blogger did not confirm a created post")
        job.update({"status":"published","local_published_date":job.get("local_published_date",local.strftime("%Y-%m-%d")),"blogger_post_id":result["id"],"url":result.get("url",""),"published_at":utcnow().isoformat().replace("+00:00","Z")})
        save_ledger(ledger,"chore: record Testagram editorial publication")
        print(json.dumps({"status":"published","title":item["title"],"url":result.get("url","")}))
    except HTTPFailure as exc:
        if exc.status==429:
            job.update({"status":"retryable","retry_after":(utcnow()+timedelta(minutes=20)).isoformat().replace("+00:00","Z"),"last_error":str(exc)[:500]})
            save_ledger(ledger,"chore: schedule safe retry for Blogger rate limit")
            print("Blogger explicitly rate-limited the request; same editorial job/key will retry after the backoff.")
            return
        if exc.status in (400,401,403,404,409,422):
            job.update({"status":"failed_permanent","last_error":str(exc)[:500]})
            save_ledger(ledger,"chore: record rejected Testagram editorial post")
            print("Blogger rejected the content or credentials; job blocked pending correction.")
            return
        job.update({"status":"uncertain","last_error":str(exc)[:500]})
        save_ledger(ledger,"chore: preserve uncertain Testagram editorial outcome")
        raise
    except Exception:
        save_ledger(ledger,"chore: preserve uncertain Testagram editorial outcome")
        raise
if __name__=="__main__":
    try: run(dry_run="--dry-run" in sys.argv or env("DRY_RUN").lower()=="true")
    except Exception as exc:
        print("Editorial automation failed: "+str(exc),file=sys.stderr); raise
