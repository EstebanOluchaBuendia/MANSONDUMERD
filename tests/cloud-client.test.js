'use strict';
// src/cloud.js con fetch, cliente de Supabase y cargador falsos: sin red.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const CONFIG = { supabaseUrl: 'https://falso.supabase.co', supabaseKey: 'sb_publishable_falsa', accountDomain: 'players.invalid', onlineUrl: '' };
const ERRORS = ['network', 'paused', 'session', 'invalid', 'taken', 'invite', 'limit', 'full', 'conflict', 'unknown'];
const plain = v => JSON.parse(JSON.stringify(v));

function loadModule(config) {
  const ctx = { MD: { config }, console, setTimeout, clearTimeout };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/cloud.js'), 'utf8'), ctx, { filename: 'src/cloud.js' });
  return ctx.MD;
}

function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}

// Respuesta HTTP falsa
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

// Cliente de Supabase falso: solo la parte de auth que usa cloud.js
function fakeLib({ signIn } = {}) {
  const state = { session: null, listeners: [], created: 0, signOuts: 0 };
  const client = {
    auth: {
      onAuthStateChange(fn) { state.listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
      async getSession() { return { data: { session: state.session }, error: null }; },
      async signInWithPassword({ email, password }) {
        if (signIn) return signIn({ email, password });
        if (password !== 'contraseña') return { data: {}, error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
        state.session = { access_token: 'tok', user: { id: 'u-1', email } };
        state.listeners.forEach(fn => fn('SIGNED_IN', state.session));
        return { data: { session: state.session }, error: null };
      },
      async signOut() { state.signOuts++; state.session = null; state.listeners.forEach(fn => fn('SIGNED_OUT', null)); return { error: null }; },
    },
  };
  return { state, client, lib: { createClient: () => { state.created++; return client; } } };
}

function setup({ config = CONFIG, fetch, lib = fakeLib(), loadVendor, storage = memoryStorage() } = {}) {
  const MD = loadModule(config);
  const calls = { vendor: 0, fetch: [] };
  const cloud = MD.makeCloud({
    config,
    storage,
    secure: () => true,
    loadVendor: loadVendor || (async () => { calls.vendor++; return lib.lib; }),
    fetch: async (url, init) => { calls.fetch.push({ url, init }); return fetch ? fetch(url, init) : reply(200, []); },
  });
  return { MD, cloud, calls, lib, storage };
}
const signedIn = async s => { const r = await s.cloud.login({ username: 'Ana', password: 'contraseña' }); assert.equal(r.ok, true); };

test('sin configuración: enabled() es false, no carga el vendor ni hace peticiones', async () => {
  for (const config of [{}, { supabaseUrl: '', supabaseKey: '', accountDomain: '' }, null]) {
    const s = setup({ config });
    assert.equal(s.cloud.enabled(), false);
    const r = await s.cloud.login({ username: 'ana', password: 'contraseña' });
    assert.equal(r.ok, false);
    assert.ok(ERRORS.includes(r.error));
    await s.cloud.init();
    await s.cloud.listSaves();
    assert.equal(s.calls.vendor, 0, 'no se carga el vendor');
    assert.equal(s.calls.fetch.length, 0, 'ninguna petición');
  }
  // Tampoco al cargar el módulo con el MD.config vacío del navegador
  const MD = loadModule({ supabaseUrl: '', supabaseKey: '', accountDomain: '', onlineUrl: '' });
  assert.equal(MD.cloud.enabled(), false);
});

test('una clave secreta en la configuración nunca se usa', () => {
  const s = setup({ config: { ...CONFIG, supabaseKey: 'sb_secret_nunca' } });
  assert.equal(s.cloud.enabled(), false);
});

test('src/config.js solo lleva datos públicos', () => {
  const MD = loadModule(undefined);
  const ctx = { MD };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/config.js'), 'utf8'), ctx);
  const values = Object.values(ctx.MD.config).map(String);
  for (const v of values) assert.equal(/^sb_secret_/.test(v), false, 'config.js contiene una clave secreta');
  assert.equal(/service_role/.test(fs.readFileSync(path.join(ROOT, 'src/config.js'), 'utf8')), false);
  assert.match(ctx.MD.config.supabaseUrl, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
  assert.match(ctx.MD.config.supabaseKey, /^sb_publishable_/);
  assert.equal(ctx.MD.config.accountDomain, 'players.invalid');
});

test('error de red -> network; fallo al cargar el vendor -> network y se puede reintentar', async () => {
  const s = setup({ fetch: () => { throw new TypeError('Failed to fetch'); } });
  await signedIn(s);
  assert.deepEqual(plain(await s.cloud.listSaves()), { ok: false, error: 'network' });

  const lib = fakeLib();
  let tries = 0;
  const t = setup({ loadVendor: async () => { tries++; if (tries === 1) throw new Error('sin red'); return lib.lib; } });
  assert.deepEqual(plain(await t.cloud.login({ username: 'ana', password: 'contraseña' })), { ok: false, error: 'network' });
  const again = await t.cloud.login({ username: 'ana', password: 'contraseña' });
  assert.equal(again.ok, true, 'el segundo intento carga el vendor');
  assert.equal(tries, 2);
});

test('401 -> session; sin sesión -> session', async () => {
  const s = setup({ fetch: () => reply(401, { message: 'JWT expired' }) });
  assert.deepEqual(plain(await s.cloud.listSaves()), { ok: false, error: 'session' }, 'sin sesión');
  await signedIn(s);
  assert.deepEqual(plain(await s.cloud.listSaves()), { ok: false, error: 'session' });
  assert.deepEqual(plain(await s.cloud.putSave({ id: 'x', slot: 1, name: 'A', baseRev: 0, data: {}, summary: {} })), { ok: false, error: 'session' });
});

test('proyecto pausado o 5xx -> paused', async () => {
  for (const [status, body] of [[540, 'Project paused'], [503, 'Service Unavailable'], [502, ''], [400, { message: 'project is paused' }]]) {
    const s = setup({ fetch: () => reply(status, body) });
    await signedIn(s);
    assert.deepEqual(plain(await s.cloud.listSaves()), { ok: false, error: 'paused' }, `${status}`);
  }
});

test('putSave y deleteSave: ok, conflicto con rev y deleted, errores de la función', async () => {
  let next = { status: 'ok', rev: 4 };
  const s = setup({ fetch: (url, init) => reply(200, url.includes('/rpc/') ? next : []) });
  await signedIn(s);
  const ok = await s.cloud.putSave({ id: 'id-1', slot: 2, name: 'CASA', baseRev: 3, data: { coins: 5 }, summary: { floor: 1 } });
  assert.deepEqual(plain(ok), { ok: true, rev: 4 });
  const sent = JSON.parse(s.calls.fetch.at(-1).init.body);
  assert.deepEqual(sent, { p_id: 'id-1', p_slot: 2, p_name: 'CASA', p_base_rev: 3, p_data: '{"coins":5}', p_summary: { floor: 1 } });
  assert.match(s.calls.fetch.at(-1).url, /\/rest\/v1\/rpc\/save_put$/);
  assert.equal(s.calls.fetch.at(-1).init.headers.Authorization, 'Bearer tok');
  next = { status: 'conflict', rev: 7, deleted: true };
  assert.deepEqual(plain(await s.cloud.putSave({ id: 'id-1', slot: 2, name: 'CASA', baseRev: 3, data: {}, summary: null })), { ok: false, error: 'conflict', rev: 7, deleted: true });
  next = { status: 'conflict', rev: 5, deleted: false };
  assert.deepEqual(plain(await s.cloud.deleteSave({ id: 'id-1', baseRev: 4 })), { ok: false, error: 'conflict', rev: 5, deleted: false });
  next = { status: 'ok', rev: 6 };
  assert.deepEqual(plain(await s.cloud.deleteSave({ id: 'id-1', baseRev: 5 })), { ok: true, rev: 6 });

  const bad = setup({ fetch: () => reply(400, { code: 'P0001', message: 'invalid' }) });
  await signedIn(bad);
  assert.deepEqual(plain(await bad.cloud.putSave({ id: 'x', slot: 1, name: 'A', baseRev: 0, data: {}, summary: null })), { ok: false, error: 'invalid' });
});

test('listSaves y getSave traducen las filas', async () => {
  const rows = [
    { id: 'a', slot: 1, name: 'UNO', rev: 3, summary: { floor: 2 }, updated_at: '2026-12-02T10:00:00Z', deleted_at: null, data: { coins: 1 } },
    { id: 'b', slot: 2, name: 'DOS', rev: 2, summary: null, updated_at: '2026-12-02T11:00:00Z', deleted_at: '2026-12-02T12:00:00Z' },
  ];
  const s = setup({ fetch: url => reply(200, url.includes('id=eq.a') ? [rows[0]] : url.includes('id=eq.') ? [] : rows) });
  await signedIn(s);
  const list = await s.cloud.listSaves();
  assert.equal(list.ok, true);
  assert.deepEqual(plain(list.saves[0]), { id: 'a', slot: 1, name: 'UNO', rev: 3, summary: { floor: 2 }, updatedAt: Date.parse('2026-12-02T10:00:00Z'), deleted: false });
  assert.equal(list.saves[1].deleted, true);
  assert.match(s.calls.fetch.at(-1).url, /mode=eq\.solo/);
  const one = await s.cloud.getSave('a');
  assert.equal(one.ok, true);
  assert.deepEqual(plain(one.save.data), { coins: 1 });
  assert.equal((await s.cloud.getSave('zz')).error, 'invalid');
});

test('cuenta: login normaliza el usuario; credenciales malas -> invalid; register y recover pasan por la función', async () => {
  let fnBody = null;
  const s = setup({
    fetch: (url, init) => {
      if (url.endsWith('/functions/v1/account')) {
        fnBody = JSON.parse(init.body);
        if (fnBody.invite === 'mala') return reply(400, { ok: false, error: 'invite' });
        if (fnBody.username === 'ocupado') return reply(400, { ok: false, error: 'taken' });
        return reply(200, { ok: true, recoveryCode: 'AAAA-BBBB-CCCC-DDDD-EEEE' });
      }
      return reply(200, []);
    },
  });
  assert.deepEqual(plain(await s.cloud.login({ username: 'ana', password: 'mala-clave' })), { ok: false, error: 'invalid' });
  assert.equal(s.cloud.user(), null);
  assert.deepEqual(plain(await s.cloud.register({ username: 'ana', password: 'contraseña', invite: 'mala' })), { ok: false, error: 'invite' });
  assert.deepEqual(plain(await s.cloud.register({ username: 'ocupado', password: 'contraseña', invite: 'buena' })), { ok: false, error: 'taken' });
  const r = await s.cloud.register({ username: ' Ana ', password: 'contraseña', invite: 'buena' });
  assert.deepEqual(plain(r), { ok: true, recoveryCode: 'AAAA-BBBB-CCCC-DDDD-EEEE' });
  assert.deepEqual(fnBody, { action: 'register', username: 'ana', password: 'contraseña', invite: 'buena' });
  assert.deepEqual(plain(s.cloud.user()), { id: 'u-1', username: 'ana' }, 'tras registrarse ya ha entrado');
  assert.equal(s.lib.state.session.user.email, 'ana@players.invalid');
  const rec = await s.cloud.recover({ username: 'ana', code: 'aaaa bbbb', password: 'contraseña' });
  assert.equal(rec.ok, true);
  assert.deepEqual(fnBody, { action: 'recover', username: 'ana', code: 'aaaa bbbb', password: 'contraseña' });
});

test('onChange al entrar, salir y caducar; deleteAccount y logout', async () => {
  const s = setup({ fetch: (url, init) => reply(200, url.endsWith('/functions/v1/account') ? { ok: true } : []) });
  const seen = [];
  s.cloud.onChange(u => seen.push(u && u.username));
  await signedIn(s);
  await s.cloud.logout();
  assert.deepEqual(seen, ['ana', null]);
  assert.equal(s.cloud.user(), null);
  await signedIn(s);
  s.lib.state.listeners.forEach(fn => fn('SIGNED_OUT', null)); // el refresco falló: sesión caducada
  assert.deepEqual(seen, ['ana', null, 'ana', null]);
  await signedIn(s);
  const del = await s.cloud.deleteAccount({ password: 'contraseña' });
  assert.deepEqual(plain(del), { ok: true });
  const sent = s.calls.fetch.at(-1);
  assert.equal(sent.init.headers.Authorization, 'Bearer tok', 'borrar va con la sesión');
  assert.deepEqual(JSON.parse(sent.init.body), { action: 'delete', password: 'contraseña' });
  assert.equal(s.cloud.user(), null);
});

test('init carga el vendor solo si hay sesión guardada', async () => {
  const empty = setup();
  await empty.cloud.init();
  assert.equal(empty.calls.vendor, 0);
  assert.equal(empty.cloud.hasSession(), false);
  const storage = memoryStorage();
  storage.setItem('md3:auth', '{"access_token":"x"}');
  const lib = fakeLib();
  lib.state.session = { access_token: 'tok', user: { id: 'u-9', email: 'luz@players.invalid' } };
  const s = setup({ storage, lib });
  assert.equal(s.cloud.hasSession(), true);
  await s.cloud.init();
  assert.equal(s.calls.vendor, 1);
  assert.deepEqual(plain(s.cloud.user()), { id: 'u-9', username: 'luz' });
});

test('ninguna función lanza, pase lo que pase', async () => {
  const boom = () => { throw new Error('boom'); };
  const lib = fakeLib({ signIn: boom });
  lib.client.auth.getSession = boom;
  lib.client.auth.signOut = boom;
  const s = setup({ lib, fetch: async () => ({ ok: true, status: 200, text: boom }) });
  const calls = [
    () => s.cloud.init(), () => s.cloud.login({ username: 'ana', password: 'contraseña' }), () => s.cloud.logout(),
    () => s.cloud.register(null), () => s.cloud.recover(undefined), () => s.cloud.deleteAccount({}),
    () => s.cloud.listSaves(), () => s.cloud.getSave('x'), () => s.cloud.putSave(null), () => s.cloud.deleteSave({}),
  ];
  for (const call of calls) {
    const r = await call();
    assert.equal(typeof r, 'object');
    assert.equal(r.ok, false);
    assert.ok(ERRORS.includes(r.error), r.error);
  }
});
