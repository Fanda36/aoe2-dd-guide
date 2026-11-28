'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DuckDBInstance } = require('@duckdb/node-api');
const { civList, buildPickerData } = require('../build-picker-data');

const upstreamDir = path.join(__dirname, '..', 'upstream');
const data = require('../upstream/data.json');
const strings = require('../upstream/strings.json');

async function tempCache() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpd-'));
  const cacheDir = path.join(dir, 'cache');
  fs.mkdirSync(cacheDir);
  const con = await (await DuckDBInstance.create(':memory:')).connect();
  await con.run('CREATE TABLE t (matchId INTEGER, started TIMESTAMP, finished TIMESTAMP, internalLeaderboardId INTEGER, map VARCHAR, patch INTEGER, rating INTEGER, team INTEGER, won BOOLEAN, civ VARCHAR, status VARCHAR)');
  const vals = [];
  for (let i = 1; i <= 5; i++) {
    for (const [team, civ, won] of [[1, 'franks', true], [2, 'goths', false]]) {
      vals.push(`(${i}, TIMESTAMP '2026-01-01', TIMESTAMP '2026-01-01' + INTERVAL 25 MINUTE, 6, 'rm_arabia', 1, 1000, ${team}, ${won}, '${civ}', 'player')`);
    }
  }
  await con.run(`INSERT INTO t VALUES ${vals.join(',')}`);
  await con.run(`COPY t TO '${path.join(cacheDir, 'match-2026-01-01.parquet')}' (FORMAT parquet)`);
  return { dir, cacheDir };
}

test('civList: one entry per upstream civ, sorted by name, with team bonus', () => {
  const list = civList(data, strings);
  const names = Object.keys(data.civs).sort();
  assert.deepEqual(list.map((c) => c.name), names);
  for (const c of list) {
    assert.equal(c.id, c.name.toLowerCase());
    assert.ok(c.teamBonus.length > 0, c.name);
  }
  assert.equal(list.find((c) => c.id === 'franks').teamBonus, 'Knight-line +2 line of sight');
});

test('buildPickerData writes the shared shape; failure leaves no file', async () => {
  const { dir, cacheDir } = await tempCache();
  const outFile = path.join(dir, 'picker-data.json');
  const now = new Date('2026-02-03T04:05:06Z');
  await buildPickerData({ cacheDir, upstreamDir, outFile, now });
  const d = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  assert.deepEqual(d.meta, { source: 'aoe2companion', sourceUrl: 'https://aoe2companion.com', from: '2026-01-01', to: '2026-01-01', generatedAt: '2026-02-03T04:05:06.000Z', minGames: 5, shortMaxMin: 20, longMinMin: 35 });
  assert.equal(d.civs.length, Object.keys(data.civs).length);
  assert.equal(d.scopes[0].id, 'all');
  const fr = d.civs.findIndex((c) => c.id === 'franks');
  assert.ok(d.ladders['1v1'].slices['all|all|all'].rows.some((r) => r[0] === fr && r[1] === 5 && r[2] === 5));
  assert.deepEqual(fs.readdirSync(dir).sort(), ['cache', 'picker-data.json']);

  const before = fs.readFileSync(outFile, 'utf8');
  await assert.rejects(buildPickerData({ cacheDir: path.join(dir, 'missing'), upstreamDir, outFile, now }));
  assert.equal(fs.readFileSync(outFile, 'utf8'), before);
  const fresh = path.join(dir, 'new.json');
  await assert.rejects(buildPickerData({ cacheDir: path.join(dir, 'missing'), upstreamDir, outFile: fresh, now }));
  assert.deepEqual(fs.readdirSync(dir).sort(), ['cache', 'picker-data.json']);
});
