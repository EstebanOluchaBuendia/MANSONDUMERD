'use strict';
// S10: conflictos y borrados entre dos dispositivos contra una nube falsa compartida.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeClock, makeServer, makeDevice } = require('./helpers/devices.js');

const USER = { id: '11111111-2222-4333-8444-555555555555', username: 'zz_prueba1' };
const backupOf = (dev, n) => JSON.parse(dev.storage.getItem(`md3:backup:${USER.id}:${n}`) || 'null');
const liveRows = server => [...server.rows.values()].filter(r => !r.deleted);
const coinsOf = row => JSON.parse(row.json).coins;
// Los objetos vienen de otro contexto vm (otros prototipos): se comparan como JSON
const plain = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);

// A crea la partida y la sube; B la descarga
async function twoDevices() {
  const clock = fakeClock();
  const server = makeServer(clock);
  const A = makeDevice(server, clock, { owner: USER.id });
  const B = makeDevice(server, clock, { owner: USER.id });
  A.client.signIn(USER);
  B.client.signIn(USER);
  A.saves.create(1, 'CASA');
  A.write(1, { coins: 10 });
  await clock.advance(2000);
  await B.sync.reconcile();
  await clock.advance(10);
  assert.equal(B.saves.get(1).id, A.saves.get(1).id, 'B tiene la partida de A');
  assert.equal(B.saves.get(1).meta.coins, 10);
  return { clock, server, A, B };
}

// A y B cambian sin red; A sube primero; B encuentra el conflicto
async function makeConflict() {
  const s = await twoDevices();
  s.A.client.setOffline(true);
  s.B.client.setOffline(true);
  s.A.write(1, { coins: 100 });
  s.B.write(1, { coins: 200 });
  await s.clock.advance(3000);
  s.A.client.setOffline(false); s.A.online(); await s.clock.advance(2000);
  s.B.client.setOffline(false); s.B.online(); await s.clock.advance(2000);
  return s;
}

test('A y B cambian sin red: conflicto en B', async () => {
  const { B, server } = await makeConflict();
  const list = B.sync.conflicts();
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'conflict');
  assert.equal(list[0].slot, 1);
  assert.equal(list[0].local.meta.coins, 200);
  assert.equal(list[0].remote.data.coins, 100);
  assert.equal(B.sync.status(1), 'conflict');
  const row = liveRows(server)[0];
  assert.equal(coinsOf(row), 100, 'nada se ha pisado');
  assert.equal(B.saves.get(1).meta.coins, 200, 'ni en la nube ni aquí');
});

test('resolver USAR ESTA: sube la local con la versión de la nube y respalda la de la nube', async () => {
  const { A, B, server, clock } = await makeConflict();
  same(await B.sync.resolve(1, 'local'), { ok: true });
  const row = liveRows(server)[0];
  assert.equal(coinsOf(row), 200);
  assert.equal(row.rev, 3);
  assert.equal(B.saves.get(1).cloudRev, 3);
  assert.equal(B.saves.get(1).dirty, false);
  assert.equal(backupOf(B, 1).meta.coins, 100, 'la descartada queda respaldada');
  assert.equal(B.sync.conflicts().length, 0);
  // A, sin cambios propios, adopta la nueva al compararse con la nube
  await A.sync.reconcile(); await clock.advance(10);
  assert.equal(A.saves.get(1).meta.coins, 200);
  assert.ok(A.events.adopted.includes(1));
});

test('resolver USAR NUBE: adopta la de la nube (recargando la ranura) y respalda la local', async () => {
  const { B, server } = await makeConflict();
  same(await B.sync.resolve(1, 'remote'), { ok: true });
  assert.equal(B.saves.get(1).meta.coins, 100);
  assert.equal(B.saves.get(1).cloudRev, 2);
  assert.equal(B.saves.get(1).dirty, false);
  assert.equal(backupOf(B, 1).meta.coins, 200, 'la descartada queda respaldada');
  assert.ok(B.events.adopted.includes(1), 'la ranura abierta se recarga');
  assert.equal(liveRows(server).length, 1);
});

test('adoptar la nube sube la versión local: otra pestaña con la ranura abierta queda obsoleta', async () => {
  const { B } = await makeConflict();
  B.saves.open(1);
  const before = B.saves.get(1).rev;
  await B.sync.resolve(1, 'remote');
  assert.ok(B.saves.get(1).rev > before);
  const r = B.saves.write(1, { ...B.saves.get(1).meta, coins: 5 });
  assert.equal(r.reason, 'stale', 'quien tenía abierta la versión anterior ya no puede pisarla');
});

test('resolver CONSERVAR AMBAS: la nube en su ranura y la local como partida nueva en una libre', async () => {
  const { B, server, clock } = await makeConflict();
  const localId = B.saves.get(1).id;
  same(await B.sync.resolve(1, 'both'), { ok: true });
  await clock.advance(2000);
  assert.equal(B.saves.get(1).meta.coins, 100);
  assert.equal(B.saves.get(1).id, localId, 'la de la nube conserva su id');
  assert.equal(B.saves.get(2).meta.coins, 200);
  assert.notEqual(B.saves.get(2).id, localId, 'la copia tiene id nuevo');
  assert.equal(liveRows(server).length, 2, 'las dos en la nube');
  assert.equal(B.sync.status(2), 'cloud');
});

test('CONSERVAR AMBAS sin ranura libre: no disponible y el conflicto sigue', async () => {
  const { B } = await makeConflict();
  B.saves.create(2, 'DOS');
  B.saves.create(3, 'TRES');
  assert.equal(B.sync.conflicts()[0].canKeepBoth, false);
  same(await B.sync.resolve(1, 'both'), { ok: false, error: 'full' });
  assert.equal(B.sync.conflicts().length, 1);
  assert.equal(B.saves.get(1).meta.coins, 200);
});

test('la nube cambia mientras se elige: se vuelve a preguntar', async () => {
  const { A, B, server, clock } = await makeConflict();
  A.write(1, { coins: 300 });
  await clock.advance(2000);
  assert.equal(coinsOf(liveRows(server)[0]), 300);
  const r = await B.sync.resolve(1, 'local');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'conflict');
  const again = B.sync.conflicts();
  assert.equal(again.length, 1, 'se vuelve a preguntar');
  assert.equal(again[0].remote.data.coins, 300, 'con la versión nueva de la nube');
  same(await B.sync.resolve(1, 'local'), { ok: true });
  assert.equal(coinsOf(liveRows(server)[0]), 200);
  assert.equal(backupOf(B, 1).meta.coins, 300);
});

test('borrada en la nube con cambios aquí: CONSERVAR COMO NUEVA', async () => {
  const { A, B, server, clock } = await twoDevices();
  B.client.setOffline(true);
  B.write(1, { coins: 7 });
  A.saves.remove(1);
  A.sync.enqueue();
  await clock.advance(2000);
  assert.equal(liveRows(server).length, 0, 'A la borró en la nube');
  B.client.setOffline(false); B.online(); await clock.advance(2000);
  const c = B.sync.conflicts();
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, 'remoteDeleted');
  const oldId = B.saves.get(1).id;
  same(await B.sync.resolve(1, 'local'), { ok: true });
  await clock.advance(2000);
  assert.notEqual(B.saves.get(1).id, oldId);
  assert.equal(B.saves.get(1).meta.coins, 7);
  const live = liveRows(server);
  assert.equal(live.length, 1);
  assert.equal(coinsOf(live[0]), 7);
});

test('borrada en la nube con cambios aquí: ACEPTAR BORRADO (queda respaldada)', async () => {
  const { A, B, clock } = await twoDevices();
  B.client.setOffline(true);
  B.write(1, { coins: 7 });
  A.saves.remove(1);
  A.sync.enqueue();
  await clock.advance(2000);
  B.client.setOffline(false); B.online(); await clock.advance(2000);
  same(await B.sync.resolve(1, 'remote'), { ok: true });
  assert.equal(B.saves.get(1), null);
  assert.equal(backupOf(B, 1).meta.coins, 7);
  assert.ok(B.events.removed.includes(1));
  same(B.saves.deleted(), [], 'no se manda otro borrado');
});

test('borrada en la nube sin cambios aquí: se respalda y se quita', async () => {
  const { A, B, clock } = await twoDevices();
  A.saves.remove(1);
  A.sync.enqueue();
  await clock.advance(2000);
  await B.sync.reconcile(); await clock.advance(10);
  assert.equal(B.saves.get(1), null);
  assert.equal(backupOf(B, 1).meta.coins, 10);
  assert.ok(B.events.removed.includes(1));
  assert.equal(B.sync.conflicts().length, 0);
});

test('ranura local ocupada por otra partida que la de la nube: conflicto, no sustitución', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const A = makeDevice(server, clock, { owner: USER.id });
  A.client.signIn(USER);
  A.saves.create(1, 'DE A');
  A.write(1, { coins: 1 });
  await clock.advance(2000);
  const B = makeDevice(server, clock, { owner: USER.id });
  B.client.setOffline(true);
  B.client.signIn(USER);
  B.saves.create(1, 'DE B');
  B.write(1, { coins: 2 });
  await clock.advance(2000);
  B.client.setOffline(false); B.online(); await clock.advance(2000);
  const c = B.sync.conflicts();
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, 'slotTaken');
  assert.equal(B.saves.get(1).name, 'DE B', 'la local sigue en su sitio');
  assert.equal(liveRows(server).length, 1);
  assert.equal(liveRows(server)[0].name, 'DE A', 'la de la nube también');
  same(await B.sync.resolve(1, 'both'), { ok: true });
  await clock.advance(2000);
  assert.equal(B.saves.get(1).name, 'DE A');
  assert.equal(B.saves.get(2).name, 'DE B');
  assert.equal(liveRows(server).length, 2);
});

test('la ranura ocupada: USAR ESTA respalda y borra la de la nube; la local sube', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const A = makeDevice(server, clock, { owner: USER.id });
  A.client.signIn(USER);
  A.saves.create(1, 'DE A');
  A.write(1, { coins: 1 });
  await clock.advance(2000);
  const B = makeDevice(server, clock, { owner: USER.id });
  B.saves.create(1, 'DE B');
  B.client.signIn(USER);
  await clock.advance(2000);
  assert.equal(B.sync.conflicts()[0].kind, 'slotTaken');
  same(await B.sync.resolve(1, 'local'), { ok: true });
  await clock.advance(2000);
  const live = liveRows(server);
  assert.equal(live.length, 1);
  assert.equal(live[0].name, 'DE B');
  assert.equal(backupOf(B, 1).name, 'DE A', 'la de la nube queda respaldada en este dispositivo');
});

test('no se resuelve en mitad del bucle', async () => {
  const s = await makeConflict();
  // canTouch falso simula estar jugando en esa ranura
  const { MD } = require('./helpers/devices.js');
  const crypto = require('node:crypto');
  const saves = s.B.saves;
  const sync = MD.makeSync({ saves, cloud: s.B.client, clock: s.clock, uuid: () => crypto.randomUUID(), onOnline() {}, hooks: { canTouch: () => false } });
  sync.start();
  await sync.reconcile(); await s.clock.advance(10);
  assert.equal(sync.conflicts().length, 1);
  same(await sync.resolve(1, 'remote'), { ok: false, error: 'invalid' });
  assert.equal(saves.get(1).meta.coins, 200, 'no se toca la partida en juego');
});
