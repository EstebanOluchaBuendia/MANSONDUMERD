'use strict';
// Sincronización con la nube (plan 001 §5): decide qué hacer con cada partida y sube en segundo plano.
// Primero se escribe en local (saves.js); esta cola copia a la nube sin que el juego espere nunca.
//   MD.syncDecide(local, remote) -> none | push | pull | conflict | remoteDeleted
//   MD.makeSync({ saves, cloud, clock, isOnline, notify, onOnline, summary, uuid, hooks })
//     -> { start, enqueue(n), flush, reconcile, status(n), conflicts, resolve(n, choice), adoptGuest, logout }
// Solo trabaja con las partidas cuyo propietario es la cuenta que ha entrado.
// Regla de oro: nunca se pierde una versión sin que el jugador elija; lo descartado queda respaldado.
(() => {
  const DEBOUNCE = 1500;                                  // agrupa compras y guardados seguidos
  const BACKOFF = [2, 4, 8, 16, 32, 60].map(s => s * 1000); // reintentos tras un fallo
  const SESSION_NOTICE = 'TU SESIÓN HA CADUCADO: ENTRA DE NUEVO PARA SUBIR TUS PARTIDAS';
  const SLOTS = [1, 2, 3];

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
    uuid = () => MD.uuid(),
    // Avisos a la fachada (state.js): adopted(n) recarga la ranura si es la abierta; removed(n) la cierra;
    // ownerChanged(o) cambia de propietario; canTouch(n) dice si se puede cambiar sin molestar (no en mitad del bucle)
    hooks = {},
  }) => {
    const H = { adopted() {}, removed() {}, ownerChanged() {}, canTouch: () => true, ...hooks };
    const queue = new Set();     // ranuras pendientes de subir
    const later = new Set();     // cambiaron mientras subían: vuelven a la cola con su espera
    const inflight = new Set();  // ranuras subiéndose ahora mismo
    const conflicts = new Map(); // ranura -> { slot, kind, local, remote }
    let timer = null;
    let running = null;          // promesa de la pasada en curso
    let again = false;           // llegó trabajo mientras se subía
    let failures = 0;
    let lastError = null;
    let blocked = false;         // sesión caducada: no se insiste hasta volver a entrar
    let needReconcile = false;   // comparar con la nube antes de subir
    let epoch = 0;               // cambia al salir o cambiar de cuenta: las respuestas tardías se ignoran

    const fail = (error, extra) => ({ ...extra, ok: false, error });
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
      enqueue();
    }

    // ---- Adoptar lo de la nube en una ranura (la versión local, si la había, ya está respaldada) ----
    function remoteRecord(n, remote, base) {
      return {
        id: remote.id, slot: n, name: remote.name,
        createdAt: base && base.id === remote.id ? base.createdAt : remote.updatedAt || clock.now(),
        updatedAt: remote.updatedAt || clock.now(),
        rev: base ? base.rev + 1 : 1, // sube la versión: otra pestaña con la ranura abierta deja de guardar
        cloudRev: remote.rev, dirty: false, meta: remote.data || {},
      };
    }
    function adopt(n, remote) {
      const cur = saves.get(n);
      if (!saves.putRecord(n, remoteRecord(n, remote, cur))) return false;
      if (cur && cur.id !== remote.id) saves.setGhostRaw(n, null); // el fantasma era de la otra partida
      H.adopted(n);
      return true;
    }
    function setConflict(n, kind, local, remote) {
      conflicts.set(n, {
        slot: n, kind,
        local: { id: local.id, name: local.name, rev: local.rev, updatedAt: local.updatedAt, meta: local.meta },
        remote: {
          id: remote.id, name: remote.name, rev: remote.rev, deleted: Boolean(remote.deleted),
          updatedAt: remote.updatedAt || 0, summary: remote.summary ?? null, data: remote.data,
        },
      });
    }

    // Partida local frente a la suya en la nube (remote puede venir sin datos: se descargan si hace falta)
    async function decidePair(n, local, remote) {
      const d = MD.syncDecide(local, remote);
      if (d === 'none') {
        if (remote && !remote.deleted && remote.rev !== local.cloudRev) saves.markSynced(n, local.id, local.rev, remote.rev);
        return null;
      }
      if (d === 'push') { queue.add(n); return null; }
      if (d === 'remoteDeleted') {
        setConflict(n, 'remoteDeleted', local, remote || { id: local.id, name: local.name, rev: local.cloudRev, deleted: true });
        return null;
      }
      if (d === 'pull') {
        if (!H.canTouch(n)) return null; // en mitad del bucle: se hará en la próxima pasada
        if (!remote || remote.deleted) {
          // Borrada en otro dispositivo y sin cambios aquí: se respalda y se quita
          saves.remove(n);
          saves.clearDeleted(local.id);
          H.removed(n);
          return null;
        }
        const full = remote.data !== undefined ? { ok: true, save: remote } : await cloud.getSave(remote.id);
        if (!full.ok) return full.error;
        adopt(n, full.save);
        return null;
      }
      // Cambiaron las dos: se compara el contenido
      const full = remote.data !== undefined ? { ok: true, save: remote } : await cloud.getSave(remote.id);
      if (!full.ok) return full.error;
      if (MD.syncDecide(local, full.save) === 'none') { saves.markSynced(n, local.id, local.rev, full.save.rev); return null; }
      setConflict(n, 'conflict', local, full.save);
      return null;
    }

    // Compara todas las ranuras con la nube: descarga lo nuevo, sube lo propio y anota conflictos
    async function reconcileNow() {
      const ep = epoch;
      const list = await cloud.listSaves();
      if (!list.ok) return list.error;
      if (ep !== epoch) return null;
      const byId = new Map(list.saves.map(r => [r.id, r]));
      for (const n of SLOTS) {
        const local = saves.get(n);
        if (!local || conflicts.has(n)) { if (local) byId.delete(local.id); continue; }
        const remote = byId.get(local.id) || null;
        byId.delete(local.id);
        if (!remote && !local.cloudRev) {
          // Nunca subida: si en la nube otra partida ocupa su ranura, es un conflicto (no se sustituye nada)
          const other = list.saves.find(r => r.slot === n && !r.deleted && r.id !== local.id);
          if (other) {
            byId.delete(other.id);
            const full = await cloud.getSave(other.id);
            if (!full.ok) return full.error;
            setConflict(n, 'slotTaken', local, full.save);
            continue;
          }
        }
        const e = await decidePair(n, local, remote);
        if (e) return e;
        if (ep !== epoch) return null;
      }
      // Partidas de la nube que no están aquí: a su ranura si está libre; si no, conflicto
      for (const r of byId.values()) {
        if (r.deleted || conflicts.has(r.slot)) continue;
        const occupant = saves.get(r.slot);
        if (occupant && occupant.id === r.id) continue;
        const full = await cloud.getSave(r.id);
        if (!full.ok) return full.error;
        if (ep !== epoch) return null;
        if (!occupant) { if (H.canTouch(r.slot)) adopt(r.slot, full.save); } else setConflict(r.slot, 'slotTaken', occupant, full.save);
      }
      return null;
    }

    async function pushDeletions() {
      for (const d of saves.deleted()) {
        const r = await cloud.deleteSave({ id: d.id, baseRev: d.cloudRev });
        if (r.ok || r.error === 'invalid' || (r.error === 'conflict' && r.deleted)) saves.clearDeleted(d.id);
        else if (r.error === 'conflict') {
          // Otro dispositivo la cambió después: no se borra su versión nueva; vuelve a una ranura libre
          saves.clearDeleted(d.id);
          needReconcile = true;
        } else return r.error;
      }
      return null;
    }

    async function pushSlot(n) {
      const rec = saves.get(n);
      if (!rec || !rec.dirty || conflicts.has(n)) return null;
      const ep = epoch;
      inflight.add(n);
      let r;
      try {
        r = await cloud.putSave({ id: rec.id, slot: n, name: rec.name, baseRev: rec.cloudRev, data: rec.meta, summary: summary(rec.meta) });
      } finally {
        inflight.delete(n);
      }
      if (ep !== epoch) return null; // se salió o se cambió de cuenta mientras subía: no se escribe nada
      if (r.ok) {
        // Solo queda limpia si nadie la cambió mientras subía (y si sigue siendo la misma partida)
        saves.markSynced(n, rec.id, rec.rev, r.rev);
        const now = saves.get(n);
        if (now && now.dirty) later.add(n);
        return null;
      }
      if (r.error === 'conflict') { needReconcile = true; return null; } // se decide comparando con la nube
      queue.add(n); // se reintentará
      return r.error || 'unknown';
    }

    async function pass() {
      if (needReconcile) {
        needReconcile = false;
        const e = await reconcileNow();
        if (e) { needReconcile = true; return e; }
      }
      let error = await pushDeletions(); // los borrados pendientes van antes que las subidas
      while (!error && queue.size) {
        const n = queue.values().next().value;
        queue.delete(n);
        error = await pushSlot(n);
        if (!error && needReconcile) {
          needReconcile = false;
          error = await reconcileNow();
          if (error) needReconcile = true;
        }
      }
      return error;
    }

    function flush() {
      if (running) { again = true; return running; }
      if (!active() || blocked) return Promise.resolve();
      if (timer) { clock.clearTimeout(timer); timer = null; }
      const ep = epoch;
      running = (async () => {
        let error = null;
        try { error = await pass(); } catch { error = 'unknown'; }
        running = null;
        for (const n of later) queue.add(n);
        later.clear();
        if (ep !== epoch) return;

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
        if (again || queue.size || needReconcile) {
          again = false;
          schedule(queue.size ? DEBOUNCE : 0);
        }
      })();
      return running;
    }

    function reconcile() {
      needReconcile = true;
      if (running) { again = true; return running; }
      return flush();
    }

    // ---- Resolver un conflicto: 'local' (esta), 'remote' (la de la nube) o 'both' (conservar ambas) ----
    const freeSlot = n => SLOTS.find(m => m !== n && !saves.get(m) && !conflicts.has(m)) || null;

    async function resolve(n, choice) {
      const c = conflicts.get(n);
      if (!c || !['local', 'remote', 'both'].includes(choice)) return fail('invalid');
      if (!active()) return fail('session');
      if (!H.canTouch(n)) return fail('invalid');
      const ep = epoch;
      // La nube pudo cambiar mientras se elegía: se comprueba antes de hacer nada
      const fresh = await cloud.getSave(c.remote.id);
      if (ep !== epoch) return fail('session');
      if (!fresh.ok && fresh.error !== 'invalid') return fail(fresh.error);
      const remote = fresh.ok ? fresh.save : { ...c.remote, deleted: true };
      const local = saves.get(n);
      if (!local || local.id !== c.local.id || remote.rev !== c.remote.rev || remote.deleted !== c.remote.deleted) {
        conflicts.delete(n);
        if (local && local.id === c.local.id) {
          const pairRemote = remote.id === local.id ? remote : null;
          if (c.kind === 'slotTaken' && !remote.deleted) setConflict(n, 'slotTaken', local, remote);
          else await decidePair(n, local, pairRemote);
        }
        needReconcile = true;
        enqueue();
        return fail('conflict', { changed: true });
      }

      if (c.kind === 'remoteDeleted') {
        if (choice === 'local') {
          // CONSERVAR COMO NUEVA: otra identidad, se sube como partida nueva
          const ok = saves.putRecord(n, { ...local, id: uuid(), cloudRev: 0, rev: local.rev + 1, dirty: true, updatedAt: clock.now() });
          if (!ok) return fail('full');
          conflicts.delete(n);
          H.adopted(n);
          enqueue(n);
          return { ok: true };
        }
        if (choice === 'remote') {
          // ACEPTAR BORRADO: queda respaldada en el dispositivo
          saves.remove(n);
          saves.clearDeleted(local.id);
          conflicts.delete(n);
          H.removed(n);
          return { ok: true };
        }
        return fail('invalid');
      }

      if (choice === 'remote') {
        saves.backup(n);
        if (!adopt(n, remote)) return fail('full');
        conflicts.delete(n);
        return { ok: true };
      }
      if (choice === 'both') {
        const m = freeSlot(n);
        if (!m) return fail('full');
        if (!saves.copy(n, m, local.name)) return fail('full');
        saves.backup(n);
        adopt(n, remote);
        conflicts.delete(n);
        enqueue(m);
        return { ok: true };
      }
      // choice === 'local': se respalda la de la nube y se impone esta
      saves.stash(n, remoteRecord(n, remote, null));
      if (c.kind === 'slotTaken') {
        const r = await cloud.deleteSave({ id: remote.id, baseRev: remote.rev });
        if (ep !== epoch) return fail('session');
        if (!r.ok && !(r.error === 'conflict' && r.deleted)) {
          if (r.error === 'conflict') { conflicts.delete(n); needReconcile = true; enqueue(); return fail('conflict', { changed: true }); }
          return fail(r.error);
        }
        conflicts.delete(n);
        enqueue(n);
        return { ok: true };
      }
      const r = await cloud.putSave({ id: local.id, slot: n, name: local.name, baseRev: remote.rev, data: local.meta, summary: summary(local.meta) });
      if (ep !== epoch) return fail('session');
      if (r.ok) {
        saves.markSynced(n, local.id, local.rev, r.rev);
        conflicts.delete(n);
        return { ok: true };
      }
      if (r.error === 'conflict') { conflicts.delete(n); needReconcile = true; enqueue(); return fail('conflict', { changed: true }); }
      return fail(r.error);
    }

    // ---- Cambio de propietario (entrar, salir): lo pendiente de antes ya no vale ----
    function switchOwner(o) {
      epoch++;
      if (timer) { clock.clearTimeout(timer); timer = null; }
      queue.clear();
      later.clear();
      conflicts.clear();
      failures = 0;
      lastError = null;
      blocked = false;
      needReconcile = false;
      saves.setOwner(o);
      H.ownerChanged(o);
    }

    // Primer acceso en este dispositivo: las partidas de invitado pasan a la cuenta con el MISMO id.
    // Cada una se quita de invitado solo cuando la nube confirma su subida: repetir tras un corte no duplica.
    // Si no cabe, decide({ slot, guest, occupant }) -> 'replace' (sustituir, ya confirmado) | 'keep' (dejar como invitado)
    async function adoptGuest(decide = async () => 'keep') {
      const u = user();
      if (!u) return fail('session');
      const guestActive = saves.activeOf('guest'); // la ranura de invitado que estaba abierta
      if (saves.owner() !== u.id) switchOwner(u.id);
      const ep = epoch;
      const list = await cloud.listSaves();
      if (ep !== epoch) return fail('session');
      if (!list.ok) return fail(list.error); // las de invitado siguen intactas
      const remoteLive = list.saves.filter(r => !r.deleted);
      const result = { ok: true, moved: [], kept: [] };
      let activeTarget = null;

      for (const g of SLOTS) {
        const guest = saves.peek('guest', g);
        if (!guest) continue;
        const takenBy = n => {
          const l = saves.get(n);
          if (l && l.id !== guest.id) return l;
          return remoteLive.find(r => r.slot === n && r.id !== guest.id) || null;
        };
        // ¿Ya se movió antes (corte a medias)? Entonces su ranura es la que tiene su id
        let target = SLOTS.find(n => { const l = saves.get(n); return l && l.id === guest.id; }) || null;
        if (!target) target = !takenBy(g) ? g : SLOTS.find(n => !takenBy(n)) || null;
        if (!target) {
          const occupant = takenBy(g);
          const choice = await decide({ slot: g, guest, occupant });
          if (ep !== epoch) return fail('session');
          if (choice !== 'replace') { result.kept.push(g); continue; }
          // Sustituir: lo que había queda respaldado (la local y la de la nube) y se borra de la nube
          target = g;
          if (saves.get(g)) saves.backup(g);
          const remoteOcc = remoteLive.find(r => r.slot === g && r.id !== guest.id);
          if (remoteOcc) {
            const full = await cloud.getSave(remoteOcc.id);
            if (full.ok) saves.stash(g, remoteRecord(g, full.save, null));
            const d = await cloud.deleteSave({ id: remoteOcc.id, baseRev: remoteOcc.rev });
            if (ep !== epoch) return fail('session');
            if (!d.ok && !(d.error === 'conflict' && d.deleted)) return fail(d.error, result);
            remoteLive.splice(remoteLive.indexOf(remoteOcc), 1);
          }
        }
        const here = saves.get(target);
        if (!here || here.id !== guest.id) {
          const ok = saves.putRecord(target, { ...guest, slot: target, rev: (here ? here.rev : 0) + 1, cloudRev: 0, dirty: true });
          if (!ok) return fail('full', result);
          saves.setGhostRaw(target, saves.peekGhost('guest', g));
        }
        const rec = saves.get(target);
        const r = await cloud.putSave({ id: rec.id, slot: target, name: rec.name, baseRev: rec.cloudRev, data: rec.meta, summary: summary(rec.meta) });
        if (ep !== epoch) return fail('session');
        if (r.ok) {
          saves.markSynced(target, rec.id, rec.rev, r.rev);
          if (guestActive === g) activeTarget = target;
          saves.drop('guest', g); // confirmado: ya no hace falta la copia de invitado
          result.moved.push(target);
        } else if (r.error === 'conflict') {
          needReconcile = true; // la copia de invitado se queda hasta que se resuelva
        } else {
          return fail(r.error, result); // corte: lo que falta se moverá al repetir
        }
      }
      if (activeTarget && !saves.active()) saves.setActive(activeTarget);
      // Descarga las partidas de la cuenta que faltan aquí (cada una en su ranura)
      needReconcile = true;
      await flush();
      if (ep !== epoch) return fail('session');
      H.ownerChanged(u.id);
      return result;
    }

    // Cerrar sesión: intenta subir; si todo está subido, borra las copias de la cuenta de este dispositivo.
    // Con algo pendiente devuelve 'pending' (salvo force). Las de invitado no se tocan.
    async function logout(force = false) {
      const uid = saves.owner();
      if (uid === 'guest') { await cloud.logout(); return { ok: true }; }
      if (!force) {
        if (active()) { needReconcile = false; await flush(); }
        const pending = saves.list().some(r => r && r.dirty) || saves.deleted().length > 0 || conflicts.size > 0;
        if (pending) return fail('pending');
      }
      switchOwner('guest');
      saves.clearOwner(uid);
      try { await cloud.logout(); } catch { /* la sesión ya no existe */ }
      return { ok: true };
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
      onOnline(() => { failures = 0; needReconcile = true; enqueueAll(); flush(); });
      if (cloud && typeof cloud.onChange === 'function') {
        cloud.onChange(u => {
          if (!u) return;
          blocked = false; // ha vuelto a entrar
          failures = 0;
          needReconcile = true;
          enqueueAll();
        });
      }
      needReconcile = true;
      enqueueAll();
    }

    return {
      start,
      enqueue,
      flush,
      reconcile,
      status,
      conflicts: () => [...conflicts.values()].sort((a, b) => a.slot - b.slot).map(c => ({ ...c, canKeepBoth: Boolean(freeSlot(c.slot)) })),
      resolve,
      adoptGuest,
      logout,
    };
  };
})();
