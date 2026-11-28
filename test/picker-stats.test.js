'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DuckDBInstance } = require('@duckdb/node-api');
const { aggregate } = require('../lib/picker-stats');

const CIVS = ['britons', 'franks', 'goths'];
let nextId = 1;

// player: [team, civ, won, rating]; opts: lb, map, patch, start (minute offset in 2026-01-01), dur (seconds)
function match(players, o = {}) {
  const id = nextId++;
  const t0 = o.start ?? 0;
  return players.map(([team, civ, won, rating]) => ({
    matchId: id, lb: o.lb ?? 6, map: o.map ?? 'rm_arabia', patch: o.patch ?? 1,
    start: t0, dur: o.dur ?? 1500, status: o.status ?? 'player', team, civ, won, rating,
  }));
}
const duel = (a, b, o) => match([[1, a, true, o?.ra ?? 1000], [2, b, false, o?.rb ?? 1000]], o);
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();

async function agg(rows, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-'));
  const con = await (await DuckDBInstance.create(':memory:')).connect();
  await con.run('CREATE TABLE t (matchId INTEGER, started TIMESTAMP, finished TIMESTAMP, internalLeaderboardId INTEGER, map VARCHAR, patch INTEGER, rating INTEGER, team INTEGER, won BOOLEAN, civ VARCHAR, status VARCHAR)');
  const v = (x) => (x === null || x === undefined ? 'NULL' : typeof x === 'string' ? `'${x}'` : x);
  const sql = rows.map((r) => `(${r.matchId}, TIMESTAMP '2026-01-01' + INTERVAL ${r.start} MINUTE, TIMESTAMP '2026-01-01' + INTERVAL ${r.start} MINUTE + INTERVAL ${r.dur} SECOND, ${r.lb}, ${v(r.map)}, ${r.patch}, ${v(r.rating)}, ${r.team}, ${v(r.won)}, ${v(r.civ)}, '${r.status}')`);
  await con.run(`INSERT INTO t VALUES ${sql.join(',')}`);
  await con.run(`COPY t TO '${path.join(dir, 'match-2026-01-01.parquet')}' (FORMAT parquet)`);
  try { return await aggregate({ dir, civIds: CIVS, ...opts }); } finally { fs.rmSync(dir, { recursive: true }); }
}
const slice = (r, l, k) => r.ladders[l].slices[k];

test('1v1: each civ gets one side, winner one win; 3v3/4v4, unranked, non-player ignored', async () => {
  const rows = [...times(5, () => duel('franks', 'goths')),
    ...match([[1, 'franks', true, 1000], [2, 'goths', false, 1000]], { lb: 8 }),
    ...match([[1, 'franks', true, 1000], [2, 'goths', false, 1000]], { lb: 0 })];
  const r = await agg(rows);
  const s = slice(r, '1v1', 'all|all|all');
  assert.equal(s.games, 5);
  assert.deepEqual(s.rows, [[1, 5, 5, 0, 0, 0, 0], [2, 5, 0, 0, 0, 0, 0]]);
  assert.equal(slice(r, '2v2', 'all|all|all'), undefined);
  const np = await agg([...times(5, () => duel('franks', 'goths')), ...match([[1, 'franks', true, 1], [2, 'goths', false, 1]], { status: 'spectator' })]);
  assert.equal(slice(np, '1v1', 'all|all|all').games, 5);
});

test('2v2: pairs ordered by civ index, same-civ pair is a row', async () => {
  const w = (a, b, c, d, o) => match([[1, a, true, 1000], [1, b, true, 1000], [2, c, false, 1000], [2, d, false, 1000]], { lb: 7, ...o });
  const r = await agg([...times(3, () => w('franks', 'britons', 'goths', 'goths')), ...times(2, () => w('goths', 'goths', 'britons', 'franks'))]);
  const s = slice(r, '2v2', 'all|all|all');
  assert.equal(s.games, 5);
  assert.deepEqual(s.rows, [[0, 1, 5, 3, 0, 0, 0, 0], [2, 2, 5, 2, 0, 0, 0, 0]]);
});

test('invalid matches are dropped everywhere', async () => {
  const good = times(5, () => duel('franks', 'goths'));
  const bad = [
    ...match([[1, 'franks', null, 1000], [2, 'goths', false, 1000]]),
    ...match([[1, 'franks', true, 1000], [2, 'goths', true, 1000]]),
    ...match([[1, 'franks', false, 1000], [2, 'goths', false, 1000]]),
    ...match([[1, 'franks', true, 1000], [2, 'goths', false, 1000], [3, 'britons', false, 1000]]),
    ...match([[1, 'franks', true, 1000]]),
    ...match([[1, 'franks', true, 1000], [1, 'goths', true, 1000], [2, 'goths', false, 1000]], { lb: 7 }),
  ];
  const r = await agg([...good, ...bad]);
  assert.equal(slice(r, '1v1', 'all|all|all').games, 5);
  assert.equal(r.ladders['1v1'].maps[0].games, 5);
  assert.equal(slice(r, '2v2', 'all|all|all'), undefined);
});

test('mirrors count in games and medianMin but add no rows', async () => {
  const mir = times(2, () => duel('franks', 'franks', { dur: 3000 }));
  const m22 = match([[1, 'franks', true, 1000], [1, 'britons', true, 1000], [2, 'britons', false, 1000], [2, 'franks', false, 1000]], { lb: 7 });
  const r = await agg([...times(5, () => duel('franks', 'goths', { dur: 600 })), ...mir, ...m22]);
  const s = slice(r, '1v1', 'all|all|all');
  assert.equal(s.games, 7);
  assert.equal(s.medianMin, 10);
  assert.deepEqual(s.rows, [[1, 5, 5, 5, 5, 0, 0], [2, 5, 0, 5, 0, 0, 0]]);
  const w = (a, b, c, d) => match([[1, a, true, 1000], [1, b, true, 1000], [2, c, false, 1000], [2, d, false, 1000]], { lb: 7 });
  const r2 = await agg([...m22, ...times(5, () => w('franks', 'franks', 'goths', 'goths'))]);
  assert.equal(slice(r2, '2v2', 'all|all|all').games, 6);
  assert.deepEqual(slice(r2, '2v2', 'all|all|all').rows, [[1, 1, 5, 5, 0, 0, 0, 0], [2, 2, 5, 0, 0, 0, 0, 0]]);
});

test('ELO: bracket edge, null ratings, all roll-up', async () => {
  const r = await agg([
    ...times(5, () => duel('franks', 'goths', { ra: 800, rb: 900 })), // mean 850
    ...times(5, () => match([[1, 'britons', true, 900], [2, 'goths', false, null]])), // mean 900 (null skipped, not 0)
  ]);
  const sl = r.ladders['1v1'].slices;
  assert.equal(sl['all|850-1050|all'].games, 10);
  assert.equal(sl['all|0-850|all'], undefined);
  assert.equal(sl['all|all|all'].games, 10);
  assert.deepEqual(r.ladders['1v1'].elo.map((e) => e.id), ['all', '0-850', '850-1050', '1050-1300', '1300-1600', '1600+']);
  assert.deepEqual(r.ladders['2v2'].elo.map((e) => e.id), ['all', '0-900', '900-1050', '1050-1200', '1200-1400', '1400+']);
});

test('duration buckets', async () => {
  const r = await agg([1199, 1200, 2100, 2101, 1200].flatMap((d) => times(5, () => duel('franks', 'goths', { dur: d }))));
  // 5 games each of 19:59, 20:00, 35:00, 35:01 plus another 20:00
  assert.deepEqual(slice(r, '1v1', 'all|all|all').rows[0], [1, 25, 25, 5, 5, 5, 5]);
});

test('5-game floor', async () => {
  const r = await agg([...times(4, () => duel('franks', 'goths')), ...times(5, () => duel('britons', 'goths'))]);
  assert.deepEqual(slice(r, '1v1', 'all|all|all').rows.map((x) => [x[0], x[1]]), [[0, 5], [2, 9]]);
});

test('maps: all first, floor, games desc, names, per-map slices', async () => {
  const r = await agg([...times(6, () => duel('franks', 'goths', { map: 'rm_black-forest' })), ...times(7, () => duel('franks', 'goths', { map: 'rm_arabia' })), ...times(2, () => duel('franks', 'goths', { map: 'rm_nomad' }))], { minMapMatches: 5 });
  assert.deepEqual(r.ladders['1v1'].maps, [{ id: 'all', name: 'All maps', games: 15 }, { id: 'rm_arabia', name: 'Arabia', games: 7 }, { id: 'rm_black-forest', name: 'Black Forest', games: 6 }]);
  assert.equal(slice(r, '1v1', 'all|all|rm_black-forest').games, 6);
  assert.equal(slice(r, '1v1', 'all|all|rm_nomad'), undefined);
  const u = await agg(times(5, () => duel('franks', 'goths', { map: 'rm_arabian_desert' })).concat(times(5, () => duel('franks', 'goths', { map: 'cm_graveyards' }))), { minMapMatches: 5 });
  assert.deepEqual(u.ladders['1v1'].maps.slice(1).map((m) => m.name).sort(), ['Arabian Desert', 'Graveyards']);
});

test('patch scopes: two newest by first start among big enough patches', async () => {
  const p = (n, patch, start) => times(n, (i) => duel('franks', 'goths', { patch, start: start + i }));
  const r = await agg([...p(6, 10, 0), ...p(6, 20, 3000), ...p(6, 30, 6000), ...p(2, 40, 9000)], { minPatchMatches: 5 });
  assert.deepEqual(r.scopes, [
    { id: 'all', from: '2026-01-01', to: '2026-01-07' },
    { id: 'current', patch: 30, from: '2026-01-05', to: '2026-01-05' },
    { id: 'previous', patch: 20, from: '2026-01-03', to: '2026-01-03' },
  ]);
  assert.equal(r.from, '2026-01-01');
  assert.equal(r.to, '2026-01-07');
  assert.equal(slice(r, '1v1', 'current|all|all').games, 6);
  assert.equal(slice(r, '1v1', 'previous|all|all').games, 6);
  assert.equal(slice(r, '1v1', 'all|all|all').games, 20);
});

test('unknown civ throws naming it', async () => {
  await assert.rejects(agg(duel('franks', 'vikings')), /vikings/);
});
