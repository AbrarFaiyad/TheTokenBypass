# TheTokenBypass

`piggyback` is a CLI and MCP server that delegates text-based tasks from Claude Code to your signed-in ChatGPT web session through a local browser.

[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js >=20](https://img.shields.io/badge/node-%3E%3D20-blue)](https://nodejs.org/)
[![CI](https://github.com/AbrarFaiyad/TheTokenBypass/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AbrarFaiyad/TheTokenBypass/actions/workflows/ci.yml)
![Status: experimental, unofficial](https://img.shields.io/badge/status-experimental%2C%20unofficial-lightgrey)

**Disclaimer:** Unofficial software, not affiliated with OpenAI or Anthropic. It automates the ChatGPT web UI, which may conflict with OpenAI's terms. Use it on your own account at your own risk.

## Table of contents

- [Why](#why)
- [How it works](#how-it-works)
- [Subagent workflow](#subagent-workflow)
- [Features](#features)
- [Requirements](#requirements)
- [Package versions](#package-versions)
- [Install](#install)
- [Quick start](#quick-start)
- [MCP tool reference](#mcp-tool-reference)
- [Configuration](#configuration)
- [Security model](#security-model)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Why

Screenshot and click-by-click browser tools consume agent context with images and repeated tool calls. With `piggyback`, one synchronous MCP call sends a prompt and returns text. The full captured answer is saved locally, so the agent can limit the inline response.

ChatGPT web usage counts against your ChatGPT plan rather than Claude's token usage. Claude still spends tokens on prompts, tool results, reasoning and verification. Token savings are not guaranteed, and ChatGPT plan limits still apply.

## How it works

```mermaid
sequenceDiagram
    participant C as Claude Code
    participant M as MCP stdio
    participant P as piggyback
    participant B as Brave (local CDP)
    participant W as chatgpt.com
    participant F as Local filesystem
    C->>M: ask_chatgpt (wait=true)
    M->>P: Prompt and options
    P->>B: Connect via CDP (127.0.0.1 by default)
    B->>W: Submit prompt in a new tab
    W-->>B: Stream answer
    B-->>P: Capture answer as Markdown
    P->>F: Save full captured answer
    opt apply_to supplied
        P->>F: Validate and apply diff with Git
    end
    P-->>M: Text or diffstat, answer path and conversation URL
    M-->>C: Tool result
```

See [architecture](docs/ARCHITECTURE.md) for module responsibilities and data flow.

## Subagent workflow

The model in your harness orchestrates, and ChatGPT web acts as its subagent. Each call carries one small task. `piggyback` runs the calls and applies the diffs. Splitting, review, retries, commits and merges stay with the orchestrator. See [the skill](skill/SKILL.md).

```mermaid
flowchart TD
    A[Orchestrator splits the plan into small tasks] --> B[Wave of up to 10 independent tasks]
    A --> T[Tasks beyond 10 go to Codex GPT-Terra]
    T --> E
    B --> C1[ask_chatgpt task 1]
    B --> C2[ask_chatgpt task 2]
    B --> C3[ask_chatgpt task 10]
    C1 --> D[chatgpt_collect]
    C2 --> D
    C3 --> D
    D --> E[Orchestrator reviews each diff and runs checks]
    E --> F{Passed?}
    F -->|No, under 2 rounds| G[Send fix to the same conversation]
    G --> E
    F -->|No, limit reached| H[Orchestrator or another agent finishes the task]
    F -->|Yes| I[Commit, then next wave]
    H --> I
```

## Features

- `ask_chatgpt`: send a prompt and optional local text files; receive Markdown with the saved answer path and conversation URL.
- `chatgpt_collect`: collect or poll background jobs submitted with `wait: false`. Each ask opens a separate tab. Use distinct conversations for parallel work. Jobs remain in memory until server restart.
- `chatgpt_status`: check browser connectivity and the availability of the ChatGPT composer as a sign-in check.
- Auto-apply: extract one fenced `diff` or `patch`, check paths and run `git apply --check` before applying. Replace the patch in the inline reply with a diffstat on success; other text remains. Timed-out answers are not applied.
- Project routing: choose a default ChatGPT project or override it for a new chat.
- Conversation continuation: pass the conversation URL from the previous result.
- Secret and sensitive-path guards: reject known secret patterns and sensitive paths by default.
- Fixed model. The tool selects `6.2 Sol Instant` before typing and sends nothing without confirmation from the picker.
- Exact code-block capture: use the copy-code payload where available, preserving whitespace and diff markers without writing to the system clipboard.

## Requirements

| Requirement | Details |
| --- | --- |
| Node.js | 20 or newer |
| npm | Install package and dependencies |
| Git | Required for `apply_to` or `--apply` and Git-based installation |
| Browser | Brave, or compatible Chrome/Chromium via `PIGGYBACK_BROWSER` |
| ChatGPT account | Signed in to the dedicated browser profile |
| OS | Windows, macOS, Linux browser discovery; Tested in CI on Windows, macOS and Linux (Node 20 and 22) |
| `gh` CLI | Optional for external branch and PR workflows; not used by `piggyback` |

## Package versions

From [`package.json`](package.json):

| Package or engine | Kind | Version or range |
| --- | --- | --- |
| `piggyback` | Package | `0.2.0` |
| `@modelcontextprotocol/sdk` | Runtime | `^1.0.0` |
| `playwright-core` | Runtime | `^1.40.0` |
| `zod` | Runtime | `^3.23.0` |
| `linkedom` | Development | `^0.18.12` |
| `node` | Engine | `>=20` |

Exact resolved dependency versions are in [`package-lock.json`](package-lock.json).

## Install

```sh
npm install -g github:AbrarFaiyad/TheTokenBypass
```

Alternatively, clone and install locally:

```sh
git clone https://github.com/AbrarFaiyad/TheTokenBypass.git
cd TheTokenBypass
npm install
npm link
```

Launch the dedicated browser and sign in to ChatGPT once. Keep that window open while using the tool. The driver normally tries to launch the browser if CDP is unreachable.

```sh
piggyback brave
```

Optionally set a default project (replace the placeholder with your project ID), then check the connection and register with Claude Code:

```sh
piggyback project "https://chatgpt.com/g/g-p-<id>/project"
piggyback status
claude mcp add piggyback -s user -- piggyback serve
```

On Windows, if Claude Code cannot spawn `piggyback`, use `-- cmd /c piggyback serve` instead.

Optional: copy [`skill/SKILL.md`](skill/SKILL.md) to `~/.claude/skills/piggyback/SKILL.md` for delegation guidance.

## Quick start

Ask a question with an optional local text file (`-f` is repeatable):

```sh
piggyback ask "Summarize this package manifest." -f package.json
```

From a Git work-tree root, request one unified diff and apply it:

```sh
piggyback ask "Return one fenced diff improving the README." -f README.md --apply .
git diff
```

Start a new chat in a particular project:

```sh
piggyback ask "Outline a test plan." --project "https://chatgpt.com/g/g-p-<id>/project"
```

Continue an existing thread with `--conversation URL`, using the URL from the previous response footer.

## MCP tool reference

### `ask_chatgpt`

| Parameter | Type | Required | Default / behavior |
| --- | --- | --- | --- |
| `prompt` | Nonempty string | Yes | Self-contained prompt |
| `files` | Array of strings | No | No files; local text file paths to append |
| `conversation` | String | No | `"new"`; or an existing `https://chatgpt.com/` URL |
| `max_chars` | Positive integer | No | `8000`; inline answer cap before truncation notice and footer |
| `timeout_s` | Positive integer | No | `900`; answer timeout in seconds |
| `apply_to` | Nonempty string | No | Unset; Git work-tree root for auto-apply |
| `project` | String | No | Configured default; project URL for new chats |
| `wait` | Boolean | No | `true`; `false` returns a job ID immediately |

The CLI `ask` uses an inline cap of `1e9` characters instead of the MCP default. Both save the captured answer before attempting patch application.

### `chatgpt_collect`

| Parameter | Type | Required | Default / behavior |
| --- | --- | --- | --- |
| `jobs` | Array of strings | Yes | Job IDs to collect |
| `timeout_s` | Integer, 0 to 2147483 | No | `30`; seconds to wait, `0` polls |

Returns a JSON array as text with `id`, `status` (`running`, `done` or `error`) and `text` for each requested job.

### `chatgpt_status`

No parameters. Returns JSON text with `connected`, `signedIn` and `url` on success; an MCP error result on failure.

## Configuration

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PIGGYBACK_CDP` | `http://127.0.0.1:9222` | CDP endpoint; keep it local |
| `PIGGYBACK_HOME` | `~/.piggyback` | Base directory for profile, answers and config |
| `PIGGYBACK_PROJECT` | Unset | Default project URL; overrides `config.json` |
| `PIGGYBACK_BROWSER` | Unset | Browser executable; otherwise search OS-specific Brave paths |
| `PIGGYBACK_NO_LAUNCH` | Unset | Set to `1` to disable automatic browser launch |
| `PIGGYBACK_ALLOW_SENSITIVE` | Unset | Set to `1` to disable secret and sensitive-path guards; avoid doing so |

`~/.piggyback/config.json` (under `PIGGYBACK_HOME` if set) stores the `project` key. Set it with `piggyback project URL`. New-chat precedence: per-call `project`, then `PIGGYBACK_PROJECT`, then `config.json`, then `https://chatgpt.com/`. An existing conversation URL takes precedence over project routing. Missing or unreadable config falls back to an empty object.

## Security model

**What is guarded:**

- Known secret patterns in the combined prompt and appended files; sensitive path names such as `.env`, `.ssh`, `.aws` and `credentials`.
- A per-file limit of 400,000 bytes and rejection of NUL-containing files (a binary-file heuristic).
- `apply_to` must resolve to the Git work-tree root. Patch paths are checked for traversal, absolute paths, `.git` components and ambiguous or unsupported syntax. Git's own path protections remain enabled.
- Git commands use `execFile` with argument arrays, not a shell. No shell or filesystem tool is exposed to ChatGPT by this server.
- Nonempty explicit conversation values must be `new` or start with `https://chatgpt.com/`. Explicit project URLs and the `project` CLI command must match `https://chatgpt.com/g/g-p-<id>/project` (optional trailing slash). Environment and manually edited config project defaults are trusted, not revalidated.

**What is not protected:**

- The launched browser's debug port binds to `127.0.0.1`; any local process able to reach it can control the browser. Do not expose it remotely.
- The dedicated profile holds your ChatGPT session. Do not sign in to other accounts there. Saved answers are ordinary local files, not encrypted by the tool.
- Guards are heuristics, not a sandbox or comprehensive secret scanner. Path-name checks do not resolve symlink targets before reading files.
- ChatGPT sees whatever you send, including absolute path labels for appended files. Review inputs for confidential data.
- Model output is untrusted. Patch validation is not content review. Auto-apply can modify or delete work-tree files; review changes before running code or committing.

See [SECURITY.md](SECURITY.md) for the vulnerability reporting process and threat model.

## Limitations

- UI scraping can break when ChatGPT changes its composer, response DOM or copy-code controls. Completion is a heuristic based on quiet, unchanged text.
- ChatGPT plan, message and rate limits still apply. The tool does not bypass authentication or human verification.
- Calls can take seconds to minutes. Timeout results may be partial; a missing answer is an error.
- The default setup uses one dedicated Brave/Chromium profile and CDP endpoint shared by all calls.
- Every prompt runs on `6.2 Sol Instant`. No option selects another model.
- Reconstructed Markdown can differ from the on-page rendering. Code widgets without accessible copy payloads can be omitted.

## Roadmap

- Broader tests with DOM fixtures.
- Live browser tests (ChatGPT DOM fixtures are not exercised in CI).
- Reviewed patch workflow before mutation, beyond current path and applicability checks.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep changes focused and run the checks before submitting a pull request:

```sh
npm ci --no-audit --no-fund && npm run check && npm test
```

## License

[MIT](LICENSE).
