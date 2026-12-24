import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderArticle } from '../src/reader.ts';
import { spokenBlocks } from '../src/speech.ts';

/** The reading view as main.ts builds it, and what is read aloud of it (#358). */
function spoken(html, images) {
  const { document } = new JSDOM('<main><h1>Il titolo</h1><p class="meta">example.test · 1 min</p><article></article></main>').window;
  const main = document.querySelector('main');
  renderArticle(html, 'https://example.test/a', main.querySelector('article'), ' (altro sito)', images, undefined, ' (testo cancellato)');
  return spokenBlocks(main, 'Tabella', 'Codice');
}
const texts = (html, images) => spoken(html, images).map((block) => block.text);

test('the title and each paragraph once, without the line under the title', () => {
  assert.deepEqual(texts('<h2>Uno</h2><p>Due <b>tre</b>\n quattro.</p><h5>Cinque</h5>'), ['Il titolo', 'Uno', 'Due tre quattro.', 'Cinque']);
});

test('lists and quotations: every text once, also when it is not in a paragraph', () => {
  assert.deepEqual(texts('<ul><li><p>a uno</p></li><li>b due<ul><li>c tre</li></ul></li></ul><blockquote>Citazione<p>seconda</p>coda</blockquote><dl><dt>voce</dt><dd>senso</dd></dl>'),
    ['Il titolo', 'a uno', 'b due', 'c tre', 'Citazione', 'seconda', 'coda', 'voce', 'senso']);
});

test('an item with a list inside ends with its own words, not with the list', () => {
  const [, outer, inner] = spoken('<ul><li>Fuori <b>uno</b><ul><li>dentro</li></ul></li></ul>');
  assert.equal(outer.last.nodeValue, 'uno');
  assert.equal(inner.last.nodeValue, 'dentro');
});

test('a table and a block of code are one word each', () => {
  const blocks = spoken('<p>Prima.</p><table><tr><td><p>1</p></td><td>2</td></tr></table><pre><code>let x = 1</code></pre><p>Dopo.</p>');
  assert.deepEqual(blocks.map((block) => block.text), ['Il titolo', 'Prima.', 'Tabella', 'Codice', 'Dopo.']);
  assert.equal(blocks[2].element.tagName, 'TABLE');
});

test('note marks and the label of a link to another site are not read; that a text is struck through is', () => {
  assert.deepEqual(texts('<p>Il faro<sup><a href="#n1">[1]</a></sup> è <a href="https://other.test/">alto</a> 10<sup>2</sup> metri, <del>bianco</del>.</p>'),
    ['Il titolo', 'Il faro è alto 102 metri, bianco (testo cancellato).']);
});

test('the paragraphs are the same with images on or off', () => {
  const html = '<p>Prima.</p><figure><img src="https://example.test/f.jpg" alt="Faro"><figcaption>Il faro</figcaption></figure><p>Dopo.</p>';
  assert.deepEqual(texts(html), ['Il titolo', 'Prima.', 'Dopo.']);
  assert.deepEqual(texts(html, ['https://example.test/f.jpg']), texts(html));
});
