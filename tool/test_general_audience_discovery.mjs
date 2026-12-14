import test from "node:test";
import assert from "node:assert/strict";
import { isGeneralAudienceContentAllowed, isGeneralAudienceTopicAllowed } from "../src/content-safety.ts";

test("explicit and adult topics are excluded from general-audience discovery", () => {
  for (const topic of ["Hot 🔥 horny", "Hot blowjobs", "Fat pussy", "NSFW", "18+", "adult content"]) {
    assert.equal(isGeneralAudienceTopicAllowed(topic), false, topic);
  }
});

test("ordinary public-interest and creator topics remain discoverable", () => {
  for (const topic of ["Kenya", "Breaking news", "Sports", "Education", "Assistance for creators", "Hot 🔥 videos"]) {
    assert.equal(isGeneralAudienceTopicAllowed(topic), true, topic);
  }
});

test("the content gate rejects explicit terms in body text but does not overblock ordinary words", () => {
  assert.equal(isGeneralAudienceContentAllowed("A public creator conversation about sports."), true);
  assert.equal(isGeneralAudienceContentAllowed("This post is marked NSFW."), false);
  assert.equal(isGeneralAudienceContentAllowed("Hot horny videos tonight."), false);
  assert.equal(isGeneralAudienceContentAllowed("Assistance for creators is available."), true);
});
