'use strict';
const path = require('path');
const { DuckDBInstance } = require('@duckdb/node-api');

const LADDERS = { '1v1': { lb: 6, size: 1, cuts: [850, 1050, 1300, 1600] }, '2v2': { lb: 7, size: 2, cuts: [900, 1050, 1200, 1400] } };
const MIN_GAMES = 5, SHORT_SEC = 20 * 60, LONG_SEC = 35 * 60;

const mapName = (id) => id.replace(/^(rm|cm)_/, '').split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
// shortcut: older files store map/civ/status as BLOB under union_by_name, so they are cast to VARCHAR; non-ASCII ids would come out escaped
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

function eloBrackets(cuts) {
  const out = [{ id: 'all' }, { id: `0-${cuts[0]}`, max: cuts[0] }];
  for (let i = 1; i < cuts.length; i++) out.push({ id: `${cuts[i - 1]}-${cuts[i]}`, min: cuts[i - 1], max: cuts[i] });
  out.push({ id: `${cuts[cuts.length - 1]}+`, min: cuts[cuts.length - 1] });
  return out;
}

async function aggregate({ dir, civIds, minPatchMatches = 1000, minMapMatches = 500 }) {
  const con = await (await DuckDBInstance.create(':memory:')).connect();
  const all = async (sql) => (await con.runAndReadAll(sql)).getRowObjects();
  const run = (sql) => con.run(sql);

  await run(`CREATE TABLE r AS SELECT matchId, started, finished, internalLeaderboardId AS lb, map::VARCHAR AS map, patch, rating, team, won, civ::VARCHAR AS civ
    FROM read_parquet(${q(path.join(dir, 'match-*.parquet'))}, union_by_name = true)
    WHERE internalLeaderboardId IN (6, 7) AND status::VARCHAR = 'player'`);

  // valid = exactly two teams of the expected size, no null won/civ, exactly one winning team
  await run(`CREATE TABLE valid AS
    SELECT matchId FROM (
      SELECT matchId, lb, team, count(*) AS n, count(won) = count(*) AND count(civ) = count(*) AS ok,
             bool_or(won) AS wa, bool_and(won) AS wl FROM r GROUP BY matchId, lb, team)
    GROUP BY matchId, lb
    HAVING count(*) = 2 AND min(n) = max(n) AND min(n) = CASE lb WHEN 6 THEN 1 ELSE 2 END
       AND bool_and(ok) AND count(*) FILTER (wa) = 1 AND bool_and(wa = wl)`);
  await run(`CREATE TABLE m AS
    SELECT matchId, any_value(lb) AS lb, min(map) AS map, min(patch) AS patch, min(started) AS started,
           epoch(max(finished)) - epoch(min(started)) AS dur, avg(rating) AS elo
    FROM r WHERE matchId IN (SELECT matchId FROM valid) GROUP BY matchId`);

  const ids = new Map(civIds.map((id, i) => [id, i]));
  await run(`CREATE TABLE civ AS SELECT * FROM (VALUES ${civIds.map((id, i) => `(${q(id)}, ${i})`).join(',') || "(NULL, NULL)"}) t(civ, idx)`);
  const unknown = await all(`SELECT DISTINCT r.civ FROM r JOIN m USING (matchId) LEFT JOIN civ USING (civ) WHERE civ.idx IS NULL LIMIT 1`);
  if (unknown.length) throw new Error(`civ id not in civIds: ${unknown[0].civ}`);

  const dayRange = async (where) => (await all(`SELECT strftime(min(started), '%Y-%m-%d') AS f, strftime(max(started), '%Y-%m-%d') AS t, count(*) AS c FROM m ${where}`))[0];
  const total = await dayRange('');
  const scopes = [{ id: 'all', from: total.f, to: total.t }];
  const patches = await all(`SELECT patch, count(*) AS c, min(started) AS s FROM m WHERE patch IS NOT NULL GROUP BY patch HAVING c >= ${Number(minPatchMatches)} ORDER BY s DESC LIMIT 2`);
  await run(`CREATE TABLE sc AS SELECT matchId, 'all' AS scope FROM m`);
  for (const [i, p] of patches.entries()) {
    const id = i === 0 ? 'current' : 'previous';
    const d = await dayRange(`WHERE patch = ${Number(p.patch)}`);
    scopes.push({ id, patch: p.patch, from: d.f, to: d.t });
    await run(`INSERT INTO sc SELECT matchId, ${q(id)} FROM m WHERE patch = ${Number(p.patch)}`);
  }

  // one row per side: civ pair as indices (a <= b), won flag
  await run(`CREATE TABLE side AS
    SELECT r.matchId, r.team, min(civ.idx) AS a, max(civ.idx) AS b, bool_or(r.won) AS won
    FROM r JOIN m USING (matchId) JOIN civ USING (civ) GROUP BY r.matchId, r.team`);
  await run(`CREATE TABLE nonmirror AS SELECT matchId FROM side GROUP BY matchId HAVING count(DISTINCT (a, b)) = 2`);

  const ladders = {};
  for (const [name, { lb, cuts }] of Object.entries(LADDERS)) {
    const elo = eloBrackets(cuts);
    const bracket = `CASE ${elo.slice(1).map((e) => `WHEN elo >= ${e.min ?? -1e9} AND elo < ${e.max ?? 1e9} THEN ${q(e.id)}`).join(' ')} END`;
    const mapRows = await all(`SELECT map, count(*) AS g FROM m WHERE lb = ${lb} AND map IS NOT NULL AND map <> 'unknown' GROUP BY map HAVING g >= ${Number(minMapMatches)} ORDER BY g DESC, map`);
    const maps = [{ id: 'all', name: 'All maps', games: Number((await all(`SELECT count(*) AS c FROM m WHERE lb = ${lb}`))[0].c) },
      ...mapRows.map((x) => ({ id: x.map, name: mapName(x.map), games: Number(x.g) }))];

    await run(`CREATE OR REPLACE TABLE ml AS SELECT matchId, scope, e AS elo, mp AS map, dur FROM (
        SELECT matchId, dur, ${bracket} AS eb, map FROM m WHERE lb = ${lb}) x
      JOIN sc USING (matchId)
      CROSS JOIN LATERAL (SELECT unnest(CASE WHEN eb IS NULL THEN ['all'] ELSE ['all', eb] END) AS e) el
      CROSS JOIN LATERAL (SELECT unnest(['all', map]) AS mp) mpl
      WHERE mp = 'all' OR mp IN (${mapRows.map((x) => q(x.map)).join(',') || 'NULL'})`);
    const key = (x) => `${x.scope}|${x.elo}|${x.map}`;
    const slices = {};
    for (const x of await all(`SELECT scope, elo, map, count(*) AS games, round(median(dur) / 60, 1) AS med FROM ml GROUP BY ALL`)) {
      slices[key(x)] = { games: Number(x.games), medianMin: x.med === null ? null : Number(x.med), rows: [] };
    }
    const rowSql = `SELECT scope, elo, map, a, b, count(*) AS g, count(*) FILTER (won) AS w,
        count(*) FILTER (dur < ${SHORT_SEC}) AS gs, count(*) FILTER (dur < ${SHORT_SEC} AND won) AS ws,
        count(*) FILTER (dur > ${LONG_SEC}) AS gl, count(*) FILTER (dur > ${LONG_SEC} AND won) AS wl
      FROM ml JOIN side USING (matchId) WHERE matchId IN (SELECT matchId FROM nonmirror)
      GROUP BY ALL HAVING g >= ${MIN_GAMES} ORDER BY a, b`;
    for (const x of await all(rowSql)) {
      const nums = [x.g, x.w, x.gs, x.ws, x.gl, x.wl].map(Number);
      slices[key(x)].rows.push(lb === 6 ? [x.a, ...nums] : [x.a, x.b, ...nums]);
    }
    for (const k of Object.keys(slices)) if (!slices[k].rows.length) delete slices[k];
    ladders[name] = { elo, maps, slices };
  }
  return { scopes, ladders, from: total.f, to: total.t };
}

module.exports = { aggregate };
