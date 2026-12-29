// Builds profiles-data.js (one profile per civ) from the upstream snapshot and game-knowledge.js.
const fs = require('node:fs');
const path = require('node:path');
const { unitName, techName, parseCivHelp, unitHelp, parseUnitHelp } = require('./lib/upstream.js');
const HIDDEN = require('./hidden-bonuses.js');
const { compact, score, GENERIC_TECHS } = require('./lib/combat.js');
const Matchup = require('./matchup.js');
const { BASELINE_UNITS, SIGNATURE_UNITS, EXCLUDED_UNITS, LACK_ITEMS, UU_COUNTERPART, CIV_NOTES, ARMOR_CLASS, IGNORED_ATTACK_CLASSES, CIV_UNIT_MODS } = require('./game-knowledge.js');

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

  // lowest-ID upstream unit with this name, compacted (null if unmodelled or unknown)
  const answerCache = {};
  const answerOf = (name) => {
    if (!(name in answerCache)) { const u = byName(name); answerCache[name] = u ? compact(u, name) : null; }
    return answerCache[name];
  };
  // last form of the upgrade chain within this civ's own units
  const lastForm = (name, land) => {
    for (;;) {
      const next = [...land.keys()].find((k) => k !== name && parentOf(k) === name);
      if (!next) return name;
      name = next;
    }
  };
  // Feudal Age threats: the base form is a FEUDAL name (Eagle Scout included).
  const feudalNames = Object.values(Matchup.FEUDAL).flat();
  // Answer-unit scores per age, keyed by LINES answer name. `missing` is the generic techs the threat's civ lacks and `mods` its CIV_UNIT_MODS (answers keep every tech and get no mods). `forms` names the threat's form per age (null: none in that age): feudal and castle names vs the castle form (feudal only when a feudal form exists); castle, imperial and tops names vs the imperial form.
  const scoresFor = (row, forms, land, missing, mods) => {
    const scores = { castle: {}, imperial: {} };
    const threatOf = (n) => (n ? compact(land.get(n), n) : null);
    const [feudalThreat, castleThreat, impThreat] = [forms.feudal, forms.castle, forms.imperial].map(threatOf);
    if (forms.feudal) scores.feudal = {};
    for (const id of Matchup.lineIds(row)) {
      const [castleNames, impNames, tops = []] = Matchup.LINES[id];
      const put = (age, names, threat) => {
        for (const n of names) {
          const a = answerOf(n);
          if (a && threat) scores[age][n] = score(a, threat, age, missing, mods);
        }
      };
      if (forms.feudal) put('feudal', Matchup.FEUDAL[id] || [], feudalThreat);
      put('castle', castleNames, castleThreat);
      put('imperial', [...castleNames, ...impNames, ...tops], impThreat);
    }
    return scores;
  };
  // Threat forms of a signature row: the civ's best name in each tier of the LINES line holding the name (Knight -> Paladin).
  const signatureForms = (name, land, fail) => {
    const id = Object.keys(Matchup.LINES).find((k) => Matchup.LINES[k].some((t) => t.includes(name)));
    if (!id) fail(`signature ${name} is in no LINES line`);
    const bestOf = (names) => [...names].reverse().find((n) => land.has(n)) || null;
    const [castleNames, impNames] = Matchup.LINES[id];
    const castle = bestOf(castleNames);
    return { feudal: Matchup.FEUDAL[id] ? bestOf(Matchup.FEUDAL[id]) : null, castle, imperial: bestOf(impNames) || castle };
  };

  // Non-base attack-class bonuses of a row: base and elite values, merged by equal values, ordered for display.
  // shortcut: civ bonuses and unique techs that raise a bonus are not applied (they already show as bonus/tech text); upgrade if values must match in-game numbers.
  const hiddenFor = (name, u, land, counter, fail) => {
    const amounts = (x) => new Map((x.Attacks || []).filter((a) => a.Amount).map((a) => [a.Class, a.Amount]));
    const base = amounts(u);
    const elite = amounts(land.get(lastForm(name, land)));
    const other = counter && amounts(counter);
    const entries = [];
    const upgraded = lastForm(name, land) !== name;
    for (const cls of new Set([...base.keys(), ...elite.keys()])) {
      if (IGNORED_ATTACK_CLASSES.includes(cls)) continue;
      const k = ARMOR_CLASS[cls];
      if (!k) fail(`${name}: attack class ${cls} is not in ARMOR_CLASS`);
      const b = base.get(cls) ?? 0;
      entries.push({ labels: [k.label], base: b, elite: upgraded ? elite.get(cls) ?? 0 : b, group: k.group, special: b !== 0 && (counter ? !(other.get(cls) >= b) : b >= 5) });
    }
    const rank = (e) => ((e.base || e.elite) < 0 ? 2 : e.group === 'unit' ? 0 : 1);
    entries.sort((a, b) => rank(a) - rank(b) || b.base - a.base || b.elite - a.elite);
    return entries.reduce((out, e) => {
      const m = out.find((o) => ['base', 'elite', 'group', 'special'].every((f) => o[f] === e[f]));
      if (m) m.labels.push(...e.labels); else out.push(e);
      return out;
    }, []);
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
    const signed = SIGNATURE_UNITS[civName] || [];
    for (const n of signed) {
      if (!land.has(n)) fail(`signature unit ${n} is not in the tree`);
      if (!BASELINE_UNITS.includes(n) && !rows.some(([r]) => r === n && !uniqueNames.has(r))) fail(`signature unit ${n} is neither baseline nor a regional row`);
    }
    const signature = signed.map((n) => [n, land.get(n), n]);
    const regional = rows.filter(([n]) => !uniqueNames.has(n) && !signed.includes(n)).map(([n, u]) => [n, u, n]);
    // Generic Blacksmith/Archery/Stable techs this civ lacks, read from its own Tech list (Husbandry is not modelled, so not listed).
    const civTechs = new Set(civ.Tech.map((id) => techName(strings, data.data.Tech[id])));
    const missing = new Set(GENERIC_TECHS.filter((t) => !civTechs.has(t)));
    const unitRows = [...signature.map((r) => [...r, 'signature']), ...unique.map((r) => [...r, 'unique']), ...regional.map((r) => [...r, 'regional'])].map(([name, u, shown, group]) => {
      const counterName = UU_COUNTERPART[shown];
      const counter = group !== 'signature' && counterName && (land.get(counterName) || byName(counterName));
      icons.units[shown] ??= u.ID;
      const h = helpOf(name).mechanic ? helpOf(name) : helpByTitle(shown);
      const row = { name: shown, group, mechanic: h.mechanic, weakVs: h.weakVs, delta: counter ? delta(u, counter, counterName) : null, hiddenBonuses: hiddenFor(name, u, land, counter, fail) };
      const forms = group === 'signature' ? signatureForms(name, land, fail)
        : { feudal: group !== 'unique' && feudalNames.includes(name) ? name : null, castle: name, imperial: lastForm(name, land) };
      row.scores = scoresFor(row, forms, land, missing, CIV_UNIT_MODS[civName] || []);
      return row;
    });

    const hasUnit = new Set(land.keys());
    for (const id of civ.Unit) hasUnit.add(fullName(unitName(strings, data.data.Unit[id])));
    const hasTech = civTechs;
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

// Row scores go out on one line each (indented JSON would triple their size): swap for tokens, then splice back.
const render = (profiles) => {
  const rows = [];
  const text = JSON.stringify(profiles, (k, v) => (k === 'scores' ? `@@scores${rows.push(v) - 1}@@` : v), 1);
  const body = text.replace(/"@@scores(\d+)@@"/g, (_, i) => JSON.stringify(rows[i]));
  return `// Generated by build-profiles.js from upstream/ and game-knowledge.js. Do not edit.
var PROFILES = ${body};
if (typeof module !== 'undefined') module.exports = PROFILES;
`;
};

if (require.main === module) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'upstream', f), 'utf8'));
  const out = render(buildProfiles(read('data.json'), read('strings.json'), read('meta.json')));
  fs.writeFileSync(path.join(__dirname, 'profiles-data.js'), out);
  console.log(`profiles-data.js: ${out.length} bytes`);
}

module.exports = { buildProfiles, render };
