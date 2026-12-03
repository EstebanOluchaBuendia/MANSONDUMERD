'use strict';
// S06 · Función account desplegada en producción (GUIA-ESTEBAN paso 5).
//   node --env-file=.env --test tests/cloud/account.test.js
// Solo cuentas zz_, borradas por id. Cada ejecución gasta 3 registros (límite 10/h por IP) y 11 recuperaciones
// (límite 20/h por IP): si se repite dentro de la misma hora, las pruebas que choquen con el límite se omiten.
// `full`, el cambio de INVITE_CODE y el fallo al crear el perfil se prueban sin red en tests/account-logic.test.js.
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { skipCloud, makeCloud } = require('../helpers/cloud.js');

const SKIP = skipCloud();
const ORIGIN = process.env.ACCOUNT_TEST_ORIGIN || 'http://localhost:8080';
const FORMAT = /^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){4}$/;

describe('función account', { skip: SKIP }, () => {
  const cloud = SKIP ? null : makeCloud();
  let L;
  let reg = null; // cuenta creada por el registro real: { username, email, password, id, code, refresh }

  before(async () => {
    L = await import(pathToFileURL(path.join(__dirname, '..', '..', 'supabase', 'functions', 'account', 'logic.js')).href);
  });
  after(async () => {
    const left = await cloud.cleanup();
    assert.deepEqual(left, [], `queda algo sin borrar: ${left.join(', ')}`);
  });

  async function fn(body, { token, origin = ORIGIN } = {}) {
    const headers = { apikey: cloud.env.publishable, 'Content-Type': 'application/json', Origin: origin };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${cloud.env.url}/functions/v1/account`, { method: 'POST', headers, body: JSON.stringify(body) });
    let data = null;
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    return { status: res.status, data, headers: res.headers };
  }
  // Un límite por IP de una ejecución anterior (misma hora) no es un fallo de la función
  const limited = (t, r) => {
    if (r.data && r.data.error === 'limit') { t.skip('límite por IP alcanzado: repite dentro de una hora'); return true; }
    return false;
  };
  const profileId = async username => {
    const r = await cloud.rest(`profiles?select=id&username=eq.${username}`, { key: 'secret' });
    return r.data && r.data[0] ? r.data[0].id : null;
  };
  // Cuenta zz_ preparada como lo haría el registro (sin gastar el límite de registros)
  async function seedAccount() {
    const s = await cloud.makeSession();
    const code = L.makeRecoveryCode(crypto.getRandomValues(new Uint8Array(13)));
    const p = await cloud.rest('profiles', { method: 'POST', key: 'secret', body: { id: s.id, username: s.username } });
    assert.equal(p.ok, true, `perfil: ${p.status}`);
    const sec = await cloud.rest('account_secrets', { method: 'POST', key: 'secret', body: { user_id: s.id, recovery_hash: `\\x${await L.hashCode(code)}` } });
    assert.equal(sec.ok, true, `secreto: ${sec.status}`);
    return { ...s, code };
  }

  test('la función está desplegada y rechaza orígenes no permitidos', async () => {
    const evil = await fn({ action: 'register' }, { origin: 'https://malo.example' });
    assert.notEqual(evil.status, 404, 'la función account no está desplegada (GUIA paso 5)');
    assert.equal(evil.status, 403);
    assert.equal(evil.headers.get('access-control-allow-origin'), null);
    const junk = await fn({ action: 'nada' });
    assert.equal(junk.status, 400);
    assert.equal(junk.headers.get('access-control-allow-origin'), ORIGIN, `${ORIGIN} debe estar en ALLOWED_ORIGINS`);
  });

  test('registro: invitación mala no crea nada; buena crea cuenta y se entra; repetido es taken', async t => {
    const u = cloud.newCredentials();
    const bad = await fn({ action: 'register', username: u.username, password: u.password, invite: `${cloud.env.invite}x` });
    if (limited(t, bad)) return;
    assert.equal(bad.data.error, 'invite');
    assert.equal(await profileId(u.username), null, '0 usuarios nuevos');
    assert.equal((await cloud.login(u)).ok, false);

    const good = await fn({ action: 'register', username: u.username.toUpperCase(), password: u.password, invite: cloud.env.invite });
    if (limited(t, good)) return;
    assert.equal(good.status, 200, JSON.stringify(good.data));
    assert.match(good.data.recoveryCode, FORMAT);
    const id = await profileId(u.username);
    assert.ok(id, 'perfil creado con el usuario en minúsculas');
    await cloud.adopt(id); // se borra al final
    const login = await cloud.login(u);
    assert.equal(login.ok, true, 'se entra con usuario y contraseña');
    const secret = await cloud.rest(`account_secrets?select=recovery_hash&user_id=eq.${id}`, { key: 'secret' });
    assert.equal(secret.data[0].recovery_hash, `\\x${await L.hashCode(good.data.recoveryCode)}`, 'solo el hash del código');
    reg = { ...u, id, code: good.data.recoveryCode, refresh: login.data.refresh_token };

    const again = await fn({ action: 'register', username: u.username, password: 'otra-contraseña', invite: cloud.env.invite });
    if (limited(t, again)) return;
    assert.equal(again.data.error, 'taken');
  });

  test('recuperar: código y contraseña nuevos, la sesión anterior no renueva, el código viejo no sirve', async t => {
    if (!reg) { t.skip('necesita la cuenta del registro'); return; }
    const password = `${cloud.newCredentials().password}`;
    const r = await fn({ action: 'recover', username: reg.username.toUpperCase(), code: reg.code.toLowerCase().replaceAll('-', ' '), password });
    if (limited(t, r)) return;
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.match(r.data.recoveryCode, FORMAT);
    assert.notEqual(r.data.recoveryCode, reg.code);
    assert.equal((await cloud.refresh(reg.refresh)).ok, false, 'la sesión anterior ya no se renueva');
    assert.equal((await cloud.login(reg)).ok, false, 'la contraseña vieja ya no vale');
    assert.equal((await cloud.login({ ...reg, password })).ok, true, 'la nueva sí');
    const old = await fn({ action: 'recover', username: reg.username, code: reg.code, password: `${password}x` });
    if (limited(t, old)) return;
    assert.equal(old.data.error, 'invalid');
    reg = { ...reg, password, code: r.data.recoveryCode };
  });

  test('recuperar: dos a la vez con el mismo código, solo una gana', async t => {
    if (!reg) { t.skip('necesita la cuenta del registro'); return; }
    const pa = `${cloud.newCredentials().password}a`;
    const pb = `${cloud.newCredentials().password}b`;
    const [a, b] = await Promise.all([
      fn({ action: 'recover', username: reg.username, code: reg.code, password: pa }),
      fn({ action: 'recover', username: reg.username, code: reg.code, password: pb }),
    ]);
    if (limited(t, a) || limited(t, b)) return;
    assert.deepEqual([a.data.ok, b.data.ok].sort(), [false, true], JSON.stringify([a.data, b.data]));
    const winner = a.data.ok ? pa : pb;
    assert.equal((await cloud.login({ ...reg, password: winner })).ok, true);
  });

  test('recuperar: la 6.ª en una hora es limit; usuario inexistente y código malo responden igual', async t => {
    const S = await seedAccount();
    const wrong = '2222-2222-2222-2222-2222';
    const ghost = await fn({ action: 'recover', username: cloud.newCredentials().username, code: wrong, password: 'contraseña-nueva' });
    if (limited(t, ghost)) return;
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await fn({ action: 'recover', username: S.username, code: wrong, password: 'contraseña-nueva' }));
    assert.deepEqual({ s: ghost.status, d: ghost.data }, { s: answers[0].status, d: answers[0].data }, 'no revela si el usuario existe');
    assert.deepEqual(answers.map(a => a.data.error), ['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'limit']);
    assert.equal((await cloud.login(S)).ok, true, 'los intentos fallidos no cambian nada');
  });

  test('borrar cuenta: sin sesión, contraseña mala y buena (desaparecen sus filas)', async () => {
    const D = await seedAccount();
    const save = await cloud.rpc('save_put', {
      p_id: crypto.randomUUID(), p_slot: 1, p_name: 'A BORRAR', p_base_rev: 0, p_data: '{"coins":1}', p_summary: null,
    }, { token: D.token });
    assert.deepEqual(save.data, { status: 'ok', rev: 1 });
    assert.equal((await fn({ action: 'delete', password: D.password })).data.error, 'session');
    assert.equal((await fn({ action: 'delete', password: `${D.password}x` }, { token: D.token })).data.error, 'invalid');
    assert.ok(await profileId(D.username), 'con la contraseña mala no se borra nada');
    const ok = await fn({ action: 'delete', password: D.password }, { token: D.token });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    for (const q of [`profiles?select=id&id=eq.${D.id}`, `account_secrets?select=user_id&user_id=eq.${D.id}`, `saves?select=id&user_id=eq.${D.id}`]) {
      const r = await cloud.rest(q, { key: 'secret' });
      assert.deepEqual(r.data, [], `${q.split('?')[0]} sin filas`);
    }
    const gone = await cloud.call(`/auth/v1/admin/users/${D.id}`, { key: 'secret' });
    assert.equal(gone.status, 404, 'el usuario ya no existe');
  });
});
