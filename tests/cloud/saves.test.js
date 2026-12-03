'use strict';
// S05 · Tablas, permisos y funciones SQL (supabase/migrations/0001_saves.sql) contra producción.
//   node --env-file=.env --test tests/cloud/saves.test.js
// Usuarios A y B son cuentas zz_ desechables; todo se borra por id al terminar. Sin variables, se omite.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { skipCloud, makeCloud } = require('../helpers/cloud.js');

const SKIP = skipCloud();
const LIMIT = 131072;

describe('partidas en la nube: save_put, save_delete y permisos', { skip: SKIP }, () => {
  const cloud = SKIP ? null : makeCloud();
  let A, B;

  before(async () => {
    A = await cloud.makeSession();
    B = await cloud.makeSession();
  });
  after(async () => {
    const left = await cloud.cleanup();
    assert.deepEqual(left, [], `queda algo sin borrar: ${left.join(', ')}`);
  });

  const put = (who, { id, slot = 1, name = 'PRUEBA', base = 0, data = { coins: 1 }, summary = { floor: 1 } }) =>
    cloud.rpc('save_put', {
      p_id: id, p_slot: slot, p_name: name, p_base_rev: base,
      p_data: typeof data === 'string' ? data : JSON.stringify(data), p_summary: summary,
    }, { token: who && who.token });
  const del = (who, id, base) => cloud.rpc('save_delete', { p_id: id, p_base_rev: base }, { token: who && who.token });
  const row = (who, id) => cloud.rest(`saves?id=eq.${id}&select=id,user_id,mode,slot,name,rev,data,deleted_at`, { token: who && who.token });
  const asSecret = id => cloud.rest(`saves?id=eq.${id}&select=rev,data,deleted_at`, { key: 'secret' });
  const err = r => `${r.status} ${(r.data && (r.data.message || r.data.code)) || ''}`;

  test('A guarda; repetir la misma petición es ok; otra con la misma base es conflicto', async () => {
    const id = crypto.randomUUID();
    const first = await put(A, { id, data: { coins: 10 } });
    assert.equal(first.ok, true, err(first));
    assert.deepEqual(first.data, { status: 'ok', rev: 1 });

    const again = await put(A, { id, data: { coins: 10 } });
    assert.deepEqual(again.data, { status: 'ok', rev: 1 }, 'una respuesta perdida no crea conflicto ni duplicado');

    const other = await put(A, { id, data: { coins: 99 } });
    assert.deepEqual(other.data, { status: 'conflict', rev: 1, deleted: false });

    const next = await put(A, { id, base: 1, data: { coins: 11 } });
    assert.deepEqual(next.data, { status: 'ok', rev: 2 });
    const r = await row(A, id);
    assert.equal(r.data.length, 1);
    assert.equal(r.data[0].mode, 'solo');
    assert.deepEqual(r.data[0].data, { coins: 11 });
  });

  test('B y anónimo no leen ni cambian la fila de A; el id de A no revela si existe', async () => {
    const A = await cloud.makeSession(); // cuenta propia: ranuras libres
    const id = crypto.randomUUID();
    assert.deepEqual((await put(A, { id, data: { secret: 'de A' } })).data, { status: 'ok', rev: 1 });

    const readB = await row(B, id);
    assert.equal(readB.ok, true);
    assert.deepEqual(readB.data, [], 'B no ve la fila de A');
    const readAnon = await row(null, id);
    assert.equal(readAnon.ok, false, 'anónimo no lee la tabla');

    // B con el id de A y con un id que no existe: misma respuesta
    const withA = await put(B, { id, base: 1, data: { coins: 666 } });
    const withNone = await put(B, { id: crypto.randomUUID(), base: 1, data: { coins: 666 } });
    assert.equal(withA.ok, false);
    assert.equal(err(withA), err(withNone), 'la respuesta no distingue si el id existe');
    const delA = await del(B, id, 1);
    const delNone = await del(B, crypto.randomUUID(), 1);
    assert.equal(delA.ok, false);
    assert.equal(err(delA), err(delNone));
    const takeover = await put(B, { id, base: 0, data: { coins: 666 } });
    assert.equal(takeover.ok, false, 'B no puede apropiarse del id de A');

    const anonPut = await put(null, { id, base: 1, data: { coins: 666 } });
    assert.equal(anonPut.ok, false, 'anónimo no puede llamar a save_put');

    const s = await asSecret(id);
    assert.deepEqual(s.data[0].data, { secret: 'de A' }, 'la fila de A sigue intacta');
    assert.equal(s.data[0].rev, 1);
  });

  test('INSERT/UPDATE/DELETE directos rechazados; coop imposible desde el navegador', async () => {
    const A = await cloud.makeSession();
    const id = crypto.randomUUID();
    assert.deepEqual((await put(A, { id })).data, { status: 'ok', rev: 1 });
    const ins = await cloud.rest('saves', {
      method: 'POST', token: A.token,
      body: { id: crypto.randomUUID(), user_id: A.id, mode: 'coop', slot: 2, name: 'COOP', rev: 1, data: {} },
    });
    assert.equal(ins.ok, false, `INSERT directo: ${err(ins)}`);
    const upd = await cloud.rest(`saves?id=eq.${id}`, { method: 'PATCH', token: A.token, body: { rev: 99, mode: 'coop' } });
    assert.equal(upd.ok, false, `UPDATE directo: ${err(upd)}`);
    const rm = await cloud.rest(`saves?id=eq.${id}`, { method: 'DELETE', token: A.token });
    assert.equal(rm.ok, false, `DELETE directo: ${err(rm)}`);
    const anonIns = await cloud.rest('saves', { method: 'POST', body: { id: crypto.randomUUID(), user_id: A.id, slot: 3, name: 'X', rev: 1, data: {} } });
    assert.equal(anonIns.ok, false);
    for (const table of ['profiles', 'account_secrets', 'auth_attempts']) {
      const w = await cloud.rest(table, { method: 'POST', token: A.token, body: {} });
      assert.equal(w.ok, false, `${table}: escritura directa rechazada`);
    }
    for (const table of ['account_secrets', 'auth_attempts']) {
      const r = await cloud.rest(`${table}?select=*`, { token: A.token });
      assert.equal(r.ok, false, `${table}: A no puede leerla`);
    }
    const s = await asSecret(id);
    assert.equal(s.data[0].rev, 1);
    const coop = await cloud.rest(`saves?user_id=eq.${A.id}&mode=eq.coop&select=id`, { key: 'secret' });
    assert.deepEqual(coop.data, [], 'no existe ninguna partida coop de A');
  });

  test('131073 bytes: error y la fila anterior intacta', async () => {
    const A = await cloud.makeSession();
    const id = crypto.randomUUID();
    assert.deepEqual((await put(A, { id, slot: 2, data: { coins: 5 } })).data, { status: 'ok', rev: 1 });
    const make = bytes => `{"pad":"${'x'.repeat(bytes - 10)}"}`;
    assert.equal(Buffer.byteLength(make(LIMIT + 1)), LIMIT + 1);
    const big = await put(A, { id, slot: 2, base: 1, data: make(LIMIT + 1) });
    assert.equal(big.ok, false, 'más de 128 KB se rechaza');
    const s = await asSecret(id);
    assert.equal(s.data[0].rev, 1);
    assert.deepEqual(s.data[0].data, { coins: 5 });
    const exact = await put(A, { id, slot: 2, base: 1, data: make(LIMIT) });
    assert.deepEqual(exact.data, { status: 'ok', rev: 2 }, 'justo 131072 bytes cabe');
  });

  test('segunda partida viva en la misma ranura: conflicto', async () => {
    const A = await cloud.makeSession();
    const one = crypto.randomUUID();
    assert.deepEqual((await put(A, { id: one, slot: 3, name: 'PRIMERA' })).data, { status: 'ok', rev: 1 });
    const two = await put(A, { id: crypto.randomUUID(), slot: 3, name: 'SEGUNDA' });
    assert.equal(two.ok, true, err(two));
    assert.equal(two.data.status, 'conflict');
    // Al borrar la primera, la ranura queda libre
    assert.deepEqual((await del(A, one, 1)).data, { status: 'ok', rev: 2 });
    const three = await put(A, { id: crypto.randomUUID(), slot: 3, name: 'TERCERA' });
    assert.deepEqual(three.data, { status: 'ok', rev: 1 });
  });

  test('borrar deja marca; guardar con versión vieja: conflicto con deleted', async () => {
    const target = crypto.randomUUID();
    const B2 = await cloud.makeSession(); // cuenta limpia: no depende de las ranuras que usaron otras pruebas
    assert.deepEqual((await put(B2, { id: target, data: { coins: 3 } })).data, { status: 'ok', rev: 1 });
    const stale = await del(B2, target, 0);
    assert.deepEqual(stale.data, { status: 'conflict', rev: 1, deleted: false });
    assert.deepEqual((await del(B2, target, 1)).data, { status: 'ok', rev: 2 });
    assert.deepEqual((await del(B2, target, 1)).data, { status: 'ok', rev: 2 }, 'repetir el borrado no falla');
    const mark = await row(B2, target);
    assert.ok(mark.data[0].deleted_at, 'queda la marca de borrado');
    const late = await put(B2, { id: target, base: 1, data: { coins: 4 } });
    assert.deepEqual(late.data, { status: 'conflict', rev: 2, deleted: true });
  });

  test('dos save_put simultáneos con la misma base: gana exactamente uno', async () => {
    const id = crypto.randomUUID();
    const C = await cloud.makeSession();
    assert.equal((await put(C, { id, data: { coins: 0 } })).data.rev, 1);
    const results = await Promise.all([1, 2, 3, 4].map(n => put(C, { id, base: 1, data: { coins: n } })));
    const statuses = results.map(r => r.data && r.data.status).sort();
    assert.deepEqual(statuses, ['conflict', 'conflict', 'conflict', 'ok'], JSON.stringify(results.map(r => r.data)));
    const s = await asSecret(id);
    assert.equal(s.data[0].rev, 2);
  });

  test('attempt_hit y revoke_sessions: solo service_role; la 11.ª llamada con límite 10 es false', async () => {
    const key = cloud.attemptKey();
    const byA = await cloud.rpc('attempt_hit', { p_key: key, p_limit: 10, p_seconds: 3600 }, { token: A.token });
    assert.equal(byA.ok, false, 'A no puede llamar a attempt_hit');
    const anon = await cloud.rpc('attempt_hit', { p_key: key, p_limit: 10, p_seconds: 3600 });
    assert.equal(anon.ok, false);
    const revA = await cloud.rpc('revoke_sessions', { p_user: B.id }, { token: A.token });
    assert.equal(revA.ok, false, 'A no puede cerrar las sesiones de B');

    const answers = [];
    for (let i = 0; i < 11; i++) {
      const r = await cloud.rpc('attempt_hit', { p_key: key, p_limit: 10, p_seconds: 3600 }, { key: 'secret' });
      assert.equal(r.ok, true, err(r));
      answers.push(r.data);
    }
    assert.deepEqual(answers, [...Array(10).fill(true), false]);
  });

  test('revoke_sessions invalida el refresco', async () => {
    const D = await cloud.makeSession();
    assert.equal((await cloud.refresh(D.refreshToken)).ok, true);
    const D2 = await cloud.login(D); // otra sesión del mismo usuario
    const r = await cloud.rpc('revoke_sessions', { p_user: D.id }, { key: 'secret' });
    assert.equal(r.ok, true, err(r));
    assert.equal((await cloud.refresh(D2.data.refresh_token)).ok, false, 'tras revoke_sessions el refresco no sirve');
  });
});
