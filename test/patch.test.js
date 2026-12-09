import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractDiff, diffBlock, applyDiff } from "../src/patch.js";

const change = name => `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1 +1 @@\n-old\n+new\n`;

async function repo(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "piggyback-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  git("init", "-q");
  git("config", "core.autocrlf", "false"); // deterministic line endings on Windows hosts
  await fs.writeFile(path.join(dir, "file.txt"), "old\n");
  git("add", "file.txt");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "base");
  return dir;
}

test("extract exactly one complete diff or patch fence without changing bytes", () => {
  const diff = change("file.txt");
  const fenced = "```diff\n" + diff + "```";
  const markdown = "intro\n" + fenced + "\noutro";
  assert.equal(extractDiff(markdown), diff);
  const block = diffBlock(markdown);
  assert.equal(markdown.slice(block.start, block.end), fenced);
  assert.equal(extractDiff("~~~patch\r\n+  x\r\n~~~"), "+  x\r\n");
  assert.throws(() => extractDiff("nothing"), /found 0/);
  assert.throws(() => extractDiff(fenced + "\n" + fenced), /found 2/);
  assert.throws(() => extractDiff("```diff\nunfinished"), /Unclosed/);
  assert.throws(() => extractDiff("````text\n" + fenced + "\n````"), /found 0/);
});

test("apply a checked patch and return changed files and stat", async t => {
  const dir = await repo(t);
  const result = await applyDiff(dir, change("file.txt"));
  assert.deepEqual(result.files, ["file.txt"]);
  assert.match(result.stat, /file\.txt/);
  assert.equal(await fs.readFile(path.join(dir, "file.txt"), "utf8"), "new\n");
  await assert.rejects(applyDiff(dir, change("file.txt")));
});

test("reject unsafe paths before applying any part of a patch", async t => {
  const dir = await repo(t);
  for (const bad of [
    change("../file.txt"), change("a..b"), change(".git/config"),
    change("nested/.GIT/config"), change("/tmp/file.txt"),
    change("file.txt").replace("--- a/file.txt", "--- /tmp/file.txt"),
    change("file.txt").replace("+++ b/file.txt", "+++ C:/file.txt"),
    change("file.txt").replace("+++ b/file.txt", '+++ "b/\\056git/config"'),
    "diff --git a/file.txt b/file.txt\nsimilarity index 100%\nrename from file.txt\nrename to .git/config\n",
  ]) {
    await assert.rejects(applyDiff(dir, change("file.txt") + bad), /Unsafe|unsafe/);
    assert.equal(await fs.readFile(path.join(dir, "file.txt"), "utf8"), "old\n");
  }
});

test("apply additions and deletions, including paths with spaces", async t => {
  const dir = await repo(t);
  const diff = "diff --git a/file.txt b/file.txt\ndeleted file mode 100644\n--- a/file.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n" +
    "diff --git a/new file.txt b/new file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/new file.txt\t\n@@ -0,0 +1 @@\n+new\n";
  const { files } = await applyDiff(dir, diff);
  assert.deepEqual(files, ["file.txt", "new file.txt"]);
  await assert.rejects(fs.access(path.join(dir, "file.txt")));
  assert.equal(await fs.readFile(path.join(dir, "new file.txt"), "utf8"), "new\n");
});
