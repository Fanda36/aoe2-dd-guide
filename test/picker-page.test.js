const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'picker.html'), 'utf8');

test('picker.html loads the logic and the data', () => {
  assert.match(html, /<script[^>]+src=["']picker-logic\.js["']/);
  assert.match(html, /fetch\(\s*['"]picker-data\.json['"]/);
});

test('picker.html has the controls, the index link and the credit', () => {
  for (const id of ['ladder', 'elo', 'map', 'scope', 'myciv', 'sort', 'reliable']) {
    assert.match(html, new RegExp(`<(select|input|div)[^>]+id=["']${id}["']`), id);
  }
  assert.match(html, /name=["']ladder["'][^>]+value=["']1v1["']/);
  assert.match(html, /name=["']ladder["'][^>]+value=["']2v2["']/);
  assert.match(html, /href=["']index\.html["']/);
  assert.match(html, /aoe2companion/);
});

test('picker.html offers every sort the logic knows, with recommended first', () => {
  const sorts = [...html.matchAll(/<option value="([a-zA-Z]+)">/g)].map((m) => m[1]);
  assert.deepStrictEqual(sorts, ['recommended', 'winRate', 'games', 'rare', 'short', 'long']);
});

test('picker.html labels and explains the game-length buckets', () => {
  for (const label of ["'Short'", "'Mid'", "'Long'"]) assert.ok(html.includes(label), label);
  assert.match(html, /under 20 minutes, 20 to 35 minutes, and over 35 minutes/);
});

test('font sizes are readable', () => {
  for (const m of html.matchAll(/font-size:\s*([\d.]+)rem/g)) assert.ok(Number(m[1]) >= 0.8, m[0]);
});
