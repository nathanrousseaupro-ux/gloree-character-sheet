/* ═══════════════════════════════════════════════════════
   Application : accueil, rôle MJ (hôte) ou joueur, panneau.
   ═══════════════════════════════════════════════════════ */

const $ = id => document.getElementById(id);
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAP_MAX_SIDE = 3000;      // l'image est réduite au-delà, pour l'envoi aux joueurs
const HEARTBEAT_EVERY = 4000, HEARTBEAT_TIMEOUT = 15000;

const app = {
  role: null,          // 'gm' | 'player'
  state: null,
  mapData: null,       // { id, data } — data = image en data URL
  player: null,        // côté joueur : { id, name }
  conn: null,          // côté joueur : connexion au MJ
  host: null,          // côté MJ : poste d'hôte
  conns: new Map(),    // côté MJ : playerId -> connexion
  board: null,
  joinedOnce: false,
  history: newHistory(), // côté MJ : retour arrière / avant
};

function genCode() {
  let c = '';
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  buf.forEach(v => { c += CODE_ALPHABET[v % CODE_ALPHABET.length]; });
  return c;
}
function normCode(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }
function myPlayerId() { return app.role === 'player' && app.player ? app.player.id : null; }
function isGM() { return app.role === 'gm'; }
function myToken() { const id = myPlayerId(); return app.state && id ? pjToken(app.state, id) : null; }

function setStatus(text, kind) {
  const n = $('netStatus');
  n.textContent = text;
  n.dataset.kind = kind || '';
}
function homeError(text) { $('homeError').textContent = text || ''; }

/* ══════════ MJ : héberger la partie ══════════ */

async function startHost(resume) {
  homeError('');
  let state = resume ? Store.loadHost() : null;
  if (!state) state = newGameState(genCode());
  Object.values(state.players).forEach(p => { p.online = false; });
  upgradeState(state);
  ensureSheets(state);
  app.role = 'gm';
  app.state = state;
  if (state.map) {
    const m = await Store.loadMap().catch(() => null);
    app.mapData = m && m.id === state.map.id ? m : null;
    if (!app.mapData) state.map = null;
  }
  enterTable();
  openHost(resume);
}

function openHost(resume) {
  setStatus('Ouverture de la partie…', 'wait');
  app.host = Net.host(app.state.code, () => {
    setStatus('Partie ouverte', 'ok');
    Store.saveHost(app.state);
  }, err => {
    if (err && err.type === 'unavailable-id') {
      if (resume) {
        setStatus('Ce code est déjà ouvert ailleurs (un autre onglet ?)', 'err');
        return;
      }
      app.host.close();
      app.state.code = genCode();
      renderAll();
      openHost(false);
      return;
    }
    setStatus('Problème réseau : ' + (err && err.type || err), 'err');
  });
  app.host.onConnection(conn => {
    let pid = null;
    conn.lastSeen = Date.now();
    conn.drop = () => {
      if (pid && app.conns.get(pid) === conn) {
        app.conns.delete(pid);
        playerLeft(app.state, pid);
        commit();
      }
    };
    conn.onData(msg => {
      conn.lastSeen = Date.now();
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'who' && !pid) {
        // Avant d'entrer : les personnages absents, qu'un joueur de retour peut reprendre.
        const roster = Object.entries(app.state.players).filter(([, p]) => !p.online)
          .map(([id, p]) => ({ id, name: p.name, color: p.color }));
        conn.send({ t: 'roster', players: roster });
      } else if (msg.t === 'hello' && typeof msg.playerId === 'string' && !pid) {
        const want = msg.playerId.slice(0, 40);
        if (msg.claim && (!app.state.players[want] || app.state.players[want].online)) {
          conn.send({ t: 'refused', reason: 'Ce personnage est déjà en jeu.' });
          return;
        }
        pid = want;
        const old = app.conns.get(pid);
        if (old && old !== conn) old.close();
        app.conns.set(pid, conn);
        playerJoined(app.state, pid, msg.name);
        conn.send({ t: 'welcome', playerId: pid });
        if (app.mapData) conn.send({ t: 'map', id: app.mapData.id, data: app.mapData.data });
        commit();
      } else if (msg.t === 'signal' && pid) {
        // Ping : éphémère, jamais enregistré. Un par demi-seconde et par joueur.
        const now = Date.now();
        if (now - (conn.lastSignal || 0) < 500) return;
        conn.lastSignal = now;
        const tok = pjToken(app.state, pid);
        sendSignal(msg.x, msg.y, tok ? tok.color : '#e8c97a', app.state.players[pid] ? app.state.players[pid].name : '');
      } else if (msg.t === 'action' && pid) {
        if (hostApply({ playerId: pid, isGM: false }, msg.name, msg.payload)) commit();
        else conn.send({ t: 'state', state: stateFor(pid) }); // refus : on renvoie l'état juste
      }
    });
    conn.onClose(() => conn.drop());
  });
  // Battement de cœur : un joueur silencieux depuis 15 s est considéré parti.
  clearInterval(app.heartbeat);
  app.heartbeat = setInterval(() => {
    app.conns.forEach(c => {
      if (Date.now() - c.lastSeen > HEARTBEAT_TIMEOUT) { c.close(); c.drop(); }
      else c.send({ t: 'ping' });
    });
  }, HEARTBEAT_EVERY);
}

function broadcast(msg) { app.conns.forEach(c => c.send(msg)); }

/* Ce que voit un joueur : tout, sauf les fiches des autres et les jets cachés
   qui ne sont pas les siens (le MJ seul les voit). */
function stateFor(pid) {
  const own = app.state.sheets[pid];
  const log = app.state.log.filter(e => !(e.data && e.data.hidden && e.data.by !== pid));
  return Object.assign({}, app.state, { sheets: own ? { [pid]: own } : {}, log });
}

function commit() {
  Store.saveHost(app.state);
  app.conns.forEach((c, pid) => c.send({ t: 'state', state: stateFor(pid) }));
  renderAll();
}

/* Côté MJ : affiche le ping et le diffuse à tous. */
function sendSignal(x, y, color, name) {
  x = Number(x); y = Number(y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const msg = { t: 'signal', x, y, color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#e8c97a', name: cleanText(name, 40) };
  app.board.showSignal(msg.x, msg.y, msg.color, msg.name);
  broadcast(msg);
}

function ping(x, y) {
  if (isGM()) sendSignal(x, y, '#ffffff', 'MJ');
  else if (app.conn) app.conn.send({ t: 'signal', x, y });
}

function gmAction(name, payload) {
  if (hostApply({ playerId: null, isGM: true }, name, payload)) commit();
}

/* Côté MJ : applique une action et l'inscrit dans l'historique si le plateau a changé. */
function hostApply(by, name, payload) {
  const before = boardSnapshot(app.state);
  if (!applyAction(app.state, by, name, payload)) return false;
  historyRecord(app.history, before, boardSnapshot(app.state), name === 'setGrid' ? 'grid' : null);
  return true;
}
function undoRedo(dir) {
  if (!isGM() || !app.state) return;
  if (historyStep(app.state, app.history, dir)) commit();
}

/* Import d'une carte : réduite si besoin puis envoyée à tout le monde. */
function importMap(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAP_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      const data = cv.toDataURL('image/jpeg', 0.85);
      const id = uid('m');
      app.mapData = { id, data };
      app.state.map = { id, w, h };
      app.state.grid.ox = 0; app.state.grid.oy = 0;
      app.history = newHistory();
      const cols = gridCols(app.state) - 1, rows = gridRows(app.state) - 1;
      app.state.tokens.forEach(t => { t.x = Math.min(t.x, cols); t.y = Math.min(t.y, rows); });
      addLog(app.state, 'info', 'Nouvelle carte importée.');
      Store.saveMap(app.mapData).catch(e => console.warn('Carte non sauvegardée', e));
      app.board.setMap(data);
      broadcast({ t: 'map', id, data });
      commit();
      app.board.fit();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

/* ══════════ Joueur : rejoindre ══════════ */

function startJoin() {
  const code = normCode($('joinCode').value);
  const name = cleanText($('joinName').value, 40);
  if (!code) { homeError('Indique le code donné par le MJ.'); return; }
  homeError('');
  $('rosterBox').hidden = true;
  app.player = Store.loadPlayer();
  if (name) app.player.name = name;
  Store.savePlayer(app.player);
  app.role = 'player';
  app.code = code;
  $('btnJoin').disabled = true;
  $('btnJoin').textContent = 'Connexion…';
  connectToHost();
}

function connectToHost() {
  setStatus('Connexion au MJ…', 'wait');
  Net.join(app.code).then(conn => {
    app.conn = conn;
    let lastSeen = Date.now();
    const lost = () => {
      if (app.conn !== conn) return;
      app.conn = null;
      clearInterval(watch);
      conn.close();
      setStatus('Connexion perdue, nouvelle tentative…', 'err');
      setTimeout(connectToHost, 3000);
    };
    // Tant que le joueur choisit son personnage, le MJ ne l'interroge pas encore.
    const watch = setInterval(() => { if (app.joinedOnce && Date.now() - lastSeen > HEARTBEAT_TIMEOUT) lost(); }, HEARTBEAT_EVERY);
    conn.onData(msg => {
      lastSeen = Date.now();
      if (msg && msg.t === 'ping') { conn.send({ t: 'pong' }); return; }
      onHostMessage(msg);
    });
    conn.onClose(lost);
    if (app.joinedOnce) sendHello(false);
    else conn.send({ t: 'who' });
  }).catch(() => {
    if (!app.joinedOnce) {
      $('btnJoin').disabled = false;
      $('btnJoin').textContent = 'Rejoindre';
      setStatus('', '');
      homeError('Partie introuvable. Vérifie le code, et que le MJ a bien la page de la partie ouverte.');
      return;
    }
    setStatus('MJ injoignable, nouvelle tentative…', 'err');
    setTimeout(connectToHost, 3000);
  });
}

function sendHello(claim) {
  if (app.conn) app.conn.send({ t: 'hello', playerId: app.player.id, name: app.player.name, claim: !!claim });
}

function resetJoinButton() {
  $('btnJoin').disabled = false;
  $('btnJoin').textContent = 'Rejoindre';
}

/* Avant d'entrer : nouveau personnage, ou reprise d'un personnage absent de la partie. */
function showRoster(players) {
  // Joueur de retour sur le même navigateur : il reprend sa place sans rien choisir.
  if (players.some(p => p.id === app.player.id)) { sendHello(false); return; }
  const newChar = () => {
    const name = cleanText($('joinName').value, 40);
    if (!name) { homeError('Indique le nom de ton nouveau personnage.'); $('joinName').focus(); return; }
    homeError('');
    app.player.name = name;
    Store.savePlayer(app.player);
    $('rosterBox').hidden = true;
    sendHello(false);
  };
  if (!players.length) {
    if (cleanText($('joinName').value, 40)) { newChar(); return; }
    homeError('Indique le nom de ton personnage.');
    resetJoinButton();
    app.conn.close(); app.conn = null;
    return;
  }
  const list = $('rosterList');
  list.innerHTML = '';
  players.forEach(p => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<span class="dot"></span><span></span>';
    b.querySelector('.dot').style.background = p.color;
    b.lastChild.textContent = p.name;
    b.onclick = () => {
      app.prevPlayer = Object.assign({}, app.player);
      app.player.id = p.id;
      app.player.name = p.name;
      Store.savePlayer(app.player);
      $('rosterBox').hidden = true;
      sendHello(true);
    };
    list.append(b);
  });
  $('btnRosterNew').onclick = newChar;
  $('rosterBox').hidden = false;
  $('btnJoin').textContent = 'Choisis ton personnage ↓';
  setStatus('', '');
}

function onHostMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'roster' && Array.isArray(msg.players) && !app.joinedOnce) {
    showRoster(msg.players.filter(p => p && typeof p.id === 'string').map(p => ({ id: p.id, name: cleanText(p.name, 40), color: COLOR_RE.test(p.color) ? p.color : '#888888' })));
  } else if (msg.t === 'refused' && !app.joinedOnce) {
    homeError(cleanText(msg.reason, 120) || 'Le MJ a refusé la connexion.');
    if (app.prevPlayer) { app.player = app.prevPlayer; app.prevPlayer = null; Store.savePlayer(app.player); }
    if (app.conn) app.conn.send({ t: 'who' });
  } else if (msg.t === 'welcome') {
    setStatus('Connecté', 'ok');
    if (!app.joinedOnce) {
      app.joinedOnce = true;
      history.replaceState(null, '', linkFor(app.code));
    }
  } else if (msg.t === 'state' && msg.state) {
    const first = !app.state;
    app.state = upgradeState(msg.state);
    if (first) enterTable();
    if (app.mapData && (!app.state.map || app.state.map.id !== app.mapData.id)) { app.mapData = null; app.board.setMap(null); }
    renderAll();
  } else if (msg.t === 'signal') {
    if (app.board) app.board.showSignal(msg.x, msg.y, msg.color, msg.name);
  } else if (msg.t === 'map' && typeof msg.data === 'string' && /^data:image\//.test(msg.data)) {
    app.mapData = { id: msg.id, data: msg.data };
    if (app.board) { app.board.setMap(msg.data); setTimeout(() => app.board.fit(), 50); }
  }
}

function playerAction(name, payload) {
  // Affichage immédiat, le MJ confirme ou corrige.
  if (applyAction(app.state, { playerId: app.player.id, isGM: false }, name, payload)) renderAll();
  if (app.conn) app.conn.send({ t: 'action', name, payload });
}

function act(name, payload) { return isGM() ? gmAction(name, payload) : playerAction(name, payload); }

/* ══════════ Table ══════════ */

function linkFor(code) {
  const params = new URLSearchParams(location.search);
  const keep = ['local', 'peer'].filter(k => params.has(k)).map(k => '&' + k + '=' + encodeURIComponent(params.get(k))).join('');
  return location.origin + location.pathname + '?code=' + encodeURIComponent(code) + keep;
}

function enterTable() {
  $('home').hidden = true;
  $('table').hidden = false;
  document.body.classList.toggle('is-gm', isGM());
  document.body.classList.toggle('is-player', !isGM());
  app.board = new Board($('board'), {
    myPlayerId,
    canMove: t => isGM() || (t.owner && t.owner === myPlayerId()),
    onMove: (id, x, y) => act('moveToken', { id, x, y }),
    onPaint: (cells, blocked) => gmAction('setBlocked', { cells, blocked }),
    onMark: key => {
      const layer = app.state.mode === 'plan' ? 'plan' : 'table';
      const cur = (layer === 'plan' ? app.state.plan.marks : app.state.marks)[key];
      const color = $('markColor').value;
      const mine = cur && (isGM() || cur.by === myPlayerId());
      act('setMark', { key, layer, color: mine && cur.color.toLowerCase() === color.toLowerCase() ? '' : color });
    },
    arrowColor: () => $('markColor').value,
    onPing: ping,
    onGrid: g => gmAction('setGrid', g),
    onErase: (cells, edges) => act('erase', { cells, edges, plan: app.board.planVisible() }),
    onArrow: (from, to) => act('addArrow', { from, to, color: $('markColor').value }),
    onArrowClick: cell => {
      const a = app.state.plan.arrows.slice().reverse().find(a => (isGM() || a.by === myPlayerId()) &&
        ((a.from[0] === cell[0] && a.from[1] === cell[1]) || (a.to[0] === cell[0] && a.to[1] === cell[1])));
      if (a) act('removeArrow', { id: a.id });
    },
    onObjectiveCell: (x, y) => {
      const o = app.state.objectives.find(o => o.x === x && o.y === y);
      if (o) gmAction('removeObjective', { id: o.id });
      else gmAction('addObjective', { type: $('objType').value, color: $('objColor').value, label: $('objLabel').value, x, y });
    },
  });
  if (!isGM()) { const t = myToken(); if (t) $('markColor').value = t.color; }
  if (app.mapData) app.board.setMap(app.mapData.data);
  else app.board.setMap(null);
  renderAll();
}

function renderAll() {
  const s = app.state;
  if (!s || $('table').hidden) return;
  app.board.render(s);
  renderSheetPane(s);

  $('codeText').textContent = isGM() ? s.code : (app.code || s.code);
  $('modeBadge').textContent = MODES[s.mode] || s.mode;
  $('planToggle').checked = app.board.planVisible();
  renderLayers(s);
  $('planToggle').disabled = s.mode === 'plan';
  $('modeBadge').dataset.mode = s.mode;
  document.querySelectorAll('[data-set-mode]').forEach(b => b.classList.toggle('on', b.dataset.setMode === s.mode));

  // Joueurs
  const players = Object.entries(s.players);
  $('playerList').innerHTML = players.length ? '' : '<li class="muted">Personne pour l\'instant. Donne le code ou le lien aux joueurs.</li>';
  players.forEach(([id, p]) => {
    const li = el('li', p.online ? 'online' : 'offline');
    li.innerHTML = '<span class="dot"></span><span class="pname"></span>' +
      (isGM() ? '<button type="button" class="mini" data-sheet>Fiche</button>' + (p.online ? '' : '<button type="button" class="mini danger" data-kick title="Retirer ce joueur, son pion et sa fiche">✕</button>') : '');
    li.querySelector('.dot').style.background = p.color;
    li.querySelector('.pname').textContent = p.name + (id === myPlayerId() ? ' (toi)' : '') + (p.online ? '' : ' · absent');
    if (isGM()) {
      li.querySelector('[data-sheet]').onclick = () => { app.sheetPid = id; document.querySelector('.tab[data-pane="paneSheet"]').click(); renderAll(); };
      const kick = li.querySelector('[data-kick]');
      if (kick) kick.onclick = () => { if (confirm(`Retirer ${p.name} de la partie ? Son pion et sa fiche seront supprimés.`)) gmAction('removePlayer', { playerId: id }); };
    }
    $('playerList').append(li);
  });

  // Grille (MJ) : on ne touche pas au champ en cours de saisie
  const g = s.grid;
  setField('gridSize', Math.round(g.size * 10) / 10);
  setField('gridSizeRange', g.size);
  setField('gridOx', Math.round(g.ox));
  setField('gridOy', Math.round(g.oy));
  $('gridOx').max = $('gridOy').max = Math.ceil(g.size);
  setField('gridOpacity', g.opacity);
  setField('gridColor', g.color);
  $('gridShow').checked = g.show;
  $('gridInfo').textContent = `${gridCols(s)} × ${gridRows(s)} cases, soit environ ${gridCols(s)} m × ${gridRows(s)} m` + (s.map ? '' : ' (surface vide, importe une carte)');

  // Pions (MJ)
  if (isGM()) renderTokenList(s);

  // Objectifs
  $('objList').innerHTML = s.objectives.length ? '' : '<li class="muted">Aucun objectif pour l\'instant.</li>';
  s.objectives.forEach(o => {
    const t = OBJECTIVE_TYPES[o.type] || { icon: '?' };
    const li = el('li', o.done ? 'done' : '');
    li.innerHTML = '<span class="obj-icon"></span><span class="pname"></span>' +
      (isGM() ? '<label class="inline"><input type="checkbox" data-done> atteint</label><button type="button" class="mini" data-focus>Voir</button><button type="button" class="mini danger" data-del>✕</button>'
              : '<span class="obj-state"></span><button type="button" class="mini" data-focus>Voir</button>');
    li.querySelector('.obj-icon').textContent = t.icon;
    li.querySelector('.obj-icon').style.borderColor = o.color;
    li.querySelector('.pname').textContent = o.label;
    li.querySelector('[data-focus]').onclick = () => app.board.focusCell(o.x, o.y);
    if (isGM()) {
      li.querySelector('[data-done]').checked = o.done;
      li.querySelector('[data-done]').onchange = e => gmAction('setObjectiveDone', { id: o.id, done: e.target.checked });
      li.querySelector('[data-del]').onclick = () => gmAction('removeObjective', { id: o.id });
    } else {
      li.querySelector('.obj-state').textContent = o.done ? '✓ atteint' : '';
    }
    $('objList').append(li);
  });

  // Mon pion (joueur)
  const mine = myToken();
  if (mine) { setField('myName', mine.name); setField('myColor', mine.color); }

  // Journal
  const log = $('logList');
  log.innerHTML = '';
  s.log.slice(-60).reverse().forEach(e => {
    const li = el('li', 'log-' + e.kind);
    const time = new Date(e.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    li.innerHTML = '<time></time><span></span>';
    li.querySelector('time').textContent = time;
    li.querySelector('span').textContent = e.text;
    log.append(li);
  });

  renderDice(s);
}

/* MJ : liste des pions, avec type et joueur qui contrôle. */
function ownerOptions(s, withNone) {
  return (withNone ? '<option value="">— personne (MJ) —</option>' : '') +
    Object.entries(s.players).map(([id, p]) => `<option value="${id}">${escapeHtml(p.name)}</option>`).join('');
}
function kindOptions() { return Object.entries(TOKEN_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join(''); }
function escapeHtml(v) { return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function renderTokenList(s) {
  const list = $('tokenList');
  if (list.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return; // liste ouverte : on attend
  list.innerHTML = '';
  s.tokens.forEach(t => {
    const li = el('li', 'token-row');
    li.innerHTML = '<span class="dot"></span><span class="pname"></span><span class="kind-tag"></span><button type="button" class="mini" data-focus>Voir</button><button type="button" class="mini danger" data-del>✕</button>' +
      '<div class="tk-selects"><select data-kind aria-label="Type">' + kindOptions() + '</select><select data-owner aria-label="Contrôlé par">' + ownerOptions(s, true) + '</select></div>';
    li.querySelector('.dot').style.background = t.color;
    li.querySelector('.pname').textContent = t.name;
    li.querySelector('.kind-tag').textContent = TOKEN_KINDS[tokenKind(t)].short;
    li.querySelector('[data-kind]').value = tokenKind(t);
    li.querySelector('[data-owner]').value = t.owner || '';
    li.querySelector('[data-kind]').onchange = e => {
      const kind = e.target.value;
      if (kind === 'pj' && !t.owner) { alert('Choisis d\'abord le joueur qui contrôle ce pion.'); e.target.value = tokenKind(t); return; }
      gmAction('setToken', { id: t.id, kind });
    };
    li.querySelector('[data-owner]').onchange = e => {
      const owner = e.target.value || null;
      gmAction('setToken', { id: t.id, owner, kind: !owner && tokenKind(t) === 'pj' ? 'pnj' : tokenKind(t) });
    };
    li.querySelector('[data-focus]').onclick = () => app.board.focusToken(t.id);
    li.querySelector('[data-del]').onclick = () => gmAction('removeToken', { id: t.id });
    list.append(li);
  });
  const keep = $('npcOwner').value;
  $('npcOwner').innerHTML = ownerOptions(s, true);
  $('npcOwner').value = s.players[keep] ? keep : '';
}

/* ══════════ Sauvegarde de la partie (MJ) ══════════ */

function saveGameFile() {
  const data = { _type: 'gloree-table', _version: 1, _savedAt: new Date().toISOString(), state: app.state, map: app.mapData };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  const day = new Date().toISOString().slice(0, 10);
  a.href = URL.createObjectURL(blob);
  a.download = `gloree_partie_${app.state.code}_${day}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash($('btnSaveGame'), 'Sauvegardée ✓');
}

async function loadGameFile(file) {
  let data = null;
  try { data = JSON.parse(await file.text()); } catch (e) { /* rien */ }
  const st = data && data._type === 'gloree-table' && data.state;
  if (!st || typeof st !== 'object' || !st.code || !Array.isArray(st.tokens) || typeof st.players !== 'object') {
    homeError('Ce fichier n\'est pas une sauvegarde de partie.');
    return;
  }
  const cur = Store.loadHost();
  if (cur && cur.code && !confirm(`Remplacer la partie ${cur.code} enregistrée sur ce navigateur par celle du fichier (${st.code}) ?`)) return;
  const map = data.map && typeof data.map.data === 'string' && /^data:image\//.test(data.map.data) ? data.map : null;
  if (map && st.map) await Store.saveMap({ id: map.id, data: map.data }).catch(() => {});
  else st.map = null;
  Store.saveHost(st);
  startHost(true);
}

/* Retour à l'accueil. La partie du MJ reste enregistrée : « Reprendre la partie ». */
function backToMenu() {
  const msg = isGM()
    ? 'Revenir à l\'accueil ? La partie sera fermée pour les joueurs jusqu\'à ce que tu la reprennes. Elle reste enregistrée sur ce navigateur.'
    : 'Quitter la partie et revenir à l\'accueil ? Tu pourras revenir avec le même code.';
  if (!confirm(msg)) return;
  if (isGM()) { Store.saveHost(app.state); if (app.host) app.host.close(); }
  else if (app.conn) app.conn.close();
  const params = new URLSearchParams(location.search);
  params.delete('code');
  const q = params.toString();
  location.href = location.pathname + (q ? '?' + q : '');
}

function setField(id, v) { const n = $(id); if (n && document.activeElement !== n) n.value = v; }

/* ══════════ Branchements ══════════ */

function bind() {
  const params = new URLSearchParams(location.search);
  const saved = Store.loadHost();
  if (saved && saved.code) {
    $('btnResume').hidden = false;
    $('btnResume').textContent = `Reprendre la partie ${saved.code}`;
  }
  const p = Store.loadPlayer();
  if (p.name) $('joinName').value = p.name;
  if (params.get('code')) {
    $('joinCode').value = normCode(params.get('code'));
    $('cardJoin').classList.add('highlight');
    (p.name ? $('btnJoin') : $('joinName')).focus();
  }

  $('btnCreate').onclick = () => {
    if (saved && saved.code) Store.clearHost();
    startHost(false);
  };
  $('btnResume').onclick = () => startHost(true);
  $('loadGameFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadGameFile(f); };
  $('btnSaveGame').onclick = saveGameFile;
  $('btnMenu').onclick = backToMenu;
  $('btnJoin').onclick = startJoin;
  $('joinForm').onsubmit = e => { e.preventDefault(); startJoin(); };
  $('joinCode').oninput = e => { e.target.value = normCode(e.target.value); };

  $('btnCopyLink').onclick = () => {
    const link = linkFor(app.state.code);
    navigator.clipboard.writeText(link).then(() => flash($('btnCopyLink'), 'Lien copié ✓'), () => flash($('btnCopyLink'), link));
  };

  $('zoomIn').onclick = () => app.board.zoomCenter(1.25);
  $('zoomOut').onclick = () => app.board.zoomCenter(0.8);
  $('zoomFit').onclick = () => app.board.fit();
  $('focusMine').onclick = () => { const t = myToken(); if (t) app.board.focusToken(t.id); };

  // Onglets du panneau
  document.querySelectorAll('.tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t === tab));
      document.querySelectorAll('.pane').forEach(p => { p.hidden = p.id !== tab.dataset.pane; });
    };
  });

  // MJ : carte et grille
  $('mapFile').onchange = e => { importMap(e.target.files[0]); e.target.value = ''; };
  $('gridSize').onchange = e => gmAction('setGrid', { size: e.target.value });
  $('gridSizeRange').oninput = e => gmAction('setGrid', { size: e.target.value });
  $('gridOx').oninput = e => gmAction('setGrid', { ox: e.target.value });
  $('gridOy').oninput = e => gmAction('setGrid', { oy: e.target.value });
  $('gridShow').onchange = e => gmAction('setGrid', { show: e.target.checked });
  $('gridOpacity').oninput = e => gmAction('setGrid', { opacity: e.target.value });
  $('gridColor').oninput = e => gmAction('setGrid', { color: e.target.value });

  $('btnCalib').onclick = () => {
    stopAlign();
    $('calibBox').hidden = false;
    $('calibForm').hidden = true;
    $('calibHint').textContent = 'Zoome sur la carte. Clique un coin de dalle ou un bord de porte, puis un second point sur la même ligne, le plus loin possible (un long mur est plus précis qu\'une porte).';
    app.board.startCalibration((a, b) => {
      app.calibPts = [a, b];
      $('calibHint').textContent = `Écart mesuré : ${Math.round(Math.hypot(b.x - a.x, b.y - a.y))} px. Combien de cases (mètres) entre les deux points ?`;
      $('calibForm').hidden = false;
      $('calibMeters').focus();
      $('calibMeters').select();
    });
  };
  $('calibCancel').onclick = endCalib;
  $('calibForm').onsubmit = e => {
    e.preventDefault();
    const [a, b] = app.calibPts || [];
    const m = parseFloat(String($('calibMeters').value).replace(',', '.'));
    if (!a || !(m > 0)) return;
    const size = Math.hypot(b.x - a.x, b.y - a.y) / m;
    // Le premier point cliqué devient un coin de case.
    gmAction('setGrid', { size, ox: a.x, oy: a.y });
    endCalib();
    startAlign();   // finition à la main
  };

  // Cadrage à la main
  $('btnAlign').onclick = () => (app.board.aligning ? stopAlign() : startAlign());
  $('alignDone').onclick = stopAlign;
  const resize = d => { const c = app.board.viewCenter(); gmAction('setGrid', app.board.gridResizedAt(app.state.grid.size + d, c.x, c.y)); };
  $('alignSmaller').onclick = () => resize(-0.2);
  $('alignBigger').onclick = () => resize(0.2);
  document.addEventListener('keydown', e => {
    if (!app.board || !app.board.aligning || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const g = app.state.grid, step = e.shiftKey ? 5 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) gmAction('setGrid', { ox: g.ox + moves[e.key][0], oy: g.oy + moves[e.key][1] });
    else if (e.key === '+' || e.key === '=') resize(0.1);
    else if (e.key === '-') resize(-0.1);
    else if (e.key === 'Escape' || e.key === 'Enter') stopAlign();
    else return;
    e.preventDefault();
  });

  // Outils du plateau
  document.querySelectorAll('[data-tool]').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b));
      app.board.setTool(b.dataset.tool);
      if (b.dataset.tool === 'arrow' && !app.board.planVisible()) { app.board.showPlan = true; renderAll(); }
      $('toolHint').textContent = TOOL_HINTS[b.dataset.tool] || '';
    };
  });
  $('btnBlockAll').onclick = () => gmAction('setBlocked', { all: 'block' });
  $('btnOpenAll').onclick = () => gmAction('setBlocked', { all: 'open' });
  $('btnClearMarks').onclick = () => gmAction('clearMarks', { layer: 'table' });
  $('btnClearPlan').onclick = () => gmAction('clearMarks', { layer: 'plan' });

  // Édition des calques
  $('btnUndo').onclick = () => undoRedo(-1);
  $('btnRedo').onclick = () => undoRedo(1);
  document.querySelectorAll('[data-layer-show]').forEach(c => {
    c.onchange = () => {
      if (c.dataset.layerShow === 'plan') app.board.showPlan = c.checked;
      else app.board.setLayerVisible(c.dataset.layerShow, c.checked);
      renderAll();
    };
  });
  document.querySelectorAll('[data-layer-clear]').forEach(b => {
    b.onclick = () => {
      const l = b.dataset.layerClear;
      if (l === 'all' && !confirm('Effacer marqueurs, calque, objectifs et cases grises ? (Retour arrière possible)')) return;
      gmAction('clearLayer', { layer: l });
    };
  });
  document.addEventListener('keydown', e => {
    if (!isGM() || !app.state || $('table').hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) undoRedo(-1);
    else if (k === 'y' || (k === 'z' && e.shiftKey)) undoRedo(1);
    else return;
    e.preventDefault();
  });
  $('planToggle').onchange = e => { app.board.showPlan = e.target.checked; app.board.renderCells(); };
  $('objType').innerHTML = Object.entries(OBJECTIVE_TYPES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.label}</option>`).join('');

  // MJ : pions et mode
  $('npcKind').innerHTML = kindOptions();
  $('npcKind').value = 'pnj';
  $('npcForm').onsubmit = e => {
    e.preventDefault();
    const owner = $('npcOwner').value || null;
    if ($('npcKind').value === 'pj' && !owner) { alert('Un personnage joueur doit être contrôlé par un joueur.'); return; }
    gmAction('addToken', { name: $('npcName').value, color: $('npcColor').value, kind: $('npcKind').value, owner });
    $('npcName').value = '';
  };
  document.querySelectorAll('[data-set-mode]').forEach(b => { b.onclick = () => gmAction('setMode', { mode: b.dataset.setMode }); });

  // Joueur : mon pion
  $('myName').onchange = e => { const t = myToken(); if (t) act('renameToken', { id: t.id, name: e.target.value }); };
  $('myColor').onchange = e => { const t = myToken(); if (t) act('colorToken', { id: t.id, color: e.target.value }); };

  bindDice();

  window.addEventListener('resize', () => { if (app.board) app.board.applyView(); });
  window.addEventListener('beforeunload', () => { if (app.conn) app.conn.close(); });
}

const TOOL_HINTS = {
  move: '',
  mark: 'Clic sur une case : marqueur de couleur. Clic près d\'une ligne : trait sur la ligne. Re-clic : retire.',
  block: 'Clic ou glisser : grise ou rouvre les cases. Les joueurs ne peuvent pas entrer sur une case grise.',
  arrow: 'Glisse d\'une case à une autre pour tracer une flèche sur le calque. Clic sur une case : retire ta flèche qui y passe.',
  ping: 'Clic sur la carte : un signal apparaît chez tout le monde. Astuce : un double-clic fait aussi un ping avec n\'importe quel outil.',
  objective: 'Clic sur une case : pose l\'objectif choisi dans le panneau. Clic sur un objectif : le retire.',
  erase: 'Clic ou glisser : efface marqueurs, flèches du calque (s\'il est affiché) et objectifs (MJ). Les joueurs n\'effacent que ce qu\'ils ont posé.',
};

function renderLayers(s) {
  const counts = {
    marks: Object.keys(s.marks).length,
    plan: Object.keys(s.plan.marks).length + s.plan.arrows.length,
    objectives: s.objectives.length,
    blocked: s.blocked.length,
    tokens: s.tokens.length,
  };
  Object.entries(counts).forEach(([k, n]) => { const c = document.querySelector(`[data-layer-count="${k}"]`); if (c) c.textContent = n; });
  document.querySelectorAll('[data-layer-show]').forEach(c => {
    const l = c.dataset.layerShow;
    c.checked = l === 'plan' ? app.board.planVisible() : app.board.layerVisible(l);
    c.disabled = l === 'plan' && s.mode === 'plan';
  });
  $('btnUndo').disabled = !app.history.undo.length;
  $('btnRedo').disabled = !app.history.redo.length;
}

function startAlign() {
  endCalib();
  app.board.startAlign();
  $('alignBox').hidden = false;
  $('btnAlign').classList.add('on');
  if (!app.state.grid.show) gmAction('setGrid', { show: true });
}
function stopAlign() {
  app.board.stopAlign();
  $('alignBox').hidden = true;
  $('btnAlign').classList.remove('on');
}

function endCalib() {
  app.calibPts = null;
  $('calibBox').hidden = true;
  app.board.cancelCalibration();
}

function flash(btn, text) {
  const old = btn.dataset.label || btn.textContent;
  btn.dataset.label = old;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = old; }, 1800);
}

bind();
