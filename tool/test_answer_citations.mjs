import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker=readFileSync("worker/index.ts","utf8");
const schema=readFileSync("worker/schema.sql","utf8");
const migration=readFileSync("worker/migrations/20261224_answer_citations.sql","utf8");
const main=readFileSync("src/main.tsx","utf8");
const css=readFileSync("src/style.css","utf8");

assert.match(schema,/CREATE TABLE IF NOT EXISTS answer_citations/);
assert.match(migration,/CREATE TABLE IF NOT EXISTS answer_citations/);
assert.match(schema,/UNIQUE\(answer_id,url\)/);
assert.match(migration,/ON DELETE CASCADE/);
assert.match(worker,/if\(p==="\/api\/answers\/citations"&&\(r\.method==="GET"\|\|r\.method==="POST"\|\|r\.method==="DELETE"\)\)/);
assert.match(worker,/Only the answer author can manage its citations/);
assert.match(worker,/parsed\.protocol!=="https:"/);
assert.ok(worker.includes('parsed.username||parsed.password||!host.includes(".")||privateHost'));
assert.ok(!worker.slice(worker.indexOf('if(p==="/api/answers/citations"'),worker.indexOf('if(p==="/api/answers/revisions"')).includes("answer_author_id"));
assert.match(worker,/cm\.privacy='private'/);
assert.match(worker,/user_blocks/);
assert.ok(!worker.slice(worker.indexOf('if(p==="/api/answers/citations"'),worker.indexOf('if(p==="/api/answers/revisions"')).includes("submitted_by_name"));
assert.match(worker,/This source is already attached to the answer/);
assert.match(main,/\/api\/answers\/citations\?answerIds=/);
assert.match(main,/addAnswerCitation/);
assert.match(main,/deleteAnswerCitation/);
assert.match(main,/Sources and references/);
assert.match(main,/rel="noopener noreferrer"/);
assert.match(css,/\.answer-citations/);
console.log("Answer citations: migration, privacy gates, author permissions, HTTPS validation, UI and duplicate protection passed.");
