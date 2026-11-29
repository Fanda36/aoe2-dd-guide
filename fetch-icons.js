// Downloads the unit and tech icons profiles-data.js refers to into icons/, from aoe2techtree at the pinned commit.
// Upstream names icon files by the game's picture index, which only its per-civ tree files record; here they are saved by unit or tech id.
const fs = require('node:fs');
const path = require('node:path');
const P = require('./profiles-data.js');

const RAW = `https://raw.githubusercontent.com/SiegeEngineers/aoe2techtree/${P.meta.sha}/`;
const KINDS = [['Unit', 'unit', P.icons.units], ['Tech', 'tech', P.icons.techs]];

async function get(file) {
  const res = await fetch(RAW + file, { headers: { 'User-Agent': 'aoe2-matchup-kb' } });
  if (!res.ok) throw new Error(`${res.status} ${RAW}${file}`);
  return Buffer.from(await res.arrayBuffer());
}

(async () => {
  const todo = [];
  for (const [remote, local, ids] of KINDS) {
    fs.mkdirSync(path.join(__dirname, 'icons', local), { recursive: true });
    for (const id of new Set(Object.values(ids))) {
      const file = path.join(__dirname, 'icons', local, `${id}.png`);
      if (!fs.existsSync(file)) todo.push({ remote, id, file });
    }
  }
  if (todo.length) {
    const picture = { Unit: {}, Tech: {} };
    const trees = await Promise.all(Object.keys(P.civs).map((c) => get(`data/trees/${c.toUpperCase()}.json`)));
    for (const t of trees) for (const n of JSON.parse(t).units_techs) if (picture[n.use_type]) picture[n.use_type][n.node_id] ??= n.picture_index;
    for (let i = 0; i < todo.length; i += 16) {
      await Promise.all(todo.slice(i, i + 16).map(async ({ remote, id, file }) => {
        const index = picture[remote][id];
        if (index === undefined) throw new Error(`no picture index for ${remote} ${id}`);
        fs.writeFileSync(file, await get(`img/${remote}/${index}.png`));
      }));
    }
  }
  console.log(`icons/: ${todo.length} downloaded`);
})().catch((err) => { console.error(err.message); process.exitCode = 1; });
