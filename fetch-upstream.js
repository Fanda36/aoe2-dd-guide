/**
 * Upstream snapshot
 *
 * Fetches the aoe2techtree data and English strings at one pinned commit
 * (the current master SHA) and stores them under upstream/ with a meta.json
 * recording that SHA and its commit date.
 */

const fs = require('fs');
const path = require('path');

const REPO = 'SiegeEngineers/aoe2techtree';
const API_URL = `https://api.github.com/repos/${REPO}/commits/master`;
const rawUrl = (sha, file) => `https://raw.githubusercontent.com/${REPO}/${sha}/${file}`;

async function defaultGet(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'aoe2-matchup-kb' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function fetchUpstream({ get = defaultGet, outDir = path.join(__dirname, 'upstream') } = {}) {
  const commit = JSON.parse(await get(API_URL));
  const sha = commit.sha;
  const date = commit.commit.committer.date;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`unexpected commit sha from ${API_URL}`);

  // Fetch everything before writing so a failure leaves outDir untouched.
  const data = await get(rawUrl(sha, 'data/data.json'));
  const strings = await get(rawUrl(sha, 'data/locales/en/strings.json'));

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'data.json'), data);
  fs.writeFileSync(path.join(outDir, 'strings.json'), strings);
  fs.writeFileSync(path.join(outDir, 'meta.json'), `${JSON.stringify({ sha, date }, null, 2)}\n`);
}

if (require.main === module) {
  fetchUpstream().then(
    () => console.log('upstream snapshot written to upstream/'),
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}

module.exports = { fetchUpstream };
