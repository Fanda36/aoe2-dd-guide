const test = require('node:test');
const assert = require('node:assert');
const UI = require('../ui.js');
const P = require('../profiles-data.js');

const names = Object.keys(P.civs);
const idx = (h, s) => { const i = h.indexOf(s); assert.ok(i >= 0, 'missing ' + s); return i; };

test('sections appear in order and no banned words anywhere', () => {
  let full = 0;
  for (const opp of names) {
    const h = UI.renderCard(P, 'Aztecs', opp);
    assert.ok(!/Strategy|Timing|difficulty/.test(h), opp);
    const c = P.civs[opp];
    for (const [cls, want] of [['other', c.bonuses.other.length], ['team', c.teamBonus], ['minor', c.techs.some(t => t.minor)]])
      assert.strictEqual((h.match(new RegExp('<section class="' + cls + '"', 'g')) || []).length, want ? 1 : 0, opp + ' ' + cls);
    assert.ok(!h.includes('<details class="other"'), 'other bonuses are never folded');
    assert.ok(!/<details[^>]* open/.test(h));
    const marks = ['class="expect"', 'class="military"', 'class="units"', 'class="techs"', 'class="lacks"', 'class="other"', 'class="team"', 'class="minor"'];
    const pos = marks.map(m => h.indexOf(m)).filter(i => i >= 0);
    assert.deepStrictEqual(pos, [...pos].sort((a, b) => a - b), opp);
    if (pos.length === 8) full++;
  }
  assert.ok(full > 0);
});

test('unit rows: name, answer, then info; unique rows are tagged and show the delta; regional rows have no delta; cap 4', () => {
  const h = UI.renderCard(P, 'Britons', 'Armenians');
  assert.match(h, /Composite Bowman[\s\S]*Crossbowman|Composite Bowman[\s\S]*Arbalester/);
  assert.ok(h.includes('Armenian unique Foot Archer that ignores armor'));
  assert.ok(h.includes('vs Crossbowman: +1 melee armor'));
  assert.ok(h.includes('green = your answer as Britons'));
  const first = h.match(/<li class="unit unique">.*?<\/li>/)[0];
  assert.ok(first.includes('class="tag"'));
  assert.ok(first.indexOf('class="u-name"') < first.indexOf('class="u-answer"') && first.indexOf('class="u-answer"') < first.indexOf('class="u-info"'));
  const many = names.find(n => P.civs[n].units.length > 4);
  const hm = UI.renderCard(P, 'Britons', many);
  const n = P.civs[many].units.length;
  assert.ok(hm.includes('+' + (n - 4) + ' more'));
  const visible = hm.split('<details class="more-units"')[0];
  assert.strictEqual((visible.match(/<li class="unit/g) || []).length, 4);
  const regional = names.map(c => P.civs[c].units.find(u => u.group === 'regional' && !u.delta && u.mechanic)).find(Boolean);
  const rc = names.find(c => P.civs[c].units.includes(regional));
  const row = UI.renderCard(P, 'Britons', rc).match(/<li class="unit regional">.*?<\/li>/)[0];
  assert.ok(row.includes('class="mechanic"') && !row.includes('class="delta"') && !row.includes('class="tag"'));
});

test('Franks card lists the signature Knight first, tagged common, with its info visible', () => {
  const h = UI.renderCard(P, 'Britons', 'Franks');
  const rows = h.match(/<li class="unit [^"]*">/g);
  assert.strictEqual(rows[0], '<li class="unit signature">');
  const first = h.match(/<li class="unit signature">.*?<\/li>/)[0];
  assert.ok(first.includes('<b class="unit-name">Knight</b> <span class="tag">common</span>') && first.includes('class="u-info"'));
});

test('no answer text and missing-top marker', () => {
  const fake = { civs: { A: { ...P.civs.Aztecs, tree: [] }, B: { ...P.civs.Armenians, units: [{ name: 'X', group: 'regional', mechanic: '', weakVs: ['Monks'], delta: null }] } } };
  assert.ok(UI.renderCard(fake, 'A', 'B').includes('no standard answer in your tree'));
  const sp = { civs: { A: { ...P.civs.Aztecs, tree: ['Spearman'] }, B: { ...fake.civs.B, units: [{ name: 'X', group: 'regional', mechanic: '', weakVs: ['Spearman-line'], delta: null }] } } };
  const h = UI.renderCard(sp, 'A', 'B');
  const mark = h.match(/<span class="missing-top"[^>]*>([^<]*)<\/span>/);
  assert.ok(mark && mark[1].length <= 2 && /title="[^"]+"/.test(mark[0]) && /aria-label="[^"]+"/.test(mark[0]));
  assert.strictEqual((h.match(/class="legend"/g) || []).length, 1);
  assert.ok(!h.includes('(no top upgrade)'));
  assert.ok(!UI.renderCard(fake, 'A', 'B').includes('class="legend"'));
});

test('each unit row marks answers past the third as extra, with a +N button for them, on real profiles', () => {
  let capped = 0;
  for (const opp of names) {
    const h = UI.renderCard(P, 'Franks', opp);
    for (const row of h.match(/<li class="unit[\s\S]*?<\/li>/g) || []) {
      const all = (row.match(/class="answer/g) || []).length;
      const extra = (row.match(/class="answer extra"/g) || []).length;
      assert.ok(all - extra <= 3, opp);
      const m = row.match(/<button type="button" class="more-answers"[^>]*>\+(\d+)</);
      assert.strictEqual(m ? Number(m[1]) : 0, extra, opp);
      if (m) { capped++; assert.strictEqual(all - extra, 3); }
    }
  }
  assert.ok(capped > 0);
});

test('unique techs show the name in bold before the effect', () => {
  assert.ok(UI.renderCard(P, 'Aztecs', 'Britons').includes('<b class="tech-name">Yeomen</b>: Foot Archers'));
});

test('lacks render as one comma-separated line, not a list', () => {
  const opp = names.find(n => P.civs[n].lacks.length > 1);
  const sec = UI.renderCard(P, 'Aztecs', opp).match(/<section class="lacks">[\s\S]*?<\/section>/)[0];
  assert.ok(!/<li|<ul/.test(sec));
  assert.ok(sec.includes(P.civs[opp].lacks.slice(0, 6).map(l => l.replace(/&/g, '&amp;')).join(', ')));
});

test('empty sections omitted, lacks capped at 6, text escaped', () => {
  const base = { ...P.civs.Armenians, name: '<b>x</b>', peak: null, expect: '', units: [], techs: [], teamBonus: '', bonuses: { military: [], other: [] }, lacks: ['1', '2', '3', '4', '5', '6', '7', '8'] };
  const h = UI.renderCard({ civs: { A: P.civs.Aztecs, B: base } }, 'A', 'B');
  assert.ok(!/class="(expect|military|units|techs|other|team|minor)"/.test(h));
  assert.ok(h.includes('1, 2, 3, 4, 5, 6') && !h.includes('7'));
  assert.ok(h.includes('&lt;b&gt;x&lt;/b&gt;') && !h.includes('<b>x</b>'));
});

test('unknown civ gives unknown card', () => {
  assert.match(UI.renderCard(P, 'Aztecs', 'Atlantis'), /Unknown civilization/);
  assert.match(UI.renderCard(P, 'Atlantis', 'Aztecs'), /Unknown civilization/);
  for (const n of ['constructor', 'toString', '__proto__']) {
    assert.match(UI.renderCard(P, 'Aztecs', n), /Unknown civilization/);
    assert.match(UI.renderCard(P, n, 'Aztecs'), /Unknown civilization/);
  }
});

test('matchCivs prefix before substring, case-insensitive', () => {
  const r = UI.matchCivs('b', names);
  const firstNon = r.findIndex(n => !/^b/i.test(n));
  assert.ok(r.length && r[0][0] === 'B');
  assert.ok(firstNon === -1 || r.slice(firstNon).every(n => !/^b/i.test(n)));
  assert.ok(r.every(n => /b/i.test(n)));
});

test('hash round-trips names with spaces', () => {
  const x = { you: 'Holy Roman Empire', vs: 'Gurjaras & Co' };
  assert.deepStrictEqual(UI.parseHash(UI.formatHash(x)), x);
  assert.deepStrictEqual(UI.parseHash(''), { you: '', vs: '' });
});

test('unit rows, answers and techs carry an icon whose file exists', () => {
  const fs = require('node:fs'), path = require('node:path');
  const h = UI.renderCard(P, 'Britons', 'Gurjaras');
  for (const cls of ['u-name', 'answer', 'tech']) assert.match(h, new RegExp('class="' + cls + '"><img class="icon" src="icons/(unit|tech)/\\d+\\.png" alt=""'));
  for (const [kind, ids] of [['unit', P.icons.units], ['tech', P.icons.techs]])
    for (const [name, id] of Object.entries(ids)) assert.ok(fs.existsSync(path.join(__dirname, '..', 'icons', kind, id + '.png')), 'run npm run icons: ' + name);
  for (const c of Object.values(P.civs)) {
    for (const u of c.units) assert.ok(u.name in P.icons.units, u.name);
    for (const t of c.techs) assert.ok(t.name in P.icons.techs, t.name);
  }
});

const scoreFake = (units, tree = ['Spearman', 'Halberdier', 'Skirmisher', 'Crossbowman', 'Monk']) =>
  ({ civs: { A: { ...P.civs.Aztecs, tree }, B: { ...P.civs.Armenians, units } } });
const X = (name, weakVs, scores) => ({ name, group: 'regional', mechanic: '', weakVs, delta: null, ...(scores ? { scores } : {}) });
const answerNames = h => h.match(/<span class="u-answer">(.*?)<\/span><span class="u-info"|<span class="u-answer">(.*?)<\/li>/)[0].split('<span class="answer').slice(1).map(s => s.replace(/<[^>]*>/g, '').replace(/^[^>]*>/, '').replace(/\+\d+[*\s]*$|[*\s]+$/, '').trim());

test('answers show a score badge, sorted best first, unscored last, CAP as x10+, with the estimate tooltip', () => {
  const sc = { castle: { Spearman: 0.5, Skirmisher: 10, Crossbowman: 4.2 }, imperial: { Halberdier: 1 } };
  const h = UI.renderCard(scoreFake([X('X', ['Monks', 'Spearman-line', 'Foot Archers', 'Skirmishers'], sc)]), 'A', 'B');
  assert.deepStrictEqual(answerNames(h), ['Skirmisher ×10+', 'Crossbowman ×4.2', 'Spearman → Halberdier ×1.0', 'Monk']);
  assert.ok(h.includes('title="Castle ×0.5 · Imperial ×1.0 — estimate: equal resources, generic Blacksmith/Bloodlines/Thumb Ring, their civ bonuses applied, yours not"'));
  assert.ok(h.includes('title="Castle ×4.2 — estimate:'));
});

test('answers render a Feudal -> Castle -> Imperial chain, repeats collapsed, Feudal score first in the tooltip', () => {
  const tree = ['Man-at-Arms', 'Spearman', 'Pikeman', 'Halberdier', 'Skirmisher'];
  const sc = { feudal: { Spearman: 2 }, castle: { Pikeman: 3 }, imperial: { Halberdier: 1 } };
  const h = UI.renderCard(scoreFake([X('X', ['Spearman-line', 'Skirmishers'], sc)], tree), 'A', 'B');
  assert.deepStrictEqual(answerNames(h), ['Spearman → Pikeman → Halberdier ×1.0', 'Skirmisher']);
  assert.ok(h.includes('title="Feudal ×2.0 · Castle ×3.0 · Imperial ×1.0 — estimate:'));
});

test('a castle-only line shows that unit\'s imperial score when one exists', () => {
  const sc = { castle: { Skirmisher: 10, Crossbowman: 4.2 }, imperial: { Skirmisher: 5.6 } };
  const h = UI.renderCard(scoreFake([X('X', ['Skirmishers', 'Foot Archers'], sc)]), 'A', 'B');
  assert.deepStrictEqual(answerNames(h), ['Skirmisher ×5.6', 'Crossbowman ×4.2']);
  assert.ok(h.includes('title="Castle ×10+ · Imperial ×5.6 — estimate:'));
});

test('audited exception pairs get no badge; profiles without scores render in original order', () => {
  const sc = { castle: { Crossbowman: 4.2, Spearman: 0.5 }, imperial: { Halberdier: 1 } };
  const ex = UI.renderCard(scoreFake([X('Berserk', ['Spearman-line', 'Foot Archers'], sc)]), 'A', 'B');
  assert.deepStrictEqual(answerNames(ex), ['Spearman → Halberdier ×1.0', 'Crossbowman']);
  assert.ok(!ex.includes('Crossbowman <span class="score"'));
  const none = UI.renderCard(scoreFake([X('X', ['Foot Archers', 'Spearman-line'])]), 'A', 'B');
  assert.ok(!none.includes('class="score"'));
  assert.deepStrictEqual(answerNames(none), ['Crossbowman', 'Spearman → Halberdier']);
});

test('the exception lookup finds the line id from the answer unit name', () => {
  const sc = { castle: { Skirmisher: 3 }, imperial: {} };
  const AE = require('../matchup.js').AUDIT_EXCEPTIONS;
  AE.Fake = { skirmisher: 'test' };
  try {
    assert.ok(!UI.renderCard(scoreFake([X('Fake', ['Skirmishers'], sc)]), 'A', 'B').includes('class="score"'));
    assert.ok(UI.renderCard(scoreFake([X('Other', ['Skirmishers'], sc)]), 'A', 'B').includes('class="score"'));
  } finally { delete AE.Fake; }
});

test('a civ-scoped exception hides the badge for that civ only', () => {
  const sc = { castle: { Skirmisher: 3 }, imperial: {} };
  const AE = require('../matchup.js').AUDIT_EXCEPTIONS;
  AE['B|Fake'] = { skirmisher: 'test' };
  try {
    const fake = scoreFake([X('Fake', ['Skirmishers'], sc)]);
    const card = civ => UI.renderCard({ civs: { ...fake.civs, C: fake.civs.B } }, 'A', civ);
    assert.ok(!card('B').includes('class="score"'));
    assert.ok(card('C').includes('class="score"'));
  } finally { delete AE['B|Fake']; }
});

test('hidden bonus chips: Italians Genoese Crossbowman line, empty list none, labels escaped', () => {
  const h = UI.renderCard(P, 'Aztecs', 'Italians');
  assert.ok(h.includes('<span class="hidden-bonus">Hidden bonus '));
  assert.ok(h.includes('<span class="chip special">+5 Cavalry, Elephants · elite +7</span>'));
  assert.ok(h.includes('<span class="chip structure">+4 Ships · elite +5</span>'));
  const u = { ...P.civs.Italians.units[0] };
  const card = (hb, extra) => UI.renderCard({ civs: { A: P.civs.Aztecs, B: { ...P.civs.Italians, units: [{ ...u, mechanic: '', delta: '', ...extra, hiddenBonuses: hb }] } } }, 'A', 'B');
  assert.ok(card([{ labels: ['Buildings'], base: 0, elite: 2, group: 'structure', special: false }]).includes('<span class="chip structure">elite +2 Buildings</span>'));
  assert.ok(!card([]).includes('hidden-bonus') && !card([]).includes('Hidden bonus'));
  assert.ok(!card(undefined).includes('hidden-bonus'));
  const e = card([{ labels: ['<b>&'], base: 3, elite: 3, group: 'unit', special: false }, { labels: ['Infantry'], base: -2, elite: -2, group: 'unit', special: false }]);
  assert.ok(e.includes('class="u-info"') && e.includes('<span class="chip">+3 &lt;b&gt;&amp;</span>') && e.includes('<span class="chip neg">-2 Infantry</span>'));
});
