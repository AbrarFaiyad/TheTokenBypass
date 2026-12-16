# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.2.3] - 2026-12-16

### Changed

- A wave now holds up to 10 parallel tasks. Tasks beyond 10 go to Codex (GPT-Terra).

## [0.2.2] - 2026-12-16

### Changed

- The skill and the `ask_chatgpt` description now direct the harness model to send one small task per call and to run independent tasks in parallel.

## [0.2.1] - 2026-12-16

### Changed

- Every prompt now runs on `6.2 Sol Instant`. The tool sends nothing if the model picker does not confirm this model.
- The result footer names the model.

### Removed

- The Chat mode switch and the `model` and `effort` settings from commit `70ab085`.

## [0.2.0] - 2026-12-09

### Added

- DOM-to-Markdown reconstruction with tests and in-tab capture of original code-block contents.
- Optional diff application to a Git working tree with strict path checks and a diffstat.
- Background jobs through `wait: false` and the `chatgpt_collect` tool.
- Per-request ChatGPT project selection via the `project` parameter and `--project` CLI option.

### Changed

- Automatically launch the dedicated browser when its debug port is unavailable; set `PIGGYBACK_NO_LAUNCH=1` to disable this behaviour.
- Restrict conversation URLs to `https://chatgpt.com/`.

### Fixed

- Harden answer completion detection using a tested quiet-window tracker.
- Cap inline output even when automatic diff application fails.

## [0.1.0] - 2026-12-09

### Added

- Initial MCP bridge from Claude Code to the user's signed-in ChatGPT web session using Brave CDP.
- CLI commands for browser launch, status, project configuration and prompts.
- Secret-pattern and sensitive-path checks, file-size and binary-file guards, and local answer storage.
