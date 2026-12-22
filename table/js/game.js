/* ═══════════════════════════════════════════════════════
   État de la partie et actions.
   Le MJ détient l'état de référence. Toute modification passe
   par une action nommée : le MJ l'applique (pour lui-même ou
   pour un joueur, après contrôle des droits), puis diffuse le
   nouvel état. Ajouter une fonction = ajouter une action ici.
   ═══════════════════════════════════════════════════════ */

const TOKEN_COLORS = ['#c9a84c', '#8a1a2a', '#2a6a8a', '#3a7a3a', '#7a3a8a', '#b8642a', '#4a5a7a', '#8a7a5a'];
const DEFAULT_WORLD = { w: 1500, h: 1000 }; // surface affichée tant qu'aucune carte n'est importée
const LOG_MAX = 200;

function newGameState(code) {
  return upgradeState({
    version: 1,
    code,
    map: null,                    // { id, w, h } — l'image elle-même voyage à part
    grid: { size: 50, ox: 0, oy: 0, show: true, opacity: 0.45, color: '#000000' },
    tokens: [],                   // { id, name, color, x, y (en cases), owner: playerId | null }
    blocked: [],                  // cases grises inaccessibles, 'x,y'
    marks: {},                    // marqueurs : 'c:x,y' (case), 'h:x,y' (ligne du haut), 'v:x,y' (ligne de gauche) -> { color, by }
    players: {},                  // playerId -> { name, color, online }
    mode: 'visite',               // 'visite' | 'combat' | 'plan'
    plan: { marks: {}, arrows: [] }, // calque de planification : marqueurs et flèches { id, from:[x,y], to:[x,y], color, by }
    objectives: [],               // { id, type, x, y, color, label, done }
    turn: { order: [], active: null }, // ordre de passage (fil « Déroulé MJ »)
    sheets: {},                   // playerId -> fiche Gloree (fil « Fiche à la table »)
    log: [],                      // { at, kind, text, data } (jets de dés, événements)
  });
}

function uid(prefix) { return prefix + Math.random().toString(36).slice(2, 9); }
function clampInt(v, lo, hi) { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo; }
function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').trim().slice(0, max); }
function worldSize(s) { return s.map ? { w: s.map.w, h: s.map.h } : DEFAULT_WORLD; }
function gridCols(s) { const w = worldSize(s); return Math.max(1, Math.ceil((w.w - s.grid.ox) / s.grid.size)); }
function gridRows(s) { const w = worldSize(s); return Math.max(1, Math.ceil((w.h - s.grid.oy) / s.grid.size)); }

function addLog(s, kind, text, data) {
  s.log.push({ at: Date.now(), kind, text: cleanText(text, 300), data: data || null });
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
}

/* Case libre la plus proche du centre de la carte. */
function freeCellNear(s, cx, cy) {
  const taken = new Set(s.tokens.map(t => t.x + ',' + t.y).concat(s.blocked || []));
  const cols = gridCols(s), rows = gridRows(s);
  for (let r = 0; r < 50; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < cols && y < rows && !taken.has(x + ',' + y)) return { x, y };
    }
  }
  return { x: cx, y: cy };
}

/* Types de pion. owner = joueur qui le contrôle (un PJ en a toujours un). */
const TOKEN_KINDS = {
  pj:         { label: 'Personnage joueur', short: 'PJ' },
  pnj:        { label: 'PNJ',               short: 'PNJ' },
  allie:      { label: 'Allié',             short: 'Allié' },
  ennemi:     { label: 'Ennemi',            short: 'Ennemi' },
  invocation: { label: 'Invocation',        short: 'Invocation' },
};
function tokenKind(t) { return TOKEN_KINDS[t.kind] ? t.kind : (t.owner ? 'pj' : 'pnj'); }
function pjToken(s, playerId) { return s.tokens.find(t => t.owner === playerId && tokenKind(t) === 'pj') || null; }

const MODES = { visite: '🧭 Visite', combat: '⚔ Combat', plan: '📐 Planification' };
const OBJECTIVE_TYPES = {
  tresor:  { icon: '💰', label: 'Trésor' },
  carte:   { icon: '🗺️', label: 'Carte' },
  porte:   { icon: '🚪', label: 'Porte' },
  bateau:  { icon: '⛵', label: 'Bateau' },
  sortie:  { icon: '🏁', label: 'Sortie' },
  cle:     { icon: '🗝️', label: 'Clé' },
  personne:{ icon: '👤', label: 'Personne' },
  danger:  { icon: '☠️', label: 'Danger' },
  lieu:    { icon: '⭐', label: 'Lieu' },
};
const COLOR_RE = /^#[0-9a-f]{6}$/i;

/* Ajoute les champs absents d'une partie sauvegardée avant leur création. */
function upgradeState(s) {
  s.blocked = s.blocked || [];
  s.marks = s.marks || {};
  s.plan = s.plan || { marks: {}, arrows: [] };
  s.plan.marks = s.plan.marks || {};
  s.plan.arrows = s.plan.arrows || [];
  s.objectives = s.objectives || [];
  s.sheets = s.sheets || {};
  s.tokens.forEach(t => { t.kind = tokenKind(t); });
  return s;
}

/* Côté MJ : chaque joueur connu a une fiche, même une partie sauvegardée avant les fiches. */
function ensureSheets(s) {
  Object.entries(s.players).forEach(([id, p]) => { if (!s.sheets[id]) s.sheets[id] = emptySheet(p.name); });
}

const MARK_RE = /^[chv]:\d{1,3},\d{1,3}$/;
const CELL_RE = /^\d{1,3},\d{1,3}$/;
function isBlocked(s, x, y) { return (s.blocked || []).includes(x + ',' + y); }

function centerCell(s) { return { x: Math.floor(gridCols(s) / 2), y: Math.floor(gridRows(s) / 2) }; }

/* Arrivée (ou retour) d'un joueur : le MJ seul appelle cette fonction. */
function playerJoined(s, playerId, name) {
  const known = s.players[playerId];
  const color = known ? known.color : TOKEN_COLORS[(Object.keys(s.players).length + 1) % TOKEN_COLORS.length];
  // De retour avec une fiche : le nom de la fiche fait foi.
  const sheetName = known && s.sheets[playerId] ? s.sheets[playerId].name : '';
  s.players[playerId] = { name: sheetName || cleanText(name, 40) || 'Joueur', color, online: true };
  if (!pjToken(s, playerId)) {
    const c = centerCell(s);
    const cell = freeCellNear(s, c.x, c.y);
    s.tokens.push({ id: uid('t'), name: s.players[playerId].name, color, x: cell.x, y: cell.y, owner: playerId, kind: 'pj' });
  }
  if (!s.sheets[playerId]) s.sheets[playerId] = emptySheet(s.players[playerId].name);
  addLog(s, 'info', `${s.players[playerId].name} ${known ? 'est de retour' : 'rejoint la partie'}.`);
}

function playerLeft(s, playerId) {
  const p = s.players[playerId];
  if (!p || !p.online) return;
  p.online = false;
  addLog(s, 'info', `${p.name} s'est déconnecté.`);
}

/* by = { playerId, isGM }. Renvoie true si l'état a changé. */
const ACTIONS = {
  /* Fiches : un joueur gère la sienne, le MJ toutes. */
  setSheet(s, by, p) {
    const pid = by.isGM ? p.playerId : by.playerId;
    if (!pid || !s.players[pid] || !p.sheet) return false;
    const sheet = cleanSheet(p.sheet, s.players[pid].name);
    s.sheets[pid] = sheet;
    s.players[pid].name = sheet.name;
    const t = pjToken(s, pid);
    if (t) t.name = sheet.name;
    addLog(s, 'sheet', `Fiche chargée : ${sheet.name}` + (by.isGM ? ' (MJ).' : '.'));
    return true;
  },
  editSheet(s, by, p) {
    const pid = by.isGM ? p.playerId : by.playerId;
    const cur = pid && s.sheets[pid];
    if (!cur) return false;
    const next = JSON.parse(JSON.stringify(cur));
    const f = String(p.field || '');
    // Les stats, compétences, PV max et l'identité viennent du créateur de fiche :
    // à la table, on ne suit que ce qui bouge en jeu.
    if (f === 'wounds') {
      const set = new Set(next[f]);
      if (p.on) set.add(p.value); else set.delete(p.value);
      next[f] = [...set];
    } else if (['hp', 'mental', 'malus', 'notes'].includes(f)) {
      next[f] = p.value;
    } else return false;
    const clean = cleanSheet(next, cur.name);
    if (JSON.stringify(clean) === JSON.stringify(cur)) return false;
    s.sheets[pid] = clean;
    if (f === 'hp' && clean.hp !== cur.hp) addLog(s, 'sheet', `${clean.name} : PV ${cur.hp ?? '—'} → ${clean.hp ?? '—'}` + (by.isGM ? ' (MJ)' : '') + '.');
    else if (f === 'mental' && clean.mental !== cur.mental) addLog(s, 'sheet', `${clean.name} : santé mentale ${cur.mental}% → ${clean.mental}%` + (by.isGM ? ' (MJ)' : '') + '.');
    else if (f === 'wounds') addLog(s, 'sheet', `${clean.name} : blessure ${p.on ? 'à' : 'soignée,'} ${p.value}` + (by.isGM ? ' (MJ)' : '') + '.');
    return true;
  },
  /* Mise à jour depuis le créateur de fiche : stats, compétences, PV max et identité.
     Ce qui bouge en jeu (PV actuels, santé mentale, blessures, notes) reste celui de la table. */
  syncSheet(s, by, p) {
    const pid = by.isGM ? p.playerId : by.playerId;
    const cur = pid && s.sheets[pid];
    if (!cur || !p.sheet) return false;
    const src = cleanSheet(p.sheet, cur.name);
    const next = Object.assign({}, cur, {
      name: src.name, race: src.race, classe: src.classe, stats: src.stats, bonus: src.bonus, hpMax: src.hpMax, source: 'gloree',
    });
    if (next.hpMax !== null) next.hp = next.hp === null ? next.hpMax : Math.min(next.hp, next.hpMax);
    const clean = cleanSheet(next, cur.name);
    if (JSON.stringify(clean) === JSON.stringify(cur)) return false;
    s.sheets[pid] = clean;
    if (s.players[pid]) s.players[pid].name = clean.name;
    const t = pjToken(s, pid);
    if (t) t.name = clean.name;
    addLog(s, 'sheet', `Fiche de ${clean.name} mise à jour depuis le créateur.`);
    return true;
  },
  /* Le MJ retire un joueur absent : son pion et sa fiche partent avec lui,
     ses autres pions (invocations…) restent, sans contrôleur. */
  removePlayer(s, by, p) {
    if (!by.isGM || !s.players[p.playerId] || s.players[p.playerId].online) return false;
    const name = s.players[p.playerId].name;
    const gone = t => t.owner === p.playerId && tokenKind(t) === 'pj';
    const ids = s.tokens.filter(gone).map(t => t.id);
    s.tokens = s.tokens.filter(t => !gone(t));
    s.tokens.forEach(t => { if (t.owner === p.playerId) t.owner = null; });
    s.turn.order = s.turn.order.filter(id => !ids.includes(id));
    delete s.players[p.playerId];
    delete s.sheets[p.playerId];
    addLog(s, 'info', `${name} a été retiré de la partie par le MJ.`);
    return true;
  },
  moveToken(s, by, p) {
    const t = s.tokens.find(t => t.id === p.id);
    if (!t) return false;
    if (!by.isGM && t.owner !== by.playerId) return false;
    // Fil « Déroulé MJ » : en combat, un joueur ne bougera que pendant son tour.
    if (!by.isGM && s.mode === 'combat' && s.turn.active && s.turn.active !== t.id) return false;
    const x = clampInt(p.x, 0, 999), y = clampInt(p.y, 0, 999);
    if (t.x === x && t.y === y) return false;
    if (!by.isGM && isBlocked(s, x, y)) return false;   // case grise : interdite aux joueurs
    t.x = x; t.y = y;
    return true;
  },
  renameToken(s, by, p) {
    const t = s.tokens.find(t => t.id === p.id);
    if (!t || (!by.isGM && t.owner !== by.playerId)) return false;
    const name = cleanText(p.name, 40);
    if (!name) return false;
    t.name = name;
    if (t.owner && s.players[t.owner] && !by.isGM) s.players[t.owner].name = name;
    return true;
  },
  colorToken(s, by, p) {
    const t = s.tokens.find(t => t.id === p.id);
    if (!t || (!by.isGM && t.owner !== by.playerId)) return false;
    if (!/^#[0-9a-f]{6}$/i.test(p.color)) return false;
    t.color = p.color;
    return true;
  },
  addToken(s, by, p) {
    if (!by.isGM) return false;
    const c = centerCell(s);
    const cell = freeCellNear(s, c.x, c.y);
    const owner = p.owner && s.players[p.owner] ? p.owner : null;
    let kind = TOKEN_KINDS[p.kind] ? p.kind : 'pnj';
    if (kind === 'pj' && !owner) kind = 'pnj';
    s.tokens.push({ id: uid('t'), name: cleanText(p.name, 40) || TOKEN_KINDS[kind].short, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#5a5a5a', x: cell.x, y: cell.y, owner, kind });
    return true;
  },
  /* Le MJ change le type d'un pion et le joueur qui le contrôle. */
  setToken(s, by, p) {
    if (!by.isGM) return false;
    const t = s.tokens.find(t => t.id === p.id);
    if (!t) return false;
    let kind = p.kind !== undefined ? p.kind : tokenKind(t);
    let owner = p.owner !== undefined ? (p.owner || null) : t.owner;
    if (!TOKEN_KINDS[kind] || (owner && !s.players[owner])) return false;
    if (kind === 'pj' && !owner) return false;   // un PJ appartient toujours à un joueur
    if (t.kind === kind && t.owner === owner) return false;
    // Devenir le PJ d'un joueur : son ancien PJ redevient un PNJ.
    if (kind === 'pj') s.tokens.forEach(o => { if (o !== t && o.owner === owner && tokenKind(o) === 'pj') { o.kind = 'pnj'; o.owner = null; } });
    t.kind = kind; t.owner = owner;
    return true;
  },
  removeToken(s, by, p) {
    if (!by.isGM) return false;
    const n = s.tokens.length;
    s.tokens = s.tokens.filter(t => t.id !== p.id);
    s.turn.order = s.turn.order.filter(id => id !== p.id);
    return s.tokens.length !== n;
  },
  setGrid(s, by, p) {
    if (!by.isGM) return false;
    const g = s.grid;
    if (p.size != null) g.size = Math.min(400, Math.max(8, Number(p.size) || g.size));
    if (p.ox != null) g.ox = ((Number(p.ox) || 0) % g.size + g.size) % g.size;
    if (p.oy != null) g.oy = ((Number(p.oy) || 0) % g.size + g.size) % g.size;
    if (p.show != null) g.show = !!p.show;
    if (p.opacity != null) g.opacity = Math.min(1, Math.max(0.05, Number(p.opacity) || 0.45));
    if (p.color != null && /^#[0-9a-f]{6}$/i.test(p.color)) g.color = p.color;
    return true;
  },
  /* Marqueur de couleur posé (ou retiré si color est vide) par n'importe qui.
     Un joueur ne retire que ses propres marqueurs, le MJ retire tout. */
  // layer = 'plan' : marqueur sur le calque de planification.
  setMark(s, by, p) {
    if (typeof p.key !== 'string' || !MARK_RE.test(p.key)) return false;
    const marks = p.layer === 'plan' ? s.plan.marks : s.marks;
    const cur = marks[p.key];
    if (!p.color) {
      if (!cur || (!by.isGM && cur.by !== by.playerId)) return false;
      delete marks[p.key];
      return true;
    }
    if (!COLOR_RE.test(p.color)) return false;
    if (cur && !by.isGM && cur.by !== by.playerId) return false;
    marks[p.key] = { color: p.color, by: by.isGM ? 'mj' : by.playerId };
    return true;
  },
  clearMarks(s, by, p) {
    if (!by.isGM) return false;
    if (p.layer === 'plan') s.plan = { marks: {}, arrows: [] };
    else s.marks = {};
    return true;
  },
  /* Flèche sur le calque, d'une case à une autre. */
  addArrow(s, by, p) {
    if (!Array.isArray(p.from) || !Array.isArray(p.to) || !COLOR_RE.test(p.color)) return false;
    const from = [clampInt(p.from[0], 0, 999), clampInt(p.from[1], 0, 999)];
    const to = [clampInt(p.to[0], 0, 999), clampInt(p.to[1], 0, 999)];
    if (from[0] === to[0] && from[1] === to[1]) return false;
    if (s.plan.arrows.length >= 300) return false;
    s.plan.arrows.push({ id: uid('a'), from, to, color: p.color, by: by.isGM ? 'mj' : by.playerId });
    return true;
  },
  removeArrow(s, by, p) {
    const a = s.plan.arrows.find(a => a.id === p.id);
    if (!a || (!by.isGM && a.by !== by.playerId)) return false;
    s.plan.arrows = s.plan.arrows.filter(x => x !== a);
    return true;
  },
  /* Objectifs : posés par le MJ, visibles de tous. */
  addObjective(s, by, p) {
    if (!by.isGM || !OBJECTIVE_TYPES[p.type]) return false;
    const x = clampInt(p.x, 0, 999), y = clampInt(p.y, 0, 999);
    s.objectives.push({
      id: uid('o'), type: p.type, x, y,
      color: COLOR_RE.test(p.color) ? p.color : '#e8c97a',
      label: cleanText(p.label, 60) || OBJECTIVE_TYPES[p.type].label,
      done: false,
    });
    addLog(s, 'objective', `Nouvel objectif : ${s.objectives[s.objectives.length - 1].label}.`);
    return true;
  },
  setObjectiveDone(s, by, p) {
    if (!by.isGM) return false;
    const o = s.objectives.find(o => o.id === p.id);
    if (!o || o.done === !!p.done) return false;
    o.done = !!p.done;
    addLog(s, 'objective', o.done ? `✓ Objectif atteint : ${o.label}.` : `Objectif rouvert : ${o.label}.`);
    return true;
  },
  removeObjective(s, by, p) {
    if (!by.isGM) return false;
    const n = s.objectives.length;
    s.objectives = s.objectives.filter(o => o.id !== p.id);
    return s.objectives.length !== n;
  },
  /* Cases grises : cells = ['x,y', …], blocked = true/false. all = 'block' | 'open' pour toute la carte. */
  setBlocked(s, by, p) {
    if (!by.isGM) return false;
    if (p.all === 'open') { s.blocked = []; return true; }
    if (p.all === 'block') {
      const cols = gridCols(s), rows = gridRows(s), out = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(x + ',' + y);
      s.blocked = out;
      return true;
    }
    if (!Array.isArray(p.cells)) return false;
    const set = new Set(s.blocked || []);
    p.cells.slice(0, 20000).forEach(c => {
      if (typeof c !== 'string' || !CELL_RE.test(c)) return;
      if (p.blocked) set.add(c); else set.delete(c);
    });
    s.blocked = [...set];
    return true;
  },
  /* Gomme : retire ce qui se trouve sur les cases (et traits) visés.
     cells = ['x,y', …], edges = ['h:x,y' | 'v:x,y', …], plan = calque de planification visible.
     Un joueur n'efface que ce qu'il a posé ; le MJ efface tout, objectifs compris. */
  erase(s, by, p) {
    if (!Array.isArray(p.cells)) return false;
    const mine = o => by.isGM || o.by === by.playerId;
    const cells = new Set(p.cells.slice(0, 5000).filter(c => typeof c === 'string' && CELL_RE.test(c)));
    const keys = new Set([...cells].map(c => 'c:' + c));
    (Array.isArray(p.edges) ? p.edges.slice(0, 5000) : []).forEach(k => { if (typeof k === 'string' && MARK_RE.test(k)) keys.add(k); });
    let changed = false;
    const layers = p.plan ? [s.marks, s.plan.marks] : [s.marks];
    layers.forEach(marks => keys.forEach(k => { if (marks[k] && mine(marks[k])) { delete marks[k]; changed = true; } }));
    if (p.plan) {
      const n = s.plan.arrows.length;
      s.plan.arrows = s.plan.arrows.filter(a => !(mine(a) && (cells.has(a.from.join(',')) || cells.has(a.to.join(',')))));
      changed = changed || s.plan.arrows.length !== n;
    }
    if (by.isGM) {
      const n = s.objectives.length;
      s.objectives = s.objectives.filter(o => !cells.has(o.x + ',' + o.y));
      changed = changed || s.objectives.length !== n;
    }
    return changed;
  },
  /* MJ : vide un calque entier. */
  clearLayer(s, by, p) {
    if (!by.isGM) return false;
    if (p.layer === 'marks') s.marks = {};
    else if (p.layer === 'plan') s.plan = { marks: {}, arrows: [] };
    else if (p.layer === 'objectives') s.objectives = [];
    else if (p.layer === 'blocked') s.blocked = [];
    else if (p.layer === 'all') { s.marks = {}; s.plan = { marks: {}, arrows: [] }; s.objectives = []; s.blocked = []; }
    else return false;
    return true;
  },
  setMode(s, by, p) {
    if (!by.isGM || !MODES[p.mode] || s.mode === p.mode) return false;
    s.mode = p.mode;
    addLog(s, 'mode', `Passage en mode ${MODES[p.mode]}.`);
    return true;
  },
};

/* ── Historique (côté MJ) : retour arrière / avant sur tout ce qui est posé au plateau,
   par le MJ comme par les joueurs. Gardé en mémoire seulement, pas sauvegardé. ── */
const BOARD_KEYS = ['tokens', 'blocked', 'marks', 'plan', 'objectives', 'grid'];
const HISTORY_MAX = 100;
function boardSnapshot(s) { const o = {}; BOARD_KEYS.forEach(k => { o[k] = s[k]; }); return JSON.stringify(o); }
function newHistory() { return { undo: [], redo: [], lastKey: null, lastAt: 0 }; }
/* À appeler après une action réussie, avec l'instantané pris juste avant.
   Les rafales d'une même action (glisser la grille…) ne font qu'une étape. */
function historyRecord(h, before, after, key) {
  if (before === after) return;
  const now = Date.now();
  if (!(key && key === h.lastKey && now - h.lastAt < 700)) {
    h.undo.push(before);
    if (h.undo.length > HISTORY_MAX) h.undo.shift();
  }
  h.redo = [];
  h.lastKey = key; h.lastAt = now;
}
/* Restaure un instantané. Les pions des joueurs arrivés depuis sont gardés. */
function restoreBoard(s, snap) {
  const o = JSON.parse(snap);
  const keep = s.tokens.filter(t => t.owner && s.players[t.owner] && !o.tokens.some(x => x.owner === t.owner));
  BOARD_KEYS.forEach(k => { s[k] = o[k]; });
  s.tokens = s.tokens.filter(t => !t.owner || s.players[t.owner]).concat(keep);
}
function historyStep(s, h, dir) {
  const from = dir < 0 ? h.undo : h.redo, to = dir < 0 ? h.redo : h.undo;
  if (!from.length) return false;
  to.push(boardSnapshot(s));
  restoreBoard(s, from.pop());
  h.lastKey = null;
  return true;
}

/* Point d'entrée unique, côté MJ. */
function applyAction(s, by, name, payload) {
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
  if (!fn || !payload || typeof payload !== 'object') return false;
  try { return fn(s, by, payload); } catch (e) { console.warn('Action refusée', name, e); return false; }
}
