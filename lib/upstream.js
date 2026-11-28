const flat = (s) => s && s.replace(/\s*<br>\s*/g, ' ').trim();
const strip = (s) => s.replace(/<[^>]*>/g, '').trim();
const join = (a, b) => (a.endsWith('/') ? a + b : `${a} ${b}`);
const terms = (s) => s.split(/,\s*(?:and\s+)?|\s+and\s+/).map((t) => t.trim()).filter(Boolean);
const nameAt = (strings, o) => flat(strings[o.LanguageNameId] || strings[o.LanguageNameId + 9000] || strings[o.LanguageNameId + 10000]);

const unitName = nameAt;
const techName = nameAt;

function parseCivHelp(text) {
  const lines = text.split(/\s*<br>\s*/).map((l) => l.trim());
  const out = { type: lines[0].replace(/\s*civilization$/, ''), bonuses: [], uniqueUnits: [], uniqueTechs: [], teamBonus: '' };
  let section = 'bonuses';
  const techs = [];
  let items = out.bonuses;
  for (const line of lines.slice(1)) {
    const header = line.match(/^<b>(.*?):<\/b>$/);
    if (header) {
      section = header[1];
      items = section === 'Unique Techs' ? techs : [];
      continue;
    }
    if (!line) continue;
    if (section.startsWith('Unique Unit')) {
      for (const u of line.split(/\),\s*/)) {
        const m = u.match(/^(.+?)\s*\((.+?)\)?$/);
        out.uniqueUnits.push({ name: m[1], role: m[2] });
      }
    } else if (section === 'Team Bonus') {
      out.teamBonus = out.teamBonus ? join(out.teamBonus, strip(line)) : strip(line);
    } else if (line.startsWith('•')) {
      items.push(strip(line.slice(1)));
    } else if (items.length) {
      items[items.length - 1] = join(items[items.length - 1], strip(line));
    }
  }
  out.uniqueTechs = techs.map((t) => {
    const m = t.match(/^(.+?) \((.*)\)$/);
    return { name: m[1], effect: m[2] };
  });
  return out;
}

const unitHelp = (strings, unit) => strings[unit.LanguageNameId + 21000];

function parseUnitHelp(text) {
  if (!text) return null;
  const desc = strip(text.split(/<br>\n/)[1] || '');
  const strong = desc.match(/\bstrong vs\. ([^.]*)\./i);
  const weak = desc.match(/\bWeak vs\. ([^.]*)\./);
  const cut = desc.search(/(?:exceptionally )?(?:strong|weak) vs\./i);
  return {
    mechanic: (cut < 0 ? desc : desc.slice(0, cut)).trim().replace(/\.$/, ''),
    strongVs: strong ? terms(strong[1]) : [],
    weakVs: weak ? terms(weak[1]) : [],
  };
}

module.exports = { unitName, techName, parseCivHelp, unitHelp, parseUnitHelp };
