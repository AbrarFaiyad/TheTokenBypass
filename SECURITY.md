# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.2.x | Yes |
| Earlier versions | No |

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/AbrarFaiyad/TheTokenBypass/security/advisories/new) on this repository. Do not open public issues for security vulnerabilities.

Include the affected version or commit, reproduction steps, impact and a minimal, sanitized example. Do not send live credentials, session cookies, browser profiles or private user data.

Acknowledgement, triage and remediation targets are best effort; there is no guaranteed response or resolution time. Please coordinate disclosure privately.

## Scope

In scope: vulnerabilities in piggyback's CLI, MCP server, browser integration, file and secret guards, answer handling and patch application, including failures of the documented security boundaries.

Out of scope: vulnerabilities solely in ChatGPT, Brave/Chromium, Claude Code or other third-party services; expected behaviour of explicit configuration overrides; and ordinary bugs without security impact. Report third-party vulnerabilities to the relevant provider. A vulnerability in how piggyback integrates a dependency remains in scope.

## Threat model

- The default CDP endpoint is on `127.0.0.1`. Any local process can reach the debug port and control the browser; loopback is not authentication. Do not expose it to the network.
- The dedicated Brave profile (by default `~/.piggyback/profile`) holds the user's ChatGPT session. Do not sign in to unrelated services in that profile or share it.
- Secret-pattern detection, sensitive-path checks, the 400,000-byte file limit and binary-file detection are heuristics, not a guarantee against disclosure. `PIGGYBACK_ALLOW_SENSITIVE=1` disables secret and sensitive-path checks.
- Prompts and appended file contents, including their paths, are shared with ChatGPT. Full answers are saved locally under the configured piggyback home. Treat these data as sensitive.
- ChatGPT output is untrusted. When `apply_to` is requested, the diff is applied only via `git apply` after path checks and `git apply --check`. Path checks do not validate the intent or safety of code changes. Inspect the working-tree diff before running or committing changes.
