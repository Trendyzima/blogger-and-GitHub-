import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

assert.match(main, /isOwnActiveProfile/);
assert.match(main, /Edit profile/);
assert.match(main, /PROFILE CONTROL ROOM/);
assert.match(main, /ProfileLinksEditor apiBase=\{API_BASE\}/);
assert.match(main, /Shape your public identity/);
assert.match(main, /profile-avatar-tile/);
assert.match(main, /profile-cover-tile/);
assert.match(main, /profileCoverUrl/);
assert.match(main, /profileBio/);
assert.match(main, /profileWebsite/);
assert.match(main, /creator-profile-cover/);
assert.match(main, /creator-profile-identity/);
assert.match(main, /Save profile changes/);

assert.match(main, /setSelectedProfile\("?"\)/);
assert.match(main, /"mentions"/);
assert.match(main, /page==="mentions"/);
assert.match(main, /n\.kind==="mention"/);
assert.match(main, /notifications\.filter\(n=>n\.kind==="mention"\)/);
assert.match(main, /Trends for you/);
assert.match(main, /x-trend-item/);
assert.match(main, /x-hashtag-grid/);
assert.match(main, /SuggestedPeopleRail apiBase=\{API_BASE\}/);
assert.match(main, /openNotificationTarget\(n\)/);
assert.match(css, /\.profile-studio-card/);
assert.match(css, /\.profile-asset-grid/);
assert.match(css, /\.profile-cover-preview-large/);
assert.match(css, /\.creator-profile-cover/);
assert.match(css, /\.profile-studio-save-row/);
assert.match(css, /\.x-discovery-heading/);
assert.match(css, /\.x-trend-item/);
assert.match(css, /\.x-mention-row/);
assert.match(css, /\.x-hashtag-grid/);
assert.match(css, /@media\(max-width:640px\)/);

console.log("Profile editing, trends, hashtags, mentions and suggested-people checks passed.");

assert.match(main, /profileTab==="featured"/);
assert.match(main, /setProfileTab\("featured"\)/);
assert.match(main, /featuredProfilePost/);
assert.match(main, /verifiedAt/);
assert.match(main, /creator-verified-mark/);
assert.match(main, /page!=="settings"&&page!=="profile"/);

assert.match(main, /creator-featured-work/);
assert.match(main, /featuredProfilePost\.authorUrl===activeProfile\.url/);
assert.match(css, /\.creator-featured-work/);
console.log("Creator portfolio featured-work and verification checks passed.");

assert.match(main, /profileTab==="portfolio"/);
assert.match(main, /creatorPortfolioPosts/);
assert.match(main, /creator-portfolio-grid/);
assert.match(main, /post\.video\?\u003cvideo/);
assert.match(css, /\.creator-portfolio-grid/);
assert.match(css, /@media\(max-width:640px\).*creator-portfolio-grid/s);
console.log("Creator portfolio image/video gallery checks passed.");
