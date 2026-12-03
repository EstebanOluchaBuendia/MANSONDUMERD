'use strict';
// S11: primer acceso (partidas de invitado -> cuenta) y cierre de sesión, contra una nube falsa compartida.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeClock, makeServer, makeDevice } = require('./helpers/devices.js');

const U = { id: '11111111-2222-4333-8444-555555555555', username: 'zz_prueba1' };
const V = { id: '99999999-2222-4333-8444-555555555555', username: 'zz_prueba2' };
const plain = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
const live = (server, user = U) => [...server.rows.values()].filter(r => r.user === user.id && !r.deleted);
const keys = dev => { const out = []; for (let i = 0; i < dev.storage.length; i++) out.push(dev.storage.key(i)); return out.sort(); };
const keysOf = (dev, o) => keys(dev).filter(k => k.includes(`:${o}`));

function guestWithThree(server, clock) {
  const d = makeDevice(server, clock); // propietario: invitado
  const ids = [1, 2, 3].map(n => { const r = d.saves.create(n, `INVITADO ${n}`); d.write(n, { coins: n * 10 }); d.saves.setGhost(n, { time: n, frames: [] }); return r.id; });
  d.saves.setActive(2);
  return { d, ids };
}

test('3 de invitado y cuenta vacía: las mismas 3 con el mismo id; se quitan de invitado al confirmarse', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const { d, ids } = guestWithThree(server, clock);
  d.client.signIn(U);
  const r = await d.sync.adoptGuest();
  assert.equal(r.ok, true);
  same(r.moved, [1, 2, 3]);
  same([1, 2, 3].map(n => d.saves.get(n).id), ids, 'mismo id y misma ranura');
  same(live(server).map(x => x.id).sort(), [...ids].sort());
  assert.equal(d.saves.owner(), U.id);
  same([1, 2, 3].map(n => d.saves.peek('guest', n)), [null, null, null], 'ya no están como invitado');
  same(d.saves.ghost(3), { time: 3, frames: [] }, 'el fantasma va con la partida');
  assert.equal(d.saves.active(), 2, 'la ranura abierta sigue siendo la misma');
  assert.ok(d.events.owner.includes(U.id), 'la fachada recarga la partida');
  assert.equal(d.sync.status(1), 'cloud');
});

test('corte tras la 2.ª y repetir: 3 partidas, no 5', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const { d, ids } = guestWithThree(server, clock);
  d.client.signIn(U);
  let puts = 0;
  d.client.hook = op => (op === 'put' && ++puts === 3 ? { ok: false, error: 'network' } : null);
  const first = await d.sync.adoptGuest();
  assert.equal(first.ok, false);
  assert.equal(first.error, 'network');
  same([1, 2, 3].map(n => Boolean(d.saves.peek('guest', n))), [false, false, true], 'la 3.ª sigue como invitado');
  d.client.hook = null;
  const again = await d.sync.adoptGuest();
  assert.equal(again.ok, true);
  await clock.advance(3000);
  assert.equal(live(server).length, 3, '3 en la nube, no 5');
  same([1, 2, 3].map(n => d.saves.get(n).id), ids);
  same([1, 2, 3].map(n => d.saves.peek('guest', n)), [null, null, null]);
});

test('si no caben: por cada una, sustituir (confirmando) o dejar como invitado', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  // La cuenta ya tiene 3 partidas (de otro dispositivo)
  const other = makeDevice(server, clock, { owner: U.id });
  other.client.signIn(U);
  for (const n of [1, 2, 3]) { other.saves.create(n, `CUENTA ${n}`); other.write(n, { coins: 1000 + n }); }
  await clock.advance(3000);
  assert.equal(live(server).length, 3);

  const d = makeDevice(server, clock);
  d.saves.create(1, 'INVITADO 1'); d.write(1, { coins: 1 });
  d.saves.create(2, 'INVITADO 2'); d.write(2, { coins: 2 });
  d.client.signIn(U);
  const asked = [];
  const r = await d.sync.adoptGuest(async ({ slot, occupant }) => { asked.push([slot, occupant.name]); return slot === 1 ? 'keep' : 'replace'; });
  assert.equal(r.ok, true);
  same(asked, [[1, 'CUENTA 1'], [2, 'CUENTA 2']], 'se pregunta por cada una');
  same(r.kept, [1]);
  assert.equal(d.saves.peek('guest', 1).name, 'INVITADO 1', 'la que se deja sigue como invitado');
  assert.equal(d.saves.peek('guest', 2), null);
  assert.equal(d.saves.get(2).name, 'INVITADO 2', 'la sustituida');
  const names = live(server).map(x => x.name).sort();
  same(names, ['CUENTA 1', 'CUENTA 3', 'INVITADO 2']);
  const backup = JSON.parse(d.storage.getItem(`md3:backup:${U.id}:2`));
  assert.equal(backup.name, 'CUENTA 2', 'la sustituida de la cuenta queda respaldada');
  assert.equal(d.saves.get(1).name, 'CUENTA 1', 'las demás de la cuenta se descargan');
  assert.equal(d.saves.get(3).name, 'CUENTA 3');
});

test('segundo navegador: al entrar descarga las que faltan y conserva la ranura', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const a = makeDevice(server, clock, { owner: U.id });
  a.client.signIn(U);
  a.saves.create(1, 'UNO'); a.write(1, { coins: 1 });
  a.saves.create(3, 'TRES'); a.write(3, { coins: 3 });
  await clock.advance(3000);
  const b = makeDevice(server, clock);
  b.client.signIn(U);
  const r = await b.sync.adoptGuest();
  assert.equal(r.ok, true);
  assert.equal(b.saves.get(1).id, a.saves.get(1).id);
  assert.equal(b.saves.get(2), null);
  assert.equal(b.saves.get(3).id, a.saves.get(3).id, 'en la misma ranura');
  assert.equal(b.saves.get(3).meta.coins, 3);
  assert.equal(b.sync.status(3), 'cloud');
});

test('salir con todo subido: no queda nada de la cuenta y siguen las de invitado', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const d = makeDevice(server, clock);
  d.saves.create(3, 'MÍA'); d.write(3, { coins: 3 });
  d.saves.setActive(3);
  // Una cuenta que ya tenía la ranura 3 ocupada: la de invitado se queda como invitado
  const other = makeDevice(server, clock, { owner: U.id });
  other.client.signIn(U);
  for (const n of [1, 2, 3]) { other.saves.create(n, `CUENTA ${n}`); other.write(n, { coins: n }); }
  await clock.advance(3000);
  d.client.signIn(U);
  await d.sync.adoptGuest(async () => 'keep');
  d.saves.open(1);
  d.write(1, { coins: 99 });
  await clock.advance(3000);
  const guestBefore = keysOf(d, 'guest').map(k => [k, d.storage.getItem(k)]);
  const r = await d.sync.logout();
  same(r, { ok: true });
  same(keysOf(d, U.id), [], 'ninguna clave md3:*:<uid>:* ni md3:index|deleted:<uid>');
  same(keysOf(d, 'guest').map(k => [k, d.storage.getItem(k)]), guestBefore, 'las de invitado intactas');
  assert.equal(d.saves.owner(), 'guest');
  assert.equal(d.saves.active(), 3, 'el invitado conserva su ranura activa');
  assert.equal(JSON.parse(live(server).find(x => x.slot === 1).json).coins, 99, 'se subió antes de salir');
  assert.equal(d.client.user(), null);
});

test('salir con cambios sin subir: pending; con force se pierden', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const d = makeDevice(server, clock, { owner: U.id });
  d.client.signIn(U);
  d.saves.create(1, 'UNO'); d.write(1, { coins: 1 });
  await clock.advance(3000);
  d.client.setOffline(true);
  d.write(1, { coins: 2 });
  same(await d.sync.logout(), { ok: false, error: 'pending' });
  assert.equal(d.saves.owner(), U.id, 'CANCELAR: no se toca nada');
  assert.equal(d.saves.get(1).meta.coins, 2);
  same(await d.sync.logout(true), { ok: true });
  same(keysOf(d, U.id), []);
});

test('respuesta tardía tras salir: no escribe nada', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const d = makeDevice(server, clock, { owner: U.id });
  d.client.signIn(U);
  d.saves.create(1, 'UNO');
  let release;
  d.client.hook = async op => { if (op === 'put') await new Promise(r => { release = r; }); return null; };
  d.write(1, { coins: 5 });
  await clock.advance(1600); // la subida está en marcha
  assert.ok(release);
  await d.sync.logout(true);
  const before = keys(d).map(k => [k, d.storage.getItem(k)]);
  release();
  await clock.advance(5000);
  same(keys(d).map(k => [k, d.storage.getItem(k)]), before, 'la respuesta no escribe nada');
  same(keysOf(d, U.id), []);
});

test('cambiar de cuenta: cada una conserva su ranura activa', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const d = makeDevice(server, clock);
  d.saves.create(2, 'INVITADO'); d.write(2, { coins: 1 });
  d.saves.setActive(2);
  const full = makeDevice(server, clock, { owner: V.id }); // V tiene las 3 ranuras ocupadas: no cabe
  full.client.signIn(V);
  for (const n of [1, 2, 3]) { full.saves.create(n, `DE V ${n}`); full.write(n, { coins: n }); }
  await clock.advance(3000);
  d.client.signIn(V);
  await d.sync.adoptGuest(async () => 'keep');
  d.saves.setActive(3);
  await d.sync.logout();
  assert.equal(d.saves.active(), 2, 'el invitado vuelve a su ranura');
  d.client.signIn(U);
  await d.sync.adoptGuest(async () => 'keep');
  assert.equal(d.saves.active(), 2, 'la nueva cuenta abre la partida que se movió del invitado');
  await d.sync.logout();
  assert.equal(d.saves.active(), null, 'el invitado ya no tiene esa partida: se movió a U');
});

test('borrar la cuenta también limpia sus copias locales', async () => {
  const clock = fakeClock();
  const server = makeServer(clock);
  const d = makeDevice(server, clock, { owner: U.id });
  d.client.signIn(U);
  d.saves.create(1, 'UNO'); d.write(1, { coins: 1 });
  await clock.advance(3000);
  // El servidor confirmó el borrado de la cuenta: la sesión ya no existe
  for (const r of server.rows.values()) server.rows.delete(r.id);
  await d.client.logout();
  same(await d.sync.logout(true), { ok: true });
  same(keysOf(d, U.id), []);
  assert.equal(d.saves.owner(), 'guest');
});
