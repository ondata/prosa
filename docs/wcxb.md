---
type: Playbook
title: WCXB benchmark
description: Score Prosa's extraction on WCXB, 2,008 saved pages with the expected text, against plain Readability - how to run it, and the first results.
resource: ../scripts/wcxb.mjs
tags: [testing, extraction, benchmark]
timestamp: 2026-12-16
---

# Why

The [hard sites](hard-sites.md) say whether a page that once fooled Prosa is read. They do not say how Prosa does on pages nobody picked. WCXB [1], the Web Content Extraction Benchmark, has 2,008 pages from 1,613 sites, saved as HTML with the text a reader should get, in seven types: `article`, `forum`, `product`, `collection`, `listing`, `documentation`, `service`. Scored on it, a change to the extraction can be judged on many pages at once, and against plain Readability (#224).

# When to use it

As a check before and after a change to the extraction, next to `npm run sites`, not as a score to raise. Compare the pages whose F1 moves by more than 0.05 in each direction, and how articles do; on articles Prosa is already level with plain Readability, and most of the pages where it scores lower are shops and home pages, where the reading view should not open.

It measures what does not depend on the page's styles: joining split text, link blocks, the decision on what is an article. It cannot measure what does (hidden text, "hidden" class names, text moved off screen), because the pages come without their CSS (see Limits). For those, use the live pages of `test/sites.json` with `scripts/compare.mjs`.

Other benchmarks share the limit: DAnIEL, which another extractor scores on, has HTML only too (2,089 news pages from 2011) [2].

# Method

[`scripts/wcxb.mjs`](../scripts/wcxb.mjs) loads each saved page in headless Chrome at phone size, at the page's own address, with the page's scripts off and every other request refused: the benchmark is static HTML. For each page it records whether Prosa opens the reading view, and the text of three extractions, one line per block:

- `results-prosa.json`: the reading view, empty when Prosa shows the original page;
- `results-prosaText.json`: Prosa's `extractArticle` on every page, whatever the decision;
- `results-readability.json`: plain Readability 0.6.0, without Prosa's patch, on every page.

`decisions.json` holds the decision and the page type. The script prints, for each type, how many pages open in the reading view. It builds `extract.js` and `reader.ts` from `src/` itself, so it measures the code checked out, not the `extract.js` last built for the app.

```bash
git clone --depth 1 https://github.com/Murrough-Foley/web-content-extraction-benchmark tmp/wcxb
mkdir -p tmp/readability-plain && (cd tmp/readability-plain && npm pack @mozilla/readability@0.6.0 && tar xzf mozilla-readability-0.6.0.tgz)

node scripts/wcxb.mjs dev          # 1,497 pages, about five minutes; add a number to run only the first pages
uv run --no-project python -I -X utf8 tmp/wcxb/evaluate.py --split dev --results tmp/wcxb-out/dev/results-prosaText.json --per-type
```

`tmp/` is ignored by git: the dataset (CC-BY 4.0, 194 MB) and the results stay out of the repository. `evaluate.py` comes with the dataset and only reads files; `-X utf8` because it opens them without an encoding, which fails on Windows. It scores word precision, recall and F1, and the share of the `with` snippets found and of the `without` (boilerplate) snippets left in. Work on `dev`; run `test` only to confirm, once.

# Results

First run, 16 December 2026, on `main` at 3fb91c3, measured again after the review of #381 fixed how blocks are split into lines (#224 has the details and the causes).

Text, F1 on `dev`:

| Type | Pages | Reading view (empty if not opened) | `extractArticle` | Plain Readability |
|---|---|---|---|---|
| article | 793 | 0.923 | 0.931 | 0.929 |
| documentation | 91 | 0.895 | 0.912 | 0.912 |
| service | 165 | 0.527 | 0.748 | 0.724 |
| product | 119 | 0.453 | 0.491 | 0.479 |
| forum | 113 | 0.437 | 0.476 | 0.474 |
| collection | 117 | 0.353 | 0.527 | 0.510 |
| listing | 99 | 0.303 | 0.485 | 0.524 |
| all | 1,497 | 0.718 | 0.779 | 0.776 |

Boilerplate left in (`without` snippets): Prosa 6.6%, plain Readability 7.3%.

On `test`, run once to confirm (511 pages; 139 of them are also in `dev`, see Limits), F1 `extractArticle` against plain Readability: articles 0.940 and 0.938, all pages 0.834 and 0.836; boilerplate left in 8.3% and 9.6%.

The benchmark's own baseline gives Readability 0.825 on `dev` articles; here it scores 0.929. The baseline does not say which implementation it ran or how; here Readability runs in Chrome on the rendered page, which is not checked as the reason.

Decision on `dev`: 781 of 793 articles open in the reading view (98%); so do 478 of 704 other pages, 367 of them through the long-paragraphs check alone.

# Limits

- **Static HTML.** On the phone Prosa reads the page after its scripts have run. Text added or shown by scripts is missing here, and sections the scripts would open stay hidden. Of the 12 pages that lose the most to hidden text, half do not hide that text on the live page.
- **No external CSS.** 1,431 of the 1,497 `dev` pages (96%) load their styles from files the dataset does not have, and the script refuses those requests: Chrome computes the styles from the CSS inside the HTML alone. Every step that depends on styles (hidden text, "hidden" class names, text moved off screen) runs on pages without their CSS, so the benchmark does not measure those steps.
- **Test overlaps dev.** 139 pages, 27% of `test`, are also in `dev`, with identical HTML; 17 of them have a different expected text in each split. `test` is not an independent check. Reported upstream: [WCXB issue #3](https://github.com/Murrough-Foley/web-content-extraction-benchmark/issues/3).
- **Language, only for walls.** How a page is built does not depend on its language, and neither does the extraction. Recognising a consent wall and a subscriber preview does: Prosa looks for phrases in five languages ("continue without accepting", "subscri" and the like) and counts words by spaces. Almost all pages here are in English, so only the English phrases are checked.
- **The metric.** Word F1 ignores order and structure: it measures what text is kept, not how it reads.
- **Page types.** The decision is scored against the benchmark's type; a forum thread or a product description in the reading view is not always a mistake for a reader.
- **Ground truth.** A few pages have an empty expected text, and a few addresses do not load (5 on `dev`).

All the defects found so far, with what was checked: [#386](https://github.com/ondata/prosa/issues/386).

# Citations

1. *WCXB: A Multi-Type Web Content Extraction Benchmark*, arXiv, 2026. https://doi.org/10.48550/arxiv.2605.21097. Dataset and `evaluate.py`: https://github.com/Murrough-Foley/web-content-extraction-benchmark
2. DAnIEL corpus, version 2.1: pages, and the language of each (`doc_lg.json`). https://github.com/rundimeco/waddle/tree/master/corpora/Corpus_daniel_v2.1
