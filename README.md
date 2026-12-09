# TheTokenBypass

> CLI and MCP command: `piggyback`.

Let Claude Code piggyback on **your own signed-in ChatGPT web session**. One MCP tool, `ask_chatgpt`, sends a prompt to ChatGPT in a dedicated Brave/Chromium window and returns the answer, so long reasoning, drafting and second opinions spend ChatGPT quota instead of Claude tokens.

```
Claude Code ──MCP/stdio──▶ piggyback ──CDP (127.0.0.1)──▶ Brave (own profile) ──▶ chatgpt.com
```

## Why it is cheap in Claude tokens
Driving a browser through screenshots and click-by-click tools burns context. piggyback talks to the browser from a Node process: Claude makes **one** tool call and gets back **text** (capped by `max_chars`, full answer saved to a file).

## Why it is safe by construction
ChatGPT gets **no** access to your machine. There is no inbound tunnel, no shell, no file tools exposed to the web. Data only flows when Claude passes it in `prompt` or `files`, and then:
- Text that looks like secrets (API keys, tokens, private keys, JWTs) is refused.
- Sensitive paths (`.env`, `.ssh`, `.aws`, `credentials`, ...) are refused.
- Files over 400 KB or binary files are refused.
- Override with `PIGGYBACK_ALLOW_SENSITIVE=1` only if you mean it.

The debug port listens on `127.0.0.1` only and the browser uses a **dedicated profile** (`~/.piggyback/profile`). Any local process can drive that browser, so sign in to nothing else there.

## Setup
Requires Node 20+ and Brave (or set `PIGGYBACK_BROWSER` to any Chromium executable).

```sh
npm install -g github:AbrarFaiyad/TheTokenBypass    # or: git clone, npm install
piggyback brave        # opens the dedicated window; sign in to ChatGPT once (tools reopen it automatically if closed)
piggyback project https://chatgpt.com/g/g-p-<id>/project   # optional: keep all chats inside one ChatGPT project
piggyback status
claude mcp add piggyback -s user -- piggyback serve
```

On Windows, if Claude Code cannot spawn `piggyback`, use `-- cmd /c piggyback serve`.

Optional: copy `skill/SKILL.md` to `~/.claude/skills/piggyback/SKILL.md` so Claude knows when to delegate.

## Tools
| Tool | Purpose |
|---|---|
| `ask_chatgpt` | `prompt`, optional `files[]`, `conversation` (`"new"` or a chat URL to continue), `max_chars`, `timeout_s`, `project` (ChatGPT project URL), `apply_to` (git repo root: auto-apply the single ```diff block and return only a diffstat), `wait` (`false` returns a job id) |
| `chatgpt_collect` | `jobs[]`, `timeout_s`: wait for background jobs started with `wait: false` |
| `chatgpt_status` | Browser reachable and signed in? |

### Token-saving patterns
- **Auto-apply:** ask for one ```diff block and pass `apply_to`. The diff lands in your working tree via `git apply` (paths checked, no shell, never `..`, absolute or `.git/` paths); Claude sees only the diffstat. Review with `git diff` before committing.
- **Parallel agents:** submit several tasks with `wait: false`, then `chatgpt_collect` them. Each runs in its own tab and chat.
- **Exact code:** answers are rebuilt as Markdown from the page; code blocks are read through ChatGPT's own "Copy code" action, captured inside the tab, so diffs are byte-exact and your system clipboard is untouched.

Shell: `piggyback ask "prompt" -f file.py [--conversation URL] [--apply DIR] [--project URL]`.

## Config
| Env | Default |
|---|---|
| `PIGGYBACK_CDP` | `http://127.0.0.1:9222` |
| `PIGGYBACK_HOME` | `~/.piggyback` (profile, answers, `config.json`) |
| `PIGGYBACK_PROJECT` | project URL for new chats (overrides `config.json`) |
| `PIGGYBACK_BROWSER` | path to browser executable |

## Limits and honesty
- It scripts the ChatGPT web UI. That can break when the UI changes, and automating the website may be against OpenAI's terms. Personal use on your own account, at your own risk. Not affiliated with OpenAI or Anthropic.
- It uses whatever model your ChatGPT account currently selects; no model switching in v0.1.
- ChatGPT message limits for your plan still apply.
- Slow: seconds to minutes per call.

MIT licensed.
