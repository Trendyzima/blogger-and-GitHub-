import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
for (const token of ["pages-hero", "pages-create-studio", "pages-search", "pages-discovery-card", "pages-profile", "pages-publisher", "/api/pages", "/api/pages/posts", "/api/pages/follow"]) assert.ok(main.includes(token), `Missing Pages feature: ${token}`);
for (const token of [".pages-hero", ".pages-grid", "@media(max-width:700px)", "@media(max-width:380px)", "overflow-wrap:anywhere"]) assert.ok(css.includes(token), `Missing responsive styling: ${token}`);
console.log("Pages product experience checks passed.");
