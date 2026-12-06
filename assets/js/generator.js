/* ═══════════════════════════════════════════════════════
   GLORÉE — generator.js  v5
   Fiche imprimable en 3 pages
   ═══════════════════════════════════════════════════════ */
'use strict';

function generateSheet() {
  const missing = getMissing();
  const box = document.getElementById('genError');
  if (missing.length) {
    box.innerHTML = '';
    const t = document.createElement('strong');
    t.textContent = 'Fiche incomplète :';
    box.appendChild(t);
    const ul = document.createElement('ul');
    missing.forEach(m => { const li = document.createElement('li'); li.textContent = m; ul.appendChild(li); });
    box.appendChild(ul);
    box.style.display = 'block';
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  box.style.display = 'none';

  const d = getFormData();
  const win = window.open('', '_blank', 'width=1000,height=800');
  if (!win) { flashNotice('Autorisez les fenêtres pop-up pour générer la fiche.'); return; }
  win.document.open();
  win.document.write(buildSheetHTML(d));
  win.document.close();
}

/* ── helpers ── (fmt vient de main.js) */
const esc      = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const nl2br    = s => esc(s).replace(/\n/g, '<br>');
const orDash   = v => v || '—';
const scoreCol = v => v === null ? '#7a6030' : v > 0 ? '#3a8a55' : v < 0 ? '#993333' : '#7a6030';
const meters   = cm => `${(cm / 100).toFixed(2).replace('.', ',')} m`;

/* ══════════════════════════════════════════════════════ */
function buildSheetHTML(d) {
  const statKeys   = ['FOR', 'DEX', 'CON', 'INT', 'SAG', 'CHA'];
  const statLabels = { FOR: 'Force', DEX: 'Dextérité', CON: 'Constitution', INT: 'Intelligence', SAG: 'Sagesse', CHA: 'Charisme' };
  const today      = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const item       = ([k, v, wide]) => `<div class="idi${wide ? ' wide' : ''}"><span class="ik">${esc(k)}</span><span class="iv">${esc(v)}</span></div>`;

  /* PORTRAIT (validé en amont, échappé ici en plus) */
  const portrait = d.photo
    ? `<img src="${esc(d.photo)}" class="p-img" alt="Portrait">`
    : `<div class="p-empty">Portrait<br>non fourni</div>`;

  /* IDENTITÉ · CLASSES (grille 2 colonnes, Religion et Nation sur toute la largeur) */
  const idItems = [
    ['Nation',         [d.nationLabel, d.originDetail].filter(Boolean).join(', ') || '—', true],
    ['Religion',       orDash(d.religion) + (d.religionStatus ? ` (${d.religionStatus})` : ''), true],
    ...(d.ordre ? [['Ordre',  `Saint Ordre des Jumeaux · ${d.ordre}`, true]] : []),
    ['Race',           orDash(d.race)],
    ['Main',           d.hand + (d.ambiStatus ? ` · ${d.ambiStatus}` : '')],
    ['Âge',            d.age ? `${d.age} ans${d.ageCategory ? ' · ' + d.ageCategory : ''}` : '—'],
    ['Taille',         meters(d.heightCm)],
    ['Sexe',           orDash(d.sex)],
    ['Classe sociale', orDash(d.socialClass)],
    ['Métier',         orDash(d.job)],
    ['Alignement',     orDash(d.alignment)],
    ['Classe',         orDash(d.class1)],
    ...(d.class2 ? [['Classe 2', d.class2]] : []),
  ].map(item).join('');

  /* STATS */
  const statCells = statKeys.map(k => `
    <td class="sc">
      <div class="sc-k">${k}</div>
      <div class="sc-s">${statLabels[k]}</div>
      <div class="sc-v">${d.stats[k] ?? '—'}</div>
      <div class="sc-l">Save</div>
      <div class="sc-sv" style="color:${scoreCol(d.saves[k])}">${fmt(d.saves[k])}</div>
    </td>`).join('');

  const rollInfo = (n, undo) => `lancer ${n} sur ${MAX_THROWS}${undo ? ' · retour en arrière utilisé' : ''}`;
  const diceLine = `Dés tirés : ${d.dice.join(' · ')} (${rollInfo(d.diceRolls, d.diceUndo)})`;
  const t = d.mentalTier;
  const tierTxt = t.mod ? `${t.label}, ${fmt(t.mod)} sur toutes les stats` : `${t.label}, aucun effet`;
  const malusTxt = d.malusDice ? `${d.malusDice}d4${d.malusNote ? ` (${d.malusNote})` : ''}` : 'aucun';
  const woundTxt = d.wounds.length ? d.wounds.join(', ') : 'aucune';
  const stateLine = `Blessures : ${woundTxt} · Malus : ${malusTxt}`;
  const hpDetail = `2 dés de 20 (${d.hpDice.join(' + ')}) + CON ${d.stats.CON} × 3 · ${rollInfo(d.hpRolls, d.hpUndo)}`;

  /* COMPÉTENCES en 2 colonnes */
  const half  = Math.ceil(d.skillScores.length / 2);
  const skRow = s => `
    <tr class="${s.hasBonus ? 'skb' : ''}">
      <td class="sn">${esc(s.name)}${s.hasBonus ? ' <span class="star">★</span>' : ''}</td>
      <td class="sf">${esc(s.formula)}</td>
      <td class="ss" style="color:${scoreCol(s.score)}">${fmt(s.score)}</td>
    </tr>`;
  const skHead = `<thead><tr><th>Compétence</th><th>Base</th><th class="tr">Score</th></tr></thead>`;
  const skL = `<table class="skt">${skHead}<tbody>${d.skillScores.slice(0, half).map(skRow).join('')}</tbody></table>`;
  const skR = `<table class="skt">${skHead}<tbody>${d.skillScores.slice(half).map(skRow).join('')}</tbody></table>`;
  const bonusLine = d.bonusNames.length ? d.bonusNames.map(esc).join(', ') : 'aucune';

  /* ÉQUIPEMENT */
  const li = arr => arr.length ? arr.map(i => `<li>${esc(i)}</li>`).join('') : '<li class="mt">—</li>';
  const heavyLi = d.heavyEquip.length
    ? d.heavyEquip.map(i => `<li>${esc(i.name)}${i.sac ? ' <span class="tag">Sac · +3</span>' : ''}</li>`).join('')
    : '<li class="mt">—</li>';
  const s = d.slots;
  const slotParts = ['3 de base', `+${s.con} CON`, ...(s.sacs ? [`+${3 * s.sacs} sac${s.sacs > 1 ? 's' : ''}`] : [])].join(' · ');
  const slotLine = `${s.used} / ${s.total} emplacements (${slotParts})${s.used > s.total ? ' · ⚠ dépassement' : ''}`;

  const moneyStr = [
    ['C', d.money.C], ['F', d.money.F], ['A', d.money.A], ['O', d.money.O], ['R', d.money.R], ['P', d.money.P],
  ].filter(([, v]) => parseInt(v, 10) > 0).map(([k, v]) => `${esc(v)} ${k}`).join(' · ') || '—';

  /* VALIDATIONS MJ */
  const mjBlock = d.mjChecks.length ? `
    <div class="sec">
      <div class="st">⚠ À valider par le MJ</div>
      <ul class="eu">${li(d.mjChecks)}</ul>
    </div>` : '';

  /* LORE */
  const loreBlocks = [
    ['Histoire & Motivations',            d.history],
    ['Compétences / Pouvoirs / Reliques', d.powers],
    ['Relations & Alliances',             d.relations],
    ['Objectif Principal',                d.goalMain],
    ['Objectif Secondaire',               d.goalSecond],
    ['Patrimoine & Propriété',            d.property],
    ['Informations Annexes',              d.misc],
  ].filter(([, v]) => v).map(([k, v]) => `
    <div class="lb">
      <div class="ll">${esc(k)}</div>
      <div class="lt">${nl2br(v)}</div>
    </div>`).join('');

  /* ─── CSS ─── */
  const css = `
<style>
:root{
  --bg:#0d0906; --card:#130e08; --gold:#c9a84c; --gl:#e8c97a;
  --gd:#7a6028; --cr:#e0cfa8; --dm:#9a8060; --bd:rgba(201,168,76,.26);
  --fh:'Cinzel',serif; --fd:'Cinzel Decorative',serif; --fb:'EB Garamond',serif;
}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--cr);font-family:var(--fb);font-size:9.5pt;line-height:1.5}

.pbtn{
  position:fixed;top:1rem;right:1rem;
  background:linear-gradient(135deg,#2a1c05,#150e00);
  border:1px solid var(--gd);color:var(--gl);padding:.45rem 1.1rem;
  font-family:var(--fh);font-size:.62rem;letter-spacing:.14em;text-transform:uppercase;
  border-radius:4px;cursor:pointer;z-index:999;
}
.pbtn:hover{border-color:var(--gold);}

.sheet-page{
  width:21cm;margin:0 auto;padding:1.2cm 1.5cm;
  page-break-after:always;break-after:page;
}
.sheet-page:last-child{page-break-after:auto;break-after:auto}

.hdr{text-align:center;border-bottom:1px solid var(--bd);padding-bottom:.5rem;margin-bottom:.7rem}
.hdr-uni{font-family:var(--fd);font-size:1.35rem;color:var(--gl);letter-spacing:.1em}
.hdr-rule{display:flex;align-items:center;gap:.5rem;margin:.3rem 0 .2rem}
.hdr-rule span{flex:1;height:1px;background:linear-gradient(90deg,transparent,var(--gold),transparent)}
.hdr-rule em{color:var(--gold);font-style:normal;font-size:.5rem}
.hdr-name{font-family:var(--fh);font-size:1.25rem;font-weight:700;color:var(--cr);letter-spacing:.06em}
.hdr-meta{font-family:var(--fh);font-size:.56rem;letter-spacing:.14em;color:var(--dm);text-transform:uppercase;margin-top:.1rem}

.pgnum{font-family:var(--fh);font-size:.52rem;letter-spacing:.15em;color:var(--gd);text-align:center;margin-bottom:.6rem;text-transform:uppercase}

.sec{background:var(--card);border:1px solid var(--bd);border-radius:5px;padding:.6rem .85rem .65rem;margin-bottom:.6rem;position:relative}
.sec::before{content:'';position:absolute;top:0;left:0;right:0;height:1.5px;background:linear-gradient(90deg,transparent,var(--gd),var(--gold),var(--gd),transparent)}
.st{font-family:var(--fh);font-size:.57rem;letter-spacing:.2em;text-transform:uppercase;color:var(--gold);border-bottom:1px solid var(--bd);padding-bottom:.2rem;margin-bottom:.5rem;display:flex;align-items:center;gap:.4rem}
.st::before{content:'';width:20px;height:1px;background:linear-gradient(270deg,var(--bd),transparent);flex-shrink:0}
.st::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--bd),transparent)}
.note{font-size:.72rem;color:var(--dm);font-style:italic;margin-top:.35rem}

.id-row{display:flex;gap:1rem;align-items:flex-start}
.pw{flex-shrink:0;position:relative;width:120px;height:150px}
.pfsv{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.p-img{position:absolute;inset:8px;width:calc(100% - 16px);height:calc(100% - 16px);object-fit:cover;border-radius:2px}
.p-empty{position:absolute;inset:8px;display:flex;align-items:center;justify-content:center;text-align:center;font-family:var(--fh);font-size:.52rem;letter-spacing:.08em;text-transform:uppercase;color:var(--gd);border:1px dashed var(--bd);border-radius:2px}
.idg{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:0 .9rem;align-content:start}
.idi{display:flex;align-items:baseline;gap:.4rem;padding:.12rem 0;border-bottom:1px solid rgba(201,168,76,.08)}
.idi.wide{grid-column:1 / -1}
.ik{font-family:var(--fh);font-size:.48rem;letter-spacing:.1em;text-transform:uppercase;color:var(--gd);white-space:nowrap;flex:0 0 74px}
.iv{font-size:.84rem;color:var(--cr);line-height:1.3}

.stt{border-collapse:separate;border-spacing:.3rem 0;width:100%;table-layout:fixed}
.sc{text-align:center;border:1px solid var(--bd);border-radius:4px;padding:.28rem .15rem;background:rgba(0,0,0,.25)}
.sc-k{font-family:var(--fh);font-size:.65rem;font-weight:700;letter-spacing:.06em;color:var(--gl)}
.sc-s{font-size:.5rem;color:var(--dm);font-style:italic;margin-bottom:.05rem}
.sc-v{font-family:var(--fh);font-size:1.08rem;font-weight:700;color:var(--cr);line-height:1.1}
.sc-l{font-size:.47rem;text-transform:uppercase;letter-spacing:.1em;color:var(--gd);margin-top:.03rem}
.sc-sv{font-family:var(--fh);font-size:.82rem;font-weight:700}

.hp-row{display:flex;gap:.6rem;margin-top:.45rem}
.hp-c{flex:1;text-align:center;background:rgba(0,0,0,.25);border:1px solid var(--bd);border-radius:4px;padding:.28rem .4rem}
.hp-l{font-family:var(--fh);font-size:.5rem;letter-spacing:.1em;text-transform:uppercase;color:var(--gd);margin-bottom:.12rem}
.hp-v{font-family:var(--fh);font-size:1rem;font-weight:700;color:var(--cr)}
.hp-d{font-size:.66rem;color:var(--dm);font-style:italic}

.sk2{display:grid;grid-template-columns:1fr 1fr;gap:0 1.2rem}
.skt{border-collapse:collapse;width:100%}
.skt th{font-family:var(--fh);font-size:.5rem;letter-spacing:.12em;text-transform:uppercase;color:var(--gd);text-align:left;padding:.16rem .2rem;border-bottom:1px solid var(--bd)}
.skt td{padding:.1rem .2rem;border-bottom:1px solid rgba(201,168,76,.06)}
.skb td{background:rgba(201,168,76,.04)}
.sn{color:var(--cr);font-size:.8rem}
.sf{color:var(--dm);font-style:italic;font-size:.66rem}
.ss{font-family:var(--fh);font-size:.78rem;font-weight:700;text-align:right}
.tr{text-align:right}
.star{color:var(--gold);font-size:.55rem}

.eu{list-style:none;padding:0;margin:0}
.eu li{font-size:.82rem;color:var(--cr);padding:.09rem 0;border-bottom:1px solid rgba(201,168,76,.06)}
.eu li:last-child{border-bottom:none}
.eu li::before{content:'◦ ';color:var(--gd)}
.eu li.mt{color:var(--dm);font-style:italic}
.tag{font-family:var(--fh);font-size:.5rem;letter-spacing:.08em;color:var(--gold);border:1px solid var(--bd);border-radius:3px;padding:0 .3rem;margin-left:.3rem}

.lb{border-left:2px solid var(--gd);padding:.4rem .65rem;margin-bottom:.55rem;background:rgba(255,255,255,.012);border-radius:0 3px 3px 0}
.lb:last-child{margin-bottom:0}
.ll{font-family:var(--fh);font-size:.52rem;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin-bottom:.15rem}
.lt{font-size:.84rem;color:var(--cr);line-height:1.52}

.notes{white-space:normal}
.sxt{border-collapse:collapse;width:100%}
.sxt th{font-family:var(--fh);font-size:.5rem;letter-spacing:.12em;text-transform:uppercase;color:var(--gd);text-align:left;padding:.2rem .3rem;border-bottom:1px solid var(--bd)}
.sxt td{padding:.3rem;border-bottom:1px solid rgba(201,168,76,.08);vertical-align:top;font-size:.8rem;color:var(--cr)}
.sxt tr{break-inside:avoid}
.sx-n{font-family:var(--fh);font-weight:700;color:var(--gold);width:28px}
.sx-d{width:90px;white-space:nowrap;font-size:.74rem}
.sx-t{white-space:normal;font-style:italic;color:var(--dm);font-size:.7rem}
.sx-g{color:#3a8a55!important;width:40%}
.sx-p{color:#993333!important;width:40%}

.ft{text-align:center;margin-top:.6rem;padding-top:.5rem;border-top:1px solid var(--bd);font-family:var(--fh);font-size:.48rem;letter-spacing:.16em;text-transform:uppercase;color:var(--gd)}

@page{size:A4;margin:8mm}
@media print {
  body{background:#fff!important;color:#1a1208!important}
  .pbtn{display:none!important}
  .sheet-page{width:100%;padding:0 .3cm}
  :root{
    --bg:#fff;--card:#faf5e8;--cr:#1a1208;--dm:#555;
    --gold:#8a6010;--gl:#6a4808;--gd:#9a7020;--bd:rgba(138,96,16,.2);
  }
  .sec{border-color:rgba(138,96,16,.2);background:#faf5e8;break-inside:avoid}
  .sc,.hp-c{background:#f0ebe0;border-color:rgba(138,96,16,.15)}
  .lb{background:#f5f0e5;border-left-color:var(--gd);break-inside:avoid}
  .hdr-name,.hdr-uni{text-shadow:none}
}
</style>`;

  const miniHdr = (pg, subtitle) => `
    <div class="pgnum">Page ${pg} · Fiche — ${esc(d.charName)}</div>
    <div class="hdr">
      <div class="hdr-uni">Glorée</div>
      <div class="hdr-rule"><span></span><em>◆</em><span></span></div>
      <div class="hdr-name">${esc(d.charName)}</div>
      <div class="hdr-meta">${esc(subtitle)}</div>
    </div>`;

  const hasLog     = !!(d.notes || d.sessions.length);
  const totalPages = hasLog ? 4 : 3;

  /* ═══ PAGE 1 — Identité · Statistiques · Compétences ═══ */
  const page1 = `
  <div class="sheet-page">
    <div class="pgnum">Page 1 · Identité — Statistiques — Compétences</div>
    <div class="hdr">
      <div class="hdr-uni">Glorée</div>
      <div class="hdr-rule"><span></span><em>◆</em><span></span></div>
      <div class="hdr-name">${esc(d.charName)}</div>
      <div class="hdr-meta">
        ${[d.race, d.nationLabel, d.class1, d.alignment].filter(Boolean).map(esc).join(' · ')}
        ${d.playerName ? `&ensp;—&ensp; Joueur : ${esc(d.playerName)}` : ''}
      </div>
    </div>

    <div class="sec">
      <div class="st">👤 Identité · Classes</div>
      <div class="id-row">
        <div class="pw">
          <svg class="pfsv" viewBox="0 0 135 170" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="3" width="129" height="164" fill="none" stroke="#c9a84c" stroke-width="1.1" opacity=".6"/>
            <rect x="6.5" y="6.5" width="122" height="157" fill="none" stroke="#c9a84c" stroke-width=".4" opacity=".3"/>
            <path d="M3,20 L3,3 L20,3" fill="none" stroke="#d4a853" stroke-width="2"/><circle cx="3" cy="3" r="2" fill="#d4a853"/>
            <path d="M115,3 L132,3 L132,20" fill="none" stroke="#d4a853" stroke-width="2"/><circle cx="132" cy="3" r="2" fill="#d4a853"/>
            <path d="M3,150 L3,167 L20,167" fill="none" stroke="#d4a853" stroke-width="2"/><circle cx="3" cy="167" r="2" fill="#d4a853"/>
            <path d="M115,167 L132,167 L132,150" fill="none" stroke="#d4a853" stroke-width="2"/><circle cx="132" cy="167" r="2" fill="#d4a853"/>
          </svg>
          ${portrait}
        </div>
        <div class="idg">${idItems}</div>
      </div>
    </div>

    <div class="sec">
      <div class="st">🎲 Statistiques</div>
      <table class="stt"><tr>${statCells}</tr></table>
      <div class="note">${esc(diceLine)}</div>
      <div class="hp-row">
        <div class="hp-c"><div class="hp-l">❤️ Santé Physique</div><div class="hp-v">${d.hpCurrent} / ${d.hp}</div><div class="hp-d">${esc(hpDetail)}</div></div>
        <div class="hp-c"><div class="hp-l">🧠 Santé Mentale</div><div class="hp-v">${d.mental} / 100%</div><div class="hp-d">${esc(tierTxt)}</div></div>
      </div>
      <div class="note">${esc(stateLine)}${t.mod ? ' · Saves et compétences ci-dessus en valeurs de base' : ''}</div>
    </div>

    <div class="sec">
      <div class="st">⚡ Compétences <span style="opacity:.5;font-size:.48rem;letter-spacing:.03em">(★ = bonus +2 · moy = moyenne des deux stats)</span></div>
      <div class="sk2">${skL}${skR}</div>
      <div class="note">Compétences bonus : ${bonusLine}</div>
    </div>

    <div class="ft">Glorée © 2020–2026 · Page 1/${totalPages}</div>
  </div>`;

  /* ═══ PAGE 2 — Équipement · Inventaire · Monnaie ═══ */
  const page2 = `
  <div class="sheet-page">
    ${miniHdr(2, 'Équipement · Inventaire · Monnaie')}

    <div class="sec">
      <div class="st">⚔️ Équipement Lourd <span style="opacity:.6;font-size:.48rem">${esc(slotLine)}</span></div>
      <ul class="eu">${heavyLi}</ul>
    </div>

    <div class="sec">
      <div class="st">👘 Équipement Descriptif</div>
      <ul class="eu">${li(d.descEquip)}</ul>
    </div>

    <div class="sec">
      <div class="st">🎒 Inventaire</div>
      <ul class="eu">${li(d.inventory)}</ul>
    </div>

    <div class="sec">
      <div class="st">💰 Monnaie</div>
      <div style="font-family:var(--fh);font-size:.82rem;color:var(--gl);letter-spacing:.05em">${moneyStr}</div>
      <div class="note">
        C = Sou Cuivré &ensp;·&ensp; F = Denier de Fer &ensp;·&ensp; A = Florin d'Argent &ensp;·&ensp; O = Couronne Dorée &ensp;·&ensp; R = Sceau Royal &ensp;·&ensp; P = Pièce de Pique
      </div>
    </div>

    ${mjBlock}

    <div class="ft">Glorée © 2020–2026 · Page 2/${totalPages}</div>
  </div>`;

  /* ═══ PAGE 3 — Apparence · Personnalité · Lore ═══ */
  const appBlock = (d.physique || d.personality) ? `
    <div class="sec">
      <div class="st">🪞 Apparence &amp; Personnalité</div>
      ${d.physique    ? `<div class="lb"><div class="ll">Apparence physique</div><div class="lt">${nl2br(d.physique)}</div></div>` : ''}
      ${d.personality ? `<div class="lb"><div class="ll">Traits de personnalité</div><div class="lt">${nl2br(d.personality)}</div></div>` : ''}
    </div>` : '';

  const loreBlock = loreBlocks ? `
    <div class="sec">
      <div class="st">📜 Histoire &amp; Lore</div>
      ${loreBlocks}
    </div>` : '';

  const page3 = `
  <div class="sheet-page">
    ${miniHdr(3, 'Apparence · Personnalité · Histoire & Lore')}
    ${appBlock}
    ${loreBlock}
    <div class="ft">Univers de Glorée — Création originale protégée &ensp;◆&ensp; © 2020–2026 &ensp;◆&ensp; Fiche générée le ${today} · Page 3/${totalPages}</div>
  </div>`;


  /* ═══ PAGE 4 — Carnet de jeu (seulement s'il est rempli) ═══ */
  const fmtDate = iso => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '—';
    const [y, m, dd] = iso.split('-');
    return `${dd}.${m}.${y}`;
  };
  const sessionRows = d.sessions.map((x, i) => `
      <tr>
        <td class="sx-n">${i + 1}</td>
        <td class="sx-d">${fmtDate(x.date)}${x.title ? `<div class="sx-t">${esc(x.title)}</div>` : ''}</td>
        <td class="sx-g">${nl2br(x.gains) || '—'}</td>
        <td class="sx-p">${nl2br(x.losses) || '—'}</td>
      </tr>`).join('');

  const page4 = hasLog ? `
  <div class="sheet-page">
    ${miniHdr(4, 'Carnet de jeu · Annotations · Sessions')}

    <div class="sec">
      <div class="st">❤️ État actuel</div>
      <div class="note" style="margin-top:0;font-style:normal;font-size:.84rem;color:var(--cr)">
        Santé physique ${d.hpCurrent} / ${d.hp} &ensp;·&ensp; Santé mentale ${d.mental} / 100% (${esc(tierTxt)})<br>
        ${esc(stateLine)}
      </div>
    </div>

    ${d.notes ? `
    <div class="sec">
      <div class="st">🖋 Annotations en jeu</div>
      <div class="lt notes">${nl2br(d.notes)}</div>
    </div>` : ''}

    ${d.sessions.length ? `
    <div class="sec">
      <div class="st">⚖️ Gains &amp; Pertes des sessions</div>
      <table class="sxt">
        <thead><tr><th>N°</th><th>Date</th><th>▲ Gains</th><th>▼ Pertes</th></tr></thead>
        <tbody>${sessionRows}</tbody>
      </table>
    </div>` : ''}

    <div class="ft">Glorée © 2020–2026 · Page 4/${totalPages}</div>
  </div>` : '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Fiche — ${esc(d.charName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&family=Cinzel+Decorative:wght@400;700&family=EB+Garamond:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet">
${css}
</head>
<body>
<button class="pbtn" onclick="window.print()">📥 Enregistrer en PDF (Ctrl+P)</button>
${page1}
${page2}
${page3}
${page4}
</body>
</html>`;
}
