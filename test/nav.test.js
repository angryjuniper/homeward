import assert from 'node:assert/strict';
import test from 'node:test';
import { COLUMNS, move } from '../tv/nav.js';

const counts = { home: 8, library: 15 };
const home = (index) => ({ page: 'home', index });
const library = (index) => ({ page: 'library', index });

test('left and right stop at the ends of a row', () => {
  assert.deepEqual(move(home(0), 'left', counts), home(0));
  assert.deepEqual(move(home(0), 'right', counts), home(1));
  assert.deepEqual(move(home(3), 'right', counts), home(3));
  assert.deepEqual(move(home(4), 'left', counts), home(4));
});

test('up and down keep the column', () => {
  assert.deepEqual(move(home(2), 'down', counts), home(6));
  assert.deepEqual(move(home(6), 'up', counts), home(2));
  assert.deepEqual(move(home(2), 'up', counts), home(2));
});

test('down from the last home row opens the library, and up returns', () => {
  assert.deepEqual(move(home(4), 'down', counts), library(0));
  assert.deepEqual(move(home(7), 'down', counts), library(4));
  assert.deepEqual(move(library(0), 'up', counts), home(4));
  assert.deepEqual(move(library(4), 'up', counts), home(7));
  assert.deepEqual(move(library(14), 'down', counts), library(14));
});

test('a short last row sends focus to its last tile', () => {
  assert.deepEqual(move(home(3), 'down', { home: 6, library: 0 }), home(5));
  assert.deepEqual(move(home(5), 'right', { home: 6, library: 0 }), home(5));
  assert.deepEqual(move(library(4), 'up', { home: 6, library: 5 }), home(5));
});

test('without a library, down from the last row stays put', () => {
  assert.deepEqual(move(home(5), 'down', { home: 8, library: 0 }), home(5));
});

test('focus always lands on a real tile, and every tile can be reached', () => {
  for (let h = 1; h <= 13; h++) {
    for (let l = 0; l <= 17; l++) {
      const sizes = { home: h, library: l };
      const seen = new Set(['home0']);
      const queue = [home(0)];
      while (queue.length) {
        const from = queue.pop();
        for (const direction of ['left', 'right', 'up', 'down']) {
          const to = move(from, direction, sizes);
          assert.ok(to.index >= 0 && to.index < sizes[to.page], `${JSON.stringify({ from, direction, sizes })}`);
          if (!seen.has(to.page + to.index)) queue.push(to);
          seen.add(to.page + to.index);
        }
      }
      assert.equal(seen.size, h + l, `unreachable tile with ${JSON.stringify(sizes)}`);
    }
  }
  assert.deepEqual(COLUMNS, { home: 4, library: 5 });
});
