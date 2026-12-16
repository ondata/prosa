---
type: Reference
title: Future ideas
description: Ideas that fit Prosa and could be done, kept for later - what each is, why not now, and what would bring it back.
tags: [ideas, roadmap, scope]
timestamp: 2026-12-16
---

# Why

Prosa has one goal: reading the web as it is published, calmly. Some ideas fit that goal and could be done, but would cost more than they give today: in code to keep, in special cases, in work on the guide and the tests. They wait here instead of being lost in a closed issue. Each one says what it is, why not now, and what would bring it back.

To propose a new idea, [start a discussion](https://github.com/ondata/prosa/discussions/categories/ideas).

# Ideas

## Open a saved HTML file from another app

**What.** Open an HTML file kept on the phone, such as an article saved for reading offline, from the file manager's "Open with", and read it in Prosa's reading view. Markdown and plain text would reach Prosa as HTML, converted with pandoc. Proposed in [discussion #366](https://github.com/ondata/prosa/discussions/366).

**What we found.** The reading view already works on saved HTML: a page saved from a browser is read as the live page is, and a pandoc file is read once its head declares `<meta property="og:type" content="article">`. The way in would be safe: Prosa would read the file itself and serve it to the page at an address of its own, so the page reaches neither the phone's files nor anything a web page cannot reach. Details: [Open a saved HTML file from another app](https://github.com/ondata/prosa/issues/370) and the [research](https://github.com/ondata/prosa/blob/research/local-file-intents/research/local-file-intents.md).

**Why not now** (December 2026).

- Everything in Prosa that shows, keeps or hands on a page's address would need a case of its own: the address bar, History, the choices per site, Share, Copy link, Open in another browser, Save as Markdown. About a dozen places, and every later feature that touches the address would have to ask "and for a file?".
- MHTML, the format Chrome on Android uses to save pages offline, could not be shown that safe way: the most common saved pages would stay out anyway.
- One request so far.

**What would bring it back.**

- More people ask for the same thing.
- Prosa keeps working well, and the rest is stable.
- A way is found that adds no special case to the browser, for example a separate screen that shows only the reading view of the file.

The decision: [Is opening a Local file worth what it costs Prosa?](https://github.com/ondata/prosa/issues/378), in [Map: open a saved HTML file from another app](https://github.com/ondata/prosa/issues/371).
