## What Prosa is

An Android browser for reading, built with Tauri: pages load in an Android WebView, and Readability turns an article into a calm reading view. The repository is in English; the app, its guide and its site are in English and Italian.

## Where the code is

- `src/`: TypeScript. `reader.ts` decides what is an article and cleans it, `extract.ts` is the script run inside the page, `main.ts` and `styles.css` are the reading view. `npm run build` turns the extraction into `src-tauri/gen/android/app/src/main/assets/extract.js`, which is not tracked by git.
- `src-tauri/gen/android/app/src/main/java/io/github/aborruso/prosa/`: the native side, in Kotlin. It is written by hand despite the `gen/` path; only its `generated/` folder comes from Tauri.
- `src-tauri/src/`: Rust, the blocking of trackers and ads. Its filter lists, in `src-tauri/gen/android/app/src/main/assets/adblock/`, change only through `npm run filter-lists`.
- `site/`: the website and the user guide (`guide.html`, `it/guida.html`).
- `test/`: JavaScript tests, and `sites.json`, the real pages that once fooled the reading view.

## Commands

- `npm test`: the JavaScript tests, also run by the Test workflow on every pull request.
- `npm run build`: type check, reading view, `extract.js`, and the licence texts of the dependencies (`scripts/licenses.mjs`, which needs `cargo`, `JAVA_HOME` and `ANDROID_HOME`).
- `npm run sites`, after `npm run build`: runs the extraction on the pages of `test/sites.json` in headless Chrome. Live sites change; a failure the change does not touch is not a regression ([docs/hard-sites.md](docs/hard-sites.md)).
- `npm run tables`, after `npm run build`: the reading view's tables on `test/tables.html`, in headless Chrome at phone size ([docs/tables.md](docs/tables.md)).
- Kotlin unit tests: in `src-tauri/gen/android`, `./gradlew :app:testUniversalDebugUnitTest`, with `ANDROID_HOME` set to the Android SDK.
- `node scripts/check-okf.mjs`: the documentation format, also run in CI.
- Release build, signing and installing on a phone: [docs/build-and-install.md](docs/build-and-install.md) and [docs/phone-testing.md](docs/phone-testing.md).

## Rules that always apply

- Fix a behaviour, never a site: no rules keyed on a domain.
- A web page and anything computed inside it (`extract.js` runs there) are untrusted: the native side checks again what it gets from a page or another app before using it ([REVIEW.md](REVIEW.md#security)).
- A change people can see or use updates the user guide, and the site where it says what Prosa does, in English and Italian, in the same pull request. The pull request says "Guide: updated" or "Guide: unchanged".
- `design/SPEC.md` describes what the app does. A change that adds a feature, or changes a behaviour, screen, label, default or threshold it describes, updates the spec's section in the same pull request. It fell behind once (#244); keep it in step from now on. `design/EXTENSION.md` does the same for the desktop extension.
- The desktop extension is only for those who want to try it: zips on GitHub pre-releases of its own, with the steps in `extension/README.md` and `extension/README_it.md`, kept in step with each other. Until the maintainer says so, the home page, the guide, the privacy pages, the main `README.md` and the app's release notes do not mention it, and no page links to its own. A change to it updates `site/extension.html` and `site/it/estensione.html` (how to use it, privacy) instead of the guide and the privacy pages.
- `DESIGN.md` is the design system: colours, type, sizes, components. A change to any of them in the app updates `DESIGN.md` in the same pull request, or uses only what it already defines (#245).
- A new extraction rule comes with a test that fails without it. Run `npm test` before opening a pull request; no workflow runs the Kotlin unit tests, so run those too when Kotlin changes.
- Merge only when the maintainer asks.

What a review checks, in detail: [REVIEW.md](REVIEW.md). How a change gets in: [CONTRIBUTING.md](CONTRIBUTING.md). Branches, releases, filter lists: [docs/workflow.md](docs/workflow.md).

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (ondata/prosa), through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Documentation format

Files in `docs/`, `GLOSSARY.md`, `design/SPEC.md` and `design/EXTENSION.md` follow OKF v0.2 (Open Knowledge Format): YAML frontmatter with at least `type`, then `title`, `description`, `tags`, `timestamp`; `docs/index.md` lists every file under `docs/`, `docs/log.md` gets a dated entry for each change. Run `node scripts/check-okf.mjs` before committing. See the rules in `CONTRIBUTING.md`.
