# Plan: cover what 1000 ELO games are decided by

## Problem

The card answers unique and regional units well. Games at 1000 ELO are mostly decided by generic units in Feudal and early Castle Age, and the card says little about them:

1. **Common generic threats get no answers.** "Units to watch" lists only unique and regional rows (`BASELINE_UNITS` are excluded in `build-profiles.js`). Against Franks the card scores Throwing Axemen and Mounted Crossbowmen, not Knights.
2. **No Feudal Age.** `scores` exist only for `castle` and `imperial`, and `answers()` picks Castle and Imperial tiers only.
3. **The model gets archers vs infantry backwards.** `lib/combat.js` scores Archer vs Man-at-Arms at ×0.5 and Crossbowman vs Long Swordsman at ×0.6. Upstream gives both sides speed 0.96, so `kites()` (needs a 1.05 speed ratio) never fires, and the 4-tile range lead buys only about 4 s of free fire. Nothing protects generic answers from this: `AUDIT_EXCEPTIONS` only covers unique and regional rows.
4. **Scores ignore civ bonuses.** Frankish Knights +20% HP, Byzantine counter-units −25% cost and Mayan archers −30% cost are left out, and so is a civ's missing Blacksmith tech, Bloodlines or Thumb Ring.

## Order

Do the work in this order: **model fix (3) → Feudal Age (2) → signature rows (1) → civ modifiers (4).** Signature rows put generic infantry and archers on every card, so the model has to be right first. Otherwise the audit fills with exceptions that hide the very badges this work adds. Each phase ends with `npm run build`, `AUDIT_EXCEPTIONS` reconciled and `npm test` green, so each phase can merge on its own.

## Decisions

1. **Kiting at equal speed.** A ranged unit with a range lead counts as kiting when its speed is at least the melee unit's (ratio ≥ 1.0), not 1.05. The melee side then lands a share of its damage. That share is a new constant `KITE_EQUAL_TAKEN`, between `KITE_TAKEN` (0.25) and 1. Tune it until the pinned matchups below hold, and give it a `shortcut:` comment. This models the stop-and-shoot rhythm at 1000 ELO micro, not perfect kiting.
2. **Feudal upgrades.** A new `UPGRADES.feudal` entry: Forging, Fletching, Scale Mail, Scale Barding and Padded Archer Armor (melee +1, pierce +1, range +1, melee and pierce armor +1). No Thumb Ring. No Bloodlines in Feudal Age, because few 1000 ELO players research it there: `upgraded()` adds Bloodlines only for `castle` and `imperial`.
3. **Pinned generic matchups.** These must hold (score > 1 and the reverse < 1) and become tests in `test/combat.test.js`:
   - Feudal: Archer > Man-at-Arms, Archer > Spearman, Skirmisher > Archer, Spearman > Scout Cavalry, Man-at-Arms > Scout Cavalry.
   - Castle: Crossbowman > Long Swordsman, Pikeman > Knight, Camel Rider > Knight, Knight > Crossbowman, Elite Skirmisher > Crossbowman, Mangonel > Crossbowman, Long Swordsman > Pikeman.
   - Imperial: Arbalester > Two-Handed Swordsman, Halberdier > Paladin, Elite Skirmisher > Heavy Cavalry Archer.

   Before tuning, check in-game that Militia-line speed really is 0.96 in the current patch. If upstream is wrong, note it and still model the game.
4. **Feudal answers.** A new `FEUDAL` table in `matchup.js` gives each line id its Feudal Age names (`militia: ['Man-at-Arms']`, `spearman: ['Spearman']`, `skirmisher: ['Skirmisher']`, `archer: ['Archer']`, `scout: ['Scout Cavalry']`, `eagle: ['Eagle Scout']`). Lines missing from it have no Feudal answer. `answers()` adds a `feudal` name next to `castle` and `imperial`. The answer text becomes a chain such as `Spearman → Pikeman → Halberdier`, with repeated names collapsed.
5. **Feudal scores.** A row gets `scores.feudal` only when its threat unit exists in Feudal Age: the base form is in a `FEUDAL` tier, or it is Eagle Scout. Unique units get none. The badge still shows the Imperial score. The badge tooltip adds `Feudal ×n` first.
6. **Signature rows.** A new hand-kept `SIGNATURE_UNITS` table in `game-knowledge.js` lists 1 or 2 units per civ: what a 1000 ELO opponent of that civ most often fields. The names come from `BASELINE_UNITS`, or from a regional row the civ already has.
   - **Rows:** a baseline name becomes a new row with `group: 'signature'`. A regional name promotes that existing row to `signature`.
   - **Threat forms:** a signature row is scored against the civ's best form in each `LINES` tier: Feudal base, Castle tier, Imperial tier (Knight → Cavalier → Paladin). `lastForm()` doesn't follow that chain, because "Cavalier" has no Elite/Heavy prefix.
   - **Order:** signature rows come first in "Units to watch" (`MAX_UNITS` stays 4), tagged `common`. The banned card words (Strategy, Timing, difficulty) stay out.
   - **Text:** `mechanic` and `weakVs` come from upstream help, as for any row. `delta` is null.
7. **Civ modifiers: threat side only.** Scores are precomputed per threat row and are the same for every user civ, so only the threat civ's bonuses are applied. That keeps `profiles-data.js` one profile per civ. Applying the user's own bonuses would need scores per civ pair (56 × 56) or the combat model in the browser. That is out of scope.
8. **Where civ modifiers come from.**
   - **Derived:** missing generic upgrades come from the civ's `Tech` list: Blacksmith armor and attack techs, Bloodlines, Thumb Ring, Fletching line, Husbandry. No hand-kept list.
   - **Hand-kept:** stat bonuses go in a new `CIV_UNIT_MODS` table in `game-knowledge.js`. Each entry is `{source, units | groups, ages, hp%, cost%, reload%, armM, armP, range, atk}`. `source` is the exact upstream bonus text, and a test checks that each entry's numbers appear in that text, as `hidden-bonuses.js` and `CIV_NOTES` already do. The first pass covers HP, cost, attack speed, armor and range. Everything else stays unmodelled, with a `shortcut:` comment.
   - **Tooltip:** the badge tooltip changes from "no civ bonuses" to "their civ bonuses applied, yours not".

## Draft signature table (for review)

All names below exist in each civ's upstream tree (checked against `profiles-data.js` `tree`). New civs whose common play I don't know well (Danes, Saxons, Varangians, Shu, Wei, Wu, Jurchens, Khitans, Mapuche, Muisca, Tupi) are guesses from their bonuses. **Review before task B1.**

| Civ | Units | Civ | Units |
|---|---|---|---|
| Armenians | Champion, Spearman | Lithuanians | Knight, Scout Cavalry |
| Aztecs | Eagle Scout, Archer | Magyars | Scout Cavalry, Cavalry Archer |
| Bengalis | Scout Cavalry, Archer | Malay | Man-at-Arms, Battle Elephant |
| Berbers | Camel Rider, Scout Cavalry | Malians | Man-at-Arms, Scout Cavalry |
| Bohemians | Spearman, Hand Cannoneer | Mapuche | Spearman, Skirmisher |
| Britons | Archer | Mayans | Archer, Eagle Scout |
| Bulgarians | Man-at-Arms, Scout Cavalry | Mongols | Scout Cavalry, Cavalry Archer |
| Burgundians | Knight, Scout Cavalry | Muisca | Archer |
| Burmese | Man-at-Arms, Knight | Persians | Knight, Scout Cavalry |
| Byzantines | Archer, Camel Rider | Poles | Knight, Scout Cavalry |
| Celts | Man-at-Arms, Scout Cavalry | Portuguese | Archer, Knight |
| Chinese | Archer, Scout Cavalry | Romans | Man-at-Arms, Scorpion |
| Cumans | Scout Cavalry, Cavalry Archer | Saracens | Camel Rider, Archer |
| Danes | Man-at-Arms, Knight | Saxons | Man-at-Arms, Spearman |
| Dravidians | Archer, Man-at-Arms | Shu | Archer |
| Ethiopians | Archer | Sicilians | Knight, Man-at-Arms |
| Franks | Knight, Scout Cavalry | Slavs | Scout Cavalry, Knight |
| Georgians | Knight, Scout Cavalry | Spanish | Knight, Scout Cavalry |
| Goths | Man-at-Arms, Spearman | Tatars | Cavalry Archer, Scout Cavalry |
| Gurjaras | Camel Rider, Scout Cavalry | Teutons | Knight, Man-at-Arms |
| Hindustanis | Camel Rider, Hand Cannoneer | Tupi | Archer |
| Huns | Scout Cavalry, Cavalry Archer | Turks | Scout Cavalry, Hand Cannoneer |
| Incas | Archer, Spearman | Varangians | Knight, Scout Cavalry |
| Italians | Archer | Vietnamese | Archer, Skirmisher |
| Japanese | Man-at-Arms, Archer | Vikings | Man-at-Arms, Archer |
| Jurchens | Scout Cavalry, Steppe Lancer | Wei | Hei Guang Cavalry, Scout Cavalry |
| Khitans | Scout Cavalry, Cavalry Archer | Wu | Man-at-Arms, Spearman |
| Khmer | Scout Cavalry, Battle Elephant | Koreans | Archer, Skirmisher |

Battle Elephant, Steppe Lancer, Camel Rider and Hei Guang Cavalry are regional rows already, so for those civs the entry promotes the existing row. Scorpion and Battle Elephant are `UNMODELLED`, so those rows get answers but no score.

## Tasks

### Phase A: model fix (item 3)

- [ ] **A1. Pin the matchups first.** Add the decision 3 matchups to `test/combat.test.js` as one table-driven test. Feudal cases stay `todo` until A3. Confirm the archer-vs-infantry cases fail today.
- [ ] **A2. Equal-speed kiting.** In `lib/combat.js`, change `kites()` per decision 1 and add `KITE_EQUAL_TAKEN` with its `shortcut:` comment. Tune it until the Castle and Imperial pins pass. Keep the existing pins in `test/combat.test.js` green.
- [ ] **A3. Feudal upgrades.** Add `UPGRADES.feudal` and limit Bloodlines to `castle`/`imperial` (decision 2). Turn the Feudal pins on.
- [ ] **A4. Rebuild and audit.** Run `npm run build`, then reconcile `AUDIT_EXCEPTIONS`. Expect entries to go away (Throwing Axeman, Legionary, Woad Raider, Berserk vs `archer`). Any new entry needs a reason a player would accept. Done when `npm test` is green.

### Phase B: Feudal Age (item 2)

- [ ] **B1. `FEUDAL` tiers.** Add the table from decision 4 to `matchup.js` and export it. `answers()` returns `feudal`. In `test/matchup.test.js`, pin: a civ with Spearman gets `feudal: 'Spearman'` against a Scout row, and a civ without the line gets none.
- [ ] **B2. Feudal scores.** In `build-profiles.js`, `scoresFor` writes `scores.feudal` for rows whose threat exists in Feudal Age (decision 5). Update the "every score is a number" test and the profiles schema to allow the third age.
- [ ] **B3. Card.** In `ui.js`, render the answer chain and add `Feudal ×n` to the badge tooltip. Update `card.md` § score badge. In `test/ui.test.js`: the chain renders `Spearman → Pikeman → Halberdier`, repeated names collapse, and the tooltip lists Feudal first.
- [ ] **B4. Audit Feudal.** Extend `disagreements()` in `test/audit.test.js` to Feudal scores, then reconcile.

### Phase C: signature rows (item 1)

- [ ] **C1. Table.** Add `SIGNATURE_UNITS` to `game-knowledge.js` from the reviewed draft above. In `test/game-knowledge.test.js`: every civ has 1–2 entries, every name is in that civ's tree, and every name is a `BASELINE_UNITS` name or one of the civ's regional rows.
- [ ] **C2. Build rows.** In `build-profiles.js`, add signature rows (or promote regional ones), with threat forms resolved per tier through `Matchup.LINES` (decision 6). Rows go first in `units`. In `test/build-profiles.test.js`, pin Franks: the first row is `Knight`, `group: 'signature'`, with a `Paladin` imperial threat and a Pikeman-line score above 1.
- [ ] **C3. Card.** Add a `common` tag and CSS for signature rows in `ui.js` and `index.html`, with fonts ≥ 0.8rem. Signature rows show `.u-info` in the narrow layout too. In `test/ui.test.js`, the Franks card lists Knight first with a `common` tag.
- [ ] **C4. Pitfalls.** In `test/check.test.js`, add: Franks Knight is answered by Pikeman-line or Camel; Britons Archer by Skirmisher; Mongols Cavalry Archer by Skirmisher; no answer is a unit outside the user's tree (already asserted, now covers signature rows).
- [ ] **C5. Size and audit.** Rebuild, reconcile `AUDIT_EXCEPTIONS`, and confirm `profiles-data.js` stays under 500 KB (it is about 238 KB now). If it grows past about 400 KB, drop the Castle-tier duplicates from the Imperial scores before going further.

### Phase D: civ modifiers (item 4)

- [ ] **D1. Missing generic upgrades.** In `build-profiles.js`, pass the threat civ's tech list into the scoring. In `lib/combat.js`, `upgraded()` takes an optional `missing` set and skips the upgrades it names. Pin the effect in `test/combat.test.js`: Frankish Knights have no Bloodlines, so they get +0 HP from it.
- [ ] **D2. `CIV_UNIT_MODS`.** Add the table (decision 8), covering at least: Franks (mounted +20% HP), Byzantines (−25% cost for Camel Rider, Skirmisher, Spearman-line), Mayans (Foot Archers −10/20/30% cost), Huns (Cavalry Archers −10/20%), Berbers (Stable units −15/20%), Mongols (Cavalry Archers attack 25% faster), Britons (+1/+2 Foot Archer range), Ethiopians (Foot Archers attack 18% faster), Vikings (infantry +20% HP), Teutons (+1/+2 melee armor), Malians (Barracks units +1/+2/+3 pierce armor), Goths (infantry −15/20/25/30% cost), Turks (gunpowder +25% HP, Scout Cavalry-line +1 pierce armor). In `test/game-knowledge.test.js`, each `source` is exact civ help text and each number in an entry appears in it.
- [ ] **D3. Apply.** `compact()`/`upgraded()` take the threat's mods for that age. Pin in `test/combat.test.js`: Pikeman vs Frankish Paladin scores lower than vs a generic Paladin, and Skirmisher vs Mayan Archer scores lower than vs a generic Archer.
- [ ] **D4. Copy.** Change the badge tooltip and the README score sentence to "their civ bonuses applied, yours not". Update `test/ui.test.js` if it pins the tooltip text.
- [ ] **D5. Rebuild and audit.** Reconcile `AUDIT_EXCEPTIONS`. Done when `npm test` is green.

### Every phase

- [ ] **Docs.** Update `.claude/skills/aoe2-repo/profiles.md` (schema: `feudal` scores, `signature` group, `SIGNATURE_UNITS`, `CIV_UNIT_MODS`; combat model changes) and `card.md` (answer chain, `common` tag, tooltip).
- [ ] **Manual check.** Open `index.html` over `file://`, narrow (single column) and wide (≥ 860px). Check Franks vs Britons, Mongols vs Teutons and Mayans vs Franks.

## Out of scope

- Applying the user's own civ bonuses (decision 7).
- A per-civ game-plan or opening line (item 5 of the review).
- Monk scores, and raising the 6-item "They lack" cap (item 6).
- Charge, trample, splash-on-miss and other mechanics already listed in `UNMODELLED`.
