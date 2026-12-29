// What in my tree beats this unit? Pure, dependency-free; works via require and as a browser global `Matchup`.
(function (root) {
  // Each line: [castle-tier names, imperial-tier names, optional top-tier names], weakest to best.
  // Top defaults to the last name; regional replacements of the final tier are listed explicitly.
  const LINES = {
    militia:   [['Militia', 'Man-at-Arms', 'Long Swordsman'], ['Two-Handed Swordsman', 'Champion', 'Legionary'], ['Champion', 'Legionary']],
    spearman:  [['Spearman', 'Pikeman'], ['Halberdier']],
    skirmisher: [['Skirmisher', 'Elite Skirmisher'], ['Imperial Skirmisher'], ['Elite Skirmisher', 'Imperial Skirmisher']],
    archer:    [['Archer', 'Crossbowman'], ['Arbalester']],
    handcannon: [[], ['Hand Cannoneer']],
    mountedArcher: [['Cavalry Archer'], ['Heavy Cavalry Archer']],
    mountedCrossbow: [['Mounted Crossbowman'], ['Heavy Mounted Crossbowman']],
    scout:     [['Scout Cavalry', 'Light Cavalry'], ['Hussar', 'Winged Hussar'], ['Hussar', 'Winged Hussar']],
    knight:    [['Knight'], ['Cavalier', 'Paladin', 'Savar'], ['Paladin', 'Savar']],
    heiGuang:  [['Hei Guang Cavalry'], ['Heavy Hei Guang Cavalry']],
    steppeLancer: [['Steppe Lancer'], ['Elite Steppe Lancer']],
    battleElephant: [['Battle Elephant'], ['Elite Battle Elephant']],
    camel:     [['Camel Rider'], ['Heavy Camel Rider', 'Imperial Camel Rider'], ['Heavy Camel Rider', 'Imperial Camel Rider']],
    elephantArcher: [['Elephant Archer'], ['Elite Elephant Archer']],
    champi:    [['Champi Warrior'], ['Elite Champi Warrior']],
    eagle:     [['Eagle Scout', 'Eagle Warrior'], ['Elite Eagle Warrior']],
    monk:      [['Monk'], []],
    scorpion:  [['Scorpion'], ['Heavy Scorpion']],
    mangonel:  [['Mangonel'], ['Onager', 'Siege Onager']],
    rocketCart: [['Rocket Cart'], ['Heavy Rocket Cart']],
    bombard:   [[], ['Bombard Cannon']],
    slinger:   [['Slinger'], []],
  };

  // Feudal Age names per line id; lines missing here have no Feudal answer.
  const FEUDAL = {
    militia: ['Man-at-Arms'], spearman: ['Spearman'], skirmisher: ['Skirmisher'],
    archer: ['Archer'], scout: ['Scout Cavalry'], eagle: ['Eagle Scout'],
  };

  // Upstream weak-vs term -> lines that answer it.
  const TERMS = {
    'Archery Units': ['archer', 'mountedArcher', 'mountedCrossbow', 'slinger'],
    'Siege Weapons': ['mangonel', 'bombard', 'scorpion', 'rocketCart'],
    'Scout Cavalry-line': ['scout'],
    'Cavalry': ['knight', 'camel', 'scout', 'heiGuang', 'steppeLancer', 'battleElephant'],
    'Militia-line': ['militia', 'champi'],
    'Skirmishers': ['skirmisher'],
    'Camel Riders': ['camel'],
    'Spearman-line': ['spearman'],
    'Monks': ['monk'],
    'units at close range': ['militia', 'knight', 'heiGuang', 'battleElephant', 'champi'],
    'Infantry': ['militia', 'spearman', 'champi', 'eagle'],
    'Foot Archers': ['archer'],
    'Mangonel-line': ['mangonel', 'rocketCart'],
    'Scorpions': ['scorpion'],
    'Ranged Soldiers': ['archer', 'handcannon', 'slinger'],
    'Ranged Soldiers at long range': ['archer', 'handcannon'],
    'Gunners': ['handcannon'],
    'Mounted Archers': ['mountedArcher', 'mountedCrossbow', 'elephantArcher'],
    'Eagle Warriors': ['eagle'],
    'Foot Archers at long range': ['archer'],
  };
  const IGNORE = [];

  // Audited cases where the upstream weak-vs text gives the wrong counter; keyed by unit name.
  const OVERRIDES = {
    'War Wagon': ['mangonel', 'rocketCart', 'bombard', 'knight', 'heiGuang', 'steppeLancer'],
    'Coustillier': ['spearman', 'camel', 'monk'],
    'Janissary': ['knight', 'heiGuang', 'steppeLancer', 'mangonel', 'scout'],
  };

  // Pairs where the stat model (lib/combat.js) disagrees with the game's weak-vs text, kept for human review; the card hides the score for them.
  // Keyed by the plain unit name when every civ with a row of that name disagrees on the line, else by 'Civ|Unit' for each disagreeing civ (ui.js hides the badge by either key); then line id.
  // test/audit.test.js fails on any pair missing here and on any stale one.
  const AUDIT_EXCEPTIONS = {
    'Incas|Champi Warrior': { camel: 'weak vs "Cavalry"' },
    'Mapuche|Champi Warrior': { camel: 'weak vs "Cavalry"' },
    'Berbers|Camel Rider': { archer: 'weak vs "Foot Archers"' },
    'Byzantines|Camel Rider': { archer: 'weak vs "Foot Archers"' },
    'Cumans|Cavalry Archer': { militia: 'weak vs "units at close range"' },
    'Huns|Cavalry Archer': { champi: 'weak vs "units at close range"', militia: 'weak vs "units at close range"' },
    'Magyars|Cavalry Archer': { militia: 'weak vs "units at close range"' },
    'Mongols|Cavalry Archer': { militia: 'weak vs "units at close range"' },
    'Tatars|Cavalry Archer': { militia: 'weak vs "units at close range"' },
    'Danes|Mounted Crossbowman': { militia: 'weak vs "units at close range"' },
    'Poles|Mounted Crossbowman': { militia: 'weak vs "units at close range"' },
    'Saxons|Mounted Crossbowman': { militia: 'weak vs "units at close range"' },
    'Spanish|Mounted Crossbowman': { militia: 'weak vs "units at close range"' },
    'Cumans|Steppe Lancer': { archer: 'weak vs "Archery Units"' },
    'Jurchens|Steppe Lancer': { archer: 'weak vs "Archery Units"' },
    'Mongols|Steppe Lancer': { archer: 'weak vs "Archery Units"' },
    'Tatars|Steppe Lancer': { archer: 'weak vs "Archery Units"' },
    'Goths|Spearman': { spearman: 'weak vs "Infantry"' },
    'Mayans|Archer': { militia: 'weak vs "units at close range"' },
    'Turks|Hand Cannoneer': { handcannon: 'weak vs "Ranged Soldiers"' },
    'Arambai': { bombard: 'weak vs "Siege Weapons"' },
    'Berserk': { archer: 'weak vs "Archery Units"' },
    'Condottiero': { camel: 'weak vs "Cavalry"', scout: 'weak vs "Cavalry"', steppeLancer: 'weak vs "Cavalry"', archer: 'weak vs "Archery Units"' },
    'Eagle Scout': { camel: 'weak vs "Cavalry"', scout: 'weak vs "Cavalry"', steppeLancer: 'weak vs "Cavalry"' },
    'Gbeto': { handcannon: 'weak vs "Ranged Soldiers"' },
    'Huskarl': { camel: 'weak vs "Cavalry"' },
    'Genoese Crossbowman': { mountedArcher: 'weak vs "Archery Units"', mountedCrossbow: 'weak vs "Archery Units"', slinger: 'weak vs "Archery Units"', bombard: 'weak vs "Siege Weapons"' },
    'Imperial Camel Rider': { archer: 'weak vs "Foot Archers"' },
    'Jaguar Warrior': { camel: 'weak vs "Cavalry"', scout: 'weak vs "Cavalry"', heiGuang: 'weak vs "Cavalry"', steppeLancer: 'weak vs "Cavalry"', archer: 'weak vs "Archery Units"' },
    'Liao Dao': { archer: 'weak vs "Ranged Soldiers at long range"' },
    'Mameluke': { mountedArcher: 'weak vs "Archery Units"', mountedCrossbow: 'weak vs "Archery Units"', slinger: 'weak vs "Archery Units"' },
    'Rattan Archer': { bombard: 'weak vs "Siege Weapons"' },
    'Temple Guard': { champi: 'weak vs "Militia-line"' },
    'Steppe Lancer': { slinger: 'weak vs "Archery Units"' },
    'Throwing Axeman': { archer: 'weak vs "Archery Units"', mountedArcher: 'weak vs "Archery Units"', mountedCrossbow: 'weak vs "Archery Units"', mangonel: 'weak vs "Siege Weapons"', bombard: 'weak vs "Siege Weapons"' },
    'Varangian Guard': { champi: 'weak vs "Militia-line"' },
    'War Wagon': { bombard: 'audited override' },
    'Woad Raider': { archer: 'weak vs "Archery Units"', camel: 'weak vs "Cavalry"', steppeLancer: 'weak vs "Cavalry"' },
  };

  function best(names, have) {
    for (let i = names.length - 1; i >= 0; i--) if (have.has(names[i])) return names[i];
    return null;
  }

  function lineIds(threatUnit) {
    if (OVERRIDES[threatUnit.name]) return OVERRIDES[threatUnit.name];
    const ids = [];
    for (const t of threatUnit.weakVs) {
      if (IGNORE.includes(t)) continue;
      if (!TERMS[t]) throw new Error('Unmapped weak-vs term: ' + t);
      for (const id of TERMS[t]) if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  function answers(userProfile, threatUnit) {
    const have = new Set(userProfile.tree);
    const lines = [];
    for (const id of lineIds(threatUnit)) {
      const [castleNames, impNames, tops] = LINES[id];
      const castle = best(castleNames, have), imperial = best(impNames, have);
      // shortcut: a line with only a Feudal name is skipped like an unanswered one; upgrade if Feudal-only answers should show.
      if (!castle && !imperial) continue;
      const feudal = best(FEUDAL[id] || [], have);
      const top = tops || [impNames[impNames.length - 1] || castleNames[castleNames.length - 1]];
      lines.push({ feudal, castle, imperial, missingTop: !top.some(n => have.has(n)) });
    }
    return { lines, none: lines.length === 0 };
  }

  const api = { answers, lineIds, LINES, FEUDAL, TERMS, IGNORE, OVERRIDES, AUDIT_EXCEPTIONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Matchup = api;
})(typeof self !== 'undefined' ? self : this);
