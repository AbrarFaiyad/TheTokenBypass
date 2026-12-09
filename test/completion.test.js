import test from "node:test";
import assert from "node:assert/strict";
import { createCompletionTracker } from "../src/completion.js";

test("streaming snapshots remain available on timeout", () => {
  const tracker = createCompletionTracker();
  assert.equal(tracker.observe("partial", true, 0), false);
  assert.equal(tracker.observe("partial answer", true, 10000), false);
  assert.equal(tracker.observe("", true, 11000), false);
  assert.equal(tracker.text, "partial answer");
});

test("requires five continuous quiet seconds after streaming", () => {
  const tracker = createCompletionTracker();
  assert.equal(tracker.observe("answer", true, 0), false);
  assert.equal(tracker.observe("answer", false, 1000), false);
  assert.equal(tracker.observe("answer", false, 5999), false);
  assert.equal(tracker.observe("answer", false, 6000), true);
});

test("new text, renewed streaming and empty samples reset quiet time", () => {
  const tracker = createCompletionTracker();
  assert.equal(tracker.observe("a", false, 0), false);
  assert.equal(tracker.observe("ab", false, 4000), false);
  assert.equal(tracker.observe("ab", true, 8000), false);
  assert.equal(tracker.observe("ab", false, 9000), false);
  assert.equal(tracker.observe("", false, 13000), false);
  assert.equal(tracker.observe("ab", false, 14000), false);
  assert.equal(tracker.observe("ab", false, 19000), true);
});
