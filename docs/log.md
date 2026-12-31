# Docs Update Log

## 2026-12-31
* **Update**: [Hard sites](hard-sites.md): a page declared for subscribers that shows its own paywall box is a preview, however long (Substack, ilfoglio.it, #466).

## 2026-12-30
* **Update**: [Hard sites](hard-sites.md), [SPEC](../design/SPEC.md): a free article that shows only its start until a button is pressed is no longer called subscriber-only (inc.com, #465).

## 2026-12-29
* **Update**: [Extension](../design/EXTENSION.md), [DESIGN](../DESIGN.md): **Copy as Markdown** and **Save as Markdown** move from **Aa** to a new **⋮** menu in the reader's header (#462).
* **Update**: [SPEC](../design/SPEC.md): Back from the reading view skips a site's animation between pages, which held it for 4 seconds (#460).

## 2026-12-27
* **Update**: [Hard sites](hard-sites.md): before the text, a line that is only the publication date and the label of a control ("Follow") stay out (cbr.com, howtogeek.com, #458).

## 2026-12-26
* **Update**: [Hard sites](hard-sites.md): a message the page keeps fixed off the screen until it is needed ("Link copied to clipboard") stays out of the text (collider.com, #456).
* **Update**: [Hard sites](hard-sites.md): the results of a search, recognised by a text field that holds what the address asks, stay the original page (#452).
* **Update**: [SPEC](../design/SPEC.md), [DESIGN](../DESIGN.md): the fast scroll handle is always on screen, on every article longer than the screen; before, only from four screens and while scrolling (#450).

## 2026-12-25
* **Update**: [Google Play release](play-release.md), [Workflow](workflow.md): CI builds and signs the app bundle on every app tag; the build on the PC stays as a fallback (#448).

## 2026-12-24
* **Update**: [Google Play release](play-release.md): how to record the video of Read aloud with a clear voice.
* **Update**: [Google Play release](play-release.md): where the video of Read aloud for the declaration is.
* **Update**: [Google Play release](play-release.md): the foreground service of Read aloud is to be declared, with a video (#358).
* **Update**: [SPEC](../design/SPEC.md), [DESIGN](../DESIGN.md): **Read aloud** in the menu, with its player and the mark of the paragraph being read (#358).
* **Update**: [SPEC](../design/SPEC.md): a new article takes the focus, so TalkBack reads from its title (#442).
* **Update**: [SPEC](../design/SPEC.md): deleted text, quotations in a sentence and the numbers of lists keep their meaning in the reading view (#440).

## 2026-12-23
* **Update**: [SPEC](../design/SPEC.md): an AMP page, or one that frames its article, opened again from outside leads to its article again (#436).
* **Update**: [Hard sites](hard-sites.md): the lines of the author, under the title, no longer run together (cartographicperspectives.org, #434).
* **Update**: [Hard sites](hard-sites.md): a title with a colon keeps its first part when the heading has it too (cartographicperspectives.org, #431).
* **Update**: [Hard sites](hard-sites.md), [Extension](../design/EXTENSION.md): the extension reads an article shown in a frame of the same site where it is, without opening its address (cartographicperspectives.org, #430).
* **Update**: [Hard sites](hard-sites.md): text in a closed `<details>` does not make a page an article (dovevannoinostrisoldi.com, #428).
* **Update**: [Hard sites](hard-sites.md): a title escaped twice as JSON in the structured data (`\"`) shows without the backslashes (tuttosport.com, #420).
* **Update**: [Hard sites](hard-sites.md), [SPEC](../design/SPEC.md), [Extension](../design/EXTENSION.md): a page that only frames its article at the same site, as Open Journal Systems does, opens the framed page and reads it; the extension shows it as it is (cartographicperspectives.org, #422).
* **Update**: [Hard sites](hard-sites.md): an article with "see also" boxes, whose heading and title lead to the same story, is not taken for a list of news (tg24.sky.it, #421).
* **Update**: [Hard sites](hard-sites.md): of an endless scroll's articles in blocks that are not `<article>`, the one titled as the page is read (mondosanita.it, #419).
* **Update**: [Hard sites](hard-sites.md): a page that says in JSON-LD it is an article is not taken for a list because of the headings that link to other stories, as a short article with one "read also" card (palermotoday.it, #418).

## 2026-12-19
* **Update**: [Workflow](workflow.md): a version of the app with new features is also announced in the discussions on GitHub.
* **Update**: [Workflow](workflow.md): a release of the desktop extension has notes of its own, in `release-notes/extension-v<version>.md`.
* **Update**: [Hard sites](hard-sites.md): a page with a customizable select is read, and nothing in it is taken for something else (#413).
* **Update**: [Hard sites](hard-sites.md): text in a closed dialog does not make a page an article (#412).

## 2026-12-18
* **Update**: [Extension](../design/EXTENSION.md): a **Share** button in the reader's header, with the system's share window or, where there is none, a copy of the address.
* **Update**: [Workflow](workflow.md): the desktop extension is released ready to load, as zips on a pre-release of its own; its [README](../extension/README.md) is now a guide for those who want to try it, also [in Italian](../extension/README_it.md).
* **Update**: [Hard sites](hard-sites.md), [SPEC](../design/SPEC.md), [Extension](../design/EXTENSION.md): search results and web applications, such as a webmail, stay the original page (#407).
* **Update**: [Hard sites](hard-sites.md): `npm run sites` reads a page as soon as its text stops changing, and why not more tabs.
* **Update**: [Hard sites](hard-sites.md): a list of news, or an app, of which one item or a leftover can be extracted stays the original page (geodati.gov.it, #404), and how the rule was measured.
* **Update**: [Extension](../design/EXTENSION.md): **Copy as Markdown** and **Save as Markdown** in Aa, with the app's conversion and frontmatter; saving opens the browser's Save as window and needs the `downloads` permission.
* **Update**: [SPEC](../design/SPEC.md): **Copy as Markdown** in the menu, next to Save as Markdown: title, address and text on the clipboard, without the frontmatter. Also on text selected in the reading view, for that passage alone. The menu opens in full, and scrolls when it is taller than the sheet, with a bar that stays visible (also in [DESIGN](../DESIGN.md)).
* **Update**: until the [extension](../design/EXTENSION.md) is distributed, the guide, the privacy pages and the README do not mention it. Its guide and privacy notes are in pages no other page links to ([English](../site/extension.html), [Italian](../site/it/estensione.html)), and its build steps in [extension/README.md](../extension/README.md).
* **Update**: [Extension](../design/EXTENSION.md): email and phone links work in the reader, and Back keeps the place also where the address changes without loading a page.
* **Update**: privacy pages ([English](../site/extension.html#privacy), [Italian](../site/it/estensione.html#privacy)): what the extension can access, what it keeps and how to clear it.
* **Update**: the home page and the guide's table of contents do not point to the extension while it is being debugged; its section of the guide stays.

## 2026-12-17
* **Update**: [Extension](../design/EXTENSION.md) and guides: in Firefox, an install without the prompt has no site access until it is turned on in about:addons.
* **Update**: [Extension](../design/EXTENSION.md): Back or Forward to an article opens the reader where the reading stopped, as on Android.
* **Update**: [Extension](../design/EXTENSION.md): an Images button in the reader's header and the same choice in Aa, off by default and global, as in the app; the article's https images, without Prosa's filter lists.
* **Update**: [Extension](../design/EXTENSION.md): Ctrl+P in the reader prints the article on as many pages as it needs; the browser's own Print gives the original page, not one screen of the reader and blank pages.
* **Add**: [Extension specification](../design/EXTENSION.md), moved out of design/SPEC.md, with what differs from the app and between Chrome and Firefox.
* **Add**: Firefox build of the extension (`extension/dist-firefox`), its test `npm run extension:test:firefox` over WebDriver BiDi, and the Firefox steps in the [README](../extension/README.md) and the [English](../site/extension.html) and [Italian](../site/it/estensione.html) guides.
* **Update**: [Chrome extension](../extension/README.md) marks the content script with its version and checks repeated navigation in open tabs after updates.
* **Update**: [Chrome extension](../design/SPEC.md#desktop-extension-local-chrome-experiment) shows reading progress and Back to top, links to the website and retires stale scripts after an update.
* **Update**: [Chrome menu](../design/SPEC.md#desktop-extension-local-chrome-experiment) saves the current view for a site or clears the preference.
* **Update**: [Chrome toolbar](../design/SPEC.md#desktop-extension-local-chrome-experiment) shows ON for each tab in reading mode.
* **Add**: [Desktop extension experiment](../design/SPEC.md#desktop-extension-local-chrome-experiment), local build and Chrome checks in the [README](../extension/README.md), and the [English](../site/extension.html) and [Italian](../site/it/estensione.html) guides.
* **Update**: [Hard sites](hard-sites.md): a short line that begins with the title and goes on gives back what follows the title; a block whose class says `comment` stays out, a known limit (#398).
* **Update**: [Hard sites](hard-sites.md): links to the page's own sections no longer count toward a block of links, so an article's table of contents stays (#396).

## 2026-12-16
* **Add**: [Publishing a release on Google Play, by hand](play-release.md): the steps used for 0.16.5 and 0.16.6, from the app bundle to the review; CI is still an open question (#390).
* **Update**: [Workflow](workflow.md): after the GitHub release, the Google Play release.
* **Update**: [WCXB benchmark](wcxb.md): when to use it, as a check before and after a change, not a score to raise; DAnIEL has HTML only too; the language of the pages is a limit only for recognising consent walls and subscriber previews, not for the extraction.
* **Update**: [WCXB benchmark](wcxb.md): the script builds `extract.js` itself; limits added: no external CSS, `test` overlapping `dev` (#386).
* **Add**: [WCXB benchmark](wcxb.md): `scripts/wcxb.mjs` scores the extraction on WCXB against plain Readability; first results (#224).
* **Add**: [Opening a local HTML file: research](local-file-research.md), moved from a throwaway branch so that [Future ideas](future-ideas.md) keeps its source (#372).
* **Add**: [Future ideas](future-ideas.md), with its first idea: open a saved HTML file from another app, not now (#378).
* **Update**: [Related tools](related-tools.md): htmlsift, a learned extractor, studied; its benchmarks could score Prosa's extraction (#224).

## 2026-12-15
* **Update**: [Tables](tables.md) and design/SPEC.md 2.6: a table just wider than the screen no longer flickers; the frozen first column keeps its width limit whether the table scrolls or not (#362).

## 2026-12-14
* **Update**: [Hard sites](hard-sites.md): of several articles, the one titled as the page is read (#347), unless a heading titled as the page is outside every article, where a card can repeat the title (tomshw.it, #356).
* **Update**: design/SPEC.md, long-press on a link or an image: an image opened on its own in the original page fits the window (#354).
* **Update**: design/SPEC.md, long-press on a link or an image: an image has Download image, Share image, Copy image link and Open image, in both views; a linked image has the link's items first (#352).

## 2026-12-13
* **Add**: [Google Play developer account](play-console-account.md): the accounts involved, metadata for debugging, the steps that opened and verified onData's Play Console account, and what to check when something breaks (#300).
* **Update**: design/SPEC.md 6.3, About screen: a **Privacy** row after Guide opens the privacy notes, now a page of the site (`site/privacy.html`, `site/it/privacy.html`) that adds the developer, a contact address and how long data is kept; `PRIVACY.md` points to it (#299).

## 2026-12-12
* **Update**: design/SPEC.md, AMP pages, and [Hard sites](hard-sites.md): an AMP page is left only once; coming back to it, by Back or because the regular page sends back to it (marktechpost.com), the AMP page is read itself.
* **Update**: design/SPEC.md 2.8 and new 2.9: a link to a place in the article scrolls the reading view there, and the hidden notes are linked from their number and back (#336).
* **Update**: [Workflow](workflow.md): the release notes are written before the tag, in `release-notes/v<version>.md`, and the APK workflow publishes the release with them.
* **Update**: [Before and after](before-after.md) and [Hard sites](hard-sites.md): `TABS` sets how many pages load at once; `npm run sites` loads six at once too.
* **Update**: design/SPEC.md 2.8, new: notes a page keeps hidden next to their marker are read, at the end, each after its marker; [Hard sites](hard-sites.md): the same (#322).
* **Update**: design/SPEC.md 6.2, start screen: the address field no longer takes focus, so Prosa opens without the keyboard and with ⋮ in place (#332).
* **Update**: design/SPEC.md, files and downloads: an APK has a notification only while it downloads, and installs from Downloads (#329).
* **Update**: design/SPEC.md 6.3, About screen: Check for updates, only on tap, hidden when a store installed Prosa; the last paragraph also names GitHub; the downloaded APK opens from Downloads, not from a notification, which on Android 10-13 would not install it (#325, #328).

## 2026-12-11
* **Update**: [Hard sites](hard-sites.md): a block the page shows stays, even with `hidden` in its class name, as Tailwind's `overflow-hidden` (#326).
* **Added**: [Related tools](related-tools.md): what was learned from Defuddle, Obsidian Web Clipper and the libraries that draw formulas, also when Prosa does not use them.
* **Update**: design/SPEC.md 2.7, new: formulas in the reading view, drawn from the page's MathML; 2.1 and DESIGN.md: STIX Two Math, the typeface for formulas (#320).
* **Update**: [Hard sites](hard-sites.md): formulas given as hidden MathML (#320).
* **Update**: [Workflow](workflow.md): release notes show a visible change with a screenshot before and one after.
* **Update**: [Hard sites](hard-sites.md): a page that shows only the start of its declared `articleBody` gives a preview, even when it does not declare itself for subscribers (finainews.com); the cookie banner of HubSpot, read in place of the article, is left out.
* **Update**: design/SPEC.md, fast scroll handle: it takes the place of the WebView's scrollbar on long articles (#317).

## 2026-12-10
* **Update**: [Hard sites](hard-sites.md): a text that covers the declared `articleBody` is whole even without the part named for subscribers, and the consent wall of gazzetta.it (#315).
* **Update**: design/SPEC.md, reading/original button: switching view keeps the place in each of the two.

## 2026-12-09
* **Update**: design/SPEC.md, browser features: no backup, history, settings and site data stay on the phone (#312).
* **Update**: [Workflow](workflow.md): GitHub Actions pinned by commit SHA, and how to update them; every workflow states its permissions (#305).
* **Update**: [Workflow](workflow.md): the filter-list refresh also stops on an `!#include` that is not a bare `.txt` file name.
* **Added**: [Tables in the reading view](tables.md): five cases found on real pages, the sample page `test/tables.html` and `npm run tables`, which checks it in headless Chrome. design/SPEC.md 2.6 and DESIGN.md: numbers that never wrap, tables inside a cell, cells without a last margin, code with line numbers (#290).
* **Update**: [Hard sites](hard-sites.md): a data table whose cells Readability scores stays whole, through the patch in `patches/` (#288).
* **Update**: [Hard sites](hard-sites.md): an AMP page that names its regular page is left for that page in reading mode; `canonical` in `test/sites.json` (#283). design/SPEC.md: AMP pages, under Browser features.
* **Update**: design/SPEC.md 2.6: tables in the reading view, readable on a phone: columns that keep their width and scroll, a bar to drag, the first column frozen, striped rows, numbers aligned (#282).

## 2026-12-08
* **Update**: [Hard sites](hard-sites.md): the rules the code applied with no row (whole title, double-escaped title, standfirst, the two exceptions to hidden text, the consent wall and its answer, articles without paragraphs), row #81 as the code does it, BlogPosting, and the tests in `test/browser.test.mjs` (#246).
* **Update**: [Workflow](workflow.md): APKs up to 0.12.1 verify with `--owner aborruso`; `-R aborruso/prosa` gives 404 since the move to onData.
* **Update**: links between files in `docs/` are relative to the file (`workflow.md`, `../fdroid.md`), so they open on GitHub too; the bundle-relative form (`/workflow.md`) gave 404 there (#272).
* **Update**: the repository moved to the onData organization (#264): every address now points to `github.com/ondata/prosa` and `ondata.github.io/prosa`; APKs up to 0.12.1 still verify with `-R aborruso/prosa`.
* **Update**: [Hard sites](hard-sites.md): a site's root address is its home page, never tried as an article, whatever it declares (rivista.nessundogma.it, #261).
* **Update**: [Phone testing](phone-testing.md): the F-Droid screenshots use Faro and Lighthouse, not a page about reading, which would mix the interface with the content.
* **Update**: design/SPEC.md phase 3: Save as Markdown in the menu, a Markdown note with YAML frontmatter, named `YYYY-MM-DD_title.md`, in a folder chosen once (#221).
* **Update**: design/SPEC.md 2.4: the ↗ arrow stays with the link's last letter, not its last word, so a written-out address can still wrap (#251).
* **Update**: design/SPEC.md describes the app as it is (#244): menu, preferred view, history controls, About, fonts, images, quote card; a new section, Browser features; points never built marked with their issues (#249-#252).
* **Update**: [Hard sites](hard-sites.md): a page for subscribers that names its subscribers' part with a cssSelector and does not show it gives a preview, however long (lemonde.fr, #237).
* **Update**: [Hard sites](hard-sites.md): a page that declares itself an article is never a list of articles, however many linked headings it has; neowin.net added to `test/sites.json` (#235).

## 2026-12-07
* **Update**: [Hard sites](hard-sites.md): 30 or more linked `h2`/`h3` headings make a list of articles, not tried in the reading view (#210; entry added on 2026-12-08).
* **Update**: OKF v0.2 is now a requirement for `docs/`, GLOSSARY.md and design/SPEC.md: the rule in CONTRIBUTING.md and AGENTS.md, the check in `scripts/check-okf.mjs`, run in CI by the OKF workflow; GLOSSARY.md and design/SPEC.md get their frontmatter.
* **Update**: [Writing the guide](writing-the-guide.md): the same header on every page of the site, with the main pages.
* **Update**: [Writing the guide](writing-the-guide.md), new: the choices behind the guide and the site. New page Readability (`site/readability.html`, `site/it/leggibilita.html`), linked from the guide's reading appearance; [Testing on a phone](phone-testing.md): the long article used for its screenshots.
* **Update**: [Build and install](build-and-install.md): where the keystore and its password file are on the maintainer's PC; Windows paths for apksigner in Git Bash.
* **Update**: [Testing on a phone](phone-testing.md): the pages for the F-Droid screenshots, retaken after 0.9.0 except History.
* **Update**: README, PRIVACY.md: blocking, images and searching selected text; [Hard sites](hard-sites.md): Trusted Types (#200) and text that arrives after loading (#206); [Testing on a phone](phone-testing.md): timing a page's text, bot checks; [Workflow](workflow.md): rerun the APK workflow after a Maven Central 429.

## 2026-12-06
* **Update**: tapping the grey book extracts again from the page already loaded, so an article whose text arrived after the page loaded (wsj.com) opens in reading; otherwise the reason, as before (#206).
* **Update**: the selection menu's Web search moves to the first row and searches with DuckDuckGo in Prosa, in place of the page, instead of the phone's search app (#205).
* **Update**: pages that require Trusted Types (lemonde.fr) give their article again: Readability is patched with patch-package (`patches/`) so it no longer assigns strings to innerHTML where it can avoid it (#200).
* **Update**: with images on, the page's Open Graph image goes before the text when no image in the text has the same file name (#201).
* **Update**: images in the reading view, as an option (#189): the image addresses are checked with the filter lists by the native side before the reading view may load them; the reading view's CSP allows `img-src 'self' https:`.
* **Update**: [Workflow](workflow.md): refreshing the filter lists with `npm run filter-lists`, at most a month before a release, and a line in the release notes when they changed (#193).
* **Update**: [Testing on a phone](phone-testing.md): the public pages used for the site's and the guide's screenshots, with their URLs (#192).
* **Update**: [Workflow](workflow.md): a pull request that changes what the user guide describes updates the guide too, and says "Guide: updated" or "Guide: unchanged" (#123, #134).
* **Update**: [Workflow](workflow.md): every page of the site meets WCAG 2.2 AA, with the minimum checks before a merge (#123).
* **Update**: [Workflow](workflow.md): every release adds an F-Droid changelog, in English and Italian (#116).
* **Update**: [Workflow](workflow.md): the release bumps `bundle.android.versionCode` too (#115).
* **Creation**: [F-Droid](fdroid.md): what makes the build reproducible, the trial build on the `fdroid-trial` branch, and the submission checklist with the draft recipe (#48, #110, #33).
* **Update**: [Hard sites](hard-sites.md): a short article that shows the part it declares for subscribers is whole (#99).
* **Update**: [Build and install](build-and-install.md): Rust pinned by `rust-toolchain.toml`; why the published APK is signed without zipalign and a local one may use it.
* **Update**: [Workflow](workflow.md): checks after a release; toolchain and signing changes wait for a reproducible trial build.
* **Update**: [0001 F-Droid ships Prosa with our own signature](adr/0001-fdroid-ships-our-signature.md): the check is `apksigcopier compare`, not diffoscope.
* **Update**: release APKs carry a build provenance attestation, checked with `gh attestation verify` (#102).
* **Update**: [Workflow](workflow.md): release notes end with the signing certificate's SHA-256 fingerprint (#101).

## 2026-12-05
* **Creation**: [Before and after](before-after.md): compare the extraction of `main` and of a branch on the same pages with `scripts/compare.mjs`.
* **Update**: [Testing on a phone](phone-testing.md): looking inside Prosa's WebView with a debugging build that is never committed; release builds' preferences cannot be read with adb.
* **Update**: [Hard sites](hard-sites.md): a table of the behaviours the extraction recognises (#67, #69, #72, #75, #77, #80, #81, #85); rivistastudio.com and Wikipedia "Lighthouse" added to the catalogue.
* **Update**: [Hard sites](hard-sites.md): a second list of known names, the text-to-speech players left out of the article (#55).
* **Update**: [Hard sites](hard-sites.md): fixes are general, not per site; per-site rules only as declarative data, when the first case needs one.
* **Creation**: First decision record, [0001 F-Droid ships Prosa with our own signature](adr/0001-fdroid-ships-our-signature.md).
* **Update**: [Workflow](workflow.md): release notes are written for the people who use Prosa, technical notes at the end.
* **Creation**: [Issue tracker](agents/issue-tracker.md) and [domain docs](agents/domain.md) for the agent skills (Wayfinder), from the setup skill's templates.
* **Creation**: First notes: [workflow](workflow.md), [build and install](build-and-install.md), [testing on a phone](phone-testing.md), [hard sites](hard-sites.md).
