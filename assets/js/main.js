/* ═══════════════════════════════════════════════════════
   GLORÉE — main.js  v5
   Logique du formulaire, règles, dés, sauvegarde.
   Règles alignées sur le Notion « Création de fiche de
   Personnage Glorée » et les pages de lore liées.
   ═══════════════════════════════════════════════════════ */

'use strict';

// ══════════════════════════════════════════════════════
//  RÈGLES
// ══════════════════════════════════════════════════════

const STAT_KEYS   = ['FOR', 'DEX', 'CON', 'INT', 'SAG', 'CHA'];
const STAT_LABELS = { FOR: 'Force', DEX: 'Dextérité', CON: 'Constitution', INT: 'Intelligence', SAG: 'Sagesse', CHA: 'Charisme' };

// Table de conversion Stat → Save. Index = valeur de la stat (1 à 20).
// Modifier une case ici met à jour tout le site (calculs + table affichée).
const SAVE_TABLE = [null, -5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];

// Dés tirés par le joueur : on garde les 6 ou on relance les 6, MAX_THROWS lancers au plus.
// Une seule fois par jet, on peut reprendre le lancer juste avant.
// Aléatoire contrôlé : chaque dé est un dé de 20, et un lancer où les 6 dés sont sous 10 est refait.
const STAT_FLOOR = 10;
const MAX_THROWS = 6;

// Santé mentale : modificateur appliqué à tous les Saves, donc à toutes les compétences
const MENTAL_TIERS = [
  { min: 90, mod:  1, label: 'Apogée',  cls: 'apogee' },
  { min: 41, mod:  0, label: 'Stable',  cls: 'stable' },
  { min: 10, mod: -1, label: 'Ébranlé', cls: 'ebranle' },
  { min:  0, mod: -2, label: 'Brisé',   cls: 'brise' },
];

// Blessures à cocher (côtés du personnage) et malus en dés de 4
const WOUNDS = [
  { id: 'tete',  label: 'Tête' },
  { id: 'cou',   label: 'Cou' },
  { id: 'brd',   label: 'Bras droit' },
  { id: 'torse', label: 'Torse' },
  { id: 'brg',   label: 'Bras gauche' },
  { id: 'dos',   label: 'Dos' },
  { id: 'jbd',   label: 'Jambe droite' },
  { id: 'jbg',   label: 'Jambe gauche' },
];
const MALUS_MAX = 1;        // un seul dé de 4 de défavorisation
const MENTAL_START = 70;    // santé mentale d'un nouveau personnage

// Compétences. Deux stats = moyenne des deux stats (arrondie à l'inférieur), puis conversion en Save.
// L'ordre est conservé pour rester compatible avec les anciennes sauvegardes.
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
].map(s => ({ ...s, formula: s.keys.length === 1 ? s.keys[0] : `moy(${s.keys.join(',')})` }));

// Races. Âges : bornes hautes des tranches Jeune / Adulte / Âgé (au-delà = Très âgé).
const RACE_CONFIG = {
  'Humain': {
    hMin: 150, hMax: 210, hDef: 170,
    ages: { jeune: 17, adulte: 59, age: 79 },
    ageHint: 'Humain · Adulte : 18–59 ans',
    heightHint: 'Humain · 150–210 cm',
    raceHint: 'Race de base, présente dans toutes les nations',
    mj: false,
  },
  'Orphérique': {
    hMin: 190, hMax: 250, hDef: 210,
    ages: { jeune: 35, adulte: 119, age: 159 },
    ageHint: 'Orphérique · Adulte : 36–119 ans (tranches humaines × 2) · Longévité 100–180 ans',
    heightHint: 'Orphérique · 1,90–2,50 m',
    raceHint: 'Humains mutés par les Gardiens · Peau caméléon, le Flux',
    mj: false,
  },
  'Géant': {
    hMin: 550, hMax: 1200, hDef: 590,
    ages: { jeune: 69, adulte: 299, age: 399 },
    ageHint: 'Géant · Adulte : 70–299 ans (maturité sociale vers 300) · Longévité 300–400 ans',
    heightHint: 'Géant · 5,5–6,3 m (anciens jusqu\'à 12 m)',
    raceHint: '★ Extrêmement rares, presque éradiqués · Validation MJ requise',
    mj: true,
  },
};

// Nations (valeurs conservées pour les anciennes sauvegardes) et villes connues du Notion.
const NATIONS = {
  'Yladenna': {
    label: 'Coalition Yladennienne',
    places: ['Yladena', 'Ouraphe', 'Phare', 'Voluce', 'Dacheroi', 'Etiome', 'Granquai', 'Mantenne', 'Ruvel', 'Khence', 'Berge', 'Partole', 'Fermine', 'Pepite', 'Cendre'],
  },
  'Dargui': {
    label: 'Triangle de Dargui',
    places: ['Azrion', 'Orympe', 'Saméa', 'Arane', 'Vaguette', 'Port-Barme', 'Mavette', 'Turtove', 'Salune'],
  },
  'Edoria': {
    label: 'Pyramide Edorienne',
    places: ['Edolin', 'Barrora', 'Abondance', 'Coutemer', 'Marmerry', 'Narton', 'Naroque', 'Mine-terre'],
  },
  'Adénasie': {
    label: 'Empire Adénasien',
    places: ['Adénas', 'Porupeme', 'Prelagen', 'Ravine', 'Mohn-Verte', 'Hatte', 'Chene', 'Bavert', 'Brenne', 'Modestie', 'Pétale', 'Fort du Cimetière de Mohn'],
  },
  "Amba'hara": {
    label: "Saint Empire d'Amba'hara",
    places: ['Esporet', "O'Journe", 'Forogue', 'Doliste', 'Javelance', 'Onella', 'Paimpale', "O'Pames", "Port-O'mar", 'Herbolisse', 'Mearval'],
  },
  'Désert des Oubliés': {
    label: 'Désert des Oubliés',
    places: ['Hopus', 'Zeta', 'Port-Mirage', 'Hasard'],
  },
  'Orphérie': {
    label: 'Orphérie',
    places: ['Vranerry', 'Kvawera', 'Passera', 'Metera', 'Apera', 'Plaines de Vie', 'Forêt Spirituelle', 'Opiennes'],
  },
};

// Religion
const BRANCH_BY_HAND = { Droitier: 'Culte DeJour', Gaucher: 'Culte DeNuit', Ambidextre: "L'Ascension de l'Élu" };
const DEMI_DIEUX_OFFICIELS = [
  'Azod, le Façonneur', "Irra, l'Insuffleuse", "Jare, l'Immuable", "Goddon, l'Abondant",
  "Van, l'Insinuateur", 'Tain, Porteur de la Source', 'Dordon, le Veilleur', "Miriel, l'Étreinte du Temps",
];
const AUTRES_CULTES = {
  deviant:       { short: 'Culte déviant',          status: 'Toléré' },
  local:         { short: 'Culte local extrême',    status: 'Toléré' },
  fanatique:     { short: 'Culte fanatique',        status: 'Rejeté' },
  abnegation:    { short: "Culte d'abnégation",     status: 'Rejeté' },
  fragmentation: { short: 'Culte de fragmentation', status: 'Rejeté' },
};
const RELIGION_INFO = {
  gardiennes: 'Prière aux Énergies des Gardiens, sans passer par Glorée. Culte majoritaire chez les Orphériques.',
  emar:       "Le plus ancien des cultes rejetés. Agit en souterrain, en cercles isolés. Chassé par l'Ordre des Jumeaux.",
  noncroyant: 'Aucune pratique religieuse.',
};

const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const PHOTO_RE    = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

const PLACEHOLDERS = {
  heavyList: 'Ex : Épée courte',
  descList:  'Ex : Manteau en cuir bleu',
  invList:   'Ex : 3 rations de voyage',
};

// ══════════════════════════════════════════════════════
//  ÉTAT
// ══════════════════════════════════════════════════════

const state = {
  dice: [],          // [{ v: valeur, stat: 'FOR' | null }]
  diceRolls: 0,      // nombre de lancers effectués
  dicePrev: null,    // lancer juste avant (avec ses placements)
  diceUndoUsed: false,
  selectedDie: null, // index du dé choisi, en attente d'une stat
  hpDice: [],        // [d1, d2]
  hpRolls: 0,
  hpPrev: null,
  hpUndoUsed: false,
  diceLocked: false, // dés validés : plus de relance ni de déplacement
  bonus: new Set(),  // noms des compétences bonus
  photo: null,
  height: 170,
  hpCurrent: null,   // null = PV pleins (suit le maximum)
  mental: MENTAL_START, // santé mentale actuelle, en %
  wounds: new Set(), // libellés des blessures cochées
  malusDice: 0,      // nombre de d4 de défavorisation
  loading: true,     // vrai pendant l'initialisation ou un chargement
  dirty: false,      // modifié depuis la dernière sauvegarde .json
};

const DRAFT_KEY = 'gloree_fiche_en_cours';

// ══════════════════════════════════════════════════════
//  UTILITAIRES
// ══════════════════════════════════════════════════════

const $   = id => document.getElementById(id);
const val = id => ($(id) ? $(id).value : '');
const fmt = v => (v === null || v === undefined) ? '—' : (v >= 0 ? `+${v}` : `${v}`);
const cls = v => (v === null || v === undefined) ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : '';
const clampInt = (v, min, max, def) => {
  const n = parseInt(v, 10);
  return isNaN(n) ? def : Math.max(min, Math.min(max, n));
};

// Stats bornées de 1 à 20, donc Save de -5 à +5 (bonus de compétence non compris)
function calcSave(v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  return SAVE_TABLE[Math.max(1, Math.min(20, Math.round(v)))];
}

function statAvg(a, b) { return Math.floor((a + b) / 2); }

function skillBase(skill, stats) {
  const vals = skill.keys.map(k => stats[k]);
  if (vals.some(v => v === null)) return null;
  const v = vals.length === 1 ? vals[0] : statAvg(vals[0], vals[1]);
  return calcSave(v);
}

function getStats() {
  const s = {};
  STAT_KEYS.forEach(k => { s[k] = null; });
  state.dice.forEach(d => { if (d.stat) s[d.stat] = d.v; });
  return s;
}

function getSaves(stats) {
  const o = {};
  STAT_KEYS.forEach(k => { o[k] = calcSave(stats[k]); });
  return o;
}

function getHand() {
  const el = document.querySelector('input[name="hand"]:checked');
  return el ? el.value : '';
}

// ══════════════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  state.loading = true;
  spawnParticles();
  renderSkillsGrid();
  renderSaveTable();
  ['heavyList', 'descList', 'invList'].forEach(id => loadListItems(id, []));
  loadSessions([]);
  renderWounds();
  applyRaceHints();
  setHeight(getRaceConfig().hDef);
  updateAgeBadge();
  onNationChange();
  renderStatDice(false);
  renderHpDice();
  updateReligionUI();
  state.loading = false;

  // Toute saisie marque la fiche comme modifiée et déclenche la copie automatique
  const form = $('characterForm');
  const onEdit = e => { if (e.target && e.target.id !== 'loadFile') markDirty(); };
  form.addEventListener('input', onEdit);
  form.addEventListener('change', onEdit);
  window.addEventListener('beforeunload', e => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  checkDraft();
});

// ══════════════════════════════════════════════════════
//  MISE À JOUR GLOBALE
// ══════════════════════════════════════════════════════

function mentalTier(m) {
  return MENTAL_TIERS.find(t => m >= t.min) || MENTAL_TIERS[MENTAL_TIERS.length - 1];
}

function updateAll() {
  const stats = getStats();
  const saves = getSaves(stats);
  const tier  = mentalTier(state.mental);

  STAT_KEYS.forEach(k => {
    const vEl = $('val' + k);
    vEl.textContent = stats[k] === null ? '—' : stats[k];
    vEl.classList.toggle('empty', stats[k] === null);
    const eff = saves[k] === null ? null : saves[k] + tier.mod;
    const sEl = $('save' + k);
    sEl.textContent = fmt(eff);
    sEl.className = 'save-val ' + cls(eff);
    $('mod' + k).textContent = (saves[k] !== null && tier.mod) ? `base ${fmt(saves[k])}` : '';
    document.querySelector(`.stat-card[data-stat="${k}"]`).classList.toggle('filled', stats[k] !== null);
  });

  updateHP(stats);
  updateMentalTier(tier);
  updateSkillScores(stats, tier.mod);
  updateWoundSummary();
  updateEquipSlots(saves);
  updateReligionStatus();
  updateMjPanel();
  markDirty();
}

// ══════════════════════════════════════════════════════
//  DÉS DE STATISTIQUES
// ══════════════════════════════════════════════════════

const d20 = () => Math.floor(Math.random() * 20) + 1;

// 6 dés de 20. Un lancer où les 6 dés sont sous 10 est refait.
function rollStatSet() {
  let set;
  do { set = Array.from({ length: 6 }, d20); } while (set.every(v => v < STAT_FLOOR));
  return set.sort((a, b) => a - b);
}

const cloneDice = arr => arr.map(d => ({ v: d.v, stat: d.stat }));

function rollStatDice() {
  if (state.diceLocked || state.diceRolls >= MAX_THROWS) return;
  if (state.dice.length && !confirmReroll('ces 6 valeurs', state.diceRolls, state.diceUndoUsed)) return;

  state.dicePrev = state.dice.length ? cloneDice(state.dice) : null;
  state.diceRolls++;
  state.dice = rollStatSet().map(v => ({ v, stat: null }));
  state.selectedDie = null;
  syncAwaiting();
  renderStatDice(true);
  updateAll();
}

// Reprendre le lancer juste avant, une seule fois par fiche
function undoStatDice() {
  if (state.diceLocked || state.diceUndoUsed || !state.dicePrev) return;
  state.dice = state.dicePrev;
  state.dicePrev = null;
  state.diceUndoUsed = true;
  state.selectedDie = null;
  syncAwaiting();
  renderStatDice(true);
  updateAll();
}

function allDicePlaced() {
  return state.dice.length === 6 && state.dice.every(d => d.stat);
}

// Valider fige les 6 stats et les 2 dés de santé
function lockDice() {
  if (state.diceLocked) return;
  if (!allDicePlaced() || state.hpDice.length !== 2) {
    flashNotice('Placez vos 6 dés et lancez vos 2 dés de santé avant de valider.');
    return;
  }
  if (!confirm('Valider fige vos 6 stats et vos 2 dés de santé.\nPlus aucune relance ni déplacement. Continuer ?')) return;
  state.diceLocked = true;
  state.selectedDie = null;
  state.dicePrev = null;
  state.hpPrev = null;
  syncAwaiting();
  renderStatDice(false);
  renderHpDice();
  updateAll();
}

function rollLabel(n, undoUsed) {
  if (state.diceLocked) return '🔒 Dés validés';
  if (!n) return `${MAX_THROWS} lancers max · 1 retour en arrière`;
  return `Lancer ${n} / ${MAX_THROWS} · retour en arrière ${undoUsed ? 'utilisé' : 'disponible'}`;
}

// Confirmation quand la relance est définitive : dernier lancer, ou retour en arrière déjà utilisé
function confirmReroll(what, n, undoUsed) {
  const last = n + 1 >= MAX_THROWS;
  if (!last && !undoUsed) return true;
  const why = [];
  if (undoUsed) why.push('Votre retour en arrière est déjà utilisé.');
  if (last) why.push(`C'est votre dernier lancer (${MAX_THROWS} / ${MAX_THROWS}).`);
  return confirm(`Relancer efface ${what}.\n${why.join('\n')}\nContinuer ?`);
}

function renderStatDice(animate) {
  const row = $('drDiceRow');
  row.innerHTML = '';

  if (!state.dice.length) {
    const empty = document.createElement('div');
    empty.className = 'dr-empty';
    empty.textContent = 'Cliquez sur « Lancer » pour tirer vos 6 valeurs.';
    row.appendChild(empty);
  }

  state.dice.forEach((d, i) => {
    const chip = document.createElement('div');
    chip.className = 'die-chip'
      + (animate ? ' roll-anim' : '')
      + (d.stat ? ' used' : '')
      + (state.selectedDie === i ? ' selected' : '');
    chip.dataset.idx = i;
    if (animate) chip.style.animationDelay = `${i * 0.06}s`;
    chip.innerHTML = `<div class="die-val">${d.v}</div><div class="die-save">${fmt(calcSave(d.v))}</div>`
      + (d.stat ? `<div class="die-stat">${d.stat}</div>` : '');
    chip.title = d.stat
      ? `Placé en ${STAT_LABELS[d.stat]} · cliquer pour le reprendre`
      : 'Cliquer pour choisir cette valeur';
    chip.onclick = () => onDieClick(i);
    row.appendChild(chip);
  });

  const locked = state.diceLocked;
  const btn = $('btnRoll');
  btn.style.display = (locked || state.diceRolls >= MAX_THROWS) ? 'none' : '';
  btn.textContent = state.diceRolls ? `↺ Relancer les 6 dés (${MAX_THROWS - state.diceRolls} restant${MAX_THROWS - state.diceRolls > 1 ? 's' : ''})` : '⚄ Lancer les 6 dés';

  const undo = $('btnUndo');
  undo.style.display = (!locked && state.dicePrev && !state.diceUndoUsed) ? '' : 'none';

  const lbl = $('drRerollsLeft');
  lbl.textContent = rollLabel(state.diceRolls, state.diceUndoUsed);
  lbl.classList.toggle('locked', locked);

  $('diceRoller').classList.toggle('locked', locked);
  document.querySelectorAll('.stat-card').forEach(c => c.classList.toggle('locked', locked));

  const hint = $('drAssignHint');
  const free = state.dice.filter(d => !d.stat).length;
  hint.style.display = state.dice.length ? 'block' : 'none';
  if (locked) hint.textContent = 'Stats et dés de santé figés pour la partie';
  else if (free) hint.textContent = `Cliquez une valeur, puis la stat qui la reçoit · ${free} valeur${free > 1 ? 's' : ''} à placer`;
  else hint.textContent = 'Toutes les valeurs sont placées · Cliquez une stat pour reprendre son dé';

  updateLockButton();
}

function updateLockButton() {
  const ready = !state.diceLocked && allDicePlaced() && state.hpDice.length === 2;
  $('btnLock').style.display = ready ? '' : 'none';
  $('lockHint').style.display = (!state.diceLocked && allDicePlaced() && state.hpDice.length !== 2) ? '' : 'none';
}

function onDieClick(i) {
  const d = state.dice[i];
  if (!d || state.diceLocked) return;
  if (d.stat) {
    d.stat = null;             // le dé revient dans la réserve
    state.selectedDie = null;
  } else {
    state.selectedDie = (state.selectedDie === i) ? null : i;
  }
  syncAwaiting();
  renderStatDice(false);
  updateAll();
}

function onStatClick(k) {
  if (state.diceLocked) { flashNotice('🔒 Dés validés, les stats sont figées.'); return; }
  if (!state.dice.length) { flashNotice('Lancez d\'abord vos 6 dés.'); return; }
  const holder = state.dice.findIndex(d => d.stat === k);

  if (state.selectedDie !== null) {
    if (holder !== -1) state.dice[holder].stat = null; // pas de doublon : l'ancien dé retourne dans la réserve
    state.dice[state.selectedDie].stat = k;
    state.selectedDie = null;
  } else if (holder !== -1) {
    state.dice[holder].stat = null;
  } else {
    flashNotice('Choisissez d\'abord une valeur parmi vos dés.');
    return;
  }
  syncAwaiting();
  renderStatDice(false);
  updateAll();
}

function syncAwaiting() {
  document.querySelectorAll('.stat-card').forEach(c =>
    c.classList.toggle('awaiting-assign', state.selectedDie !== null));
}

// Table de conversion affichée, construite depuis SAVE_TABLE
function renderSaveTable() {
  const groups = [];
  for (let v = 1; v <= 20; v++) {
    const last = groups[groups.length - 1];
    if (last && last.save === SAVE_TABLE[v]) last.to = v;
    else groups.push({ from: v, to: v, save: SAVE_TABLE[v] });
  }
  const grid = $('saveTableGrid');
  grid.style.setProperty('--cols', groups.length);
  const mk = (cells, header) => {
    const r = document.createElement('div');
    r.className = 'st-row' + (header ? ' header' : '');
    cells.forEach(c => { const s = document.createElement('span'); s.textContent = c; r.appendChild(s); });
    return r;
  };
  grid.innerHTML = '';
  grid.appendChild(mk(['Stat', ...groups.map(g => g.from === g.to ? `${g.from}` : `${g.from}-${g.to}`)], true));
  grid.appendChild(mk(['Save', ...groups.map(g => fmt(g.save))], false));
}

// ══════════════════════════════════════════════════════
//  SANTÉ PHYSIQUE (2 dés de 20)
// ══════════════════════════════════════════════════════

// Même règle que les stats : garder ou relancer les 2, un seul retour en arrière
function rollHpDice() {
  if (state.diceLocked || state.hpRolls >= MAX_THROWS) return;
  if (state.hpDice.length && !confirmReroll('ces 2 dés de santé', state.hpRolls, state.hpUndoUsed)) return;
  state.hpPrev = state.hpDice.length === 2 ? [...state.hpDice] : null;
  state.hpRolls++;
  state.hpDice = [d20(), d20()];
  renderHpDice();
  updateAll();
}

function undoHpDice() {
  if (state.diceLocked || state.hpUndoUsed || !state.hpPrev) return;
  state.hpDice = state.hpPrev;
  state.hpPrev = null;
  state.hpUndoUsed = true;
  renderHpDice();
  updateAll();
}

function renderHpDice() {
  const locked = state.diceLocked;
  $('hpDie1').textContent = state.hpDice.length === 2 ? state.hpDice[0] : '—';
  $('hpDie2').textContent = state.hpDice.length === 2 ? state.hpDice[1] : '—';
  const btn = $('btnHpRoll');
  btn.style.display = (locked || state.hpRolls >= MAX_THROWS) ? 'none' : '';
  btn.textContent = state.hpRolls ? `↺ Relancer (${MAX_THROWS - state.hpRolls} restant${MAX_THROWS - state.hpRolls > 1 ? 's' : ''})` : '⚄ Lancer les 2 dés';
  $('btnHpUndo').style.display = (!locked && state.hpPrev && !state.hpUndoUsed) ? '' : 'none';
  const lbl = $('hpRerollsLeft');
  lbl.textContent = rollLabel(state.hpRolls, state.hpUndoUsed);
  lbl.classList.toggle('locked', locked);
  updateLockButton();
}

function computeHP(stats) {
  if (stats.CON === null || state.hpDice.length !== 2) return null;
  return Math.max(15, state.hpDice[0] + state.hpDice[1] + stats.CON * 3);
}

function updateHP(stats) {
  $('hpCon').textContent = `(${stats.CON === null ? '—' : stats.CON})`;
  const hp = computeHP(stats);
  $('hpTotal').textContent = hp === null ? '—' : hp;
  $('hpMaxEcho').textContent = hp === null ? '—' : hp;

  const inp = $('hpCurrent');
  if (hp === null) {
    inp.disabled = true;
    inp.value = '';
  } else {
    if (state.hpCurrent !== null && state.hpCurrent >= hp) state.hpCurrent = null;
    inp.disabled = false;
    inp.max = hp;
    inp.value = currentHP(hp);
  }
  $('mentalCurrent').value = state.mental;
}

// PV actuels : null = pleins, ils suivent alors le maximum
function currentHP(max) {
  return state.hpCurrent === null ? max : Math.min(state.hpCurrent, max);
}

function onHpCurrentChange() {
  const max = computeHP(getStats());
  if (max === null) return;
  const v = clampInt($('hpCurrent').value, 0, max, max);
  state.hpCurrent = v >= max ? null : v;
  updateAll();
}

function onMentalChange() {
  state.mental = clampInt($('mentalCurrent').value, 0, 100, MENTAL_START);
  updateAll();
}

function updateMentalTier(tier) {
  const effect = tier.mod ? `${fmt(tier.mod)} sur toutes les stats` : 'aucun effet sur les stats';
  const el = $('mentalTier');
  el.textContent = `${tier.label} · ${effect}`;
  el.className = 'mental-tier ' + tier.cls;

  const banner = $('mentalBanner');
  banner.style.display = tier.mod ? 'block' : 'none';
  banner.className = 'mental-banner ' + tier.cls;
  banner.textContent = `🧠 Santé mentale ${state.mental}% · ${tier.label} · ${fmt(tier.mod)} sur toutes les stats, déjà inclus dans les Saves et les compétences`;
}

// ══════════════════════════════════════════════════════
//  BLESSURES · MALUS
// ══════════════════════════════════════════════════════

function renderWounds() {
  const grid = $('woundGrid');
  grid.innerHTML = '';
  WOUNDS.forEach(w => {
    const lab = document.createElement('label');
    lab.className = 'wound w-' + w.id;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = w.label;
    cb.checked = state.wounds.has(w.label);
    cb.addEventListener('change', () => {
      if (cb.checked) state.wounds.add(w.label); else state.wounds.delete(w.label);
      updateAll();
    });
    const span = document.createElement('span');
    span.textContent = w.label;
    lab.append(cb, span);
    grid.appendChild(lab);
  });
}

function getWounds() {
  return WOUNDS.map(w => w.label).filter(l => state.wounds.has(l));
}

function updateWoundSummary() {
  const list = getWounds();
  $('woundSummary').textContent = list.length
    ? `${list.length} blessure${list.length > 1 ? 's' : ''} · ${list.join(', ')}`
    : 'Aucune blessure';
  $('malusOn').checked = state.malusDice > 0;
  $('btnMalus').disabled = state.malusDice === 0;
}

function setMalus(on) {
  state.malusDice = on ? MALUS_MAX : 0;
  $('malusResult').textContent = '';
  updateAll();
}

const d4 = () => Math.floor(Math.random() * 4) + 1;

function rollMalus() {
  if (!state.malusDice) return;
  const rolls = Array.from({ length: state.malusDice }, d4);
  const total = rolls.reduce((a, b) => a + b, 0);
  $('malusResult').textContent = rolls.length > 1
    ? `${rolls.join(' + ')} = ${total} · retirer ${total} au jet`
    : `${total} · retirer ${total} au jet`;
  return { rolls, total };
}

// ══════════════════════════════════════════════════════
//  COMPÉTENCES
// ══════════════════════════════════════════════════════

function renderSkillsGrid() {
  const grid = $('skillsGrid');
  grid.innerHTML = '';
  SKILLS.forEach((skill, idx) => {
    const div = document.createElement('div');
    div.className = 'skill-item';
    div.dataset.idx = idx;
    div.onclick = () => toggleBonus(skill.name);
    div.innerHTML = `
      <div class="skill-name"></div>
      <div class="skill-formula"></div>
      <span class="skill-bonus-badge">+2</span>
      <div class="skill-score" id="skillScore_${idx}">—</div>`;
    div.querySelector('.skill-name').textContent = skill.name;
    div.querySelector('.skill-formula').textContent = skill.formula;
    grid.appendChild(div);
  });
}

function updateSkillScores(stats, mod) {
  mod = mod || 0;
  SKILLS.forEach((skill, idx) => {
    const base  = skillBase(skill, stats);
    const bonus = state.bonus.has(skill.name) ? 2 : 0;
    const total = base === null ? null : base + bonus + mod;
    const el = $(`skillScore_${idx}`);
    el.textContent = fmt(total);
    el.className = 'skill-score ' + cls(total);
    document.querySelector(`.skill-item[data-idx="${idx}"]`).classList.toggle('bonus-selected', bonus > 0);
  });
  const counter = $('bonusCount');
  counter.textContent = `${state.bonus.size} / 3 sélectionnées`;
  counter.className = 'bonus-counter' + (state.bonus.size === 3 ? ' full' : '');
}

function toggleBonus(name) {
  if (state.bonus.has(name)) {
    state.bonus.delete(name);
  } else {
    if (state.bonus.size >= 3) { flashNotice('Vous avez déjà sélectionné 3 compétences bonus !'); return; }
    state.bonus.add(name);
  }
  updateAll();
}

// ══════════════════════════════════════════════════════
//  ÉQUIPEMENT
// ══════════════════════════════════════════════════════

function makeItemRow(listId, value, isSac) {
  const row = document.createElement('div');
  row.className = 'item-row';

  const inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'item-inp';
  inp.placeholder = PLACEHOLDERS[listId] || '…';
  inp.value = value || '';
  if (listId === 'heavyList') inp.addEventListener('input', updateAll);
  row.appendChild(inp);

  if (listId === 'heavyList') {
    const lab = document.createElement('label');
    lab.className = 'sac-toggle';
    lab.title = 'Sac classique : compte pour 1 emplacement et en ajoute 3';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'sac-cb';
    cb.checked = !!isSac;
    cb.addEventListener('change', updateAll);
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(' Sac'));
    row.appendChild(lab);
  }

  const rm = document.createElement('button');
  rm.type = 'button';
  rm.className = 'rm-btn';
  rm.textContent = '✕';
  rm.onclick = () => removeItem(rm);
  row.appendChild(rm);
  return row;
}

function addItem(listId) {
  const row = makeItemRow(listId);
  $(listId).appendChild(row);
  row.querySelector('input').focus();
}

function removeItem(btn) {
  const row  = btn.closest('.item-row');
  const list = row.parentElement;
  if (list.querySelectorAll('.item-row').length > 1) {
    row.remove();
  } else {
    row.querySelector('.item-inp').value = '';
    const cb = row.querySelector('.sac-cb');
    if (cb) cb.checked = false;
  }
  updateAll();
}

function loadListItems(listId, items) {
  const list = $(listId);
  list.innerHTML = '';
  const toAdd = items.length ? items : [listId === 'heavyList' ? { name: '', sac: false } : ''];
  toAdd.forEach(it => {
    if (listId === 'heavyList') list.appendChild(makeItemRow(listId, it.name, it.sac));
    else list.appendChild(makeItemRow(listId, it));
  });
}

function getHeavyItems() {
  return Array.from(document.querySelectorAll('#heavyList .item-row'))
    .map(r => ({ name: r.querySelector('.item-inp').value.trim(), sac: !!(r.querySelector('.sac-cb') || {}).checked }))
    .filter(i => i.name);
}

function getListItems(id) {
  return Array.from(document.querySelectorAll(`#${id} .item-inp`))
    .map(i => i.value.trim()).filter(Boolean);
}

// 3 de base + 1 par point de Save CON positif + 3 par sac classique. Chaque ligne = 1 emplacement.
function computeSlots(saves) {
  const items = getHeavyItems();
  const sacs  = items.filter(i => i.sac).length;
  const con   = Math.max(0, saves.CON === null ? 0 : saves.CON);
  return { base: 3, con, sacs, total: 3 + con + 3 * sacs, used: items.length };
}

function updateEquipSlots(saves) {
  const s = computeSlots(saves);
  $('slotsUsed').textContent = s.used;
  $('equipSlots').textContent = s.total;
  const parts = ['3 de base', `+${s.con} CON`];
  if (s.sacs) parts.push(`+${3 * s.sacs} sac${s.sacs > 1 ? 's' : ''}`);
  $('slotsDetail').textContent = `(${parts.join(' · ')})` + (s.used > s.total ? ' · ⚠ Trop d\'objets lourds' : '');
  $('slotsNotice').classList.toggle('over', s.used > s.total);
}

// ══════════════════════════════════════════════════════
//  GAINS & PERTES DES SESSIONS
// ══════════════════════════════════════════════════════

function makeSessionCard(s) {
  s = s || {};
  const card = document.createElement('div');
  card.className = 'session-card';

  const head = document.createElement('div');
  head.className = 'session-head';
  const num = document.createElement('span');
  num.className = 'session-num';
  const date = document.createElement('input');
  date.type = 'date';
  date.className = 'session-date';
  date.value = /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') ? s.date : '';
  const title = document.createElement('input');
  title.type = 'text';
  title.className = 'session-title';
  title.placeholder = 'Lieu ou titre de la session (opt.)';
  title.value = s.title || '';
  const rm = document.createElement('button');
  rm.type = 'button';
  rm.className = 'rm-btn';
  rm.textContent = '✕';
  rm.title = 'Supprimer cette session';
  rm.onclick = () => removeSession(card);
  head.append(num, date, title, rm);

  const body = document.createElement('div');
  body.className = 'session-body';
  const mk = (cls, label, placeholder, value) => {
    const wrap = document.createElement('div');
    wrap.className = 'session-col ' + cls;
    const lab = document.createElement('div');
    lab.className = 'session-lbl';
    lab.textContent = label;
    const ta = document.createElement('textarea');
    ta.rows = 3;
    ta.className = 'session-' + cls;
    ta.placeholder = placeholder;
    ta.value = value || '';
    wrap.append(lab, ta);
    return wrap;
  };
  body.append(
    mk('gains',  '▲ Gains',  'Argent, objets, alliés, informations, réputation…', s.gains),
    mk('losses', '▼ Pertes', 'Blessures, argent, objets, relations, santé mentale…', s.losses),
  );

  card.append(head, body);
  return card;
}

function renumberSessions() {
  document.querySelectorAll('#sessionList .session-card').forEach((c, i) => {
    c.querySelector('.session-num').textContent = `Session ${i + 1}`;
  });
}

function addSession() {
  const card = makeSessionCard({ date: new Date().toISOString().slice(0, 10) });
  $('sessionList').appendChild(card);
  renumberSessions();
  card.querySelector('.session-title').focus();
  markDirty();
}

function removeSession(card) {
  const filled = Array.from(card.querySelectorAll('input[type="text"], textarea')).some(el => el.value.trim());
  if (filled && !confirm('Supprimer cette session et ses gains et pertes ?')) return;
  card.remove();
  renumberSessions();
  markDirty();
}

function loadSessions(arr) {
  const list = $('sessionList');
  list.innerHTML = '';
  (Array.isArray(arr) ? arr : []).forEach(s => {
    if (!s || typeof s !== 'object') return;
    list.appendChild(makeSessionCard({
      date: String(s.date || ''), title: String(s.title || ''),
      gains: String(s.gains || ''), losses: String(s.losses || ''),
    }));
  });
  renumberSessions();
}

function getSessions() {
  return Array.from(document.querySelectorAll('#sessionList .session-card')).map(c => ({
    date:   c.querySelector('.session-date').value,
    title:  c.querySelector('.session-title').value.trim(),
    gains:  c.querySelector('.session-gains').value.trim(),
    losses: c.querySelector('.session-losses').value.trim(),
  }));
}

// ══════════════════════════════════════════════════════
//  COPIE AUTOMATIQUE · REPRISE · NOUVELLE FICHE
// ══════════════════════════════════════════════════════

let autosaveTimer = null;

function markDirty() {
  if (state.loading) return;
  state.dirty = true;
  scheduleAutosave();
}

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(writeDraft, 600);
}

function writeDraft() {
  const data = collectSave();
  data._unsaved = state.dirty;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch (e) {
    try {               // quota dépassé : on garde tout sauf le portrait
      data.photo = null;
      data._photoOmitted = true;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
    } catch (e2) { /* stockage indisponible : la sauvegarde .json reste possible */ }
  }
}

function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function checkDraft() {
  const d = readDraft();
  if (!d || typeof d !== 'object') return;
  const name = (d.charName || '').trim() || 'Personnage sans nom';
  let when = '';
  try { when = new Date(d._savedAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { /* date absente */ }
  $('draftText').textContent = `Dernière fiche ouverte retrouvée · ${name}${when ? ' · ' + when : ''}`
    + (d._photoOmitted ? ' · portrait non conservé' : '');
  $('draftBanner').style.display = 'flex';
}

function restoreDraft() {
  const d = readDraft();
  $('draftBanner').style.display = 'none';
  if (!d) return;
  try {
    applyLoadedData(d);
    state.dirty = !!d._unsaved;
    writeDraft();
    flashNotice('✓ Fiche reprise');
  } catch (e) {
    console.error(e);
    flashNotice('⚠ Copie automatique illisible.');
  }
}

function discardDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* rien */ }
  $('draftBanner').style.display = 'none';
}

function newSheet() {
  if (!confirm('Effacer la fiche affichée et repartir de zéro ?\nPensez à la sauvegarder en .json avant.')) return;
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* rien */ }
  state.dirty = false;
  location.reload();
}

// ══════════════════════════════════════════════════════
//  PORTRAIT
// ══════════════════════════════════════════════════════

function loadPhoto(input) {
  const file = input.files[0];
  if (!file) return;
  if (!PHOTO_TYPES.includes(file.type)) {
    flashNotice('⚠ Format refusé · PNG, JPG, WEBP ou GIF uniquement.');
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    if (PHOTO_RE.test(e.target.result)) setPhoto(e.target.result);
    else flashNotice('⚠ Image illisible.');
  };
  reader.readAsDataURL(file);
}

function setPhoto(dataUrl) {
  const ok = typeof dataUrl === 'string' && PHOTO_RE.test(dataUrl);
  state.photo = ok ? dataUrl : null;
  const preview = $('photoPreview');
  preview.src = ok ? dataUrl : '';
  preview.style.display = ok ? 'block' : 'none';
  $('photoPlaceholder').style.display = ok ? 'none' : 'flex';
  $('removePhotoBtn').style.display = ok ? 'inline-block' : 'none';
  if (!ok) $('photoUpload').value = '';
  markDirty();
}

// ══════════════════════════════════════════════════════
//  RACE · TAILLE · ÂGE
// ══════════════════════════════════════════════════════

function getRaceConfig() {
  return RACE_CONFIG[val('race')] || RACE_CONFIG['Humain'];
}

// Met à jour les indications et bornes, sans toucher aux valeurs
function applyRaceHints() {
  const cfg = getRaceConfig();
  $('heightHint').textContent = cfg.heightHint;
  $('ageHint').textContent = cfg.ageHint;
  $('raceHint').textContent = val('race') ? cfg.raceHint : 'Humain ou Orphérique · Géant sur validation du MJ';
  $('height').min = cfg.hMin;
  $('height').max = cfg.hMax;
}

// Changement de race par le joueur : valeurs par défaut de la race
function onRaceChange() {
  applyRaceHints();
  const cfg = getRaceConfig();
  setHeight(cfg.hDef);
  $('age').value = Math.round((cfg.ages.jeune + 1 + cfg.ages.adulte) / 2);
  updateAgeBadge();
  updateAll();
}

function setHeight(v) {
  const cfg = getRaceConfig();
  state.height = clampInt(v, cfg.hMin, cfg.hMax, cfg.hDef);
  $('height').value = state.height;
}

function changeHeight(delta) { setHeight(state.height + delta); }

function changeAge(delta) {
  const inp = $('age');
  inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + delta);
  updateAgeBadge();
}

function getAgeCategory() {
  const cfg = getRaceConfig();
  const age = parseInt(val('age'), 10) || 1;
  if (age <= cfg.ages.jeune)  return { cat: 'jeune',   label: 'Jeune' };
  if (age <= cfg.ages.adulte) return { cat: 'adulte',  label: 'Adulte' };
  if (age <= cfg.ages.age)    return { cat: 'age',     label: 'Âgé' };
  return { cat: 'tresage', label: 'Très Âgé' };
}

function updateAgeBadge() {
  const { cat, label } = getAgeCategory();
  const badge = $('ageCategoryBadge');
  badge.textContent = label;
  badge.className = 'age-category-badge ' + cat;
}

// ══════════════════════════════════════════════════════
//  NATION
// ══════════════════════════════════════════════════════

function onNationChange() {
  const n  = NATIONS[val('nation')];
  const dl = $('originList');
  dl.innerHTML = '';
  if (!n) return;
  [...n.places].sort((a, b) => a.localeCompare(b, 'fr')).forEach(p => {
    const o = document.createElement('option');
    o.value = p;
    dl.appendChild(o);
  });
}

// ══════════════════════════════════════════════════════
//  RELIGION
// ══════════════════════════════════════════════════════

function onHandChange() {
  $('ambiBlock').style.display = getHand() === 'Ambidextre' ? 'block' : 'none';
  updateReligionUI();
}

function updateReligionUI() {
  const t = val('religionType');
  $('relGloree').style.display    = t === 'gloree'    ? 'block' : 'none';
  $('relDemigrace').style.display = t === 'demigrace' ? 'block' : 'none';
  $('relAutre').style.display     = t === 'autre'     ? 'block' : 'none';
  const info = RELIGION_INFO[t];
  $('relInfo').style.display = info ? 'block' : 'none';
  $('relInfo').textContent = info || '';
  $('dgFigureAutre').style.display = val('dgFigure') === 'autre' ? 'block' : 'none';

  const hand = getHand();
  $('relBranch').textContent = BRANCH_BY_HAND[hand] || 'Choisir la main dominante';

  // La branche « Les Élus » de l'Ordre est réservée aux Élus ambidextres
  const eluOk = hand === 'Ambidextre' && val('ambiStatus') === 'Élu';
  const eluOpt = $('ordre').querySelector('option[value="Les Élus"]');
  eluOpt.disabled = !eluOk;
  if (!eluOk && val('ordre') === 'Les Élus') $('ordre').value = '';

  updateAll();
}

function getReligion() {
  const t = val('religionType');
  if (t === 'gloree') {
    const branch = BRANCH_BY_HAND[getHand()] || '';
    return { type: t, label: 'Foi de Glorée' + (branch ? ` · ${branch}` : ''), status: 'Reconnu', ordre: val('ordre') };
  }
  if (t === 'demigrace') {
    const fig  = val('dgFigure');
    const name = fig === 'autre' ? (val('dgFigureAutre').trim() || 'figure non nommée') : fig;
    const ref  = val('dgTendance') === 'refutant';
    let status = '';
    if (fig) status = ref ? 'Toléré, souvent réprimé' : (DEMI_DIEUX_OFFICIELS.includes(fig) ? 'Reconnu' : 'Toléré');
    const label = 'Culte des Demi-Grâces' + (name ? ` · ${name}` : '') + (ref ? ' · Réfutant' : ' · Fidèle hiérarchique');
    return { type: t, label, status, ordre: '' };
  }
  if (t === 'gardiennes') return { type: t, label: 'Culte des Énergies Gardiennes', status: 'Toléré', ordre: '' };
  if (t === 'emar')       return { type: t, label: "Culte d'Emar", status: 'Rejeté', ordre: '' };
  if (t === 'autre') {
    const ty  = AUTRES_CULTES[val('autreType')];
    const nom = val('autreNom').trim();
    return { type: t, label: [nom, ty && ty.short].filter(Boolean).join(' · ') || 'Autre culte', status: ty ? ty.status : '', ordre: '' };
  }
  return { type: 'noncroyant', label: 'Non-croyant', status: '', ordre: '' };
}

function updateReligionStatus() {
  const { status } = getReligion();
  const el = $('religionStatus');
  el.textContent = status;
  el.className = 'cult-status' + (status.startsWith('Reconnu') ? ' reconnu' : status.startsWith('Toléré') ? ' tolere' : status.startsWith('Rejeté') ? ' rejete' : '');
}

// ══════════════════════════════════════════════════════
//  CLASSE SECONDAIRE
// ══════════════════════════════════════════════════════

function toggleClass2() {
  const cb  = $('class2Enable');
  const sel = $('class2');
  sel.disabled = !cb.checked;
  sel.className = cb.checked ? '' : 'locked-select';
  if (!cb.checked) sel.value = '';
}

// ══════════════════════════════════════════════════════
//  VALIDATIONS MJ · CHAMPS MANQUANTS
// ══════════════════════════════════════════════════════

function getMjChecks() {
  const out  = [];
  const hand = getHand();
  if (val('race') === 'Géant') out.push('Race Géant (extrêmement rare, presque éradiquée)');
  if (hand === 'Ambidextre') out.push('Main ambidextre');
  if (hand === 'Ambidextre' && val('ambiStatus') === 'Élu') out.push("Statut d'Élu (Académie de l'Élu, bénédictions des sanctuaires, Tournoi Ambidextre)");
  if (val('class1') === 'Légende') out.push('Classe Légende');
  return out;
}

function updateMjPanel() {
  const checks = getMjChecks();
  $('mjPanel').style.display = checks.length ? 'block' : 'none';
  const ul = $('mjList');
  ul.innerHTML = '';
  checks.forEach(c => { const li = document.createElement('li'); li.textContent = c; ul.appendChild(li); });
}

function getMissing() {
  const m = [];
  const stats = getStats();
  const empty = STAT_KEYS.filter(k => stats[k] === null);
  if (!state.dice.length) m.push('Lancer les 6 dés de statistiques');
  else if (empty.length) m.push(`Placer un dé en ${empty.join(', ')}`);
  if (state.hpDice.length !== 2) m.push('Lancer les 2 dés de santé');
  if (!state.diceLocked) m.push('Valider les dés (bouton 🔒 dans Statistiques)');
  if (!val('race'))   m.push('Choisir la race');
  if (!getHand())     m.push('Choisir la main dominante');
  if (!val('class1')) m.push('Choisir la classe principale');
  return m;
}

// ══════════════════════════════════════════════════════
//  DONNÉES POUR LE GÉNÉRATEUR
// ══════════════════════════════════════════════════════

function getFormData() {
  const stats = getStats();
  const saves = getSaves(stats);
  const rel   = getReligion();
  const hand  = getHand();

  const skillScores = SKILLS.map(skill => {
    const base = skillBase(skill, stats);
    const hasBonus = state.bonus.has(skill.name);
    return { name: skill.name, formula: skill.formula, score: base === null ? null : base + (hasBonus ? 2 : 0), hasBonus };
  });

  return {
    playerName:   val('playerName').trim(),
    charName:     val('charName').trim() || 'Personnage Inconnu',
    race:         val('race'),
    nation:       val('nation'),
    nationLabel:  NATIONS[val('nation')] ? NATIONS[val('nation')].label : '',
    originDetail: val('originDetail').trim(),
    religion:     rel.label,
    religionStatus: rel.status,
    ordre:        rel.ordre || '',
    hand:         hand || '—',
    ambiStatus:   hand === 'Ambidextre' ? val('ambiStatus') : '',
    class1:       val('class1'),
    class2:       $('class2Enable').checked ? val('class2') : '',
    socialClass:  val('socialClass'),
    job:          val('job').trim(),
    sex:          val('sex').trim(),
    age:          val('age'),
    ageCategory:  getAgeCategory().label,
    heightCm:     state.height,
    physique:     val('physique').trim(),
    personality:  val('personality').trim(),
    alignment:    val('alignment'),

    photo: state.photo,

    stats, saves,
    dice:        state.dice.map(d => d.v),
    diceRolls:   state.diceRolls,
    diceUndo:    state.diceUndoUsed,
    hpDice:      [...state.hpDice],
    hpRolls:     state.hpRolls,
    hpUndo:      state.hpUndoUsed,
    diceLocked:  state.diceLocked,
    hp:          computeHP(stats),
    hpCurrent:   computeHP(stats) === null ? null : currentHP(computeHP(stats)),
    mental:      state.mental,
    mentalTier:  mentalTier(state.mental),
    wounds:      getWounds(),
    malusDice:   state.malusDice,
    malusNote:   val('malusNote').trim(),
    slots:       computeSlots(saves),

    skillScores,
    bonusNames: SKILLS.filter(s => state.bonus.has(s.name)).map(s => s.name),

    heavyEquip: getHeavyItems(),
    descEquip:  getListItems('descList'),
    inventory:  getListItems('invList'),
    money: { C: val('mC'), F: val('mF'), A: val('mA'), O: val('mO'), R: val('mR'), P: val('mP') },

    history:    val('history').trim(),
    powers:     val('powers').trim(),
    relations:  val('relations').trim(),
    goalMain:   val('goalMain').trim(),
    goalSecond: val('goalSecond').trim(),
    property:   val('property').trim(),
    misc:       val('misc').trim(),

    notes:    val('playNotes').replace(/\s+$/, ''),
    sessions: getSessions().filter(s => s.title || s.gains || s.losses),

    mjChecks: getMjChecks(),
  };
}

// ══════════════════════════════════════════════════════
//  SAUVEGARDE / CHARGEMENT
// ══════════════════════════════════════════════════════

const TEXT_FIELDS = ['playerName', 'charName', 'originDetail', 'alignment', 'class1', 'socialClass', 'job', 'sex',
  'physique', 'personality', 'history', 'powers', 'relations', 'goalMain', 'goalSecond', 'property', 'misc'];

function collectSave() {
  const save = {
    _version: 3,
    _savedAt: new Date().toISOString(),
    race:   val('race'),
    nation: val('nation'),
    hand:   getHand(),
    ambiStatus: val('ambiStatus'),
    class2Enable: $('class2Enable').checked,
    class2: val('class2'),
    age:    val('age'),
    height: state.height,
    religion: {
      type: val('religionType'), ordre: val('ordre'),
      dgFigure: val('dgFigure'), dgFigureAutre: val('dgFigureAutre'), dgTendance: val('dgTendance'),
      autreType: val('autreType'), autreNom: val('autreNom'),
    },
    dice: cloneDice(state.dice),
    diceRolls: state.diceRolls,
    dicePrev: state.dicePrev ? cloneDice(state.dicePrev) : null,
    diceUndoUsed: state.diceUndoUsed,
    hpDice: [...state.hpDice],
    hpRolls: state.hpRolls,
    hpPrev: state.hpPrev ? [...state.hpPrev] : null,
    hpUndoUsed: state.hpUndoUsed,
    diceLocked: state.diceLocked,
    bonusSkills: [...state.bonus],
    heavyEquip: getHeavyItems(),
    descEquip:  getListItems('descList'),
    inventory:  getListItems('invList'),
    money: { C: val('mC'), F: val('mF'), A: val('mA'), O: val('mO'), R: val('mR'), P: val('mP') },
    photo: state.photo,
    hpCurrent: state.hpCurrent,
    mental: state.mental,
    wounds: getWounds(),
    malusDice: state.malusDice,
    malusNote: val('malusNote'),
    playNotes: val('playNotes'),
    sessions: getSessions(),
  };
  TEXT_FIELDS.forEach(f => { save[f] = val(f); });
  return save;
}

function saveCharacter() {
  const save = collectSave();
  const base = (save.charName || 'personnage').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `gloree_${base}.json`;
  const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  state.dirty = false;
  writeDraft();
  flashNotice(`✓ Fiche sauvegardée : ${filename}`);
}

function loadCharacter(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      applyLoadedData(JSON.parse(e.target.result));
      flashNotice('✓ Fiche chargée avec succès !');
    } catch (err) {
      console.error(err);
      flashNotice('⚠ Fichier invalide ou corrompu.');
    }
  };
  reader.readAsText(file);
  input.value = '';
}

function setSelect(id, v) {
  const el = $(id);
  if (!el || v === undefined || v === null) return;
  const opt = Array.from(el.options).find(o => o.value === String(v));
  if (opt) el.value = opt.value;
}

function setText(id, v) {
  const el = $(id);
  if (el && v !== undefined && v !== null) el.value = String(v);
}

function sanitizeDice(arr) {
  const seen = new Set();
  return (Array.isArray(arr) ? arr : []).slice(0, 6).map(d => {
    const v = clampInt(d && d.v, 1, 20, null);
    let stat = d && STAT_KEYS.includes(d.stat) ? d.stat : null;
    if (stat && seen.has(stat)) stat = null; // pas de doublon
    if (stat) seen.add(stat);
    return { v, stat };
  }).filter(d => d.v !== null);
}

// Ancien classement religieux (v2) → nouveau
function legacyReligion(s) {
  const r = { type: 'gloree' };
  if (s.religionType === 'demidieu') {
    r.type = 'demigrace';
    r.dgFigure = s.religionDemidieu || '';
    r.dgTendance = 'hierarchique';
  } else if (s.religionType === 'culte') {
    const map = {
      'Les Cultes des Demi-Grâces': 'demigrace',
      'Le Culte des Énergies Gardiennes': 'gardiennes',
      "Le Culte d'Emar": 'emar',
    };
    r.type = map[s.religionCulte] || 'gloree';
  } else if (s.religionType === 'noncroyant') {
    r.type = 'noncroyant';
  }
  return r;
}

function applyLoadedData(s) {
  if (!s || typeof s !== 'object') throw new Error('Format invalide');
  state.loading = true;
  try {
    applyLoadedFields(s);
  } finally {
    state.loading = false;
  }
  state.dirty = false;
  writeDraft();
}

function applyLoadedFields(s) {
  const version = s._version || 1;

  // Texte libre
  TEXT_FIELDS.forEach(f => {
    if (['alignment', 'class1', 'socialClass'].includes(f)) return;
    setText(f, s[f]);
  });
  setSelect('alignment', s.alignment);
  setSelect('class1', s.class1);
  setSelect('socialClass', s.socialClass === 'Aisée' ? 'Aisé' : s.socialClass);

  // Race d'abord (bornes et indications), sans réinitialiser taille et âge
  setSelect('race', s.race);
  applyRaceHints();
  setSelect('nation', s.nation);
  onNationChange();
  setText('originDetail', s.originDetail);

  // Main dominante
  document.querySelectorAll('input[name="hand"]').forEach(r => { r.checked = (r.value === s.hand); });
  $('ambiBlock').style.display = getHand() === 'Ambidextre' ? 'block' : 'none';
  setSelect('ambiStatus', s.ambiStatus || 'Ambidextre classique');

  // Religion
  const rel = (version >= 3 && s.religion) ? s.religion : legacyReligion(s);
  setSelect('religionType', rel.type || 'gloree');
  setSelect('dgFigure', rel.dgFigure || '');
  setText('dgFigureAutre', rel.dgFigureAutre || '');
  setSelect('dgTendance', rel.dgTendance || 'hierarchique');
  setSelect('autreType', rel.autreType || 'deviant');
  setText('autreNom', rel.autreNom || '');
  updateReligionUI();          // active ou non l'option « Les Élus »
  setSelect('ordre', rel.ordre || '');
  updateReligionUI();          // valide l'ordre choisi

  // Classe secondaire
  $('class2Enable').checked = !!s.class2Enable;
  toggleClass2();
  if (s.class2Enable) setSelect('class2', s.class2);

  // Taille et âge APRÈS la race (corrige la perte de taille au chargement)
  setHeight(s.height);
  setText('age', s.age);
  updateAgeBadge();

  // Dés
  const hpPair = a => (Array.isArray(a) && a.length === 2) ? a.map(v => clampInt(v, 1, 20, 1)) : null;
  if (version >= 3) {
    state.dice         = sanitizeDice(s.dice);
    state.diceRolls    = clampInt(s.diceRolls, 0, MAX_THROWS, state.dice.length ? 1 : 0);
    const prev         = sanitizeDice(s.dicePrev);
    state.dicePrev     = prev.length ? prev : null;
    state.diceUndoUsed = !!s.diceUndoUsed;
    state.hpDice       = hpPair(s.hpDice) || [];
    state.hpRolls      = clampInt(s.hpRolls, 0, MAX_THROWS, state.hpDice.length ? 1 : 0);
    state.hpPrev       = hpPair(s.hpPrev);
    state.hpUndoUsed   = !!s.hpUndoUsed;
    state.diceLocked   = !!s.diceLocked && state.dice.length === 6 && state.dice.every(d => d.stat) && state.hpDice.length === 2;
  } else {
    // Ancienne fiche : stats saisies à la main, figées comme dés déjà validés
    state.dice         = STAT_KEYS.map(k => ({ v: clampInt(s['stat' + k], 1, 20, 10), stat: k }));
    state.diceRolls    = 1;
    state.dicePrev     = null;
    state.diceUndoUsed = true;
    state.hpDice       = [clampInt(s.mjDie1, 1, 20, 10), clampInt(s.mjDie2, 1, 20, 10)];
    state.hpRolls      = 1;
    state.hpPrev       = null;
    state.hpUndoUsed   = true;
    state.diceLocked   = true;
  }
  if (state.diceLocked) { state.dicePrev = null; state.hpPrev = null; }
  state.selectedDie = null;
  syncAwaiting();

  // Compétences bonus (noms en v3, index en v2)
  state.bonus = new Set();
  (Array.isArray(s.bonusSkills) ? s.bonusSkills : []).forEach(b => {
    const name = typeof b === 'number' ? (SKILLS[b] && SKILLS[b].name) : b;
    if (name && SKILLS.some(sk => sk.name === name) && state.bonus.size < 3) state.bonus.add(name);
  });

  // Équipement
  const heavy = (Array.isArray(s.heavyEquip) ? s.heavyEquip : []).map(x =>
    typeof x === 'string' ? { name: x, sac: false } : { name: String((x && x.name) || ''), sac: !!(x && x.sac) });
  loadListItems('heavyList', heavy);
  loadListItems('descList', (Array.isArray(s.descEquip) ? s.descEquip : []).map(String));
  loadListItems('invList',  (Array.isArray(s.inventory) ? s.inventory : []).map(String));

  // Monnaie
  const m = s.money || { C: s.mCu, F: s.mFe, A: s.mAg, O: s.mAu, R: s.mR, P: 0 };
  ['C', 'F', 'A', 'O', 'R', 'P'].forEach(k => setText('m' + k, clampInt(m[k], 0, 1e12, 0)));

  // Portrait (validé : uniquement une image encodée)
  setPhoto(s.photo || null);

  // Partie en cours : santé actuelle, annotations, sessions
  state.hpCurrent = (s.hpCurrent === null || s.hpCurrent === undefined) ? null : clampInt(s.hpCurrent, 0, 9999, null);
  state.mental    = clampInt(s.mental, 0, 100, MENTAL_START);
  const known     = WOUNDS.map(w => w.label);
  state.wounds    = new Set((Array.isArray(s.wounds) ? s.wounds : []).filter(w => known.includes(w)));
  renderWounds();
  state.malusDice = clampInt(s.malusDice, 0, MALUS_MAX, 0);
  setText('malusNote', typeof s.malusNote === 'string' ? s.malusNote : '');
  $('malusResult').textContent = '';
  setText('playNotes', typeof s.playNotes === 'string' ? s.playNotes : '');
  loadSessions(s.sessions);

  renderStatDice(false);
  renderHpDice();
  updateAll();
}

// ══════════════════════════════════════════════════════
//  DÉCOR · NOTIFICATIONS
// ══════════════════════════════════════════════════════

function spawnParticles() {
  const container = $('particles');
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      top: ${80 + Math.random() * 20}%;
      width: ${1 + Math.random() * 2}px;
      height: ${1 + Math.random() * 2}px;
      animation-duration: ${8 + Math.random() * 16}s;
      animation-delay: ${Math.random() * 12}s;
      opacity: 0;
    `;
    container.appendChild(p);
  }
}

function flashNotice(msg) {
  let notice = $('flash-notice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'flash-notice';
    notice.style.cssText = `
      position: fixed; bottom: 2rem; left: 50%; transform: translateX(-50%);
      background: #1a1205; border: 1px solid #c9a84c; color: #e8c97a;
      padding: 0.7rem 1.5rem; border-radius: 6px; font-family: 'Cinzel', serif;
      font-size: 0.8rem; letter-spacing: 0.1em; z-index: 9999;
      box-shadow: 0 4px 20px rgba(0,0,0,0.8); transition: opacity 0.3s;
    `;
    document.body.appendChild(notice);
  }
  notice.textContent = msg;
  notice.style.opacity = '1';
  clearTimeout(notice._timer);
  notice._timer = setTimeout(() => { notice.style.opacity = '0'; }, 2500);
}
