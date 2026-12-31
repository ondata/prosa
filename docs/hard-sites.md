---
type: Reference
title: Hard sites
description: Pages that once fooled the reading view, checked live in headless Chrome.
resource: ../test/sites.json
tags: [testing, extraction, consent, paywall]
timestamp: 2026-12-31
---

# What it is

[`test/sites.json`](../test/sites.json) lists pages that once fooled Prosa, with what Prosa should do with each and why. [`scripts/sites.mjs`](../scripts/sites.mjs) opens each one in headless Chrome with an Android user agent, runs the app's own extraction script on it and compares. It loads six pages at once, each in its own tab with its own cookies (`TABS=1` for one at a time), and reads each as soon as its text stops changing. When the answer is not the expected one it asks again, until eight seconds from the load: some consent walls come late. More tabs need more memory: with 2 GB free, ten gave wrong results.

Only permalinks are kept, never copies of the articles.

# Fixes are general, not per site

A hard site is fixed by recognising the *behaviour* that fooled Prosa, so the fix holds for every site that behaves the same way: a check page that reloads itself (hdblog, issue #1), a consent banner with more text than the article (repubblica), the WebView reporting a page as finished before its document is there (kdnuggets, issue #51). The site goes into `test/sites.json`, checked live; the page's shape goes into a test in [`test/browser.test.mjs`](../test/browser.test.mjs), a small copy built in the test with no network (kdnuggets, ilfattoquotidiano, startupitalia, artribune, ilsole24ore are there); the fix goes into the shared code. The only lists of known names are in `src/reader.ts`: `CONSENT_SELECTOR`, the consent managers' boxes, and `AUDIO_PLAYER_SELECTOR`, the text-to-speech players that sites put inside the article (BeyondWords on foxnews.com, issue #55). Both are vendors' widgets, found on many sites, not rules for one site.

No per-site rules for now: they break when the site changes and do not help the next site with the same problem. If a case ever needs one (an article selector, an element to drop), it becomes declarative data in a folder of its own, one file per domain, not code: [`ftr-site-config`](https://github.com/fivefilters/ftr-site-config) (FiveFilters, used by Wallabag) is a tested format to start from. That folder is decided when the first such case arrives.

# Behaviours recognised

Each rule below works on Prosa's copy of the page, before Readability, or on the result; the issue tells the case that showed it.

| Behaviour | What Prosa does | Issue |
|-----------|-----------------|-------|
| A check page reloads itself with the article | Waits for the reload | #1 |
| The WebView says the page finished before its document is there | Waits for the document; if the extraction answers "loading", asks again after 500 ms | #51, #72 |
| A consent manager's box offers to subscribe and not to continue without accepting | A wall: the original page, where the person answers | #5 |
| …but it also offers to continue without accepting | Not a wall: the article is read | #5 |
| A consent box drawn inside a frame, with readable choices | Not a wall: the article is read | #67 |
| A consent wall added after the page has loaded (Sourcepoint), while the reading view shows the article | Checked once a second for 10 s; if one appears, the original page, to answer it | |
| A consent wall waiting for an answer on the original page | Checked once a second for 2 minutes; once it goes away, the page is read again | #17 |
| The page declares itself for subscribers and shows fewer than 400 words | A preview: the original page, with a message | #67 |
| …but it says which part is for subscribers (`hasPart` with a `cssSelector`), shows that part, and the text covers 90% of its declared `articleBody` | A whole short article: the reading view (ilfattoquotidiano.it) | #99 |
| The page declares itself for subscribers, names the subscribers' part with a `cssSelector`, and that part is missing, empty or hidden | A preview, however many words (lemonde.fr, 439): the original page, with a message | #237 |
| …but the text has at least 400 words and covers 90% of the `articleBody` declared with that part (not another article's) | A whole article: the reading view (gazzetta.it, 1,081 words for 1,017 declared) | #315 |
| The page declares itself for subscribers, names no part of its own, and shows a box with the class `paywall`, unless the box holds the end of the text and at least 100 words: then it is the subscribers' part, shown, not the offer | A preview, however many words (Substack, up to 3,303; ilfoglio.it, which folds the text to no height behind the box): the original page, with a message | #466 |
| The page does not declare itself for subscribers, but shows fewer than 400 words, less than half of its declared `articleBody`, which begins the same way and whose end is nowhere on the page | A preview (finainews.com, 61 words for 606 declared): the original page, with a message. The declared text is never shown | |
| …but the article with that `articleBody` declares itself free (`isAccessibleForFree: true`): the site adds the rest when a button is pressed (inc.com) | Still the original page, but the message says that only the start is shown, and to tap the book again after pressing the button. Prosa does not press it. Not in `test/sites.json`: the site answers headless Chrome with a bot check | #465 |
| A consent wall, accept or subscribe, made by the publisher itself (`.privacy-cp-wall`, gazzetta.it) | A consent wall like the others: the original page until the person answers, then the reading view | #315 |
| HubSpot's cookie banner (`#hs-eu-cookie-confirmation`), longer than the text on the page (finainews.com) | Left out, like the other consent managers' | |
| Text the page hides (`display: none`, `visibility: hidden`) | Left out: offers withdrawn after consent, the later steps of a quiz | #75 |
| …but the hidden block comes right after its heading (Wikipedia's collapsed sections on phones) | Read | #97 |
| …and a hidden heading right after the title (a copy of the standfirst for large screens) | Left out | #146 |
| …and a class with `hidden` in its name, on a block the page shows (Tailwind's `overflow-hidden` on a note box, claude.com) | Read: the name is removed before Readability, which drops such blocks as hidden; it stays on text the page clips to a pixel or moves off screen, for screen readers only | #326 |
| …and a box fixed off the screen, which scrolling never brings in: a message that slides in when needed ("Link copied to clipboard", collider.com) | Left out, also right after a heading | #456 |
| A line before the text that is only a `time` with the instant of the publication date, already under the title (cbr.com) | Left out; another date, such as an update, stays | #458 |
| A block of up to 30 characters before the text whose `title` repeats it: the label of a control that is not a button ("Follow", cbr.com) | Left out | #458 |
| Collapsed sections (`hidden="until-found"`) | Read: find in page opens them | #77 |
| …and the MathML of a formula, hidden next to the drawn one (MathJax, KaTeX, Wikipedia) | Read, in place of the drawn one: `formulas.ts` takes it out of its box | #320 |
| …and a note, hidden in a paragraph right after its marker (a short number, or the label of a toggle): what-if.xkcd.com, Tufte CSS side notes | Read, at the end of the text, each after its marker; not added if the article already shows its text | #322 |
| A table whose cells hold only formulas and their numbers (arxiv.org) | Shown without the look of a data table | #320 |
| A block of 200+ characters, 90% of it inside links | Left out: other stories' cards, menus | #69 |
| …but the links lead to the page's own sections (`#anchor`) | Read: the article's table of contents (simonwillison.net) | #396 |
| `nav` and `[role="navigation"]`, however short | Left out | #80 |
| An in-page link whose target holds the `h1` ("skip to content") | Left out | #80 |
| A paragraph of 140+ characters | Its class is removed, whatever it is: ad scripts give the paragraph before an ad a class with `-ad-`, and Readability would drop it as an ad | #81 |
| An `h1` equal to the page's title, or to its start before a separator | Left out: the reading view shows the title above the text | #85 |
| A short phrase next to the title, text-to-speech players | Left out | #56, #55 |
| The structured data cuts the title, and an `h1` begins with it and goes on, as the tab title or `og:title` does | The whole title, from the `h1` (startupitalia.eu) | #140 |
| The title has a colon, and Readability keeps only what follows it; an `h1` has the whole title, as the tab title or `og:title` does | The whole title, from the `h1` (cartographicperspectives.org). When the `h1` is only the part after the colon, what comes before is the site's name and stays out | #431 |
| The structured data escapes the title twice (`&quot;`) | Decoded | #68 |
| The structured data escapes the title twice as JSON (`\"`) | Without the backslashes (tuttosport.com) | #420 |
| The author's name, university and email on lines of their own, split by `<br>` or in blocks with no space between them (cartographicperspectives.org) | A space where each line ends, before Readability makes one line of them | #434 |
| A paragraph of 60+ characters right under the `h1`, set apart from the body | Put back in front of the text (artribune.com) | #143 |
| A short line (200 characters or fewer, not a heading, not in a list) that begins with the title and goes on: a label, the linked title, what the subject is | What follows the title (20+ characters) put back in front of the text, when Readability leaves it out for its links (simonwillison.net's release posts) | #398 |
| A block whose class or id says `comment`, though the post itself is a comment | Left out, by Readability, which takes it for readers' comments: a known limit (simonwillison.net's comment posts lose "My comment on … — Hacker News") | #398 |
| The page declares itself an article (`og:type`, or an Article or BlogPosting type in JSON-LD) but its text is not in paragraphs | Tried as an article (eurosport.it) | #89 |
| 30 or more `h2`/`h3` headings that link to other pages | A list of articles (a home page): not tried, the original page | #210 |
| …but the page declares itself an article (`og:type`, or an Article or BlogPosting type in JSON-LD): the headings are related stories around it | Tried as an article (neowin.net, 43 such headings) | #235 |
| Fewer linked headings, but what Readability takes shows that the page is a collection (geodati.gov.it, ten news items, one shown). Any of: JSON-LD gives the page itself the type CollectionPage and no Article or BlogPosting; the headings in the text lead to other pages, as many as a third of the headings, with under 2,000 characters of text for each page (a box's heading and the title in it that lead to the same story count once: tg24.sky.it, #421), and JSON-LD does not say it is an article (a short article with one "read also" card: palermotoday.it, #418); the text is under 900 characters and a quarter of what the page shows, consent banners and menus aside, and JSON-LD does not say it is an article | The original page. A list whose headings Readability drops, leaving long summaries, still opens in the reading view: a known limit | #404 |
| Five or more blocks one after the other, each with a link to a page of its own on this site and none with a heading that leads nowhere, that hold at least half of what Readability takes (search results on geodati.gov.it, whose titles are not headings) | Search results or a catalogue: the original page | #407 |
| A visible text field holds the same text, with at least one letter, as a parameter of the page's address (`?q=`), as on the results pages of search engines (duckduckgo.com, search.brave.com), even when the page declares itself an article | Search results: not tried, the original page. An article that keeps the search that led to it both in its address and in its search field stays the original page too: a known limit | #452 |
| The page itself does not scroll, only its panes, and it shows a `toolbar` or a `tree` (ARIA roles), as a webmail does | A web application: the original page | #407 |
| A customizable `<select>`: the browser fills its `<selectedcontent>` with the chosen option, and a copy of the page has it empty (nd.edu) | What is inside it is left out when the page and its copy are matched element by element: before, hidden text and names were looked up at the wrong place, and the extraction could stop | #413 |
| Long paragraphs in a closed `<dialog>`, as the help of a form (macchinazero.com's page to submit a story) | Not counted when deciding whether to try the page: the original page, unless the text it shows is enough | #412 |
| Long paragraphs in a closed `<details>`, as the sources and limits of a map (dovevannoinostrisoldi.com) | Not counted either when deciding whether to try the page; in an article that opens, the panel's text is read | #428 |
| The site's root address (path `/`, no query), even when the page declares itself an article | A home page: not tried, the original page (rivista.nessundogma.it, `og:type` article) | #261 |
| The page requires Trusted Types and allows no policy, so a string assigned to `innerHTML` throws (lemonde.fr) | Readability, patched in `patches/`, restores the page from a copy of its nodes and leaves `<noscript>` images alone; proposed upstream as mozilla/readability#1046 | #200 |
| The page declares itself for subscribers and adds the article's text seconds after reporting itself loaded (wsj.com) | First taken for a preview; tapping the grey book extracts again from the loaded page and opens the reading view | #206 |
| An AMP page (`amp` or `⚡` on `<html>`) whose `rel="canonical"` names another page: often only the start of the article (larena.it, 329 characters) | In reading mode, the regular page is loaded and read; coming back to the AMP page, with Back or because the regular page sends back to it (marktechpost.com on a phone), the AMP page is read itself | #283 |
| A page that is not an article, with one frame of a page at the same site and under 300 characters of its own, as Open Journal Systems shows a journal's HTML (cartographicperspectives.org) | In reading mode, the framed page is loaded and read, if it may be an article, as for AMP; coming back, the framing page is shown as it is. The desktop extension reads the framed document in place, without loading it | #422, #430 |
| A data table with cells of 25 characters or more: Readability scores them like paragraphs and takes a row, or the table's body, for the article, without the `<table>` around it, so only loose text was left (browser.geekbench.com, about 400 rows) | Readability, patched in `patches/`, puts the whole table in place of a row or a table body chosen as the article; proposed upstream in mozilla/readability#1048 | #288 |
| Several articles on a page, only one with a heading equal to the page's title: the next one of a magazine added under the one asked for (theitalianreview.com) | That one is read, the others are left out | #347 |
| …the articles are not `<article>` elements but blocks of the same tag that share a class, each with an `h1` of its own: an endless scroll's next article (mondosanita.it) | The same: the block whose `h1` is the page's title is read. The sections of one article, with `h2` and `h3`, all stay | #419 |
| …but a heading equal to the page's title is outside every article: the article sits under it, and a card in a list of stories repeats the title (tomshw.it) | None is left out: Readability chooses | #356 |

# Lists and articles

The rule of #404 was measured on 18 December 2026 on about 350 live pages of some 160 sites, lists and single articles, in three groups. On the third group, 150 pages of sites not used to write the rule, four decision models judged from the address, title, headings and opening paragraphs whether a page is one article; a page counts when all four agree. Pages that are not one article and open in the reading view: 30 before, 17 after. Articles that open in it: 67 before, 67 after. The two character limits were settled after seeing that group, so expect slightly worse on other sites. The models are only a check: Prosa does not use them.

The two rules of #407 were written on the pages of those groups that still opened in the reading view: 11 of 33 lists more stay the original page, and none of some 145 articles is lost. Then they were measured once on 106 pages of other sites, at phone and at desktop size: 54 articles opened in the reading view before and 54 after (53 and 53 at desktop size), 9 lists before and 6 after. The web applications among the pages are few, and none is a webmail: that rule comes from the roles counted in one, which none of the articles shows.

# Schema

| Field    | Meaning |
|----------|---------|
| `url`    | The page. |
| `expect` | `reader` (the article is shown in reading view), `not-article`, `consent-wall` (an "accept or subscribe" choice the person must make on the original page), `paywall` or `canonical` (an AMP page, or a page that frames its article: Prosa reads the other page instead). |
| `why`    | What made the page hard, with the issue if there is one. |

# Examples

```bash
npm run build   # also builds the extraction script the check injects
npm run sites
```

Each line says `ok` or `FAIL`, the expected and the actual result, and the page.

# Limits

- Live sites change, and some block robots: run it by hand, not in CI. wsj.com answers headless Chrome and curl with a bot check (DataDome), so it is not in `test/sites.json`; nor is zeit.de, which answers with a "request blocked" page since December 2026 (#211).
- Headless Chrome starts with a fresh profile and no consent given, so it meets consent banners that a phone may no longer show. A `FAIL` here is a lead to check on a phone, not a verdict.
