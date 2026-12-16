# Architecture

`piggyback` is a Node.js CLI and MCP stdio server. It controls a signed-in ChatGPT browser via Playwright's Chromium CDP connection. It does not expose local execution tools to the website.

## Module map

| Module | Responsibility |
| --- | --- |
| [`bin/piggyback.js`](../bin/piggyback.js) | CLI dispatch, argument parsing, project configuration and direct asks |
| [`src/server.js`](../src/server.js) | MCP stdio transport, Zod schemas and tool handlers |
| [`src/tool.js`](../src/tool.js) | Input validation, prompt assembly, ask orchestration, optional patch application and result formatting |
| [`src/driver.js`](../src/driver.js) | CDP connection, config lookup, tab lifecycle, prompt submission, capture and persistence |
| [`src/brave.js`](../src/brave.js) | Browser discovery and detached launch with dedicated profile and loopback debug port |
| [`src/completion.js`](../src/completion.js) | Track the latest nonempty answer and detect a continuous quiet interval |
| [`src/markdown.js`](../src/markdown.js) | Serialize the rendered DOM and available code-copy payloads as Markdown |
| [`src/guards.js`](../src/guards.js) | Read and label text files; reject sensitive paths, known secrets, oversized and NUL-containing files |
| [`src/model.js`](../src/model.js) | Select `6.2 Sol Instant` in the model picker and stop the send without confirmation |
| [`src/patch.js`](../src/patch.js) | Extract a single fenced patch, validate paths and apply through Git |
| [`src/jobs.js`](../src/jobs.js) | In-memory background job submission and timed collection |

## Module dependencies

Arrows show local imports; dashed arrows show dynamic imports. `jobs.js` receives its runner from `server.js` rather than importing `tool.js` itself.

```mermaid
flowchart TD
    CLI[bin/piggyback.js] -.-> Server[server.js]
    CLI -.-> Driver[driver.js]
    CLI -.-> Brave[brave.js]
    CLI -.-> Tool[tool.js]
    Server --> Tool
    Server --> Driver
    Server --> Jobs[jobs.js]
    Tool --> Driver
    Tool --> Guards[guards.js]
    Tool --> Patch[patch.js]
    Driver --> Markdown[markdown.js]
    Driver --> Completion[completion.js]
    Driver --> Model[model.js]
    Driver -.-> Brave
    Brave --> Driver
```

The driver exports the home and CDP settings used by the launcher. It loads the launcher dynamically when the initial CDP connection fails and auto-launch is enabled.

## Ask sequence

```mermaid
sequenceDiagram
    participant C as MCP server or CLI
    participant T as tool.js
    participant G as guards.js
    participant D as driver.js
    participant B as Browser tab (via CDP)
    participant W as chatgpt.com
    participant M as markdown.js
    participant Q as completion.js
    participant F as Local filesystem
    participant P as patch.js
    C->>T: run(args)
    T->>T: Validate explicit project and conversation
    T->>G: Read files and scan combined prompt
    G-->>T: Validated prompt material
    T->>D: ask(prompt, conversation, project, timeout)
    D->>B: Connect or launch; open tab and navigate
    D->>B: Clear composer and dispatch synthetic paste
    B->>W: Submit prompt
    D->>B: Capture conversation URL
    D->>B: Hook clipboard write/writeText and execCommand(copy)
    loop Until quiet completion or timeout
        W-->>B: Stream or render response
        D->>B: Check stop control and new assistant response
        opt New response and not streaming
            D->>B: Hydrate missing code-copy payloads
            B->>B: Click Copy code; intercept copy into page variable
            B->>B: Store payload in data-chatgpt-copy-code
        end
        D->>M: Evaluate DOM serializer in tab when answer exists
        M-->>D: Markdown snapshot
        D->>Q: Observe text and streaming state
        Q-->>D: Completion state and latest nonempty text
    end
    D->>F: Save latest nonempty Markdown or error if absent
    D->>B: Close tab in finally
    D-->>T: Text, file path, URL, elapsed time, timeout flag
    opt apply_to supplied and answer not timed out
        T->>P: Extract one diff or patch fence
        P->>F: Validate root and paths; git apply --check, --stat, apply
        P-->>T: Files and diffstat or error
    end
    T-->>C: Capped text or diffstat plus footer
```

The completion tracker requires five continuous seconds of unchanged, nonempty text with no streaming indicator. Timeout with nonempty text returns a partial capture; the tool refuses to apply it. Timeout without text raises an error.

The code-copy hook intercepts writes in the temporary tab rather than reading or overwriting the system clipboard. The serializer preserves the captured code string without trimming and chooses a fence longer than any backtick run in the payload. Other content is reconstructed from the DOM, not retrieved as original Markdown. Missing copy payloads can cause code widgets to be omitted.

For `wait: false`, `server.js` submits the same `run` function to the job table and immediately returns an ID. `chatgpt_collect` returns snapshots of those in-memory jobs. Parallel jobs should use separate conversations and nonconflicting work trees.

## Data flow and local storage

| Location | Contents and lifecycle |
| --- | --- |
| `~/.piggyback/answers/` | Timestamped Markdown captures with random suffixes; saved before patch application, not automatically deleted |
| `~/.piggyback/profile/` | Dedicated browser user-data directory containing the signed-in session; retained across launches |
| `~/.piggyback/config.json` | Default `project` URL, written by the `project` CLI command; read for new chats |
| OS temporary directory | Temporary `piggyback-patch-*` directory containing `answer.diff`; removed in `finally` |
| `apply_to` work tree | Files modified by Git on successful apply; no commit or push |

`PIGGYBACK_HOME` overrides the base directory for the first three locations. Job state stays in server memory. The full captured answer remains on disk even if the inline result is truncated or patch application fails. No output is written to the system clipboard by the hooked copy operations.
