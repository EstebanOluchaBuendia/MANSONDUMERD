'use strict';
// Función account: lógica pura y manejador con dependencias falsas (sin red ni secretos reales).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', 'account', 'logic.js')).href);

const ENV = {
  SUPABASE_URL: 'https://falso.supabase.co',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_falsa' }),
  SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_falsa' }),
  INVITE_CODE: 'invitacion-de-prueba',
  ACCOUNT_DOMAIN: 'players.invalid',
  ALLOWED_ORIGINS: 'http://localhost:8080, https://juego.example',
  PEPPER: 'pimienta-de-prueba',
  MAX_ACCOUNTS: '3',
};
const ORIGIN = 'http://localhost:8080';
const IP = '203.0.113.77';

// Supabase de mentira en memoria
function fakeDeps({ existing = 0, failProfile = false } = {}) {
  const users = new Map();     // id -> { email, password }
  const profiles = new Map();  // username -> id
  const secrets = new Map();   // id -> hash
  const hits = new Map();
  const calls = [];
  let n = 0;
  const tick = () => new Promise(r => setImmediate(r)); // las llamadas reales son asíncronas: permite carreras
  return {
    users, profiles, secrets, calls,
    countAccounts: async () => { await tick(); return existing + profiles.size; },
    createUser: async ({ email, password }) => {
      calls.push('createUser');
      await tick();
      if ([...users.values()].some(u => u.email === email)) return { error: 'taken' };
      const id = `u${++n}`;
      users.set(id, { email, password });
      return { id };
    },
    deleteUser: async id => {
      calls.push('deleteUser');
      users.delete(id);
      for (const [k, v] of profiles) if (v === id) profiles.delete(k);
      secrets.delete(id);
    },
    insertProfile: async (id, username) => {
      await tick();
      if (failProfile) throw new Error('base de datos caída');
      if (profiles.has(username)) return 'taken';
      profiles.set(username, id);
      return true;
    },
    findProfile: async u => { await tick(); return profiles.get(u) ?? null; },
    insertSecret: async (id, h) => { secrets.set(id, h); },
    getSecret: async id => { await tick(); return secrets.get(id) ?? null; },
    swapSecret: async (id, old, next) => {
      await tick();
      if (secrets.get(id) !== old) return false;
      secrets.set(id, next);
      return true;
    },
    setPassword: async (id, p) => { await tick(); users.get(id).password = p; return true; },
    revokeSessions: async id => { calls.push(`revoke:${id}`); },
    attemptHit: async (key, limit) => { const h = (hits.get(key) || 0) + 1; hits.set(key, h); return h <= limit; },
    userFromToken: async t => (t === 'token-de-u1' && users.has('u1') ? { id: 'u1', email: users.get('u1').email } : null),
    checkPassword: async (email, p) => [...users.values()].some(u => u.email === email && u.password === p),
  };
}

async function setup({ env = ENV, deps = fakeDeps() } = {}) {
  const L = await load();
  const logs = [];
  const handle = L.makeHandler({ env, makeDeps: () => deps, log: m => logs.push(String(m)) });
  const call = (body, extra = {}) => handle({ method: 'POST', origin: ORIGIN, ip: IP, authorization: null, body: JSON.stringify(body), ...extra })
    .then(r => ({ ...r, json: r.body ? JSON.parse(r.body) : null }));
  return { L, deps, logs, handle, call };
}

// ---- Funciones puras ----

test('normalizeUsername', async () => {
  const { normalizeUsername } = await load();
  assert.equal(normalizeUsername(' Esteban '), 'esteban');
  assert.equal(normalizeUsername('zz_abc123'), 'zz_abc123');
  assert.equal(normalizeUsername('ab'), null);
  assert.equal(normalizeUsername('a-b'), null);
  assert.equal(normalizeUsername('a'.repeat(16)), 'a'.repeat(16));
  assert.equal(normalizeUsername('a'.repeat(17)), null);
  assert.equal(normalizeUsername(null), null);
});

test('validPassword cuenta bytes UTF-8 (ñ = 2)', async () => {
  const { validPassword } = await load();
  assert.equal(validPassword('a'.repeat(8)), true);
  assert.equal(validPassword('a'.repeat(72)), true);
  assert.equal(validPassword('a'.repeat(7)), false);
  assert.equal(validPassword('a'.repeat(73)), false);
  assert.equal(validPassword('ñ'.repeat(4)), true, '8 bytes');
  assert.equal(validPassword('ñññ' + 'a'), false, '7 bytes');
  assert.equal(validPassword('ñ'.repeat(36)), true, '72 bytes');
  assert.equal(validPassword('ñ'.repeat(36) + 'a'), false, '73 bytes');
  assert.equal(validPassword(12345678), false);
});

test('makeRecoveryCode y normalizeCode', async () => {
  const { makeRecoveryCode, normalizeCode, ALPHABET } = await load();
  const FORMAT = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}(-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}){4}$/;
  assert.equal(ALPHABET, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ');
  const zero = makeRecoveryCode(new Uint8Array(13));
  assert.equal(zero, '2222-2222-2222-2222-2222');
  const ones = makeRecoveryCode(new Uint8Array(13).fill(255));
  assert.equal(ones, 'ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ', '100 bits a uno: todo el alfabeto al máximo');
  const random = makeRecoveryCode(crypto.getRandomValues(new Uint8Array(13)));
  assert.match(random, FORMAT);
  assert.throws(() => makeRecoveryCode(new Uint8Array(12)), TypeError);
  assert.equal(normalizeCode(random.toLowerCase().replaceAll('-', ' ')), random, 'minúsculas y espacios');
  assert.equal(normalizeCode(` ${random.replaceAll('-', '')} `), random);
  assert.equal(normalizeCode('2222-2222-2222-2222-222'), null, 'corto');
  assert.equal(normalizeCode('0222-2222-2222-2222-2222'), null, '0 no está en el alfabeto');
  assert.equal(normalizeCode(42), null);
});

test('hashCode y safeEqual', async () => {
  const { hashCode, safeEqual } = await load();
  const h = await hashCode('2222-2222-2222-2222-2222');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, await hashCode('2222 2222 2222 2222 2222'.replaceAll(' ', '-')));
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
});

// ---- Manejador con dependencias falsas ----

test('registro: invitación mala no crea nada; buena crea usuario, perfil y hash; repetido es taken', async () => {
  const { L, deps, call, logs } = await setup();
  const bad = await call({ action: 'register', username: 'Pepe', password: 'contraseña', invite: 'otra' });
  assert.equal(bad.json.error, 'invite');
  assert.equal(deps.users.size, 0);
  assert.equal(deps.calls.includes('createUser'), false, 'no se intenta crear nada');

  const ok = await call({ action: 'register', username: ' Pepe ', password: 'contraseña', invite: ENV.INVITE_CODE });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.ok, true);
  assert.match(ok.json.recoveryCode, /^[2-9A-Z]{4}(-[2-9A-Z]{4}){4}$/);
  assert.equal(deps.profiles.get('pepe'), 'u1');
  assert.equal([...deps.users.values()][0].email, 'pepe@players.invalid');
  assert.equal(deps.secrets.get('u1'), await L.hashCode(ok.json.recoveryCode), 'solo se guarda el hash');

  const again = await call({ action: 'register', username: 'PEPE', password: 'otra-contraseña', invite: ENV.INVITE_CODE });
  assert.equal(again.json.error, 'taken');
  assert.equal(deps.users.size, 1);

  const weak = await call({ action: 'register', username: 'juan', password: 'corta', invite: ENV.INVITE_CODE });
  assert.equal(weak.json.error, 'invalid');
  assert.deepEqual(logs, []);
});

test('registro: si falla el perfil, no queda usuario', async () => {
  const deps = fakeDeps({ failProfile: true });
  const { call, logs } = await setup({ deps });
  const r = await call({ action: 'register', username: 'roto', password: 'contraseña', invite: ENV.INVITE_CODE });
  assert.equal(r.status, 500);
  assert.equal(r.json.error, 'unknown');
  assert.equal(deps.users.size, 0, 'el usuario creado se deshace');
  assert.equal(deps.secrets.size, 0);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /contraseña|roto|203\.0\.113/);
});

test('registro: la cuenta MAX+1 es full', async () => {
  const deps = fakeDeps({ existing: 3 });
  const { call } = await setup({ deps });
  const r = await call({ action: 'register', username: 'cuarto', password: 'contraseña', invite: ENV.INVITE_CODE });
  assert.equal(r.json.error, 'full');
  assert.equal(deps.calls.includes('createUser'), false);
});

test('registro: 10 por hora por IP; la 11.ª es limit', async () => {
  const { call } = await setup();
  const answers = [];
  for (let i = 0; i < 11; i++) answers.push((await call({ action: 'register', username: `u${i}x`, password: 'x', invite: 'mala' })).json.error);
  assert.deepEqual(answers, [...Array(10).fill('invite'), 'limit']);
});

test('recuperar: código nuevo, contraseña nueva, sesiones cerradas; el viejo ya no sirve', async () => {
  const { L, deps, call } = await setup();
  const reg = await call({ action: 'register', username: 'ana', password: 'contraseña', invite: ENV.INVITE_CODE });
  const code = reg.json.recoveryCode;
  const r = await call({ action: 'recover', username: 'ANA', code: code.toLowerCase(), password: 'nueva-clave' });
  assert.equal(r.json.ok, true);
  assert.notEqual(r.json.recoveryCode, code);
  assert.equal(deps.users.get('u1').password, 'nueva-clave');
  assert.ok(deps.calls.includes('revoke:u1'), 'cierra las sesiones abiertas');
  assert.equal(deps.secrets.get('u1'), await L.hashCode(r.json.recoveryCode));
  const old = await call({ action: 'recover', username: 'ana', code, password: 'otra-clave' });
  assert.equal(old.json.error, 'invalid');
});

test('recuperar: dos a la vez con el mismo código, solo una gana', async () => {
  const { deps, call } = await setup();
  const code = (await call({ action: 'register', username: 'eva', password: 'contraseña', invite: ENV.INVITE_CODE })).json.recoveryCode;
  const [a, b] = await Promise.all([
    call({ action: 'recover', username: 'eva', code, password: 'clave-a-123' }),
    call({ action: 'recover', username: 'eva', code, password: 'clave-b-123' }),
  ]);
  assert.deepEqual([a.json.ok, b.json.ok].sort(), [false, true]);
  const winner = a.json.ok ? 'clave-a-123' : 'clave-b-123';
  assert.equal(deps.users.get('u1').password, winner, 'la contraseña es la de la que ganó');
});

test('recuperar: 6.ª en una hora es limit; usuario inexistente y código malo responden igual', async () => {
  const { call } = await setup();
  await call({ action: 'register', username: 'luis', password: 'contraseña', invite: ENV.INVITE_CODE });
  const wrong = '2222-2222-2222-2222-2222';
  const ghost = await call({ action: 'recover', username: 'nadie', code: wrong, password: 'nueva-clave' });
  const answers = [];
  for (let i = 0; i < 6; i++) answers.push(await call({ action: 'recover', username: 'luis', code: wrong, password: 'nueva-clave' }));
  assert.deepEqual({ s: ghost.status, b: ghost.body }, { s: answers[0].status, b: answers[0].body });
  assert.deepEqual(answers.map(a => a.json.error), ['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'limit']);
});

test('cambiar INVITE_CODE no afecta a las cuentas existentes', async () => {
  const deps = fakeDeps();
  const first = await setup({ deps });
  const code = (await first.call({ action: 'register', username: 'uno', password: 'contraseña', invite: ENV.INVITE_CODE })).json.recoveryCode;
  const second = await setup({ deps, env: { ...ENV, INVITE_CODE: 'invitacion-cambiada' } });
  const reg = await second.call({ action: 'register', username: 'nuevo', password: 'contraseña', invite: ENV.INVITE_CODE });
  assert.equal(reg.json.error, 'invite', 'la invitación vieja ya no sirve para crear');
  const rec = await second.call({ action: 'recover', username: 'uno', code, password: 'otra-clave' });
  assert.equal(rec.json.ok, true, 'la cuenta existente sigue pudiendo recuperar');
  assert.equal(await deps.checkPassword('uno@players.invalid', 'otra-clave'), true, 'y entrar');
});

test('borrar cuenta: sin sesión, contraseña mala y buena', async () => {
  const { deps, call } = await setup();
  await call({ action: 'register', username: 'borra', password: 'contraseña', invite: ENV.INVITE_CODE });
  assert.equal((await call({ action: 'delete', password: 'contraseña' })).json.error, 'session');
  const auth = { authorization: 'Bearer token-de-u1' };
  assert.equal((await call({ action: 'delete', password: 'mala-clave' }, auth)).json.error, 'invalid');
  assert.equal(deps.users.size, 1);
  const ok = await call({ action: 'delete', password: 'contraseña' }, auth);
  assert.equal(ok.json.ok, true);
  assert.equal(deps.users.size, 0);
  assert.equal(deps.profiles.size, 0);
  assert.equal(deps.secrets.size, 0);
});

test('falta un secreto: 500 y el registro solo contiene su nombre', async () => {
  for (const name of ['PEPPER', 'INVITE_CODE', 'SUPABASE_SECRET_KEYS']) {
    const env = { ...ENV };
    delete env[name];
    const { call, logs } = await setup({ env });
    const r = await call({ action: 'register', username: 'x', password: 'contraseña', invite: ENV.INVITE_CODE });
    assert.equal(r.status, 500);
    assert.deepEqual(r.json, { ok: false, error: 'unknown' });
    assert.equal(logs.length, 1);
    assert.match(logs[0], new RegExp(name));
    for (const v of Object.values(env)) assert.equal(logs[0].includes(v), false, 'ningún valor en el registro');
  }
  const short = await setup({ env: { ...ENV, INVITE_CODE: 'corta' } });
  assert.equal((await short.call({ action: 'register' })).status, 500, 'invitación de menos de 12 caracteres');
  assert.deepEqual(short.logs.length, 1);
  assert.doesNotMatch(short.logs[0], /corta/);
});

test('origen no permitido: 403; preflight permitido: 204 con CORS', async () => {
  const { handle, deps } = await setup();
  const evil = await handle({ method: 'POST', origin: 'https://malo.example', ip: IP, body: JSON.stringify({ action: 'register' }) });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers['Access-Control-Allow-Origin'], undefined);
  const none = await handle({ method: 'POST', origin: null, ip: IP, body: '{}' });
  assert.equal(none.status, 403, 'sin origen tampoco');
  const pre = await handle({ method: 'OPTIONS', origin: 'https://juego.example', ip: IP, body: '' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['Access-Control-Allow-Origin'], 'https://juego.example');
  assert.equal(deps.calls.length, 0);
  const junk = await handle({ method: 'POST', origin: ORIGIN, ip: IP, body: 'no es json' });
  assert.equal(junk.status, 400);
});

test('nunca registra contraseñas, códigos, tokens ni IP', async () => {
  const deps = fakeDeps();
  deps.revokeSessions = async () => { throw new Error('fallo con la IP 203.0.113.77 y token-de-u1'); };
  const { call, logs } = await setup({ deps });
  const code = (await call({ action: 'register', username: 'secreta', password: 'contraseña-secreta', invite: ENV.INVITE_CODE })).json.recoveryCode;
  const r = await call({ action: 'recover', username: 'secreta', code, password: 'otra-secreta-1' }, { authorization: 'Bearer token-de-u1' });
  assert.equal(r.status, 500);
  assert.equal(logs.length, 1);
  for (const s of ['contraseña-secreta', 'otra-secreta-1', code, IP, 'token-de-u1', ENV.PEPPER, ENV.INVITE_CODE]) {
    assert.equal(logs[0].includes(s), false, `el registro no contiene ${s}`);
  }
});
