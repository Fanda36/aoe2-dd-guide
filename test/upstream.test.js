const { test } = require('node:test');
const assert = require('node:assert/strict');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');
const { unitName, techName, parseCivHelp, unitHelp, parseUnitHelp } = require('../lib/upstream.js');

const civHelp = (name) => parseCivHelp(strings[data.civs[name].help_string_id]);
const unitByName = (name) =>
  Object.values(data.data.Unit).find((u) => unitName(strings, u) === name && unitHelp(strings, u) !== undefined) ||
  Object.values(data.data.Unit).find((u) => unitName(strings, u) === name);
const helpOf = (name) => parseUnitHelp(unitHelp(strings, unitByName(name)));

test('unit and tech names collapse <br> and find the name at any offset', () => {
  assert.equal(unitName(strings, data.data.Unit['759']), 'Huskarl');
  assert.equal(unitName(strings, data.data.Unit['761']), 'Elite Huskarl');
  assert.equal(techName(strings, data.data.Tech['201']).length > 0, true);
  for (const u of Object.values(data.data.Unit)) assert.ok(unitName(strings, u), `unit ${u.ID}`);
  for (const t of Object.values(data.data.Tech)) assert.ok(techName(strings, t), `tech ${t.ID}`);
});

// civs that legitimately differ from the 3+ bonuses / 2 techs layout: none so far
const EXCEPTIONS = {};

test('every civ parses into bonuses, unique units, two unique techs and a team bonus', () => {
  for (const name of Object.keys(data.civs)) {
    if (EXCEPTIONS[name]) continue;
    const c = civHelp(name);
    assert.ok(c.type, `${name} type`);
    assert.ok(c.bonuses.length >= 3, `${name} bonuses`);
    assert.ok(c.uniqueUnits.length >= 1, `${name} unique units`);
    assert.equal(c.uniqueTechs.length, 2, `${name} unique techs`);
    for (const t of c.uniqueTechs) assert.ok(t.name && t.effect, `${name} tech ${t.name}`);
    assert.ok(c.teamBonus, `${name} team bonus`);
  }
});

test('wrapped bonus lines are rejoined', () => {
  assert.deepEqual(civHelp('Byzantines').bonuses.slice(0, 1), ['Buildings +10/20/30/40% HP in Dark/Feudal/Castle/Imperial Age']);
  assert.equal(civHelp('Byzantines').bonuses.length, 5);
});

test('Britons techs keep their parenthesised effects', () => {
  assert.deepEqual(civHelp('Britons').uniqueTechs, [
    { name: 'Yeomen', effect: 'Foot Archers and Skirmisher-line +1 range; Watch Tower-line +2 attack' },
    { name: 'Warwolf', effect: 'Trebuchets deal blast damage and are more accurate' },
  ]);
});

test('Gurjaras list three unique units', () => {
  assert.deepEqual(civHelp('Gurjaras').uniqueUnits.map((u) => u.name), ['Chakram Thrower', 'Shrivamsha Rider', 'Camel Scout']);
});

test('unit help parses mechanic and strong/weak terms', () => {
  assert.deepEqual(helpOf('Huskarl'), {
    mechanic: 'Gothic unique Infantry with exceptional pierce armor',
    strongVs: ['Ranged Soldiers', 'buildings'],
    weakVs: ['Cavalry', 'Militia-line'],
  });
  assert.deepEqual(helpOf('Knight').weakVs, ['Spearman-line', 'Camel Riders', 'Monks']);
});

test('weak vs. followed by further sentences yields only the weak terms', () => {
  assert.deepEqual(helpOf('Monk').weakVs, ['Scout Cavalry-line', 'Eagle Warriors', 'Ranged Soldiers']);
});

test('a unit with no help string parses to null', () => {
  const treb = data.data.Unit['42'];
  assert.equal(unitName(strings, treb), 'Trebuchet');
  assert.equal(parseUnitHelp(unitHelp(strings, treb)), null);
});

test('every unit with help text parses', () => {
  for (const u of Object.values(data.data.Unit)) {
    const text = unitHelp(strings, u);
    if (!text) continue;
    const { mechanic } = parseUnitHelp(text);
    assert.ok(mechanic, `unit ${u.ID}`);
    assert.ok(!/vs\./i.test(mechanic), `unit ${u.ID} mechanic leaks vs.: ${mechanic}`);
  }
});

test('lowercase "Exceptionally strong vs." is cut from the mechanic', () => {
  assert.equal(helpOf('Hand Cannoneer').mechanic, 'Foot Gunner with powerful attack, but inaccurate at long range');
});
