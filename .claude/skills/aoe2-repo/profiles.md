# Profile build

## Pipeline

1. `npm run fetch` (`fetch-upstream.js`) resolves the SiegeEngineers/aoe2techtree master SHA and downloads `data.json` and `locales/en/strings.json`. It writes `upstream/{data,strings,meta}.json` only after every download succeeds. `meta.json` = `{sha, date}`.
2. `node build-profiles.js` merges upstream (parsed by `lib/upstream.js`) with the hand-written `game-knowledge.js` and `hidden-bonuses.js`, plus `matchup.js` and `lib/combat.js` for scores. It writes `profiles-data.js`, with each row's `scores` on one line.
3. `npm run icons` (`fetch-icons.js`) reads `P.icons` and `P.meta.sha` and downloads only the missing `icons/unit/<id>.png` and `icons/tech/<id>.png`. It has no tests.

## Schema

Top level: `{meta:{sha,date}, icons:{units:{name→id}, techs:{name→id}}, civs:{Name→civ}}`. Civ keys appear in exactly this order, asserted in `test/build-profiles.test.js`:

| Field | Source |
|---|---|
| `name` | upstream `data.civs` key |
| `type` | first line of the civ help, with "civilization" removed |
| `expect` (≤ 120 chars), `peak` (string or null) | `CIV_NOTES` in `game-knowledge.js`, required for every civ |
| `bonuses.military[]` / `bonuses.other[]` | upstream bonus lines; a line listed in `hidden-bonuses.js` `bonuses` (exact text) goes to `other` |
| `teamBonus` | upstream |
| `techs[{name,effect,minor}]` | the 2 unique techs; `minor` if listed in hidden `techs` |
| `units[]` | rows, see below |
| `lacks[]` (≤ 6) | `LACK_ITEMS` the civ has none of; an item whose `requires` is already lacking is skipped |
| `tree[]` | land units the civ can train, minus `EXCLUDED_UNITS`, Villager and Trade Cart |

Two terms:

- **Civ hidden bonus**: a civ bonus line listed in `hidden-bonuses.js`. The card shows it in the Other panel.
- **Unit hidden bonus**: an attack bonus against an armor class from upstream `Attacks`. It is hidden because the game tooltip doesn't show the number. No hand-kept list.

Unit row fields:

- `name`, and `group`: `signature` rows first, then `unique`, then `regional`.
  - `SIGNATURE_UNITS` in `game-knowledge.js` (hand-kept, 1-2 names per civ, exactly the upstream civs) lists what a 1000 ELO opponent most often fields. A `BASELINE_UNITS` name becomes a new row; a regional name promotes the existing row, so no duplicate. Rows keep table order; `delta` is null.
  - Threat forms are per tier: the civ's best name in each tier of the `LINES` line holding the name (Franks Knight scores against Knight in Castle and Paladin in Imperial; `lastForm()` does not follow Knight, Cavalier, Paladin). Feudal is the best `FEUDAL` name of that line, only if the line is in `FEUDAL`. When the civ has no Imperial-tier name in the line (Franks Scout Cavalry), the Castle form is used for Imperial. A tier with no form at all leaves that age's scores empty. The build fails for a signature name that is neither a `BASELINE_UNITS` name nor a non-unique regional row.
- `mechanic` and `weakVs[]`, from the unit help at `LanguageNameId + 21000`. When that text is missing, the build looks the help up by title.
- `delta`: the stat diff against the `UU_COUNTERPART` unit, or null.
- `scores{feudal?:{answer:n}, castle:{answer:n}, imperial:{answer:n}}`, for every answer name in `LINES[lineIds(row)]`. `feudal` exists only for non-unique rows whose base form is a `FEUDAL` name (Eagle Scout included), and for signature rows whose line has a Feudal form; its keys are the `FEUDAL` names of the row's lines, scored against the base threat at age `feudal`; other rows have no `feudal` key. Castle scores are against the base threat, imperial scores against the last form of its upgrade chain; signature rows use the per-tier forms above.
- `hiddenBonuses[{labels, base, elite, group, special}]`: unit hidden bonuses, from the row's own upstream `Attacks`.
  - Non-zero classes except `IGNORED_ATTACK_CLASSES` (3 and 4 are base pierce and melee; 39 is the Royal Heirs-only −3 on mounted units). Negatives are kept.
  - `labels` and `group` ('unit' | 'structure') come from `ARMOR_CLASS` in `game-knowledge.js`. The build throws on a class in neither table, and `test/game-knowledge.test.js` checks that every upstream class is covered.
  - `base` is the row's value. `elite` is the value on the last form of the upgrade chain, as imperial scores use, and equals `base` without an upgrade.
  - `special` is true when the `UU_COUNTERPART` unit lacks the bonus or has less. Without a counterpart, it is true when base ≥ 5.
  - Entries with equal `base`, `elite`, `group` and `special` merge their labels. Order: unit group biggest first, then structure, negatives last.
  - Base stats only: no civ bonuses or unique techs.

Apart from signature rows, a unit becomes a row only if it is a land unit (`Trait` not 2 or 3), is not in `EXCLUDED_UNITS` or `BASELINE_UNITS`, and is not an upgrade of a unit the civ already has. Upgrade names: "E." and "H." expand to Elite and Heavy, and `UPGRADE_OF` covers names that don't follow the "Elite X" pattern.

## Combat model (lib/combat.js)

- `score(A, B, age, missingB?, modsB?)` is the cost of B's army destroyed per unit of A's cost lost, clamped to [0.1, 10].
- It returns `null` when a unit is missing, has no attack, or has cost ≤ 0 or HP ≤ 0, and for any `UNMODELLED` mechanic (matched on the base name).
- Ages are `none`, `feudal`, `castle`, `imperial`. Generic upgrades are per tech in `TECHS`: Forging line (melee), Fletching line (pierce and range), Scale/Chain/Plate Mail (infantry), Barding (cavalry), Archer Armor (archers, cav archers, gunpowder), Thumb Ring and Bloodlines (+20 HP, mounted). Feudal is the first tier of each Blacksmith line, castle the first two plus Thumb Ring and Bloodlines, imperial all. Bloodlines and Thumb Ring apply only from `castle`.
- Missing techs (threat side only): `upgraded()`, `damage()` and `score()` take a `missing` set of tech names (`missingB` for the B side, the threat); default is none missing. `build-profiles.js` derives it per civ from its upstream `Tech` list against `GENERIC_TECHS`, so Frankish Knights have no Bloodlines. Answer units (side A) keep every tech: the user's own civ is not modelled. Husbandry is not modelled, so a civ lacking it is not weakened.
- Civ unit mods (threat side only): `CIV_UNIT_MODS` in `game-knowledge.js` maps a civ to entries `{source, units | groups, ages, hp, cost, reload, armM, armP, range, atk}`. `source` is the exact upstream bonus line and every number must appear in it (tested). Target by `groups` (combat groups `infantry`, `cavalry`, `cavArcher`, `footArcher`, `gunpowder`) and/or `units` (names without "Elite "/"Heavy "). `ages` lists the ages it applies to (`none` = Dark); each stat is a number for all of them or an array parallel to `ages`. `hp` is +% base HP, `cost` is -%, `reload` is attack +% faster, `armM`/`armP`/`range`/`atk` are flat. `build-profiles.js` passes the threat civ's entries to `score()` (`modded()` runs first in `upgraded()`, so % apply to base values); answers (side A) get none (decision 7). Stable units are approximated by group (Elephants count as Stable); Barracks units are approximated by group except Malians, whose entry lists them by name (Gbeto excluded); building attack, speed and other bonuses stay unmodelled (`shortcut:` comments in the table).
- Kiting: a ranged unit with a range lead over a melee one kites when its speed is at least the melee unit's. Equal-ish speed (ratio in [1.0, 1.05), e.g. archers vs the Militia line, both 0.96 upstream) kites only against foot melee (infantry group) and lets the melee side land `KITE_EQUAL_TAKEN` of its damage. Against mounted melee (Knights) only a ratio of 1.05 or more kites; it keeps `KITE_TAKEN` everywhere.
- The constants, generic upgrades per unit group, and the reason for each shortcut are documented inline in the file. Read them there and keep the `shortcut:` comments.

## Guards and data tests

- The build throws, naming the civ, on any of:
  - fewer than 3 bonuses;
  - no unique unit;
  - a unique-tech count other than 2;
  - no team bonus;
  - a stale `hidden-bonuses.js` entry;
  - a missing tech id.
- `test/build-profiles.test.js` checks that:
  - the committed file equals a fresh build and the build is deterministic;
  - the file is under 500 KB and loads in Node and in a vm browser context;
  - every score is a number;
  - specific bonuses sit in a fixed panel.
- `test/game-knowledge.test.js` checks that:
  - every table name exists upstream (a `Name (…)` suffix is allowed);
  - `UU_COUNTERPART` values are in `BASELINE_UNITS` or null;
  - `SIGNATURE_UNITS` covers exactly the upstream civs, 1-2 names each, every name in the civ's tree (the build itself fails on a name that is neither baseline nor one of its regional rows);
  - `CIV_NOTES` covers exactly the upstream civs;
  - each `LACK_ITEMS` entry is available to more than half the civs;
  - there are at most 15 `peak`s;
  - notes name only units and techs the civ has, and use only numbers from its help text.
- `test/matchup.test.js`:
  - every `weakVs` term must be in `TERMS` or `IGNORE`;
  - every `LINES` name must be in some tree or in `BASELINE_UNITS`.
- `test/upstream.test.js` parses the real snapshot. `test/fetch-upstream.test.js` uses a fake `get` and a temp dir.

## Audit (test/audit.test.js)

For each row and each of its lines, the test reads up to three scores: the last `FEUDAL` name (rows with `scores.feudal`), the last castle name, and the first of `tops || imperial` names. If the highest of the scores present is below 0.8, that pair must be in `AUDIT_EXCEPTIONS`, keyed `<threat>|<line>` where `<threat>` is the plain unit name when every civ with a row of that name disagrees on the line, else `<Civ>|<name>` once per disagreeing civ (so one civ's bonus never hides another civ's score). Its reason must be exactly `weak vs "<term>"`, or `audited override` when the row has an `OVERRIDES` entry. Entries that no longer disagree fail as stale.

The failure output lists only `missing` and `stale` keys, and a second assertion then checks the reason strings. To reconcile, add every missing pair with its generated reason and delete every stale one.
