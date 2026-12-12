import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/theme.css", import.meta.url), "utf8");

assert.match(app, /import "\.\/theme\.css";/, "The shared design system must load after feature styles");
assert.match(app, /type UnifiedSearchInputProps=\{value:string;onChange:\(value:string\)=>void;suggestions:SearchSuggestion\[\]\}/, "Unified search must be a typed controlled component with public suggestions");
assert.match(app, /<UnifiedSearchInput value=\{query\} onChange=\{setQuery\} suggestions=\{searchSuggestions\}\/>/, "The Search page must use the shared suggestion-enabled search component");
assert.match(app, /search-scope-tabs/, "Unified Search must expose category scopes");
assert.equal((app.match(/<form className="search-field-wrap" role="search"/g) || []).length, 1, "There must be exactly one global search input");
assert.doesNotMatch(app, /className="searchbox"/, "The header must not render a competing search input");
assert.match(app, /aria-label="Open unified search"/, "Header search navigation must lead to the unified Search page");
assert.match(app, /document\.documentElement\.dataset\.theme=theme;document\.body\.dataset\.theme=theme/, "Theme state must synchronize across the app and document surfaces");
assert.match(app, /id="testagram-search-status" role="status" aria-live="polite"/, "Search status must be announced accessibly");
assert.match(app, /id=\\"testagram-search-results\\" className=\\"search-deep-results\\" data-scope=\{searchScope\} aria-busy=\{searchLoading\}/, "Search results must expose their loading state and active scope");

assert.match(theme, /--tg-bg:/, "The design system must define shared surface tokens");
assert.match(theme, /\.app-shell\[data-theme=dark\]/, "Dark mode must use the shared app theme scope");
assert.match(theme, /color-scheme:dark/, "Dark mode must set native control colour scheme");
assert.match(theme, /search-field-wrap input\[type=search\].*background:transparent/s, "Dark search input must not retain a white patch");
assert.match(theme, /@media\(max-width:760px\)/, "The shared theme must include mobile layout rules");
assert.match(theme, /prefers-reduced-motion:reduce/, "The shared theme must respect reduced-motion preferences");

console.log("Unified theme and search UI contract passed.");

assert.match(theme, /\.app-shell\[data-theme=dark\].*\.main-feed/s, "Dark mode must cover the feed canvas");
assert.match(theme, /\.app-shell\[data-theme=dark\].*\.profile-gallery-panel/s, "Dark mode must cover creator portfolio galleries");
assert.match(theme, /\.app-shell\[data-theme=dark\].*\.community-thread-panel/s, "Dark mode must cover community discussion panels");
assert.match(theme, /\.app-shell\[data-theme=dark\].*\.testagram-poll/s, "Dark mode must cover poll and question surfaces");
assert.match(theme, /\.app-shell\[data-theme=dark\].*\.post-detail-actions button/s, "Dark mode must cover post action controls");
