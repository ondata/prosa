# Prosa

**The web, for reading.**

Prosa is a small Android browser with one purpose: letting you read. By default, articles open in reading mode: you see the text in clear type, without menus, banners or cookie pop-ups in the way.

## The idea

I do not want to change the world, or other people's browsers. I want to change my minutes, the ones I spend with the phone in my hand.

Many of them go to articles, and rather than reading them I flick through them, I scroll them. It is mostly down to me: too often I spend that time badly. But the way pages reach the phone today does not help me change the habit: too many things move on top of the text, the text is buried under adverts and other stories, and sometimes it is simply hard to read, faint, tiny or set in a thread-thin typeface.

I do not want to change the wind, but I can set my sails. Prosa is my sail: it does not change my habits for me, but it clears a few obstacles out of the way. The whole thought is on the site: [Why](https://ondata.github.io/prosa/why.html).

Prosa works best as your **default browser**, for people who open mostly one kind of page: news, essays, blogs, long reads. Reading becomes the normal case, and everything else (a shop, a map, a web app) becomes the exception, one tap away: the book icon shows the original page, and the menu can hand it to another browser.

## What it offers

- **Reading first.** Pages open as text, laid out for comfortable reading. If you need the page as it really is, one tap on the book icon next to the address shows the original, and another tap brings the reading view back.
- **Type that is easy on the eyes.** You choose the size, the light or dark theme, and the typeface: Literata, made for long reading on screens, or Atkinson Hyperlegible, designed to be easy to read for people with low vision.
- **Your sites, your way.** Choose how a site opens: in reading mode or as the original page. Touch and hold the book icon to save the current view for that site. Touch and hold it again to clear the preference.
- **Trackers and ads blocked.** Trackers are blocked on every page; ads too, unless you allow them for a site you want to support. The menu shows how many were blocked. Requests wait for the filter lists to load; should they fail to load, or take more than five seconds, Prosa lets requests through unchecked rather than leave pages blank.
- **Images, if you want them.** The reading view is text only by default; a button next to the book shows the article's images, checked against the same lists.
- **Search what you select.** Select some text and tap *Web search*: Prosa searches it with DuckDuckGo, in place of the page.
- **Quote cards.** Select a sentence you like and turn it into an image to share, with the article's title and site underneath, ready for a chat or a social post.
- **A history that stays with you.** The pages you read stay on your phone, searchable, and older entries delete themselves after 90 days.

Every setting and how-to, step by step: [the guide](https://ondata.github.io/prosa/guide.html).

## What it does not do

Prosa reads only what a site already shows to everyone. There is no code in Prosa that gets around a paywall, a login or a subscription: it takes the page exactly as the site sends it and lays out the text that is there.

So some pages stay as they are. When an article is for subscribers only, the site does not send its text, and Prosa shows the original page; tap the grey book icon and it tells you why. Some sites add the article's text a few seconds after the page has loaded: tapping the grey book then opens the reading view. The same happens with pages that are not articles, such as a newspaper's home page.

## Privacy

Prosa has no account, no advertising and no tracking, and it has no server of its own. Articles are prepared on your phone. Searches, typed in the address bar or from selected text, go to DuckDuckGo. The details are in the [privacy notes](https://ondata.github.io/prosa/privacy.html).

## Getting it

Prosa runs on Android 10 or later. It is not on the Play Store: the app file (APK) is attached to each version on the [Releases](https://github.com/ondata/prosa/releases) page. To install it, open the file on your phone and allow installation from that source when Android asks. Then, in Android's settings, you can choose Prosa as your default browser.

### Checking the file

Every version of Prosa is signed with the same key, and Android installs an update only when its signature matches the installed app's. Before the first install you can check that the APK is really Prosa's. Its signing certificate has this SHA-256 fingerprint:

```
12:11:D0:1C:43:85:C4:90:67:FE:BB:A7:36:EA:4D:FD:99:D1:5E:22:D4:2E:85:3C:CE:96:01:D4:6B:63:31:CA
```

- **On the phone**: an app such as [AppVerifier](https://github.com/soupslurpr/AppVerifier) compares the installed app (`io.github.aborruso.prosa`) with this fingerprint.
- **On a computer**: `apksigner verify --print-certs Prosa-<version>.apk` (Android SDK build tools) prints it as `Signer #1 certificate SHA-256 digest`.

GitHub also shows the SHA-256 of each file next to it on the Releases page. For versions after 0.4.0, you can also check that the APK was built by this repository's public workflow, from the tagged code, with the [GitHub CLI](https://cli.github.com/). From 0.12.2:

```
gh attestation verify Prosa-<version>.apk -R ondata/prosa
```

From 0.4.1 to 0.12.1, built before the repository moved to onData, the attestation is filed under the old owner:

```
gh attestation verify Prosa-<version>.apk --owner aborruso
```

## Who made it

An idea by Andrea Borruso. For questions and ideas, [start a discussion](https://github.com/ondata/prosa/discussions); for problems, [open an issue](https://github.com/ondata/prosa/issues). Ideas kept for later are in [Future ideas](docs/future-ideas.md).

Prosa is free software, released under the [MIT licence](LICENSE). The libraries and typefaces it uses, and their licences, are listed inside the app, under About › Open source licences.

## Desktop extension experiment

Run `npm ci` once if dependencies are missing, then `npm run extension`. The build is independent of the Android toolchain. In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select `extension/dist`. Keep that folder in place. After rebuilding, reload Prosa on the extensions page and refresh open tabs. Old tabs can still run an earlier script. From 0.2.2 the error list identifies the build by its filename, for example `content-0.2.2.js`. An entry for plain `content.js` comes from an earlier build.

With access to all sites, Prosa automatically reads articles in the current tab. The [guide](site/guide.html#desktop) covers returning to the original and excluding a site. The reader shows the article's images only when asked, and this experiment leaves network filtering to the browser. Run `npm run extension:test` after building to exercise the unpacked extension on local pages with a disposable Chrome profile. Set `CHROME` to the browser executable if outside the default Windows location.

The same build writes `extension/dist-firefox` for Firefox 147 or later. To try it until Firefox restarts, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `extension/dist-firefox/manifest.json`. To keep it installed, sign an unlisted build with addons.mozilla.org: set `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` to your AMO API credentials, run `npx web-ext@10 sign --source-dir extension/dist-firefox --channel unlisted`, and open the `.xpi` it writes in `web-ext-artifacts/` with Firefox. Each version can be signed once: raise `version` in `extension/manifest.json` before signing again. An unlisted build does not update itself. Run `npm run extension:test:firefox` after building to run the same checks in Firefox over WebDriver BiDi, with a disposable profile. Set `FIREFOX` to the browser executable if outside the default Windows location. What the extension does, and how it differs from the app and between the two browsers, is in [design/EXTENSION.md](design/EXTENSION.md).

## How it is built

Prosa is an Android app made with [Tauri](https://tauri.app/) 2. It holds two web views:

- **The site view**, a native Android WebView, loads the page you opened, as any browser does. It is what you see on the original page. Each request it makes is checked against filter lists, with [adblock-rust](https://github.com/brave/adblock-rust) in Rust (`src-tauri/src/lib.rs`, called from `Adblock`): trackers are always blocked, ads unless allowed for the site. The lists ship inside the app, in `assets/adblock/` with their sources and licences, and are refreshed with `npm run filter-lists` (see [docs/workflow.md](docs/workflow.md)).
- **The reading view**, Tauri's own web view, shows only a local page that ships with the app (`src/`, TypeScript built with Vite). A small rule in Rust (`src-tauri/src/lib.rs`) keeps it from loading anything else.

When a page has loaded in the site view, the app injects into it an extraction script (`src/extract.ts`, built into `extract.js`). On a copy of the page, Readability finds the article; the script also recognises consent walls and the paywalls a page declares in its structured data. The article goes back to the app, which hands it to the reading view: there DOMPurify cleans it, tldts tells which links lead to another site, and the text is set in Literata or Atkinson Hyperlegible Next.

Everything else is native Android code in Kotlin (`src-tauri/gen/android/app/src/main/java/io/github/aborruso/prosa/`): navigation and the book button (`MainActivity`, `Navigation`), the history in an SQLite database on the phone (`HistoryDb`), text settings and per-site choices (`Prefs`), and quote cards, drawn as images (`CartolinaActivity`, `Card`). Material Components provides menus and dialogs; *Share text* and *Save as Markdown* turn the article into Markdown with Turndown.

Tests run with `npm test` (Node and jsdom), `cargo test` in `src-tauri` (the filter lists against known requests) and, on live sites, `npm run sites` (headless Chrome). Building and installing are described in [docs/build-and-install.md](docs/build-and-install.md).

## Thanks

Prosa stands on the work of the people who write and maintain these libraries. Thank you.

- [Tauri](https://github.com/tauri-apps/tauri): the frame of the app, joining Android and the web view.
- [Readability](https://github.com/mozilla/readability), by Mozilla: finds the article in a page, as in Firefox's Reader View.
- [DOMPurify](https://github.com/cure53/DOMPurify), by Cure53: cleans the article before it is shown.
- [tldts](https://github.com/remusao/tldts): tells which site a link belongs to, from the Public Suffix List.
- [Turndown](https://github.com/mixmark-io/turndown): turns the article into Markdown, to share its text.
- [Material Components for Android](https://github.com/material-components/material-components-android), by Google: menus, dialogs and messages.
- [adblock-rust](https://github.com/brave/adblock-rust), by Brave: checks each request a page makes against the filter lists.

And to the people who write and update the filter lists that block trackers and ads:

- [The EasyList authors](https://easylist.to/): EasyList, EasyPrivacy and EasyList Italy.
- [uBlock Origin](https://github.com/uBlockOrigin/uAssets), by Raymond Hill and its contributors: uBlock filters, Privacy and Unbreak.

And to the designers of the open typefaces (SIL Open Font License) Prosa is set in:

- [Literata](https://github.com/googlefonts/literata), by TypeTogether: the serif made for long reading on screens.
- [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) and [Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono), by Applied Design Works and Letters from Sweden for the Braille Institute: designed to be easy to read for people with low vision.
- [STIX Two Math](https://github.com/stipub/stixfonts), by the STIX Fonts project: the typeface for mathematical formulas.
