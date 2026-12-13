import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const deploy = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");

test("production search smoke test matches the Worker response contract", () => {
  const routeStart = worker.indexOf('if(p==="/api/search"&&r.method==="GET"){');
  assert.notEqual(routeStart, -1, "Worker unified search GET handler must exist");
  const routeEnd = worker.indexOf('if(p==="/api/profile/links"', routeStart);
  assert.ok(routeEnd > routeStart, "search handler boundary must be discoverable");
  const route = worker.slice(routeStart, routeEnd);
  const responses = [...route.matchAll(/return json\(\{query:raw,([\s\S]*?)\}\);/g)];
  const response = responses.at(-1);
  assert.ok(response, "search handler must return a structured response");
  const expectedKeys = ["people", "posts", "federatedPosts", "communities", "questions", "answers", "pages", "media", "hashtags"];
  for (const key of expectedKeys) {
    assert.match(response[1], new RegExp("\\b" + key + ":"), "Worker search response must include " + key);
  }
  const smoke = deploy.match(/for \(const key of \[([^\]]+)\]\) if \(!Array\.isArray\(searchData\[key\]\)\)/);
  assert.ok(smoke, "deployment smoke test must validate search result groups");
  const smokeKeys = [...smoke[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(smokeKeys, expectedKeys, "deployment smoke test must validate exactly the search response groups");
  assert.match(deploy, /webfingerProbe \+ "@api\\.flixnet\\.testagram\\.site"/);
  assert.match(deploy, /webfingerProbe \+ "@testagram\\.site"/);
  assert.match(deploy, /publicWebfingerData\.error !== "Federated account not found"/);
  assert.match(deploy, /publicWebfingerType !== "application\\/jrd\\+json"/);
});
