'use strict';
// Varios dispositivos contra una nube falsa compartida (reglas de save_put/save_delete de 0001_saves.sql).
// Cada dispositivo tiene su almacenamiento, su conexión (se puede cortar) y su cola de sincronización.
const crypto = require('node:crypto');
const { createGame, memoryStorage } = require('./game.js');

const { MD } = createGame();
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

function fakeClock() {
  let t = 1_000_000;
  let id = 0;
  const timers = new Map();
  return {
    now: () => t,
    setTimeout(fn, ms) { const i = ++id; timers.set(i, { at: t + Math.max(0, ms), fn }); return i; },
    clearTimeout(i) { timers.delete(i); },
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        await settle();
        const next = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
      await settle();
    },
  };
}

function makeServer(clock) {
  const rows = new Map(); // id -> { id, user, slot, name, rev, json, summary, updatedAt, deleted }
  const live = (user, slot, except) => [...rows.values()].find(r => r.user === user && r.slot === slot && !r.deleted && r.id !== except);
  return {
    rows,
    list: user => [...rows.values()].filter(r => r.user === user),
    put(user, { id, slot, name, baseRev, data, summary }) {
      const json = typeof data === 'string' ? data : JSON.stringify(data);
      const row = rows.get(id);
      if (row && row.user !== user) return { ok: false, error: 'invalid' };
      if (row) {
        if (row.deleted) return { ok: false, error: 'conflict', rev: row.rev, deleted: true };
        if (row.json === json && row.name === name && row.slot === slot) return { ok: true, rev: row.rev };
        if (row.rev !== baseRev) return { ok: false, error: 'conflict', rev: row.rev, deleted: false };
        if (live(user, slot, id)) return { ok: false, error: 'conflict', rev: row.rev, deleted: false };
        Object.assign(row, { rev: row.rev + 1, json, name, slot, summary, updatedAt: clock.now() });
        return { ok: true, rev: row.rev };
      }
      if (baseRev !== 0) return { ok: false, error: 'invalid' };
      if (live(user, slot)) return { ok: false, error: 'conflict', rev: 0, deleted: false };
      rows.set(id, { id, user, slot, name, rev: 1, json, summary, updatedAt: clock.now(), deleted: false });
      return { ok: true, rev: 1 };
    },
    del(user, { id, baseRev }) {
      const row = rows.get(id);
      if (!row || row.user !== user) return { ok: false, error: 'invalid' };
      if (row.deleted) return { ok: true, rev: row.rev };
      if (row.rev !== baseRev) return { ok: false, error: 'conflict', rev: row.rev, deleted: false };
      Object.assign(row, { rev: row.rev + 1, deleted: true, json: '{}', updatedAt: clock.now() });
      return { ok: true, rev: row.rev };
    },
  };
}

const view = r => ({ id: r.id, slot: r.slot, name: r.name, rev: r.rev, summary: r.summary ?? null, updatedAt: r.updatedAt, deleted: r.deleted });

// Cliente de un dispositivo: misma forma que MD.cloud
function makeClient(server) {
  let user = null;
  let offline = false;
  const listeners = [];
  const calls = [];
  const down = () => (offline ? { ok: false, error: 'network' } : !user ? { ok: false, error: 'session' } : null);
  const client = {
    calls, hook: null,
    enabled: () => true,
    user: () => user,
    onChange(fn) { listeners.push(fn); },
    signIn(u) { user = u; listeners.forEach(fn => fn(u)); },
    setOffline(v) { offline = v; },
    async logout() { user = null; listeners.forEach(fn => fn(null)); return { ok: true }; },
    async listSaves() { calls.push('list'); return down() || { ok: true, saves: server.list(user.id).map(view) }; },
    async getSave(id) {
      calls.push('get');
      const d = down(); if (d) return d;
      const r = server.rows.get(id);
      return r && r.user === user.id ? { ok: true, save: { ...view(r), data: JSON.parse(r.json) } } : { ok: false, error: 'invalid' };
    },
    async putSave(args) {
      calls.push('put');
      if (client.hook) { const h = await client.hook('put', args); if (h) return h; }
      const d = down(); if (d) return d;
      return server.put(user.id, args);
    },
    async deleteSave(args) {
      calls.push('delete');
      if (client.hook) { const h = await client.hook('delete', args); if (h) return h; }
      const d = down(); if (d) return d;
      return server.del(user.id, args);
    },
  };
  return client;
}

// Un dispositivo: almacén propio + cliente + cola. owner: propietario inicial de las ranuras locales.
function makeDevice(server, clock, { owner = 'guest', storage = memoryStorage() } = {}) {
  const client = makeClient(server);
  const saves = MD.makeSaves({ storage, now: () => clock.now(), uuid: () => crypto.randomUUID(), fresh: MD.freshMeta, sanitize: MD.sanitizeMeta });
  if (owner !== 'guest') saves.setOwner(owner);
  const events = { adopted: [], removed: [], owner: [] };
  let online = () => {};
  const sync = MD.makeSync({
    saves, cloud: client, clock,
    uuid: () => crypto.randomUUID(),
    onOnline: fn => { online = fn; },
    hooks: {
      adopted: n => events.adopted.push(n),
      removed: n => events.removed.push(n),
      ownerChanged: o => events.owner.push(o),
      canTouch: () => true,
    },
  });
  sync.start();
  // Escribe en una ranura como lo haría el juego (abre, cambia meta, encola)
  const write = (n, patch) => {
    if (!saves.get(n)) throw new Error(`ranura ${n} vacía`);
    saves.open(n);
    const r = saves.write(n, { ...saves.get(n).meta, ...patch });
    if (!r.ok) throw new Error(`write ${r.reason}`);
    sync.enqueue(n);
  };
  return { client, saves, sync, events, storage, write, online: () => online() };
}

module.exports = { MD, fakeClock, makeServer, makeClient, makeDevice, settle };
