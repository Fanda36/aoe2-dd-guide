/**
 * Match dump cache
 *
 * Keeps the aoe2companion daily match dumps (match-YYYY-MM-DD.parquet) of the
 * last N months under stats-cache/ and records what the cache holds in
 * meta.json.
 */

const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const LIST_URL = 'https://data.aoe2companion.com/api/dump/list';
const HEADERS = { 'User-Agent': 'aoe2-matchup-kb' };
const PARALLEL = 4;
const DAY_KEY = /^match-(\d{4}-\d{2}-\d{2})\.parquet$/;

async function defaultGet(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function defaultGetFile(url, destPath) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(destPath));
}

// UTC day string `months` calendar months before `date`, day clamped to the month's length.
function monthsBefore(date, months) {
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date.getUTCDate(), last));
  return first.toISOString().slice(0, 10);
}

async function runLimited(items, limit, fn) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      results.push(await fn(item).then(() => null, (err) => err));
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results.filter(Boolean);
}

async function fetchMatches({
  get = defaultGet,
  getFile = defaultGetFile,
  cacheDir = path.join(__dirname, 'stats-cache'),
  months = 6,
  today = new Date(),
} = {}) {
  const to = today.toISOString().slice(0, 10);
  const from = monthsBefore(today, months);
  const listing = JSON.parse(
    await get(LIST_URL).catch((err) => {
      throw new Error(`${err.message} (${LIST_URL})`);
    }),
  );
  const days = listing
    .map((e) => ({ ...e, day: (DAY_KEY.exec(e.key) || [])[1] }))
    .filter((e) => e.day && e.day >= from && e.day < to)
    .sort((a, b) => (a.day < b.day ? -1 : 1));

  fs.mkdirSync(cacheDir, { recursive: true });
  for (const name of fs.readdirSync(cacheDir)) {
    const cachedDay = (DAY_KEY.exec(name) || [])[1];
    if (cachedDay && (cachedDay < from || cachedDay >= to)) fs.rmSync(path.join(cacheDir, name));
  }

  const missing = days.filter((e) => {
    const file = path.join(cacheDir, e.key);
    return !fs.existsSync(file) || fs.statSync(file).size !== e.size;
  });
  const errors = await runLimited(missing, PARALLEL, async (e) => {
    const tmp = path.join(cacheDir, `${e.key}.part`);
    try {
      await getFile(e.url, tmp);
      fs.renameSync(tmp, path.join(cacheDir, e.key));
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      throw new Error(`${err.message} (${e.url})`);
    }
  });
  if (errors.length) throw errors[0];

  const meta = {
    source: LIST_URL,
    from: days.length ? days[0].day : null,
    to: days.length ? days[days.length - 1].day : null,
    files: days.length,
    fetchedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(cacheDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let months;
  if (args.length) {
    if (args.length !== 2 || args[0] !== '--months' || !/^[1-9]\d*$/.test(args[1])) {
      console.error('usage: node fetch-matches.js [--months N]  (N a positive integer)');
      process.exit(1);
    }
    months = Number(args[1]);
  }
  fetchMatches({ months }).then(
    (meta) => console.log(`stats-cache/ holds ${meta.files} days, ${meta.from} to ${meta.to}`),
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}

module.exports = { fetchMatches };
