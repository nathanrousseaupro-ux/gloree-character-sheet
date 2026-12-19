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
  return {
    version: 1,
    code,
    map: null,                    // { id, w, h } — l'image elle-même voyage à part
    grid: { size: 50, ox: 0, oy: 0, show: true, opacity: 0.45, color: '#000000' },
    tokens: [],                   // { id, name, color, x, y (en cases), owner: playerId | null }
    players: {},                  // playerId -> { name, color, online }
    mode: 'visite',               // 'visite' | 'combat'
    turn: { order: [], active: null }, // ordre de passage (fil « Déroulé MJ »)
    sheets: {},                   // playerId -> fiche Gloree (fil « Fiche à la table »)
    log: [],                      // { at, kind, text, data } (jets de dés, événements)
  };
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
  const taken = new Set(s.tokens.map(t => t.x + ',' + t.y));
  for (let r = 0; r < 50; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && !taken.has(x + ',' + y)) return { x, y };
    }
  }
  return { x: cx, y: cy };
}

function centerCell(s) { return { x: Math.floor(gridCols(s) / 2), y: Math.floor(gridRows(s) / 2) }; }

/* Arrivée (ou retour) d'un joueur : le MJ seul appelle cette fonction. */
function playerJoined(s, playerId, name) {
  const known = s.players[playerId];
  const color = known ? known.color : TOKEN_COLORS[(Object.keys(s.players).length + 1) % TOKEN_COLORS.length];
  s.players[playerId] = { name: cleanText(name, 40) || 'Joueur', color, online: true };
  if (!s.tokens.some(t => t.owner === playerId)) {
    const c = centerCell(s);
    const cell = freeCellNear(s, c.x, c.y);
    s.tokens.push({ id: uid('t'), name: s.players[playerId].name, color, x: cell.x, y: cell.y, owner: playerId });
  }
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
  moveToken(s, by, p) {
    const t = s.tokens.find(t => t.id === p.id);
    if (!t) return false;
    if (!by.isGM && t.owner !== by.playerId) return false;
    // Fil « Déroulé MJ » : en combat, un joueur ne bougera que pendant son tour.
    if (!by.isGM && s.mode === 'combat' && s.turn.active && s.turn.active !== t.id) return false;
    const x = clampInt(p.x, 0, 999), y = clampInt(p.y, 0, 999);
    if (t.x === x && t.y === y) return false;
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
    s.tokens.push({ id: uid('t'), name: cleanText(p.name, 40) || 'PNJ', color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#5a5a5a', x: cell.x, y: cell.y, owner: null });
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
  setMode(s, by, p) {
    if (!by.isGM || (p.mode !== 'visite' && p.mode !== 'combat') || s.mode === p.mode) return false;
    s.mode = p.mode;
    addLog(s, 'mode', p.mode === 'combat' ? '⚔ Passage en mode combat.' : '🧭 Retour en mode visite.');
    return true;
  },
};

/* Point d'entrée unique, côté MJ. */
function applyAction(s, by, name, payload) {
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
  if (!fn || !payload || typeof payload !== 'object') return false;
  try { return fn(s, by, payload); } catch (e) { console.warn('Action refusée', name, e); return false; }
}
