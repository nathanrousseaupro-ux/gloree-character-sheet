/* ═══════════════════════════════════════════════════════
   Jets de dés à la table.
   Le joueur choisit un jet dans une liste (compétence, Save,
   jet libre), le dé, le nombre de dés et le modificateur, puis
   lance. Le tirage est fait chez le MJ (action « roll »), qui
   l'inscrit au journal : toute la table voit le même résultat.
   Le site ne juge pas : il donne le total et des repères
   (20 ou 1 naturel), le MJ décide de la réussite.
   ═══════════════════════════════════════════════════════ */

const DICE_FACES = [4, 6, 8, 10, 12, 20, 100];
const DICE_MAX_COUNT = 10;

/* Règles Glorée utiles aux jets, reprises de assets/js/main.js.
   Préfixées pour ne pas croiser celles de la fiche à la table. */
const DICE_STATS = { FOR: 'Force', DEX: 'Dextérité', CON: 'Constitution', INT: 'Intelligence', SAG: 'Sagesse', CHA: 'Charisme' };
const DICE_SAVE_TABLE = [null, -5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
const DICE_MENTAL_TIERS = [{ min: 90, mod: 1 }, { min: 41, mod: 0 }, { min: 10, mod: -1 }, { min: 0, mod: -2 }];
const DICE_SKILLS = [
  ['Endurance', 'CON', 'DEX'], ['Athlétisme', 'FOR'], ['Puissance', 'FOR'], ['Acrobaties', 'DEX'],
  ['Discrétion', 'DEX'], ['Manipulation & Escamotage', 'DEX'], ['Intimidation', 'CHA'], ['Persuasion', 'CHA'],
  ['Représentation', 'CHA'], ['Tromperie', 'CHA', 'INT'], ['Investigation', 'INT'], ['Histoire & Connaissances', 'INT'],
  ['Nature', 'INT'], ['Religion', 'INT'], ['Énergies', 'INT', 'SAG'], ['Intuition', 'INT', 'SAG'],
  ['Médecine', 'SAG'], ['Perception', 'SAG'], ['Survivaliste', 'INT', 'SAG'], ['Dressage', 'SAG', 'CHA'],
].map(([name, ...keys]) => ({ name, keys }));

const DICE_DRAFT_KEY = 'gloree_fiche_en_cours';   // brouillon du créateur de fiche (même site)
const DICE_SHEET_KEY = 'gloree_table_fiche_des';  // fiche .json chargée depuis l'onglet Dés

/* ══════════ Action « roll » (exécutée chez le MJ) ══════════ */

function rollDie(faces) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return 1 + (buf[0] % faces);
}

ACTIONS.roll = function (s, by, p) {
  const faces = Number(p.faces);
  if (!DICE_FACES.includes(faces)) return false;
  const count = clampInt(p.count, 1, DICE_MAX_COUNT);
  const mod = clampInt(p.mod, -50, 50);
  const label = cleanText(p.label, 60) || 'Jet libre';
  let who = 'MJ', color = '#ffffff';
  if (by.isGM) {
    const t = p.tokenId && s.tokens.find(t => t.id === p.tokenId);
    if (t) { who = t.name; color = t.color; }
  } else {
    const t = s.tokens.find(t => t.owner === by.playerId);
    const pl = s.players[by.playerId];
    who = t ? t.name : pl ? pl.name : 'Joueur';
    color = t ? t.color : pl ? pl.color : '#c9a84c';
  }
  const rolls = Array.from({ length: count }, () => rollDie(faces));
  const malus = p.malus ? rollDie(4) : 0;
  const total = rolls.reduce((a, b) => a + b, 0) + mod - malus;
  let mark = '';
  if (faces === 20 && count === 1) mark = rolls[0] === 20 ? 'max' : rolls[0] === 1 ? 'min' : '';
  // Jet caché : seuls le MJ et l'auteur du jet le reçoivent (filtré dans stateFor).
  const hidden = !!p.hidden;
  const data = { id: uid('r'), who, color, label, faces, count, rolls, mod, malus, total, mark, hidden, by: by.isGM ? 'mj' : by.playerId };
  addLog(s, 'roll', `${hidden ? '🔒' : '🎲'} ${who} · ${label} : ${diceFormula(data)} = ${total}`, data);
  return true;
};

function fmtMod(v) { return v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : ''; }

function diceFormula(r) {
  let txt = `${r.count > 1 ? r.count : ''}d${r.faces} (${r.rolls.join(' + ')})`;
  if (r.mod) txt += ' ' + fmtMod(r.mod).replace(/^([+−])/, '$1 ');
  if (r.malus) txt += ` − ${r.malus} (d4 malus)`;
  return txt;
}

/* ══════════ Modificateurs depuis la fiche ══════════ */

function diceSave(v) {
  if (v == null || !Number.isFinite(Number(v))) return null;
  return DICE_SAVE_TABLE[Math.max(1, Math.min(20, Math.round(v)))];
}
function diceMentalMod(m) {
  m = Number(m);
  if (!Number.isFinite(m)) return 0;
  return (DICE_MENTAL_TIERS.find(t => m >= t.min) || DICE_MENTAL_TIERS[DICE_MENTAL_TIERS.length - 1]).mod;
}

/* Fiche au format du créateur (.json ou brouillon) -> { name, saves, skills, malus } */
function modsFromCreatorSave(f) {
  if (!f || typeof f !== 'object') return null;
  const stats = {};
  Object.keys(DICE_STATS).forEach(k => { stats[k] = null; });
  if ((f._version || 1) >= 3 && Array.isArray(f.dice)) {
    f.dice.forEach(d => { if (d && d.stat in stats) stats[d.stat] = Number(d.v); });
  } else {
    Object.keys(stats).forEach(k => { if (f['stat' + k] != null) stats[k] = Number(f['stat' + k]); });
  }
  return modsFromStats(cleanText(f.charName, 40), stats, f.bonusSkills, f.mental, f.malusDice);
}

function modsFromStats(name, stats, bonusList, mental, malus) {
  const mm = diceMentalMod(mental == null ? 70 : mental);
  const bonus = new Set((Array.isArray(bonusList) ? bonusList : []).map(b => typeof b === 'number' ? (DICE_SKILLS[b] || {}).name : b));
  const saves = {}, skills = {};
  Object.keys(DICE_STATS).forEach(k => { const v = diceSave(stats[k]); saves[k] = v == null ? null : v + mm; });
  DICE_SKILLS.forEach(sk => {
    const vals = sk.keys.map(k => stats[k]);
    if (vals.some(v => v == null || !Number.isFinite(v))) { skills[sk.name] = null; return; }
    const base = diceSave(vals.length === 1 ? vals[0] : Math.floor((vals[0] + vals[1]) / 2));
    skills[sk.name] = base + (bonus.has(sk.name) ? 2 : 0) + mm;
  });
  return { name, saves, skills, malus: Number(malus) > 0 };
}

/* Fiche posée à la table (fil « Fiche à la table ») : on passe par ses fonctions si elles existent. */
function modsFromTableSheet(sheet) {
  if (!sheet || typeof sheet !== 'object') return null;
  // Une fiche vide (créée à l'arrivée du joueur) ne sert pas : on passe à la source suivante.
  if (!sheet.stats || !Object.values(sheet.stats).some(v => v != null)) return null;
  const pick = (res, keyField) => {
    const out = {};
    if (Array.isArray(res)) res.forEach(x => { if (x && x[keyField] != null) out[x[keyField]] = numOrNull(x.total ?? x.score ?? x.value ?? x.save); });
    else if (res && typeof res === 'object') Object.entries(res).forEach(([k, v]) => { out[k] = typeof v === 'object' && v ? numOrNull(v.total ?? v.score ?? v.value ?? v.save) : numOrNull(v); });
    return out;
  };
  if (typeof sheetSkills === 'function' && typeof sheetSaves === 'function') {
    try {
      return { name: cleanText(sheet.name, 40), saves: pick(sheetSaves(sheet), 'key'), skills: pick(sheetSkills(sheet), 'name'), malus: Number(sheet.malus) > 0 };
    } catch (e) { console.warn('Fiche illisible pour les jets', e); }
  }
  if (sheet.stats) return modsFromStats(cleanText(sheet.name, 40), sheet.stats, sheet.bonus, sheet.mental, sheet.malus);
  return null;
}
function numOrNull(v) { v = Number(v); return Number.isFinite(v) ? v : null; }

function readJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }

/* Source des modificateurs, par ordre de préférence. */
function currentMods() {
  if (isGM()) return null;
  const s = app.state, me = myPlayerId();
  const atTable = s && s.sheets && me && s.sheets[me];
  if (atTable) { const m = modsFromTableSheet(atTable); if (m) return Object.assign(m, { source: 'fiche de la table' }); }
  const loaded = readJSON(DICE_SHEET_KEY);
  if (loaded) { const m = modsFromCreatorSave(loaded); if (m) return Object.assign(m, { source: 'fiche chargée' }); }
  const draft = readJSON(DICE_DRAFT_KEY);
  if (draft) { const m = modsFromCreatorSave(draft); if (m) return Object.assign(m, { source: 'créateur de fiche' }); }
  return null;
}

/* ══════════ Interface ══════════ */

const diceUI = { faces: 20, count: 1, lastSeen: null, toastTimer: null };

function buildRollChoices(mods) {
  const sel = $('rollChoice');
  const keep = sel.value;
  const opt = (value, text) => `<option value="${value}">${text}</option>`;
  const show = v => v == null ? '' : ` (${v >= 0 ? '+' : ''}${v})`;
  let html = opt('libre', 'Jet libre (dégâts, initiative…)');
  html += '<optgroup label="Compétences">' + DICE_SKILLS.map(sk =>
    opt('skill:' + sk.name, sk.name + show(mods && mods.skills[sk.name]))).join('') + '</optgroup>';
  html += '<optgroup label="Saves de stat">' + Object.entries(DICE_STATS).map(([k, l]) =>
    opt('save:' + k, `Save ${l}` + show(mods && mods.saves[k]))).join('') + '</optgroup>';
  sel.innerHTML = html;
  sel.value = [...sel.options].some(o => o.value === keep) ? keep : 'libre';
}

/* Le choix pré-remplit le dé et le modificateur, le joueur peut tout changer ensuite. */
function applyChoice() {
  const v = $('rollChoice').value;
  const mods = currentMods();
  $('rollLabelRow').hidden = v !== 'libre';
  if (v === 'libre') return;
  setDiceFaces(20);
  setDiceCount(1);
  let m = null;
  if (mods && v.startsWith('skill:')) m = mods.skills[v.slice(6)];
  if (mods && v.startsWith('save:')) m = mods.saves[v.slice(5)];
  $('rollMod').value = m == null ? 0 : m;
}

function choiceLabel() {
  const v = $('rollChoice').value;
  if (v.startsWith('skill:')) return v.slice(6);
  if (v.startsWith('save:')) return 'Save ' + (DICE_STATS[v.slice(5)] || v.slice(5));
  return cleanText($('rollLabel').value, 60) || 'Jet libre';
}

function setDiceFaces(f) {
  diceUI.faces = f;
  document.querySelectorAll('[data-faces]').forEach(b => b.classList.toggle('on', Number(b.dataset.faces) === f));
  updateRollPreview();
}
function setDiceCount(n) {
  diceUI.count = clampInt(n, 1, DICE_MAX_COUNT);
  $('rollCount').textContent = diceUI.count;
  updateRollPreview();
}
function updateRollPreview() {
  const mod = clampInt($('rollMod').value, -50, 50);
  $('rollPreview').textContent = `${diceUI.count > 1 ? diceUI.count : ''}d${diceUI.faces}${mod ? ' ' + fmtMod(mod) : ''}${$('rollMalus').checked ? ' − d4' : ''}`;
}

function doRoll() {
  const payload = {
    label: choiceLabel(),
    faces: diceUI.faces,
    count: diceUI.count,
    mod: clampInt($('rollMod').value, -50, 50),
    malus: $('rollMalus').checked,
    hidden: $('rollHidden').checked,
  };
  if (isGM()) {
    payload.tokenId = $('rollAs').value || null;
    gmAction('roll', payload);
  } else if (app.conn) {
    // Pas d'affichage anticipé : le tirage vient du MJ, pour que tout le monde voie le même.
    app.conn.send({ t: 'action', name: 'roll', payload });
  } else {
    flash($('btnRoll'), 'MJ injoignable');
    return;
  }
  const btn = $('btnRoll');
  btn.disabled = true;
  setTimeout(() => { btn.disabled = false; }, 700);
}

function loadSheetFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!modsFromCreatorSave(data)) throw new Error('format');
      delete data.photo; // inutile ici, et lourd
      localStorage.setItem(DICE_SHEET_KEY, JSON.stringify(data));
      renderDice(app.state);
      applyChoice();
      updateRollPreview();
    } catch (e) {
      $('diceSheetSource').textContent = 'Ce fichier n\'est pas une fiche Glorée (.json).';
    }
  };
  r.readAsText(file);
}

function rollEntries(s) { return (s.log || []).filter(e => e.kind === 'roll' && e.data && Array.isArray(e.data.rolls)); }

function renderDice(s) {
  if (!s || !$('paneDice')) return;
  const mods = currentMods();
  if (!isGM()) {
    $('diceSheetSource').textContent = mods
      ? `Modificateurs tirés de ${mods.name ? '« ' + mods.name + ' », ' : ''}${mods.source}.`
      : 'Aucune fiche trouvée : saisis le modificateur toi-même, ou charge ta fiche (.json).';
    $('diceSheetFile').parentNode.hidden = !!(mods && mods.source === 'fiche de la table');
    if (mods && mods.malus && !diceUI.malusInit) { $('rollMalus').checked = true; diceUI.malusInit = true; updateRollPreview(); }
  } else {
    const sel = $('rollAs'), keep = sel.value;
    sel.innerHTML = '<option value="">MJ</option>' + s.tokens.map(t => `<option value="${t.id}"></option>`).join('');
    s.tokens.forEach((t, i) => { sel.options[i + 1].textContent = t.name + (t.owner ? '' : ' (PNJ)'); });
    sel.value = [...sel.options].some(o => o.value === keep) ? keep : '';
  }
  if (document.activeElement !== $('rollChoice')) buildRollChoices(mods);

  // Historique : les jets les plus récents en haut.
  const list = $('rollList');
  const rolls = rollEntries(s);
  list.innerHTML = rolls.length ? '' : '<li class="muted">Aucun jet pour l\'instant.</li>';
  rolls.slice(-40).reverse().forEach((e, i) => list.append(rollItem(e, i === 0)));

  // Bandeau sur le plateau pour chaque nouveau jet (pas au premier affichage).
  const last = rolls[rolls.length - 1];
  const lastId = last ? last.data.id : '';
  if (diceUI.lastSeen !== null && lastId && lastId !== diceUI.lastSeen) showRollToast(last);
  diceUI.lastSeen = lastId;
}

function rollItem(e, latest) {
  const r = e.data;
  const li = el('li', 'roll' + (latest ? ' latest' : '') + (r.mark ? ' mark-' + r.mark : '') + (r.hidden ? ' hidden-roll' : ''));
  li.style.setProperty('--who', /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#c9a84c');
  li.innerHTML = '<div class="roll-total"></div><div class="roll-body"><div class="roll-head"><b></b> <span></span></div><div class="roll-detail"></div></div><time></time>';
  li.querySelector('.roll-total').textContent = r.total;
  li.querySelector('b').textContent = r.who;
  li.querySelector('.roll-head span').textContent = r.label + (r.hidden ? (isGM() || r.by === myPlayerId() ? ' · 🔒 caché' : '') : '');
  li.querySelector('.roll-detail').textContent = diceFormula(r) + (r.mark === 'max' ? ' · 20 naturel' : r.mark === 'min' ? ' · 1 naturel' : '');
  li.querySelector('time').textContent = new Date(e.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return li;
}

function showRollToast(e) {
  const box = $('rollToast');
  box.innerHTML = '';
  box.append(rollItem(e, true));
  box.hidden = false;
  box.classList.remove('show');
  void box.offsetWidth;
  box.classList.add('show');
  clearTimeout(diceUI.toastTimer);
  diceUI.toastTimer = setTimeout(() => { box.hidden = true; }, 6000);
}

function bindDice() {
  $('diceFaces').innerHTML = DICE_FACES.map(f => `<button type="button" data-faces="${f}">d${f}</button>`).join('');
  document.querySelectorAll('[data-faces]').forEach(b => { b.onclick = () => setDiceFaces(Number(b.dataset.faces)); });
  $('rollMinus').onclick = () => setDiceCount(diceUI.count - 1);
  $('rollPlus').onclick = () => setDiceCount(diceUI.count + 1);
  $('rollMod').oninput = updateRollPreview;
  $('rollMalus').onchange = updateRollPreview;
  $('rollChoice').onchange = () => { applyChoice(); updateRollPreview(); };
  $('rollForm').onsubmit = e => { e.preventDefault(); doRoll(); };
  $('diceSheetFile').onchange = e => { loadSheetFile(e.target.files[0]); e.target.value = ''; };
  $('rollToast').onclick = () => { $('rollToast').hidden = true; };
  buildRollChoices(null);
  setDiceFaces(20);
  setDiceCount(1);
  // Une fiche modifiée dans le créateur (autre onglet) met à jour les modificateurs.
  window.addEventListener('storage', ev => { if (ev.key === DICE_DRAFT_KEY && app.state) renderDice(app.state); });
}
