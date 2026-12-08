import assert from "node:assert/strict";
import { mergeFreshFeedPreservingExisting, shouldDeferFeedSwap } from "../src/feed-session.ts";

assert.equal(shouldDeferFeedSwap({ articleOpen: true }), true, "an open article protects its reading session");
assert.equal(shouldDeferFeedSwap({ videoPlaying: true }), true, "active playback protects its viewing session");
assert.equal(shouldDeferFeedSwap({ articleOpen: false, videoPlaying: false }), false, "idle feed can accept a new generation");
assert.equal(shouldDeferFeedSwap({}), false, "missing activity is not treated as active");

const existing = [{ id: "old-a", title: "A" }, { id: "old-b", title: "B" }];
const merged = mergeFreshFeedPreservingExisting(
  existing,
  [{ id: "new", title: "New" }, { id: "old-a", title: "Updated A" }, { id: "new", title: "Duplicate" }],
  (item) => item.id,
);
assert.deepEqual(merged.map((item) => item.id), ["new", "old-a", "old-b"], "new items lead, existing order stays stable, duplicates are removed");
assert.equal(merged[1].title, "A", "refresh does not mutate an already-visible card under the reader");
console.log("Feed session protection and stable refresh tests passed.");
