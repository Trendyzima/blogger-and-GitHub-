#!/usr/bin/env python3
"""Generate an artifact-only weekly discovery report from Blogger's public feed."""
from __future__ import annotations
import sys
from pathlib import Path
from datetime import datetime,timezone
from testagram_discovery import fetch_feed,build_snapshot
ROOT=Path(__file__).resolve().parents[1]
def main():
    snapshot=build_snapshot(fetch_feed())
    lines=["# Testagram weekly discovery intelligence","",f"Generated: {datetime.now(timezone.utc).isoformat()}","",f"Public posts analyzed: {snapshot['posts_analyzed']}","","## Trending hashtags"]
    lines += [f"- #{x['tag']} — {x['count']} posts" for x in snapshot["trending_hashtags"][:20]]
    lines += ["","## Rising discussion topics"]
    lines += [f"- {x['term']} — {x['count']} title mentions" for x in snapshot["trending_topics"][:20]]
    lines += ["","## Method","Signals are based on recent public Blogger post labels and title terms with recency decay. Likes, comments, followers, views and engagement are not fabricated or used as synthetic inputs.",""]
    out=ROOT/"reports"/"weekly-intelligence.md"; out.parent.mkdir(parents=True,exist_ok=True); out.write_text("\n".join(lines),encoding="utf-8")
    print(f"Report generated: {out.relative_to(ROOT)}")
if __name__=="__main__":
    try: main()
    except Exception as exc: print(f"Weekly intelligence failed: {exc}",file=sys.stderr); raise
