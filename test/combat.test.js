const { test } = require('node:test');
const assert = require('node:assert/strict');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');
const { CIV_UNIT_MODS } = require('../game-knowledge.js');
const { unitName } = require('../lib/upstream.js');
const { compact, score, damage, upgraded, GENERIC_TECHS, UNMODELLED, CAP } = require('../lib/combat.js');

const fullName = (n) => n.replace(/^E\. /, 'Elite ').replace(/^H\. /, 'Heavy ');
const ids = Object.keys(data.data.Unit).map(Number).sort((a, b) => a - b);
const named = (name) => ids.find((id) => fullName(unitName(strings, data.data.Unit[id]) || '') === name);
const unit = (name) => compact(data.data.Unit[named(name)], name);
const normalise = (n) => n.replace(/^(Elite|Heavy) /, '').replace(/ \(.*\)$/, '');

const hand = (armour, atk) => ({ group: 'none', hp: 50, atk, armour, range: 0, reload: 2, speed: 1, acc: 100, blast: 0, cost: 100 });

test('damage: min 1, and only attack classes the target has an armour entry for count', () => {
  assert.equal(damage(hand({}, { 4: 3 }), hand({ 4: 10 }, {}), 'none'), 1);
  assert.equal(damage(hand({}, { 4: 10, 3: 5 }), hand({ 4: 2 }, {}), 'none'), 8);
  assert.equal(damage(hand({}, { 4: 10, 3: 5 }), hand({ 4: 2, 3: 3 }, {}), 'none'), 10);
});

test('castle matchups follow game knowledge', () => {
  assert.ok(score(unit('Pikeman'), unit('Knight'), 'castle') > 1);
  assert.ok(score(unit('Knight'), unit('Pikeman'), 'castle') < 1);
  assert.ok(score(unit('Elite Skirmisher'), unit('Crossbowman'), 'castle') > 1);
  assert.ok(score(unit('Knight'), unit('Crossbowman'), 'castle') > 1);
  assert.ok(score(unit('Mangonel'), unit('Crossbowman'), 'castle') > 1);
});

test('imperial matchups follow game knowledge', () => {
  assert.ok(score(unit('Halberdier'), unit('Paladin'), 'imperial') > 1);
  const hca = unit('Heavy Cavalry Archer');
  const vsHalb = score(hca, unit('Halberdier'), 'imperial');
  assert.ok(vsHalb > 1 && vsHalb < CAP);
  assert.ok(!(score(hca, unit('Elite Eagle Warrior'), 'imperial') > 1));
});

const PINS = {
  feudal: [['Archer', 'Man-at-Arms'], ['Archer', 'Spearman'], ['Skirmisher', 'Archer'], ['Spearman', 'Scout Cavalry'], ['Man-at-Arms', 'Scout Cavalry']],
  castle: [['Crossbowman', 'Long Swordsman'], ['Pikeman', 'Knight'], ['Camel Rider', 'Knight'], ['Knight', 'Crossbowman'], ['Elite Skirmisher', 'Crossbowman'], ['Mangonel', 'Crossbowman'], ['Long Swordsman', 'Pikeman'], ['Knight', 'Cavalry Archer']],
  imperial: [['Arbalester', 'Two-Handed Swordsman'], ['Halberdier', 'Paladin'], ['Elite Skirmisher', 'Heavy Cavalry Archer']],
};
for (const [age, pairs] of Object.entries(PINS)) {
  test(`${age} pinned matchups win and their reverse loses`, () => {
    for (const [a, b] of pairs) {
      assert.ok(score(unit(a), unit(b), age) > 1, `${a} > ${b}`);
      assert.ok(score(unit(b), unit(a), age) < 1, `${b} < ${a}`);
    }
  });
}

test('higher pierce armour never helps the attacker', () => {
  const arb = unit('Arbalester');
  const b = unit('Pikeman');
  const before = score(arb, b, 'imperial');
  const dmgBefore = damage(arb, b, 'imperial');
  const tougher = { ...b, armour: { ...b.armour, 3: b.armour[3] + 2 } };
  assert.ok(damage(arb, tougher, 'imperial') > 1);
  assert.ok(damage(arb, tougher, 'imperial') < dmgBefore);
  assert.ok(score(arb, tougher, 'imperial') <= before);
});

test('upgrades: Arbalester hits a Champion for less at imperial than at none', () => {
  const arb = unit('Arbalester');
  const champ = unit('Champion');
  assert.ok(damage(arb, champ, 'imperial') < damage(arb, champ, 'none'));
});

test('unmodelled units compact to null, and null scores null', () => {
  assert.equal(unit('Chu Ko Nu'), null);
  assert.equal(unit('Monk'), null);
  assert.equal(score(null, unit('Knight'), 'castle'), null);
  assert.equal(score(unit('Knight'), null, 'castle'), null);
});

test('every unmodelled entry names an upstream unit', () => {
  const names = new Set(ids.map((id) => normalise(fullName(unitName(strings, data.data.Unit[id]) || ''))));
  for (const n of UNMODELLED) assert.ok(names.has(n), n);
});

test('camel units get cavalry upgrades', () => {
  assert.ok(score(unit('Camel Rider'), unit('Knight'), 'castle') > 1);
});

test('free units score null, and Grenadier is unmodelled', () => {
  assert.equal(score(unit('Konnik (Dismounted)'), unit('Knight'), 'castle'), null);
  assert.equal(score(unit('Knight'), unit('Elite Konnik (Dismounted)'), 'castle'), null);
  assert.equal(unit('Grenadier'), null);
});

test('a civ missing Bloodlines gets no +20 HP, other upgrades stay', () => {
  const knight = unit('Knight');
  assert.equal(upgraded(knight, 'castle').hp, knight.hp + 20);
  assert.equal(upgraded(knight, 'castle', new Set(['Bloodlines'])).hp, knight.hp);
  assert.equal(upgraded(knight, 'feudal').hp, knight.hp);
  assert.equal(upgraded(knight, 'castle', new Set(['Bloodlines'])).atk[4], knight.atk[4] + 2);
  assert.ok(score(unit('Pikeman'), knight, 'castle', new Set(['Bloodlines'])) > score(unit('Pikeman'), knight, 'castle'));
});

test('missing techs skip their own tier only', () => {
  const pike = unit('Pikeman');
  const imp = upgraded(pike, 'imperial');
  assert.equal(upgraded(pike, 'imperial', new Set(['Plate Mail Armor'])).armour[3], imp.armour[3] - 2);
  assert.equal(upgraded(pike, 'imperial', new Set(['Plate Barding Armor', 'Bracer'])).armour[3], imp.armour[3]);
  assert.equal(upgraded(pike, 'imperial', new Set(['Blast Furnace'])).atk[4], imp.atk[4] - 2);
  assert.equal(upgraded(pike, 'imperial', new Set(GENERIC_TECHS)).armour[3], pike.armour[3]);
  const archer = unit('Crossbowman');
  assert.equal(upgraded(archer, 'castle', new Set(['Thumb Ring'])).acc, archer.acc);
  assert.equal(upgraded(archer, 'castle', new Set(['Bodkin Arrow'])).range, archer.range + 1);
});

test('civ unit mods weaken the threat: Frankish Paladin and Mayan Archer', () => {
  const pike = unit('Pikeman');
  assert.ok(score(pike, unit('Paladin'), 'imperial', undefined, CIV_UNIT_MODS.Franks) < score(pike, unit('Paladin'), 'imperial'));
  const skirm = unit('Skirmisher');
  for (const age of ['feudal', 'castle']) {
    assert.ok(score(skirm, unit('Archer'), age, undefined, CIV_UNIT_MODS.Mayans) < score(skirm, unit('Archer'), age), age);
  }
});

test('civ unit mods apply per age to the named stat only', () => {
  const archer = unit('Archer');
  const brit = CIV_UNIT_MODS.Britons;
  assert.equal(upgraded(archer, 'feudal', undefined, brit).range, upgraded(archer, 'feudal').range);
  assert.equal(upgraded(archer, 'castle', undefined, brit).range, upgraded(archer, 'castle').range + 1);
  assert.equal(upgraded(archer, 'imperial', undefined, brit).range, upgraded(archer, 'imperial').range + 2);
  assert.equal(upgraded(unit('Knight'), 'castle', undefined, brit).range, upgraded(unit('Knight'), 'castle').range);
  const goth = upgraded(unit('Pikeman'), 'castle', undefined, CIV_UNIT_MODS.Goths);
  assert.equal(goth.cost, unit('Pikeman').cost * 0.75);
  const byz = upgraded(unit('Halberdier'), 'imperial', undefined, CIV_UNIT_MODS.Byzantines);
  assert.equal(byz.cost, unit('Halberdier').cost * 0.75);
  const mongol = upgraded(unit('Cavalry Archer'), 'castle', undefined, CIV_UNIT_MODS.Mongols);
  assert.equal(mongol.reload, unit('Cavalry Archer').reload / 1.25);
});
