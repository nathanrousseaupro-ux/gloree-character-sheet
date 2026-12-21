/* ═══════════════════════════════════════════════════════
   Plateau : image de carte, grille, pions.
   Déplacer la vue : glisser le fond. Zoom : molette ou boutons.
   Un pion se dépose sur une case (aimantation à la grille).
   ═══════════════════════════════════════════════════════ */

const SVG_NS = 'http://www.w3.org/2000/svg';

class Board {
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;           // { canMove(token), onMove(id,x,y), myPlayerId(), onCalibrated(p1,p2) }
    this.view = { x: 0, y: 0, z: 1 };
    this.state = null;
    this.mapSrc = null;
    this.calib = null;          // points cliqués pendant l'étalonnage
    this.hidden = new Set();    // calques masqués chez ce spectateur : marks, objectives, blocked, tokens
    this.aligning = false;      // MJ : cadrage de la grille à la main (glisser = déplacer la grille)
    this.drag = null;
    this.tool = 'move';         // 'move' | 'mark' | 'block'

    root.innerHTML = '';
    this.world = el('div', 'world');
    this.img = el('img', 'map-img');
    this.img.alt = '';
    this.img.draggable = false;
    this.blank = el('div', 'map-blank');
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.classList.add('grid');
    this.svg.innerHTML = '<defs><pattern id="gridPat" patternUnits="userSpaceOnUse"><path fill="none"/></pattern></defs><g class="blocked"></g><rect class="grid-lines" width="100%" height="100%" fill="url(#gridPat)"/><g class="marks"></g><g class="plan"></g><g class="calib"></g><g class="erase"></g>';
    this.objLayer = el('div', 'objectives');
    this.tokensLayer = el('div', 'tokens');
    this.world.append(this.blank, this.img, this.svg, this.objLayer, this.tokensLayer);
    this.showPlan = false;      // calque visible hors du mode planification
    root.append(this.world);

    root.addEventListener('dblclick', e => {
      if (this.tool === 'ping' || !this.state) return;
      const p = this.toWorld(e.clientX, e.clientY);
      this.opts.onPing(p.x, p.y);
    });
    root.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    root.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', e => this.onMoveEvt(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', e => this.onUp(e));
  }

  setMap(src) {
    this.mapSrc = src;
    if (src) { this.img.src = src; this.img.hidden = false; this.blank.hidden = true; }
    else { this.img.removeAttribute('src'); this.img.hidden = true; this.blank.hidden = false; }
  }

  render(state) {
    const first = !this.state;
    this.state = state;
    const ws = worldSize(state);
    this.world.style.width = ws.w + 'px';
    this.world.style.height = ws.h + 'px';
    this.svg.setAttribute('width', ws.w);
    this.svg.setAttribute('height', ws.h);

    const g = state.grid;
    const pat = this.svg.querySelector('pattern');
    pat.setAttribute('width', g.size);
    pat.setAttribute('height', g.size);
    pat.setAttribute('x', g.ox);
    pat.setAttribute('y', g.oy);
    const path = pat.querySelector('path');
    path.setAttribute('d', `M ${g.size} 0 L 0 0 0 ${g.size}`);
    path.setAttribute('stroke', g.color);
    path.setAttribute('stroke-width', Math.max(1, g.size / 40));
    this.svg.querySelector('.grid-lines').style.opacity = g.show ? g.opacity : 0;

    this.renderCells();
    this.renderTokens();
    this.renderCalib();
    if (first) this.fit();
  }

  setTool(tool) {
    this.tool = tool;
    this.root.dataset.tool = tool;
  }

  /* Cases grises et marqueurs de couleur. */
  renderCells() {
    const s = this.state, g = s.grid, z = g.size;
    let blocked = new Set(s.blocked || []);
    if (this.drag && this.drag.kind === 'paint') {
      this.drag.cells.forEach(c => { if (this.drag.value) blocked.add(c); else blocked.delete(c); });
    }
    let html = '';
    blocked.forEach(c => {
      const [x, y] = c.split(',').map(Number);
      html += `<rect x="${g.ox + x * z}" y="${g.oy + y * z}" width="${z}" height="${z}"/>`;
    });
    this.svg.querySelector('.blocked').innerHTML = html;

    this.svg.querySelector('.marks').innerHTML = marksSvg(s.marks || {}, g);

    // Calque de planification
    const planOn = this.planVisible();
    this.root.classList.toggle('plan-on', planOn);
    html = '';
    if (planOn) {
      html += marksSvg(s.plan.marks, g);
      const arrows = s.plan.arrows.slice();
      if (this.drag && this.drag.kind === 'arrow' && this.drag.to) arrows.push({ from: this.drag.from, to: this.drag.to, color: this.drag.color });
      arrows.forEach(a => { if (/^#[0-9a-f]{6}$/i.test(a.color)) html += arrowSvg(a, g); });
    }
    this.svg.querySelector('.plan').innerHTML = html;

    this.renderObjectives();
  }

  /* Ping : onde animée de quelques secondes, à la taille d'environ 2 cases. */
  showSignal(x, y, color, name) {
    if (!this.state) return;
    const d = Math.max(this.state.grid.size * 2, 110 / this.view.z); // toujours bien visible, même dézoomé
    const n = el('div', 'signal');
    n.style.left = x + 'px'; n.style.top = y + 'px';
    n.style.width = n.style.height = d + 'px';
    n.style.setProperty('--sig', color);
    n.style.fontSize = Math.max(15 / this.view.z, this.state.grid.size * 0.35) + 'px';
    n.innerHTML = '<i></i><i></i><b></b><span></span>';
    n.querySelector('span').textContent = name || '';
    this.world.append(n);
    setTimeout(() => n.remove(), 3200);
  }

  planVisible() { return !!this.state && (this.state.mode === 'plan' || this.showPlan); }

  renderObjectives() {
    const s = this.state, g = s.grid, z = g.size;
    this.objLayer.innerHTML = '';
    (s.objectives || []).forEach(o => {
      const t = OBJECTIVE_TYPES[o.type];
      if (!t) return;
      const n = el('div', 'objective' + (o.done ? ' done' : ''));
      n.dataset.id = o.id;
      n.style.left = (g.ox + o.x * z) + 'px';
      n.style.top = (g.oy + o.y * z) + 'px';
      n.style.width = n.style.height = z + 'px';
      n.style.fontSize = (z * 0.55) + 'px';
      n.style.setProperty('--obj', /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#e8c97a');
      n.textContent = t.icon;
      n.title = o.label + (o.done ? ' (atteint)' : '');
      this.objLayer.append(n);
    });
  }

  cellAt(clientX, clientY) {
    const g = this.state.grid, p = this.toWorld(clientX, clientY);
    const x = Math.floor((p.x - g.ox) / g.size), y = Math.floor((p.y - g.oy) / g.size);
    return x < 0 || y < 0 ? null : [x, y];
  }

  /* Case ou ligne visée : près d'un bord (20 % de la case) = la ligne. */
  targetAt(clientX, clientY, edges) {
    const g = this.state.grid, p = this.toWorld(clientX, clientY);
    const fx = (p.x - g.ox) / g.size, fy = (p.y - g.oy) / g.size;
    const cx = Math.floor(fx), cy = Math.floor(fy);
    if (cx < 0 || cy < 0) return null;
    if (edges) {
      const dx = fx - cx, dy = fy - cy;
      const opts = [[dx, 'v:' + cx + ',' + cy], [1 - dx, 'v:' + (cx + 1) + ',' + cy], [dy, 'h:' + cx + ',' + cy], [1 - dy, 'h:' + cx + ',' + (cy + 1)]];
      opts.sort((a, b) => a[0] - b[0]);
      if (opts[0][0] < 0.2) return opts[0][1];
    }
    return 'c:' + cx + ',' + cy;
  }

  renderTokens() {
    const s = this.state, g = s.grid;
    const me = this.opts.myPlayerId();
    const seen = new Set();
    s.tokens.forEach(t => {
      seen.add(t.id);
      let node = this.tokensLayer.querySelector(`[data-id="${t.id}"]`);
      if (!node) {
        node = el('div', 'token');
        node.dataset.id = t.id;
        node.innerHTML = '<span class="tk-initials"></span><span class="tk-name"></span>';
        this.tokensLayer.append(node);
      }
      const d = g.size * 0.86;
      if (!(this.drag && this.drag.kind === 'token' && this.drag.id === t.id)) {
        node.style.left = (g.ox + t.x * g.size + (g.size - d) / 2) + 'px';
        node.style.top  = (g.oy + t.y * g.size + (g.size - d) / 2) + 'px';
      }
      node.style.width = node.style.height = d + 'px';
      node.style.fontSize = Math.max(8, d * 0.38) + 'px';
      node.style.setProperty('--tk', t.color);
      node.querySelector('.tk-initials').textContent = initials(t.name);
      node.querySelector('.tk-name').textContent = t.name;
      node.title = t.name;
      node.classList.toggle('mine', !!me && t.owner === me);
      node.classList.toggle('npc', !t.owner);
      node.classList.toggle('offline', !!t.owner && s.players[t.owner] && !s.players[t.owner].online);
      node.classList.toggle('active', s.mode === 'combat' && s.turn.active === t.id);
      node.classList.toggle('movable', this.opts.canMove(t));
    });
    this.tokensLayer.querySelectorAll('.token').forEach(n => { if (!seen.has(n.dataset.id)) n.remove(); });
  }

  /* ── Étalonnage « porte » : deux clics sur la carte ── */
  startCalibration(cb) { this.calib = { pts: [], cb }; this.root.classList.add('calibrating'); this.renderCalib(); }
  cancelCalibration() { this.calib = null; this.root.classList.remove('calibrating'); this.renderCalib(); }
  renderCalib() {
    const gEl = this.svg.querySelector('.calib');
    gEl.innerHTML = '';
    if (!this.calib) return;
    const r = 6 / this.view.z;
    this.calib.pts.forEach(p => {
      const c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); c.setAttribute('r', r);
      gEl.append(c);
    });
    if (this.calib.pts.length === 2) {
      const [a, b] = this.calib.pts;
      const l = document.createElementNS(SVG_NS, 'line');
      l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', b.x); l.setAttribute('y2', b.y);
      l.setAttribute('stroke-width', 3 / this.view.z);
      gEl.append(l);
    }
  }

  /* ── Cadrage de la grille à la main (MJ) ──
     Glisser déplace la grille sur la carte, Maj + molette change la taille des cases
     autour du pointeur. Les changements passent par opts.onGrid({ size, ox, oy }). */
  /* Aperçu des cases balayées par la gomme. */
  showErase(off) {
    const gEl = this.svg.querySelector('.erase');
    if (off === null || !this.drag || this.drag.kind !== 'erase') { gEl.innerHTML = ''; return; }
    const g = this.state.grid, z = g.size;
    gEl.innerHTML = [...this.drag.cells].map(c => {
      const [x, y] = c.split(',').map(Number);
      return `<rect x="${g.ox + x * z}" y="${g.oy + y * z}" width="${z}" height="${z}"/>`;
    }).join('');
  }

  layerVisible(l) { return !this.hidden.has(l); }
  setLayerVisible(l, on) {
    if (on) this.hidden.delete(l); else this.hidden.add(l);
    this.root.classList.toggle('hide-' + l, !on);
  }

  startAlign() { this.aligning = true; this.root.classList.add('aligning'); }
  stopAlign() { this.aligning = false; this.root.classList.remove('aligning'); }
  /* Nouvelle taille de case en gardant fixe le point (wx, wy) de la grille. */
  gridResizedAt(size, wx, wy) {
    const g = this.state.grid;
    size = Math.min(400, Math.max(8, size));
    const ux = (wx - g.ox) / g.size, uy = (wy - g.oy) / g.size;
    return { size, ox: wx - ux * size, oy: wy - uy * size };
  }
  /* Point du plateau au centre de l'écran (pivot des boutons de taille). */
  viewCenter() {
    const r = this.root.getBoundingClientRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  /* ── Vue ── */
  applyView() {
    this.world.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.z})`;
    this.renderCalib();
  }
  fit() {
    if (!this.state) return;
    const ws = worldSize(this.state);
    const r = this.root.getBoundingClientRect();
    const z = Math.min(r.width / ws.w, r.height / ws.h) * 0.95 || 1;
    this.view = { z, x: (r.width - ws.w * z) / 2, y: (r.height - ws.h * z) / 2 };
    this.applyView();
  }
  zoomAt(factor, cx, cy) {
    const z = Math.min(6, Math.max(0.05, this.view.z * factor));
    const k = z / this.view.z;
    this.view.x = cx - (cx - this.view.x) * k;
    this.view.y = cy - (cy - this.view.y) * k;
    this.view.z = z;
    this.applyView();
  }
  zoomCenter(factor) {
    const r = this.root.getBoundingClientRect();
    this.zoomAt(factor, r.width / 2, r.height / 2);
  }
  /* Centre la vue sur un pion (bouton « Mon pion »). */
  focusToken(id) {
    const t = this.state && this.state.tokens.find(t => t.id === id);
    if (t) this.focusCell(t.x, t.y);
  }
  focusCell(x, y) {
    const g = this.state.grid, r = this.root.getBoundingClientRect();
    const wx = g.ox + (x + 0.5) * g.size, wy = g.oy + (y + 0.5) * g.size;
    this.view.x = r.width / 2 - wx * this.view.z;
    this.view.y = r.height / 2 - wy * this.view.z;
    this.applyView();
  }
  toWorld(clientX, clientY) {
    const r = this.root.getBoundingClientRect();
    return { x: (clientX - r.left - this.view.x) / this.view.z, y: (clientY - r.top - this.view.y) / this.view.z };
  }

  /* ── Pointeur ── */
  onWheel(e) {
    e.preventDefault();
    if (this.aligning && this.state && (e.shiftKey || e.altKey)) {
      const p = this.toWorld(e.clientX, e.clientY);
      const step = e.altKey ? 0.1 : 0.5;
      this.opts.onGrid(this.gridResizedAt(this.state.grid.size + (e.deltaY < 0 ? step : -step), p.x, p.y));
      return;
    }
    const r = this.root.getBoundingClientRect();
    this.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
  }
  onDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (this.calib) {
      const p = this.toWorld(e.clientX, e.clientY);
      this.calib.pts.push(p);
      if (this.calib.pts.length > 2) this.calib.pts = [p];
      this.renderCalib();
      if (this.calib.pts.length === 2) this.calib.cb(this.calib.pts[0], this.calib.pts[1]);
      return;
    }
    if (this.aligning && this.state) {
      const g = this.state.grid;
      this.drag = { kind: 'grid', sx: e.clientX, sy: e.clientY, ox: g.ox, oy: g.oy };
      this.root.classList.add('panning');
      e.preventDefault();
      return;
    }
    if (this.tool === 'arrow' && this.state) {
      const c = this.cellAt(e.clientX, e.clientY);
      if (!c) return;
      this.drag = { kind: 'arrow', from: c, to: null, color: this.opts.arrowColor() };
      e.preventDefault();
      return;
    }
    if (this.tool === 'erase' && this.state) {
      const c = this.cellAt(e.clientX, e.clientY);
      if (!c) return;
      this.drag = { kind: 'erase', cells: new Set([c.join(',')]), edges: new Set() };
      const k = this.targetAt(e.clientX, e.clientY, true);
      if (k && k[0] !== 'c') this.drag.edges.add(k);
      this.showErase();
      e.preventDefault();
      return;
    }
    if (this.tool === 'block' && this.state) {
      const k = this.targetAt(e.clientX, e.clientY, false);
      if (!k) return;
      const cell = k.slice(2);
      this.drag = { kind: 'paint', value: !(this.state.blocked || []).includes(cell), cells: new Set([cell]) };
      this.renderCells();
      e.preventDefault();
      return;
    }
    const tokNode = this.tool === 'move' && e.target.closest('.token');
    if (tokNode && this.state) {
      const t = this.state.tokens.find(t => t.id === tokNode.dataset.id);
      if (t && this.opts.canMove(t)) {
        const p = this.toWorld(e.clientX, e.clientY);
        this.drag = { kind: 'token', id: t.id, node: tokNode, dx: p.x - parseFloat(tokNode.style.left), dy: p.y - parseFloat(tokNode.style.top) };
        tokNode.classList.add('dragging');
        e.preventDefault();
        return;
      }
    }
    this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
    this.root.classList.add('panning');
  }
  onMoveEvt(e) {
    if (!this.drag) return;
    if (this.drag.kind === 'grid') {
      const d = this.drag, z = this.view.z;
      this.opts.onGrid({ ox: d.ox + (e.clientX - d.sx) / z, oy: d.oy + (e.clientY - d.sy) / z });
      return;
    }
    if (this.drag.kind === 'erase') {
      const c = this.cellAt(e.clientX, e.clientY);
      const k = this.targetAt(e.clientX, e.clientY, true);
      if (k && k[0] !== 'c') this.drag.edges.add(k);
      if (c && !this.drag.cells.has(c.join(','))) { this.drag.cells.add(c.join(',')); this.showErase(); }
      return;
    }
    if (this.drag.kind === 'paint') {
      const k = this.targetAt(e.clientX, e.clientY, false);
      if (k && !this.drag.cells.has(k.slice(2))) { this.drag.cells.add(k.slice(2)); this.renderCells(); }
    } else if (this.drag.kind === 'arrow') {
      const c = this.cellAt(e.clientX, e.clientY);
      const to = c && (c[0] !== this.drag.from[0] || c[1] !== this.drag.from[1]) ? c : null;
      if (String(to) !== String(this.drag.to)) { this.drag.to = to; this.renderCells(); }
    } else if (this.drag.kind === 'pan') {
      if (Math.abs(e.clientX - this.drag.sx) + Math.abs(e.clientY - this.drag.sy) > 6) this.drag.moved = true;
      this.view.x = this.drag.vx + e.clientX - this.drag.sx;
      this.view.y = this.drag.vy + e.clientY - this.drag.sy;
      this.applyView();
    } else {
      const p = this.toWorld(e.clientX, e.clientY);
      this.drag.node.style.left = (p.x - this.drag.dx) + 'px';
      this.drag.node.style.top  = (p.y - this.drag.dy) + 'px';
    }
  }
  onUp(e) {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.root.classList.remove('panning');
    if (d.kind === 'grid') return;
    if (d.kind === 'erase') { this.showErase(null); this.opts.onErase([...d.cells], [...d.edges]); return; }
    if (d.kind === 'paint') { this.opts.onPaint([...d.cells], d.value); this.renderCells(); return; }
    if (d.kind === 'arrow') {
      if (d.to) this.opts.onArrow(d.from, d.to);
      else this.opts.onArrowClick(d.from);   // clic simple : retirer une flèche de cette case
      this.renderCells();
      return;
    }
    if (d.kind === 'pan') {
      // Outil marqueur : un clic sans glisser pose ou retire un marqueur.
      if (this.tool === 'mark' && !d.moved && this.state) {
        const k = this.targetAt(e.clientX, e.clientY, true);
        if (k) this.opts.onMark(k);
      }
      if (this.tool === 'ping' && !d.moved) {
        const p = this.toWorld(e.clientX, e.clientY);
        this.opts.onPing(p.x, p.y);
      }
      if (this.tool === 'objective' && !d.moved && this.state) {
        const c = this.cellAt(e.clientX, e.clientY);
        if (c) this.opts.onObjectiveCell(c[0], c[1]);
      }
      return;
    }
    if (d.kind !== 'token') return;
    d.node.classList.remove('dragging');
    const g = this.state.grid;
    const p = this.toWorld(e.clientX, e.clientY);
    const x = Math.max(0, Math.floor((p.x - g.ox) / g.size));
    const y = Math.max(0, Math.floor((p.y - g.oy) / g.size));
    this.opts.onMove(d.id, x, y);
    this.renderTokens();
  }
}

function marksSvg(marks, g) {
  const z = g.size;
  let html = '';
  Object.entries(marks).forEach(([key, m]) => {
    if (!/^#[0-9a-f]{6}$/i.test(m.color)) return;
    const kind = key[0];
    const [x, y] = key.slice(2).split(',').map(Number);
    const px = g.ox + x * z, py = g.oy + y * z;
    if (kind === 'c') {
      const i = z * 0.12;
      html += `<rect class="mk-cell" x="${px + i}" y="${py + i}" width="${z - 2 * i}" height="${z - 2 * i}" rx="${z * 0.08}" fill="${m.color}" stroke="${m.color}" stroke-width="${z * 0.05}"/>`;
    } else {
      const x2 = kind === 'h' ? px + z : px, y2 = kind === 'v' ? py + z : py;
      html += `<line class="mk-edge" x1="${px}" y1="${py}" x2="${x2}" y2="${y2}" stroke="${m.color}" stroke-width="${z * 0.14}"/>`;
    }
  });
  return html;
}

/* Flèche d'un centre de case à un autre, pointe dessinée à la main pour garder la couleur. */
function arrowSvg(a, g) {
  const z = g.size;
  const x1 = g.ox + (a.from[0] + 0.5) * z, y1 = g.oy + (a.from[1] + 0.5) * z;
  const x2 = g.ox + (a.to[0] + 0.5) * z, y2 = g.oy + (a.to[1] + 0.5) * z;
  const ang = Math.atan2(y2 - y1, x2 - x1), h = z * 0.4, w = z * 0.25;
  const bx = x2 - Math.cos(ang) * h, by = y2 - Math.sin(ang) * h;
  const px = -Math.sin(ang) * w, py = Math.cos(ang) * w;
  return `<g class="arrow"><line x1="${x1}" y1="${y1}" x2="${bx}" y2="${by}" stroke="${a.color}" stroke-width="${z * 0.1}"/>` +
    `<polygon points="${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}" fill="${a.color}"/></g>`;
}

function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }
function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}
