const test = require('node:test');
const assert = require('node:assert');
const M = require('../matchup.js');
const UI = require('../ui.js');
const P = require('../profiles-data.js');

const civs = Object.keys(P.civs);
const pairs = civs.flatMap(a => civs.filter(b => b !== a).map(b => [a, b]));

test('every ordered civ pair: answers are in the user tree, every unit gives lines or none', () => {
  assert.ok(pairs.length >= 3080, 'pairs: ' + pairs.length);
  for (const [you, opp] of pairs) {
    const tree = new Set(P.civs[you].tree);
    for (const u of P.civs[opp].units) {
      const r = M.answers(P.civs[you], u);
      assert.ok(r.none ? r.lines.length === 0 : r.lines.length > 0, `${you} vs ${opp} ${u.name}: neither answers nor none`);
      for (const l of r.lines) for (const n of [l.feudal, l.castle, l.imperial].filter(Boolean)) {
        assert.ok(tree.has(n), `${you} vs ${opp} ${u.name}: ${n} not in ${you} tree`);
      }
    }
  }
});

test('audited regressions: no profile text contains Zealotry, Mahouts or Pavise', () => {
  const text = JSON.stringify(P.civs);
  for (const w of ['Zealotry', 'Mahouts', 'Pavise']) assert.ok(!text.includes(w), w);
});

test('Incas have no Eagle row and no Militia in tree', () => {
  const c = P.civs.Incas;
  assert.ok(!c.units.some(u => /Eagle/.test(u.name)));
  assert.ok(!c.tree.some(n => /Militia/.test(n)));
});

test('Koreans have no Mangonel in tree', () => {
  assert.ok(!P.civs.Koreans.tree.includes('Mangonel'));
});

test("Romans' Centurion is not answered by an Archer line", () => {
  const cent = P.civs.Romans.units.find(u => u.name === 'Centurion');
  for (const you of civs) {
    const names = M.answers(P.civs[you], cent).lines.flatMap(l => [l.castle, l.imperial]);
    assert.ok(!names.some(n => /Archer|Crossbow|Arbalester/.test(n || '')), you);
  }
});

function answeredBy(you, civ, unit, re) {
  const row = P.civs[civ].units.find(u => u.name === unit);
  assert.ok(row && row.group === 'signature', civ + ' ' + unit + ' is a signature row');
  const names = M.answers(P.civs[you], row).lines.flatMap(l => [l.feudal, l.castle, l.imperial]).filter(Boolean);
  return names.some(n => re.test(n));
}

test('signature pitfalls: Franks Knight, Britons Archer, Mongols Cavalry Archer have their answers', () => {
  for (const you of civs) {
    const tree = P.civs[you].tree;
    if (tree.some(n => /Pikeman|Halberdier|Camel Rider/.test(n))) assert.ok(answeredBy(you, 'Franks', 'Knight', /Pikeman|Halberdier|Camel Rider/), you + ' vs Franks Knight');
    if (tree.some(n => /Skirmisher/.test(n))) {
      assert.ok(answeredBy(you, 'Britons', 'Archer', /Skirmisher/), you + ' vs Britons Archer');
      assert.ok(answeredBy(you, 'Mongols', 'Cavalry Archer', /Skirmisher/), you + ' vs Mongols Cavalry Archer');
    }
  }
});

test('every profile renders through renderCard for at least one opponent', () => {
  for (const you of civs) {
    const opp = civs.find(c => c !== you);
    assert.doesNotThrow(() => UI.renderCard(P, you, opp), you);
    assert.doesNotThrow(() => UI.renderCard(P, opp, you), you);
  }
});

test('every unit row has a non-empty weakVs or a Matchup override', () => {
  for (const c of civs) for (const u of P.civs[c].units) {
    assert.ok(u.weakVs.length > 0 || u.name in M.OVERRIDES, `${c} ${u.name}: empty weakVs, no override`);
  }
});
