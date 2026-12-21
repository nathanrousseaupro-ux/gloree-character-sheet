/* ═══════════════════════════════════════════════════════
   Fiche de personnage à la table.
   Version courte de la fiche Glorée : ce qu'on suit pendant la
   partie (PV, santé mentale, stats, compétences bonus, blessures).
   Les règles reprennent assets/js/main.js : garder les deux en phase.
   ═══════════════════════════════════════════════════════ */

const SAVE_TABLE = [null, -5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
const STAT_KEYS = ['FOR', 'DEX', 'CON', 'INT', 'SAG', 'CHA'];
const SKILL_BONUS = 2;
const MENTAL_TIERS = [
  { min: 90, mod:  1, label: 'Apogée' },
  { min: 41, mod:  0, label: 'Stable' },
  { min: 10, mod: -1, label: 'Ébranlé' },
  { min:  0, mod: -2, label: 'Brisé' },
];
const SKILLS = [
  { name: 'Endurance',                 keys: ['CON', 'DEX'] },
  { name: 'Athlétisme',                keys: ['FOR'] },
  { name: 'Puissance',                 keys: ['FOR'] },
  { name: 'Acrobaties',                keys: ['DEX'] },
  { name: 'Discrétion',                keys: ['DEX'] },
  { name: 'Manipulation & Escamotage', keys: ['DEX'] },
  { name: 'Intimidation',              keys: ['CHA'] },
  { name: 'Persuasion',                keys: ['CHA'] },
  { name: 'Représentation',            keys: ['CHA'] },
  { name: 'Tromperie',                 keys: ['CHA', 'INT'] },
  { name: 'Investigation',             keys: ['INT'] },
  { name: 'Histoire & Connaissances',  keys: ['INT'] },
  { name: 'Nature',                    keys: ['INT'] },
  { name: 'Religion',                  keys: ['INT'] },
  { name: 'Énergies',                  keys: ['INT', 'SAG'] },
  { name: 'Intuition',                 keys: ['INT', 'SAG'] },
  { name: 'Médecine',                  keys: ['SAG'] },
  { name: 'Perception',                keys: ['SAG'] },
  { name: 'Survivaliste',              keys: ['INT', 'SAG'] },
  { name: 'Dressage',                  keys: ['SAG', 'CHA'] },
];
const WOUND_LABELS = ['Tête', 'Cou', 'Bras droit', 'Torse', 'Bras gauche', 'Dos', 'Jambe droite', 'Jambe gauche'];
const SKILL_NAMES = new Set(SKILLS.map(s => s.name));

function calcSave(v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  return SAVE_TABLE[Math.max(1, Math.min(20, Math.round(v)))];
}
function mentalTier(m) { return MENTAL_TIERS.find(t => m >= t.min) || MENTAL_TIERS[MENTAL_TIERS.length - 1]; }

function emptySheet(name) {
  return {
    name: cleanText(name, 40) || 'Personnage', race: '', classe: '',
    hpMax: null, hp: null, mental: 70,
    stats: { FOR: null, DEX: null, CON: null, INT: null, SAG: null, CHA: null },
    bonus: [], wounds: [], malus: 0, notes: '', source: 'manuel',
  };
}

/* Nettoie une fiche reçue (d'un joueur ou d'un fichier) : on ne garde que les champs connus. */
function cleanSheet(raw, fallbackName) {
  const s = emptySheet(fallbackName);
  if (!raw || typeof raw !== 'object') return s;
  const num = (v, lo, hi) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : clampInt(v, lo, hi);
  s.name = cleanText(raw.name, 40) || s.name;
  s.race = cleanText(raw.race, 40);
  s.classe = cleanText(raw.classe, 60);
  s.hpMax = num(raw.hpMax, 0, 999);
  s.hp = num(raw.hp, -99, 999);
  s.mental = num(raw.mental, 0, 100); if (s.mental === null) s.mental = 70;
  STAT_KEYS.forEach(k => { s.stats[k] = raw.stats ? num(raw.stats[k], 1, 20) : null; });
  s.bonus = Array.isArray(raw.bonus) ? [...new Set(raw.bonus.filter(n => SKILL_NAMES.has(n)))] : [];
  s.wounds = Array.isArray(raw.wounds) ? WOUND_LABELS.filter(w => raw.wounds.includes(w)) : [];
  s.malus = clampInt(raw.malus, 0, 1);
  s.notes = cleanText(raw.notes == null ? '' : String(raw.notes).replace(/\r?\n/g, '\u2028'), 2000).replace(/\u2028/g, '\n');
  s.source = raw.source === 'gloree' ? 'gloree' : 'manuel';
  return s;
}

/* Fiche Glorée complète (sauvegarde .json ou brouillon du créateur) -> fiche à la table. */
function sheetFromGloree(save) {
  if (!save || typeof save !== 'object') return null;
  const stats = {};
  STAT_KEYS.forEach(k => { stats[k] = null; });
  if (Array.isArray(save.dice)) {
    save.dice.forEach(d => { if (d && STAT_KEYS.includes(d.stat)) stats[d.stat] = Number(d.v); });
  }
  if (save.stats && typeof save.stats === 'object') {
    STAT_KEYS.forEach(k => { if (stats[k] === null && save.stats[k] != null) stats[k] = Number(save.stats[k]); });
  }
  let hpMax = null;
  if (stats.CON !== null && Array.isArray(save.hpDice) && save.hpDice.length === 2) {
    hpMax = Math.max(15, Number(save.hpDice[0]) + Number(save.hpDice[1]) + stats.CON * 3);
  }
  const hp = hpMax === null ? null : (save.hpCurrent == null ? hpMax : Math.min(Number(save.hpCurrent), hpMax));
  const classes = [save.class1, save.class2Enable ? save.class2 : ''].filter(Boolean).join(' / ');
  return cleanSheet({
    name: save.charName, race: save.race, classe: classes,
    hpMax, hp, mental: save.mental,
    stats, bonus: save.bonusSkills || save.bonusNames || [],
    wounds: save.wounds || [], malus: save.malusDice, notes: save.playNotes || save.notes || '',
    source: 'gloree',
  }, save.charName);
}

/* Saves par stat, modificateur de santé mentale inclus. */
function sheetSaves(sheet) {
  const mod = mentalTier(sheet.mental).mod;
  const o = {};
  STAT_KEYS.forEach(k => { const v = calcSave(sheet.stats[k]); o[k] = v === null ? null : v + mod; });
  return o;
}

/* Scores de compétence : Save de la stat (ou de la moyenne de deux stats) + bonus + santé mentale. */
function sheetSkills(sheet) {
  const mod = mentalTier(sheet.mental).mod;
  const bonus = new Set(sheet.bonus);
  return SKILLS.map(sk => {
    const vals = sk.keys.map(k => sheet.stats[k]);
    const has = vals.every(v => v !== null && v !== undefined);
    const v = !has ? null : vals.length === 1 ? vals[0] : Math.floor((vals[0] + vals[1]) / 2);
    const base = calcSave(v);
    return {
      name: sk.name, keys: sk.keys, hasBonus: bonus.has(sk.name),
      score: base === null ? null : base + (bonus.has(sk.name) ? SKILL_BONUS : 0) + mod,
    };
  });
}
