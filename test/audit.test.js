const test = require('node:test');
const assert = require('node:assert');
const M = require('../matchup.js');
const P = require('../profiles-data.js');

const AUDIT_MIN = 0.8; // a line scoring below this in every age present (feudal, castle, imperial) contradicts the game's weak-vs text

// "threat|lineId" -> reason, for every text-suggested line the stat model rates as losing badly in both ages.
// The threat is the plain unit name when every civ with a row of that name disagrees on the line, else "Civ|name" per disagreeing civ.
function disagreements() {
  const hits = [], rowCivs = {};
  for (const [civName, civ] of Object.entries(P.civs)) {
    for (const row of civ.units) {
      (rowCivs[row.name] = rowCivs[row.name] || new Set()).add(civName);
      for (const id of M.lineIds(row)) {
        const [castleNames, impNames, tops] = M.LINES[id];
        const pick = (age, name) => (name === undefined ? undefined : row.scores[age][name]);
        const feudalNames = M.FEUDAL[id];
        const feudal = feudalNames && row.scores.feudal ? row.scores.feudal[feudalNames[feudalNames.length - 1]] : undefined;
        const present = [feudal, pick('castle', castleNames[castleNames.length - 1]), pick('imperial', (tops || impNames)[0])]
          .filter(s => s !== undefined);
        if (!present.length || Math.max(...present) >= AUDIT_MIN) continue;
        const term = row.weakVs.find(t => M.TERMS[t] && M.TERMS[t].includes(id));
        hits.push({ civName, name: row.name, id, reason: M.OVERRIDES[row.name] ? 'audited override' : `weak vs "${term}"` });
      }
    }
  }
  const found = {};
  for (const h of hits) {
    const all = hits.filter(x => x.name === h.name && x.id === h.id).length === rowCivs[h.name].size;
    found[(all ? h.name : h.civName + '|' + h.name) + '|' + h.id] = h.reason;
  }
  return found;
}

test('every disagreement between weak-vs text and the stat model is a listed exception, and vice versa', () => {
  const found = disagreements();
  const listed = {};
  for (const [key, lines] of Object.entries(M.AUDIT_EXCEPTIONS)) {
    for (const [id, reason] of Object.entries(lines)) listed[key + '|' + id] = reason;
  }
  const missing = Object.keys(found).filter(k => !(k in listed));
  const stale = Object.keys(listed).filter(k => !(k in found));
  assert.deepStrictEqual({ missing, stale }, { missing: [], stale: [] });
  assert.deepStrictEqual(listed, found);
});
