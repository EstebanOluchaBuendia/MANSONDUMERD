'use strict';
// Sincronización con la nube (plan 001 §5): decide qué hacer con cada partida y sube en segundo plano.
// Primero se escribe en local (saves.js); esta cola copia a la nube sin que el juego espere nunca.
//   MD.syncDecide(local, remote) -> none | push | pull | conflict | remoteDeleted
//   MD.makeSync({ saves, cloud, clock, isOnline, notify, onOnline, summary })
//     -> { start, enqueue(n), flush, status(n), conflicts, resolve, adoptGuest, logout }
// Solo trabaja con las partidas cuyo propietario es la cuenta que ha entrado.
(() => {
  const DEBOUNCE = 1500;                                  // agrupa compras y guardados seguidos
  const BACKOFF = [2, 4, 8, 16, 32, 60].map(s => s * 1000); // reintentos tras un fallo
  const SESSION_NOTICE = 'TU SESIÓN HA CADUCADO: ENTRA DE NUEVO PARA SUBIR TUS PARTIDAS';

  // JSON con las claves ordenadas: dos objetos iguales dan el mismo texto aunque el orden difiera
  function canonical(v) {
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    if (v && typeof v === 'object') {
      return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
    }
    return JSON.stringify(v ?? null);
  }

  // local: { dirty, cloudRev, meta } | null   remote: { rev, deleted, data? } | null
  MD.syncDecide = (local, remote) => {
    if (!local) return remote && !remote.deleted ? 'pull' : 'none';
    if (!remote) {
      if (!local.cloudRev) return 'push';          // nunca se subió
      return local.dirty ? 'remoteDeleted' : 'pull'; // estaba en la nube y ya no
    }
    if (remote.deleted) return local.dirty ? 'remoteDeleted' : 'pull'; // pull = respaldar y quitar
    const cloudChanged = remote.rev !== local.cloudRev;
    if (!local.dirty) return cloudChanged ? 'pull' : 'none';
    if (!cloudChanged) return 'push';
    // Cambiaron ambas: si el contenido es el mismo no hay conflicto (se adopta la versión de la nube)
    return remote.data !== undefined && canonical(local.meta) === canonical(remote.data) ? 'none' : 'conflict';
  };
  MD.syncCanonical = canonical;

  const realClock = {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: id => clearTimeout(id),
  };

  MD.makeSync = ({
    saves,
    cloud,
    clock = realClock,
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    notify = () => {},
    onOnline = fn => { if (typeof addEventListener === 'function') addEventListener('online', fn); },
    summary = meta => MD.summary(meta),
  }) => {
    const queue = new Set();     // ranuras pendientes de subir
    const later = new Set();     // cambiaron mientras subían: vuelven a la cola con su espera
    const inflight = new Set();  // ranuras subiéndose ahora mismo
    const conflicts = new Map(); // ranura -> { id, rev, deleted } (las resuelve S10)
    let timer = null;
    let running = false;
    let again = false;           // llegó trabajo mientras se subía
    let failures = 0;
    let lastError = null;
    let blocked = false;         // sesión caducada: no se insiste hasta volver a entrar

    const user = () => { try { return cloud && cloud.enabled() ? cloud.user() : null; } catch { return null; } };
    // Solo se sincroniza con una cuenta abierta y las partidas de esa cuenta
    const active = () => { const u = user(); return Boolean(u && u.id === saves.owner()); };

    function schedule(ms) {
      if (timer) clock.clearTimeout(timer);
      timer = clock.setTimeout(() => { timer = null; flush(); }, ms);
    }

    function enqueue(n) {
      if (n) queue.add(n);
      if (!active() || blocked) return;
      if (running) { again = true; return; }
      if (failures) return; // ya hay un reintento programado: no se adelanta
      schedule(DEBOUNCE);
    }

    function enqueueAll() {
      for (const rec of saves.list()) if (rec && rec.dirty) queue.add(rec.slot);
      if (queue.size || saves.deleted().length) enqueue();
    }

    async function pushDeletions() {
      for (const d of saves.deleted()) {
        const r = await cloud.deleteSave({ id: d.id, baseRev: d.cloudRev });
        if (r.ok || r.error === 'invalid' || (r.error === 'conflict' && r.deleted)) saves.clearDeleted(d.id);
        else if (r.error === 'conflict') continue; // la cambió otro dispositivo: se decide en la resolución de conflictos
        else return r.error;
      }
      return null;
    }

    async function pushSlot(n) {
      const rec = saves.get(n);
      if (!rec || !rec.dirty || conflicts.has(n)) return null;
      inflight.add(n);
      let r;
      try {
        r = await cloud.putSave({ id: rec.id, slot: n, name: rec.name, baseRev: rec.cloudRev, data: rec.meta, summary: summary(rec.meta) });
      } finally {
        inflight.delete(n);
      }
      if (r.ok) {
        // Solo queda limpia si nadie la cambió mientras subía (y si sigue siendo la misma partida)
        saves.markSynced(n, rec.id, rec.rev, r.rev);
        const now = saves.get(n);
        if (now && now.dirty) later.add(n);
        return null;
      }
      if (r.error === 'conflict') {
        conflicts.set(n, { id: rec.id, rev: r.rev, deleted: Boolean(r.deleted) });
        return null;
      }
      queue.add(n); // se reintentará
      return r.error || 'unknown';
    }

    async function flush() {
      if (running) { again = true; return; }
      if (!active() || blocked) return;
      if (timer) { clock.clearTimeout(timer); timer = null; }
      running = true;
      let error = null;
      try {
        error = await pushDeletions(); // los borrados pendientes van antes que las subidas
        while (!error && queue.size) {
          const n = queue.values().next().value;
          queue.delete(n);
          error = await pushSlot(n);
        }
      } catch {
        error = 'unknown';
      }
      running = false;
      for (const n of later) queue.add(n);
      later.clear();

      if (error === 'session') {
        blocked = true;
        lastError = null;
        notify(SESSION_NOTICE);
        return;
      }
      if (error) {
        lastError = error;
        const wait = BACKOFF[Math.min(failures, BACKOFF.length - 1)];
        failures++;
        schedule(wait);
        return;
      }
      failures = 0;
      lastError = null;
      if (again || queue.size) {
        again = false;
        schedule(queue.size ? DEBOUNCE : 0);
      }
    }

    // local | syncing | cloud | offline | conflict (error lo añade state.js: almacenamiento u otra pestaña)
    function status(n) {
      if (!active()) return 'local';
      if (inflight.has(n)) return 'syncing';
      if (conflicts.has(n)) return 'conflict';
      const rec = saves.get(n);
      if (!rec) return 'local';
      if (!rec.dirty && rec.cloudRev > 0) return 'cloud';
      if (blocked) return 'local';
      if (lastError === 'network' || lastError === 'paused' || !isOnline()) return 'offline';
      if (queue.has(n)) return 'syncing';
      return 'local';
    }

    function start() {
      onOnline(() => { failures = 0; enqueueAll(); flush(); });
      if (cloud && typeof cloud.onChange === 'function') {
        cloud.onChange(u => {
          if (!u) return;
          blocked = false; // ha vuelto a entrar
          failures = 0;
          enqueueAll();
        });
      }
      enqueueAll();
    }

    return {
      start,
      enqueue,
      flush,
      status,
      conflicts: () => new Map(conflicts),
      // S10 y S11 completan estas
      resolve: () => ({ ok: false, error: 'unknown' }),
      adoptGuest: () => ({ ok: false, error: 'unknown' }),
      logout: () => ({ ok: false, error: 'unknown' }),
    };
  };
})();
