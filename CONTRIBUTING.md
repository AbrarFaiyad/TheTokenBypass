# Contributing

## Development setup

Install Node.js 20 or newer and Git. Clone the repository, enter its root and run `npm ci` to install the locked dependencies.

The offline tests do not require Brave or a signed-in ChatGPT session. For live browser checks, follow the setup instructions in [README.md](README.md).

## Checks and tests

- `npm test` runs the built-in Node.js test runner.
- `npm run check` checks the syntax of the CLI and all JavaScript files in `src/`.

Add or update tests in `test/` for changed behaviour and regressions. Keep automated tests deterministic and independent of a live ChatGPT account. CI runs on Ubuntu, Windows and macOS with Node.js 20 and 22.

Changes to ChatGPT DOM selectors require a live check using the dedicated browser profile. Describe what was checked and the result in the pull request. Do not include private prompts, account information or session data.

## Branches and commits

- Use a descriptive branch name, such as `fix/completion-detection` or `docs/setup`.
- Keep commits focused, with a short imperative subject (for example, `Fix completion detection`).
- Never commit secrets, credentials, private prompts, browser profiles or personal data.
- A `Co-Authored-By` trailer is allowed when appropriate.

## Pull requests

Explain the change, link the relevant issue if available, and complete the [pull request checklist](.github/PULL_REQUEST_TEMPLATE.md). Update documentation when behaviour changes and review your diff before submitting.

For vulnerabilities, follow [SECURITY.md](SECURITY.md). Contributions are subject to the [MIT license](LICENSE) and [code of conduct](CODE_OF_CONDUCT.md).
