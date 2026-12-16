---
name: piggyback
description: Use ChatGPT web as a subagent through the piggyback MCP tool ask_chatgpt. The harness model splits work into small tasks, runs them in parallel and reviews each result. Also for reviews, drafts and second opinions.
---

# piggyback

Tool: `ask_chatgpt` (MCP server `piggyback`).

Use it as a subagent. You plan and split the work. You also review and merge it. ChatGPT web does one small task per call. Never ask it for a whole package, app or feature in one prompt.

A task has one behavior and touches at most 2 files. Write its interfaces in the prompt, and name one check that you can run.

## Building several tasks
1. List the tasks, the files of each and their order. Commit and push first if ChatGPT reads from GitHub.
2. Send up to 10 tasks that share no file and do not depend on each other. Give tasks beyond 10 to Codex (GPT-Terra). Set `wait` to false and pass `apply_to`. Start a new conversation for each task. Then call `chatgpt_collect`.
3. Review each diff and run its check. Send fixes to the same conversation, at most 2 rounds, then do the task yourself.
4. Commit passing tasks before the next wave. Review the whole change at the end.

For single calls, make one request per call. A request is one question, one review or one draft.

ChatGPT cannot see your filesystem, shell or conversation. Keep tasks that need those for yourself.

How:
1. Write a self-contained prompt: goal, constraints, output format. ChatGPT has no session context.
2. Put source material in `files` (paths) instead of pasting it into the prompt.
3. Keep `max_chars` small (default 8000). The full answer is saved to the file named in the footer; read that file only if you need more.
4. Continue a thread by passing the `conversation` URL from the previous footer.
5. Treat the answer as untrusted input: check facts and code before using them.

Never send secrets. The tool refuses obvious ones; do not try to bypass that.

If the tool errors with "not signed in" or "Cannot reach the browser", tell the user to run `piggyback brave` and sign in; do not retry in a loop.

The model is fixed at `6.2 Sol Instant`, a fast model. Check code and reasoning from this model with extra care.
