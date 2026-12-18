import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { renderArticle } from '../src/reader.ts';
import { selectedMarkdown } from '../src/selection.ts';

const URL = 'https://example.test/faro';
// The reading view's own document, with the article drawn as main.ts does.
const { window } = new JSDOM('<main><article></article></main>', { url: 'http://tauri.localhost/' });
const { document } = window;
const article = document.querySelector('article');
renderArticle(`<h2>Il faro</h2><p id="a">Un faro guida le <strong>navi in porto</strong>, dice <a href="https://altro.example/x">la guida</a>.<a href="#nota">[1]</a></p>
  <p id="b">La sua luce si vede da lontano.</p><ul><li>torre</li><li>lanterna</li><li>lente</li></ul>
  <pre><code>accendi()\nruota()</code></pre><table><tr><td>Altezza</td><td>77 m</td></tr><tr><td>Anno</td><td>1543</td></tr></table>
  <blockquote><p>Chi naviga guarda la luce.</p><p>Chi resta la accende.</p></blockquote><p id="nota">Nota.</p>`, URL, article, 'altro sito');

const find = (text) => {
  const walker = document.createTreeWalker(article, 4);
  while (walker.nextNode()) if (walker.currentNode.data.includes(text)) return [walker.currentNode, walker.currentNode.data.indexOf(text)];
  throw Error(text);
};
function select(from, to = from) {
  const [start, at] = find(from);
  const [end, until] = find(to);
  document.getSelection().setBaseAndExtent(start, at, end, until + to.length);
  return selectedMarkdown(document.getSelection(), URL);
}

test('nothing selected gives nothing to copy', () => {
  document.getSelection().removeAllRanges();
  assert.equal(selectedMarkdown(document.getSelection(), URL), null);
});

test('a selection keeps headings, emphasis and links, without what the reading view adds', () => {
  assert.equal(select('Il faro', 'La sua luce'),
    '## Il faro\n\nUn faro guida le **navi in porto**, dice [la guida](https://altro.example/x).\\[1\\]\n\nLa sua luce');
});

test('words inside one element keep its link or emphasis, not its heading or bullet', () => {
  assert.equal(select('porto'), '**porto**');
  assert.equal(select('la guid'), '[la guid](https://altro.example/x)');
  assert.equal(select('faro'), 'faro');
  assert.equal(select('lanterna'), 'lanterna');
});

test('a passage inside a quotation stays a quotation', () => {
  assert.equal(select('Chi naviga guarda la luce.'), '> Chi naviga guarda la luce.');
  assert.equal(select('Chi naviga', 'la accende.'), '> Chi naviga guarda la luce.\n> \n> Chi resta la accende.');
});

test('several list items, lines of code and table rows keep their shape', () => {
  assert.match(select('lanterna', 'lente'), /^-\s+lanterna\n-\s+lente$/);
  assert.equal(select('accendi()\nruota()'), '```\naccendi()\nruota()\n```');
  assert.match(select('Altezza', '1543'), /^Altezza\s+77 m\s+Anno\s+1543$/);
});
