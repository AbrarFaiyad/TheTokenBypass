import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const exec = promisify(execFile);

// Track other fences too, so an example inside a code block is not a patch.
export function diffBlock(markdown) {
  const blocks = [];
  let open;
  for (const line of markdown.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)) {
    const raw = line[0];
    const value = raw.replace(/\r?\n$|\r$/, "");
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(value);
    if (!fence) continue;
    const [, marker, info] = fence;
    if (!open) {
      if (marker[0] === "`" && info.includes("`")) continue;
      open = { marker, start: line.index, bodyStart: line.index + raw.length,
        diff: /^(diff|patch)$/.test(info.trim()) };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && !info.trim()) {
      if (open.diff) blocks.push({ start: open.start, end: line.index + value.length,
        body: markdown.slice(open.bodyStart, line.index) });
      open = undefined;
    }
  }
  if (open?.diff) throw new Error("Unclosed diff/patch fence");
  if (blocks.length !== 1) throw new Error(`Expected exactly one diff/patch fence; found ${blocks.length}`);
  return blocks[0];
}

export function extractDiff(markdown) {
  return diffBlock(markdown).body;
}

// Fail closed on quoted/ambiguous paths and non-text patches. Git also checks
// work-tree boundaries; never disable its path protection.
function patchFiles(diff) {
  const files = new Set();
  function checked(name, prefix = "") {
    if (!name.startsWith(prefix)) throw new Error(`Unsafe patch path: ${name}`);
    const file = name.slice(prefix.length);
    if (!file || /[\\:\x00-\x1f\x7f"]/.test(file) || file.includes("..") ||
        file.split("/").some(p => !p || p === "." || /^\.git$/i.test(p) ||
          /^git~\d+$/i.test(p) || /^[ ]|[ .]$/.test(p))) {
      throw new Error(`Unsafe patch path: ${name}`);
    }
    files.add(file);
    return file;
  }
  function headerName(line) {
    const raw = line.slice(4);
    const name = raw.split("\t")[0];
    if (name.includes(" ") && !raw.includes("\t")) throw new Error("Unsafe or ambiguous patch path");
    return name;
  }
  let oldPath, newPath, pending = false, headers = false, gitHeader = false;
  let oldLeft = 0, newLeft = 0, hunk = false;
  const lines = diff.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === "\\ No newline at end of file" && hunk) continue;
    if (oldLeft || newLeft) {
      if (line[0] === " " || line[0] === "-") oldLeft--;
      if (line[0] === " " || line[0] === "+") newLeft--;
      if (!/^[ +\-]/.test(line) || oldLeft < 0 || newLeft < 0) throw new Error("Invalid patch hunk");
      continue;
    }
    hunk = false;
    if (pending && !line.startsWith("+++ ")) throw new Error("Missing +++ patch header");
    if (line.startsWith("diff --git ")) {
      const names = line.slice(11);
      const split = names.indexOf(" b/");
      if (split < 0 || split !== names.lastIndexOf(" b/")) throw new Error("Unsafe or ambiguous diff --git paths");
      oldPath = checked(names.slice(0, split), "a/");
      newPath = checked(names.slice(split + 1), "b/");
      gitHeader = true;
      headers = false;
    } else if (line.startsWith("--- ")) {
      if (headers) { gitHeader = false; oldPath = newPath = undefined; }
      const name = headerName(line);
      if (name !== "/dev/null") {
        const file = checked(name, "a/");
        if (gitHeader && file !== oldPath) throw new Error("Conflicting old patch paths");
      }
      pending = true;
      headers = false;
    } else if (line.startsWith("+++ ") && pending) {
      const name = headerName(line);
      if (name !== "/dev/null") {
        const file = checked(name, "b/");
        if (gitHeader && file !== newPath) throw new Error("Conflicting new patch paths");
      }
      pending = false;
      headers = true;
    } else if (line.startsWith("@@ ") && headers) {
      const match = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
      if (!match) throw new Error("Invalid patch hunk header");
      oldLeft = Number(match[1] ?? 1);
      newLeft = Number(match[2] ?? 1);
      if (![oldLeft, newLeft].every(Number.isSafeInteger)) throw new Error("Invalid patch hunk size");
      hunk = true;
    } else if (gitHeader && !headers && /^(rename|copy) (from|to) /.test(line)) {
      const [, , direction, name] = /^(rename|copy) (from|to) (.+)$/.exec(line) || [];
      if (!name || checked(name) !== (direction === "from" ? oldPath : newPath)) throw new Error("Conflicting rename/copy paths");
    } else if (gitHeader && !headers && /^(index [0-9a-f]+\.\.[0-9a-f]+(?: [0-7]{6})?|(?:old mode|new mode|new file mode|deleted file mode) [0-7]{6}|(?:dis)?similarity index \d+%)$/.test(line)) {
      // Known non-path Git metadata.
    } else if (line === "" && i === lines.length - 1) {
      continue;
    } else {
      throw new Error(`Unsupported patch line: ${line.slice(0, 120)}`);
    }
  }
  if (oldLeft || newLeft || pending || !files.size) throw new Error("Incomplete or empty patch");
  return [...files];
}

export async function applyDiff(repoDir, diffText) {
  const dir = await fs.realpath(repoDir);
  const git = async (...args) => (await exec("git", ["-C", dir, ...args], { maxBuffer: 8 * 1024 * 1024 })).stdout;
  const [inside, root] = (await git("rev-parse", "--is-inside-work-tree", "--show-toplevel")).trimEnd().split(/\r?\n/);
  if (inside !== "true" || !root || path.relative(dir, await fs.realpath(root))) throw new Error("apply_to must be the Git work-tree root");
  const files = patchFiles(diffText);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "piggyback-patch-"));
  try {
    const file = path.join(temp, "answer.diff");
    await fs.writeFile(file, diffText, { encoding: "utf8", mode: 0o600 });
    await git("apply", "--check", "--ignore-whitespace", "--", file);
    // Get the stat before mutation so a reporting error cannot follow a successful apply.
    const stat = await git("apply", "--stat", "--ignore-whitespace", "--", file);
    await git("apply", "--ignore-whitespace", "--", file);
    return { files, stat };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
