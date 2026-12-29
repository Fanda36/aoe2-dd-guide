# Plan: unit hidden bonuses on the matchup card

## Problem

Some units have big attack bonuses against particular armor classes, and the card never shows them. The Genoese Crossbowman, for example, has +5 vs cavalry, +5 vs elephants and +4 vs camels.

Two gaps cause this:

- **The numbers are dropped.** `upstream/data.json` holds these bonuses in each unit's `Attacks` list as `{Class, Amount}` entries. `lib/combat.js` already uses them for scores, but `build-profiles.js` never writes them into `profiles-data.js`.
- **The help text is dropped too.** `lib/upstream.js` `parseUnitHelp` parses "Strong vs." from the help text, but the build throws that away as well. We decided against using this text. We show the numbers instead.

## Terms

- **Civ hidden bonus:** a civ bonus that the card collapses into the Other panel, listed by exact text in `hidden-bonuses.js`. That file keeps its name and its meaning.
- **Unit hidden bonus:** an attack bonus against an armor class, taken from upstream `Attacks`. It is "hidden" because the game's tooltip doesn't show the number. It needs no hand-kept list.

## Decisions

1. **Source.** Use only the numeric attack bonuses from `data.json`. Do not use the help text's strong-vs terms.
2. **Scope.** Every unit row, unique and regional.
3. **Which entries count.** Every non-zero attack entry, negatives included, with these exceptions:
   - Base pierce (class 3) and base melee (class 4) are left out.
   - Class 39 is left out. All 88 mounted units have −3 against it, and that only takes effect through the Royal Heirs tech's special mechanic. Mark this with a `shortcut:` comment.
4. **Base and elite values.** Show both, for example `+5 Cavalry · elite +7`. Show one number when they are equal. The elite value comes from the upgrade chain the build already resolves for imperial scores.
5. **Display only.** This changes no answers, `LINES` or `AUDIT_EXCEPTIONS`.
6. **Base stats only.** Civ bonuses and unique techs that raise a bonus are not applied, because those already appear as bonus or tech text. Mark this with a `shortcut:` comment.
7. **Special bonuses.**
   - A bonus is `special` when the row's `UU_COUNTERPART` unit lacks it or has a smaller one.
   - A row with no counterpart marks a bonus `special` when it is +5 or more.
8. **UI.** A `Hidden bonus` line on threat rows only, under mechanic and delta:
   - **Layout:** chips that wrap on narrow screens.
   - **Merging:** classes with identical base and elite values share one chip, for example `+5 Cavalry, Elephants · elite +7`.
   - **Order:** unit-vs-unit bonuses first, biggest first. Structure, siege and naval bonuses come next, muted. Negatives come last, in a warning tone.
   - **Emphasis:** a `special` chip gets the accent colour and bold. Every other chip is plain.
   - **No tooltip-only information,** so the line works with keyboard and touch.
9. **Labels.** Plain card labels, defined in `ARMOR_CLASS` in `game-knowledge.js`. Rows 20 to 18 below form the muted `structure` group.

   | id | label | id | label | id | label |
   |---|---|---|---|---|---|
   | 1 | Infantry | 27 | Spearmen | 21 | Std. buildings |
   | 5 | Elephants | 28 | Cav archers | 13 | Stone defenses |
   | 8 | Cavalry | 29 | Eagles | 22 | Walls & gates |
   | 15 | Archers | 30 | Camels | 26 | Castles |
   | 19 | Unique units | 32 | Condottiero | 16 | Ships |
   | 23 | Gunpowder | 35 | Mamelukes | 41 | Fire ships |
   | 25 | Monks | 38 | Skirmishers | 60 | Long-range ships |
   | 20 | Siege | 17 | Rams | 18 | Trees |
   | 37 | Heavy siege | 11 | Buildings | | |

   Class names were researched against the Fandom "Armor class (Age of Empires II)" page and the AoE2DE UGC Guide.
   - **Class 16, Ships:** the Spearman-line and camel bonuses against it are left over from the time camels were in class 16. They are real but naval, so they show muted.
   - **Class 37, Heavy siege:** older sources call it "Hussite Wagons". The data puts both War Chariots and the Mounted Trebuchet in it.

## Tasks

- [ ] **1. Class table.** Add `ARMOR_CLASS` (`id → {label, group: 'unit' | 'structure'}`) and `IGNORED_ATTACK_CLASSES = [3, 4, 39]` to `game-knowledge.js`, with a `shortcut:` comment on 39.
- [ ] **2. Class table test.** In `test/game-knowledge.test.js`, check that every class with a non-zero attack amount in `upstream/data.json` is in `ARMOR_CLASS` or `IGNORED_ATTACK_CLASSES`. The build also throws on an unnamed class, so a new patch can't add one silently.
- [ ] **3. Build.** In `build-profiles.js`, add `hiddenBonuses` to each unit row:
  - **Shape:** `[{labels: [..], base, elite, group, special}]`, with `elite` equal to `base` when there is no upgrade.
  - **Contents:** skip zeros and ignored classes, then merge equal values in the order from decision 8.
  - **Comment:** add the `shortcut:` comment from decision 6.
- [ ] **4. Schema test.** In `test/build-profiles.test.js`:
  - Assert that every unit row has a `hiddenBonuses` array.
  - Pin the Genoese Crossbowman: `+5/+7 Cavalry, Elephants`, special, and `+4/+6 Camels`.
  - Pin the Mameluke's +9 vs Cavalry.
  - Assert that no row has a label for classes 3, 4 or 39.
- [ ] **5. Card.** In `ui.js`, render the `Hidden bonus` chip line on threat rows, with all text through `esc` and nothing rendered for an empty list. Add chip CSS to `index.html`: an accent for `special`, a muted tone for `structure`, a warning tone for negatives, fonts at least 0.8rem, wrapping under the 480px media block.
- [ ] **6. Card test.** In `test/ui.test.js`, check that:
  - the Genoese row renders the line and its special chip;
  - a row with an empty list renders no line;
  - labels are escaped.
- [ ] **7. Docs.**
  - **Skill docs:** in `.claude/skills/aoe2-repo/profiles.md` § schema, add the `hiddenBonuses` field and the two terms (civ hidden bonus and unit hidden bonus). In `card.md`, describe the chip line.
  - **README:** add a short note on what the line shows.
- [ ] **8. Rebuild and verify.**
  - Run `npm run build`; the freshness test needs the regenerated `profiles-data.js`. Then confirm `npm test` is green.
  - Check the card in `index.html` over `file://`, narrow (single column) and wide (≥ 860px).
  - The profile file must stay under 500 KB (`test/build-profiles.test.js`).

## Out of scope

- Letting hidden bonuses change answers, for example demoting Knight as an answer to Genoese.
- Applying civ or tech upgrades to bonus values.
- Showing the help text's "Strong vs." terms.
