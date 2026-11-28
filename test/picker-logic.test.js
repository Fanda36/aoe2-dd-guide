const test = require('node:test');
const assert = require('node:assert');
const { wilsonLower, rank, view, bestMaps, fewerOpenNext, focusSelector } = require('../picker-logic.js');

const near = (a, b) => assert.strictEqual(a.toFixed(4), b);
const mk = (ladder, slices, maps) => ({
  civs: [0, 1, 2, 3].map(i => ({ id: 'c' + i, name: 'C' + i })),
  ladders: { [ladder]: { maps: maps || [{ id: 'all', name: 'All maps' }, { id: 'm1', name: 'M1' }, { id: 'm2', name: 'M2' }], slices } },
});
const opt = { ladder: '1v1', scope: 'all', elo: 'all', map: 'all' };

test('wilsonLower', () => {
  near(wilsonLower(58, 100), '0.4821');
  near(wilsonLower(4, 5), '0.3755');
  assert.strictEqual(wilsonLower(0, 0), 0);
});

test('rank filters > 51%, orders by lower, flags lowSample and pickRate', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 5, 4, 0, 0, 0, 0],
    [1, 400, 232, 0, 0, 0, 0],
    [2, 100, 51, 0, 0, 0, 0],
    [3, 100, 40, 0, 0, 0, 0],
  ] } });
  const r = rank(data, opt);
  assert.strictEqual(r.games, 1000);
  assert.strictEqual(r.medianMin, 25);
  assert.deepStrictEqual(r.rows.map(x => x.civs), [[1], [0]]);
  assert.strictEqual(r.rows[0].pickRate, 0.2);
  assert.strictEqual(r.rows[0].winRate, 0.58);
  assert.strictEqual(r.rows[1].lowSample, true);
  assert.strictEqual(r.rows[0].lowSample, false);
});

test('rank puts rows with a relevant number of games first, by win rate, and the rest below', () => {
  const data = mk('1v1', { 'all|all|all': { games: 5000, medianMin: 25, rows: [
    [0, 1000, 540, 0, 0, 0, 0],   // .54, relevant
    [1, 200, 120, 0, 0, 0, 0],    // .60, relevant (>= median 200)
    [2, 199, 160, 0, 0, 0, 0],    // .80, one game short of the median -> below
    [3, 10, 9, 0, 0, 0, 0],       // .90 on 10 games -> below, under [2] by lower bound
    [0, 300, 120, 0, 0, 0, 0],    // .40, filtered out, still counts for the median
  ] } });
  const r = rank(data, opt);
  assert.strictEqual(r.relevantGames, 200);
  assert.deepStrictEqual(r.rows.map(x => x.civs[0]), [1, 0, 2, 3]);
  assert.deepStrictEqual(r.rows.map(x => x.relevant), [true, true, false, false]);
});

test('rank sort option: win rate, games, rarest pick, short and long games', () => {
  const data = mk('1v1', { 'all|all|all': { games: 5000, medianMin: 25, rows: [
    [0, 1000, 540, 100, 70, 100, 40],   // .54  short .70  long .40
    [1, 200, 120, 40, 20, 40, 30],      // .60  short .50  long .75
    [2, 60, 36, 10, 9, 10, 9],          // .60  short and long under 30 games -> null, sorted last
    [3, 500, 290, 50, 30, 50, 30],      // .58  short .60  long .60
  ] } });
  const order = (sort) => rank(data, { ...opt, sort }).rows.map(x => x.civs[0]);
  assert.deepStrictEqual(order('winRate'), [1, 2, 3, 0]);   // .60 tie: 200 games beats 60 by lower bound
  assert.deepStrictEqual(order('games'), [0, 3, 1, 2]);
  assert.deepStrictEqual(order('rare'), [2, 1, 3, 0]);
  assert.deepStrictEqual(order('short'), [0, 3, 1, 2]);
  assert.deepStrictEqual(order('long'), [1, 3, 0, 2]);
  assert.deepStrictEqual(order(undefined), order('recommended'));
});

test('relevant threshold is the median game count kept between 50 and 400', () => {
  const one = (games) => rank(mk('1v1', { 'all|all|all': { games: 9999, medianMin: 25, rows: [[0, games, games, 0, 0, 0, 0]] } }), opt);
  assert.strictEqual(one(8).relevantGames, 50);
  assert.strictEqual(one(8).rows[0].relevant, false);
  assert.strictEqual(one(5000).relevantGames, 400);
  assert.strictEqual(one(400).rows[0].relevant, true);
});

test('tempo and gem', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 100, 60, 40, 28, 30, 12],   // early: .70 vs .40
    [1, 100, 60, 30, 12, 40, 28],   // late
    [2, 100, 60, 29, 29, 40, 10],   // short bucket < 30 -> null
    [3, 100, 60, 40, 24, 40, 22],   // diff .05 exactly -> early
    [0, 400, 240, 0, 0, 0, 0],
  ] } });
  const r = rank(data, opt);
  const by = (i, g) => r.rows.find(x => x.civs[0] === i && x.games === g);
  assert.strictEqual(by(0, 100).tempo, 'early');
  assert.strictEqual(by(1, 100).tempo, 'late');
  assert.strictEqual(by(2, 100).tempo, null);
  assert.strictEqual(by(3, 100).tempo, 'early');
  // median pickRate of 5 rows = 100/2000; only rows below it can be gems: none here
  assert.strictEqual(by(0, 100).gem, false);
  assert.strictEqual(by(0, 400).gem, false);
});

test('gem: winRate >= 0.53, not lowSample, pickRate below median', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 60, 32, 0, 0, 0, 0],    // .533, small pick -> gem
    [1, 200, 106, 0, 0, 0, 0],  // .53 but pick above median
    [2, 200, 100, 0, 0, 0, 0],
    [3, 40, 30, 0, 0, 0, 0],    // lowSample
    [0, 300, 150, 0, 0, 0, 0],
    [1, 100, 53, 0, 0, 0, 0],   // exactly .53, small pick -> gem
  ] } });
  const r = rank(data, opt);
  const gem = Object.fromEntries(r.rows.map(x => [x.civs[0] + ':' + x.games, x.gem]));
  assert.deepStrictEqual(gem, { '0:60': true, '1:200': false, '3:40': false, '1:100': true });
});

test('lowSample is under 50 games: 50 is not low', () => {
  const data = mk('1v1', {
    'all|all|all': { games: 1000, medianMin: 25, rows: [[0, 50, 30, 0, 0, 0, 0], [1, 49, 30, 0, 0, 0, 0]] },
    'all|all|m1': { games: 9, medianMin: 1, rows: [[0, 50, 30, 0, 0, 0, 0]] },
    'all|all|m2': { games: 9, medianMin: 1, rows: [[0, 49, 30, 0, 0, 0, 0]] },
  });
  assert.deepStrictEqual(rank(data, opt).rows.map(x => [x.games, x.lowSample]).sort(), [[49, true], [50, false]]);
  const b = bestMaps(data, { ladder: '1v1', scope: 'all', elo: 'all', civ: 0 });
  assert.deepStrictEqual(b.map(x => [x.map, x.lowSample]).sort(), [['m1', false], ['m2', true]]);
});

test('2v2 myCiv keeps pairs containing it, same-civ pair included', () => {
  const data = mk('2v2', { 'all|all|all': { games: 500, medianMin: 30, rows: [
    [0, 1, 100, 60, 0, 0, 0, 0],
    [1, 1, 100, 60, 0, 0, 0, 0],
    [2, 3, 100, 60, 0, 0, 0, 0],
  ] } });
  const r = rank(data, { ...opt, ladder: '2v2', myCiv: 1 });
  assert.deepStrictEqual(r.rows.map(x => x.civs).sort(), [[0, 1], [1, 1]]);
  assert.strictEqual(r.rows[0].pickRate, 0.1);
});

test('missing slice', () => {
  const data = mk('1v1', {});
  assert.deepStrictEqual(rank(data, opt), { games: 0, medianMin: null, relevantGames: 0, rows: [] });
});

test('bestMaps', () => {
  const data = mk('1v1', {
    'all|all|all': { games: 9, medianMin: 1, rows: [[0, 1000, 900, 0, 0, 0, 0]] },
    'all|all|m1': { games: 9, medianMin: 1, rows: [[0, 400, 232, 0, 0, 0, 0]] },
    'all|all|m2': { games: 9, medianMin: 1, rows: [[0, 5, 4, 0, 0, 0, 0], [1, 100, 51, 0, 0, 0, 0]] },
  });
  const b = bestMaps(data, { ladder: '1v1', scope: 'all', elo: 'all', civ: 0 });
  assert.deepStrictEqual(b.map(x => x.map), ['m1', 'm2']);
  assert.deepStrictEqual(b[0], { map: 'm1', name: 'M1', games: 400, winRate: 0.58, lowSample: false });
  assert.strictEqual(b[1].lowSample, true);
  assert.deepStrictEqual(bestMaps(data, { ladder: '1v1', scope: 'all', elo: 'all', civ: 1 }), []);
});

test('bestMaps 2v2 sums pairs containing civ per map', () => {
  const data = mk('2v2', {
    'all|all|m1': { games: 9, medianMin: 1, rows: [[0, 1, 50, 20, 0, 0, 0, 0], [0, 2, 50, 35, 0, 0, 0, 0], [1, 2, 50, 50, 0, 0, 0, 0]] },
  });
  const b = bestMaps(data, { ladder: '2v2', scope: 'all', elo: 'all', civ: 0 });
  assert.deepStrictEqual(b.map(x => [x.games, x.winRate]), [[100, 0.55]]);
});

test('rank byLength splits short, medium, long; null winRate under 30 games', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 200, 110, 60, 36, 50, 20],
    [1, 200, 110, 29, 20, 30, 15],
  ] } });
  const r = rank(data, opt);
  const a = r.rows.find(x => x.civs[0] === 0).byLength, b = r.rows.find(x => x.civs[0] === 1).byLength;
  assert.deepStrictEqual(a, {
    short: { games: 60, winRate: 0.6 }, medium: { games: 90, winRate: 0.6 }, long: { games: 50, winRate: 0.4 },
  });
  assert.deepStrictEqual(b.short, { games: 29, winRate: null });
  assert.deepStrictEqual(b.long, { games: 30, winRate: 0.5 });
  assert.deepStrictEqual(b.medium, { games: 141, winRate: 75 / 141 });
});

test('view picks the rows the page lists and the tiles from them', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 200, 120, 0, 0, 0, 0],   // .60, relevant (median 150)
    [1, 300, 165, 0, 0, 0, 0],   // .55, relevant, most played
    [2, 100, 60, 0, 0, 0, 0],    // .60, not relevant, gem
    [3, 60, 33, 0, 0, 0, 0],     // .55, not relevant
  ] } });
  const ids = (rows) => rows.map(x => x.civs[0]);
  const v = (x) => view(data, { ...opt, sort: 'recommended', ...x });

  let r = v({ reliableOnly: true });
  assert.deepStrictEqual([ids(r.main), r.mainTotal, ids(r.fewer), r.total], [[0, 1], 2, [], 2]);
  assert.deepStrictEqual([r.games, r.medianMin, r.relevantGames, r.found, r.unreliable], [1000, 25, 150, 4, 2]);
  assert.deepStrictEqual([r.tiles.top.civs[0], r.tiles.gem, r.tiles.popular.civs[0]], [0, null, 1]);

  r = v({ reliableOnly: false });
  assert.deepStrictEqual([ids(r.main), r.mainTotal, ids(r.fewer), r.total], [[0, 1], 2, [2, 3], 4]);
  assert.strictEqual(r.tiles.gem.civs[0], 2);

  r = v({ sort: 'games', reliableOnly: true });
  assert.deepStrictEqual([ids(r.main), r.mainTotal, r.fewer, r.total], [[1, 0], 2, [], 2]);
  assert.deepStrictEqual([r.tiles.top.civs[0], r.tiles.gem, r.tiles.popular.civs[0]], [0, null, 1]);

  r = v({ sort: 'games', reliableOnly: false });
  assert.deepStrictEqual([ids(r.main), r.mainTotal, r.fewer, r.total], [[1, 0, 2, 3], 4, [], 4]);
  assert.strictEqual(r.tiles.gem.civs[0], 2);

  r = v({ sort: 'bogus', reliableOnly: false });
  assert.deepStrictEqual(ids(r.fewer), [2, 3]);

  r = v({ reliableOnly: false, limit: 1 });
  assert.deepStrictEqual([ids(r.main), r.mainTotal, r.total], [[0], 2, 4]);
});

test('view tiles: popular is null when it is the top pick; nothing listed means no tiles', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 300, 180, 0, 0, 0, 0],   // top and most played
    [1, 200, 110, 0, 0, 0, 0],
    [2, 40, 30, 0, 0, 0, 0],     // not relevant
  ] } });
  let r = view(data, { ...opt, sort: 'recommended', reliableOnly: true });
  assert.strictEqual(r.tiles.popular, null);
  data.ladders['1v1'].slices['all|all|all'].rows = [[0, 300, 140, 0, 0, 0, 0], [1, 300, 140, 0, 0, 0, 0], [2, 60, 40, 0, 0, 0, 0], [3, 60, 40, 0, 0, 0, 0]];
  r = view(data, { ...opt, sort: 'recommended', reliableOnly: true });
  assert.deepStrictEqual([r.main, r.total, r.tiles, r.found], [[], 0, { top: null, gem: null, popular: null }, 2]);
  r = view(data, { ...opt, sort: 'recommended', reliableOnly: false });
  assert.deepStrictEqual([r.total, r.tiles.top.civs[0]], [2, 2]);
  assert.strictEqual(view(mk('1v1', {}), { ...opt, sort: 'recommended' }).total, 0);
});

test('inherited object keys as sort mean recommended', () => {
  const data = mk('1v1', { 'all|all|all': { games: 1000, medianMin: 25, rows: [
    [0, 300, 160, 0, 0, 0, 0], [1, 300, 180, 0, 0, 0, 0], [2, 60, 40, 0, 0, 0, 0], [3, 100, 90, 0, 0, 0, 0],
  ] } });
  const ids = (o) => rank(data, { ...opt, ...o }).rows.map(x => x.civs[0]);
  const want = ids({ sort: 'recommended' });
  for (const sort of ['constructor', 'toString', '__proto__']) {
    assert.deepStrictEqual(ids({ sort }), want, sort);
    assert.deepStrictEqual(view(data, { ...opt, sort, reliableOnly: false }).fewer.map(x => x.civs[0]), view(data, { ...opt, sort: 'recommended', reliableOnly: false }).fewer.map(x => x.civs[0]), sort);
  }
});

test('fewerOpenNext: clicks keep the DOM state, filter controls reset, sort and reliable keep', () => {
  assert.strictEqual(fewerOpenNext(null, { open: true }), true);
  assert.strictEqual(fewerOpenNext(true, { open: false }), false);
  assert.strictEqual(fewerOpenNext(true, { open: undefined }), true);
  assert.strictEqual(fewerOpenNext(null, { open: undefined }), null);
  for (const control of ['ladder', 'scope', 'elo', 'map', 'myciv']) assert.strictEqual(fewerOpenNext(true, { control }), null, control);
  for (const control of ['sort', 'reliable']) assert.strictEqual(fewerOpenNext(true, { control }), true, control);
});

test('focusSelector: Maps by civ, sort header by key, Show all to the first new row', () => {
  assert.strictEqual(focusSelector({ civ: '7' }, 30), '[data-civ="7"]');
  assert.strictEqual(focusSelector({ civ: '0' }, 30), '[data-civ="0"]');
  assert.strictEqual(focusSelector({ sort: 'long' }, 30), '[data-sort="long"]');
  assert.strictEqual(focusSelector({ id: 'more' }, 30), 'ol.list > li:nth-child(31) :is(a, button)');
  assert.strictEqual(focusSelector({ id: 'other' }, 30), null);
});
