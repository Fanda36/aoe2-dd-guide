(function (root) {
  const Z = 1.96;

  function wilsonLower(wins, games) {
    if (!games) return 0;
    const p = wins / games, z2 = Z * Z;
    return (p + z2 / (2 * games) - Z * Math.sqrt((p * (1 - p) + z2 / (4 * games)) / games)) / (1 + z2 / games);
  }

  const sliceOf = (data, o, map) => data.ladders[o.ladder].slices[`${o.scope}|${o.elo}|${map}`];
  // a row is [civ..., g, w, gShort, wShort, gLong, wLong]; 1 civ in 1v1, 2 in 2v2
  const split = (row) => { const n = row.length - 6; return { civs: row.slice(0, n), s: row.slice(n) }; };
  const median = (xs) => {
    const a = [...xs].sort((x, y) => x - y), m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const bucket = (games, wins) => ({ games, winRate: games >= 30 ? wins / games : null });
  const qualifies = (g, w) => g > 0 && w / g > 0.51;

  function rank(data, o) {
    const slice = sliceOf(data, o, o.map);
    if (!slice) return { games: 0, medianMin: null, relevantGames: 0, rows: [] };
    const all = slice.rows.map(split).map(({ civs, s: [g, w, gs, ws, gl, wl] }) => {
      const winRate = w / g, pickRate = g / (2 * slice.games);
      const shortRate = gs ? ws / gs : 0, longRate = gl ? wl / gl : 0;
      const enough = gs >= 30 && gl >= 30;
      return {
        civs, games: g, wins: w, winRate, lower: wilsonLower(w, g), pickRate,
        lowSample: g < 50,
        byLength: { short: bucket(gs, ws), medium: bucket(g - gs - gl, w - ws - wl), long: bucket(gl, wl) },
        tempo: enough && shortRate - longRate >= 0.05 - 1e-9 ? 'early' : enough && longRate - shortRate >= 0.05 - 1e-9 ? 'late' : null,
      };
    });
    const med = median(all.map(r => r.pickRate));
    // "relevant" = at least the slice's median game count, but never under 50 and never more than 400 required
    const relevantGames = Math.min(400, Math.max(50, median(all.map(r => r.games))));
    // relevant rows first, by win rate; the rest below, by Wilson lower bound so small flukes sink
    const rows = all
      .filter(r => r.winRate > 0.51 && (o.myCiv == null || o.ladder !== '2v2' || r.civs.includes(o.myCiv)))
      .map(r => ({ ...r, relevant: r.games >= relevantGames, gem: !r.lowSample && r.winRate >= 0.53 && r.pickRate < med }))
      .sort((a, b) => b.relevant - a.relevant || (a.relevant ? b.winRate - a.winRate : b.lower - a.lower));
    // optional explicit sort; ties and rows without a value (null bucket) fall back to the Wilson lower bound
    const keys = {
      winRate: r => r.winRate, games: r => r.games, rare: r => -r.pickRate,
      short: r => r.byLength.short.winRate ?? -1, long: r => r.byLength.long.winRate ?? -1,
    };
    const key = Object.hasOwn(keys, o.sort) ? keys[o.sort] : null;
    if (key) rows.sort((a, b) => key(b) - key(a) || b.lower - a.lower);
    return { games: slice.games, medianMin: slice.medianMin, relevantGames, rows };
  }

  // what the page lists: the main list, the collapsed "fewer games" rows, and the highlight tiles
  function view(data, o) {
    const r = rank(data, o);
    const rec = o.sort === 'recommended' ? r : rank(data, { ...o, sort: 'recommended' });
    const recommended = !Object.hasOwn({ winRate: 1, games: 1, rare: 1, short: 1, long: 1 }, o.sort);
    const relevant = r.rows.filter(x => x.relevant);
    const list = recommended || o.reliableOnly ? relevant : r.rows;
    const fewer = recommended && !o.reliableOnly ? r.rows.filter(x => !x.relevant) : [];
    const pool = o.reliableOnly ? rec.rows.filter(x => x.relevant) : rec.rows;
    const top = pool[0] || null;
    const popular = pool.reduce((a, x) => (x.games > a.games ? x : a), top);
    return {
      games: r.games, medianMin: r.medianMin, relevantGames: r.relevantGames,
      found: r.rows.length, unreliable: r.rows.length - relevant.length,
      main: list.slice(0, o.limit ?? Infinity), mainTotal: list.length, fewer, total: list.length + fewer.length,
      tiles: { top, gem: pool.find(x => x.gem && x !== top) || null, popular: popular === top ? null : popular },
    };
  }

  function bestMaps(data, o) {
    const out = [];
    for (const m of data.ladders[o.ladder].maps) {
      if (m.id === 'all') continue;
      const slice = sliceOf(data, o, m.id);
      if (!slice) continue;
      let g = 0, w = 0;
      for (const row of slice.rows) {
        const { civs, s } = split(row);
        if (civs.includes(o.civ)) { g += s[0]; w += s[1]; }
      }
      if (qualifies(g, w)) out.push({ map: m.id, name: m.name, games: g, winRate: w / g, lowSample: g < 50, lower: wilsonLower(w, g) });
    }
    return out.sort((a, b) => b.lower - a.lower).slice(0, 5).map(({ lower, ...r }) => r);
  }

  // next state of the "fewer games" section: null = not decided yet. A click inside the results
  // keeps what the section showed ({ open }); a filter control resets it; sort and reliable keep it.
  const FILTERS = ['ladder', 'scope', 'elo', 'map', 'myciv'];
  function fewerOpenNext(current, ev) {
    if ('control' in ev) return FILTERS.includes(ev.control) ? null : current;
    return typeof ev.open === 'boolean' ? ev.open : current;
  }

  // CSS selector for the button that gets focus after a click inside the results, or null
  function focusSelector(b, page) {
    if (b.civ != null) return `[data-civ="${Number(b.civ)}"]`;
    if (b.sort != null) return `[data-sort="${b.sort}"]`;
    if (b.id === 'more') return `ol.list > li:nth-child(${page + 1}) :is(a, button)`;
    return null;
  }

  const api = { wilsonLower, rank, view, bestMaps, fewerOpenNext, focusSelector };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PickerLogic = api;
})(typeof self !== 'undefined' ? self : this);
