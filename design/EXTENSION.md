---
type: Specification
title: Prosa desktop extension specification
description: What the Chrome and Firefox extension does - automatic reading in the same tab, toolbar badge and menu, Aa, progress line, Back to top - and where it differs from the Android app and between the two browsers.
tags: [design, extension, chrome, firefox]
timestamp: 2026-12-29
---

# Prosa desktop extension — specification

The extension brings Prosa's reading view to Chrome and Firefox on a computer. It shares the extraction (`src/extract.ts`), the sanitiser and the reading view (`src/main.ts`, `src/styles.css`) with the Android app, and is built from `extension/` by `npm run extension`. For what the Android app does, see [design/SPEC.md](SPEC.md). For colours, type and sizes, see the "Chrome extension experiment" section of [DESIGN.md](../DESIGN.md). It is an experiment: it is not in any store. Until it is distributed, the home page, the guide, the privacy pages and the main README do not mention it: its guide and privacy notes are in `site/extension.html` and `site/it/estensione.html`, which no page links to and search engines are asked to leave out, and its build steps in [extension/README.md](../extension/README.md).

# Where it differs from the app

| | Android app | Extension |
| --- | --- | --- |
| What it is | A browser, with its own site view | A reader on top of the browser's own tab |
| Reading view | Replaces the site view in the app | Covers the same tab with a separate local document; the original keeps running underneath |
| Controls | Bottom bar, menu as a bottom sheet | Sticky header in the reader (**Share**, **Images**, **Aa**, **Original**, **⋮**) and a menu from the toolbar icon |
| Back to the original | Reading/original button | **Original**, **Esc**, or the menu |
| Preferred view per site | Touch and hold the button, or the menu; listed in History › Choices per site | **Always read…** / **Always show the original…** in the menu, and the **Automatic reading on this site** checkbox in **Aa**; no list |
| Images | Off by default, a button in the bar and a choice in Reading appearance (phase 8); every address checked against Prosa's filter lists | Off by default, a button in the reader's header and a choice in **Aa**; every https image of the article, with no lists of Prosa's own: the browser blocks what it blocks |
| Links in the article | Open in the site view; links to other apps go to Android | Web, email and phone links open as in any tab; links to other programs are left as text; notes scroll in the reader |
| Blocking trackers and ads | Yes | No: the browser does it, or doesn't |
| Share | In the menu: the address, to Android's share sheet | A button in the reader's header: title and address, to the system's share window; where there is none, as in Firefox 156, it copies the address |
| Copy as Markdown | In the menu, and on selected text | In the reader's **⋮** menu, the whole article only |
| Save as Markdown | In the folder chosen the first time | In the reader's **⋮** menu; the browser's **Save as** window asks for folder and name each time |
| History, search, quote card, Share text, find in page, downloads | Yes | No: the browser's own, where it has them |
| Reading-mode indicator | The button's state | An **ON** badge on the toolbar icon, for each tab |
| AMP pages | Loads the regular page named by `rel="canonical"` and reads that | Reads the AMP page itself; never follows an address the site gives |
| Pages that frame their article (#422) | Loads the framed page, at the same site, and reads that | Reads the framed document where it is, already loaded (#430); never follows an address the site gives. Share and Markdown give the address of the page in the tab |
| Theme | Applies to the whole app | Applies to the reader only |
| Progress line | On the top edge of the bottom bar | On the bottom edge of the window |
| Print | **Print** in the menu: Android's print dialog, also to save a PDF | **Ctrl+P** (**Cmd+P** on a Mac) in the reader prints the article; the browser's own Print prints the original page |
| Back to top | Animated scroll of 300 ms; focus to the first content | The browser's smooth scroll, instant with reduced motion; focus to the title |

The same as the app: Back returns to where the reading stopped, what counts as an article, consent walls and subscriber previews kept original, text size (16–24 px, initially 19), typeface (Literata or Atkinson Hyperlegible), theme choices (system, light, dark), and when **Back to top** appears and hides (the thresholds of phase 1b, in CSS pixels).

# Chrome and Firefox

One build gives two folders with the same files: `extension/dist` for Chrome, `extension/dist-firefox` for Firefox. Only the manifest changes.

| | Chrome | Firefox |
| --- | --- | --- |
| Background | Service worker | Event page (`background.scripts`) |
| Identity | Given by Chrome to the unpacked folder | `prosa@ondata.github.io` in `browser_specific_settings.gecko`; Firefox 147 or later, the first with the Navigation API, which notices address changes within a page |
| Data collection statement | — | `data_collection_permissions: none`, required by addons.mozilla.org |
| Installation | The zip of a release, extracted: **Load unpacked** in `chrome://extensions` | An unlisted build signed by addons.mozilla.org, installed from the `.xpi` file; for a quick try, the zip of a release with **Load Temporary Add-on** in `about:debugging`, gone at the next restart |
| Toolbar button | On the toolbar's extension menu until pinned | `action.default_area: navbar`: on the toolbar from installation; an existing install keeps its place |
| Site access | Granted with the extension | Optional under Manifest V3: granted when the install prompt is accepted; an install that skips the prompt (a file in the profile's `extensions` folder) starts without it, to be turned on in `about:addons` › Prosa › Permissions |
| After an update | Open tabs keep the old script until they are reloaded; it lets the page go on its next event | The new version runs at once in open tabs; it first removes the reader and scroll lock the old one left |
| Automatic test | `npm run extension:test` | `npm run extension:test:firefox`: the same checks, with the toolbar menu's messages sent from an extension tab instead of clicking the menu |

# Behaviour

The toolbar and extension list use the app icon. On HTTP and HTTPS pages with site access, the top frame tries the shared extractor at document idle. Two retries (after 800 ms and a further 2.5 seconds) allow for late text before interaction. Read the current page even on AMP. Keep the original on failed extraction, a consent wall or a subscriber preview. Check for late consent walls every half second for eight seconds. Leave a focused form field or open modal alone on automatic attempts.

Reading covers the same tab with a separate local document. Keep the original running and lock its scroll only while the reader is open. The toolbar icon opens a menu and carries an **ON** badge only while the reader is visible in that tab, including after a manual toggle. Closing the reader clears the badge. **Original** or **Esc** returns to the page without reopening reading until the next navigation or explicit toggle. Article links open in the tab and notes scroll in the reader.

As on Android (`readerScroll`), the background keeps how far each article was read, in CSS pixels by address, in `storage.session`: in memory, gone when the browser closes. The reader sends its position at the end of each scroll. Reaching the page with Back or Forward (navigation type `back_forward`, or `traverse` when the address changes within one document) opens the reader at that position once it shows and its fonts have loaded; any other visit starts at the top. The reader asks the background because Firefox gives its frame no `storage.session`.

When a new version starts in a tab, it removes any reader and scroll lock an earlier version left there, so one reader is open at most and **Esc** always gives the page back.

In the desktop reader, the progress line spans the bottom edge of the viewport in proportion to the vertical distance scrolled. It updates when the layout changes and never intercepts clicks. **Back to top** uses the Android direction and distance thresholds from phase 1b in CSS pixels. It returns focus to the title and uses the browser’s smooth scroll, or an instant jump with reduced motion. Neither control appears in print or on the original site.

**Ctrl+P** (**Cmd+P** on a Mac) in the reader prints the reader's own document: the article on as many pages as it needs, without the header. The browser's own Print, from its menu, prints the tab: the reader is left out of it, so the original page prints as it would without Prosa. Printing the tab with the reader in it gave one screen of the article and blank pages.

The menu shows the current view, the host and the saved preference. **Prosa website** opens the home page in the menu language in a new tab, even when reading is unavailable. **Show original** and **Open in reading mode** apply to this page alone. Offer **Always read articles on this site** in reading mode or **Always show the original on this site** on the original. Hide that action when already saved. **Clear preference** removes an explicit choice. With no preference, future visits use automatic reading. A site preference never forces a non-article (a list, search results, a web application such as a webmail: the same rules as the app, in [Hard sites](../docs/hard-sites.md)) into reading mode or switches other open tabs.

The **Share** button, left of **Images**, is round, with the app's share icon. It calls `navigator.share` with the title and the address; the reader's frame has `allow="web-share"`. When the browser has no share window (Firefox 156 on a computer; Firefox Nightly has it, December 2026) or the site's Permissions-Policy turns it off, it copies the address and **Link copied** shows under the header for four seconds, announced by screen readers. Closing the window without choosing does nothing.

The **Images** button, left of **Aa**, shows or hides the article's images for every site, like the app's (phase 8): one global choice, off at first. Hidden: the image icon with a diagonal line, `aria-pressed="false"`. Shown: a solid teal circle without the line, `aria-pressed="true"`. Changing it draws the article again at the same paragraph. Shown images are the article's own https addresses and the page's Open Graph image, with the app's rules (phase 8.4): no tracking pixels under 2×2 px, `referrerpolicy="no-referrer"`, captions only with their image. The reader's CSP allows `img-src 'self' https:`. The original page has already loaded these images, so showing them changes what is shown, not what is downloaded.

**Aa** shows text size (16–24 px, initially 19), typeface (initially Literata), theme (initially system), images (**Images hidden** / **Images shown**, the same choice as the button) and **Automatic reading on this site** (initially on). Turning it off restores the original. The checkbox follows the saved site choice. Store appearance and site choices (host without www.) locally. No request blocking, no separate history.

The **⋮** button (**More options**), last in the header, opens a small menu with the actions on the article, as the app keeps them in its menu and not among the reading preferences: **Copy as Markdown** and **Save as Markdown**. It is a native popover: a choice, a click outside or **Esc** closes it, and **Esc** then leaves the reader open. The two actions use the app's conversion (`src/markdown.ts`, `src/note.ts`). The copy is plain Markdown: the title as a heading, the address, the text. It goes through the `copy` event, which needs no permission and which a site's own policy cannot turn off in the reader's frame. A message under the header, the same as for **Share**, says for four seconds **Article copied** or that it failed. The saved note has the app's YAML frontmatter and file name (`2026-12-18_title.md`). The background asks `downloads.download` with `saveAs`, so the browser opens its own **Save as** window; closing it is not a failure and shows nothing. This is what the `downloads` permission is for: Prosa reads no other download. Chrome gets the note as a `data:` address, since its service worker cannot make `blob:` ones; Firefox as a `blob:` one, since it refuses to download `data:`.
