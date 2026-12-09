import test from "node:test";
import assert from "node:assert/strict";
import { createJobs } from "../src/jobs.js";

test("submit immediately; collect waits for all jobs or timeout", async () => {
  const resolvers = new Map();
  const { submit, collect } = createJobs(args => new Promise(resolve => resolvers.set(args.prompt, resolve)));
  const a = submit({ prompt: "a" });
  const b = submit({ prompt: "b" });
  assert.notEqual(a, b);
  assert.deepEqual(await collect([a, b], 0), [
    { id: a, status: "running", text: "" }, { id: b, status: "running", text: "" },
  ]);
  resolvers.get("a")("first");
  assert.deepEqual(await collect([a, b], 10), [
    { id: a, status: "done", text: "first" }, { id: b, status: "running", text: "" },
  ]);
  const waiting = collect([a, b], 1000);
  resolvers.get("b")("second");
  assert.deepEqual(await waiting, [
    { id: a, status: "done", text: "first" }, { id: b, status: "done", text: "second" },
  ]);
});

test("collect reports rejected, thrown and unknown jobs", async () => {
  const { submit, collect } = createJobs(({ sync }) => {
    if (sync) throw new Error("sync failure");
    return Promise.reject(new Error("async failure"));
  });
  const a = submit({ sync: true });
  const b = submit({});
  assert.deepEqual(await collect([a, b, "missing"], 1000), [
    { id: a, status: "error", text: "sync failure" },
    { id: b, status: "error", text: "async failure" },
    { id: "missing", status: "error", text: "Unknown job" },
  ]);
});
