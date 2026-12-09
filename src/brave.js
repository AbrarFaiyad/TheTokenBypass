import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOME, CDP_URL } from "./driver.js";

const CANDIDATES = {
  win32: [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "BraveSoftware/Brave-Browser/Application/brave.exe"),
    "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
    "C:/Program Files (x86)/BraveSoftware/Brave-Browser/Application/brave.exe",
  ],
  darwin: ["/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"],
  linux: ["/usr/bin/brave-browser", "/usr/bin/brave", "/snap/bin/brave", "/opt/brave.com/brave/brave-browser"],
};

export function launchBrave() {
  const exe = process.env.PIGGYBACK_BROWSER || (CANDIDATES[os.platform()] || []).find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error("Brave not found. Set PIGGYBACK_BROWSER to a Brave/Chrome/Chromium executable.");
  const port = new URL(CDP_URL).port || "9222";
  const profile = path.join(HOME, "profile");
  fs.mkdirSync(profile, { recursive: true });
  const child = spawn(
    exe,
    [
      `--remote-debugging-port=${port}`,
      "--remote-debugging-address=127.0.0.1",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "https://chatgpt.com/",
    ],
    { detached: true, stdio: "ignore" }
  );
  child.unref();
  return { exe, profile, port };
}
