# Testagram Editorial Library

The scheduled publisher reads only JSON files in this directory that are explicitly approved.

Required fields: `id`, `status`, `approved_by`, `approved_at`, `review_after`, `title`, `content`, `labels`, and `editorial_identity_confirmed`.

- New content must start as `pending_review`.
- Set `status: approved` only after a human editorial review.
- Set `editorial_identity_confirmed: true` only after the configured Blogger OAuth refresh token has been verified as belonging to the clearly identified Testagram Editorial account.
- Keep a review-after date. Expired entries are never eligible.
- No fake likes, comments, reposts, followers, or simulated member accounts.
- The publisher limits output to three posts per Nairobi calendar day, at least four hours apart, between 08:00 and 21:00 EAT, and does not reuse an item for 14 days.
- Ambiguous Blogger write outcomes are reconciled using an embedded editorial marker. They are never blindly retried.
