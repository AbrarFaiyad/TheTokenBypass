import { ask } from "./driver.js";
import { scanSecrets, readFilesForPrompt } from "./guards.js";

export async function run({ prompt, files, conversation, max_chars = 8000, timeout_s = 900 }) {
  const full = prompt + (await readFilesForPrompt(files));
  scanSecrets(full);
  const r = await ask({ prompt: full, conversation, timeoutMs: timeout_s * 1000 });
  const shown = r.text.length > max_chars ? r.text.slice(0, max_chars) + `\n\n[truncated ${r.text.length - max_chars} chars]` : r.text;
  const note = r.timedOut ? "\n[warning: timed out, answer may be partial]" : "";
  return `${shown}\n\n---\n[piggyback] ${r.seconds}s | full answer: ${r.file} | continue with conversation: ${r.url}${note}`;
}
