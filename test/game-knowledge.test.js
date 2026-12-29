const { test } = require('node:test');
const assert = require('node:assert/strict');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');
const { unitName, techName, parseCivHelp } = require('../lib/upstream.js');
const { CIV_UNIT_MODS, BASELINE_UNITS, SIGNATURE_UNITS, EXCLUDED_UNITS, LACK_ITEMS, UU_COUNTERPART, CIV_NOTES, ARMOR_CLASS, IGNORED_ATTACK_CLASSES } = require('../game-knowledge.js');

const unitNames = new Set(Object.values(data.data.Unit).map((o) => unitName(strings, o)));
const techNames = new Set(Object.values(data.data.Tech).map((o) => techName(strings, o)));
// help text says "Ratha", the snapshot says "Ratha (Ranged)": accept a name with a parenthesised suffix
const isUnit = (n) => unitNames.has(n) || [...unitNames].some((u) => u.startsWith(`${n} (`));
const isTech = (n) => techNames.has(n);

const civs = Object.entries(data.civs).map(([name, c]) => {
  const help = parseCivHelp(strings[c.help_string_id]);
  return {
    name,
    help,
    helpText: strings[c.help_string_id].replace(/<[^>]*>/g, ' '),
    has: new Set([
      ...c.Unit.map((i) => unitName(strings, data.data.Unit[i])),
      ...c.Tech.map((i) => techName(strings, data.data.Tech[i])),
      ...help.uniqueTechs.map((t) => t.name),
    ]),
  };
});

test('every name in every table is an upstream unit or tech name', () => {
  for (const n of BASELINE_UNITS) assert.ok(isUnit(n), `BASELINE_UNITS ${n}`);
  for (const n of EXCLUDED_UNITS) assert.ok(isUnit(n), `EXCLUDED_UNITS ${n}`);
  for (const [k, v] of Object.entries(UU_COUNTERPART)) {
    assert.ok(isUnit(k), `UU_COUNTERPART key ${k}`);
    assert.ok(v === null || BASELINE_UNITS.includes(v), `UU_COUNTERPART value ${v}`);
  }
  for (const it of LACK_ITEMS) {
    for (const n of it.names) assert.ok(it.kind === 'unit' ? isUnit(n) : isTech(n), `LACK ${it.label}: ${n}`);
  }
});

test('LACK_ITEMS are available to more than half of the civs and cover the required list', () => {
  for (const it of LACK_ITEMS) {
    const have = civs.filter((c) => it.names.some((n) => c.has.has(n))).length;
    assert.ok(have > civs.length / 2, `${it.label} only in ${have} civs`);
    if (it.requires) assert.ok(LACK_ITEMS.some((p) => p.label === it.requires), `${it.label} requires unknown ${it.requires}`);
  }
  const labels = LACK_ITEMS.map((i) => i.label);
  for (const l of ['Knight line', 'Scout Cavalry line', 'Militia line', 'Cavalry Archer', 'Trebuchet', 'Mangonel line', 'Cavalier', 'Light Cavalry', 'Hussar', 'Pikeman', 'Halberdier', 'Champion', 'Crossbowman', 'Arbalester', 'Elite Skirmisher', 'Onager', 'Siege Ram', 'Heavy Scorpion', 'Bloodlines', 'Husbandry', 'Thumb Ring', 'Bracer', 'Blast Furnace', 'Plate Mail Armor', 'Plate Barding Armor', 'Ring Archer Armor', 'Siege Engineers', 'Redemption', 'Heresy', 'Faith']) {
    assert.ok(labels.includes(l), `missing ${l}`);
  }
  for (const l of ['Paladin', 'Hand Cannoneer', 'Bombard Cannon', 'Siege Onager', 'Parthian Tactics', 'Camel Rider']) {
    assert.ok(!LACK_ITEMS.some((i) => i.names.includes(l)), `${l} must not be a lack item`);
  }
});

test('UU_COUNTERPART covers every land unique unit', () => {
  for (const c of civs) {
    for (const u of c.help.uniqueUnits) {
      if (u.role === 'Warship' || EXCLUDED_UNITS.includes(u.name)) continue;
      assert.ok(u.name in UU_COUNTERPART, `${c.name}: ${u.name}`);
    }
  }
});

test('CIV_NOTES has exactly the upstream civs, short, with few peaks', () => {
  assert.deepEqual(Object.keys(CIV_NOTES).sort(), civs.map((c) => c.name).sort());
  for (const [civ, n] of Object.entries(CIV_NOTES)) assert.ok(n.expect.length <= 120, `${civ} expect ${n.expect.length}`);
  assert.ok(Object.values(CIV_NOTES).filter((n) => n.peak).length <= 15);
});

test('notes only name things the civ has and numbers from its help text', () => {
  const all = [...new Set([...unitNames, ...techNames])].sort((a, b) => b.length - a.length);
  for (const c of civs) {
    const { expect, peak } = CIV_NOTES[c.name];
    const helpNums = new Set(c.helpText.match(/\d+/g));
    for (const text of [expect, peak].filter(Boolean)) {
      for (const num of text.match(/\d+/g) || []) assert.ok(helpNums.has(num), `${c.name}: number ${num} in "${text}"`);
      let rest = text;
      for (const n of all) {
        const esc = n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
        const plural = /man$/.test(n) ? `(?:${esc}|${esc.slice(0, -3)}men)` : `${esc}s?`;
        const re = new RegExp(`(?<![A-Za-z])${plural}(?![A-Za-z])`, 'g');
        if (re.test(rest)) {
          assert.ok(c.has.has(n), `${c.name}: mentions ${n} in "${text}"`);
          rest = rest.replace(re, ' ');
        }
      }
    }
  }
});

test('every attack class used upstream is labelled or ignored', () => {
  const used = new Set();
  for (const u of Object.values(data.data.Unit)) for (const a of u.Attacks || []) if (a.Amount) used.add(a.Class);
  for (const c of used) assert.ok(c in ARMOR_CLASS || IGNORED_ATTACK_CLASSES.includes(c), `attack class ${c} is in neither table`);
  assert.deepEqual(IGNORED_ATTACK_CLASSES, [3, 4, 39]);
});

test('SIGNATURE_UNITS covers the upstream civs with 1-2 trainable baseline or regional units each', () => {
  assert.deepEqual(Object.keys(SIGNATURE_UNITS).sort(), civs.map((c) => c.name).sort());
  const full = (n) => n.replace(/^E\. /, 'Elite ').replace(/^H\. /, 'Heavy ');
  for (const [civ, names] of Object.entries(SIGNATURE_UNITS)) {
    assert.ok(names.length >= 1 && names.length <= 2, civ);
    const tree = new Set(data.civs[civ].Unit.map((i) => full(unitName(strings, data.data.Unit[i]))));
    for (const n of names) {
      assert.ok(tree.has(n), `${civ}: ${n} not in tree`);
    }
  }
});

test('CIV_UNIT_MODS sources are upstream bonus lines and carry only their numbers', () => {
  const STATS = ['hp', 'cost', 'reload', 'armM', 'armP', 'range', 'atk'];
  const AGES = ['none', 'feudal', 'castle', 'imperial'];
  const GROUPS = ['infantry', 'cavalry', 'cavArcher', 'footArcher', 'gunpowder'];
  assert.ok(Object.keys(CIV_UNIT_MODS).length >= 13);
  for (const [civ, mods] of Object.entries(CIV_UNIT_MODS)) {
    const c = civs.find((x) => x.name === civ);
    assert.ok(c, `unknown civ ${civ}`);
    for (const m of mods) {
      assert.ok(c.help.bonuses.includes(m.source), `${civ}: source not a bonus line: ${m.source}`);
      assert.ok(m.units || m.groups, `${civ}: no target`);
      for (const n of m.units || []) assert.ok(isUnit(n), `${civ}: unit ${n}`);
      for (const g of m.groups || []) assert.ok(GROUPS.includes(g), `${civ}: group ${g}`);
      for (const a of m.ages) assert.ok(AGES.includes(a), `${civ}: age ${a}`);
      const nums = new Set(m.source.match(/\d+/g));
      const used = STATS.filter((f) => f in m);
      assert.ok(used.length, `${civ}: no stat`);
      for (const f of used) {
        const vals = [].concat(m[f]);
        if (Array.isArray(m[f])) assert.equal(vals.length, m.ages.length, `${civ}: ${f} length`);
        for (const v of vals) assert.ok(nums.has(String(v)), `${civ}: ${f} ${v} not in "${m.source}"`);
      }
    }
  }
});
