// Build-time estimate of how cost-efficiently unit A beats unit B at an age. Pure: no I/O.

const CAP = 10; // score is clamped to [1/CAP, CAP] so one-sided matchups stay readable
const ARMY = 2000; // total resources per side, so the cheaper unit fields more bodies
const FRONTAGE = 10; // melee units that reach a massed target at once (shortcut: no terrain or formation)
const KITE_TAKEN = 0.25; // share of damage a kited melee side still lands (shortcut: no micro model)
const KITE_EQUAL_TAKEN = 0.3; // share a melee side lands against equal-speed kiting (shortcut: one flat stop-and-shoot rhythm, tune per unit pair if pins drift)
const KITE_SPEED = 1.05; // speed ratio a ranged unit needs over a melee one to kite it cleanly
const SPLASH_MAX = 4; // cap on targets one splash shot hits in a mass
const DT = 0.1; // fight step in seconds
const MAX_T = 300; // fight cut-off in seconds; stalemates are scored on damage done so far

// Units whose mechanics this model cannot express: normalised names (no "Elite "/"Heavy ", no trailing "(...)").
const UNMODELLED = new Set([
  // charge attacks
  'Coustillier', 'Urumi Swordsman', 'Shrivamsha Rider', 'Iron Pagoda', 'Fire Lancer', 'Hearth Troop',
  'Jomsviking', 'Bolas Rider', 'Xianbei Raider', 'Samurai',
  // multiple projectiles per shot
  'Chu Ko Nu', 'Organ Gun', 'Kipchak', 'War Chariot', 'Fire Archer', 'Rocket Cart',
  // pass-through projectiles
  'Scorpion', 'Ballista Elephant', 'Chakram Thrower',
  // trample or melee splash
  'War Elephant', 'Battle Elephant', 'Ghulam', 'Ibirapema Warrior', 'Cataphract',
  // armour-ignoring or armour-stripping attacks
  'Leitis', 'Composite Bowman', 'Obuch',
  // conversion or healing
  'Monk', 'Missionary', 'Warrior Priest',
  // suicide attack
  'Flaming Camel',
  // special projectile (upstream accuracy is 0)
  'Grenadier',
]);

// Generic upgrades, one entry per tech so a civ missing it can skip it: [name, first age, effect, armour line].
// An armour tech only reaches units of its line; the others reach every unit that already benefits from their effect type.
const AGE_RANK = { none: 0, feudal: 1, castle: 2, imperial: 3 };
const TECHS = [
  ['Forging', 1, { melee: 1 }], ['Iron Casting', 2, { melee: 1 }], ['Blast Furnace', 3, { melee: 2 }],
  ['Fletching', 1, { pierce: 1, range: 1 }], ['Bodkin Arrow', 2, { pierce: 1, range: 1 }], ['Bracer', 3, { pierce: 1, range: 1 }],
  ['Scale Mail Armor', 1, { armM: 1, armP: 1 }, 'infantry'], ['Chain Mail Armor', 2, { armM: 1, armP: 1 }, 'infantry'], ['Plate Mail Armor', 3, { armM: 1, armP: 2 }, 'infantry'],
  ['Scale Barding Armor', 1, { armM: 1, armP: 1 }, 'cavalry'], ['Chain Barding Armor', 2, { armM: 1, armP: 1 }, 'cavalry'], ['Plate Barding Armor', 3, { armM: 1, armP: 2 }, 'cavalry'],
  ['Padded Archer Armor', 1, { armM: 1, armP: 1 }, 'archer'], ['Leather Archer Armor', 2, { armM: 1, armP: 1 }, 'archer'], ['Ring Archer Armor', 3, { armM: 1, armP: 2 }, 'archer'],
  ['Thumb Ring', 2, { ring: true }], ['Bloodlines', 2, { hp: 20 }],
];
// shortcut: Husbandry (mounted speed) is not modelled, so a civ lacking it is not weakened; upgrade when the model uses speed upgrades.
const GENERIC_TECHS = TECHS.map(([name]) => name);
const ARMOUR_LINE = { infantry: 'infantry', cavalry: 'cavalry', footArcher: 'archer', cavArcher: 'archer', gunpowder: 'archer' };
// Summed effect of the techs researched by `age` and not in `missing`, for a unit of armour line `line`.
const upgradesFor = (age, line, missing) => TECHS.reduce((up, [name, from, effect, armourLine]) => {
  if (from > AGE_RANK[age] || missing.has(name) || (armourLine && armourLine !== line)) return up;
  for (const [k, v] of Object.entries(effect)) up[k] = k === 'ring' ? v : (up[k] || 0) + v;
  return up;
}, { melee: 0, pierce: 0, range: 0, armM: 0, armP: 0, hp: 0, ring: false });

const baseName = (name) => name.replace(/^(Elite|Heavy) /, '').replace(/ \(.*\)$/, '');
const byClass = (list) => Object.fromEntries(list.map((x) => [x.Class, x.Amount]));
const GROUPS = [[20, 'siege'], [23, 'gunpowder'], [28, 'cavArcher'], [1, 'infantry'], [8, 'cavalry'], [30, 'cavalry'], [15, 'footArcher']];
const groupOf = (armour) => (GROUPS.find(([c]) => c in armour) || [0, 'none'])[1];

function compact(u, name) {
  if (UNMODELLED.has(baseName(name))) return null;
  const armour = byClass(u.Armours);
  return {
    name, group: groupOf(armour), hp: u.HP, atk: byClass(u.Attacks), armour, range: u.Range,
    reload: u.ReloadTime, speed: u.Speed, acc: u.AccuracyPercent, blast: u.BlastWidth,
    cost: Object.values(u.Cost).reduce((s, v) => s + v, 0),
  };
}

// Applies a civ's CIV_UNIT_MODS entries (game-knowledge.js) for `age` to a compacted unit. Percent HP/cost/reload apply to base values.
function modded(u, age, mods) {
  const out = { ...u, armour: { ...u.armour }, atk: { ...u.atk } };
  for (const m of mods) {
    const i = m.ages.indexOf(age);
    if (i < 0 || !(m.units?.includes(baseName(u.name)) || m.groups?.includes(u.group))) continue;
    const v = (f) => (Array.isArray(m[f]) ? m[f][i] : m[f]) || 0;
    out.hp *= 1 + v('hp') / 100;
    out.cost *= 1 - v('cost') / 100;
    out.reload /= 1 + v('reload') / 100;
    out.range += v('range');
    if (4 in out.armour) out.armour[4] += v('armM');
    if (3 in out.armour) out.armour[3] += v('armP');
    for (const c of [3, 4]) if (out.atk[c] > 0) out.atk[c] += v('atk');
  }
  return out;
}

// `missing`: names of generic techs the unit's civ lacks (default: none, it has them all). `mods`: the unit's civ's CIV_UNIT_MODS (default: none).
function upgraded(u, age, missing = new Set(), mods = []) {
  u = modded(u, age, mods);
  const g = u.group;
  const up = upgradesFor(age, ARMOUR_LINE[g], missing);
  const armour = { ...u.armour };
  const atk = { ...u.atk };
  let { hp, range, acc } = u;
  if (g !== 'siege' && g !== 'none') {
    if (4 in armour) armour[4] += up.armM;
    if (3 in armour) armour[3] += up.armP;
  }
  if ((g === 'infantry' || g === 'cavalry') && 4 in atk) atk[4] += up.melee;
  if (g === 'footArcher' || g === 'cavArcher') {
    if (3 in atk) atk[3] += up.pierce;
    range += up.range;
    if (up.ring && !(atk[15] > 0)) acc = 100; // skirmishers (bonus vs archers) get no Thumb Ring
  }
  if (g === 'cavalry' || g === 'cavArcher') hp += up.hp; // Bloodlines
  return { ...u, atk, armour, hp, range, acc };
}

const hasAttack = (u) => u.reload > 0 && Object.values(u.atk).some((v) => v > 0);
const rawDamage = (a, b) => Math.max(1, Object.entries(a.atk).reduce((s, [c, v]) => (c in b.armour ? s + Math.max(0, v - b.armour[c]) : s), 0));

// `missingB`, `modsB`: generic techs the B side's civ lacks and its CIV_UNIT_MODS; side A always has every tech and no mods (the user's own civ is not modelled).
function damage(a, b, age, missingB, modsB) {
  return rawDamage(upgraded(a, age), upgraded(b, age, missingB, modsB));
}

const isMelee = (u) => u.range < 2;
const kites = (x, y) => !isMelee(x) && isMelee(y) && x.range > y.range && (x.speed >= y.speed * KITE_SPEED || (y.group === 'infantry' && x.speed >= y.speed));
const taken = (kiter, melee) => (!kites(kiter, melee) ? 1 : kiter.speed >= melee.speed * KITE_SPEED ? KITE_TAKEN : KITE_EQUAL_TAKEN);
// shortcut: missed arrows that hit neighbours are not counted, upgrade if accuracy matters for dense armies.
const dps = (x, y) => (hasAttack(x)
  ? (rawDamage(x, y) * x.acc / 100 / x.reload) * (x.range >= 2 && x.blast > 0 ? Math.min(SPLASH_MAX, 1 + 2 * x.blast) : 1)
  : 0);

function score(a, b, age, missingB, modsB) {
  if (!a || !b || !hasAttack(a) || a.cost <= 0 || b.cost <= 0 || a.hp <= 0 || b.hp <= 0) return null;
  const ua = upgraded(a, age);
  const ub = upgraded(b, age, missingB, modsB);
  const kitA = kites(ua, ub);
  const kitB = kites(ub, ua);
  const dpsA = dps(ua, ub) * taken(ub, ua);
  const dpsB = dps(ub, ua) * taken(ua, ub);
  let head = 0; // seconds the longer-ranged side fires alone while the other closes
  let alone = null;
  if (!kitA && !kitB && ua.range !== ub.range) {
    const [far, near] = ua.range > ub.range ? [ua, ub] : [ub, ua];
    if (far.range >= 2) {
      head = (far.range - near.range) / near.speed;
      alone = far;
    }
  }
  const hpA0 = (ARMY / ua.cost) * ua.hp;
  const hpB0 = (ARMY / ub.cost) * ub.hp;
  let hpA = hpA0;
  let hpB = hpB0;
  const shooters = (u, pool) => { const n = Math.ceil(pool / u.hp); return isMelee(u) ? Math.min(n, FRONTAGE) : n; };
  for (let t = 0; t < MAX_T && hpA > 0 && hpB > 0; t += DT) {
    const hitB = alone === ua || t >= head ? shooters(ua, hpA) * dpsA * DT : 0;
    const hitA = alone === ub || t >= head ? shooters(ub, hpB) * dpsB * DT : 0;
    hpA = Math.max(0, hpA - hitA);
    hpB = Math.max(0, hpB - hitB);
  }
  const lostA = (hpA0 - hpA) / hpA0;
  const lostB = (hpB0 - hpB) / hpB0;
  const ratio = lostA === 0 ? CAP : lostB / lostA;
  return Math.round(Math.min(CAP, Math.max(1 / CAP, ratio)) * 10) / 10;
}

module.exports = { compact, score, damage, upgraded, GENERIC_TECHS, UNMODELLED, CAP };
