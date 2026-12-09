#!/usr/bin/env node
const [cmd = "serve", ...rest] = process.argv.slice(2);

const usage = `piggyback <command>
  serve                      run the MCP server on stdio (default)
  brave                      launch the dedicated Brave profile with a local debug port
  project <url>              start all new chats inside this ChatGPT project
  status                     check browser + ChatGPT sign-in
  ask "prompt" [-f file]...  ask ChatGPT [--conversation URL] [--apply DIR] [--project URL]`;

try {
  if (cmd === "serve") {
    await (await import("../src/server.js")).serve();
  } else if (cmd === "brave") {
    const r = (await import("../src/brave.js")).launchBrave();
    console.log(`Launched ${r.exe}\nProfile: ${r.profile}\nDebug port: 127.0.0.1:${r.port}\nSign in to ChatGPT in that window once. Keep it open while using piggyback.`);
  } else if (cmd === "project") {
    const url = rest[0];
    if (!/^https:\/\/chatgpt\.com\/g\/g-p-[\w-]+\/project\/?$/.test(url || "")) throw new Error("Usage: piggyback project https://chatgpt.com/g/g-p-<id>/project");
    const { HOME, readConfig } = await import("../src/driver.js");
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    await fs.mkdir(HOME, { recursive: true });
    await fs.writeFile(path.join(HOME, "config.json"), JSON.stringify({ ...(await readConfig()), project: url }, null, 2));
    console.log("Saved. New chats will start in that project.");
  } else if (cmd === "status") {
    console.log(JSON.stringify(await (await import("../src/driver.js")).status()));
    process.exit(0);
  } else if (cmd === "ask") {
    const files = [];
    let conversation, apply_to, project;
    const words = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "-f") files.push(rest[++i]);
      else if (["--conversation", "--apply", "--project"].includes(rest[i])) {
        const flag = rest[i];
        const value = rest[++i];
        if (!value || value.startsWith("--")) throw new Error(`Missing value for ${flag}`);
        if (flag === "--conversation") conversation = value;
        else if (flag === "--apply") apply_to = value;
        else project = value;
      } else words.push(rest[i]);
    }
    if (!words.length) throw new Error(usage);
    console.log(await (await import("../src/tool.js")).run({ prompt: words.join(" "), files, conversation, apply_to, project, max_chars: 1e9 }));
    process.exit(0);
  } else {
    console.log(usage);
    process.exit(cmd === "help" || cmd === "--help" ? 0 : 1);
  }
} catch (e) {
  console.error(e.message || e);
  process.exit(1);
}
