import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createCompletionTracker } from "./completion.js";
import { domToMarkdown } from "./markdown.js";
import { ensureModel } from "./model.js";

export const CDP_URL = process.env.PIGGYBACK_CDP || "http://127.0.0.1:9222";
export const HOME = process.env.PIGGYBACK_HOME || path.join(os.homedir(), ".piggyback");

// New chats start from the configured ChatGPT project page so they stay grouped there.
// Set with `piggyback project <url>` (saved in HOME/config.json) or PIGGYBACK_PROJECT.
export async function readConfig() {
  try {
    return JSON.parse(await fs.readFile(path.join(HOME, "config.json"), "utf8"));
  } catch {
    return {};
  }
}
async function newChatUrl() {
  return process.env.PIGGYBACK_PROJECT || (await readConfig()).project || "https://chatgpt.com/";
}

const SEL = {
  composer: '#prompt-textarea, [contenteditable="true"]',
  send: 'button[aria-label="Send"], [data-testid="send-button"]',
  stop: '[data-testid="stop-button"]:visible, button[aria-label^="Stop"]:visible',
  assistant: '[data-response-body]',
};

export class PiggybackError extends Error {}

let browserP = null;

async function connect() {
  if (browserP) {
    const b = await browserP.catch(() => null);
    if (b?.isConnected()) return b;
    browserP = null;
  }
  browserP = connectOrLaunch().catch((e) => {
    browserP = null;
    throw e;
  });
  return browserP;
}

// If the dedicated browser is closed, open it and wait for its debug port.
// Set PIGGYBACK_NO_LAUNCH=1 to disable.
async function connectOrLaunch() {
  try {
    return await chromium.connectOverCDP(CDP_URL, { timeout: 5000 });
  } catch (first) {
    if (process.env.PIGGYBACK_NO_LAUNCH === "1")
      throw new PiggybackError(`Cannot reach the browser at ${CDP_URL}. Start it with: piggyback brave  (${first.message.split("\n")[0]})`);
    const { launchBrave } = await import("./brave.js");
    launchBrave();
    const deadline = Date.now() + 30000;
    let last = first;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        return await chromium.connectOverCDP(CDP_URL, { timeout: 5000 });
      } catch (e) {
        last = e;
      }
    }
    throw new PiggybackError(`Launched the browser but could not reach ${CDP_URL} within 30s (${last.message.split("\n")[0]})`);
  }
}

async function openChat(conversation, project) {
  const browser = await connect();
  const ctx = browser.contexts()[0] ?? (await browser.newContext());
  const page = await ctx.newPage();
  try {
    await page.goto(conversation && conversation !== "new" ? conversation : (project ?? await newChatUrl()), { waitUntil: "domcontentloaded" });
    try {
      await page.locator(SEL.composer).first().waitFor({ state: "visible", timeout: 25000 });
    } catch {
      const out = (await page.getByRole("button", { name: /log in|sign in/i }).count()) > 0 || /auth|login/.test(page.url());
      throw new PiggybackError(
        out
          ? "ChatGPT is not signed in in the piggyback browser. Run `piggyback brave`, sign in once, then retry."
          : "ChatGPT composer not found (UI changed, human-verification page, or rate limit). Look at the piggyback browser window."
      );
    }
    return page;
  } catch (e) {
    await page.close().catch(() => {});
    throw e;
  }
}

export async function status() {
  const page = await openChat("new");
  const url = page.url();
  await page.close().catch(() => {});
  return { connected: true, signedIn: true, url };
}

function clean(text) {
  return text.replace(/^(Worked|Thought|Reasoned)\s+for\s+[^\n]*\n+/i, "").trim();
}

// Evaluate the serializer in the page, where the original DOM is available.
async function lastAnswerText(page, assistant) {
  return assistant.last().evaluate(domToMarkdown);
}

// Route the page's clipboard writes into a page variable. This tab is ours and
// is closed after the call, so the user's system clipboard is never touched.
async function hookClipboard(page) {
  await page.evaluate(() => {
    if (window.__pbHooked) return;
    window.__pbHooked = true;
    window.__pbCopied = null;
    const cb = navigator.clipboard;
    cb.writeText = async (t) => { window.__pbCopied = String(t); };
    cb.write = async (items) => {
      for (const it of items) {
        if (it.types.includes("text/plain")) window.__pbCopied = await (await it.getType("text/plain")).text();
      }
    };
    // ChatGPT's "Copy code" uses execCommand("copy") on a selected hidden textarea.
    const exec = document.execCommand.bind(document);
    document.execCommand = (cmd, ...rest) => {
      if (String(cmd).toLowerCase() !== "copy") return exec(cmd, ...rest);
      const a = document.activeElement;
      window.__pbCopied = a && typeof a.value === "string" && a.value ? a.value : String(document.getSelection() || "");
      return true;
    };
  });
}

// Some code blocks (e.g. diffs) render without their raw source in the DOM and
// strip +/- markers visually. Their "Copy code" button still yields the exact
// source; store it where domToMarkdown looks for it. Call only when not streaming.
async function hydrateCodeBlocks(answer) {
  const widgets = answer.locator('[data-client-defined-widget="code_block"]');
  const n = await widgets.count();
  for (let i = 0; i < n; i++) {
    const w = widgets.nth(i);
    const has = await w.evaluate((el) => el.matches("[data-chatgpt-copy-code]") || !!el.querySelector("[data-chatgpt-copy-code]"));
    if (has) continue;
    const btn = w.locator('button[aria-label="Copy code"]');
    if (!(await btn.count())) continue;
    await w.evaluate(() => { window.__pbCopied = null; });
    await btn.first().click({ force: true });
    await w.evaluate(async (el) => {
      for (let t = 0; t < 40 && window.__pbCopied === null; t++) await new Promise((r) => setTimeout(r, 50));
      if (window.__pbCopied !== null) el.setAttribute("data-chatgpt-copy-code", window.__pbCopied);
    });
  }
}

export async function ask({ prompt, conversation = "new", project, timeoutMs = 900_000 }) {
  const started = Date.now();
  const page = await openChat(conversation, project);
  try {
    const assistant = page.locator(SEL.assistant);
    const before = await assistant.count();

    // Mandatory model check before anything is typed.
    const model = await ensureModel(page).catch((e) => {
      throw new PiggybackError(e.message);
    });

    await page.locator(SEL.composer).first().click();
    // ChatGPT persists unsent drafts per page; clear before pasting.
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
    // A synthetic paste keeps newlines intact in the rich-text composer.
    await page.evaluate(([sel, text]) => {
      const el = document.querySelector(sel);
      el.focus();
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [SEL.composer, prompt]);

    await page.locator(SEL.send).first().click({ timeout: 20000 });
    // Capture the conversation URL now; the SPA may navigate elsewhere later.
    await page.waitForURL(/\/c\/[0-9a-f-]{20,}/, { timeout: 30000 }).catch(() => {});
    const convUrl = page.url();

    const deadline = performance.now() + timeoutMs;
    const tracker = createCompletionTracker();
    let timedOut = true;
    await hookClipboard(page);
    while (performance.now() < deadline) {
      const streaming = (await page.locator(SEL.stop).count()) > 0;
      const answered = (await assistant.count()) > before;
      if (answered && !streaming) await hydrateCodeBlocks(assistant.last());
      const t = answered ? clean(await lastAnswerText(page, assistant)) : "";
      if (tracker.observe(t, streaming, performance.now())) {
        timedOut = false;
        break;
      }
      const remaining = deadline - performance.now();
      if (remaining > 0) await page.waitForTimeout(Math.min(1000, remaining));
    }
    const text = tracker.text;
    if (!text) throw new PiggybackError(`No answer after ${Math.round(timeoutMs / 1000)}s.`);

    await fs.mkdir(path.join(HOME, "answers"), { recursive: true });
    const file = path.join(HOME, "answers", `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}.md`);
    await fs.writeFile(file, text, "utf8");

    return { text, file, model, url: convUrl, seconds: Math.round((Date.now() - started) / 1000), timedOut };
  } finally {
    await page.close().catch(() => {});
  }
}
