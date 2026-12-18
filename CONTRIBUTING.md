# Contributing to Prosa

Thank you for helping. Reports and ideas are as welcome as code.

## How a change gets in

Anyone can propose a change; the maintainer decides what goes into `main`.

An idea still to talk over, or a question, goes to [Discussions](https://github.com/ondata/prosa/discussions); an issue is for a bug, or for a change that is ready to be made.

1. **Open an issue**, in English: what happens, why it matters, and what you propose. If a page shows the problem, link it, as long as it is public.
2. **Fork** the repository and **branch** from `main`, named after the change (`fix/...`, `feature/...`, `docs/...`). You need no permission for this.
3. **Check it on a phone** with a release build, if the change touches the app. See [docs/build-and-install.md](docs/build-and-install.md) and [docs/phone-testing.md](docs/phone-testing.md). Sign it with a key of your own: it then does not install over the official Prosa, so uninstall that first (its history and settings go with it).
4. **Open a pull request** from your fork that closes the issue (`Fixes #n`) and says what you checked and how. If you touched Kotlin, run its unit tests yourself first: no workflow runs them. The automatic checks are the JavaScript tests (`npm test`), on every pull request, the documentation format, on pull requests that touch `docs/`, `GLOSSARY.md`, `design/SPEC.md` or `design/EXTENSION.md`, and the `DESIGN.md` lint, on pull requests that touch it; on your first pull request they wait for the maintainer to start them.
5. **The maintainer reviews it**, may ask for changes, and merges it or closes it. `main` is protected: changes reach it through merged pull requests, except the maintainer's release commits.

## Releases and the signing key

Releases are made by the maintainer only: a version commit and a `v…` tag. Only then does the [APK workflow](.github/workflows/apk.yml) sign the APK with the Prosa key, kept as two repository secrets. Pull requests never see it: GitHub does not pass secrets to workflows run from a fork, and the APK workflow runs only on tags.

The rest of the workflow, releases included, is in [docs/workflow.md](docs/workflow.md).

## Rules

- No code that gets around paywalls or logins.
- Never commit signing keys, passwords or other secrets.
- Treat a web page, and anything computed inside it, as untrusted: the native side checks again every address, file or name it gets from a page or from another app before using it. The security rules a review checks are in [REVIEW.md](REVIEW.md#security).
- [`DESIGN.md`](DESIGN.md) is the design system: the palette, the typefaces and their sizes, spacing, corners and the components with their states, in the [DESIGN.md format](https://github.com/google-labs-code/design.md), a YAML block of tokens with prose that explains them. Use only the values it defines; a change that adds or changes a colour, a size, a corner or a component state updates it in the same pull request. CI checks its format (`npx -y @google/design.md@0.4.0 lint DESIGN.md`). What each screen does is in [`design/SPEC.md`](design/SPEC.md), which is also kept up to date with the app.
- Documentation follows [OKF](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md) v0.2 (Open Knowledge Format): in `docs/`, `GLOSSARY.md`, `design/SPEC.md` and `design/EXTENSION.md`, every file starts with a YAML frontmatter that has at least `type` (and preferably `title`, `description`, `tags`, `timestamp`); `index.md` lists the files, `log.md` records changes under `## YYYY-MM-DD` headings. Check with `node scripts/check-okf.mjs`; CI runs it on pull requests that touch those files.

## Use of AI

Prosa is developed with the help of an AI assistant (Claude, by Anthropic). A person decides what to build, reviews every change and tests it on a phone before it is merged. Commits written with the assistant say so with a `Co-Authored-By` line.

Contributions made with AI tools are welcome, on these conditions:

- **Say so** in the pull request: which tool, and for what part of the change.
- **Review and test** it yourself: you must understand the code you propose and be able to explain it.
- **You are responsible** for the contribution, as for any other: it must be yours to give under the project's [MIT licence](LICENSE), and it must not copy code under other terms.
