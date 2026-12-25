---
type: Playbook
title: Workflow
description: From a report to a release - issue, branch, pull request, tag.
resource: https://github.com/ondata/prosa
tags: [github, release]
timestamp: 2026-12-25
---

# Steps

1. **Issue**, in English: what happens, why, and the proposed fix. Link the page that shows the problem, if it is public.
2. **Branch** from `main`, named after the change (`fix/...`, `feature/...`).
3. **Check on a phone** with a release build: see [Build and install](build-and-install.md) and [Testing on a phone](phone-testing.md). If a page fooled the reading view, add it to the [hard sites](hard-sites.md).
4. **Pull request** that closes the issue (`Fixes #n`), saying what was checked and how. If the change alters a label, a setting or a screen that the [user guide](../site/guide.html) describes, the same pull request updates the guide, in Italian and in English: the text always, the screenshots only when the screen they show has changed. The description says "Guide: updated" or "Guide: unchanged".
5. **Merge** only when the maintainer asks.
6. **Release**, when asked: see below.

# Release

These steps are the app's. The desktop extension has its own, below.

0. **Filter lists** refreshed less than a month ago (the date is in `src-tauri/gen/android/app/src/main/assets/adblock/SOURCES`)? If not, the refresh pull request first: see [Refresh the filter lists](#refresh-the-filter-lists).
1. Bump the version in `src-tauri/tauri.conf.json`, `package.json`, `package-lock.json` (twice: the root and `packages[""]`), `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`. In `tauri.conf.json` also bump `bundle.android.versionCode`, as `major*1000000 + minor*1000 + patch` (0.5.2 → 5002): F-Droid reads it to notice new versions.
   Write the F-Droid changelog for the new versionCode, in English and Italian, at most 500 characters each: `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` and `fastlane/metadata/android/it/changelogs/<versionCode>.txt`. Same plain words as the release notes.
   Write the release notes in `release-notes/v<version>.md` (step 4), with their screenshots in `site/img/`.
2. Commit as the bare version number (for example `0.1.5`), tag it `v0.1.5` and push both.
3. The [APK workflow](../.github/workflows/apk.yml) builds, signs and attaches `Prosa-<version>.apk` to a new GitHub release, in about six minutes, with `release-notes/v<version>.md` as its notes: nothing is left to do while it runs. After the release it also builds the app bundle for Google Play, kept as an artifact of the run. Without that file the release gets GitHub's generated notes, to be replaced with `gh release edit v<version> --notes-file ...`. If it fails while Gradle downloads plugins with "429 Too Many Requests" from Maven Central, run it again (`gh run rerun <id>`): it happened with 0.8.0, and the rerun passed.
   A version that ends in `.0` is also announced in [Announcements](https://github.com/ondata/prosa/discussions/categories/announcements), a discussion with the same notes, linked to the release. Versions with only fixes are not, nor is the desktop extension. If that step fails, the workflow still ends well, with an error among its annotations: `gh release edit v<version> --discussion-category Announcements`.
4. The release notes are a text for the people who use Prosa, not for developers: plain words, what changes for them. Screenshots link to the tag, so they show once it is pushed: `https://raw.githubusercontent.com/ondata/prosa/v<version>/site/img/<file>`.
   - **What's new**: the new features, each in a short paragraph. Where the change can be seen, two screenshots side by side, before and after, on the same page at the same point: take the first one before installing the new version.
   - **Fixes**: what works better now, as the reader sees it.
   - **How to update**: download the APK and open it; history and settings stay.
   - **Filter lists**, one line, only when they changed since the previous release: "Elenchi dei filtri aggiornati al <data>" / "Filter lists updated to <date>", also in the F-Droid changelog.
   - **Technical notes**, at the end and only if useful, then the link to the full changelog.
   - **Signing certificate**, last: its SHA-256 fingerprint, `12:11:D0:1C:43:85:C4:90:67:FE:BB:A7:36:EA:4D:FD:99:D1:5E:22:D4:2E:85:3C:CE:96:01:D4:6B:63:31:CA`, and a link to the README's *Checking the file*.
5. Check the published APK:
   - `gh attestation verify Prosa-<version>.apk -R ondata/prosa` (APKs built before the move to onData, up to 0.12.1: `--owner aborruso`, as `-R aborruso/prosa` now finds nothing);
   - `apksigner verify --print-certs`: the fingerprint above;
   - install it over the previous version on a phone, and check that history and settings stay.
6. **Google Play**: the app bundle that the workflow built goes to Play by hand: see [Publishing a release on Google Play, by hand](play-release.md).

# Release the desktop extension

When asked, on its own and with its own version:

1. Raise `version` in `extension/manifest.json`, if the last release already has it. After building, `npm run extension:test` and `npm run extension:test:firefox`, one at a time: the workflow does not run them.
   Write what changed in `release-notes/extension-v<version>.md`, in plain words, as for the app: the workflow adds how to install it, and stops if the file is missing.
2. On `main`, tag it `extension-v<version>` and push the tag.
3. The [Extension workflow](../.github/workflows/extension.yml) builds it and attaches `prosa-chrome-<version>.zip` and `prosa-firefox-<version>.zip`, ready to load, to a GitHub pre-release, with those notes. It stays a pre-release: the app's update check, the site and Obtainium look for the APK in the latest release.

# Refresh the filter lists

The lists that block trackers and ads ship inside the app (issues #186, #193). To refresh them, on a branch from `main`:

1. `npm run filter-lists`: downloads EasyList, EasyPrivacy, EasyList Italy and uBlock Origin's lists (from the latest commit of uAssets, with the files they include), saves them unmodified in `src-tauri/gen/android/app/src/main/assets/adblock/`, rewrites `SOURCES` and prints a table of rules added and removed per list. It stops, writing nothing, if a download fails, if a list's licence line changed (then read the new licence before going on), or if a list includes anything but a bare `.txt` file name, which would be written outside the folder.
2. `cargo test` in `src-tauri`: the lists still block known trackers and ads and let a site's own files through.
3. On a phone, with a release build: two or three news pages, in the Reading view and on the Original page.
4. A pull request "Filter lists: refresh", with the script's table in its description. It can be merged between releases too.

# Rules

- No code that gets around paywalls or logins.
- The signing key and its password never enter the repository.
- GitHub Actions are pinned by commit SHA, with the version in a comment (`actions/checkout@<sha> # v7.0.1`): a tag can be moved, a SHA cannot. To update one, take the SHA of the new version's tag (`gh api repos/<owner>/<action>/commits/<tag> --jq .sha`) and change both. Every workflow states its `permissions`, the fewest it needs.
- Every page of the site meets WCAG 2.2 level AA. Before merging a change to `site/`, check at least:
  - `lang` on the page, and on any passage in another language;
  - one `h1`, and headings in order without skipping levels;
  - a text alternative for every image that says what it shows; an empty `alt` only for decoration;
  - text contrast of at least 4.5:1, and 3:1 for large text and for icons and borders that carry meaning;
  - links that make sense on their own;
  - everything usable with the keyboard, with a visible focus;
  - readable at 200% zoom and at 320 px width, without scrolling sideways;
  - no information given only by colour.
- A change to `rust-toolchain.toml`, to the NDK, to `RUSTFLAGS` or to the signing in `apk.yml` waits for a reproducible trial build: see [F-Droid](fdroid.md).
