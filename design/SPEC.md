---
type: Specification
title: Prosa interface design specification
description: What the interface does and looks like, phase by phase - bar, reading/original button, menu, history, search, typography of the reading view, quote card, browser features.
resource: https://claude.ai/artifact/1PXRxj6Y1AePeYYUT3j7GP
tags: [design, interface, typography]
timestamp: 2026-12-30
---

# Prosa — interface design specification

This specification describes the new look of the interface. The navigation logic stays as it is (`Navigation.kt`, extraction, intent handling): only the **bar**, the **reading/original button**, the **menu** and the **typography of the reading view** change.

**Status.** The phases record the order in which the interface was built. Since #244 (8 December 2026) the text describes the app as it is: where the code took a later decision, the text follows the code. A point the spec asks for and the code never did is marked **Not built yet**, with its issue. The acceptance criteria are those of the time, corrected where they contradicted a later decision. Features added outside the phases are in [Browser features](#browser-features). A change to the app updates this file in the same pull request (`AGENTS.md`, `REVIEW.md`).

Visual reference (design canvas): https://claude.ai/artifact/1PXRxj6Y1AePeYYUT3j7GP
There are five screens: reading dark, reading light, original page, menu and appearance, back to top, history. There is also a typography board, and a row dedicated to the quote card (phase 4).

## App name: Prosa

The app is called **Prosa**, instead of "Lettura Browser". Only what the user sees changes:

| File | What to change |
|---|---|
| `src-tauri/tauri.conf.json` | `productName` and `app.windows[0].title` → `"Prosa"` |
| `src-tauri/gen/android/app/src/main/res/values/strings.xml` | `app_name` and `main_activity_title` → `Prosa` (it is the name under the icon) |
| `index.html` | `<title>` and the placeholder text `<h1>` → `Prosa` |
| `README.md` | title and first line |

**Do not change** the `identifier` (`io.github.aborruso.prosa`, since the change from `it.letturabrowser.app` decided in #41), the Kotlin package, the theme name `Theme.lettura_browser`, the folder name or the Rust library name. Changing them would make the app a different app for Android: it would not update over the installed one and would lose the default browser setting. If it is ever needed, it will be done as a separate step.

Make the change when no builds are running, then rerun tests and build. Check that "Prosa" appears under the icon.

## Instructions for the implementer

- Work in phases, in this order: **1 → 1b → 2 → 3, 5 and 6 together → 7 → 4**. After each step, check on the phone. Do not rewrite `Navigation.kt`, `reader.ts` or `extract.ts`, except where indicated.
- The bar is **native**: it is built by `MainActivity.setContentView`. The reading view is **HTML/CSS** in `index.html`, `src/main.ts` and `src/styles.css`. Keep the two worlds separate as they are now.
- No remote resources: the fonts must be **bundled in the app** via npm, as described in 2.1, and not loaded from Google Fonts. Both the CSP and the choice of having no external services require it.
- Run `npm.cmd test` and `npm.cmd run build` after each phase.

---

## Phase 1 — Bottom bar and reading/original button (native, `MainActivity.kt`)

### 1.1 Position

In `setContentView`, reverse the order in `root`: first `views` (weight 1), then `bar`. The bar sits at the bottom.

The insets listener stays. With the bar at the bottom, the padding for `ime()` lifts it above the keyboard while typing the address, which is the intended behaviour.

### 1.2 Bar structure

```
┌──────────────────────────────────────────────────────┐  ← top line 1dp (border)
│ [🔒 example.com/blog/lettura        ] [📖] [⋮]        │  row height 48dp
└──────────────────────────────────────────────────────┘
  padding: 12dp at the sides, 10dp top, 10dp bottom (plus the system inset)
  spacing between elements: 8dp
```

| Element | Component | Sizes | Notes |
|---|---|---|---|
| Address | existing `EditText` | height 48dp, radius 24dp, horizontal padding 16dp, weight 1 | `pill` background; 16dp lock icon on the left (`compoundDrawablesRelative`), icon padding 8dp; text 16sp |
| Reading/original | `ImageButton` (replaces the emoji `Button`) | 48×48dp, circle | 24dp vector icon "open book" (below) |
| Menu | `ImageButton` (replaces the "⋮" `Button`) | 48×48dp, transparent background | 24dp vector icon "three vertical dots" |

**Address display** (when the field does not have focus): domain in bold (weight 600), path in the `textMuted` colour. Use a `SpannableString` inside `update()`, instead of `urlBar.setText(nav.url)`. Without the scheme: no `https://`. With focus, the full URL in plain text, all selected.

**States of the reading/original button.** The visual state follows `nav.view` **and** `nav.mode`:

| Condition | Appearance | `contentDescription` |
|---|---|---|
| `view == READER` | solid `accent` background, `onAccent` icon | "Reading mode on. Tap for the original page" |
| `view == LOADING` | as READER, icon at 60% opacity | "Preparing the reading view…" |
| `view == ORIGINAL` and `mode == ORIGINAL` | transparent background, 1.5dp `accent` border, `accent` icon | "Original page. Tap for reading mode" |
| `view == ORIGINAL` and `mode == READER` (extraction failed: page not readable) | transparent background, 1.5dp `border` border, `textMuted` icon | "Reading is not available for this page. Tap to find out why" |
| `nav.url == null` | disabled, 40% opacity | — |

Also set the `selected`/`activated` state for accessibility services (equivalent to `aria-pressed`). Remove the comment about the "faces" in `update()`.

**Tap when reading is not available** (#206): the extraction runs again on the page already loaded, without reloading it, because some pages add their text after reporting themselves loaded. If it finds the article, the reading view opens; otherwise a snackbar says why: a consent wall to answer on the page (`reader_consent_wall`), an article for subscribers (`reader_paywalled`), an article that declares itself free but shows only its start until a button on the page is pressed (`reader_free_start`, #465: the person presses it, then taps the book again), or a page that is not an article (`reader_not_article`): a home page, a list, search results, a web application such as a webmail. How each is recognised is in [Hard sites](../docs/hard-sites.md).

**Switching view keeps the place.** Each view opens again where it was left: the original page stays loaded underneath, and the reading view, drawn again, returns to the paragraph that was at the top of the screen (`lettura.keep()` in `main.ts`), not to a pixel position, which images still to load would move. The two views do not follow each other: the place in one is not looked for in the other.

**Touch and hold: preferred view for the site** (#96). It sets, or removes, the view the site always opens in: reading or original page. While a site has one, a small `accent` check sits on the button and its `contentDescription` ends with "View chosen for this site; touch and hold to remove it" (`preferred_view_chosen`). The same choice is in level 2 of the menu (phase 3).

**"Open book" icon** (`res/drawable/ic_reader.xml`, stroke only, tinted via `app:tint`/`imageTintList`):

```xml
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp"
    android:viewportWidth="24" android:viewportHeight="24">
  <path android:strokeColor="#FF000000" android:strokeWidth="1.8"
      android:strokeLineCap="round" android:strokeLineJoin="round" android:fillColor="#00000000"
      android:pathData="M2,5h6a4,4 0,0 1,4 4v11a3,3 0,0 0,-3 -3H2z"/>
  <path android:strokeColor="#FF000000" android:strokeWidth="1.8"
      android:strokeLineCap="round" android:strokeLineJoin="round" android:fillColor="#00000000"
      android:pathData="M22,5h-6a4,4 0,0 0,-4 4v11a3,3 0,0 1,3 -3h7z"/>
</vector>
```

Lock (`ic_lock.xml`): rectangle `M7,11h10a2,2 0,0 1,2 2v6a2,2 0,0 1,-2 2H7a2,2 0,0 1,-2 -2v-6a2,2 0,0 1,2 -2z` and shackle `M8,11V7a4,4 0,0 1,8 0v4`, stroke 2. For the three dots you can use the Material icon "more_vert".

### 1.3 Colours (native)

Define them in `res/values/colors.xml` and `res/values-night/colors.xml` with the **same names**. The bar follows the **Theme** chosen in Reading appearance (phase 3): System, the default, follows the system; Light and Dark force the whole app (`Prefs.applyTheme()`, `AppCompatDelegate`).

| Name | Light | Dark | Use |
|---|---|---|---|
| `bar` | `#FFFFFF` | `#1B1B20` | bar background |
| `border` | `#E2DDD3` | `#2C2C33` | top line, borders |
| `pill` | `#F1EEE7` | `#26262C` | address field background |
| `text` | `#22201C` | `#E7E4DD` | text |
| `textMuted` | `#6B665D` | `#A29E95` | URL path, secondary icons |
| `accent` | `#1E6A61` | `#8FD0C5` | active reading button |
| `onAccent` | `#FFFFFF` | `#0E2B27` | icon on the active button |

You can delete the template's `purple_*`/`teal_*` colours, if they are not used elsewhere (check this).

### 1.4 Phase 1 acceptance criteria

- [ ] The bar is at the bottom, above the gesture bar, and rises above the keyboard when typing.
- [ ] No emoji. The three controls measure 48dp and have a `contentDescription`.
- [ ] The button correctly shows the 4 states in the table. The "reading not available" case is tested with a non-article page (e.g. a home page).
- [ ] In the address, the domain reads in bold. With focus, the full URL is shown.
- [ ] Light and dark themes follow the system, unless a theme is chosen in Reading appearance.

---

## Phase 1b — "Back to top" button and progress line (native)

Reference: "Back to top" screen in the canvas.

### Where

It is a **native** `ImageButton`, overlaid on both views: add it as the third child of the `views` `FrameLayout` in `setContentView`, after `site`, with gravity `bottom|end` and 16dp margins. This way it works both in reading and on the original page, without touching HTML, `main.ts` or the CSP.

### Appearance

- 48×48dp, circle. `pill` background, 1dp `border` border, `text` icon, 4dp elevation.
- 24dp vector icon "arrow up", stroke only, thickness 2: `M12,19V5` and `M6,11l6,-6 6,6`.
- `contentDescription`: "Back to top".
- It does not use the `accent` colour: it must not compete with the reading button.

### When it appears

Listen to the scrolling of the visible view with `View.setOnScrollChangeListener` (available from API 23; minSdk is 29). Register it on `site` and on `reader` (in `onWebViewCreate`); only the view visible at that moment counts.

| Condition | Action |
|---|---|
| `scrollY > 1.5 × view height` **and** cumulative upward scroll ≥ 24dp | show |
| cumulative downward scroll ≥ 24dp | hide |
| `scrollY < 0.5 × view height` | hide |
| page change, mode change, `nav.view == LOADING` | hide and reset the counters |

The cumulative counter resets when the direction changes. This way small tremors of the finger do not make the button flash.

For appearing and disappearing use a fade plus an 8dp shift, in 150ms. If `ValueAnimator.areAnimatorsEnabled()` is `false` (animations turned off in the system), change only the visibility, without animation.

### On tap

Scroll the visible view to the top. With animations on, use `ObjectAnimator.ofInt(vista, "scrollY", 0)` with a duration of 300ms; otherwise use `vista.scrollTo(0, 0)`. Then hide the button and move the accessibility focus to the first content (`sendAccessibilityEvent(TYPE_VIEW_FOCUSED)` on the view) or, alternatively, to the address field. Check on the phone that the `scrollY` animation is smooth with the WebView. If it is not, use `scrollTo` directly.

### Progress line (same phase)

It is a `View` 2dp high, `accent` colour, placed on the top edge of the bar, as wide as the percentage read:

```
progress = scrollY / max(1, contentHeight × density − viewHeight)
```

The `contentHeight` of a `WebView` is in CSS pixels. The formula holds at zoom 1. Both views can be zoomed by pinching: there the value is approximate. Update it in the same scroll listener.

The line only shows progress: tapping it does nothing. Back to top is the button, and the fast scroll handle; a touch area above the bar would catch taps meant for the page (#249).

### Fast scroll handle (#213, #450)

In the reading view, on every article longer than the screen, a handle is always on screen (on the start screen too, when it scrolls): a 40×64dp touch area on the right edge, drawn as an 8dp-wide `textMuted` bar with 4dp corners. It is there from the moment the article opens, at the place where it opens, and stays while the reader is still: to use it, nobody has to scroll first. It follows the article when its height changes without a scroll, as with images or another text size. It is not there while a page loads. Dragging it moves through the article in proportion. It takes the place of the WebView's own vertical scrollbar, which stays on the original page (#317). Its area is excluded from the system back gesture.

### Phase 1b acceptance criteria

- [ ] In a long article, the button does not appear while scrolling down. Scrolling back up even slightly, beyond one and a half screens, it appears at the bottom right above the bar.
- [ ] Tapping it returns to the top, both in reading and on the original page.
- [ ] The button does not appear during loading and disappears on page or mode change.
- [ ] With "Remove animations" on in Android, appearing and scrolling are instant.
- [ ] TalkBack reads "Back to top".
- [ ] The progress line grows with reading and reaches the end at the end of the article.

## Phase 2 — Typography of the reading view (`src/styles.css`, `index.html`)

### 2.1 Fonts: bundled with the app

The fonts are files committed in `src/assets/fonts/`, each with its `OFL-*.txt` licence (SIL Open Font License 1.1), declared by hand with `@font-face` at the top of `src/styles.css`. Vite copies them into `dist/assets/` and the reading view loads them from its own origin, without any network request; the CSP has `font-src 'self'`. No Fontsource packages.

| Role | File | `font-family` |
|---|---|---|
| Headings, body text, quotes | `Literata.woff2`, `Literata-Italic.woff2` (variable: weight and optical size) | `"Literata"` |
| Metadata, UI in the view | `AtkinsonHyperlegibleNext.woff2` | `"Atkinson Hyperlegible Next"` |
| Code | `AtkinsonHyperlegibleMono.woff2` | `"Atkinson Hyperlegible Mono"` |
| Formulas (2.7) | `STIXTwoMath.woff2` | `"STIX Two Math"` |

The `.ttf` files next to them are for the quote card (4.4). For other scripts, CJK and Arabic included, the system font is used: for Arabic, on Android, that is already Noto Naskh Arabic, so no Arabic font is bundled (#250).

Vite must not inline the fonts as `data:` URIs, which the CSP blocks: `dist/assets/` must contain the `.woff2` files, and there must be no `data:font` in `dist/assets/*.css`. Do not add `data:` to the CSP.

**Check:** in `chrome://inspect`, Network, the fonts must come from `tauri.localhost` and no request must go out to other hosts. In Elements, the Computed → Rendered Fonts panel of a paragraph must show "Literata".

### 2.2 Reading view CSS

Replace `src/styles.css` (keep the rules for scrollable `pre`/`table`):

```css
:root {
  color-scheme: light dark;
  --bg: #FAF8F4; --text: #22201C; --muted: #6B665D; --quote: #3D3A34;
  --code-bg: #F1EEE7; --border: #E2DDD3; --accent: #1E6A61;
  --font-text: "Literata", Georgia, serif;
  --font-ui: "Atkinson Hyperlegible Next", system-ui, sans-serif;
  --font-code: "Atkinson Hyperlegible Mono", ui-monospace, monospace;
  --size: 1.1875rem;          /* 19px */
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #141417; --text: #E7E4DD; --muted: #A29E95; --quote: #CFCBC2;
          --code-bg: #26262C; --border: #2C2C33; --accent: #8FD0C5; }
}

html { background: var(--bg); color: var(--text); }
body { margin: 0; }

main {
  max-width: 38rem;             /* ~66 characters at 19px */
  margin: 0 auto;
  padding: 2.5rem 1.5rem 3rem;  /* the bar is native, outside the WebView: no extra space */
  font-family: var(--font-text);
  font-optical-sizing: auto;
  font-size: var(--size);
  line-height: 1.6;
  overflow-wrap: break-word;
  hyphens: auto;
}

main h1 { font-size: 1.2632em; line-height: 1.18; font-weight: 700; letter-spacing: -0.01em; margin: 0 0 0.75rem; }
main h2 { font-size: 1.0526em; line-height: 1.25; font-weight: 650; margin: 2rem 0 0.5rem; }
main h3 { font-size: 0.9263em; line-height: 1.3; font-weight: 650; margin: 1.6rem 0 0.4rem; }
main p, main ul, main ol { margin: 0 0 1.1rem; }
main a { color: var(--accent); text-underline-offset: 0.15em; }
main img, main figure { max-width: 100%; height: auto; }   /* images: see phase 8 */
main figcaption, main small { font-family: var(--font-ui); font-size: 0.85rem; color: var(--muted); }

main blockquote {
  position: relative;
  margin: 1.5rem 0;
  padding-left: 1.75rem;
  font-style: italic;
  font-size: 1.05em;
  line-height: 1.5;
  color: var(--quote);
}
main blockquote::before {
  content: "“";
  position: absolute; left: 0; top: -0.35em;
  font-size: 2.6em; line-height: 1; font-style: normal;
  color: var(--accent);
}

main code, main pre { font-family: var(--font-code); font-size: 0.8em; }
main pre {
  display: block; overflow-x: auto;
  margin: 0 0 1.1rem; padding: 1rem;
  background: var(--code-bg); border: 1px solid var(--border); border-radius: 10px;
  line-height: 1.55;
}
main :not(pre) > code { background: var(--code-bg); padding: 0.1em 0.3em; border-radius: 4px; }
main table { display: block; overflow-x: auto; border-collapse: collapse; font-family: var(--font-ui); font-size: 0.9em; }
main th, main td { border-bottom: 1px solid var(--border); padding: 0.4rem 0.75rem; text-align: left; }
main hr { border: 0; border-top: 1px solid var(--border); margin: 2rem 0; }

.meta { font-family: var(--font-ui); font-size: 0.7368em; color: var(--muted); margin: 0 0 1.5rem; }
```

This block shows the rules as designed; `src/styles.css` is the reference, and has grown since (images, print, the start screen). There is no rule for Arabic: it takes the system font and the body's line height (#250).

### 2.3 Metadata line under the title

In `main.ts`, inside `show()`, add after the `h1` a `<p class="meta">` with `domain · author · date · N min read`. Author and date appear only when the page gives them (Readability's `byline` and `publishedTime`); the date is written in the interface language, for example "5 dicembre 2026". The domain is `new URL(article.url).hostname` without `www.`. The minutes are calculated from the article's `textContent`: words ÷ 200, rounded up, minimum 1. Use `textContent`, never `innerHTML`.

### 2.4 Links to other sites

Reference: first paragraph of the "Reading · dark" and "Reading · light" screens in the canvas. "our guide" is an internal link, "Mozilla's Readability ↗" an external link.

**Rule.** In the reading view, a link that leads to a **different registered domain** from the article's gets a small ↗ arrow after the text. Internal links to the same site stay normal.

**How the domain is compared.** Use the Public Suffix List via the **`tldts`** library (MIT licence; version 7.6.4 checked on 4 December 2026), with `getDomain(url, { allowPrivateDomains: true })`. The option is needed for the list's "private" domains: without it, `foo.github.io` and `bar.github.io` would count as the same site. Verified results:

| URL | `getDomain` (with the option) |
|---|---|
| `https://www.lemonde.fr/…` and `https://abonnes.lemonde.fr/…` | `lemonde.fr` (same site: no arrow) |
| `https://www.bbc.co.uk/…` and `https://news.bbc.co.uk/…` | `bbc.co.uk` (same site) |
| `https://foo.github.io/` and `https://bar.github.io/` | different domains (arrow) |
| IP addresses, `localhost` | `null`: in that case compare the exact `hostname` |

**Where.** In `reader.ts`, inside `renderArticle`, in the loop that already resolves the links, after `webUrl()`: if the link has a valid `href` and its domain differs from that of `pageUrl`, add the arrow. Do not mark links without `href` (removed by the cleanup) or those with only an anchor (`#…`) in the same page.

**How it is drawn** (without touching the CSP):
- create with `document.createElementNS` a small `<svg>` (viewBox 24, two paths `M7 17L17 7` and `M8 7h9v9`, stroke 2.4, round caps), with `aria-hidden="true"` and class `ext`;
- wrap the last letter of the link and the icon in a `<span class="nowrap">`, so the arrow never wraps onto a line by itself. There is no line break between a letter and the span after it, so an ordinary word stays whole with its arrow. Not the last word: a link whose text is a written-out address would then be one unbreakable piece, wider than a narrow screen (#251);
- add inside the link a `<span class="sr-only"> (other site)</span>` for screen readers.

Do not use external images, `data:` URIs, `innerHTML` or `style` attributes: only elements created via the DOM and classes.

```css
main a .ext { width: 0.7em; height: 0.7em; margin-left: 0.18em; vertical-align: 0.05em;
              stroke: var(--muted); fill: none; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
main .nowrap { white-space: nowrap; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
```

Add tests in `test/browser.test.mjs`: same domain with different subdomains (no arrow), different domain (arrow), `github.io` with different names (arrow), IP (hostname comparison), internal anchors (no arrow).

### 2.5 Phase 2 acceptance criteria

- [ ] The fonts are loaded without network requests (see the check in 2.1) and `dist/assets/` contains the `.woff2` files.
- [ ] No CSP errors in the console.
- [ ] Headings, body text, quotes (quotation mark in the accent colour, no side bar), code and tables match the canvas typography board.
- [ ] The light/dark theme of the reading view follows the bar's (phase 1.3).
- [ ] Links to other sites have the ↗ arrow; internal ones, even on subdomains of the same site, do not. TalkBack reads "(other site)".
- [ ] The existing tests pass.

### 2.6 Tables (#282)

A table must stay readable on a phone. Sources: NN/g's *Mobile tables*; Adobe Research, *Web Table Formatting Affects Readability on Mobile Devices* (WWW 2023); Enders on zebra stripes (A List Apart, 2008); Butterick's *Grids of numbers*. They are cited on the site's Readability page.

**Columns.** `reader.ts` marks each column of a table after sanitising: `num` when every data cell (`td` with text) is a number (sign, currency, digits with their separators, `%`), `long` when a cell of the column, header included, has more than 20 characters. A table with a cell spanning rows or columns is left unmarked, and so is a table inside a cell (#290). A `long` column keeps a minimum width of 8em; every cell is at most 20em wide. `num` columns, header included, are aligned to the end, and their numbers never wrap, also with spaces between thousands (`2 744 528`).

**Type and rows.** Atkinson Hyperlegible Next at 0.9em, line height 1.45, `tabular-nums`, no hyphenation. Cells: padding 0.4rem 0.75rem, aligned to the top and to the start. Header cells weight 650; in `thead`, aligned to the bottom over a 2px Stone rule. Rows separated by a 1px Sand rule; even rows of `tbody` in Linen. The caption, in Stone at 0.85rem, sits above the table and stays in view while it scrolls. The last element of a cell keeps no margin under it: sites that put each cell's text in a paragraph (Sphinx) would leave every row half empty.

**A table inside a cell** sets out lines of that cell, as a header on two lines in arXiv's papers: it has no padding, rules, stripes or scrolling of its own (#290).

**Code with line numbers.** Blog highlighters (Hugo's Chroma, Pygments) lay out a code block as a table of one row: the line numbers in the first cell, the code in a block in the second. The extraction keeps the code block alone (#290).

**Inside the table.** The table is positioned (`position: relative`): what is positioned inside it, as the hidden "(other site)" of a link, stays inside the table that scrolls, instead of widening the page.

**Wider than the column.** The table scrolls sideways, with the native scrollbar hidden. While it can scroll:
- the first column stays in place (`position: sticky`), at most 10em and 35% of the screen wide, hyphenated (a width it keeps when the table does not scroll, so that freezing it never makes the table fit and flicker, #362), on the row's background; once the table has scrolled, a 1px Sand rule marks its edge. Not in a table with a cell spanning rows, where the first cell of a row may belong to another column;
- no fade at the edge: the cut last column and the bar say there is more, and a fade would make the last column hard to read;
- under the table, `main.ts` shows a bar: a 40px touch area, a 6px Sand track, a Stone thumb as wide as the visible share of the table and at least 48px. Dragging the thumb scrolls the table; a tap on the track brings the thumb there, centred. Vertical swipes on the bar still scroll the page (`touch-action: pan-y`). The bar is hidden for screen readers, which scroll the table itself, and when printing. Right-to-left tables work the same way, mirrored.

The sticky column and its rule use scroll-state container queries; where they are missing, the column scrolls with the rest.

On paper nothing scrolls: the table is laid out to the page's width and `long` columns lose their minimum width. A column of numbers too wide for the page cannot wrap, and is cut at the edge, as before.

- [ ] On a phone, a three-column table of text scrolls sideways instead of squeezing its columns to a word per line.
- [ ] A table that fits shows no bar; a table of short numbers fits without scrolling.
- [ ] The bar can be dragged with a finger and a tap on its track jumps there; a vertical swipe starting on the bar scrolls the page.
- [ ] The first column stays in place while scrolling, in light and dark theme, striped rows included.
- [ ] `npm run tables`, after `npm run build`: every rule holds on `test/tables.html` (#290).

### 2.7 Formulas (#320)

Formulas are shown as MathML, which the WebView draws by itself: no library. Most sites give each formula as MathML too, often hidden and for screen readers, next to the one they draw (MathJax, KaTeX, Wikipedia). `formulas.ts` takes the MathML out of its hidden box and drops the drawn copy; a formula in a part of the page that is hidden as a whole stays out, as any hidden text.

- **What passes:** the elements of MathML Core and the attributes that change the layout, never colours, links, styles or scripts.
- **Typeface:** STIX Two Math, with both reading faces: Android has no font for formulas, and without one brackets and roots do not grow with what they hold. Size and colour are those of the text around.
- **Wider than the column:** the formula scrolls sideways, on its own line or inside a sentence. It is never broken over two lines.
- **On several lines:** the columns keep the alignment the page gives them, usually at the "=".
- **Tables that only set out equations**, as in arXiv's papers (cells with formulas alone, or a number such as "(1)"): no stripes, rules or wide padding.
- **Share text, Save as Markdown and Copy as Markdown:** TeX between dollars (`$…$`, `$$…$$` on its own line) when the page gives the source, otherwise the MathML itself, which Markdown allows.

Not covered: formulas that are only pictures, which show with images on, and pages where MathJax gives no MathML.

- [ ] On `en.wikipedia.org/wiki/Quadratic_formula` every formula shows, in the sentences and on its own line, in light and dark theme.
- [ ] A formula wider than the screen scrolls sideways; the page does not.

---

### 2.8 Notes kept hidden next to their marker (#322)

Some pages keep each note hidden in the running text, right after its marker, and open it with a tap: a number such as `[1]` with the note beside it (what-if.xkcd.com), or a label with a hidden checkbox and the note after it (Tufte CSS side notes on phones). `reader.ts` recognises them by this shape, not by site: a hidden element, in a paragraph or list item that shows, right after a visible marker (a number or letter of up to three characters, maybe in brackets, or `*`, `†`, `‡`, `§`) or after the label that opens it. A note in a part of the page hidden as a whole, such as a later step of a quiz, stays out, like any hidden text. It puts these notes, in order, at the end of the text that holds them, one paragraph each, beginning with its marker as the page writes it, so that each still matches its marker. A label has no text of its own, so it becomes the note's number in brackets, `[1]`, both in the text and before the note. A note whose text the article may already show, for example in a list of notes of its own, is not added again; text in scripts, styles and menus does not count. Formulas in a note are set like any other (2.7).

Each marker links to its note, and the note's marker links back to it (#336).

### 2.9 Links to a place in the article (#336)

A link to a place in the article itself, such as a note's number on Wikipedia (`#cite_note-3`, or the article's own address with that fragment), scrolls the reading view to that place; it is not sent to the native side, so the article is not loaded again. The sanitiser keeps the `id` attributes, with DOMPurify's `user-content-` prefix (`SANITIZE_NAMED_PROPS`), so a page's `id` can never be one of the view's own nor a property of the document; `renderArticle` removes every `id` that no such link points to. The link keeps the article's address with its fragment, so a long press copies, shares or opens that address as before; on a tap, `main.ts` finds the prefixed `id` (`placeIn`, `src/places.ts`) and scrolls there. A link whose place is not in the reading view (a section that was left out, `#top`) loses its address, and a tap on it does nothing. The Android Back button is unchanged: it leaves the article. Share text and Save as Markdown keep only the text of these links, as `[3]`, whether the page writes `#cite_note-3` or the article's whole address with it.

### 2.10 Text whose meaning is in its tags (#440)

- **Struck text** (`del`, `s`, `strike`) stays struck, with a `<span class="sr-only"> (deleted text)</span>` (IT: "(testo cancellato)") at its end, because many screen readers do not say it is struck. **Inserted text** (`ins`) looks like the rest: an underline means a link.
- **Quotations in a sentence** (`q`) keep the quotation marks the browser draws, in the article's language. Where the page writes its own, right before the `q` or inside it, no others are added (`src/quotes.ts`).
- **Numbered lists** keep `start`, `reversed` and `type` on `ol`, and `value` on `li`: "letter b" of a law stays b.
- **In Markdown** struck text is between `~~` and quotations between “ ”. Markdown has no letters, no countdown and no jumps in the numbers of a list: only its first number stays.

`test/edits.html` is a sample page with all of these.

### 2.11 Where a screen reader starts (#442)

A new article takes the focus: on its title, or on the first paragraph on screen when Back opens it where it was left. TalkBack then reads from there. A WebView, unlike Chrome, does not move the focus to a page that has loaded: without this it could stay on the bar, and TalkBack's continuous reading went through its buttons and ended, without a word of the article. The focus has no visible outline.

When the book brings back the article just read, the focus stays on the book. The original page and the desktop extension are left as they are: in the extension, the browser starts reading the page by itself.

## Phase 3 — Menu as a bottom sheet (to be done together with phases 5 and 6)

Reference: in the canvas, the screens "Tap on ⋮ · base menu" and "Menu › Text appearance" (they are linked: try it with Play from "Reading · dark").

Replace the `PopupMenu` with a `BottomSheetDialog` (Material3 is already the base theme). There are **two levels**.

**Level 1 — base menu** (opens by tapping ⋮). From the top:
1. **Page header:** 40dp circle with the initial of the domain, page title (16sp, weight 600, one line with "…") and domain (14sp, `textMuted`). Below them, the line "Blocked: N trackers, N ads" for this page (only trackers where ads are allowed), and the switch **Block ads on <site>**, which saves the choice for the site and reloads the page (see [Blocking](#blocking-trackers-and-ads)). 1dp separator below. With no page open, there is no header.
2. **Actions**, one per row, each row 56dp high, 24dp `textMuted` icon on the left and 16sp label, in this order:
   - **Reload**: loads the same address again; in reading, the article is read again from the reloaded page (#228);
   - **History** (opens phase 5; enabled even with no page open);
   - **Find in page** (see [Browser features](#browser-features));
   - **Share**: the address;
   - **Read aloud** (#358): the phone's voice reads the article, only in the reading view (see [Read aloud](#read-aloud-358));
   - **Share text**: the article as Markdown, only in the reading view;
   - **Save as Markdown** (#221): the article as a Markdown note, only in the reading view. A YAML frontmatter with `title`, `source`, `author`, `published`, `created`, `description`, `tags`, `site`, `lang` and `word_count`, each only when there is a value: `created` is the day of saving, `description` and `tags` only as the page declares them in its metadata (never Readability's excerpt, which falls back on the first paragraph). Then the title as a heading and the same text as Share text. The note is made in the reading view (`LetturaExtract.note`), so that a site's Trusted Types cannot stop it. The file, `YYYY-MM-DD_title.md` (snake_case, accents dropped from Latin letters, so that it works in a terminal, a script, an address or a sync tool), goes to one folder chosen with the system folder picker (`OpenDocumentTree`, persisted permission, no Android permission asked): the first save opens the picker, and so does a save after the folder is gone. A message gives the file, with the name the folder gave it (` (1)` when the name was taken), and the folder, with **Change folder**;
   - **Copy as Markdown**: the text of Share text (title as a heading, address, article) on the clipboard, without the frontmatter of Save as Markdown; only in the reading view. Android 13 and later show what was copied; before, a message says **Article copied**. A message says so when it fails;
   - **Copy link**;
   - **Open in another browser**: lists the other browsers;
   - **Print**: Android's print dialog, also to save as PDF.

   They are disabled if `nav.url == null`, except History; Find in page and Print also while loading; Read aloud, Share text, Save as Markdown and Copy as Markdown outside the reading view. The sheet opens in full, so that no action is hidden; dragged down, it closes. When the actions are taller than the sheet, as on a low screen, they scroll, with a scrollbar that stays visible: a 4dp `textMuted` bar with 2dp corners, 6dp from the edge.
3. Separator, then the **Reading appearance** row with the arrow on the right: it opens level 2.
4. Last row, always present: **About Prosa** ("i" icon in a circle). It opens the About screen of phase 6. It is enabled even with no page open.

Horizontal padding 20dp, top corners rounded 20dp, drag handle 36×4dp. The sheet closes by tapping the dimmed area above it or with the back gesture.

**Level 2 — Reading appearance** (`text_appearance`; it was "Text appearance" before images were added, phase 8). It replaces the content of the sheet, without opening a second sheet on top of the first. At the top there is a back arrow (48dp) that returns to level 1 and the title. The back gesture, here, returns to level 1 and does not close the sheet. Content:
   - Size: A−/A+ buttons, steps of 1px between 16 and 24, default value 19.
   - Typeface: Literata / Atkinson.
   - Theme: System / Light / Dark. It applies to the whole app (phase 1.3).
   - Images in the article: Hidden / Shown (phase 8.3).
   - **Preferred view for <site>**: No preference / Reading / Original page (#96). It is the same choice as touching and holding the book (phase 1.2). Not shown on search results. The user guide's pages open as the original page when there is no preference (#179).

Save the preferences in `SharedPreferences`. Pass them to the reading view as the second argument of `lettura.show(article, prefs)`. On the JS side apply them with `document.documentElement.style.setProperty('--size', …)` and similar (change via CSSOM, not a `style` attribute in the HTML) and with a class on `<html>` for the forced theme. Check that the CSP reports no errors.

The preferred view per site is read by `Navigation` when a page of that site opens (`Prefs.preferredView`); the older "Always open in reading" setting is migrated to it.

---

## Phase 5 — History (native)

Reference: "History" screen in the canvas and "History" item in the base menu.

### 5.1 Access from the menu

**History** is the first item of the phase 3 base menu (clock icon with arrow). The two phases are done together; if for some reason the sheet is not ready yet, put "History" at the top of the `PopupMenu` in the meantime. The item is enabled even when `nav.url == null`, unlike the others, because the history does not depend on the open page.

### 5.2 What is recorded

- One entry for each main page loaded in the site view: in `SiteClient.onPageFinished`, if `url == nav.url`. URL, title (`site.title`, or the URL if empty) and time are recorded.
- Search results pages (phase 7) **are recorded**, with the title "Search: <search text>" and, in the list, a magnifying glass instead of the domain initial. Tapping them repeats the search.
- When the reading view shows the article, update the entry's title with the extracted title, which is usually cleaner.
- If the same URL has already been recorded in the last 30 minutes, update the time instead of adding a duplicate.
- Only `http`/`https` URLs already accepted by `webUrl()`. Entries older than 90 days are deleted when the app starts.

**Where:** a local SQLite database with the platform's `SQLiteOpenHelper`, without new dependencies. Table `history(id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT, visited_at INTEGER NOT NULL)` with indexes on `visited_at` and `url`. Writing and reading in the background, never on the main thread. No sync and no network.

### 5.3 Screen

A separate activity (`HistoryActivity`) with the same dark/light theme as the bar:
- **Header:** "Back" (48dp), title "History" and "Clear history" (bin icon, 48dp).
- **Search:** pill-shaped field 48dp high, `pill` colour, placeholder "Search by title or site". It filters as you type (`LIKE` on title and URL, with a 200ms wait between one keystroke and the next).
- **List:**
  - grouped by day ("Today", "Yesterday", then the full date, e.g. "Monday 1 December"), with the group header in 13sp all caps, `textMuted` colour;
  - each row is at least 64dp high: a 36dp circle with the domain initial, the title in 16sp weight 600 on one line with "…", and below it `domain · time` in 14sp `textMuted`;
  - `RecyclerView` is fine, if it is already among the dependencies; otherwise `ListView`.
- **Footer:** "Stays on this phone only. Entries older than 90 days are deleted automatically."
- **Below the footer** (#16, #175, #70): **Clear cookies and site data**, with a confirmation (logins and cookie choices are forgotten, history stays); **Forget site permissions** (the location answers); and **Choices per site**, the stored choices grouped by kind (open in the app, open in Prosa, reading view, original page, ads allowed), each removable with a tap.
- **Empty history:** in the centre, "No pages yet".

### 5.4 Actions

- **Tap on an entry:** closes the history and opens the URL with `open(url, Origin.EXTERNAL)`, that is in reading, like a link coming from outside.
- **Long press:** deletes the entry. A `Snackbar` "Entry deleted" with **Undo** for 5 seconds.
- **Clear history:** confirmation dialog "Clear all history? This can't be undone." with the buttons **Cancel** and **Clear**. Only after confirmation is the table emptied.

### 5.5 Phase 5 acceptance criteria

- [ ] "History" appears in the ⋮ menu and works even with no page open.
- [ ] Opening three pages creates three entries. Reloading the same page within 30 minutes does not create duplicates.
- [ ] The entry's title becomes the article's title when reading is available.
- [ ] The search finds by word in the title and by domain.
- [ ] Tapping reopens the page in reading. Long press deletes, and Undo restores.
- [ ] "Clear history" asks for confirmation and then empties everything.
- [ ] Entries with a fake date older than 90 days disappear on restart. This is tested with a database test, without waiting 90 days.
- [ ] No network requests related to the history.

---

## Phase 6 — The name on show: start screen and About

Reference: in the canvas, the screens "Start screen" and "About Prosa".

### 6.1 Wordmark

"Prosa" is written in **Literata, weight 600**, line height 1, letter spacing −0.02em, preceded by a high quotation mark "“" in the `accent` colour (the same as in the reading view and the quote card). Colour of the word: `text`. It is not an image: it is text, so it follows the theme and stays accessible.

### 6.2 Start screen (`index.html` / `src/main.ts`, reading view)

It is what you see when opening Prosa from the icon, without a link. Today `index.html` shows a placeholder with an `<h1>` and a paragraph: replace it with:
- the "“Prosa" wordmark at 64px, left-aligned with 32px margins and vertically centred in the space above the bar;
- below, "The web, for reading." in Literata italic 20px, colour `--quote`;
- then "Search for something or type an address below, or open a link from another app." in Atkinson 15px, colour `--muted`;
- then the limits: "Prosa reads only what a site shows to everyone: it does not get around paywalls. For subscriber-only articles, and for pages that are not articles, it shows the original page."

Use the variables and fonts of phase 2. In the native bar: the address field does not take focus, so the keyboard stays closed and ⋮ stays in place; a tap on the field opens the keyboard (#332). It shows the placeholder "Search or type an address" (see phase 7) and the magnifying glass icon on the left. The reading button is disabled, as already provided by phase 1 with `nav.url == null`.

### 6.3 About screen (native, `InfoActivity`)

It opens from "About Prosa" in the base menu. Same theme as the bar (dark/light). From the top:
1. Back arrow (48dp) and the label "About" in `textMuted`.
2. "“Prosa" wordmark at 44sp. Below, "The web, for reading · version X.Y.Z" (15sp, `textMuted`), with the version read from `BuildConfig.VERSION_NAME`/`PackageInfo`, not written by hand.
   Below it, a row **Check for updates** (#325), laid out as the signature: the label (16sp, `text`) on the left, and on the right a 48dp round icon as the envelope button (`pill` background, `text` icon `ic_refresh`); the whole row is the touch target. It is reached without scrolling. Only on tap, never by itself. It asks GitHub for the latest release of `ondata/prosa` (drafts and pre-releases never count) and writes the answer in a line below the version (14sp, `textMuted`): *Prosa is up to date: version X*, or *Could not check…* when there is no connection or GitHub does not answer (never "up to date"). A newer version (compared number by number: 0.14.0 is newer than 0.9.0) opens a dialog with its number, the size of the APK, and *Download*, *Not now* and *What's new* (the release page, in Prosa). *Download* saves the APK in Downloads with Android's download manager, with a notification only while it runs: opened from a notification, the APK would not install on Android 10-13, since the installer checks `REQUEST_INSTALL_PACKAGES`, which Prosa does not ask for, on the app that downloaded it (#328). When it is complete, also if it ended while About was away, the line says so and a message offers **Downloads** (the Files app): opened from there, Android asks to confirm the installation. A failed download says *The download did not complete*. The APK address must be `https://github.com/ondata/prosa/releases/download/…/*.apk`, checked before use. The row is not shown when Android says that Google Play or F-Droid installed Prosa (`STORES` in `Update.kt`).
3. Four paragraphs in Literata 18sp, line height 1.55:
   > Prosa opens every page in reading mode: what remains is the text, set to be read. Menus, banners and cookie pop-ups stay out.
   >
   > If you need the page as it is, one tap on the book next to the address shows it.
   >
   > Prosa reads only what a site shows to everyone: it does not get around paywalls. For subscriber-only articles, and for pages that are not articles, it shows the original page.
   >
   > Articles are extracted here, on your phone: no account, no tracking, and your history stays here. Prosa contacts only two services: DuckDuckGo, for your searches from the address bar or on selected text, and GitHub, when you check for updates.
4. 52dp rows separated by 1dp lines:
   - **Guide**: opens the user guide in Prosa, in Italian or English as the app (`guide_url`, #179);
   - **Privacy**: opens the privacy notes on the site in Prosa, in Italian or English as the app (`privacy_url`, #299);
   - **Typefaces: Literata, Atkinson Hyperlegible**: opens a page with the font names and the OFL licence;
   - **Open source licences**: list of the components used, with the licence of each read from their respective `LICENSE` files. Do not write them from memory.
5. At the bottom, the signature: **An idea by Andrea Borruso**. Atkinson 15sp: "An idea by" in `textMuted`, "Andrea Borruso" in `text` weight 600. Padding 28dp at the sides and bottom.
   On the same row, aligned right, there is a 48dp round button with an envelope icon (stroke 1.8, `pill` background, `text` icon) that opens email to **aborruso+prosa@gmail.com**:
   ```kotlin
   val mail = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:aborruso+prosa@gmail.com"))
       .putExtra(Intent.EXTRA_SUBJECT, "Prosa ${versione}")
   startActivity(Intent.createChooser(mail, null))
   ```
   The `+` in the address must be left as it is: in the `mailto:` scheme it is a valid character and must not be encoded. `contentDescription`: "Write to Andrea Borruso". If there is no email app, catch `ActivityNotFoundException` and show a `Snackbar` with the address and the "Copy" button. Do not use `resolveActivity` for the check: from Android 11, without a `<queries>` declaration in the manifest, it can return null even when the email app is there.

Check that the text of the four paragraphs stays true. The last one names every outside service Prosa contacts on its own: DuckDuckGo for searches (#243) and GitHub for Check for updates (#325). If something changes (for example an optional external service is added), it must be updated.

### 6.4 App icon

Reference: "App icon" board in the canvas. The mark is Literata's "“" quotation mark (weight 600, optical size 72), taken from the real outline of the glyph. The ready-made files are in `design/icona/`:

| File | Use |
|---|---|
| `prosa-icona-teal-1024.png` | 1024×1024 raster source of the chosen variant (A, accent) |
| `prosa-icona-teal.svg` | same icon as a vector |
| `android/ic_launcher_foreground.xml` | foreground layer of the adaptive icon (white quotation mark, kept within the 66dp safe zone) |
| `android/ic_launcher_monochrome.xml` | monochrome layer for the themed icon (Android 13+) |
| `android/ic_launcher.xml` | adaptive icon definition |
| `prosa-icona-scuro-*`, `prosa-icona-chiaro-*` | variants B and C, for reference only |

**Variant to use:** A (`#1E6A61` background, white quotation mark), unless Andy decides otherwise.

Steps:
1. Generate the raster icons (mipmaps for Android and the icons in `src-tauri/icons`) from the source: `npm.cmd run tauri -- icon design/icona/prosa-icona-teal-1024.png`. Check which files it writes: if it overwrites `drawable-v24/ic_launcher_foreground.xml` or `drawable/ic_launcher_background.xml`, put them back as in step 2.
2. Adaptive icon (Android 8+):
   - copy `android/ic_launcher_foreground.xml` and `android/ic_launcher_monochrome.xml` into `res/drawable/`, replacing the template's foreground; delete the duplicate in `drawable-v24/` if it remains;
   - add `<color name="ic_launcher_background">#1E6A61</color>` to `res/values/colors.xml`;
   - copy `android/ic_launcher.xml` into `res/mipmap-anydpi-v26/` twice, as `ic_launcher.xml` and as `ic_launcher_round.xml`;
   - delete the template's `drawable/ic_launcher_background.xml`, if nothing uses it any more.
3. Build, install and check on the phone: round and square icon, light and dark background, and with "Themed icons" turned on in the Android settings.

### 6.5 Phase 6 acceptance criteria

- [ ] Opening the app from the icon shows the start screen with "“Prosa", in light and in dark.
- [ ] In the base menu, the last item is "About Prosa" and it is always enabled.
- [ ] The About screen shows the real version of the app.
- [ ] At the bottom of the About screen, "An idea by Andrea Borruso" appears. The envelope button opens the email app with recipient aborruso+prosa@gmail.com and subject "Prosa" followed by the version.
- [ ] No placeholder in square brackets appears in the app.
- [ ] "Prosa" appears under the icon; the quotation mark is whole and centred with every launcher icon shape; with themed icons the system colours it.

---

## Phase 7 — Search from the address bar (DuckDuckGo)

Reference: in the canvas, "Start screen" (placeholder and magnifying glass) and "Search from the bar · results".

**Decision:** when something that is not an address is typed in the bar, Prosa searches with **DuckDuckGo** and opens the results **inside the app**. In the first version the engine is **fixed**: no setting to change it, no item in the menus.

### 7.1 Address or search?

After `trim()`, the text is an **address** if:
- it starts with `http://` or `https://`; or
- it contains no spaces, contains at least one dot, and the part before the first `/` (the host) ends with an extension made only of letters and at least 2 long (`ilpost.it`, `it.wikipedia.org/wiki/Roma`); or
- the host (without any `:port`) is `localhost` or an IPv4 address (`TypedText.kt`). An IPv6 address is not recognised and becomes a search; typed with `http://` or `https://` in front, it opens like any address (#252).

In all other cases it is a **search** (`elezioni 2027`, `meteo`, `readability mozilla`, but also `3.14` or `v1.2`, which have a dot but not an extension). Addresses without a scheme get `https://` prepended, as `openTyped` already does.

Write the pure function in `Navigation.kt` or in a separate file, with unit tests on all the examples above.

### 7.2 The search

- URL: `https://duckduckgo.com/` with `q` = the search text and the appearance parameters from 7.5, built with `Uri.Builder`.
- It opens with `open(url, Origin.INTERNAL)`.
- **No suggestions** while typing: no network request until the person presses Enter.
- The results page is not an article. Show it directly as the **original page**, without going through the "Preparing the reading view…" state. To do this `Navigation` needs a rule for "search URL", with its own test. The reading button shows the "reading not available" state from phase 1.
- Tapping a result, navigation is internal and the mode is still reading, so the article opens in reading as always. Check this with a test on the search → result sequence.

### 7.3 Bar

| Situation | Icon on the left | Text in the field |
|---|---|---|
| field with focus (empty or being edited) | **magnifying glass** | what is being typed |
| DuckDuckGo results page, without focus | **magnifying glass** | the **search text** (from the `q` parameter), not the URL |
| `https` page, without focus | lock | domain in bold + path (phase 1) |

There is no `http` row: every `http` address is opened, and followed on redirect, as `https` (#10).

Tapping the field on a results page, the field shows the search text, all selected, ready to edit.

**Keyboard Enter key:** it stays `IME_ACTION_GO` ("Go"). The same field is used both for addresses and for searches, and a magnifying glass would suggest that addresses cannot be typed. Changing the action while typing would force the keyboard to restart, which flickers.

Magnifying glass icon: circle r=7 centred at (11,11) and handle from (20,20) to (16,16), stroke 2, round caps, 18dp, `textMuted` colour.

### 7.4 Strings (Italian and English)

| Key | Italian (`values-it`) | English (`values`) |
|---|---|---|
| `address_hint` | Cerca o scrivi un indirizzo | Search or type an address |
| `start_hint` (start screen; in `src/main.ts`, not an Android string) | Cerca qualcosa o scrivi un indirizzo qui sotto, oppure apri un link da un'altra app. | Search for something or type an address below, or open a link from another app. |
| `about_private` | L'articolo viene estratto qui, sul telefono: niente account, niente tracciamento, e la cronologia resta qui. Solo le tue ricerche, dalla barra o sul testo selezionato, passano da DuckDuckGo. | Articles are extracted here, on your phone: no account, no tracking, and your history stays here. Only when you search from the address bar does your search go through DuckDuckGo. |
| `history_search_title` | Ricerca: %1$s | Search: %1$s |

The start screen text lives in `index.html`. If the HTML does not already have a mechanism for the two languages, choose the string with `navigator.language`.

### 7.5 Appearance of the results: DuckDuckGo's official parameters

No CSS or JavaScript is injected into the DuckDuckGo page. The appearance is brought closer to Prosa only with the **URL parameters documented by DuckDuckGo** ("URL Parameters" page of their help centre). Logo, header, ads and everything that is theirs stay as they are.

**Explicit prohibition:** do not add the `k1` (ads) and `ko` (header) parameters. The documentation asks not to remove them in uses that go beyond individual use, such as apps and extensions.

| Parameter | Meaning | Dark theme | Light theme |
|---|---|---|---|
| `kae` | theme | `d` | `-1` |
| `k7` | background | `141417` | `FAF8F4` |
| `kj` | header colour | `141417` | `FAF8F4` |
| `k8` | text | `E7E4DD` | `22201C` |
| `k9` | links | `8FD0C5` | `1E6A61` |
| `kx` | result URLs | `A29E95` | `6B665D` |
| `kaa` | visited links | `A29E95` | `6B665D` |
| `kt` | typeface | `g` (Georgia) | `g` |
| `kaf` | full URLs | `1` | `1` |
| `kac` | suggestions | `-1` | `-1` |
| `kl` | region | `it-it` if the system language is Italian, otherwise do not set it | same |

- Colours are written without `#`. The theme is the app's actual theme at the time of the search.
- Georgia is usually not installed on Android: the browser will use the system serif. That is fine. Literata and Atkinson are not available to the DuckDuckGo page, because they live only in our reading view.
- Build the URL with `Uri.Builder` (`appendQueryParameter` for `q` and for each parameter): no manual concatenation.

**Verified on 4 December 2026** in the browser, with a phone viewport and the query "readability mozilla", in dark and light theme. The parameters are applied: background, text and link colours, serif typeface and full URLs. DuckDuckGo's logo and header remain visible. In the light theme, without `kj`, the header stays white: that is why `kj` is in the table. DuckDuckGo's own elements also remain, such as "Search Assist" and the invitation to try their browser. They must not be touched.

**Recognising a results page** (for 7.2, 7.3 and the history): host `duckduckgo.com` and the `q` parameter present. The search text is read from `q`.

### 7.6 Phase 7 acceptance criteria

- [ ] `ilpost.it`, `it.wikipedia.org/wiki/Roma`, `https://example.com`, `localhost:1420`, `192.168.1.10` open the address.
- [ ] `elezioni 2027`, `meteo`, `readability mozilla`, `3.14` open the DuckDuckGo results inside Prosa.
- [ ] No network request starts while typing. Check with `chrome://inspect` or with a proxy.
- [ ] The results are shown straight away as the original page, without the reading loading message. The reading button is in the "not available" state.
- [ ] A tap on a result opens the article in reading.
- [ ] On the results page the bar shows the magnifying glass and the search text. Tapping it lets you correct the search.
- [ ] Searches appear in the history as "Search: …" with the magnifying glass.
- [ ] The results use Prosa's colours in the dark and the light theme, full URLs and no suggestions. DuckDuckGo's logo, header and ads remain.
- [ ] Placeholder and About text are updated in Italian and in English.

---

## Phase 8 — Images on/off in the bar, and the bar while typing (native + reading view)

Reference: in the canvas, the row "Immagini sì/no e barra mentre si scrive" (boards "Immagini · tasto in barra", "Immagini · in Aspetto della lettura", "Barra mentre si scrive", "Immagini · icona e stati"). Related issues: #189 (option to show images), #190 (captions without their image).

### 8.1 Behaviour

- One **global** preference, `showImages`, saved in `SharedPreferences`, **off by default**. It is not per article and not per site: one tap changes it for every page, until it is changed again.
- Changing it re-renders the article on screen at once (pass the new preference to `lettura.show`, as for size, typeface and theme), without reloading the page.
- **Off:** as today, plus #190. No images and no captions of images in the reading view, in copied/shared text and in print. Captions of `figure` elements that wrap tables or code stay.
- **On** (#189): the images between the title and the end of the text appear, with their captions.

### 8.2 The button in the bar

- **Position:** a new 48dp button **to the left of the reading button**. Reading button and ⋮ keep exactly the place they have today; only the address field gets narrower.
- **Icon:** "image", stroke 1.8, rounded ends, 24dp: frame `M5,4h14a2,2 0,0 1,2 2v12a2,2 0,0 1,-2 2H5a2,2 0,0 1,-2 -2V6a2,2 0,0 1,2 -2z`, sun = circle r 1.5 at (8.5, 9.5), mountain `M21,16l-5,-5 -8,9`.
- **States, told apart by shape, not only by colour:**

| State | Look | `stateDescription` (it / en) |
|---|---|---|
| hidden (default) | no background; icon in `on-surface` **with a diagonal line** `M3,3l18,18` | "nascoste" / "hidden" |
| shown | **solid circle** `primary`; icon in `on-primary`, **without** the diagonal | "visibili" / "shown" |
| original page, page not readable, loading | as "hidden" or "shown", but disabled at 40% opacity; still focusable, with the spoken state "non disponibile" / "not available" | — |

  The reading button stays the only solid circle in the default state, so the two buttons are not confused. The icon and the diagonal have at least 3:1 contrast with the bar background in light and dark (WCAG 1.4.11). Set `isSelected` and `stateDescription` (WCAG 4.1.2); `contentDescription` is "Immagini" / "Images".
- **On tap:** toggle `showImages`, re-render, and show a short snackbar: "Immagini visibili" / "Images shown" or "Immagini nascoste" / "Images hidden". Respect "remove animations".
- The button is **not** hidden on the original page (disabled instead), so that the bar keeps the same layout when the reading button is tapped.

### 8.3 Mirror in the appearance panel

In level 2 of the menu, add a row **"Immagini nell'articolo" / "Images in the article"** with two chips **Nascoste / Visibili** (Hidden / Shown), between Theme and the per-site preferred view, with a one-line note: "Nascoste: in lettura restano solo testo, tabelle e codice." / "Hidden: the reading view keeps only text, tables and code." It reads and writes the same `showImages`.

Since the panel no longer holds only text settings, rename it **"Aspetto della lettura" / "Reading appearance"** (`text_appearance`). Decision for Andy; if he prefers to keep the old name, leave it.

### 8.4 Reading view with images on (#189)

- Allow `img`, `picture` and `source` in DOMPurify, with `src`, `srcset`, `sizes`, `alt`, `width`, `height`. Resolve relative URLs against the page, accept only `https:`. Drop images smaller than 2×2 px (tracking pixels).
- CSS: `main img { display: block; max-width: 100%; height: auto; margin: 1.25rem auto; border-radius: 6px; }`; `figcaption` as in 2.2.
- `loading="lazy"` and `decoding="async"` on each image; `alt` kept, so TalkBack reads it.
- **CSP:** today `default-src 'none'` blocks all images. Showing them needs `img-src 'self' https:` in `tauri.conf.json`. This lets the reading view load images from any https site: it is a deliberate change of the privacy model, to be **approved by Andy** before merging.
- Note for the About text: the images come from the original page, which Prosa loads anyway to extract the article. Hiding them changes what is shown, not what is downloaded. Do not claim otherwise in the interface.
- **Every image address is checked** before the reading view may load it: `extract()` returns the addresses (`src`, `srcset`, resolved), and `Adblock.allowedImages` keeps only those the filter lists allow (type image, source the article, ads per the site's choice). A redirect is not checked again (#189).
- **Lead image** (#201): the page's Open Graph image goes before the text, unless an image in the text has the same file name.
- Images load with `referrerpolicy="no-referrer"`. Switching images on or off keeps the reading position on the same paragraph.

### 8.5 The bar while typing

When the address field gets focus:
- the images button, the reading button and ⋮ disappear (`GONE`), and the field takes the whole row;
- inside the field, on the right, a **×** button (48dp touch target, 20dp icon, `secondary`) clears the text; `contentDescription` "Cancella il testo" / "Clear text";
- to the right of the field, a text button **"Annulla" / "Cancel"** (48dp tall, `primary`, weight 600).

"Annulla", the back gesture and losing focus all: restore the previous address, close the keyboard and bring back the three buttons. Enter keeps doing "Go" as today. The width change is animated in 150ms, or instant when animations are off. The lens icon on the left stays as in phase 7.

### 8.6 Strings

| Key | Italian | English |
|---|---|---|
| `images` | Immagini | Images |
| `images_shown` | visibili | shown |
| `images_hidden` | nascoste | hidden |
| `images_unavailable` | non disponibile | not available |
| `images_toast_shown` | Immagini visibili | Images shown |
| `images_toast_hidden` | Immagini nascoste | Images hidden |
| `images_in_article` | Immagini nell'articolo | Images in the article |
| `images_note` | Nascoste: in lettura restano solo testo, tabelle e codice. | Hidden: the reading view keeps only text, tables and code. |
| `clear_text` | Cancella il testo | Clear text |
| `cancel` | Annulla | Cancel |

### 8.7 Phase 8 acceptance criteria

- [ ] With the default settings no image and no image caption appears in reading, copied text or print (#190); table and code captions stay.
- [ ] One tap on the images button shows the images with their captions on the current article and on the next ones; another tap hides them everywhere.
- [ ] The two states are recognisable with colours removed (greyscale screenshot) and are spoken by TalkBack.
- [ ] Reading button and ⋮ are in the same place as before the change.
- [ ] On the original page the images button is visible but disabled; the bar does not change layout when switching between reading and original.
- [ ] While typing an address only the field, × and "Annulla" are visible; "Annulla" and the back gesture restore the address and the buttons.
- [ ] The panel row and the bar button always show the same state.
- [ ] The CSP change for images has been approved by Andy.

---

## Phase 4 — Quote card: a quote to share (native)

Reference: "Quote card to share" row in the canvas. It contains the selection, the preview and three sample quote cards at actual size: dark square, light 4:5 post, accent 9:16 story.

### 4.1 Entry point: "Quote card" action in the selection menu

Create a new `CartolinaActivity` and register it in the manifest with `ACTION_PROCESS_TEXT`. It is the standard way to appear in the menu Android shows on selected text:

```xml
<activity
    android:name=".CartolinaActivity"
    android:label="Cartolina"
    android:exported="true"
    android:theme="@style/Theme.lettura_browser">
    <intent-filter>
        <action android:name="android.intent.action.PROCESS_TEXT" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:mimeType="text/plain" />
    </intent-filter>
</activity>
```

- The text arrives in `Intent.EXTRA_PROCESS_TEXT`. Never return modified text: the quote card does not touch the selection.
- **Intended side effect:** "Quote card" also appears when selecting text in other apps. There the source is not known (see 4.3).
- To be checked on the phone: the system WebView shows the `PROCESS_TEXT` actions in the page selection menu. Check that "Quote card" appears both in reading and on the original page.

### 4.2 Text cleanup

Before composing the quote card:
- remove spaces at the beginning and end;
- collapse consecutive spaces and line breaks into one;
- remove leading and trailing quotation marks already present (`" “ ” « » '`), because the quote card adds its own.

**Length:** beyond 300 characters the preview shows the warning "A quote card works best with one or two sentences", but lets you proceed. No automatic truncation: the writer's words are not changed. Beyond 1,000 characters there is no quote card: a toast says "Too long for a quote card: at most 1000 characters" and the screen closes (#84), because such a text would not fit even at the smallest type.

### 4.3 Source

Inside the app, the title and URL of the current article are known. Expose them from `MainActivity` in a process-wide object (e.g. `object CurrentArticle { var title; var url; var text }`), updated at every `lettura.show` and cleared on page change.

`CartolinaActivity` uses that source **only if** the selected text, normalised as in 4.2, is contained in the text of the current article. The article text is obtained from the extracted HTML, or with `document.body.innerText` on the visible view. This way a selection made in another app does not mistakenly receive the wrong source.

Without a source the quote card shows only the quote, without the block at the bottom, and the share message has no link.

### 4.4 Image composition

Draw natively: `Bitmap.createBitmap(w, h, ARGB_8888)`, `Canvas`, `StaticLayout.Builder`. Do not use the WebView or HTML screenshot libraries.

**Fonts.** Android does not read the `.woff2` files of the Fontsource packages. Download the **variable TTFs** from the official repositories (`github.com/googlefonts/literata` and the Atkinson Hyperlegible Next repository), put them in `app/src/main/assets/fonts/` with their respective `OFL.txt`, and load them with `Typeface.Builder(assets, percorso).setFontVariationSettings(...)` (API 26+):

| Use | File | Variations |
|---|---|---|
| Quote | Literata italic variable | `'wght' 400, 'opsz' 72` |
| Quotation mark | Literata roman variable | `'wght' 400, 'opsz' 72` |
| Article title | Atkinson Hyperlegible Next variable | `'wght' 600` |
| Domain | Atkinson Hyperlegible Next variable | `'wght' 400` |

Check the exact file names in the repositories before writing them in the code.

**Text:** `StaticLayout.Builder` with `setBreakStrategy(BREAK_STRATEGY_HIGH_QUALITY)`, `setHyphenationFrequency(HYPHENATION_FREQUENCY_NORMAL)`, `setLineSpacing(0f, 1.32f)`. Set `TextPaint.textLocale` to the article's language (the page's `lang`), with Italian as the fallback. Right-to-left text (Arabic) is handled by `StaticLayout`, with the system font. **Not built yet** (#250): Noto Naskh Arabic, TTF from the `notofonts` repository.

**Sizes** (image pixels; they match the quote cards in the canvas):

| Format | Size | Horiz. / vert. margins | Quote (initial) | Vertical alignment |
|---|---|---|---|---|
| Square | 1080×1080 | 96 / 96 | 64 px | quote at the top, source at the bottom |
| Post 4:5 | 1080×1350 | 104 / 104 | 68 px | quote at the top, source at the bottom |
| Story 9:16 | 1080×1920 | 120 / 260 | 76 px | centred block (wide margins for the stories interface) |

The elements, from the top:
- quotation mark "“" 2.6 × the quote size high, `mark` colour;
- 12 px of space, then the quote in italic;
- at least 72 px of space;
- a 64×4 px bar in the `mark` colour, then 16 px of space;
- article title at 34 px, weight 600, at most 2 lines with "…";
- 8 px of space, then the domain without `www.` at 30 px, `muted` colour.

**Fitting:** if the block does not fit, reduce the quote by 4 px at a time down to a minimum of 40 px. If it still does not fit at 40 px, the image grows taller than the format, rather than cut the words (`Card.kt`); the warning from 4.2 remains.

**Themes:**

| Theme | `bg` | `text` | `mark` | `muted` |
|---|---|---|---|---|
| Dark | `#141417` | `#E7E4DD` | `#8FD0C5` | `#A29E95` |
| Light | `#FAF8F4` | `#22201C` | `#1E6A61` | `#6B665D` |
| Accent | `#1E6A61` | `#FFFFFF` | `#8FD0C5` | `#CFE9E4` |

Contrast (WCAG), calculated: text 14.5 / 15.3 / 6.4; secondary text 6.9 / 5.4 / 5.0. All above 4.5:1. The quotation mark and the bar are decorative.

### 4.5 Preview screen

Layout as in the "Quote card · preview" screen of the canvas: `#0E0E10` background, close button and title "Quote card" at the top, preview in the centre, then:
- **Format:** three pill options (Square, Post 4:5, Story).
- **Theme:** three 48dp circles with the background colour of each theme; the chosen one has a 3dp ring in the `accent` colour.
- **Save** (outline) and **Share** (solid `accent`), 52dp high.
- Below, the note "The link to the article is added to the message", only if there is a source.

The preview is the same full-resolution bitmap shown in an `ImageView` (`scaleType="fitCenter"`), regenerated at every option change. Compose on a background thread and update the image on the main thread. The image's `contentDescription` is the text of the quote.

Remember the last chosen format and theme (`SharedPreferences`). Default values: Square and the system theme (dark or light).

### 4.6 Share and save

- **Share:**
  - save the PNG in `cacheDir/cartoline/cartolina-<timestamp>.png`. `file_paths.xml` shares only `cache/cartoline/` and `cache/camera/` (the photo taken for a form) through the `FileProvider` (`${applicationId}.fileprovider`), never the rest of the app's files (#307);
  - compose an `ACTION_SEND` with `type = "image/png"`, `EXTRA_STREAM` = the provider URI, `ClipData` with the same URI and `FLAG_GRANT_READ_URI_PERMISSION`;
  - if there is a source, `EXTRA_TEXT` = `"<title> — <url>"`;
  - open with `Intent.createChooser`;
  - when a new quote card is opened, delete the files older than 24 hours in that folder.
- **Save:**
  - `MediaStore.Images.Media` with `RELATIVE_PATH = "Pictures/Prosa"` and `IS_PENDING` 1 → write → 0. On API 29+ no permissions are needed;
  - confirm with a `Snackbar`: "Saved in Pictures › Prosa" (Italian: "Immagini › Prosa").

No network, no external services.

### 4.7 Phase 4 acceptance criteria

- [ ] Selecting text in the reading view, "Quote card" appears in the selection menu; likewise on the original page and in another app.
- [ ] From an article in the app the quote card shows the correct title and domain. From another app it shows no source.
- [ ] The three formats and the three themes match the quote cards in the canvas (fonts, margins, colours).
- [ ] A long text shrinks down to 40 px without going outside the margins, then the image grows. Beyond 300 characters the warning appears; beyond 1,000 there is no quote card.
- [ ] Share opens the system menu with the image and, if there is a source, the link in the text.
- [ ] Save puts the image in Pictures › Prosa, without asking for permissions.
- [ ] TalkBack reads the quote on the preview and the format and theme labels.

---

## Browser features

Behaviours Prosa took on as the default browser, outside the phases above. Each one is described by what the person sees and does; the pull requests have the details. The strings are in `values/strings.xml` and `values-it/strings.xml`.

### Blocking trackers and ads

Every request of every page is checked on the phone against filter lists shipped in the app (EasyList, EasyPrivacy, EasyList Italy, uBlock Origin's lists; `assets/adblock/`, refreshed with `npm run filter-lists`), by a Rust engine (`src-tauri/src/lib.rs`, `Adblock.kt`). **Trackers** are blocked on every site; **ads** are blocked unless the person allows them for a site with the menu header's switch (phase 3). The main page itself is never blocked; a blocked request gets an empty answer. Service workers' requests are checked too. Requests wait for the filter lists; one is let through unchecked, rather than held, when the lists are not ready within five seconds, or when it has no `Referer` and no page is known yet (#243). The menu header counts what was blocked on the page (#195, #196). Two cases where a request is not checked today are open in #243.

### Full screen

When a page asks to show a photo or a video full screen, it covers the whole window: Prosa's bar and Android's bars disappear. Back, or the page's own close button, brings them back (#232).

### Find in page

From the menu. A bar replaces the address field, with the count "N of M" and arrows; the keyboard's search key moves to the next result (#172).

### Read aloud (#358)

From the menu, in the reading view: **Read aloud** (*Leggi ad alta voce*). Android's `TextToSpeech`, with the engine and the voice set in the phone, reads the article from the paragraph at the top of the screen; at the top of the article, from the title.

- **What is read** (`src/speech.ts`): the title and every paragraph, heading, list item and quotation, once. A table is the word "Table", a block of code the word "Code" (*Tabella*, *Codice*, in Italian articles). Not read: the metadata line, the marks of notes, the captions of images, the "(other site)" label of links.
- **Player**: a row above the bar, in the bar's colour, with 48dp buttons: previous paragraph, pause or play, next paragraph; at the end the speed and ×. The speed goes round 0.8×, 1×, 1.2×, 1.5× and 2×, times the speed set in Android, and is remembered (`Prefs.voiceSpeed`). A pause, or a change of speed, goes on from the same word when the engine says where it is.
- **Paragraph being read**: marked (DESIGN.md, *Paragraph being read*) and brought into view when it is not, unless the person scrolled away from the one before; the buttons for the previous and the next paragraph bring the page back to it.
- **In the background**: `ReadAloudService`, a `mediaPlayback` foreground service, has the whole text from the start, so it goes on with the screen off and from another app. Android's media controls and the buttons of headphones work: for these Prosa plays a second of silence first, since the voice plays from the engine's app and Android gives the buttons only to an app that has played something. It is silent during another short sound, as a call or TalkBack's own voice, and goes on afterwards; unplugged headphones pause it.
- **It ends** at the end of the article, with ×, when the page is left or shown as the original page, and when Prosa is closed from the recent apps.
- **Language**: that of the article. The voice set in Android is used when it speaks that language, or when the page gives none; otherwise the engine's voice for the language. Only voices that work on the phone, never one that sends the text to a server. With no voice for the language: "This phone has no voice for the language of this article.", with **Settings**, which opens Android's text-to-speech settings.

The desktop extension does not have it.

### Print

From the menu: Android's print dialog, which can also save the page as PDF (#169).

### Files and downloads

A link to a file, not a web page, shows a notice with **Download**: the file goes to Downloads through Android's download manager, with the page's cookies and user agent. When it is complete, while Prosa is visible, a snackbar offers **Open**; if no app opens it, the message says it is in Downloads (#12, #180). An APK is different (#329): opened from its notification or from Prosa it would not install, since Android's installer checks `REQUEST_INSTALL_PACKAGES`, which Prosa does not ask for, on the app that downloaded or opened it. So an APK has a notification only while it downloads, and when it is complete the snackbar says to open it from Downloads and offers **Downloads** (the Files app, from which it installs); if it ended while Prosa was away, the snackbar comes when Prosa is visible again; a failed one says *The download did not complete*. Opened from another app straight to an APK, Prosa does not go back to that app after **Download**, as it does for other files: it stays, to show the snackbar. The notice before downloading says to open the file from Downloads.

### Long-press on a link or an image

A menu with **Open**, **Copy link**, **Share link** and **Open in another browser**, in both views (#173).

On an image, in the original page and in the reading view when images are shown, the menu has **Download image**, **Share image**, **Copy image link** and **Open image** (*Scarica immagine*, *Condividi immagine*, *Copia link immagine*, *Apri immagine*); on a linked image, the link's items come first, then the image's (#352). Only an `http(s)` image has them: a `data:` or `blob:` image has none. **Download image** saves it in Downloads with Android's download manager, with no notice first; Prosa first asks the site where the image is and its type, so the download needs no redirect and the file gets a name that opens (`image.webp`, not `image.bin`, for `/_next/image?url=…`), and offers **Open** when complete, as any download. **Share image** fetches it into Prosa's cache and opens the share sheet with the file; an answer that is not an image, or larger than 20 MB, or any failure, shows *Could not share the image*. Both requests carry Prosa's user agent and no Referer; Prosa follows redirects itself, only to `http(s)`, and each request carries only the cookies of the site it reaches, so a site's cookies never go to another. **Open image** loads it in the original page. An image opened on its own there, from Open image or from a link that leads straight to it, fits the window, centred, as in Chrome; pinch to zoom stays to look closer (#354). An SVG is left as it is.

### Links to other apps

Phone numbers, email, maps and other app links (`tel:`, `mailto:`, `geo:`, `intent:`) open in their app; "No app can open this link" if there is none (#166).

### Sites with their own app

For a site with an app verified by Android, Prosa asks once: "This link can open in the <app> app." — **Yes, always** / **Just this once** / **No, read here**. The choice is stored per site and listed in History › Choices per site (#20, #70).

### Selected text

In Prosa's selection menu, **Quote card** (phase 4) and **Web search** are in the first row, after Share. Web search searches the selected text with DuckDuckGo in Prosa, as from the bar (phase 7), instead of the phone's search app (#122, #205).

In the reading view, **Copy as Markdown** comes after them, under the three dots when there is no room: it copies the selected text alone, without title or address, with its headings, links, emphasis, quotations, lists and code. Words inside a heading or a list item are copied as plain words. Not on the original page.

### Sharing to Prosa

Prosa is in the share sheet for text: it opens the first link in the shared text.

### Page dialogs

Alerts, confirmations and questions from a page are shown as dialogs, headed "<site> says". From a page's second dialog there is **Stop these messages**: that page's dialogs close by themselves until it loads again. Leaving a page with unsaved changes asks "Leave site?" (#167).

### Permissions

- **Location:** "<site> wants to know your location", **Allow** / **Block**, remembered per site; History › Forget site permissions clears the answers (#175).
- **Camera and microphone:** not given to sites; a snackbar says so (#174).
- **Backup:** none. `allowBackup="false"` and `data_extraction_rules.xml` keep history, settings and site data out of Google backup and of device-to-device transfer; a new phone starts empty (#312).
- **Files for forms:** the file chooser, with the camera to take a photo or a video (#168). The page gets only `content:` files from the app picked and the photo just taken, never Prosa's own files or a `file:` path (#307).

### AMP pages (#283)

In reading mode, a page that declares itself AMP (`amp` or `⚡` on `<html>`) and names another page with `rel="canonical"` is not read: Prosa loads that regular page and reads it, since the AMP version often holds only the start of the article. The address bar shows the regular page. An AMP page is left only once: coming back to it, by Back or because the regular page sends back to it (marktechpost.com does so on a phone), Prosa reads the AMP page itself, so it does not lead to the regular page again. A link opened from outside starts anew: the regular page is read again (#436).

### Pages that frame their article (#422)

In reading mode, a page that is not an article itself, has one `<iframe>` and no more than 300 characters of text of its own (a title, a link back), and whose frame shows a page of the same origin that may be an article (`mayBeArticle()`), is not read: Prosa loads the framed page and reads it, as for AMP pages and through the same path, left only once. Open Journal Systems shows a journal's HTML this way. The address bar shows the framed page; Back returns to the page with the frame, shown as it is. A frame from another site is never followed. The desktop extension reads the framed document in place instead, as it never follows an address a page gives.

### When a page does not open

A box: "This page could not be opened. You can try again, or try it in another browser.", with **Try again** and **Open in another browser**. When the connection comes back, the page that failed loads again by itself. A page that cannot be shown (empty, or a file) has its own message (#7, #10, #176).

### Passwords and forms

With no autofill service set in Android, a snackbar points to the setting: "To get your saved passwords, choose an autofill service" (#171).

### Addresses and history

`http` addresses open as `https` (#10). Coming back with Back, the reading view returns to where the person was in the article. If the site animates the passage between its pages (`@view-transition`), Back from the reading view skips the animation, which nobody would see and which would hold the page for 4 seconds; in the original page it stays (#460).

## Desktop extension (local Chrome experiment)

The extension for Chrome and Firefox has its own specification, with what differs from the app: [design/EXTENSION.md](EXTENSION.md).
