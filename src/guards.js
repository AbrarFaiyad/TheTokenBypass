import fs from "node:fs/promises";
import path from "node:path";

const SECRET_PATTERNS = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["OpenAI/Anthropic-style API key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["AWS access key id", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
];

const SENSITIVE_PATH = /(^|[\\/])(\.env(\..*)?|\.ssh|\.aws|\.gnupg|\.npmrc|\.netrc|\.git-credentials|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|auth\.json|secrets?(\..*)?)([\\/]|$)/i;

const allowSensitive = () => process.env.PIGGYBACK_ALLOW_SENSITIVE === "1";

export function scanSecrets(text) {
  if (allowSensitive()) return;
  const hits = SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([n]) => n);
  if (hits.length)
    throw new Error(`Refusing to send: text looks like it contains ${hits.join(", ")}. Remove it, or set PIGGYBACK_ALLOW_SENSITIVE=1 to override.`);
}

const MAX_FILE_BYTES = 400_000;

export async function readFilesForPrompt(files = []) {
  let out = "";
  for (const f of files) {
    const abs = path.resolve(f);
    if (!allowSensitive() && SENSITIVE_PATH.test(abs))
      throw new Error(`Refusing to send ${abs}: path looks sensitive. Set PIGGYBACK_ALLOW_SENSITIVE=1 to override.`);
    const buf = await fs.readFile(abs);
    if (buf.length > MAX_FILE_BYTES) throw new Error(`${abs} is ${buf.length} bytes; limit is ${MAX_FILE_BYTES}. Send an excerpt.`);
    if (buf.includes(0)) throw new Error(`${abs} looks binary.`);
    out += `\n\n--- FILE: ${abs} ---\n\`\`\`\n${buf.toString("utf8")}\n\`\`\``;
  }
  return out;
}
