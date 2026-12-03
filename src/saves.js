'use strict';
// Almacén local de ranuras (3 por propietario). Puro: recibe el almacenamiento, el reloj y los ids.
// Claves: md3:owner · md3:settings · md3:migrated · md3:index:<o> · md3:slot:<o>:<n>
//         md3:ghost:<o>:<n> · md3:backup:<o>:<n> · md3:deleted:<o>
// Registro = { id, slot, name, createdAt, updatedAt, rev, cloudRev, dirty, meta }  (meta sin settings)
(() => {
  const LIMIT = 131072;                 // bytes de JSON UTF-8 por registro
  const SLOTS = [1, 2, 3];
  const V2 = 'mansondumerd-v2';
  const GHOST_V2 = 'mansondumerd-fantasma';
  const BACKUP_V2 = 'mansondumerd-v2-respaldo';
  const OWNER_RE = /^(guest|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

  const bytes = s => {
    let n = 0;
    for (const ch of s) {
      const c = ch.codePointAt(0);
      n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    }
    return n;
  };
  const parse = raw => { try { return JSON.parse(raw); } catch { return undefined; } };
  const isObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const count = (v, def) => (Number.isInteger(v) && v >= 0 ? v : def);

  function checkSlot(n) {
    if (!SLOTS.includes(n)) throw new TypeError(`Ranura fuera de 1–3: ${n}`);
  }
  function checkName(name) {
    const t = typeof name === 'string' ? name.trim() : '';
    const len = [...t].length;
    if (len < 1 || len > 20) throw new TypeError('El nombre de la partida debe tener de 1 a 20 caracteres');
    return t;
  }

  // Identificador aleatorio (v4); crypto.randomUUID solo existe en contextos seguros
  MD.uuid = () => {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const b = new Uint8Array(16);
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  // Para cuando el navegador no deja usar localStorage: se juega, pero nada sobrevive a la recarga
  MD.memoryStorage = () => {
    const data = new Map();
    return {
      getItem: k => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => { data.set(String(k), String(v)); },
      removeItem: k => { data.delete(k); },
      key: i => [...data.keys()][i] ?? null,
      get length() { return data.size; },
    };
  };

  MD.makeSaves = ({ storage: S, now = Date.now, uuid = MD.uuid, fresh, sanitize }) => {
    const readOwner = () => {
      const o = S.getItem('md3:owner');
      return o && OWNER_RE.test(o) ? o : 'guest';
    };
    let owner = readOwner();
    let opened = {};                    // ranura -> { id, rev } que abrió esta instancia

    const key = {
      slot: (n, o = owner) => `md3:slot:${o}:${n}`,
      ghost: (n, o = owner) => `md3:ghost:${o}:${n}`,
      backup: (n, o = owner) => `md3:backup:${o}:${n}`,
      index: (o = owner) => `md3:index:${o}`,
      deleted: (o = owner) => `md3:deleted:${o}`,
    };

    const trySet = (k, v) => { try { S.setItem(k, v); return true; } catch { return false; } };
    const tryRemove = k => { try { S.removeItem(k); return true; } catch { return false; } };
    const put = (k, obj) => {
      const s = JSON.stringify(obj);
      return bytes(s) <= LIMIT && trySet(k, s);
    };
    const strip = m => { const c = { ...m }; delete c.settings; return c; };
    const clean = m => strip(sanitize(m));

    // Registro tal y como está guardado; null si falta, está roto o es demasiado grande (no se borra)
    function readRecord(n, o = owner) {
      const raw = S.getItem(key.slot(n, o));
      if (raw == null || bytes(raw) > LIMIT) return null;
      const r = parse(raw);
      const ok = isObj(r) && typeof r.id === 'string' && r.id && r.slot === n
        && Number.isInteger(r.rev) && r.rev >= 1 && isObj(r.meta);
      return ok ? r : null;
    }
    const view = r => ({
      id: r.id,
      slot: r.slot,
      name: typeof r.name === 'string' && r.name ? r.name : `PARTIDA ${r.slot}`,
      createdAt: Number.isFinite(r.createdAt) ? r.createdAt : 0,
      updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
      rev: r.rev,
      cloudRev: count(r.cloudRev, 0),
      dirty: typeof r.dirty === 'boolean' ? r.dirty : true,
      meta: clean(r.meta),
    });
    const newRecord = (n, name, meta) => {
      const t = now();
      return { id: uuid(), slot: n, name, createdAt: t, updatedAt: t, rev: 1, cloudRev: 0, dirty: true, meta };
    };

    function deleted() {
      const list = parse(S.getItem(key.deleted()));
      return Array.isArray(list)
        ? list.filter(d => isObj(d) && typeof d.id === 'string' && Number.isInteger(d.cloudRev))
          .map(d => ({ id: d.id, cloudRev: d.cloudRev }))
        : [];
    }
    function addDeleted(id, cloudRev) {
      const list = deleted().filter(d => d.id !== id);
      list.push({ id, cloudRev });
      return trySet(key.deleted(), JSON.stringify(list));
    }

    // Sustituye la ranura n: respalda la anterior, escribe el registro y el fantasma.
    // Si algo no cabe, la ranura vuelve a como estaba y devuelve null.
    function replace(n, rec, ghostRaw) {
      const slotKey = key.slot(n);
      const ghostKey = key.ghost(n);
      const oldRaw = S.getItem(slotKey);
      const oldGhost = S.getItem(ghostKey);
      const old = readRecord(n);
      if (oldRaw != null && !trySet(key.backup(n), oldRaw)) return null;
      if (!put(slotKey, rec)) return null;
      const ghostOk = ghostRaw == null ? tryRemove(ghostKey) : trySet(ghostKey, ghostRaw);
      if (!ghostOk) {
        tryRemove(slotKey);
        if (oldRaw != null) trySet(slotKey, oldRaw);
        if (oldGhost != null) trySet(ghostKey, oldGhost);
        return null;
      }
      if (old && count(old.cloudRev, 0) > 0) addDeleted(old.id, old.cloudRev);
      return view(rec);
    }

    function get(n) {
      checkSlot(n);
      const r = readRecord(n);
      return r ? view(r) : null;
    }

    function active() {
      const idx = parse(S.getItem(key.index()));
      return isObj(idx) && SLOTS.includes(idx.active) ? idx.active : null;
    }

    function migrateV2() {
      if (S.getItem('md3:migrated') != null) return { migrated: false, notice: '' };
      const markDone = () => trySet('md3:migrated', String(now()));
      const raw = S.getItem(V2);
      if (raw == null) { markDone(); return { migrated: false, notice: '' }; }
      const saved = parse(raw);
      if (!isObj(saved) || saved.version !== 2) {
        // Algo había y no se puede leer: queda una copia (y la clave original sigue intacta)
        trySet(BACKUP_V2, raw);
        markDone();
        return { migrated: false, notice: 'GUARDADO ILEGIBLE: HAY UNA COPIA DE RESPALDO' };
      }
      const n = SLOTS.find(i => S.getItem(key.slot(i, 'guest')) == null);
      if (!n) { markDone(); return { migrated: false, notice: '' }; }
      const meta = sanitize(saved);
      const settings = meta.settings;
      delete meta.settings;
      const rec = newRecord(n, `PARTIDA ${n}`, meta);
      const ghostRaw = S.getItem(GHOST_V2);
      // Todo o nada: si una escritura falla, se deshacen las anteriores y no se marca como migrada
      const undo = [];
      const step = (k, v) => { const prev = S.getItem(k); S.setItem(k, v); undo.push([k, prev]); };
      try {
        const body = JSON.stringify(rec);
        if (bytes(body) > LIMIT) throw new RangeError('Partida demasiado grande');
        if (ghostRaw != null) step(key.ghost(n, 'guest'), ghostRaw);
        step(key.slot(n, 'guest'), body);
        if (S.getItem('md3:settings') == null) step('md3:settings', JSON.stringify(settings));
        step(key.index('guest'), JSON.stringify({ active: n }));
        step('md3:migrated', String(now()));
      } catch {
        for (const [k, prev] of undo.reverse()) {
          try { if (prev == null) S.removeItem(k); else S.setItem(k, prev); } catch { /* nada */ }
        }
        return { migrated: false, notice: 'SIN ESPACIO: LA PARTIDA SIGUE EN EL FORMATO ANTERIOR' };
      }
      return { migrated: true, notice: '' };
    }

    return {
      owner: () => owner,
      setOwner(o) {
        if (typeof o !== 'string' || !OWNER_RE.test(o)) throw new TypeError(`Propietario no válido: ${o}`);
        owner = o;
        opened = {};
        return trySet('md3:owner', o);
      },
      active,
      setActive(n) {
        if (n !== null) checkSlot(n);
        return trySet(key.index(), JSON.stringify({ active: n }));
      },
      list: () => SLOTS.map(get),
      get,
      // Abre la ranura para esta instancia: write solo acepta lo que parte de esta versión
      open(n) {
        const r = get(n);
        if (r) opened[n] = { id: r.id, rev: r.rev };
        else delete opened[n];
        return r;
      },
      create(n, name) {
        checkSlot(n);
        return replace(n, newRecord(n, checkName(name), clean(fresh())), null);
      },
      write(n, meta) {
        checkSlot(n);
        if (readOwner() !== owner) return { ok: false, reason: 'stale' };
        const cur = readRecord(n);
        if (!cur) return { ok: false, reason: 'missing' };
        const base = opened[n];
        if (!base || cur.id !== base.id || cur.rev !== base.rev) return { ok: false, reason: 'stale' };
        const m = strip(meta);
        if (JSON.stringify(m) === JSON.stringify(cur.meta)) return { ok: true, rev: cur.rev };
        const next = { ...cur, rev: cur.rev + 1, updatedAt: now(), dirty: true, meta: m };
        if (!put(key.slot(n), next)) return { ok: false, reason: 'quota' };
        base.rev = next.rev;
        return { ok: true, rev: next.rev };
      },
      rename(n, name) {
        checkSlot(n);
        const t = checkName(name);
        const cur = readRecord(n);
        if (!cur) return null;
        const next = { ...cur, name: t, rev: cur.rev + 1, updatedAt: now(), dirty: true };
        if (!put(key.slot(n), next)) return null;
        const base = opened[n];
        if (base && base.id === cur.id && base.rev === cur.rev) base.rev = next.rev;
        return view(next);
      },
      copy(from, to, name) {
        checkSlot(from);
        checkSlot(to);
        const t = checkName(name);
        const src = readRecord(from);
        if (!src) return null;
        return replace(to, newRecord(to, t, clean(src.meta)), S.getItem(key.ghost(from)));
      },
      remove(n) {
        checkSlot(n);
        const raw = S.getItem(key.slot(n));
        if (raw == null) return true;
        const old = readRecord(n);
        trySet(key.backup(n), raw);
        if (!tryRemove(key.slot(n))) return false;
        tryRemove(key.ghost(n));
        if (old && count(old.cloudRev, 0) > 0) addDeleted(old.id, old.cloudRev);
        if (active() === n) trySet(key.index(), JSON.stringify({ active: null }));
        delete opened[n];
        return true;
      },
      putRecord(n, reg) {
        checkSlot(n);
        const rec = { ...reg, slot: n };
        if (!(isObj(rec) && typeof rec.id === 'string' && rec.id && Number.isInteger(rec.rev) && rec.rev >= 1 && isObj(rec.meta))) {
          throw new TypeError('Registro no válido');
        }
        rec.meta = strip(rec.meta);
        return put(key.slot(n), rec);
      },
      // La subida de la versión rev terminó: solo queda limpia si nadie la cambió mientras tanto
      markSynced(n, id, rev, cloudRev) {
        checkSlot(n);
        const cur = readRecord(n);
        if (!cur || cur.id !== id) return false;
        const next = { ...cur, cloudRev };
        if (cur.rev === rev) next.dirty = false;
        return put(key.slot(n), next);
      },
      backup(n) {
        checkSlot(n);
        const raw = S.getItem(key.slot(n));
        return raw != null && trySet(key.backup(n), raw);
      },
      // Respalda una versión que no está en la ranura (por ejemplo, la de la nube que se descarta)
      stash(n, reg) {
        checkSlot(n);
        return put(key.backup(n), { ...reg, slot: n, meta: strip(reg.meta || {}) });
      },
      // Ranuras de otro propietario (invitado al entrar en una cuenta): leer y quitar sin tocar las propias
      activeOf(o) {
        const idx = parse(S.getItem(key.index(o)));
        return isObj(idx) && SLOTS.includes(idx.active) ? idx.active : null;
      },
      peek(o, n) {
        checkSlot(n);
        const r = readRecord(n, o);
        return r ? view(r) : null;
      },
      peekGhost(o, n) {
        checkSlot(n);
        return S.getItem(key.ghost(n, o));
      },
      drop(o, n) {
        checkSlot(n);
        let ok = tryRemove(key.slot(n, o)) && tryRemove(key.ghost(n, o));
        const idx = parse(S.getItem(key.index(o)));
        if (isObj(idx) && idx.active === n) ok = trySet(key.index(o), JSON.stringify({ active: null })) && ok;
        return ok;
      },
      setGhostRaw(n, raw) {
        checkSlot(n);
        return raw == null ? tryRemove(key.ghost(n)) : trySet(key.ghost(n), raw);
      },
      deleted,
      clearDeleted(id) {
        return trySet(key.deleted(), JSON.stringify(deleted().filter(d => d.id !== id)));
      },
      ghost(n) {
        checkSlot(n);
        const g = parse(S.getItem(key.ghost(n)));
        return isObj(g) && Array.isArray(g.frames) ? g : null;
      },
      setGhost(n, obj) {
        checkSlot(n);
        return trySet(key.ghost(n), JSON.stringify(obj));
      },
      settings() {
        const s = parse(S.getItem('md3:settings'));
        return isObj(s) ? s : null;
      },
      setSettings: s => trySet('md3:settings', JSON.stringify(s)),
      migrateV2,
      // Borra las copias locales de un propietario (por ejemplo, al cerrar sesión)
      clearOwner(o) {
        if (typeof o !== 'string' || !OWNER_RE.test(o)) throw new TypeError(`Propietario no válido: ${o}`);
        let ok = tryRemove(key.index(o)) && tryRemove(key.deleted(o));
        for (const n of SLOTS) {
          for (const k of [key.slot(n, o), key.ghost(n, o), key.backup(n, o)]) ok = tryRemove(k) && ok;
        }
        if (o === owner) opened = {};
        return ok;
      },
    };
  };
})();
