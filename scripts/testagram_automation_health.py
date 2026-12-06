#!/usr/bin/env python3
"""Read-only health check for the GitHub Actions editorial queue and content library."""
from __future__ import annotations
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def main():
    path=ROOT/"state"/"editorial-publishing.json"
    data=json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"version":1,"jobs":[]}
    if data.get("version")!=1 or not isinstance(data.get("jobs"),list): raise RuntimeError("Publishing ledger malformed")
    statuses={}
    for job in data["jobs"]: statuses[job.get("status","unknown")]=statuses.get(job.get("status","unknown"),0)+1
    content=list((ROOT/"content"/"editorial").glob("*.json"))
    ids=[]
    for file in content:
        item=json.loads(file.read_text(encoding="utf-8"))
        if item.get("id"): ids.append(item["id"])
    if len(ids)!=len(set(ids)): raise RuntimeError("Duplicate editorial content IDs detected")
    print(f"Editorial library files: {len(content)}")
    print("Publishing ledger states:",statuses)
    now=datetime.now(timezone.utc); urgent=[]
    for job in data["jobs"]:
        if job.get("status")=="manual_review_required": urgent.append(job.get("job_id",job.get("content_id","unknown"))+": manual review")
        if job.get("status")=="pending" and job.get("created_at"):
            created=datetime.fromisoformat(job["created_at"].replace("Z","+00:00"))
            if now-created>timedelta(minutes=30): urgent.append(job.get("content_id","unknown")+": stale pending reservation")
    if urgent: raise RuntimeError("Editorial queue needs attention: "+"; ".join(urgent))
    print("Queue health: OK. No stale reservations or unresolved manual-review jobs.")
if __name__=="__main__": main()
