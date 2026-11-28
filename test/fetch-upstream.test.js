const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fetchUpstream } = require('../fetch-upstream.js');

const SHA = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0';
const DATE = '2026-03-14T09:26:53Z';
const API_URL = 'https://api.github.com/repos/SiegeEngineers/aoe2techtree/commits/master';
const DATA_TEXT = '{"civs":[]}';
const STRINGS_TEXT = '{"1":"Aztecs"}';

function fakeGet(overrides = {}) {
  const responses = {
    [API_URL]: JSON.stringify({ sha: SHA, commit: { committer: { date: DATE } } }),
    [`https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${SHA}/data/data.json`]: DATA_TEXT,
    [`https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${SHA}/data/locales/en/strings.json`]: STRINGS_TEXT,
    ...overrides,
  };
  const requested = [];
  const get = async (url) => {
    requested.push(url);
    if (!(url in responses)) throw new Error(`unexpected request ${url}`);
    return responses[url];
  };
  return { get, requested };
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-upstream-'));
}

test('stores data, strings and meta for the pinned commit', async () => {
  const outDir = tempDir();
  const { get, requested } = fakeGet();

  await fetchUpstream({ get, outDir });

  assert.equal(fs.readFileSync(path.join(outDir, 'data.json'), 'utf8'), DATA_TEXT);
  assert.equal(fs.readFileSync(path.join(outDir, 'strings.json'), 'utf8'), STRINGS_TEXT);
  assert.ok(requested.includes(`https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${SHA}/data/data.json`));
  assert.ok(requested.includes(`https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${SHA}/data/locales/en/strings.json`));
  assert.ok(fs.existsSync(path.join(outDir, 'meta.json')));
});

test('meta.json holds the commit sha and date, pretty-printed', async () => {
  const outDir = tempDir();
  const { get } = fakeGet();

  await fetchUpstream({ get, outDir });

  assert.equal(
    fs.readFileSync(path.join(outDir, 'meta.json'), 'utf8'),
    `${JSON.stringify({ sha: SHA, date: DATE }, null, 2)}\n`,
  );
});

test('a failed request rejects with its URL and writes nothing', async () => {
  const outDir = tempDir();
  const failing = `https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${SHA}/data/data.json`;
  const { get } = fakeGet();
  const broken = async (url) => {
    if (url === failing) throw new Error(`404 ${url}`);
    return get(url);
  };

  await assert.rejects(fetchUpstream({ get: broken, outDir }), (err) => err.message.includes(failing));
  assert.deepEqual(fs.readdirSync(outDir), []);
});
