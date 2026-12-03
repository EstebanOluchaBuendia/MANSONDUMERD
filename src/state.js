'use strict';
// Fachada del guardado: enlaza MD.meta (lo único que sobrevive al bucle) con la ranura activa.
// El almacén de ranuras está en saves.js; la forma y el saneado de meta, en meta.js.
// El estado del bucle vive en play.js y se regenera desde cero cada vez.
(() => {
  const STALE = 'PARTIDA ABIERTA EN OTRA PESTAÑA: ESTA YA NO GUARDA';
  let notice = '';
  let stale = false;     // otra pestaña guardó después: esta deja de guardar para no pisarla
  let storageOk = true;
  let slot = null;       // ranura abierta (1–3) o null
  let lastSettings = ''; // opciones ya guardadas en md3:settings

  let storage = null;
  try {
    storage = localStorage;
    storage.getItem('md3:owner');
  } catch {
    storage = null;
    storageOk = false;
  }
  const persistent = storage !== null;
  const saves = MD.makeSaves({
    storage: storage || MD.memoryStorage(),
    now: () => Date.now(),
    uuid: MD.uuid,
    fresh: MD.freshMeta,
    sanitize: MD.sanitizeMeta,
  });

  // Cola de subida a la nube (sync.js). Sin nube (config vacío, file://, pruebas) no hace nada.
  const sync = MD.makeSync && MD.cloud
    ? MD.makeSync({
      saves,
      cloud: MD.cloud,
      notify: m => { notice = m; },
      hooks: {
        // Se adoptó la versión de la nube en la ranura abierta: se recarga (y otra pestaña queda obsoleta)
        adopted: n => { if (n === slot) openSlot(n); },
        removed: n => { if (n === slot) closeSlot(); },
        // Se entró o se salió de una cuenta: se abre la última ranura usada por ese propietario
        ownerChanged: () => {
          closeSlot();
          stale = false;
          const a = saves.active();
          if (a) openSlot(a);
        },
        // Nunca se cambia la partida con la que se está jugando
        canTouch: n => !(n === slot && inLoop()),
      },
    })
    : null;

  function closeSlot() {
    slot = null;
    MD.meta = { ...MD.freshMeta(), settings: MD.meta.settings };
  }

  const storedSettings = () => MD.sanitizeMeta({ settings: saves.settings() || undefined }).settings;

  function openSlot(n) {
    const rec = saves.open(n);
    if (!rec) return false;
    const settings = MD.meta ? MD.meta.settings : storedSettings();
    MD.meta = MD.sanitizeMeta({ ...rec.meta, settings });
    slot = n;
    stale = false;
    saves.setActive(n);
    return true;
  }

  function newSlot(n, name) {
    if (!saves.create(n, name)) {
      storageOk = false;
      return false;
    }
    return openSlot(n);
  }

  function saveSettings() {
    const s = JSON.stringify(MD.meta.settings);
    if (s !== lastSettings && saves.setSettings(MD.meta.settings)) lastSettings = s;
  }

  // Copiar, renombrar o borrar pasa por aquí para que la ranura abierta siga siendo coherente
  function copySlot(from, to, name) {
    if (slot === from) save(); // copia lo último, no lo de hace dos segundos
    const rec = saves.copy(from, to, name);
    if (rec && to === slot) openSlot(to);
    return Boolean(rec);
  }
  const renameSlot = (n, name) => Boolean(saves.rename(n, name));
  function removeSlot(n) {
    if (!saves.remove(n)) return false;
    if (n === slot) closeSlot();
    return true;
  }

  function write() {
    if (slot == null && !stale) saveSettings(); // sin partida abierta, las opciones se guardan igual
    if (stale || slot == null) return false;
    const r = saves.write(slot, MD.meta);
    if (r.ok) {
      saveSettings();
      storageOk = persistent;
      return persistent; // en memoria (almacenamiento bloqueado) no sobrevive a la recarga
    }
    if (r.reason === 'quota') {
      saveSettings(); // las opciones ocupan poco y son del dispositivo, no de la partida
      storageOk = false;
    } else {
      // Otra pestaña guardó después, cambió de cuenta o borró la ranura: no se pisa su progreso
      stale = true;
      notice = STALE;
    }
    return false;
  }

  // Estado de una ranura: local | syncing | cloud | offline | conflict | error
  function status(n = slot) {
    if (n == null) return null;
    if (n === slot && (stale || !storageOk || !persistent)) return 'error';
    return sync ? sync.status(n) : 'local';
  }

  // A la nube se sube al acabar el bucle, en la tienda (las compras seguidas se agrupan), al guardar a mano
  // y al volver la conexión; nunca en el guardado de cada 2 s durante el bucle ni en el contrarreloj.
  const inLoop = () => MD.meta.inRun || Boolean(MD.scenes && MD.scenes.current && MD.scenes.current() === 'play');

  // true solo si la escritura se confirmó. Los guardados automáticos solo se anuncian al empezar a fallar.
  let lastStatus = null;
  function save() {
    const ok = write();
    if (ok && sync && !inLoop()) sync.enqueue(slot);
    const now = status();
    if (now === 'error' && lastStatus !== 'error') MD.say('No se pudo guardar la partida');
    lastStatus = now;
    return ok;
  }

  // Guardar a mano: siempre se encola (también desde la pausa, a mitad de bucle)
  function saveNow() {
    const ok = save();
    if (ok && sync) sync.enqueue(slot);
    return ok;
  }

  // Nueva partida en la misma ranura: la anterior queda respaldada
  function reset() {
    const settings = MD.meta.settings;
    const n = slot || 1;
    const cur = slot ? saves.get(slot) : null;
    if (stale || !newSlot(n, cur ? cur.name : `PARTIDA ${n}`)) {
      MD.meta = MD.freshMeta();
      MD.meta.settings = settings;
    }
  }

  // Si otra pestaña guarda mientras esta está en un menú, se adopta su partida (es la más nueva)
  addEventListener('storage', e => {
    if (slot == null || !e.key || !e.newValue) return;
    const scene = MD.scenes && MD.scenes.current();
    if (!['title', 'shop', 'stats', 'options'].includes(scene)) return;
    if (e.key === 'md3:settings') {
      MD.meta.settings = storedSettings();
      lastSettings = JSON.stringify(MD.meta.settings);
    } else if (e.key === `md3:slot:${saves.owner()}:${slot}` && openSlot(slot)) {
      notice = '';
    }
  });

  // ---- Arranque: migra v2 y abre la última ranura usada; sin ella, el título pide elegir ----
  notice = saves.migrateV2().notice;
  MD.meta = { ...MD.freshMeta(), settings: storedSettings() };
  const last = saves.active();
  if (last) openSlot(last);
  try {
    localStorage.setItem('mansondumerd-prueba', '1');
    localStorage.removeItem('mansondumerd-prueba');
  } catch { storageOk = false; }
  if (sync) sync.start(); // sube lo pendiente al entrar o al volver la conexión

  MD.state = {
    save,
    saveNow,
    sync,
    reset,
    sanitize: MD.sanitizeMeta,
    lv: id => MD.meta.upgrades[id] || 0,
    notice: () => notice,
    clearNotice: () => { notice = ''; },
    canSave: () => storageOk,
    stale: () => stale,
    openSlot,
    newSlot,
    copySlot,
    renameSlot,
    removeSlot,
    slots: () => saves.list(),
    status,
    active: () => slot,
    ghost: () => (slot == null ? null : saves.ghost(slot)),
    setGhost: g => !stale && slot != null && saves.setGhost(slot, g),
    saves,
  };
})();
