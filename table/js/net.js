/* ═══════════════════════════════════════════════════════
   Réseau : le navigateur du MJ héberge la partie.
   Deux transports avec la même interface :
   - PeerJS (par défaut) : connexion directe entre navigateurs,
     le serveur public de PeerJS ne sert qu'à se trouver.
   - Local (?local=1) : onglets du même navigateur, pour tester.

   host(code)  -> { onConnection(cb), close() }   cb(conn)
   join(code)  -> Promise<conn>
   conn        -> { send(msg), onData(cb), onClose(cb), close() }
   ═══════════════════════════════════════════════════════ */

const PEER_PREFIX = 'gloree-table-';

/* Serveur de mise en relation : celui de PeerJS par défaut.
   ?peer=hote:port permet d'en utiliser un autre (tests, auto-hébergement). */
function peerOptions() {
  const opt = { debug: 1 };
  const custom = new URLSearchParams(location.search).get('peer');
  const m = custom && /^([\w.-]+):(\d+)$/.exec(custom);
  if (m) Object.assign(opt, { host: m[1], port: Number(m[2]), path: '/', secure: location.protocol === 'https:' });
  return opt;
}

const PeerTransport = {
  host(code, onReady, onError) {
    const peer = new Peer(PEER_PREFIX + code, peerOptions());
    let connCb = () => {};
    peer.on('open', () => onReady && onReady());
    peer.on('error', err => onError && onError(err));
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* rien */ } });
    peer.on('connection', dc => {
      dc.on('open', () => connCb(wrapPeerConn(dc)));
    });
    return {
      onConnection(cb) { connCb = cb; },
      close() { peer.destroy(); },
    };
  },
  join(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerOptions());
      const timer = setTimeout(() => reject(new Error('timeout')), 15000);
      peer.on('error', err => { clearTimeout(timer); reject(err); });
      peer.on('open', () => {
        const dc = peer.connect(PEER_PREFIX + code, { reliable: true });
        dc.on('open', () => { clearTimeout(timer); resolve(wrapPeerConn(dc, peer)); });
        dc.on('error', err => { clearTimeout(timer); reject(err); });
      });
    });
  },
};

function wrapPeerConn(dc, ownPeer) {
  let dataCb = () => {}, closeCb = () => {};
  dc.on('data', d => dataCb(d));
  dc.on('close', () => closeCb());
  return {
    send(msg) { if (dc.open) dc.send(msg); },
    onData(cb) { dataCb = cb; },
    onClose(cb) { closeCb = cb; },
    close() { dc.close(); if (ownPeer) ownPeer.destroy(); },
  };
}

/* Transport local : BroadcastChannel, un canal par partie.
   Chaque connexion a un identifiant, les messages sont adressés. */
const LocalTransport = {
  host(code, onReady) {
    const bc = new BroadcastChannel(PEER_PREFIX + code);
    const conns = new Map();
    let connCb = () => {};
    bc.onmessage = ev => {
      const { from, to, kind, data } = ev.data;
      if (to !== 'host') return;
      if (kind === 'open') {
        const c = makeLocalConn(bc, 'host', from);
        conns.set(from, c);
        bc.postMessage({ from: 'host', to: from, kind: 'accept' });
        connCb(c);
      } else if (conns.has(from)) {
        conns.get(from)._receive(kind, data);
        if (kind === 'close') conns.delete(from);
      }
    };
    setTimeout(() => onReady && onReady(), 0);
    window.addEventListener('beforeunload', () => conns.forEach(c => c.close()));
    return {
      onConnection(cb) { connCb = cb; },
      close() { conns.forEach(c => c.close()); bc.close(); },
    };
  },
  join(code) {
    return new Promise((resolve, reject) => {
      const bc = new BroadcastChannel(PEER_PREFIX + code);
      const me = 'c' + Math.random().toString(36).slice(2, 10);
      const conn = makeLocalConn(bc, me, 'host');
      const timer = setTimeout(() => reject(new Error('timeout')), 3000);
      bc.onmessage = ev => {
        const { from, to, kind, data } = ev.data;
        if (to !== me || from !== 'host') return;
        if (kind === 'accept') { clearTimeout(timer); resolve(conn); }
        else conn._receive(kind, data);
      };
      bc.postMessage({ from: me, to: 'host', kind: 'open' });
      window.addEventListener('beforeunload', () => conn.close());
    });
  },
};

function makeLocalConn(bc, me, peer) {
  let dataCb = () => {}, closeCb = () => {}, open = true;
  return {
    send(msg) { if (open) bc.postMessage({ from: me, to: peer, kind: 'data', data: msg }); },
    onData(cb) { dataCb = cb; },
    onClose(cb) { closeCb = cb; },
    close() { if (!open) return; open = false; bc.postMessage({ from: me, to: peer, kind: 'close' }); },
    _receive(kind, data) {
      if (kind === 'data') dataCb(data);
      if (kind === 'close') { open = false; closeCb(); }
    },
  };
}

const Net = new URLSearchParams(location.search).has('local') ? LocalTransport : PeerTransport;
