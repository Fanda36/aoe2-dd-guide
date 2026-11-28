'use strict';
const fs = require('fs');
const path = require('path');
const { parseCivHelp } = require('./lib/upstream');
const { aggregate } = require('./lib/picker-stats');

function civList(data, strings) {
  return Object.keys(data.civs).sort().map((name) => ({
    id: name.toLowerCase(),
    name,
    teamBonus: parseCivHelp(strings[data.civs[name].help_string_id]).teamBonus,
  }));
}

async function buildPickerData({
  cacheDir = path.join(__dirname, 'stats-cache'),
  upstreamDir = path.join(__dirname, 'upstream'),
  outFile = path.join(__dirname, 'picker-data.json'),
  now = new Date(),
} = {}) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(upstreamDir, f), 'utf8'));
  const civs = civList(read('data.json'), read('strings.json'));
  const { scopes, ladders, from, to } = await aggregate({ dir: cacheDir, civIds: civs.map((c) => c.id) });
  const meta = { source: 'aoe2companion', sourceUrl: 'https://aoe2companion.com', from, to, generatedAt: now.toISOString(), minGames: 5, shortMaxMin: 20, longMinMin: 35 };
  const tmp = `${outFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ meta, civs, scopes, ladders }));
  fs.renameSync(tmp, outFile);
}

if (require.main === module) {
  buildPickerData().then(
    () => console.log(`picker-data.json: ${fs.statSync(path.join(__dirname, 'picker-data.json')).size} bytes`),
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}

module.exports = { civList, buildPickerData };
