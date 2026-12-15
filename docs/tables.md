---
type: Reference
title: Tables in the reading view
description: The tables found on real pages, reduced to a sample page, and the rules checked on it in headless Chrome.
resource: ../test/tables.html
tags: [testing, tables, reading-view]
timestamp: 2026-12-15
---

# What it is

[`test/tables.html`](../test/tables.html) gathers tables found on real pages, each reduced to what matters. [`scripts/tables.mjs`](../scripts/tables.mjs) reads it with the app's extraction script, shows the article in the app's reading view (`dist/`) at the size of a phone (412×915) in headless Chrome, and checks a rule for each case. The design of tables is in [design/SPEC.md](../design/SPEC.md), section 2.6.

Layout needs a real browser: jsdom computes no widths or lines. The extraction rules also have tests in `test/browser.test.mjs`, which run in CI.

Not every table can be made readable: a table that is hard to read on the site stays hard to read in Prosa. The cases here are general ones, where a rule of Prosa's did not foresee something common.

# How to run it

```sh
npm run build
npm run tables
```

Each rule prints `ok` or `FAIL` with what went wrong; the exit code is 1 when one fails. Chrome's path can be set with `CHROME`, as for `npm run sites`.

# The cases

| Case | Where it was found | What Prosa does | Issue |
|------|--------------------|-----------------|-------|
| A number with spaces between thousands (`2 744 528`) wrapped in its column, read as two numbers | it.wikipedia.org, Comuni d'Italia per popolazione | A number in a `num` column never wraps | #290 |
| A table inside a header cell, to write it on two lines, got stripes and padding | arxiv.org HTML papers (Llama 2, Table 3) | A table inside a cell is not marked and has no padding, rules, stripes or scrolling of its own | #290 |
| Each cell's text in a paragraph, whose margin left every row half empty | docs.python.org (Sphinx), Built-in Types | The last element of a cell keeps no margin under it | #290 |
| A link to another site past the right edge of a table that scrolls: its hidden "(other site)" widened the whole page | developer.mozilla.org, `<input>` | The table is positioned, so what is positioned inside stays in it | #290 |
| Code laid out as a table of one row, line numbers in the first cell: two boxes, two scrollbars | Hugo blogs (andreabozzo.github.io); Pygments | The extraction keeps the code block alone | #290 |
| A table a few pixels wider than the screen flickered: frozen and narrowed, its first column made it fit, so it stopped scrolling and widened again, on every frame | paolovolterra.com | The first column's width limit holds whether the table scrolls or not | #362 |
| A plain table with a header and a column of numbers | Backblaze Drive Stats | Stays as it is: the control case | |

Pages checked and fine as they were (December 2026): NASA's Planetary Fact Sheet, GSMArena's phone specifications, the Federal Reserve's H.15. Left as they are, too much a matter of the source: Wikipedia's "v t e" links in a header, a column of live form fields that the cleaning empties (MDN), a page's button left as a link (the Federal Reserve).

# Adding a case

Reduce the real table to the fewest rows and cells that still show the problem, under a heading of its own in `test/tables.html`, and add its rule to `scripts/tables.mjs`; it must fail before the fix. Keep `id` and `class` names that Readability reads as a page's furniture (`header`, `footer`, `sidebar`...) out of the sample: it drops those elements before any rule of Prosa's runs.
