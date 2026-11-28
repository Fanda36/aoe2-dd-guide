const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');

test('loads exactly the three local scripts', () => {
  const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(srcs, ['profiles-data.js', 'matchup.js', 'ui.js']);
  assert.ok(!html.includes('civs-data'));
});

test('font sizes are readable', () => {
  for (const m of html.matchAll(/font-size:\s*([\d.]+)(rem|px|em)/g)) {
    const rem = m[2] === 'px' ? m[1] / 16 : Number(m[1]);
    assert.ok(rem >= 0.8, m[0]);
  }
  assert.match(html, /body\s*{[^}]*font-size:\s*(1(\.\d+)?rem|1[6-9]px|[2-9]\d px)/);
});

test('pickers are text inputs, not select or datalist', () => {
  assert.ok(!/<select|<datalist/.test(html));
  assert.match(html, /<input[^>]*autofocus/);
});

test('has empty state, missing-data message and dated footer', () => {
  assert.match(html, /pick your civ first/i);
  assert.match(html, /typeof PROFILES\s*===?\s*'undefined'|typeof PROFILES\s*!==?\s*'undefined'/);
  assert.match(html, /PROFILES\.meta\.date/);
});

test('README describes the new tool', () => {
  assert.match(readme, /npm run fetch/);
  assert.match(readme, /npm run build/);
  assert.match(readme, /npm run check/);
  assert.ok(!/difficulty|timing window|strategy summar/i.test(readme));
  assert.ok(!/civs-data|generate-matchups|extract-land-units/.test(readme));
});

test('delta line is hidden only on phones; a wide card switches to two columns with a units table', () => {
  const narrow = html.match(/@media \(max-width: 480px\) {[\s\S]*?\n    }\n/)[0];
  assert.match(narrow, /\.delta\s*{\s*display:\s*none/);
  assert.ok(!/\.delta\s*{[^}]*display:\s*none/.test(html.replace(narrow, '')));
  const wide = html.match(/@container card \(min-width: \d+px\) {[\s\S]*?\n    }\n/)[0];
  assert.match(wide, /\.card-body\s*{[^}]*grid-template-columns/);
  assert.match(wide, /\.unit\s*{[^}]*grid-template-columns/);
  assert.match(wide, /\.answer\.extra\s*{\s*display:\s*inline/);
  assert.match(html, /\.card\s*{[^}]*container:\s*card/);
});

test('keyboard: arrows move in the list, typing anywhere jumps to the opponent box, links update the card', () => {
  assert.match(html, /ArrowDown/);
  assert.match(html, /ArrowUp/);
  assert.match(html, /addEventListener\('hashchange'/);
  assert.match(html, /\^\[a-z\]\$/);
});
