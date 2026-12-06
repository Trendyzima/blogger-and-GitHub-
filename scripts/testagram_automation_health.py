#!/usr/bin/env python3
"""Read-only validation of Testagram's editorial library and Git-versioned publishing ledger."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KNOWN_STATES = {
    "pending",
    "uncertain",
    "manual_review_required",
    "retryable",
    "failed_permanent",
    "published",
}


def parse_time(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("timestamp must include a timezone")
    return parsed.astimezone(timezone.utc)


def main() -> None:
    ledger_path = ROOT / "state" / "editorial-publishing.json"
    data = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {
        "version": 1,
        "jobs": [],
    }
    if data.get("version") != 1 or not isinstance(data.get("jobs"), list):
        raise RuntimeError("Publishing ledger malformed; refusing to report healthy")

    content_files = sorted((ROOT / "content" / "editorial").glob("*.json"))
    content_ids: set[str] = set()
    approved_count = pending_count = 0
    required = {
        "id",
        "status",
        "approved_by",
        "approved_at",
        "review_after",
        "editorial_identity_confirmed",
        "title",
        "content",
        "labels",
    }
    for path in content_files:
        item = json.loads(path.read_text(encoding="utf-8"))
        missing = sorted(required - item.keys())
        if missing:
            raise RuntimeError(f"{path.name} is missing required fields: {', '.join(missing)}")
        content_id = item["id"]
        if not isinstance(content_id, str) or not content_id.strip() or content_id in content_ids:
            raise RuntimeError(f"Missing or duplicate editorial content ID in {path.name}")
        content_ids.add(content_id)
        if item["status"] == "approved":
            approved_count += 1
            if not item["approved_by"].strip() or item["editorial_identity_confirmed"] is not True:
                raise RuntimeError(f"{path.name} is approved without human and account-identity confirmation")
        elif item["status"] == "pending_review":
            pending_count += 1
        else:
            raise RuntimeError(f"{path.name} has unsupported editorial status: {item['status']}")

    job_ids: set[str] = set()
    statuses: dict[str, int] = {}
    urgent: list[str] = []
    now = datetime.now(timezone.utc)
    for job in data["jobs"]:
        state = job.get("status", "unknown")
        if state not in KNOWN_STATES:
            raise RuntimeError(f"Unknown publishing-ledger status: {state}")
        job_id = job.get("job_id", "")
        if not job_id or job_id in job_ids:
            raise RuntimeError("Publishing ledger contains a missing or duplicate job ID")
        job_ids.add(job_id)
        statuses[state] = statuses.get(state, 0) + 1
        if state == "manual_review_required":
            urgent.append(f"{job_id}: manual reconciliation required")
        elif state == "failed_permanent":
            urgent.append(f"{job_id}: Blogger permanently rejected the post")
        elif state in {"pending", "uncertain"}:
            timestamp = job.get("attempted_at") or job.get("created_at")
            if timestamp and now - parse_time(timestamp) > timedelta(minutes=30):
                urgent.append(f"{job_id}: stale {state} job")

    print(f"Editorial library files: {len(content_files)}")
    print(f"Approved drafts: {approved_count}; awaiting human review: {pending_count}")
    print("Publishing ledger states:", statuses)
    if urgent:
        raise RuntimeError("Editorial queue needs attention: " + "; ".join(urgent))
    print("Queue health: OK. No stale jobs or unresolved publication failures.")


if __name__ == "__main__":
    main()
