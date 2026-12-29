# Review agreement: aoe2-repo skill

Date: 2026-12-22. Record of how the skill was produced and what the reviewers agreed. SKILL.md does not load this file; it exists for whoever maintains the skill.

## Process

1. Three mapping agents read the code in parallel, one area each: the matchup card runtime, the profile pipeline, and the civ picker.
2. A draft was written from their reports.
3. Two challengers reviewed the draft independently:
   - **Fact-checker:** checked every claim against the code and ran `npm test` (124 pass, 0 fail).
   - **Usability reviewer:** tried three tasks using only the skill, and judged it against `writing-for-agents`. The tasks were: fix the Gbeto counter, raise the picker minimum games 5 → 10, add a new civ.
4. Contested claims were checked in code before the final revision.

## Accepted

| Finding | Raised by | Resolution |
|---|---|---|
| New-civ recipe ran `npm run icons` last, but `npm run build`'s tests are red until icons exist | both | Order is now build → icons → `npm test`; skill notes that `npm run build` writes output even when its tests fail |
| New-civ recipe missed steps: stale hidden-bonuses entries, `LINES` for a new answer unit, `UPGRADE_OF`/`EXCLUDED_UNITS`, `CIV_NOTES` constraints, `npm run stats:build` | both | Added; constraints point to profiles.md § tests |
| "Threshold lives in three places" was wrong: the display thresholds are in picker-logic.js, and the cuts are pinned in README, test literals and fixtures | both | picker.md § where thresholds live, split into aggregation, display and page |
| Counter fix had no triage and no way to check the result | usability | Added the inspect one-liner (tested on Gbeto) and a symptom → table map |
| Audit rule overstated ("every line") | fact-check | Now states the two names it reads, the 0.8 rule, the reason strings, and the two-step assertion |
| `tree` and Bloodlines/Thumb Ring were imprecise | fact-check | `tree` fixed; the combat constants are no longer copied (see next row) |
| Combat constants copied from lib/combat.js would go stale | usability | Replaced with a pointer to the inline comments (the fact-checker confirmed the values were correct) |
| The ×10+ badge hard-codes 10 instead of importing `CAP` | fact-check | Gotcha added to card.md |
| The null-score note was a bug report, not guidance | both | Rewritten: `fmt` would throw, but the build test requiring numeric scores catches it first |
| Some bonuses are pinned to a panel by tests | fact-check | Added to the wrong-panel recipe |
| combat.test / matchup.test LINES constraints missing | fact-check | Added |
| Description was overloaded with file names and missed the new-civ branch | usability | Rewritten around task branches |
| card.md duplicated the schema in profiles.md | usability | card.md now points to profiles.md § schema |
| A no-op sentence and some negations | usability | Removed, and rephrased positively |
| `EXCLUDED_UNITS` placed in build-profiles.js (introduced in revision) | own check | It lives in game-knowledge.js; fixed |

## Rejected or deferred

- **Mention the untracked files** (`lib/combat.js`, `test/audit.test.js`, `test/combat.test.js`). Rejected for the skill: commit status goes stale at the next commit. The user is told in the hand-off instead.
- **Cut all README-visible numbers from picker.md.** Partly rejected: the numbers are kept where the skill tells an agent where to change a threshold, since that location is something README doesn't give. The pure README repeats were cut: the 6-month window, the dump URL, the 4 parallel downloads.
- **Fix the null-score crash in ui.js.** Out of scope for a documentation task. The build test already blocks it.

## Maintenance

When code changes, update the matching disclosed file (card.md, profiles.md or picker.md). Re-run a fact-check pass whenever a recipe's steps change.
