---
type: Reference
title: Related tools
description: Tools close to what Prosa does, used or only studied - what each is good at, and what Prosa took or may take from it.
tags: [extraction, formulas, reference]
timestamp: 2026-12-16
---

# Why

Other projects solve the same problems as Prosa. This page keeps what was learned from them, also when Prosa does not use them, so a later change can start from there. Code copied from one of them keeps its licence and its author's name.

Versions and behaviour as checked on 11 December 2026; htmlsift on 16 December 2026.

# Extraction of the article

| Tool | Licence | In Prosa | What to look at |
|---|---|---|---|
| [Readability](https://github.com/mozilla/readability), by Mozilla | Apache-2.0 | Used, with the patch in `patches/` | The scoring of the page's blocks. |
| [Defuddle](https://github.com/kepano/defuddle), by Steph Ango (kepano) | MIT | Not used, studied (0.19.13) | See below. |
| [Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper) | MIT | Not used, studied | A browser extension that saves pages as Markdown; it extracts them with Defuddle. |
| [ftr-site-config](https://github.com/fivefilters/ftr-site-config), by FiveFilters | - | Not used | Rules for single sites kept as data, one file per domain; used by Wallabag. See [Hard sites](hard-sites.md) for when Prosa might need such a format. |
| [htmlsift](https://github.com/koivualeksi/htmlsift), by Aleksi Koivu | Apache-2.0 | Not used, studied (0.4.0) | See below. |

**Defuddle**, where each idea is in its code (`src/`):

- `elements/footnotes.ts`: many shapes of footnotes, brought to one (#322).
- `defuddle.ts`, `flattenShadowRoots`: the text inside web components put in the copy of the page (#321).
- `defuddle.ts`, `parse`: new attempts with looser rules when little text is found (#323).
- `elements/math.base.ts`, `math.core.ts`, `math.full.ts`: formulas from MathJax, KaTeX and others, turned into MathML and LaTeX. It also covers pages where MathJax gives no MathML, which Prosa does not (#320).
- `elements/code.ts`, `callouts.ts`, `headings.ts`: code blocks, callouts and headings brought to one shape.
- `extractors/`: code written for single sites. Prosa does not do this: it fixes a behaviour, never a site.

One difference is on purpose. When the structured data of a page holds more text than the page shows, Defuddle can use that text. Prosa uses it only as a yardstick, to tell a preview from a whole article, and never shows it (finainews.com, [Hard sites](hard-sites.md)).

**htmlsift** is not rules but a learned model: a 43 MB ONNX classifier, in Python, that reads the page as lines and keeps or drops each one, looking at all of them together so that what repeats stands out as boilerplate. It is made to clean pages by the million for training language models, not for reading, and its model is too heavy for the WebView. What it brings:

- Its own scores ([blog post](https://koivualeksi.github.io/blog/htmlsift-pipelines/), December 2026, not checked by Prosa): on DAnIEL, 1,689 news pages in 5 languages, Readability scores best (0.8904 ROUGE-L, htmlsift 0.8576). On news, which is what Prosa reads, Readability is still the right base. On mixed pages (products, forums, docs: WebMainBench, WCXB) the learned extractors do much better.
- Those benchmarks, with saved HTML and the expected text, could score Prosa's extraction on the same pages every time (#367).
- Repetition as a sign of boilerplate: a block whose text appears more than once in the page is likely not the article. A behaviour, not a site; to try only when a real page needs it.
- `drop_title`, the page's title left out of the text: Prosa already does it (`dropTitleHeadings` in `src/reader.ts`).

# Formulas

Prosa shows the page's own MathML, drawn by the WebView, in STIX Two Math (#320). These were considered:

| Tool | Licence | Starts from | Why not |
|---|---|---|---|
| [KaTeX](https://github.com/KaTeX/KaTeX) | MIT | LaTeX | Many pages give MathML and no LaTeX. |
| [Temml](https://github.com/ronkok/Temml) | MIT | LaTeX, and gives MathML | The same. It is the lightest way to show formulas written as plain LaTeX in a page, if that is ever needed. |
| [MathJax](https://github.com/mathjax/MathJax) | Apache-2.0 | LaTeX, MathML, AsciiMath | About 280 KB of compressed script, plus its fonts, for what the WebView already does. |
| [mathml-to-latex](https://github.com/asnunes/mathml-to-latex) | MIT | MathML, and gives LaTeX | Not needed to show formulas. It could give LaTeX in Save as Markdown when the page has only MathML, as on Wikipedia. |
