import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createCompletionTracker } from "./completion.js";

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
  assistant: '[data-response-body], [data-message-author-role="assistant"]',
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

async function openChat(conversation) {
  const browser = await connect();
  const ctx = browser.contexts()[0] ?? (await browser.newContext());
  const page = await ctx.newPage();
  try {
    await page.goto(conversation && conversation !== "new" ? conversation : await newChatUrl(), { waitUntil: "domcontentloaded" });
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

// innerText drops paragraph breaks in ChatGPT's streamed-markdown DOM, so rebuild them.
async function lastAnswerText(page, assistant) {
  return assistant.last().evaluate((el) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll("button").forEach((n) => n.remove());
    clone.querySelectorAll("li").forEach((n) => n.prepend("- "));
    clone.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
    clone.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6,pre,tr,blockquote,div").forEach((n) => n.append("\n"));
    return clone.textContent.replace(/\n{3,}/g, "\n\n").trim();
  });
}

export async function ask({ prompt, conversation = "new", timeoutMs = 900_000 }) {
  const started = Date.now();
  const page = await openChat(conversation);
  try {
    const assistant = page.locator(SEL.assistant);
    const before = await assistant.count();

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
    while (performance.now() < deadline) {
      const t = (await assistant.count()) > before
        ? clean(await lastAnswerText(page, assistant)) : "";
      const streaming = (await page.locator(SEL.stop).count()) > 0;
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

    return { text, file, url: convUrl, seconds: Math.round((Date.now() - started) / 1000), timedOut };
  } finally {
    await page.close().catch(() => {});
  }
}
