// Builds profiles-data.js (one profile per civ) from the upstream snapshot and game-knowledge.js.
const fs = require('node:fs');
const path = require('node:path');
const { unitName, techName, parseCivHelp, unitHelp, parseUnitHelp } = require('./lib/upstream.js');
const HIDDEN = require('./hidden-bonuses.js');
const { BASELINE_UNITS, EXCLUDED_UNITS, LACK_ITEMS, UU_COUNTERPART, CIV_NOTES } = require('./game-knowledge.js');

// Upstream abbreviates some names ("E. Shrivamsha Rider"); the shared shape uses the full form.
const fullName = (n) => n.replace(/^E\. /, 'Elite ').replace(/^H\. /, 'Heavy ');
// Upgrade names that do not follow the "Elite X"/"Heavy X" pattern: upgrade -> base unit.
const UPGRADE_OF = { 'Siege Elephant': 'Armored Elephant', 'Eagle Warrior': 'Eagle Scout' };
const parentOf = (n) => UPGRADE_OF[n] || n.replace(/^(Elite|Heavy) /, '');

const STATS = [['HP', 'HP'], ['Attack', 'attack'], ['MeleeArmor', 'melee armor'], ['PierceArmor', 'pierce armor'], ['Range', 'range'], ['Speed', 'speed']];
const COST_KEYS = [['Food', 'F'], ['Wood', 'W'], ['Gold', 'G'], ['Stone', 'S']];
const fmtCost = (c) => COST_KEYS.filter(([k]) => c[k]).map(([k, s]) => `${c[k]}${s}`).join(' ') || 'free';
const num = (n) => Math.round(n * 100) / 100;

function delta(unit, counter, counterName) {
  const diffs = STATS.filter(([k]) => unit[k] !== counter[k])
    .map(([k, label]) => ({ label, d: unit[k] - counter[k], rel: Math.abs(unit[k] - counter[k]) / Math.max(unit[k], counter[k]) }))
    .sort((a, b) => b.rel - a.rel)
    .slice(0, 3)
    .map(({ label, d }) => `${d > 0 ? '+' : '-'}${num(Math.abs(d))} ${label}`);
  const cost = fmtCost(unit.Cost) === fmtCost(counter.Cost) ? 'same cost' : `cost ${fmtCost(unit.Cost)} (${counterName} ${fmtCost(counter.Cost)})`;
  return `vs ${counterName}: ${[...diffs, cost].join(', ')}`;
}

function buildProfiles(data, strings, meta) {
  const units = Object.values(data.data.Unit);
  const byName = (name) => units.find((u) => fullName(unitName(strings, u)) === name);
  const helpCache = {};
  const helpOf = (name) => {
    if (!(name in helpCache)) {
      const u = units.find((x) => fullName(unitName(strings, x)) === name && unitHelp(strings, x));
      helpCache[name] = (u && parseUnitHelp(unitHelp(strings, u))) || { mechanic: '', weakVs: [] };
    }
    return helpCache[name];
  };

  // units whose own help string is missing (Bengali "Ratha (Ranged)"): find it by its title
  const helpByTitle = (shown) => {
    const text = Object.values(strings).find((x) => typeof x === 'string' && x.startsWith(`Create <b>${shown}</b>`));
    return (text && parseUnitHelp(text)) || { mechanic: '', weakVs: [] };
  };

  const civs = {};
  // name -> upstream id, for the icon files fetch-icons.js stores as icons/unit/<id>.png and icons/tech/<id>.png
  const icons = { units: {}, techs: {} };
  for (const [civName, civ] of Object.entries(data.civs)) {
    const help = parseCivHelp(strings[civ.help_string_id]);
    const fail = (why) => { throw new Error(`${civName}: ${why}`); };
    if (help.bonuses.length < 3) fail(`only ${help.bonuses.length} bonuses`);
    if (!help.uniqueUnits.length) fail('no unique unit');
    if (help.uniqueTechs.length !== 2) fail(`${help.uniqueTechs.length} unique techs, expected 2`);
    if (!help.teamBonus) fail('no team bonus');

    const hidden = HIDDEN[civName] || { bonuses: [], techs: [] };
    for (const b of hidden.bonuses) if (!help.bonuses.includes(b)) fail(`hidden-bonuses.js entry not found in bonuses: ${b}`);
    for (const t of hidden.techs) if (!help.uniqueTechs.some((x) => x.name === t)) fail(`hidden-bonuses.js entry not found in techs: ${t}`);

    // land military units this civ can train, deduplicated by name
    const land = new Map();
    for (const id of civ.Unit) {
      const u = data.data.Unit[id];
      const name = fullName(unitName(strings, u));
      if (u.Trait === 2 || u.Trait === 3 || EXCLUDED_UNITS.includes(name) || ['Villager', 'Trade Cart'].includes(name)) continue;
      if (!land.has(name)) land.set(name, u);
      icons.units[name] ??= u.ID;
    }
    const hasLine = (name) => {
      for (let p = parentOf(name); p !== name; name = p, p = parentOf(p)) if (land.has(p)) return true;
      return false;
    };
    const rows = [...land].filter(([name]) => !BASELINE_UNITS.includes(name) && !hasLine(name));

    const isUnique = (name, uu) => name === uu || name.startsWith(`${uu} (`);
    const unique = help.uniqueUnits.flatMap((uu) => rows.filter(([n]) => isUnique(n, uu.name)).map(([n, u]) => [n, u, uu.name]));
    const uniqueNames = new Set(unique.map(([n]) => n));
    const regional = rows.filter(([n]) => !uniqueNames.has(n)).map(([n, u]) => [n, u, n]);
    const unitRows = [...unique.map((r) => [...r, 'unique']), ...regional.map((r) => [...r, 'regional'])].map(([name, u, shown, group]) => {
      const counterName = UU_COUNTERPART[shown];
      const counter = counterName && (land.get(counterName) || byName(counterName));
      icons.units[shown] ??= u.ID;
      const h = helpOf(name).mechanic ? helpOf(name) : helpByTitle(shown);
      return { name: shown, group, mechanic: h.mechanic, weakVs: h.weakVs, delta: counter ? delta(u, counter, counterName) : null };
    });

    const hasUnit = new Set(land.keys());
    for (const id of civ.Unit) hasUnit.add(fullName(unitName(strings, data.data.Unit[id])));
    const hasTech = new Set(civ.Tech.map((id) => techName(strings, data.data.Tech[id])));
    const lacked = new Set();
    const lacks = [];
    for (const it of LACK_ITEMS) {
      const has = it.names.some((n) => (it.kind === 'unit' ? hasUnit : hasTech).has(n));
      if (has) continue;
      lacked.add(it.label);
      if (!it.requires || !lacked.has(it.requires)) lacks.push(it.label);
    }

    for (const t of help.uniqueTechs) {
      // upstream hyphenates long tech-tree labels ("Circum- navigation")
      const id = civ.Tech.find((i) => techName(strings, data.data.Tech[i]).replace(/- /g, '') === t.name);
      if (id === undefined) fail(`no tech id for ${t.name}`);
      icons.techs[t.name] = id;
    }

    const notes = CIV_NOTES[civName];
    civs[civName] = {
      name: civName,
      type: help.type,
      expect: notes.expect,
      peak: notes.peak || null,
      bonuses: { military: help.bonuses.filter((b) => !hidden.bonuses.includes(b)), other: help.bonuses.filter((b) => hidden.bonuses.includes(b)) },
      teamBonus: help.teamBonus,
      techs: help.uniqueTechs.map((t) => ({ name: t.name, effect: t.effect, minor: hidden.techs.includes(t.name) })),
      units: unitRows,
      lacks: lacks.slice(0, 6),
      tree: [...land.keys()].filter((n) => n !== 'Villager'),
    };
  }
  return { meta: { sha: meta.sha, date: meta.date }, icons, civs };
}

const render = (profiles) => `// Generated by build-profiles.js from upstream/ and game-knowledge.js. Do not edit.
var PROFILES = ${JSON.stringify(profiles, null, 1)};
if (typeof module !== 'undefined') module.exports = PROFILES;
`;

if (require.main === module) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'upstream', f), 'utf8'));
  const out = render(buildProfiles(read('data.json'), read('strings.json'), read('meta.json')));
  fs.writeFileSync(path.join(__dirname, 'profiles-data.js'), out);
  console.log(`profiles-data.js: ${out.length} bytes`);
}

module.exports = { buildProfiles, render };
