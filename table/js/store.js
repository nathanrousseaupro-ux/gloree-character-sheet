/* ═══════════════════════════════════════════════════════
   Sauvegarde locale. Le MJ retrouve sa partie (même code)
   après un rechargement de page. L'image de la carte va dans
   IndexedDB, trop lourde pour localStorage.
   ═══════════════════════════════════════════════════════ */

const HOST_KEY   = 'gloree_table_partie_mj';
const PLAYER_KEY = 'gloree_table_joueur';

const Store = {
  loadHost() {
    try { return JSON.parse(localStorage.getItem(HOST_KEY) || 'null'); } catch (e) { return null; }
  },
  saveHost(state) {
    try { localStorage.setItem(HOST_KEY, JSON.stringify(state)); } catch (e) { console.warn('Sauvegarde impossible', e); }
  },
  clearHost() {
    try { localStorage.removeItem(HOST_KEY); } catch (e) { /* rien */ }
    idb('readwrite', st => st.delete('map')).catch(() => {});
  },
  loadPlayer() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(PLAYER_KEY) || 'null'); } catch (e) { /* rien */ }
    if (!p || !p.id) p = { id: uid('p'), name: '' };
    return p;
  },
  savePlayer(p) {
    try { localStorage.setItem(PLAYER_KEY, JSON.stringify(p)); } catch (e) { /* rien */ }
  },
  saveMap(map) { return idb('readwrite', st => st.put(map, 'map')); },
  loadMap() { return idb('readonly', st => st.get('map')); },
};

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('gloree_table', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('kv', mode);
      const r = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { db.close(); resolve(r && r.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
