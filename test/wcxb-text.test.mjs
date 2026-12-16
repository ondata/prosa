import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { blockText } from '../scripts/wcxb-text.mjs';

const parser = new new JSDOM('').window.DOMParser();

test('benchmark text: a block that starts inside another one\'s text is a line of its own', () => {
  assert.equal(blockText('<div>First<section>Second</section>Third</div>', parser), 'First\nSecond\nThird');
});

test('benchmark text: inline elements stay in their line, spaces are collapsed', () => {
  assert.equal(blockText('<p>One <b>bold</b>\n  word</p><ul><li>a</li><li>b</li></ul>', parser), 'One bold word\na\nb');
});
