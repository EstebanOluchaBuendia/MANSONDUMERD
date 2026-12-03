'use strict';
// Almacén local de ranuras (src/saves.js): migración v2, aislamiento, copias, pestañas y límites.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, memoryStorage } = require('./helpers/game.js');

const { MD } = createGame();
const V2 = 'mansondumerd-v2';
const GHOST_V2 = 'mansondumerd-fantasma';
const LIMIT = 131072;
// Los objetos del juego vienen de otro contexto vm (otros prototipos): se comparan como JSON
const plain = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

// Almacén falso: cuenta escrituras y puede fallar una vez como si estuviera lleno
// (al deshacer se libera espacio, así que las escrituras siguientes vuelven a entrar)
function fakeStorage() {
  const s = memoryStorage();
  let writes = 0;
  let failAt = Infinity;
  return {
    getItem: k => s.getItem(k),
    removeItem: k => s.removeItem(k),
    clear: () => s.clear(),
    key: i => s.key(i),
    get length() { return s.length; },
    setItem(k, v) {
      writes++;
      if (writes === failAt) {
        const e = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      s.setItem(k, v);
    },
    writes: () => writes,
    failAfter(n) { failAt = writes + n + 1; }, // las n siguientes escrituras entran; la siguiente falla
    heal() { failAt = Infinity; },
    dump() {
      const out = {};
      for (let i = 0; i < s.length; i++) out[s.key(i)] = s.getItem(s.key(i));
      return out;
    },
  };
}

let id = 0; // común a todas las instancias: dos pestañas nunca generan el mismo id
function makeSaves(storage) {
  let t = 1_000;
  return MD.makeSaves({
    storage,
    now: () => (t += 1_000),
    uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
    fresh: MD.freshMeta,
    sanitize: MD.sanitizeMeta,
  });
}

// Partida v2 con algo de progreso, como la dejaba la versión anterior
function v2Save() {
  const m = MD.freshMeta();
  Object.assign(m, { rev: 41, started: true, coins: 123.5, gears: 3, clockLevel: 4, upgrades: { fregona: 3, zapatillas: 2 } });
  m.clearedOnce = [MD.ROOMS[0].id, MD.ROOMS[1].id];
  m.stats.loops = 7;
  m.stats.playTime = 456;
  m.settings = { sound: false, music: true, blood: false, shake: true, crt: true };
  return m;
}
const ghostRaw = JSON.stringify({ time: 99.5, frames: [[0, 10, 20, 1, 2], [0, 11, 20, 1, 2]] });

const strip = m => { const c = { ...m }; delete c.settings; return c; };
const slotKeys = st => Object.keys(st.dump()).filter(k => k.startsWith('md3:slot:') || k.startsWith('md3:ghost:'));
const metaWith = (base, patch) => ({ ...base, ...patch });

test('migra v2 a la ranura 1', () => {
  const st = fakeStorage();
  const v2 = v2Save();
  st.setItem(V2, JSON.stringify(v2));
  st.setItem(GHOST_V2, ghostRaw);
  const saves = makeSaves(st);

  const r = saves.migrateV2();
  assert.equal(r.migrated, true);
  const reg = saves.get(1);
  assert.ok(reg, 'la ranura 1 existe');
  same(reg.meta, strip(MD.sanitizeMeta(v2)));
  assert.equal(reg.cloudRev, 0);
  assert.equal(reg.dirty, true);
  assert.equal(st.getItem('md3:ghost:guest:1'), ghostRaw);
  same(saves.settings(), v2.settings);
  assert.equal(saves.active(), 1);
  assert.equal(st.getItem(V2), JSON.stringify(v2), 'la clave v2 sigue intacta');
  assert.equal(st.getItem(GHOST_V2), ghostRaw);

  const before = st.writes();
  const again = makeSaves(st).migrateV2();
  assert.equal(again.migrated, false);
  assert.equal(st.writes(), before, 'la segunda llamada no escribe');
});

test('v2 ilegible', () => {
  const st = fakeStorage();
  st.setItem(V2, '{roto');
  const saves = makeSaves(st);
  const r = saves.migrateV2();
  assert.equal(r.migrated, false);
  assert.match(r.notice, /RESPALDO/);
  assert.equal(st.getItem('mansondumerd-v2-respaldo'), '{roto');
  assert.equal(st.getItem(V2), '{roto');
  same(slotKeys(st), []);
});

test('cuota llena al migrar', () => {
  const st = fakeStorage();
  st.setItem(V2, JSON.stringify(v2Save()));
  st.setItem(GHOST_V2, ghostRaw);
  const saves = makeSaves(st);

  st.failAfter(1); // el fantasma entra; el registro ya no
  const r = saves.migrateV2();
  assert.equal(r.migrated, false);
  assert.ok(r.notice);
  same(slotKeys(st), [], 'sin registro ni fantasma a medias');
  assert.equal(st.getItem('md3:migrated'), null);

  st.heal();
  assert.equal(makeSaves(st).migrateV2().migrated, true, 'la siguiente llamada funciona');
  assert.ok(makeSaves(st).get(1));
});

test('aislamiento', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  saves.create(1, 'UNO');
  saves.create(3, 'TRES');
  saves.setGhost(1, { time: 1, frames: [] });
  saves.setGhost(3, { time: 3, frames: [] });
  const keep = ['md3:slot:guest:1', 'md3:slot:guest:3', 'md3:ghost:guest:1', 'md3:ghost:guest:3'];
  const snap = () => keep.map(k => st.getItem(k));
  const before = snap();

  const r2 = saves.create(2, 'DOS');
  saves.open(2);
  assert.equal(saves.write(2, metaWith(r2.meta, { coins: 50 })).ok, true);
  saves.setGhost(2, { time: 2, frames: [] });
  saves.copy(1, 2, 'DOS BIS'); // lee la 1, escribe en la 2
  saves.remove(2);

  same(snap(), before);
  assert.equal(saves.get(2), null);
});

test('copiar', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  const a = saves.create(1, 'ORIGEN');
  saves.markSynced(1, a.id, a.rev, 7);
  saves.setGhost(1, { time: 5, frames: [[1, 2, 3, 1, 1]] });

  const b = saves.copy(1, 2, 'COPIA');
  assert.notEqual(b.id, a.id);
  assert.equal(b.cloudRev, 0);
  assert.equal(b.name, 'COPIA');
  assert.equal(b.slot, 2);
  same(b.meta, saves.get(1).meta);
  same(saves.ghost(2), saves.ghost(1));
});

test('copiar con cuota llena no deja la ranura a medias', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  saves.create(1, 'ORIGEN');
  saves.setGhost(1, { time: 5, frames: [] });
  const old = saves.create(2, 'VIEJA');
  const before = st.getItem('md3:slot:guest:2');

  st.failAfter(2); // respaldo y registro entran; el fantasma no
  assert.equal(saves.copy(1, 2, 'COPIA'), null);
  st.heal();
  assert.equal(st.getItem('md3:slot:guest:2'), before, 'la ranura 2 sigue como estaba');
  assert.equal(saves.get(2).id, old.id);
});

test('crear sobre ocupada', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  const a = saves.create(1, 'PRIMERA');
  const rawA = st.getItem('md3:slot:guest:1');
  saves.create(1, 'SEGUNDA');
  assert.equal(st.getItem('md3:backup:guest:1'), rawA);
  same(saves.deleted(), [], 'nunca subida: no hay nada que borrar en la nube');

  const b = saves.get(1);
  saves.markSynced(1, b.id, b.rev, 3);
  saves.create(1, 'TERCERA');
  same(saves.deleted(), [{ id: b.id, cloudRev: 3 }]);
  assert.notEqual(saves.get(1).id, a.id);

  saves.clearDeleted(b.id);
  same(saves.deleted(), []);
});

test('nombre o ranura inválidos lanzan TypeError', () => {
  const saves = makeSaves(fakeStorage());
  assert.throws(() => saves.create(0, 'X'), { name: 'TypeError' });
  assert.throws(() => saves.create(4, 'X'), { name: 'TypeError' });
  assert.throws(() => saves.create(1, ''), { name: 'TypeError' });
  assert.throws(() => saves.create(1, 'X'.repeat(21)), { name: 'TypeError' });
  assert.throws(() => saves.write(5, MD.freshMeta()), { name: 'TypeError' });
});

test('dos pestañas', () => {
  const st = fakeStorage();
  const a = makeSaves(st);
  const b = makeSaves(st);
  const reg = a.create(1, 'COMPARTIDA');
  a.open(1);
  b.open(1);

  assert.equal(b.write(1, metaWith(reg.meta, { coins: 10 })).ok, true);
  const rawB = st.getItem('md3:slot:guest:1');
  same(a.write(1, metaWith(reg.meta, { coins: 99 })), { ok: false, reason: 'stale' });
  assert.equal(st.getItem('md3:slot:guest:1'), rawB, 'A no pisa a B');
});

test('crear encima desde otra pestaña deja la vieja en stale', () => {
  const st = fakeStorage();
  const a = makeSaves(st);
  const b = makeSaves(st);
  const reg = a.create(1, 'VIEJA');
  a.open(1);
  b.create(1, 'NUEVA');
  assert.equal(a.write(1, metaWith(reg.meta, { coins: 5 })).reason, 'stale');
});

test('cambio de propietario en otra pestaña', () => {
  const st = fakeStorage();
  const a = makeSaves(st);
  const b = makeSaves(st);
  const reg = a.create(1, 'INVITADO');
  a.open(1);
  b.setOwner('11111111-2222-4333-8444-555555555555');
  assert.equal(a.write(1, metaWith(reg.meta, { coins: 5 })).reason, 'stale');
  assert.equal(b.owner(), '11111111-2222-4333-8444-555555555555');
  assert.equal(b.get(1), null, 'el nuevo propietario no ve las ranuras del invitado');
});

test('sin cambios no sube rev', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  const reg = saves.create(1, 'QUIETA');
  saves.open(1);
  const before = st.writes();
  const r = saves.write(1, { ...reg.meta, settings: { sound: false } });
  same(r, { ok: true, rev: reg.rev });
  assert.equal(st.writes(), before);

  const r2 = saves.write(1, metaWith(reg.meta, { coins: 1 }));
  assert.equal(r2.rev, reg.rev + 1);
  assert.equal(saves.get(1).meta.settings, undefined, 'las opciones no van en la ranura');
});

test('registro corrupto o > 131072 bytes', () => {
  const st = fakeStorage();
  const saves = makeSaves(st);
  st.setItem('md3:slot:guest:1', '{roto');
  const good = saves.create(3, 'BUENA');
  const big = JSON.stringify({ ...good, slot: 2, meta: { ...good.meta, pad: 'x'.repeat(LIMIT) } });
  st.setItem('md3:slot:guest:2', big);

  assert.equal(saves.open(1), null);
  assert.equal(saves.open(2), null);
  same(saves.list().map(r => r && r.name), [null, null, 'BUENA']);
  assert.equal(saves.write(1, MD.freshMeta()).ok, false);
  assert.equal(st.getItem('md3:slot:guest:1'), '{roto', 'no se borra');
  assert.equal(st.getItem('md3:slot:guest:2'), big, 'no se borra');

  saves.open(3);
  const huge = saves.write(3, metaWith(good.meta, { pad: 'x'.repeat(LIMIT) }));
  same(huge, { ok: false, reason: 'quota' });
});

test('markSynced con rev antigua deja dirty=true', () => {
  const saves = makeSaves(fakeStorage());
  const reg = saves.create(1, 'SUBIENDO');
  saves.open(1);
  const { rev } = saves.write(1, metaWith(reg.meta, { coins: 2 }));
  saves.markSynced(1, reg.id, rev - 1, 4);
  assert.equal(saves.get(1).dirty, true);
  assert.equal(saves.get(1).cloudRev, 4);
  saves.markSynced(1, 'otro-id', rev, 9);
  assert.equal(saves.get(1).cloudRev, 4, 'otro id no toca la ranura');
  saves.markSynced(1, reg.id, rev, 5);
  assert.equal(saves.get(1).dirty, false);
  assert.equal(saves.write(1, metaWith(reg.meta, { coins: 2 })).ok, true, 'markSynced no deja la pestaña en stale');
});

test('summary', () => {
  const m = v2Save();
  same(MD.summary(m), {
    floor: 1, rooms: 2, roomsTotal: MD.ROOMS.length, playTime: 456, loops: 7, won: false,
  });
});
