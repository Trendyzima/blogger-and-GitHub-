/** Stable browser-side cache key for public-content semantic annotations.
 * Include the current content fingerprint so edits cannot reuse stale AI topics.
 */
export function feedTopicCandidateId(
  source: "blogger" | "federation",
  id: string,
  title: string,
  labels: string[],
  excerpt: string,
): string {
  const canonical = JSON.stringify({
    source,
    id,
    title: title.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim().slice(0, 180),
    labels: [...new Set(labels.map(value => value.normalize("NFKC").toLocaleLowerCase().trim()).filter(Boolean))].sort().slice(0, 8),
    excerpt: excerpt.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim().slice(0, 240),
  });
  let first = 2166136261;
  let second = 2246822519;
  for (let index = 0; index < canonical.length; index++) {
    const code = canonical.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second + code, 3266489917);
  }
  return source + ":" + (first >>> 0).toString(36) + (second >>> 0).toString(36);
}
