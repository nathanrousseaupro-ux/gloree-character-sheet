/* ═══════════════════════════════════════════════════════
   Onglet « Fiche ».
   Joueur : sa fiche. MJ : vue d'ensemble de tous les
   personnages et fiche du personnage choisi, modifiable.
   ═══════════════════════════════════════════════════════ */

const DRAFT_KEY = 'gloree_fiche_en_cours'; // brouillon du créateur de fiche (même site)

/* Fiche affichée : la sienne pour un joueur, celle choisie pour le MJ. */
function sheetPid() {
  if (!isGM()) return myPlayerId();
  const ids = Object.keys(app.state.players);
  if (!ids.includes(app.sheetPid)) app.sheetPid = ids[0] || null;
  return app.sheetPid;
}

function editSheet(field, value, extra) {
  act('editSheet', Object.assign({ playerId: sheetPid(), field, value }, extra || {}));
}

function loadSheetSave(save, label) {
  const sheet = sheetFromGloree(save);
  if (!sheet || (!sheet.name && STAT_KEYS.every(k => sheet.stats[k] === null))) {
    alert('Ce fichier ne ressemble pas à une fiche Glorée.');
    return;
  }
  const cur = app.state.sheets[sheetPid()];
  if (cur && cur.source === 'gloree' && !confirm(`Remplacer la fiche actuelle (${cur.name}) par ${sheet.name} ${label} ?`)) return;
  act('setSheet', { playerId: sheetPid(), sheet });
}

function bindSheetPane() {
  $('shStats').innerHTML = STAT_KEYS.map(k =>
    `<label>${k}<input type="number" min="1" max="20" data-stat="${k}"><small data-save="${k}"></small></label>`).join('');
  $('shWounds').innerHTML = WOUND_LABELS.map(w =>
    `<label class="inline"><input type="checkbox" data-wound="${w}"> ${w}</label>`).join('');
  $('shSkills').innerHTML = SKILLS.map(sk =>
    `<li data-skill="${sk.name}"><input type="checkbox" aria-label="Bonus"><span class="pname">${sk.name}</span><span class="muted">${sk.keys.join('/')}</span><span class="score"></span></li>`).join('');

  $('shName').onchange = e => editSheet('name', e.target.value);
  $('shRace').onchange = e => editSheet('race', e.target.value);
  $('shClasse').onchange = e => editSheet('classe', e.target.value);
  $('shHp').onchange = e => editSheet('hp', e.target.value);
  $('shHpMax').onchange = e => editSheet('hpMax', e.target.value);
  $('shMental').onchange = e => editSheet('mental', e.target.value);
  $('shMalus').onchange = e => editSheet('malus', e.target.checked ? 1 : 0);
  $('shNotes').onchange = e => editSheet('notes', e.target.value);
  document.querySelectorAll('[data-hp]').forEach(b => {
    b.onclick = () => {
      const sh = app.state.sheets[sheetPid()];
      if (!sh) return;
      const base = sh.hp === null ? (sh.hpMax || 0) : sh.hp;
      editSheet('hp', base + Number(b.dataset.hp));
    };
  });
  $('shStats').onchange = e => { const k = e.target.dataset.stat; if (k) editSheet('stats.' + k, e.target.value); };
  $('shWounds').onchange = e => { const w = e.target.dataset.wound; if (w) editSheet('wounds', w, { on: e.target.checked }); };
  $('shSkills').onchange = e => {
    const li = e.target.closest('[data-skill]');
    if (li) editSheet('bonus', li.dataset.skill, { on: e.target.checked });
  };

  $('btnSheetDraft').onclick = () => {
    let save = null;
    try { save = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { /* rien */ }
    if (!save) { alert('Aucune fiche trouvée dans le créateur sur ce navigateur. Ouvre-la dans le créateur, ou importe ton fichier .json.'); return; }
    loadSheetSave(save, 'du créateur');
  };
  $('sheetFile').onchange = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    f.text().then(txt => {
      let save = null;
      try { save = JSON.parse(txt); } catch (err) { /* rien */ }
      if (!save) { alert('Fichier illisible.'); return; }
      loadSheetSave(save, 'du fichier');
    });
  };
}

function renderSheetPane(s) {
  const pid = sheetPid();
  const sh = pid ? s.sheets[pid] : null;

  // MJ : vue d'ensemble
  if (isGM()) {
    const body = $('sheetOverview');
    body.innerHTML = '';
    Object.entries(s.players).forEach(([id, p]) => {
      const x = s.sheets[id] || emptySheet(p.name);
      const tr = document.createElement('tr');
      tr.dataset.pid = id;
      tr.className = (id === pid ? 'on ' : '') + (p.online ? '' : 'offline');
      const low = x.hpMax && x.hp !== null && x.hp <= x.hpMax / 4;
      tr.innerHTML = '<td></td><td></td><td></td><td></td>';
      tr.cells[0].textContent = x.name + (p.online ? '' : ' · absent');
      tr.cells[1].textContent = x.hp === null ? '—' : `${x.hp}/${x.hpMax ?? '?'}`;
      if (low) tr.cells[1].className = 'low';
      tr.cells[2].textContent = x.mental + '%';
      tr.cells[3].textContent = x.wounds.length || '';
      tr.onclick = () => { app.sheetPid = id; renderAll(); };
      body.append(tr);
    });
    if (!body.children.length) body.innerHTML = '<tr><td colspan="4" class="muted">Personne pour l\'instant.</td></tr>';
  }

  $('sheetBox').hidden = !sh;
  $('sheetEmpty').hidden = !!sh || !isGM();
  if (!sh) return;

  // On change de fiche : on vide les champs pour ne pas garder une saisie de l'autre fiche
  if (app.sheetShown !== pid) {
    app.sheetShown = pid;
    if (document.activeElement && $('sheetBox').contains(document.activeElement)) document.activeElement.blur();
  }

  $('sheetTitle').textContent = isGM() ? `Fiche : ${sh.name}` : 'Ma fiche';
  $('sheetSource').textContent = sh.source === 'gloree'
    ? 'Fiche reprise du créateur Glorée.'
    : 'Fiche simple. Charge ta fiche Glorée pour remplir les stats d\'un coup, ou remplis à la main.';
  setField('shName', sh.name);
  setField('shRace', sh.race);
  setField('shClasse', sh.classe);
  setField('shHp', sh.hp ?? '');
  setField('shHpMax', sh.hpMax ?? '');
  setField('shMental', sh.mental);
  setField('shNotes', sh.notes);
  $('shMalus').checked = !!sh.malus;

  const bar = $('shHpBar');
  const ratio = sh.hpMax ? Math.max(0, Math.min(1, (sh.hp ?? sh.hpMax) / sh.hpMax)) : 0;
  bar.style.width = (ratio * 100) + '%';
  bar.className = ratio <= 0.25 ? 'low' : ratio <= 0.5 ? 'mid' : '';

  const tier = mentalTier(sh.mental);
  $('shMentalTier').textContent = `${tier.label} (${tier.mod > 0 ? '+' : ''}${tier.mod})`;
  $('shMentalTier').dataset.mod = tier.mod;

  const saves = sheetSaves(sh);
  STAT_KEYS.forEach(k => {
    const inp = document.querySelector(`[data-stat="${k}"]`);
    if (document.activeElement !== inp) inp.value = sh.stats[k] ?? '';
    const v = saves[k];
    document.querySelector(`[data-save="${k}"]`).textContent = v === null ? '' : `(${v >= 0 ? '+' : ''}${v})`;
  });
  WOUND_LABELS.forEach(w => { document.querySelector(`[data-wound="${w}"]`).checked = sh.wounds.includes(w); });
  sheetSkills(sh).forEach(sk => {
    const li = document.querySelector(`[data-skill="${sk.name}"]`);
    li.classList.toggle('bonus', sk.hasBonus);
    li.querySelector('input').checked = sk.hasBonus;
    li.querySelector('.score').textContent = sk.score === null ? '—' : (sk.score >= 0 ? '+' : '') + sk.score;
  });
}

bindSheetPane();
