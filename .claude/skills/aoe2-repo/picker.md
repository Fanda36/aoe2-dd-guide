# Civ picker

## Pipeline (`npm run stats` = `stats:fetch` + `stats:build`)

1. **Download** (`fetch-matches.js`) fetches the daily `match-YYYY-MM-DD.parquet` dumps for the window into the git-ignored `stats-cache/`, with a `meta.json`.
   - A day is downloaded again when its file is missing or its size differs from the listing.
   - Only match files outside the window are deleted.
   - Files download through `.part` and are then renamed. No `meta.json` is written on error.
2. **Aggregate** (`lib/picker-stats.js`) runs DuckDB in memory through `@duckdb/node-api`.
   - Input: `match-*.parquet` read with `union_by_name`, leaderboards 6 (1v1) and 7 (2v2), `status='player'`. `map`, `civ` and `status` are cast to VARCHAR because older dumps store BLOBs.
   - A match counts only with exactly 2 teams of size 1 or 2, no null won/civ, and exactly one winning team. A civ missing from `upstream/` throws.
   - Scopes: `all`, plus `current` and `previous`, the two newest patches with ≥ 1000 matches.
   - Mirror matches count in a slice's `games` and `medianMin` but add no rows.
3. **Write** (`build-picker-data.js`) takes civs from `upstream/` (id = lowercase name, `teamBonus` via `parseCivHelp`) and writes `{meta, civs, scopes, ladders}` to a `.tmp` file, then renames it.

`stats:build` reads only the existing cache. If `stats-cache/` is empty, run `npm run stats`, which downloads about 0.85 GB cold.

## picker-data.json schema

- `ladders["1v1"|"2v2"] = {elo:[{id,min?,max?}], maps:[{id,name,games}], slices}`.
- A slice key is `scope|elo|map` → `{games, medianMin, rows}`.
- A row is `[civIdx, g, w, gShort, wShort, gLong, wLong]`. 2v2 rows start with two civ indices `a ≤ b`, and a same-civ pair is allowed.
- Indices point into `civs[]`. Empty slices are dropped.
- The output is not byte-deterministic (`generatedAt`, slice key order), so no freshness test exists.

## Where thresholds live

- **Aggregation cuts** live in `lib/picker-stats.js`: `MIN_GAMES` 5, short < 20 min, long > 35 min, the ELO cuts per ladder, maps ≥ 500 games, patches ≥ 1000 matches.
  - `minGames`, `shortMaxMin` and `longMinMin` are hand-copied into `meta` in `build-picker-data.js`.
  - They also appear in `picker.html` copy and in README.md.
  - Tests that pin them: `test/build-picker-data.test.js` asserts `meta` literally, `test/picker-page.test.js` asserts the "under 20 minutes, 20 to 35 minutes, and over 35 minutes" text, and fixtures in `test/picker-stats.test.js` and `test/build-picker-data.test.js` use 5-game samples.
- **Display thresholds** live in `picker-logic.js`, mirrored in `picker.html` copy and README.md:
  - Wilson z 1.96; listed if win rate > 0.51; `lowSample` < 50 games.
  - Length buckets show a rate at ≥ 30 games. `tempo` needs ≥ 30 games in both buckets and a gap of 5 points or more.
  - `relevantGames` = median row games, clamped to 50–400.
  - `gem` = not low sample, win rate ≥ 0.53, pick rate below the median.
  - `bestMaps` = top 5 by Wilson lower bound. In 2v2, `myCiv` keeps only pairs containing that civ.
- **Page constants** in `picker.html`: page size 30, localStorage key `aoe2-picker`.

Change every copy in the same edit, then run `npm run stats:build` if an aggregation cut changed.

## Tests

- `test/fetch-matches.test.js` injects `get`, `getFile` and `today`, so it needs no network.
- `test/picker-stats.test.js` and `test/build-picker-data.test.js` write real parquet files with DuckDB to a temp dir.
- `test/picker-logic.test.js` uses in-memory data.
- `test/picker-page.test.js` regex-checks control ids, the sort option order (exactly `recommended,winRate,games,rare,short,long`), the length-bucket text, and font sizes ≥ 0.8rem.
