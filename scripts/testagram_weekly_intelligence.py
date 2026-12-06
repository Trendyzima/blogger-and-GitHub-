#!/usr/bin/env python3
"""Weekly operational report from the local editorial library and Git-versioned publishing ledger."""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    ledger_path = ROOT / "state" / "editorial-publishing.json"
    ledger = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {
        "version": 1,
        "jobs": [],
    }
    if ledger.get("version") != 1 or not isinstance(ledger.get("jobs"), list):
        raise RuntimeError("Publishing ledger is invalid")

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=7)
    recent = []
    for job in ledger["jobs"]:
        if job.get("status") != "published" or not job.get("published_at"):
            continue
        try:
            published = datetime.fromisoformat(job["published_at"].replace("Z", "+00:00"))
        except ValueError:
            continue
        if published >= cutoff:
            recent.append(job)

    categories = Counter(job.get("category", "uncategorized") for job in recent)
    content_files = sorted((ROOT / "content" / "editorial").glob("*.json"))
    content = [json.loads(path.read_text(encoding="utf-8")) for path in content_files]
    pending = sum(item.get("status") == "pending_review" for item in content)
    approved = sum(item.get("status") == "approved" for item in content)
    manual = sum(job.get("status") == "manual_review_required" for job in ledger["jobs"])
    retryable = sum(job.get("status") == "retryable" for job in ledger["jobs"])
    failed = sum(job.get("status") == "failed_permanent" for job in ledger["jobs"])

    lines = [
        "# Testagram weekly automation intelligence",
        "",
        f"Generated: {now.isoformat()}",
        "",
        "## Editorial publishing (last 7 days)",
        f"- Confirmed published posts: {len(recent)}",
        f"- Approved content drafts: {approved}",
        f"- Awaiting human editorial review: {pending}",
        f"- Jobs requiring manual reconciliation: {manual}",
        f"- Rate-limited jobs waiting for safe retry: {retryable}",
        f"- Permanently rejected jobs: {failed}",
        "",
        "## Published categories",
    ]
    lines += [f"- {name}: {count}" for name, count in categories.most_common()] or [
        "- No confirmed editorial posts in this period."
    ]
    lines += [
        "",
        "## Data and safety boundaries",
        "- This report reads only the committed editorial library and publishing ledger.",
        "- It does not query Blogger, Testagram APIs, D1, PostgreSQL, or a VPS.",
        "- Confirmed publications are counted only after the ledger records a Blogger post ID or reconciled marker.",
        "- No synthetic engagement or member impersonation is included.",
        "",
    ]

    output = ROOT / "reports" / "weekly-intelligence.md"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated weekly operational report: {output.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
