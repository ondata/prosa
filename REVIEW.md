# Review instructions

Prosa is an Android browser for reading: a Tauri app whose native side is Kotlin (`src-tauri/gen/android/app/src/main/java/io/github/aborruso/prosa/`, hand-written despite the `gen/` path), with the article extraction in TypeScript (`src/`), blocking in Rust (`src-tauri/src/`) and a bilingual website (`site/`). These rules come from bugs that reached a pull request or a phone in this repository's history.

## What Important means here

Important is a change that breaks what a person sees or keeps: a page that no longer opens in the reading view, the wrong article shown, a crash, a leak of data, a release that F-Droid cannot reproduce, a change people can see or use that the guide or the site does not tell them about. Wording, naming and refactoring suggestions are Nit at most.

## Always check

### Reading view and extraction (`src/reader.ts`, `src/extract.ts`)

- A fix recognises a behaviour, never a site: no checks on a domain or a URL. The only lists of known names are `CONSENT_SELECTOR` and `AUDIO_PLAYER_SELECTOR`, vendors' widgets found on many sites. A per-site rule is Important.
- A new rule has a test in `test/browser.test.mjs` that fails without it, and the page that showed the problem goes into `test/sites.json` with `expect` and `why`. Flag a rule with neither.
- A threshold (word counts, heading counts, characters) states what it was measured on. A rule that turns a page away from the reading view needs a counter-example check: the list-of-articles rule (#210) later hid a real article with many related stories (#235), and the 400-word preview rule (#67) let a 439-word preview through as a whole article (#237). Prefer what the page declares (`og:type`, JSON-LD) to a count.
- `extract()` runs inside the remote page: it must not throw on pages that forbid strings in `innerHTML` (Trusted Types, lemonde.fr, #200), and it returns `'loading'` rather than `null` while the document is not there yet (#51, #73).

### Native side (Kotlin)

- Every asynchronous result (`evaluateJavascript`, `postDelayed`, network and WebView callbacks) checks that it still belongs to the page on screen (`nav.revision`, `nav.url`) before acting. Stale results have shown the previous article, reopened a failed page or extracted the old page after a reload (#53, #167, #176, #230).
- A new load sets `pageLoaded = false` and `awaitingStart = true` as `load()` does, or `update()` extracts the page that is leaving (#230).
- Long work stays off the main thread (`io.execute`): a long article takes seconds to convert; a quote that is too long once ran out of memory (#84).
- Every new user-visible string exists in both `res/values/strings.xml` and `res/values-it/strings.xml`.

### Security

- A web page is untrusted, and so is anything computed inside it: `extract.js` runs in the page's own JavaScript, so its checks protect nothing on their own. Before the native side loads an address from it or hands it to Android, it checks it again (`webUrl` for the site view); it never makes a file name, a path or an intent from it unchecked. A value from the page that reaches one of these without a native check is Important (#303).
- What another app returns (a picked file, an intent, an activity result) is checked on the native side too: only what was asked for, never Prosa's own files or a `file:` path (#307).
- `renderArticle` is the reading view's sanitiser: every new allowed tag or attribute needs a reason in the pull request. `id` is kept only with DOMPurify's `user-content-` prefix and only where an in-page link points (#336); `class`, `style`, event handlers and `data-` attributes never pass.
- `res/xml/file_paths.xml` shares only the folders Prosa shares, each named (`cache/camera/`, `cache/cartoline/`); never `.` (#307).
- A script that downloads (`scripts/filter-lists.mjs`) never turns a downloaded value into a path, an address or a command without checking it first (#303).
- In `.github/workflows/`, every action is pinned by commit SHA with its version in a comment, and every workflow states the fewest `permissions` it needs ([docs/workflow.md](docs/workflow.md#rules), #305).

### Privacy and blocking

- Trackers are never loaded, on any page or view, with no exception per site; the main frame is never blocked.
- A change that contacts a new host, stores something new or asks a new permission updates the privacy page (`site/privacy.html` and `site/it/privacy.html`) in the same pull request.
- The filter lists in `src-tauri/gen/android/app/src/main/assets/adblock/` are committed unmodified, only through `npm run filter-lists`.
- No code that gets around paywalls or logins.

### Release and reproducible build

- A version bump changes `src-tauri/tauri.conf.json`, `package.json`, `package-lock.json` (twice), `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock` together, sets `versionCode` to `major*1000000 + minor*1000 + patch`, and adds the F-Droid changelog for that code in `en-US` and `it`, 500 characters at most each.
- A change to `rust-toolchain.toml`, the NDK, `RUSTFLAGS` or the signing in `.github/workflows/apk.yml` is Important unless the pull request reports a reproducible trial build (`docs/fdroid.md`).
- The signing key, its password or a debugging switch such as `WebView.setWebContentsDebuggingEnabled(true)` never enter the repository.

### Guide, site and notes

The site is how people learn what Prosa does: a change they can see or use that the site does not tell them about is Important.

- A new feature, or a changed label, setting, menu item, screen or behaviour, updates the user guide (`site/guide.html` and `site/it/guida.html`) in the same pull request. The description says "Guide: updated" or "Guide: unchanged"; flag a change people can see that says "Guide: unchanged", or says neither.
- When the change alters what Prosa does or does not do, as the home page tells it (what it offers, privacy, "What it can't do"), it also updates `site/index.html`, `site/it/index.html`, their Markdown versions `site/index.md` and `site/it/index.md`, and `README.md`.
- A screenshot that shows a screen the change alters is retaken in the same pull request, or the description says it is not yet: the menu screenshot missed Reload in #230 until #231. Its alt text lists what the new picture shows.
- English and Italian pages keep the same sections in the same order. Italian uses the words Italian really uses (Android's own Italian labels; terms Italian keeps in English stay in English), not a literal translation.
- Every site page meets WCAG 2.2 AA: `lang`, one `h1`, headings in order, alt text that says what the picture shows and lists what the screenshot really shows, contrast, 320 px without sideways scrolling. A new or replaced screenshot keeps its `width`/`height` matching the file.
- A new feature, or a change to a behaviour, screen, label, default or threshold that `design/SPEC.md` describes, updates the spec's section in the same pull request. Flag a change that leaves the spec saying something the code no longer does, or a new feature with no place in it. The spec is behind for older features (#244): flag only what the pull request itself changes.
- A colour, typeface, size, corner radius, component or component state added or changed in the app, and not in `DESIGN.md`, updates it in the same pull request. Flag values outside its palette and scales that the pull request introduces; older ones are in #245.
- Files in `docs/` keep their OKF frontmatter (`type` at least), are listed in `docs/index.md`, and the change has a dated entry in `docs/log.md`.

## Cap the nits

Report at most five Nits per review.

## Do not report

- Generated or vendored content: `src-tauri/gen/android/app/src/main/java/io/github/aborruso/prosa/generated/`, the filter lists under `assets/adblock/`, lockfiles.
- Formatting and the OKF frontmatter rules that `node scripts/check-okf.mjs` already checks in CI.
- Pages in `test/sites.json` that fail in headless Chrome for reasons the pull request does not touch: live sites change and some block robots (`docs/hard-sites.md`).
