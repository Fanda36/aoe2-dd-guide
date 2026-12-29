# Matchup card runtime

## Load order

`index.html` loads `profiles-data.js` → `matchup.js` → `ui.js` as plain scripts, then an inline IIFE wires up the pickers, the hash and the keyboard. `test/index.test.js` asserts that exact src list. `ui.js` gets `Matchup` from `require` in Node and from the global in the browser, so `matchup.js` loads first. `lib/combat.js` runs at build time only, so scores reach the card precomputed in `profiles-data.js`. The fields the card reads are in [profiles.md](profiles.md) § schema.

## Answers (matchup.js)

- `lineIds(row)` returns `OVERRIDES[row.name]` if present. Otherwise it maps each `weakVs` term through `TERMS`, deduplicated in first-seen order. An unmapped term throws `Unmapped weak-vs term`, unless the term is in `IGNORE`.
- `answers(userProfile, row)` picks, for each line, the best name the user's `tree` has in the castle tier and in the imperial tier (`LINES[id] = [castle, imperial, tops?]`, weakest to best), plus `feudal`: the best name from `FEUDAL[id]` (Feudal Age names, exported; lines missing from it give `null`). Lines with no castle and no imperial name are skipped, even if the user has the Feudal name. `missingTop` uses `tops`, else the last imperial name, else the last castle name.
- `AUDIT_EXCEPTIONS[key][lineId]`, where `key` is a plain unit name or `<Civ>|<name>` ([profiles.md](profiles.md) § audit), lists pairs where the combat model disagrees with the game's weak-vs text. The card hides their score.

## Score badge (ui.js)

- Answers sort by score, best first. Unscored answers keep their order and go last.
- Past `MAX_ANSWERS = 3`, an answer gets the `extra` class.
- Each answer reads as a chain of its non-null `feudal`, `castle`, `imperial` names joined with ` → `, consecutive repeats collapsed (`Spearman → Pikeman → Halberdier`; null feudal absent).
- The tooltip lists `Feudal ×n` (when the row has `scores.feudal` for the line's feudal name), then Castle, then Imperial, then the estimate text ("estimate: equal resources, generic Blacksmith/Bloodlines/Thumb Ring, their civ bonuses applied, yours not"; their missing techs count as their civ bonuses). The badge itself is unchanged.
- The badge shows the imperial score of `imperial || castle`, else the castle score.
- `fmt` hard-codes `n >= 10` → `×10+`. That 10 is a copy of `CAP` in `lib/combat.js`; change both together.
- The badge is hidden for `AUDIT_EXCEPTIONS` pairs listed under the plain unit name or under `<opponent civ>|<name>`; other civs' same-named rows keep it. The line id is found by reverse lookup in `LINES`.
- `fmt` would throw on a `null` score. `test/build-profiles.test.js` requires every stored score to be a number, so it catches this first.

## Hidden bonus line (ui.js)

- `unitRow` renders a `Hidden bonus` line inside `.u-info`, under mechanic and delta. It appears only when `hiddenBonuses` is non-empty.
- Each chip reads `+5 Cavalry, Elephants · elite +7`. The elite part is dropped when it equals the base.
- Classes: `special` (accent, bold) only for a unit-group bonus that is positive and special. `structure` is muted. `neg` is the warning tone.
- All text goes through `esc`. The chip text is the only information, so nothing is tooltip-only.
- On narrow screens regional rows hide `.u-info`, so their chips show only in the wide layout.

## Signature rows (ui.js)

- Rows with `group: 'signature'` come first in `units`, so they lead "Units to watch" (`MAX_UNITS` stays 4). `unitRow` tags them `common`, like `unique` rows get `unique`.
- index.html mutes their tag (`.signature .tag`). Only `.regional .u-info` is hidden on narrow screens, so signature rows keep their `.u-info` there.
- `test/check.test.js` pins their answers: Franks Knight by Pikeman line or Camel, Britons Archer and Mongols Cavalry Archer by Skirmisher, for every civ whose tree has that line.

## Constraints the card tests enforce

- All text goes through `esc`. Civ lookup uses `Object.hasOwn`, so `__proto__` and `constructor` give the unknown card.
- Every unit and tech in the profiles has an `icons/` file. The failure message says to run `npm run icons`.
- Banned card words: Strategy, Timing, difficulty.
- Section order is fixed. Other bonuses never sit inside `<details>`, and no `<details>` is rendered `open`; index.html opens them itself on wide screens.
- `test/index.test.js` regex-checks:
  - the `typeof PROFILES === 'undefined'` guard;
  - `ArrowDown` and `hashchange`;
  - the `^[a-z]$` jump key;
  - the 480px media block and `@container card`;
  - font sizes ≥ 0.8rem.
- ui tests build fake profiles by spreading real ones, and one test temporarily mutates `AUDIT_EXCEPTIONS`.
- `test/check.test.js` renders every civ pair (≥ 3080). It asserts that answers come from your own tree and that every row has a non-empty `weakVs` or an `OVERRIDES` entry. It also holds known pitfalls: no Eagle or Militia for Incas, no Mangonel for Koreans, Centurion never answered by archers.
