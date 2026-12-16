# Working on Prosa

* [Workflow](workflow.md) - From a report to a release: issue, branch, pull request, tag.
* [Build and install](build-and-install.md) - Build the release APK on Windows, sign it and install it on a phone.
* [Testing on a phone](phone-testing.md) - adb, scrcpy to see the phone on the desktop, and the checks before touching the screen.
* [Hard sites](hard-sites.md) - Pages that once fooled the reading view, checked live in headless Chrome.
* [Tables in the reading view](tables.md) - The tables found on real pages, reduced to a sample page, and the rules checked on it in headless Chrome.
* [Future ideas](future-ideas.md) - Ideas that fit Prosa and could be done, kept for later: why not now, and what would bring them back.
* [Opening a local HTML file: research](local-file-research.md) - How file managers hand over an HTML file, how a WebView could show it safely, and the cost behind "not now".
* [Related tools](related-tools.md) - Tools close to what Prosa does, used or only studied, and what to take from them.
* [WCXB benchmark](wcxb.md) - Score the extraction on 2,008 saved pages with the expected text, against plain Readability.
* [Before and after](before-after.md) - Check that a change to the extraction helps one page and does not hurt the others.
* [F-Droid](fdroid.md) - The reproducible build, the trial that proves it, and the submission checklist.
* [Google Play developer account](play-console-account.md) - How onData's Play Console account was opened and verified, step by step, with what to check when something breaks.
* [Publishing a release on Google Play, by hand](play-release.md) - After the GitHub release: build the app bundle, sign it with the upload key, internal testing, production, review.
* [Writing the guide](writing-the-guide.md) - The choices behind the user guide and the site: audience, two languages, facts, screenshots, accessibility.

# Agent skills

* [Issue tracker](agents/issue-tracker.md) - Where issues live (GitHub Issues, through gh), Wayfinder maps included.
* [Domain docs](agents/domain.md) - How agent skills read GLOSSARY.md and docs/adr/.

# Decisions

* [0001 F-Droid ships Prosa with our own signature](adr/0001-fdroid-ships-our-signature.md) - Reproducible builds, so GitHub and F-Droid ship the same APK.

# History

* [Log](log.md) - Changes to these notes.
