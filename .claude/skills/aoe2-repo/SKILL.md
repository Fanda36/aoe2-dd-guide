---
name: aoe2-repo
description: How this AoE2 matchup repo works and how to change it safely. Use before changing the matchup card, counters or ×scores, civ profiles, adding a civ or upstream patch, the civ picker or its match stats, or when a test goes red.
---

# AoE2 matchup repo

README.md holds user-facing behaviour, the file table and the commands; read it for those. Tests are `npm test` (`node --test`).

Two pages share one civ source (`upstream/`):

- **Matchup card** (`index.html`): reads the generated `profiles-data.js` as a `<script>` global, so it works from `file://`.
- **Civ picker** (`picker.html`): `fetch`es the generated `picker-data.json`, so it needs http (`npm run serve`).

## Rules that hold everywhere

- **Generated files change only by regenerating:** `profiles-data.js`, `picker-data.json`, `upstream/*.json`, `icons/**`. Edit the generator or its hand-written inputs, regenerate, and commit output with input.
- **Freshness is tested.** `test/build-profiles.test.js` fails unless the committed `profiles-data.js` is byte-for-byte a fresh build. Any edit to `build-profiles.js`, `game-knowledge.js`, `hidden-bonuses.js`, `matchup.js` (`LINES`/`TERMS`/`OVERRIDES` feed `scores`) or `lib/combat.js` needs a rebuild.
- **`npm run build` = `node build-profiles.js && node --test`.** It writes `profiles-data.js` even when the tests after it go red; a thrown build error skips the tests.
- **Browser modules are UMD-style IIFEs** (`matchup.js`, `ui.js`, `picker-logic.js`): `module.exports` in Node, a global (`Matchup`, `UI`, `PickerLogic`) in the browser, loaded by plain `<script>` tags. `lib/*.js` and the build/fetch scripts are CommonJS, Node only.
- **Page tests read HTML as text.** `test/index.test.js` and `test/picker-page.test.js` regex-match script srcs, handler names, element ids, option order, literal copy and font sizes ≥ 0.8rem. Read the test before reformatting a page.
- **Network lives only in fetch scripts** (`npm run fetch`, `npm run icons`, `npm run stats:fetch`); tests inject fakes. Picker tests run real DuckDB (`npm install` once).

## Recipes

- **Wrong counter for one unit.** Inspect first:
  `node -e "const P=require('./profiles-data.js'),M=require('./matchup.js');const r=P.civs['<Civ>'].units.find(u=>u.name==='<Unit>');console.log(r.weakVs,M.lineIds(r),r.scores)"`
  Then pick the table by symptom:
  - Wrong line for this one unit → `OVERRIDES` in `matchup.js`.
  - Wrong line for every unit with that weak-vs text → `TERMS`.
  - Wrong unit within a line → the `LINES` tiers.
  - Score wrong or hidden → `lib/combat.js` or `AUDIT_EXCEPTIONS`.

  After the fix: `npm run build`, reconcile `AUDIT_EXCEPTIONS` ([profiles.md](profiles.md) § audit), and add the pair as a pitfall in `test/check.test.js`. Done when the one-liner prints the intended lines and `npm test` is green.
- **Change the score model** (`lib/combat.js`): same rebuild and audit reconcile. `test/combat.test.js` pins known castle/imperial matchups and requires every `UNMODELLED` name to exist upstream. Done when `npm test` is green.
- **New upstream patch or civ:**
  1. `npm run fetch`.
  2. In `game-knowledge.js`, add the civ to `CIV_NOTES` and its land unique units to `UU_COUNTERPART`. Constraints are in [profiles.md](profiles.md) § tests.
  3. Fix any stale `hidden-bonuses.js` entries the build reports, and add the new civ's economy lines.
  4. In `matchup.js`, map new weak-vs terms in `TERMS`. Add a `LINES` entry if the civ brings a new answer unit, and handle off-pattern names with `UPGRADE_OF` in `build-profiles.js` or `EXCLUDED_UNITS` in `game-knowledge.js`.
  5. `node build-profiles.js`, then `npm run icons`, then `npm test`. The icon test stays red until icons exist.
  6. Reconcile `AUDIT_EXCEPTIONS`.
  7. `npm run stats:build`, so the picker knows the civ.

  Done when `npm test` is green and `upstream/`, `profiles-data.js`, `icons/` and `picker-data.json` are in the diff.
- **Bonus in the wrong panel:** add or remove its exact upstream text in `hidden-bonuses.js`; rebuild. `test/build-profiles.test.js` pins some bonuses to a panel; moving one of those means updating that test deliberately.
- **Picker threshold:** [picker.md](picker.md) § where thresholds live. Done when `npm test` is green and `/picker.html` under `npm run serve` shows the new rule.
- **Card layout or keyboard:** there are no DOM tests. After `npm test`, open `index.html` via `file://` and check narrow (single column) and wide (≥ 860px, two columns).

## Reference

- [card.md](card.md): matchup card runtime: load order, how answers and the ×score badge are chosen, card test constraints.
- [profiles.md](profiles.md): the profile build: schema and where each field comes from, combat model, build guards, data tests, the audit.
- [picker.md](picker.md): match-stat pipeline, `picker-data.json` schema, where picker thresholds live, picker tests.
