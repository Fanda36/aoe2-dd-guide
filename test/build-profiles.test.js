const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');
const meta = require('../upstream/meta.json');
const { parseCivHelp } = require('../lib/upstream.js');
const { BASELINE_UNITS, SIGNATURE_UNITS, EXCLUDED_UNITS, LACK_ITEMS, UU_COUNTERPART, ARMOR_CLASS } = require('../game-knowledge.js');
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
      assert.ok(u.name && ['signature', 'unique', 'regional'].includes(u.group), name);
      assert.equal(typeof u.mechanic, 'string');
      assert.ok(Array.isArray(u.weakVs));
      assert.ok(u.delta === null || typeof u.delta === 'string');
      assert.ok(Array.isArray(u.hiddenBonuses), `${name} ${u.name}`);
      for (const h of u.hiddenBonuses) for (const l of h.labels) assert.ok(Object.values(ARMOR_CLASS).some((a) => a.label === l), `${name} ${u.name} ${l}`);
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
  assert.deepEqual(unitNames('Gurjaras').slice(2, 5), ['Chakram Thrower', 'Shrivamsha Rider', 'Camel Scout']);
  for (const c of Object.values(P.civs)) {
    const names = new Set(c.units.map((u) => u.name));
    let seen = 0; // 0 signature, 1 unique, 2 regional
    for (const u of c.units) {
      assert.ok((u.group === 'signature' || !BASELINE_UNITS.includes(u.name)) && !EXCLUDED_UNITS.includes(u.name), `${c.name} ${u.name}`);
      assert.ok(!/ship|galley|galleon|hulk|carrack|dromon|longboat|caravel|cog|demolition|fire ship/i.test(u.name), `${c.name} ${u.name}`);
      assert.ok(!/^(Elite|Heavy) /.test(u.name) || !names.has(u.name.replace(/^(Elite|Heavy) /, '')), `${c.name} ${u.name}`);
      const rank = ['signature', 'unique', 'regional'].indexOf(u.group);
      assert.ok(rank >= seen, `${c.name} ${u.name} out of order`);
      seen = rank;
    }
    assert.deepEqual(c.units.filter((u) => u.group === 'signature').map((u) => u.name), SIGNATURE_UNITS[c.name], c.name);
    assert.equal(new Set(c.units.map((u) => u.name)).size, c.units.length, c.name);
  }
  assert.ok(![...unitNames('Incas'), ...civ('Incas').tree].some((n) => n.includes('Eagle')));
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

test('buildProfiles fails for a signature name that is neither baseline nor a regional row', () => {
  const saved = SIGNATURE_UNITS.Britons;
  SIGNATURE_UNITS.Britons = ['Longbowman'];
  try { assert.throws(() => buildProfiles(data, strings, meta), /Britons.*neither baseline nor a regional row/); } finally { SIGNATURE_UNITS.Britons = saved; }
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

test('threat rows carry scores keyed by LINES answer names', () => {
  const { LINES } = require('../matchup.js');
  const names = new Set(Object.values(LINES).flatMap((l) => l.flat()));
  let any = false;
  for (const [cn, c] of Object.entries(P.civs)) {
    for (const u of c.units) {
      assert.deepEqual(Object.keys(u.scores).filter((a) => a !== 'feudal'), ['castle', 'imperial'], `${cn} ${u.name}`);
      for (const age of Object.keys(u.scores)) {
        for (const [k, v] of Object.entries(u.scores[age])) {
          assert.ok(names.has(k), `${cn} ${u.name}: ${k}`);
          assert.equal(typeof v, 'number');
          any = true;
        }
      }
    }
  }
  assert.ok(any);
  assert.ok(civ('Britons').units.some((u) => Object.keys(u.scores.castle).length || Object.keys(u.scores.imperial).length));
  assert.ok(Object.values(P.civs).some((c) => c.units.some((u) => 'Elite Skirmisher' in u.scores.imperial)));
  for (const n of ['Ratha', 'War Chariot']) assert.ok(Object.values(P.civs).some((c) => c.units.some((u) => u.name === n && u.scores)));
});

test('feudal scores exist only for rows whose threat exists in Feudal Age', () => {
  const eagle = civ('Aztecs').units.find((u) => u.name === 'Eagle Scout');
  assert.ok(Object.keys(eagle.scores.feudal).length);
  for (const k of Object.keys(eagle.scores.feudal)) assert.ok(Object.values(require('../matchup.js').FEUDAL).flat().includes(k));
  assert.ok(civ('Aztecs').units.filter((u) => u.group === 'unique').every((u) => !('feudal' in u.scores)));
});

test('castle scores use the base threat, imperial its last upgrade form', () => {
  const { compact, score } = require('../lib/combat.js');
  const { unitName } = require('../lib/upstream.js');
  const full = (u) => unitName(strings, u).replace(/^E\. /, 'Elite ').replace(/^H\. /, 'Heavy ');
  const find = (n) => Object.values(data.data.Unit).find((u) => full(u) === n);
  const own = (c, n) => data.civs[c].Unit.map((id) => data.data.Unit[id]).find((u) => full(u) === n);
  const check = (c, base, last, castleAns, impAns, castleForm = base) => {
    const row = civ(c).units.find((u) => u.name === base);
    const threat = (n) => compact(own(c, n), n);
    assert.equal(row.scores.castle[castleAns], score(compact(find(castleAns), castleAns), threat(castleForm), 'castle'));
    assert.equal(row.scores.imperial[castleAns], score(compact(find(castleAns), castleAns), threat(last), 'imperial'));
    assert.equal(row.scores.imperial[impAns], score(compact(find(impAns), impAns), threat(last), 'imperial'));
  };
  // Aztecs' Eagle Scout is a signature row: its castle threat is the Eagle Warrior form
  check('Aztecs', 'Eagle Scout', 'Elite Eagle Warrior', 'Man-at-Arms', 'Champion', 'Eagle Warrior');
  check('Aztecs', 'Eagle Scout', 'Elite Eagle Warrior', 'Light Cavalry', 'Winged Hussar', 'Eagle Warrior');
  check('Bengalis', 'Armored Elephant', 'Siege Elephant', 'Pikeman', 'Halberdier');
});

test('unit rows carry hidden attack bonuses, merged and flagged', () => {
  const row = (c, n) => civ(c).units.find((u) => u.name === n);
  const gc = row('Italians', 'Genoese Crossbowman').hiddenBonuses;
  assert.deepEqual(gc[0], { labels: ['Cavalry', 'Elephants'], base: 5, elite: 7, group: 'unit', special: true });
  assert.ok(gc.some((h) => h.labels.includes('Camels') && h.base === 4 && h.elite === 6));
  const mam = row('Saracens', 'Mameluke').hiddenBonuses.find((h) => h.labels.includes('Cavalry'));
  assert.equal(mam.base, 9);
  const has = (c, n, label, base, elite) => assert.ok(row(c, n).hiddenBonuses.some((h) => h.labels.includes(label) && h.base === base && h.elite === elite), `${c} ${n}`);
  has('Spanish', 'Conquistador', 'Buildings', 0, 2);
  has('Berbers', 'Genitour', 'Cav archers', 0, 2);
});

test('signature rows come first and are scored against the civ best form per tier', () => {
  const { compact, score, GENERIC_TECHS } = require('../lib/combat.js');
  const { CIV_UNIT_MODS } = require('../game-knowledge.js');
  const { unitName, techName } = require('../lib/upstream.js');
  const full = (u) => unitName(strings, u).replace(/^E\. /, 'Elite ').replace(/^H\. /, 'Heavy ');
  const own = (c, n) => data.civs[c].Unit.map((id) => data.data.Unit[id]).find((u) => full(u) === n);
  const has = new Set(data.civs.Franks.Tech.map((id) => techName(strings, data.data.Tech[id])));
  const frankMissing = new Set(GENERIC_TECHS.filter((t) => !has.has(t)));
  assert.ok(frankMissing.has('Bloodlines'));
  const find = (n) => Object.values(data.data.Unit).find((u) => full(u) === n);
  const knight = civ('Franks').units[0];
  assert.equal(knight.name, 'Knight');
  assert.equal(knight.group, 'signature');
  assert.equal(knight.delta, null);
  const halb = compact(find('Halberdier'), 'Halberdier');
  assert.equal(knight.scores.imperial.Halberdier, score(halb, compact(own('Franks', 'Paladin'), 'Paladin'), 'imperial', frankMissing, CIV_UNIT_MODS.Franks));
  const pike = compact(find('Pikeman'), 'Pikeman');
  const frankKnight = compact(own('Franks', 'Knight'), 'Knight');
  assert.equal(knight.scores.castle.Pikeman, score(pike, frankKnight, 'castle', frankMissing, CIV_UNIT_MODS.Franks));
  assert.ok(knight.scores.imperial.Halberdier > 1 && knight.scores.castle.Pikeman > 1);
  // Franks lack Bloodlines, so the Knight is a weaker threat than the generic one
  assert.ok(score(pike, frankKnight, 'castle', frankMissing) > score(pike, frankKnight, 'castle'));
  // the Frankish +20% mounted HP lowers the score further, same missing set
  assert.ok(knight.scores.castle.Pikeman < score(pike, frankKnight, 'castle', frankMissing));
  assert.ok(!('feudal' in knight.scores));
  // Knight line is not a Feudal name; Scout Cavalry is
  assert.ok('feudal' in civ('Franks').units[1].scores);
  // no imperial-tier name for the civ: imperial scores use the castle form
  const scout = civ('Franks').units[1];
  assert.equal(scout.name, 'Scout Cavalry');
  assert.ok(scout.scores.imperial.Halberdier > 0);
  // promoted regional row: no duplicate, still first
  assert.deepEqual(unitNames('Berbers').slice(0, 2), ['Camel Rider', 'Scout Cavalry']);
  // the Malian Barracks-units armour bonus reaches the Militia line but not the Castle-trained Gbeto
  const xbow = compact(find('Crossbowman'), 'Crossbowman');
  const gbeto = compact(own('Malians', 'Gbeto'), 'Gbeto');
  const maa = compact(own('Malians', 'Man-at-Arms'), 'Man-at-Arms');
  assert.equal(score(xbow, gbeto, 'castle', new Set(), CIV_UNIT_MODS.Malians), score(xbow, gbeto, 'castle'));
  assert.ok(score(xbow, maa, 'castle', new Set(), CIV_UNIT_MODS.Malians) < score(xbow, maa, 'castle'));
  // unmodelled signature rows have answers but no scores
  const scorp = civ('Romans').units.find((u) => u.name === 'Scorpion');
  assert.equal(scorp.group, 'signature');
  assert.deepEqual(Object.values(scorp.scores).map((a) => Object.keys(a).length), [0, 0]);
});
