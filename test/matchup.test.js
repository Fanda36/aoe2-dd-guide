const test = require('node:test');
const assert = require('node:assert');
const M = require('../matchup.js');
const P = require('../profiles-data.js');
const { BASELINE_UNITS } = require('../game-knowledge.js');

const unit = (civ, name) => P.civs[civ].units.concat(...Object.values(P.civs).map(c => c.units)).find(u => u.name === name);
const castles = r => r.lines.map(l => l.castle);
const names = r => r.lines.flatMap(l => [l.castle, l.imperial]);

test('Britons vs Huskarl: Knight and Militia lines only', () => {
  const r = M.answers(P.civs.Britons, unit('Britons', 'Huskarl'));
  assert.ok(names(r).includes('Long Swordsman') && names(r).includes('Champion'));
  assert.ok(castles(r).some(c => ['Knight', 'Cavalier'].includes(c)));
  assert.ok(!names(r).some(n => /Archer|Crossbow|Arbalester|Skirmisher/.test(n)));
});

test('Aztecs vs Spearman/Camel/Monks unit: Pikeman missing top, Monk, no camel or cavalry', () => {
  const r = M.answers(P.civs.Aztecs, { name: 'X', weakVs: ['Spearman-line', 'Camel Riders', 'Monks'] });
  assert.deepStrictEqual(r.lines, [
    { feudal: 'Spearman', castle: 'Pikeman', imperial: null, missingTop: true },
    { feudal: null, castle: 'Monk', imperial: null, missingTop: false },
  ]);
  assert.strictEqual(r.none, false);
});

test('audited overrides', () => {
  const ww = M.answers(P.civs.Britons, unit('Britons', 'War Wagon'));
  assert.ok(!names(ww).some(n => /Skirmisher|Spearman|Pikeman|Halberdier/.test(n)));
  assert.ok(ww.lines.length > 0);
  const cat = M.answers(P.civs.Britons, unit('Britons', 'Cataphract'));
  assert.ok(!names(cat).some(n => /Spearman|Pikeman|Halberdier/.test(n)));
  assert.ok(names(cat).some(n => /Archer|Crossbow|Arbalester|Knight|Cavalier|Paladin/.test(n)));
  const cou = M.answers(P.civs.Britons, unit('Britons', 'Coustillier'));
  assert.ok(names(cou).some(n => /Spearman|Pikeman|Halberdier/.test(n)));
  const cen = M.answers(P.civs.Britons, unit('Britons', 'Centurion'));
  assert.ok(names(cen).some(n => /Spearman|Pikeman|Halberdier|Camel/.test(n)));
  assert.ok(!names(cen).some(n => /Archer|Crossbow|Arbalester/.test(n)));
  const jan = M.answers(P.civs.Britons, unit('Britons', 'Janissary'));
  assert.ok(!jan.lines.every(l => /Skirmisher/.test(l.castle || '')));
});

test('every weakVs term in every profile is mapped or ignored; unknown throws naming it', () => {
  for (const c of Object.values(P.civs)) for (const u of c.units) for (const t of u.weakVs)
    assert.ok(t in M.TERMS || M.IGNORE.includes(t), t);
  assert.throws(() => M.answers(P.civs.Britons, { name: 'X', weakVs: ['Bogus Term'] }), /Bogus Term/);
});

test('every unit name in the line table exists in a tree or BASELINE; overrides name real lines', () => {
  const known = new Set(BASELINE_UNITS);
  for (const c of Object.values(P.civs)) c.tree.forEach(n => known.add(n));
  for (const tiers of Object.values(M.LINES)) for (const n of tiers.flat()) assert.ok(known.has(n), n);
  for (const ids of [...Object.values(M.TERMS), ...Object.values(M.OVERRIDES)]) for (const id of ids) assert.ok(M.LINES[id], id);
});

test('none is true exactly when no line is trainable; empty weakVs -> none', () => {
  assert.strictEqual(M.answers(P.civs.Britons, { name: 'X', weakVs: [] }).none, true);
  assert.strictEqual(M.answers({ tree: ['Knight'] }, { name: 'X', weakVs: ['Monks'] }).none, true);
  assert.strictEqual(M.answers({ tree: ['Monk'] }, { name: 'X', weakVs: ['Monks'] }).none, false);
});

const allThreats = () => Object.values(P.civs).flatMap(c => c.units);
const lineOf = (r, castle) => r.lines.find(l => l.castle === castle || l.imperial === castle);

test('tier ages: Cavalier and Onager are Imperial upgrades', () => {
  const knight = lineOf(M.answers(P.civs.Britons, unit('Britons', 'Huskarl')), 'Knight');
  assert.deepStrictEqual(knight, { feudal: null, castle: 'Knight', imperial: 'Cavalier', missingTop: true });
  const ww = M.answers(P.civs.Britons, unit('Britons', 'War Wagon'));
  assert.deepStrictEqual(lineOf(ww, 'Mangonel'), { feudal: null, castle: 'Mangonel', imperial: 'Onager', missingTop: true });
});

test('regional top tiers count as the top', () => {
  const huskarl = unit('Britons', 'Huskarl');
  assert.strictEqual(lineOf(M.answers(P.civs.Persians, huskarl), 'Knight').missingTop, false);
  const rome = M.answers(P.civs.Romans, huskarl);
  assert.deepStrictEqual(rome.lines.find(l => l.imperial === 'Legionary'), { feudal: 'Man-at-Arms', castle: 'Long Swordsman', imperial: 'Legionary', missingTop: false });
  const cav = { name: 'X', weakVs: ['Cavalry'] };
  for (const [civ, knight] of [['Poles', { feudal: null, castle: 'Knight', imperial: 'Cavalier', missingTop: true }], ['Lithuanians', { feudal: null, castle: 'Knight', imperial: 'Paladin', missingTop: false }]]) {
    const r = M.answers(P.civs[civ], cav);
    assert.deepStrictEqual(lineOf(r, 'Knight'), knight);
    assert.deepStrictEqual(lineOf(r, 'Light Cavalry'), { feudal: 'Scout Cavalry', castle: 'Light Cavalry', imperial: 'Winged Hussar', missingTop: false });
  }
  const skirm = { name: 'X', weakVs: ['Skirmishers'] };
  assert.deepStrictEqual(M.answers(P.civs.Vietnamese, skirm).lines, [{ feudal: 'Skirmisher', castle: 'Elite Skirmisher', imperial: 'Imperial Skirmisher', missingTop: false }]);
  assert.deepStrictEqual(M.answers(P.civs.Hindustanis, { name: 'X', weakVs: ['Camel Riders'] }).lines, [{ feudal: null, castle: 'Camel Rider', imperial: 'Imperial Camel Rider', missingTop: false }]);
});

test('regional lines answer generic terms', () => {
  assert.ok(names(M.answers(P.civs.Shu, unit('Shu', 'Ghulam'))).includes('Hei Guang Cavalry'));
  assert.ok(names(M.answers(P.civs.Britons, unit('Britons', 'Serjeant'))).includes('Mounted Crossbowman'));
  assert.ok(names(M.answers(P.civs.Bengalis, unit('Britons', 'Serjeant'))).includes('Elephant Archer'));
  assert.ok(names(M.answers(P.civs.Jurchens, unit('Shu', 'Ghulam'))).includes('Steppe Lancer'));
  assert.ok(names(M.answers(P.civs.Bengalis, unit('Shu', 'Ghulam'))).includes('Battle Elephant'));
  assert.ok(names(M.answers(P.civs.Chinese, unit('Chinese', 'Hussite Wagon'))).includes('Rocket Cart'));
  assert.ok(names(M.answers(P.civs.Khitans, unit('Chinese', 'War Wagon'))).includes('Rocket Cart'));
  assert.ok(names(M.answers(P.civs.Incas, { name: 'X', weakVs: ['units at close range'] })).includes('Champi Warrior'));
  assert.ok(names(M.answers(P.civs.Mapuche, { name: 'X', weakVs: ['Militia-line'] })).includes('Champi Warrior'));
  assert.ok(M.answers(P.civs.Dravidians, { name: 'X', weakVs: ['Cavalry'] }).lines.length > 0);
});

test('sweep: every suggested name is in the tree; none only when nothing mapped is in the tree', () => {
  for (const [civ, c] of Object.entries(P.civs)) for (const t of allThreats()) {
    const r = M.answers(c, t);
    for (const n of names(r).filter(Boolean)) assert.ok(c.tree.includes(n), `${civ} vs ${t.name}: ${n}`);
    assert.strictEqual(r.none, r.lines.length === 0);
  }
});

test('fix round: Ranged Soldiers skips skirmishers, offers Slinger', () => {
  const kar = unit('Britons', 'Karambit Warrior');
  assert.ok(kar);
  assert.ok(!names(M.answers(P.civs.Britons, kar)).some(n => /Skirmisher/.test(n)));
  assert.ok(names(M.answers(P.civs.Incas, { name: 'X', weakVs: ['Ranged Soldiers'] })).includes('Slinger'));
  assert.ok(names(M.answers(P.civs.Incas, { name: 'X', weakVs: ['Archery Units'] })).includes('Slinger'));
});

test('fix round: Siege Weapons and Infantry cover scorpion, rocket cart, eagle', () => {
  const siege = names(M.answers(P.civs.Khitans, { name: 'X', weakVs: ['Siege Weapons'] }));
  assert.ok(siege.includes('Rocket Cart') && siege.includes('Scorpion'));
  assert.ok(names(M.answers(P.civs.Aztecs, { name: 'X', weakVs: ['Infantry'] })).some(n => /Eagle/.test(n)));
});

test('lineIds: audited override wins; terms map to deduped lines in first-seen order', () => {
  assert.deepStrictEqual(M.lineIds({ name: 'War Wagon', weakVs: ['Monks'] }), ['mangonel', 'rocketCart', 'bombard', 'knight', 'heiGuang', 'steppeLancer']);
  assert.deepStrictEqual(M.lineIds({ name: 'X', weakVs: ['Siege Weapons', 'Mangonel-line'] }), ['mangonel', 'bombard', 'scorpion', 'rocketCart']);
});

test('feudal answer is the best FEUDAL name in the tree; a line the civ lacks has none', () => {
  const row = { name: 'Scout Cavalry', weakVs: ['Spearman-line'] };
  assert.deepStrictEqual(M.FEUDAL.spearman, ['Spearman']);
  assert.strictEqual(M.answers({ tree: ['Spearman', 'Pikeman'] }, row).lines[0].feudal, 'Spearman');
  assert.strictEqual(M.answers({ tree: ['Pikeman'] }, row).lines[0].feudal, null);
  assert.strictEqual(M.answers({ tree: ['Monk'] }, { name: 'X', weakVs: ['Monks'] }).lines[0].feudal, null);
});
