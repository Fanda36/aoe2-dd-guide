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

  function best(names, have) {
    for (let i = names.length - 1; i >= 0; i--) if (have.has(names[i])) return names[i];
    return null;
  }

  function answers(userProfile, threatUnit) {
    const have = new Set(userProfile.tree);
    let ids = OVERRIDES[threatUnit.name];
    if (!ids) {
      ids = [];
      for (const t of threatUnit.weakVs) {
        if (IGNORE.includes(t)) continue;
        if (!TERMS[t]) throw new Error('Unmapped weak-vs term: ' + t);
        for (const id of TERMS[t]) if (!ids.includes(id)) ids.push(id);
      }
    }
    const lines = [];
    for (const id of ids) {
      const [castleNames, impNames, tops] = LINES[id];
      const castle = best(castleNames, have), imperial = best(impNames, have);
      if (!castle && !imperial) continue;
      const top = tops || [impNames[impNames.length - 1] || castleNames[castleNames.length - 1]];
      lines.push({ castle, imperial, missingTop: !top.some(n => have.has(n)) });
    }
    return { lines, none: lines.length === 0 };
  }

  const api = { answers, LINES, TERMS, IGNORE, OVERRIDES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Matchup = api;
})(typeof self !== 'undefined' ? self : this);
