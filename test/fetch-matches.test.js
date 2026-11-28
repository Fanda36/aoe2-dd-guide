const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fetchMatches } = require('../fetch-matches.js');

const SOURCE = 'https://data.aoe2companion.com/api/dump/list';
const entry = (key, size = 5) => ({ key, size, url: `https://dump.cdn.aoe2companion.com/${key}` });
const day = (d) => entry(`match-${d}.parquet`);
const TODAY = new Date('2026-11-28T10:00:00Z');

function fakes({ listing, failOn } = {}) {
  const downloaded = [];
  const get = async (url) => {
    assert.equal(url, SOURCE);
    return JSON.stringify(listing);
  };
  const getFile = async (url, dest) => {
    fs.writeFileSync(dest, 'x'.repeat(5));
    if (url === failOn) throw new Error(`boom ${url}`);
    downloaded.push(url);
  };
  return { get, getFile, downloaded };
}

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-matches-'));
const url = (d) => `https://dump.cdn.aoe2companion.com/match-${d}.parquet`;

test('downloads days in [today - months, today) and records meta', async () => {
  const cacheDir = tempDir();
  const listing = [
    day('2026-05-27'), day('2026-05-28'), day('2026-11-27'), day('2026-11-28'),
    entry('match-2026-11-01.csv'), entry('profile.parquet'),
  ];
  const f = fakes({ listing });

  await fetchMatches({ ...f, cacheDir, months: 6, today: TODAY });

  assert.deepEqual(f.downloaded.sort(), [url('2026-05-28'), url('2026-11-27')]);
  assert.deepEqual(fs.readdirSync(cacheDir).sort(), ['match-2026-05-28.parquet', 'match-2026-11-27.parquet', 'meta.json']);
  const meta = JSON.parse(fs.readFileSync(path.join(cacheDir, 'meta.json'), 'utf8'));
  assert.deepEqual({ ...meta, fetchedAt: undefined }, { source: SOURCE, from: '2026-05-28', to: '2026-11-27', files: 2, fetchedAt: undefined });
  assert.ok(!Number.isNaN(Date.parse(meta.fetchedAt)));
});

test('skips cached days of matching size, re-downloads wrong size, deletes out-of-window match files only', async () => {
  const cacheDir = tempDir();
  fs.writeFileSync(path.join(cacheDir, 'match-2026-11-26.parquet'), 'x'.repeat(5));
  fs.writeFileSync(path.join(cacheDir, 'match-2026-11-27.parquet'), 'tiny');
  fs.writeFileSync(path.join(cacheDir, 'match-2020-01-01.parquet'), 'old');
  fs.writeFileSync(path.join(cacheDir, 'notes.txt'), 'keep');
  const f = fakes({ listing: [day('2026-11-26'), day('2026-11-27')] });

  await fetchMatches({ ...f, cacheDir, months: 6, today: TODAY });

  assert.deepEqual(f.downloaded, [url('2026-11-27')]);
  assert.deepEqual(fs.readdirSync(cacheDir).sort(), ['match-2026-11-26.parquet', 'match-2026-11-27.parquet', 'meta.json', 'notes.txt']);
});

test('a failed download throws with the URL, leaves no partial file and no meta', async () => {
  const cacheDir = tempDir();
  const f = fakes({ listing: [day('2026-11-26'), day('2026-11-27')], failOn: url('2026-11-27') });

  await assert.rejects(fetchMatches({ ...f, cacheDir, months: 6, today: TODAY }), new RegExp(url('2026-11-27')));

  assert.ok(!fs.existsSync(path.join(cacheDir, 'meta.json')));
  assert.ok(!fs.existsSync(path.join(cacheDir, 'match-2026-11-27.parquet')));
  assert.ok(fs.readdirSync(cacheDir).every((n) => n.endsWith('.parquet')));
});

test('a failing listing request throws with the listing URL', async () => {
  const get = async () => { throw new TypeError('fetch failed'); };

  await assert.rejects(fetchMatches({ get, getFile: async () => {}, cacheDir: tempDir(), months: 6, today: TODAY }), new RegExp(SOURCE));
});

test('an empty listing deletes nothing in the window, only out-of-window match files', async () => {
  const cacheDir = tempDir();
  fs.writeFileSync(path.join(cacheDir, 'match-2026-11-27.parquet'), 'x'.repeat(5));
  fs.writeFileSync(path.join(cacheDir, 'match-2020-01-01.parquet'), 'old');
  const f = fakes({ listing: [] });

  await fetchMatches({ ...f, cacheDir, months: 6, today: TODAY });

  assert.deepEqual(fs.readdirSync(cacheDir).sort(), ['match-2026-11-27.parquet', 'meta.json']);
});
