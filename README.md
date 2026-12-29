# AoE2 Matchup Card

A single-page tool for Age of Empires 2: Definitive Edition players. Pick your civ, type the opponent, and read one card top to bottom in 10-15 seconds, on a phone or a second monitor.

## The card

For the opponent civ, in this order:

- What to expect from them, and when they peak
- Military bonuses
- Units to watch, each with your own civ's answer (and a warning if your top upgrade is missing)
  - each unit also lists its hidden attack bonuses (such as +5 vs Cavalry, with the elite value); unusual ones are highlighted
- Unique techs
- What they lack
- Other bonuses, team bonus, minor techs (always shown, dimmed)

Each part is its own panel. Units, your answers and techs carry their game icon.

## Using it

Open `index.html` in a browser (works from `file://`), or run `npm run serve`.

- Both pickers are text inputs with a filtered list. `↑`/`↓` move in the list, `Enter` picks the highlighted match, `Esc` closes it. Typing a letter anywhere on the page jumps to the opponent box.
- The opponent input is focused on load. Press `/` anywhere to jump back to it.
- Choosing an opponent replaces the card. The `+ Compare` button keeps the current card and adds the next opponent beside it (below it on a narrow screen); each compared card has a `×` to remove it.
- On a PC screen a single card uses the full width: overview on the left, and on the right a table of the opponent's units, what each one is, and your answers. On a phone the same card is a single column.
- Your civ is saved in localStorage. Your civ and the primary opponent are in the URL hash, so a link restores the card.
- The card is a single column and fits a 390px-wide phone screen.
- Each answer shows a score like `×2.3` (an estimate of how much of their army's cost you destroy for each unit of your own cost lost, both sides spending the same resources, with generic upgrades, their civ bonuses applied, yours not; `×10+` is the cap) and answers are listed best first; Monk, Scorpion, Battle Elephant and Rocket Cart lines, and pairs where the model disagrees with the game text, have no score and come last.
- Each answer shows its Feudal → Castle → Imperial upgrade chain (e.g. Spearman → Pikeman → Halberdier), so you see what to build now and what to upgrade into.
- "Units to watch" starts with the opponent's most common units, tagged `common`, before their unique and regional units.
- The footer shows the date of the tech tree data.

## Civ picker

`picker.html` recommends civs (1v1) or two-civ pairs (2v2) from ranked match statistics. Choose match type, ELO bracket, map and patch; in 2v2 you can also fix your own civ to see the best partners.

- Listed: civs or pairs with a win rate above 51% and at least 5 games, in two groups. First come the rows with a relevant number of games (at least the median game count of the selection, never under 50, never more than 400 required), ordered by win rate. Below them, under a "less reliable" heading, come the rows with fewer games, ordered by a confidence-adjusted score (95% Wilson lower bound) so lucky small samples sink. Rows under 50 games carry a "low sample" badge.
- Each row shows win rate, games, pick rate and the win rate in short (under 20 min), mid and long (over 35 min) games. 2v2 rows show both team bonuses.
- Sort by the recommended order, win rate, most games, least picked, or win rate in short or long games, from the "Sort by" menu or the column headers. "Reliable only" hides rows below the relevant game count.
- Highlight tiles show the top pick, a hidden gem and the most played winner. In 1v1 the "Maps" button on a row shows that civ's best maps; in 2v2 they appear for your chosen civ.
- Mirror matches are left out of win rates.
- The page loads `picker-data.json` with `fetch`, so it needs http: use `npm run serve`, not `file://`.

Regenerate the statistics with `npm run stats` (needs `npm install` once, for DuckDB). It downloads the daily ranked match dumps of the last 6 months from [aoe2companion](https://aoe2companion.com) into the git-ignored `stats-cache/` (about 0.85 GB the first time, only new days afterwards) and rewrites `picker-data.json`. `node fetch-matches.js --months 3` changes the window.

## Files

| File | Role |
|------|------|
| `index.html` | The page: styles, pickers, states |
| `ui.js` | Renders a card, matches civ names, reads and writes the hash |
| `matchup.js` | Works out your answers to their units |
| `profiles-data.js` | Generated civ profiles (do not edit) |
| `game-knowledge.js`, `hidden-bonuses.js` | Hand-written game knowledge the build merges in |
| `fetch-upstream.js`, `lib/upstream.js` | Downloads the tech tree into `upstream/` |
| `build-profiles.js` | Builds `profiles-data.js` from `upstream/` and the game knowledge |
| `fetch-icons.js`, `icons/` | Downloads the unit and tech icons the profiles refer to (`npm run icons`, after a build that adds units or techs) |
| `picker.html`, `picker-logic.js` | The civ picker page and its ranking logic |
| `picker-data.json` | Generated match statistics (do not edit) |
| `fetch-matches.js` | Keeps the local cache of daily match dumps in `stats-cache/` |
| `lib/picker-stats.js`, `build-picker-data.js` | Aggregate the cache into `picker-data.json` |

## Commands

```bash
npm run fetch   # download the latest tech tree data into upstream/
npm run build   # rebuild profiles-data.js
npm run check   # run the tests
npm run stats   # download new match dumps and rebuild picker-data.json
```

## Data source

[SiegeEngineers/aoe2techtree](https://github.com/SiegeEngineers/aoe2techtree) for civ bonuses, techs and trees.

## Deploying to GitHub Pages

Push `index.html`, `profiles-data.js`, `matchup.js`, `ui.js`, `picker.html`, `picker-logic.js` and `picker-data.json`, then Settings → Pages → Deploy from branch → `main` / `(root)`.

## License

MIT
