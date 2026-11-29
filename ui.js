// Renders one opponent card as an HTML string; works via require and as a browser global `UI` (load after matchup.js).
(function (root) {
  const Matchup = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./matchup.js') : root.Matchup;
  const MAX_UNITS = 4, MAX_LACKS = 6, MAX_ANSWERS = 3, NO_TOP = 'you lack the final upgrade of this line';

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const list = items => '<ul>' + items.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>';
  // Decorative icon before a unit or tech name (the name is always beside it, so alt stays empty); nothing when the id is unknown.
  const icon = (icons, kind, name) => icons && Object.hasOwn(icons[kind + 's'], name) ? '<img class="icon" src="icons/' + kind + '/' + icons[kind + 's'][name] + '.png" alt="" width="24" height="24" loading="lazy">' : '';
  const techList = (techs, icons) => '<ul>' + techs.map(t => '<li class="tech">' + icon(icons, 'tech', t.name) + '<span><b class="tech-name">' + esc(t.name) + '</b>: ' + esc(t.effect) + '</span></li>').join('') + '</ul>';

  // All answers are rendered; those past MAX_ANSWERS carry "extra" so narrow layouts can fold them behind the +N button.
  function answerHtml(userProfile, unit, icons) {
    const r = Matchup.answers(userProfile, unit);
    if (r.none) return '<span class="answer none">no standard answer in your tree</span>';
    const spans = r.lines.map((l, i) => {
      const txt = l.castle && l.imperial && l.castle !== l.imperial ? l.castle + ' → ' + l.imperial : (l.imperial || l.castle);
      return '<span class="answer' + (i >= MAX_ANSWERS ? ' extra' : '') + '">' + icon(icons, 'unit', l.imperial || l.castle) + esc(txt) +
        (l.missingTop ? ' <span class="missing-top" role="img" title="' + NO_TOP + '" aria-label="' + NO_TOP + '">*</span>' : '') + '</span>';
    });
    const extra = r.lines.length - MAX_ANSWERS;
    return spans.join('') + (extra > 0 ? '<button type="button" class="more-answers" title="Show ' + extra + ' more">+' + extra + '</button>' : '');
  }

  // Order in the markup is name, answer, info: narrow layouts read it top to bottom, wide layouts place the three as table columns.
  function unitRow(userProfile, u, icons) {
    const unique = u.group === 'unique';
    const info = (u.mechanic ? '<span class="mechanic">' + esc(u.mechanic) + '</span>' : '') + (u.delta ? '<span class="delta">' + esc(u.delta) + '</span>' : '');
    return '<li class="unit ' + esc(u.group) + '"><span class="u-name">' + icon(icons, 'unit', u.name) + '<span><b class="unit-name">' + esc(u.name) + '</b>' + (unique ? ' <span class="tag">unique</span>' : '') + '</span></span> ' +
      '<span class="u-answer">' + answerHtml(userProfile, u, icons) + '</span>' + (info ? '<span class="u-info">' + info + '</span>' : '') + '</li>';
  }

  function renderCard(PROFILES, userCiv, opponentCiv) {
    const get = n => Object.hasOwn(PROFILES.civs, n) ? PROFILES.civs[n] : null;
    const me = get(userCiv), opp = get(opponentCiv);
    if (!me || !opp) return '<div class="card unknown"><p>Unknown civilization: ' + esc(!opp ? opponentCiv : userCiv) + '</p></div>';
    const out = ['<div class="card"><h2>' + esc(opp.name) + ' <small>' + esc(opp.type) + '</small></h2><div class="card-body">'];
    const expect = [opp.expect, opp.peak].filter(Boolean);
    if (expect.length) out.push('<section class="expect">' + expect.map((t, i) => '<p class="' + (i || !opp.expect ? 'peak' : 'expect-line') + '">' + esc(t) + '</p>').join('') + '</section>');
    if (opp.bonuses.military.length) out.push('<section class="military"><h3>Military bonuses</h3>' + list(opp.bonuses.military) + '</section>');
    if (opp.units.length) {
      const rows = opp.units.map(u => unitRow(me, u, PROFILES.icons));
      const legend = rows.some(r => r.includes('class="missing-top"')) ? '<p class="legend"><span class="missing-top">*</span> ' + NO_TOP + '</p>' : '';
      out.push('<section class="units"><h3>Units to watch <span class="h-note">green = your answer as ' + esc(me.name) + '</span></h3><ul>' + rows.slice(0, MAX_UNITS).join('') + '</ul>' +
        (rows.length > MAX_UNITS ? '<details class="more-units"><summary>+' + (rows.length - MAX_UNITS) + ' more</summary><ul>' + rows.slice(MAX_UNITS).join('') + '</ul></details>' : '') + legend + '</section>');
    }
    const major = opp.techs.filter(t => !t.minor), minor = opp.techs.filter(t => t.minor);
    if (major.length) out.push('<section class="techs"><h3>Unique techs</h3>' + techList(major, PROFILES.icons) + '</section>');
    if (opp.lacks.length) out.push('<section class="lacks"><h3>They lack</h3><p>' + opp.lacks.slice(0, MAX_LACKS).map(esc).join(', ') + '</p></section>');
    // Always visible: a fold costs a click mid-game, so the lower-priority facts are only dimmed, never hidden.
    if (opp.bonuses.other.length) out.push('<section class="other"><h3>Other bonuses</h3>' + list(opp.bonuses.other) + '</section>');
    if (opp.teamBonus) out.push('<section class="team"><h3>Team bonus</h3><p>' + esc(opp.teamBonus) + '</p></section>');
    if (minor.length) out.push('<section class="minor"><h3>Minor techs</h3>' + techList(minor, PROFILES.icons) + '</section>');
    out.push('</div></div>');
    return out.join('');
  }

  function matchCivs(query, names) {
    const q = String(query).trim().toLowerCase();
    if (!q) return names.slice();
    const prefix = [], sub = [];
    for (const n of names) {
      const i = n.toLowerCase().indexOf(q);
      if (i === 0) prefix.push(n); else if (i > 0) sub.push(n);
    }
    return prefix.concat(sub);
  }

  function parseHash(hash) {
    const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    return { you: p.get('you') || '', vs: p.get('vs') || '' };
  }

  function formatHash({ you, vs }) {
    const p = new URLSearchParams();
    if (you) p.set('you', you);
    if (vs) p.set('vs', vs);
    return '#' + p.toString();
  }

  const api = { renderCard, matchCivs, parseHash, formatHash };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UI = api;
})(typeof self !== 'undefined' ? self : this);
