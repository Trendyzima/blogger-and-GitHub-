export type ActionsRankSignal = {
  signalId: string;
  occurredAt: string;
  candidateCount: number;
  annotatedCount: number;
  model: string;
};

/**
 * Send a privacy-minimized ranking signal to Actions Rank GitHub Actions.
 * No post text, topic names, member IDs, feed histories or user credentials
 * cross this boundary.
 */
export async function dispatchActionsRankSignal(token: string, signal: ActionsRankSignal): Promise<void> {
  if (!token || token.length > 512) throw new Error("Actions Rank dispatch is not configured");
  if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(signal.signalId)) throw new Error("Invalid Actions Rank signal id");
  if (!Number.isFinite(Date.parse(signal.occurredAt))) throw new Error("Invalid Actions Rank signal timestamp");
  if (!Number.isInteger(signal.candidateCount) || signal.candidateCount < 1 || signal.candidateCount > 18) throw new Error("Invalid Actions Rank candidate count");
  if (!Number.isInteger(signal.annotatedCount) || signal.annotatedCount < 0 || signal.annotatedCount > signal.candidateCount) throw new Error("Invalid Actions Rank annotation count");
  const model = /^[a-zA-Z0-9._-]{1,80}$/.test(signal.model) ? signal.model : "gemini-flash-latest";
  const response = await fetch("https://api.github.com/repos/Trendyzima/actions-rank/dispatches", {
    method: "POST",
    headers: {
      accept: "application/vnd.github+json",
      authorization: "Bearer " + token,
      "content-type": "application/json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "Testagram-Actions-Rank-Bridge",
    },
    body: JSON.stringify({
      event_type: "feed-impulse",
      client_payload: {
        signal_id: signal.signalId,
        signal_type: "ai_topic_batch",
        occurred_at: signal.occurredAt,
        source: "gemini-feed-topics",
        candidate_count: signal.candidateCount,
        annotated_count: signal.annotatedCount,
        model,
      },
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 204) throw new Error("Actions Rank dispatch returned HTTP " + response.status);
}