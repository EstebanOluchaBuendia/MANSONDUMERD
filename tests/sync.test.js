'use strict';
// src/sync.js: decisiones (syncDecide) y cola de subida con reloj falso y una nube de mentira.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createGame, memoryStorage } = require('./helpers/game.js');

const { MD } = createGame();
const OWNER = '11111111-2222-4333-8444-555555555555';
const plain = v => JSON.parse(JSON.stringify(v));
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

function fakeClock() {
  let t = 0;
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
    pending: () => [...timers.values()].map(x => x.at - t),
  };
}

// Nube de mentira con las reglas de save_put/save_delete (rev, reintento idempotente, conflicto, borrado)
function fakeCloud() {
  const rows = new Map();
  const calls = [];
  const cloud = {
    rows, calls, hook: null, listener: null,
    enabled: () => true,
    user: () => ({ id: OWNER, username: 'zz_prueba1' }),
    onChange(fn) { cloud.listener = fn; },
    server: {
      put({ id, slot, name, baseRev, data }) {
        const json = JSON.stringify(data);
        const row = rows.get(id);
        if (row) {
          if (row.deleted) return { ok: false, error: 'conflict', rev: row.rev, deleted: true };
          if (row.json === json && row.name === name && row.slot === slot) return { ok: true, rev: row.rev };
          if (row.rev !== baseRev) return { ok: false, error: 'conflict', rev: row.rev, deleted: false };
          Object.assign(row, { rev: row.rev + 1, json, name, slot });
          return { ok: true, rev: row.rev };
        }
        if (baseRev !== 0) return { ok: false, error: 'invalid' };
        rows.set(id, { rev: 1, json, name, slot, deleted: false });
        return { ok: true, rev: 1 };
      },
      del({ id, baseRev }) {
        const row = rows.get(id);
        if (!row) return { ok: false, error: 'invalid' };
        if (row.deleted) return { ok: true, rev: row.rev };
        if (row.rev !== baseRev) return { ok: false, error: 'conflict', rev: row.rev, deleted: false };
        Object.assign(row, { rev: row.rev + 1, deleted: true });
        return { ok: true, rev: row.rev };
      },
    },
    // Lecturas (no cuentan como llamadas: las pruebas miden subidas y borrados)
    async listSaves() {
      return { ok: true, saves: [...rows.entries()].map(([id, r]) => ({ id, slot: r.slot, name: r.name, rev: r.rev, deleted: r.deleted, summary: null, updatedAt: 0 })) };
    },
    async getSave(id) {
      const r = rows.get(id);
      return r ? { ok: true, save: { id, slot: r.slot, name: r.name, rev: r.rev, deleted: r.deleted, updatedAt: 0, summary: null, data: JSON.parse(r.json || '{}') } } : { ok: false, error: 'invalid' };
    },
    async putSave(args) {
      calls.push({ op: 'put', at: cloud.clock.now(), args: plain(args) });
      if (cloud.hook) { const r = await cloud.hook('put', args); if (r) return r; }
      return cloud.server.put(args);
    },
    async deleteSave(args) {
      calls.push({ op: 'delete', at: cloud.clock.now(), args: plain(args) });
      if (cloud.hook) { const r = await cloud.hook('delete', args); if (r) return r; }
      return cloud.server.del(args);
    },
  };
  return cloud;
}

function setup() {
  const clock = fakeClock();
  const cloud = fakeCloud();
  cloud.clock = clock;
  const saves = MD.makeSaves({ storage: memoryStorage(), now: () => clock.now(), uuid: () => crypto.randomUUID(), fresh: MD.freshMeta, sanitize: MD.sanitizeMeta });
  saves.setOwner(OWNER);
  const notices = [];
  let online = null;
  const sync = MD.makeSync({ saves, cloud, clock, isOnline: () => true, notify: m => notices.push(m), onOnline: fn => { online = fn; } });
  sync.start();
  const rec = saves.create(1, 'UNO');
  saves.open(1);
  let coins = 0;
  const write = () => { const r = saves.write(1, { ...saves.get(1).meta, coins: ++coins }); assert.equal(r.ok, true); sync.enqueue(1); };
  return { clock, cloud, saves, sync, notices, rec, write, online: () => online && online() };
}
const puts = c => c.calls.filter(x => x.op === 'put');

// ---- syncDecide ----

test('syncDecide: todas las combinaciones', () => {
  const meta = { coins: 5, upgrades: { fregona: 2, zapatillas: 1 } };
  const local = (dirty, cloudRev, m = meta) => ({ dirty, cloudRev, meta: m });
  const remote = (rev, data = meta, deleted = false) => ({ rev, data, deleted });
  const cases = [
    ['nadie cambió', local(false, 3), remote(3), 'none'],
    ['solo cambió lo local', local(true, 3), remote(3), 'push'],
    ['solo cambió la nube', local(false, 3), remote(4), 'pull'],
    ['cambiaron ambas, distinto', local(true, 3), remote(4, { coins: 6 }), 'conflict'],
    ['cambiaron ambas, igual', local(true, 3), remote(4), 'none'],
    ['igual con las claves en otro orden', local(true, 3, { upgrades: { zapatillas: 1, fregona: 2 }, coins: 5 }), remote(4), 'none'],
    ['borrada en la nube, sin cambios aquí', local(false, 3), remote(4, null, true), 'pull'],
    ['borrada en la nube, con cambios aquí', local(true, 3), remote(4, null, true), 'remoteDeleted'],
    ['solo en la nube', null, remote(2), 'pull'],
    ['solo en la nube y borrada', null, remote(2, null, true), 'none'],
    ['solo aquí, nunca subida', local(true, 0), null, 'push'],
    ['solo aquí, ya no está en la nube, sin cambios', local(false, 3), null, 'pull'],
    ['solo aquí, ya no está en la nube, con cambios', local(true, 3), null, 'remoteDeleted'],
    ['nada en ningún sitio', null, null, 'none'],
    ['cambiaron ambas sin datos remotos que comparar', local(true, 3), { rev: 4, deleted: false }, 'conflict'],
  ];
  for (const [name, l, r, expected] of cases) assert.equal(MD.syncDecide(l, r), expected, name);
});

// ---- Cola ----

test('10 escrituras seguidas: una sola subida', async () => {
  const s = setup();
  for (let i = 0; i < 10; i++) { s.write(); await s.clock.advance(100); }
  assert.equal(puts(s.cloud).length, 0, 'espera 1,5 s desde la última');
  await s.clock.advance(1500);
  assert.equal(puts(s.cloud).length, 1);
  assert.equal(puts(s.cloud)[0].args.data.coins, 10);
  assert.equal(s.sync.status(1), 'cloud');
  assert.equal(s.saves.get(1).dirty, false);
  assert.equal(s.saves.get(1).cloudRev, 1);
  assert.equal(puts(s.cloud)[0].args.summary.loops, 0, 'sube el resumen');
});

test('fallos: esperas de 2, 4, 8, 16, 32, 60 y 60 s', async () => {
  const s = setup();
  s.cloud.hook = () => ({ ok: false, error: 'network' });
  s.write();
  await s.clock.advance(1500);
  await s.clock.advance((2 + 4 + 8 + 16 + 32 + 60 + 60) * 1000 + 1000);
  const at = puts(s.cloud).map(c => c.at);
  const gaps = at.slice(1).map((x, i) => (x - at[i]) / 1000);
  assert.deepEqual(gaps.slice(0, 7), [2, 4, 8, 16, 32, 60, 60]);
  assert.equal(s.sync.status(1), 'offline');
  // Vuelve la red: se sube enseguida
  s.cloud.hook = null;
  s.online();
  await s.clock.advance(10);
  assert.equal(s.sync.status(1), 'cloud');
});

test('nunca dos subidas simultáneas de una partida', async () => {
  const s = setup();
  let release;
  let inFlight = 0;
  let maxInFlight = 0;
  s.cloud.hook = async () => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    if (!release) await new Promise(r => { release = r; });
    inFlight--;
    return null;
  };
  s.write();
  await s.clock.advance(1500);
  assert.equal(puts(s.cloud).length, 1);
  assert.equal(s.sync.status(1), 'syncing');
  for (let i = 0; i < 3; i++) { s.write(); await s.clock.advance(2000); }
  assert.equal(puts(s.cloud).length, 1, 'mientras sube no empieza otra');
  release();
  await s.clock.advance(2000);
  assert.equal(maxInFlight, 1);
  assert.equal(puts(s.cloud).length, 2, 'al terminar sube lo que cambió');
  assert.equal(s.sync.status(1), 'cloud');
  assert.equal(s.cloud.rows.get(s.rec.id).rev, 2);
});

test('respuesta perdida: el reintento acaba en la nube sin conflicto ni duplicado', async () => {
  const s = setup();
  let first = true;
  s.cloud.hook = (op, args) => {
    if (!first) return null;
    first = false;
    s.cloud.server.put(args); // el servidor guardó…
    return { ok: false, error: 'network' }; // …pero la respuesta no llegó
  };
  s.write();
  await s.clock.advance(1500 + 2000);
  assert.equal(puts(s.cloud).length, 2);
  assert.equal(s.sync.status(1), 'cloud');
  assert.equal(s.cloud.rows.size, 1);
  assert.equal(s.cloud.rows.get(s.rec.id).rev, 1);
  assert.equal(s.saves.get(1).cloudRev, 1);
});

test('cambio durante la subida: se vuelve a encolar', async () => {
  const s = setup();
  let release;
  s.cloud.hook = async () => { if (!release) await new Promise(r => { release = r; }); return null; };
  s.write();
  await s.clock.advance(1500);
  s.saves.write(1, { ...s.saves.get(1).meta, coins: 77 }); // sin enqueue: lo detecta al terminar
  release();
  await s.clock.advance(2000);
  const p = puts(s.cloud);
  assert.equal(p.length, 2);
  assert.equal(p[1].args.baseRev, 1);
  assert.equal(p[1].args.data.coins, 77);
  assert.equal(s.saves.get(1).dirty, false);
  assert.equal(s.saves.get(1).cloudRev, 2);
});

test('la ranura cambia de id durante la subida: la respuesta no altera la nueva', async () => {
  const s = setup();
  let release;
  s.cloud.hook = async () => { if (!release) await new Promise(r => { release = r; }); return null; };
  s.write();
  await s.clock.advance(1500);
  const fresh = s.saves.create(1, 'NUEVA');
  release();
  await s.clock.advance(10);
  const now = s.saves.get(1);
  assert.equal(now.id, fresh.id);
  assert.equal(now.cloudRev, 0, 'la respuesta de la vieja no marca la nueva');
  assert.equal(now.dirty, true);
  await s.clock.advance(2000);
  assert.equal(puts(s.cloud).at(-1).args.id, fresh.id, 'la nueva se sube por su cuenta');
  assert.equal(s.saves.get(1).cloudRev, 1);
});

test('el borrado pendiente va antes que la subida', async () => {
  const s = setup();
  s.write();
  await s.clock.advance(1500);
  const two = s.saves.create(2, 'DOS');
  s.saves.markSynced(2, two.id, two.rev, 1);
  s.cloud.server.put({ id: two.id, slot: 2, name: 'DOS', baseRev: 0, data: two.meta });
  s.saves.remove(2);
  assert.equal(s.saves.deleted().length, 1);
  s.write();
  await s.clock.advance(1500);
  const ops = s.cloud.calls.slice(1).map(c => c.op);
  assert.deepEqual(ops, ['delete', 'put']);
  assert.equal(s.saves.deleted().length, 0);
  assert.equal(s.cloud.rows.get(two.id).deleted, true);
});

test('sesión caducada: no bloquea, estado local y aviso; al volver a entrar, sube', async () => {
  const s = setup();
  s.cloud.hook = () => ({ ok: false, error: 'session' });
  s.write();
  await s.clock.advance(1500);
  assert.equal(s.sync.status(1), 'local');
  assert.equal(s.notices.length, 1);
  assert.match(s.notices[0], /SESIÓN/);
  assert.deepEqual(s.clock.pending(), [], 'no se reintenta en bucle');
  s.write();
  await s.clock.advance(5000);
  assert.equal(puts(s.cloud).length, 1, 'mientras no se entre, no se insiste');
  s.cloud.hook = null;
  s.cloud.listener({ id: OWNER, username: 'zz_prueba1' });
  await s.clock.advance(1500);
  assert.equal(s.sync.status(1), 'cloud');
});

test('sin cuenta o con otro propietario: no sube nada y el estado es local', async () => {
  const s = setup();
  s.cloud.user = () => null;
  s.write();
  await s.clock.advance(5000);
  assert.equal(s.cloud.calls.length, 0);
  assert.equal(s.sync.status(1), 'local');
  s.cloud.user = () => ({ id: '99999999-2222-4333-8444-555555555555', username: 'otro' });
  s.write();
  await s.clock.advance(5000);
  assert.equal(s.cloud.calls.length, 0, 'las partidas de otro propietario no se suben a esta cuenta');
});
