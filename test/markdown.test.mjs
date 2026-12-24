import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toMarkdown } from '../src/markdown.ts';

test('the article becomes Markdown with headings, lists and links, without pictures', () => {
  const md = toMarkdown('<h2>Il porto</h2><p>Testo con un <a href="https://example.test/a">link</a>.</p><ul><li>uno</li><li>due</li></ul><p><img src="https://example.test/p.jpg" alt="foto"></p>');
  assert.match(md, /^## Il porto/m);
  assert.match(md, /\[link\]\(https:\/\/example\.test\/a\)/);
  assert.match(md, /^-\s+uno$/m);
  assert.doesNotMatch(md, /p\.jpg|!\[/);
});

test('captions of images go with the images; captions of tables and code stay (issue #190)', () => {
  const md = toMarkdown(`<figure><img src="https://example.test/faro.jpg" alt=""><figcaption>Il Faro di Punta Imperatore</figcaption></figure>
    <figure><table><tr><td>1</td></tr></table><figcaption>Tabella dei fari</figcaption></figure>
    <figure><pre><code>x = 1</code></pre><figcaption>Codice di esempio</figcaption></figure><p>testo</p>`);
  assert.doesNotMatch(md, /Punta Imperatore/);
  assert.match(md, /Tabella dei fari/);
  assert.match(md, /Codice di esempio/);
});

test('a formula becomes TeX between dollars, or stays MathML when the page gives no TeX (issue #320)', () => {
  const md = toMarkdown('<p>Vale <math data-tex="x^2"><msup><mi>x</mi><mn>2</mn></msup></math> sempre.</p><math display="block" data-tex="a_1 = b"><mi>a</mi></math><p>E <math alttext="y squared"><msup><mi>y</mi><mn>2</mn></msup></math>.</p>');
  assert.match(md, /Vale \$x\^2\$ sempre/);
  assert.match(md, /\n\n\$\$\na_1 = b\n\$\$\n\n/);
  assert.match(md, /E <math alttext="y squared"><msup><mi>y<\/mi><mn>2<\/mn><\/msup><\/math>\./);
});

test('a link to a place in the page keeps only its text, as a note number (issue #336)', () => {
  const md = toMarkdown('<p>Prose<a href="#cite_note-3">[3]</a> and <a href="https://example.test/a">a link</a>.</p>');
  assert.match(md, /Prose\\\[3\\\] and \[a link\]\(https:\/\/example\.test\/a\)/);
  const full = toMarkdown('<p>Prose<a href="https://example.test/prose#cite_note-4">[4]</a>, <a href="https://example.test/other#x">other</a>.</p>', 'https://example.test/prose');
  assert.match(full, /Prose\\\[4\\\], \[other\]\(https:\/\/example\.test\/other#x\)/, 'the article\'s own address with a place counts too');
});

test('struck text and quotations keep their marks (issue #440)', () => {
  const md = toMarkdown('<p>Di <del>trenta</del> <ins>sessanta</ins> giorni, <s>30</s> <strike>20</strike> euro. Disse <q>vengo <q>forse</q> domani</q>, il "<q>paradosso</q>".</p>');
  assert.equal(md, 'Di ~~trenta~~ sessanta giorni, ~~30~~ ~~20~~ euro. Disse “vengo ‘forse’ domani”, il "paradosso".');
  assert.equal(toMarkdown('<del><p>Primo <s>paragrafo</s>.</p><p>Secondo.</p></del>'), '~~Primo paragrafo.~~\n\n~~Secondo.~~');
});
