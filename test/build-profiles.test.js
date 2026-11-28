const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');
const meta = require('../upstream/meta.json');
const { parseCivHelp } = require('../lib/upstream.js');
const { BASELINE_UNITS, EXCLUDED_UNITS, LACK_ITEMS, UU_COUNTERPART } = require('../game-knowledge.js');
const { buildProfiles, render } = require('../build-profiles.js');

const P = buildProfiles(data, strings, meta);
const civ = (n) => P.civs[n];
const unitNames = (n) => civ(n).units.map((u) => u.name);

test('every civ matches the shared shape', () => {
  assert.deepEqual(P.meta, { sha: meta.sha, date: meta.date });
  assert.ok(Object.keys(P.civs).length >= 56);
  for (const [name, c] of Object.entries(P.civs)) {
    assert.deepEqual(Object.keys(c), ['name', 'type', 'expect', 'peak', 'bonuses', 'teamBonus', 'techs', 'units', 'lacks', 'tree'], name);
    assert.equal(c.name, name);
    assert.ok(c.type && c.expect && c.teamBonus, name);
    assert.ok(c.peak === null || typeof c.peak === 'string');
    assert.ok(c.bonuses.military.length + c.bonuses.other.length >= 3, name);
    assert.equal(c.techs.length, 2);
    for (const t of c.techs) assert.ok(t.name && t.effect && typeof t.minor === 'boolean');
    assert.ok(c.lacks.length <= 6);
    assert.ok(c.tree.length > 0);
    for (const u of c.units) {
      assert.ok(u.name && (u.group === 'unique' || u.group === 'regional'), name);
      assert.equal(typeof u.mechanic, 'string');
      assert.ok(Array.isArray(u.weakVs));
      assert.ok(u.delta === null || typeof u.delta === 'string');
    }
  }
});

test('unit rows: expected units, uniques first, no ships, heroes, baseline or upgrade duplicates', () => {
  const has = (n, names) => { for (const x of names) assert.ok(unitNames(n).includes(x), `${n} lacks ${x}`); };
  has('Gurjaras', ['Chakram Thrower', 'Shrivamsha Rider', 'Camel Scout', 'Camel Rider', 'Elephant Archer', 'Armored Elephant']);
  has('Hindustanis', ['Ghulam', 'Imperial Camel Rider']);
  has('Poles', ['Obuch', 'Winged Hussar']);
  has('Persians', ['War Elephant', 'Savar']);
  has('Koreans', ['War Wagon', 'Rocket Cart']);
  assert.deepEqual(unitNames('Gurjaras').slice(0, 3), ['Chakram Thrower', 'Shrivamsha Rider', 'Camel Scout']);
  for (const c of Object.values(P.civs)) {
    const names = new Set(c.units.map((u) => u.name));
    let seenRegional = false;
    for (const u of c.units) {
      assert.ok(!BASELINE_UNITS.includes(u.name) && !EXCLUDED_UNITS.includes(u.name), `${c.name} ${u.name}`);
      assert.ok(!/ship|galley|galleon|hulk|carrack|dromon|longboat|caravel|cog|demolition|fire ship/i.test(u.name), `${c.name} ${u.name}`);
      assert.ok(!/^(Elite|Heavy) /.test(u.name) || !names.has(u.name.replace(/^(Elite|Heavy) /, '')), `${c.name} ${u.name}`);
      if (u.group === 'regional') seenRegional = true;
      else assert.ok(!seenRegional, `${c.name} unique after regional`);
    }
  }
  assert.ok(!JSON.stringify(civ('Incas')).includes('Eagle'));
});

test('lacks follow LACK_ITEMS order with requires applied', () => {
  assert.deepEqual(civ('Incas').lacks.slice(0, 3), ['Knight line', 'Scout Cavalry line', 'Militia line']);
  assert.ok(civ('Koreans').lacks.includes('Mangonel line'));
  assert.ok(civ('Britons').lacks.includes('Bloodlines') && civ('Britons').lacks.includes('Thumb Ring'));
  const order = LACK_ITEMS.map((i) => i.label);
  for (const c of Object.values(P.civs)) {
    const idx = c.lacks.map((l) => order.indexOf(l));
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b), c.name);
    for (const l of c.lacks) assert.ok(!c.lacks.includes(LACK_ITEMS[order.indexOf(l)].requires), `${c.name} ${l}`);
  }
});

test('bonuses are split without dropping any', () => {
  const b = civ('Britons');
  assert.ok(b.bonuses.military.includes('Foot Archers +1/+2 range in Castle/Imperial Age'));
  assert.ok(b.bonuses.other.includes('Shepherds work +25% faster'));
  assert.equal(b.teamBonus, 'Archery Ranges work +10% faster');
  assert.ok(civ('Japanese').bonuses.other.some((x) => x.startsWith('Fishing Ships work')));
  for (const [name, c] of Object.entries(data.civs)) {
    const parsed = parseCivHelp(strings[c.help_string_id]).bonuses;
    assert.deepEqual([...civ(name).bonuses.military, ...civ(name).bonuses.other].sort(), [...parsed].sort(), name);
  }
});

test('delta exists exactly for units with a counterpart and names it', () => {
  for (const c of Object.values(P.civs)) {
    for (const u of c.units) {
      const counter = UU_COUNTERPART[u.name];
      if (!counter) { assert.equal(u.delta, null, `${c.name} ${u.name}`); continue; }
      assert.ok(u.delta.startsWith(`vs ${counter}:`), `${c.name} ${u.name}: ${u.delta}`);
      assert.ok(u.delta.split(', ').length <= 4, u.delta);
    }
  }
  assert.match(civ('Goths').units.find((u) => u.name === 'Huskarl').delta, /pierce armor/);
});

test('buildProfiles throws naming the civ for a broken civ', () => {
  const broken = (edit) => {
    const s = { ...strings };
    const id = data.civs.Britons.help_string_id;
    s[id] = edit(strings[id]);
    return () => buildProfiles(data, s, meta);
  };
  assert.throws(broken((t) => t.replace(/• Town Centers[^\n]*\n/, '').replace(/• Shepherds[^\n]*\n/, '')), /Britons/);
  assert.throws(broken((t) => t.replace('Longbowman (Foot Archer)', '')), /Britons/);
  assert.throws(broken((t) => t.replace(/• Warwolf[^\n]*/, '')), /Britons/);
  assert.throws(broken((t) => t.replace(/Archery Ranges work[^\n]*/, '')), /Britons/);
});

test('output is deterministic, small, and loads in node and in a browser', () => {
  const src = render(P);
  assert.equal(src, render(buildProfiles(data, strings, meta)));
  assert.ok(src.length < 500 * 1024);
  assert.ok(src.split('\n').length > 1000);
  const file = path.join(__dirname, '..', 'profiles-data.js');
  assert.equal(fs.readFileSync(file, 'utf8'), src);
  assert.deepEqual(require(file), P);
  const ctx = vm.createContext({});
  vm.runInContext(src, ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.PROFILES)), P);
});

test('every unique unit row has a mechanic (Ratha falls back to the shown name)', () => {
  for (const c of Object.values(P.civs)) for (const u of c.units.filter((x) => x.group === 'unique')) assert.ok(u.mechanic, `${c.name} ${u.name}`);
  assert.equal(civ('Bengalis').units.find((u) => u.name === 'Ratha').weakVs.length > 0, true);
});

test('hidden-bonuses.js decides: ship, dock and trade bonuses are other, Silk Road is minor', () => {
  const other = (n) => civ(n).bonuses.other;
  assert.ok(other('Byzantines').some((b) => b.startsWith('Fire Ships and Dromons attack')));
  assert.ok(other('Saracens').some((b) => b.startsWith('Galley-line attacks')));
  assert.ok(other('Romans').some((b) => b.startsWith('Galley-line and Dromons')));
  assert.ok(other('Varangians').some((b) => b.startsWith('Longships and Catapult Galleons')));
  assert.ok(other('Spanish').some((b) => b.startsWith('Cannon Galleons')));
  assert.equal(civ('Italians').techs.find((t) => t.name === 'Silk Road').minor, true);
});

test('owner rulings on shown and hidden bonuses', () => {
  const shown = (n, t) => assert.ok(civ(n).bonuses.military.includes(t), `${n} ${t}`);
  const hidden = (n, t) => assert.ok(civ(n).bonuses.other.includes(t), `${n} ${t}`);
  shown('Chinese', 'Technologies cost -5/10/15% in Feudal/Castle/Imperial Age');
  shown('Vietnamese', 'Enemy Town Centers are revealed at the start of the game');
  shown('Cumans', 'One additional Town Center can be built in Feudal Age');
  shown('Malay', 'Advancing to the next Age is +66% faster');
  hidden('Italians', 'Dock and University technologies cost -25%');
  hidden('Celts', 'Livestock animals within Celt unit line of sight cannot be stolen');
  hidden('Huns', 'On Nomadic maps, the first Town Center spawns a scouting Horse');
  hidden('Wu', 'Military production buildings and Docks provide +55 food when built');
  hidden('Bohemians', 'Fervor and Sanctity affect Villagers');
  hidden('Bohemians', 'Blacksmiths and Universities cost -100 wood');
  hidden('Georgians', 'Fortified Churches provide Villagers in a 9 tiles radius with +10% work rate');
  hidden('Cumans', 'Archery Ranges and Stables cost -75 wood');
});

test('unlisted economy-looking bonuses and techs stay shown', () => {
  const mil = (n, s) => assert.ok(civ(n).bonuses.military.some((b) => b.startsWith(s)), `${n} ${s}`);
  mil('Mapuche', 'Settlements can train Spearman-line and Skirmishers');
  mil('Teutons', 'Town Centers +10 garrison');
  const tech = (n, t) => civ(n).techs.find((x) => x.name === t);
  assert.equal(tech('Burgundians', 'Flemish Revolution').minor, false);
  assert.equal(tech('Malians', 'Tigui').minor, false);
  assert.equal(tech('Lithuanians', 'Hill Forts').minor, false);
});

test('a stale hidden-bonuses entry throws naming the civ and the entry', () => {
  const real = require('../hidden-bonuses.js');
  const orig = real.Britons;
  try {
    real.Britons = { bonuses: ['Gone bonus text'], techs: [] };
    assert.throws(() => buildProfiles(data, strings, meta), /Britons.*Gone bonus text/);
    real.Britons = { bonuses: [], techs: ['Gone Tech'] };
    assert.throws(() => buildProfiles(data, strings, meta), /Britons.*Gone Tech/);
  } finally {
    if (orig) real.Britons = orig; else delete real.Britons;
  }
});
