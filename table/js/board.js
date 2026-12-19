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
    this.drag = null;

    root.innerHTML = '';
    this.world = el('div', 'world');
    this.img = el('img', 'map-img');
    this.img.alt = '';
    this.img.draggable = false;
    this.blank = el('div', 'map-blank');
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.classList.add('grid');
    this.svg.innerHTML = '<defs><pattern id="gridPat" patternUnits="userSpaceOnUse"><path fill="none"/></pattern></defs><rect width="100%" height="100%" fill="url(#gridPat)"/><g class="calib"></g>';
    this.tokensLayer = el('div', 'tokens');
    this.world.append(this.blank, this.img, this.svg, this.tokensLayer);
    root.append(this.world);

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
    this.svg.querySelector('rect').style.opacity = g.show ? g.opacity : 0;

    this.renderTokens();
    this.renderCalib();
    if (first) this.fit();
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
    if (!t) return;
    const g = this.state.grid, r = this.root.getBoundingClientRect();
    const wx = g.ox + (t.x + 0.5) * g.size, wy = g.oy + (t.y + 0.5) * g.size;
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
    const tokNode = e.target.closest('.token');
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
    this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
    this.root.classList.add('panning');
  }
  onMoveEvt(e) {
    if (!this.drag) return;
    if (this.drag.kind === 'pan') {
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

function el(tag, cls) { const n = document.createElement(tag); if (cls) n.className = cls; return n; }
function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}
