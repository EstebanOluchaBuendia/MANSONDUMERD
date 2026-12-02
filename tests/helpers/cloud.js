'use strict';
// Pruebas contra el Supabase de PRODUCCIÓN (no hay otro). Reglas (AGENTS.md):
//  - solo cuentas zz_ + 8 caracteres aleatorios;
//  - se borran únicamente los id que creó esta ejecución (cleanup, siempre en `after`);
//  - no hay otra forma de borrar: nada de vaciar tablas ni borrar por patrón.
// Variables (de .env con `node --env-file=.env`): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
// SUPABASE_SECRET_KEY, ACCOUNT_DOMAIN, INVITE_CODE. Sin ellas, las pruebas de nube se omiten.
// Nunca se imprime una clave ni una cabecera.
const crypto = require('node:crypto');

const NEEDED = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'ACCOUNT_DOMAIN', 'INVITE_CODE'];
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ZZ = /^zz_[a-z0-9]{8}$/;

function cloudEnv() {
  if (NEEDED.some(k => !process.env[k])) return null;
  return {
    url: process.env.SUPABASE_URL.replace(/\/+$/, ''),
    publishable: process.env.SUPABASE_PUBLISHABLE_KEY,
    secret: process.env.SUPABASE_SECRET_KEY,
    domain: process.env.ACCOUNT_DOMAIN,
    invite: process.env.INVITE_CODE,
  };
}
// Para `test(..., { skip: skipCloud() })`: texto con el motivo o false
const skipCloud = () => (cloudEnv() ? false : `sin variables de Supabase (${NEEDED.join(', ')})`);

const rand = n => Array.from(crypto.randomBytes(n), b => ALPHA[b % ALPHA.length]).join('');

function makeCloud(env = cloudEnv()) {
  if (!env) throw new Error('Faltan variables de Supabase');
  const created = new Set(); // ids de cuentas creadas por esta ejecución

  // Petición a la API. key: 'publishable' (lo que tendría el juego) o 'secret' (administración)
  async function call(path, { method = 'GET', key = 'publishable', token, body } = {}) {
    const apikey = key === 'secret' ? env.secret : env.publishable;
    const headers = { apikey, Authorization: `Bearer ${token || apikey}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(env.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 200) }; }
    return { status: res.status, ok: res.ok, data };
  }

  const emailOf = username => `${username}@${env.domain}`;
  const newCredentials = () => {
    const username = `zz_${rand(8)}`;
    return { username, email: emailOf(username), password: `${rand(20)}A1` };
  };

  // Alta administrativa (como hará la función account): sin correo, ya confirmada
  async function makeUser({ confirm = true } = {}) {
    const u = newCredentials();
    const res = await call('/auth/v1/admin/users', {
      method: 'POST', key: 'secret', body: { email: u.email, password: u.password, email_confirm: confirm },
    });
    const id = res.data && res.data.id;
    if (res.ok && id) created.add(id);
    return { ...u, id, res };
  }

  // Apunta un id para borrarlo al final, solo si de verdad es una cuenta zz_ (por ejemplo, de una fase anterior)
  async function adopt(id) {
    const res = await call(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { key: 'secret' });
    const email = res.data && res.data.email;
    if (!res.ok || typeof email !== 'string' || !ZZ.test(email.split('@')[0])) {
      throw new Error('Ese id no es una cuenta de prueba zz_: no se adopta');
    }
    created.add(id);
    return res.data;
  }

  // API de datos (PostgREST). Sin token: rol anon (clave pública). key 'secret': service_role.
  const rest = (pathAndQuery, opts = {}) => call(`/rest/v1/${pathAndQuery}`, opts);
  const rpc = (fn, args, opts = {}) => call(`/rest/v1/rpc/${fn}`, { ...opts, method: 'POST', body: args });

  // Claves de auth_attempts usadas por las pruebas: se borran una a una por su valor exacto
  const attemptKeys = new Set();
  const attemptKey = () => { const k = `zz_${rand(8)}`; attemptKeys.add(k); return k; };

  const login = u => call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: u.email, password: u.password } });
  // Cuenta zz_ nueva con sesión: { username, email, password, id, token, refreshToken }
  async function makeSession() {
    const u = await makeUser();
    if (!u.res.ok) throw new Error(`alta zz_ rechazada: ${u.res.status}`);
    const r = await login(u);
    if (!r.ok) throw new Error(`login zz_ rechazado: ${r.status}`);
    return { ...u, token: r.data.access_token, refreshToken: r.data.refresh_token };
  }
  const refresh = token => call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: token } });
  const getUser = accessToken => call('/auth/v1/user', { token: accessToken });

  async function deleteUser(id) {
    if (!created.has(id)) throw new Error('Solo se borran cuentas creadas (o adoptadas) por esta ejecución');
    const res = await call(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE', key: 'secret' });
    if (res.ok || res.status === 404) created.delete(id);
    return res;
  }

  // Borra todo lo que creó esta ejecución (sus filas caen en cascada con la cuenta). Devuelve lo que no pudo borrar.
  async function cleanup() {
    const left = [];
    for (const k of [...attemptKeys]) {
      const res = await rest(`auth_attempts?key=eq.${encodeURIComponent(k)}`, { method: 'DELETE', key: 'secret' });
      if (res.ok || res.status === 404) attemptKeys.delete(k); // 404: la tabla aún no existe, no hay fila
      else left.push(`auth_attempts:${k}`);
    }
    for (const id of [...created]) {
      try {
        const res = await deleteUser(id);
        if (!(res.ok || res.status === 404)) left.push(id);
      } catch { left.push(id); }
    }
    return left;
  }

  return {
    env, call, rest, rpc, emailOf, newCredentials, makeUser, makeSession, adopt, login, refresh, getUser,
    deleteUser, attemptKey, cleanup, created,
  };
}

module.exports = { cloudEnv, skipCloud, makeCloud, rand, ZZ };
