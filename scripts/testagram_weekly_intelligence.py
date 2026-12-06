#!/usr/bin/env python3
"""Weekly operational report from the local editorial ledger; no external API or database."""
from __future__ import annotations
import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
def main():
    ledger_path=ROOT/"state"/"editorial-publishing.json"
    ledger=json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {"version":1,"jobs":[]}
    if ledger.get("version")!=1 or not isinstance(ledger.get("jobs"),list): raise RuntimeError("Publishing ledger is invalid")
    now=datetime.now(timezone.utc); cutoff=now-timedelta(days=7)
    recent=[]
    for job in ledger["jobs"]:
        if job.get("status")!="published" or not job.get("published_at"): continue
        try: published=datetime.fromisoformat(job["published_at"].replace("Z","+00:00"))
        except ValueError: continue
        if published>=cutoff: recent.append(job)
    categories=Counter(j.get("category","uncategorized") for j in recent)
    content_files=list((ROOT/"content"/"editorial").glob("*.json"))
    content=[json.loads(p.read_text(encoding="utf-8")) for p in content_files]
    pending=sum(x.get("status")=="pending_review" for x in content)
    approved=sum(x.get("status")=="approved" for x in content)
    manual=sum(j.get("status")=="manual_review_required" for j in ledger["jobs"])
    retryable=sum(j.get("status")=="retryable" for j in ledger["jobs"])
    lines=["# Testagram weekly automation intelligence","",f"Generated: {now.isoformat()}","", "## Editorial publishing (last 7 days)",f"- Confirmed published posts: {len(recent)}",f"- Approved content drafts: {approved}",f"- Awaiting human editorial review: {pending}",f"- Jobs requiring manual reconciliation: {manual}",f"- Rate-limited jobs waiting for safe retry: {retryable}","","## Published categories"]
    lines += [f"- {name}: {count}" for name,count in categories.most_common()] or ["- No confirmed editorial posts in this period."]
    lines += ["","## Safety","- The publisher uses the existing Blogger publishing integration and a Git-versioned ledger.","- No direct production database access or new Testagram API endpoints.","- No synthetic likes, comments, reposts, views, followers or member impersonation.",""]
    out=ROOT/"reports"/"weekly-intelligence.md"; out.parent.mkdir(parents=True,exist_ok=True); out.write_text("\n".join(lines),encoding="utf-8")
    print(f"Generated weekly operational report: {out.relative_to(ROOT)}")
if __name__=="__main__": main()
