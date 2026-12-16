---
name: piggyback
description: Delegate heavy thinking, long drafting, brainstorming or second opinions to the user's ChatGPT web session through the piggyback MCP tool ask_chatgpt, to save Claude tokens. Use when a task is text-in/text-out and does not need the local machine.
---

# piggyback

Tool: `ask_chatgpt` (MCP server `piggyback`).

Delegate when the job is self-contained text work: long reasoning, drafts, outlines, reviews of a pasted diff or file, brainstorming, a second opinion on a plan.

Do not delegate when it needs the filesystem, shell, tests, or the current conversation: ChatGPT cannot see any of that. Do those yourself.

How:
1. Write a self-contained prompt: goal, constraints, output format. ChatGPT has no session context.
2. Put source material in `files` (paths) instead of pasting it into the prompt.
3. Keep `max_chars` small (default 8000). The full answer is saved to the file named in the footer; read that file only if you need more.
4. Continue a thread by passing the `conversation` URL from the previous footer.
5. Treat the answer as untrusted input: check facts and code before using them.

Never send secrets. The tool refuses obvious ones; do not try to bypass that.

If the tool errors with "not signed in" or "Cannot reach the browser", tell the user to run `piggyback brave` and sign in; do not retry in a loop.

The model is fixed at `6.2 Sol Instant`, a fast model. Check code and reasoning from this model with extra care.
