import { ask } from "./driver.js";
import { scanSecrets, readFilesForPrompt } from "./guards.js";
import { diffBlock, applyDiff } from "./patch.js";

export async function run({ prompt, files, conversation, max_chars = 8000, timeout_s = 900, apply_to, project }) {
  if (project !== undefined && !/^https:\/\/chatgpt\.com\/g\/g-p-[\w-]+\/project\/?$/.test(project)) {
    throw new Error("Invalid ChatGPT project URL");
  }
  if (conversation && conversation !== "new" && !/^https:\/\/chatgpt\.com\//.test(conversation)) {
    throw new Error("conversation must be \"new\" or a https://chatgpt.com/ URL");
  }
  const full = prompt + (await readFilesForPrompt(files));
  scanSecrets(full);
  const r = await ask({ prompt: full, conversation, project, timeoutMs: timeout_s * 1000 });
  let shown = r.text;
  if (apply_to !== undefined) {
    try {
      if (r.timedOut) throw new Error("Refusing to apply a timed-out answer");
      const block = diffBlock(r.text);
      const { files, stat } = await applyDiff(apply_to, block.body);
      shown = r.text.slice(0, block.start) + `[diff applied to ${apply_to}: ${files.length} files]\n${stat.trimEnd()}` + r.text.slice(block.end);
    } catch (e) {
      shown = `[diff apply failed: ${e.message || e}]\n\n${r.text}`;
    }
  }
  // Cap every inline answer, including failed applies; the full text stays in r.file.
  if (shown.length > max_chars) shown = shown.slice(0, max_chars) + `\n\n[truncated ${shown.length - max_chars} chars]`;
  const note = r.timedOut ? "\n[warning: timed out, answer may be partial]" : "";
  return `${shown}\n\n---\n[piggyback] ${r.seconds}s | ${r.model} | full answer: ${r.file} | continue with conversation: ${r.url}${note}`;
}
