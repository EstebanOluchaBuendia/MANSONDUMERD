// Función account: lógica pura, compartida por la Edge Function (Deno, index.ts) y las pruebas (Node).
// Sin red ni secretos: todo lo externo llega por `makeDeps` y `env`.
//
// POST { action: 'register', username, password, invite }  -> { ok, recoveryCode }
// POST { action: 'recover', username, code, password }      -> { ok, recoveryCode }
// POST { action: 'delete', password }  + Authorization: Bearer <sesión>  -> { ok }
// Errores: { ok:false, error } con error = invalid | session | taken | invite | limit | full | unknown.
// Nunca se registran contraseñas, códigos, tokens ni IP: el registro solo lleva nombres de secretos y de acciones.

export const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // base32 sin 0, 1, I ni O
export const REQUIRED = [
  'SUPABASE_URL', 'SUPABASE_SECRET_KEYS', 'SUPABASE_PUBLISHABLE_KEYS',
  'INVITE_CODE', 'ACCOUNT_DOMAIN', 'ALLOWED_ORIGINS', 'PEPPER', 'MAX_ACCOUNTS',
];
const LIMITS = {
  registerIp: [10, 3600],
  recoverUser: [5, 3600],
  recoverIp: [20, 3600],
};
const MAX_BODY = 4096;

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// ---- Validación ----

export function normalizeUsername(raw) {
  if (typeof raw !== 'string') return null;
  const u = raw.trim().toLowerCase();
  return /^[a-z0-9_]{3,16}$/.test(u) ? u : null;
}

export function validPassword(p) {
  if (typeof p !== 'string') return false;
  const n = enc.encode(p).length;
  return n >= 8 && n <= 72;
}

// ---- Código de recuperación: 100 bits en 20 caracteres, 5 grupos de 4 ----

export function makeRecoveryCode(bytes) {
  if (!bytes || bytes.length < 13) throw new TypeError('Hacen falta 13 bytes aleatorios');
  let bits = 0n;
  for (let i = 0; i < 13; i++) bits = (bits << 8n) | BigInt(bytes[i]);
  bits >>= 4n; // 104 -> 100 bits
  let s = '';
  for (let i = 19; i >= 0; i--) s += ALPHABET[Number((bits >> BigInt(i * 5)) & 31n)];
  return s.match(/.{4}/g).join('-');
}

export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== 20 || [...s].some(ch => !ALPHABET.includes(ch))) return null;
  return s.match(/.{4}/g).join('-');
}

const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
export const hashCode = code => sha256(code);

// Comparación en tiempo constante (sobre la longitud mayor)
export function safeEqual(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] | 0) ^ (y[i] | 0);
  return diff === 0;
}

// Claves de límite: HMAC-SHA256 con PEPPER (nunca se guarda la IP ni el usuario en claro)
export async function limitKey(pepper, kind, value) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${kind}:${value}`)));
}

// ---- Configuración ----

function readKeyDict(raw) {
  try {
    const v = JSON.parse(raw);
    return v && typeof v.default === 'string' && v.default ? v.default : null;
  } catch { return null; }
}

// { config } o { missing: 'NOMBRE' } (el primer dato obligatorio que falta o no es válido)
export function readConfig(env) {
  for (const name of REQUIRED) if (!env[name]) return { missing: name };
  const secretKey = readKeyDict(env.SUPABASE_SECRET_KEYS);
  if (!secretKey) return { missing: 'SUPABASE_SECRET_KEYS' };
  const publishableKey = readKeyDict(env.SUPABASE_PUBLISHABLE_KEYS);
  if (!publishableKey) return { missing: 'SUPABASE_PUBLISHABLE_KEYS' };
  if (env.INVITE_CODE.length < 12) return { missing: 'INVITE_CODE' };
  const maxAccounts = Number(env.MAX_ACCOUNTS);
  if (!Number.isInteger(maxAccounts) || maxAccounts < 1) return { missing: 'MAX_ACCOUNTS' };
  const origins = env.ALLOWED_ORIGINS.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!origins.length) return { missing: 'ALLOWED_ORIGINS' };
  return {
    config: {
      url: env.SUPABASE_URL.replace(/\/+$/, ''), secretKey, publishableKey,
      invite: env.INVITE_CODE, domain: env.ACCOUNT_DOMAIN, origins, pepper: env.PEPPER, maxAccounts,
    },
  };
}

// ---- Acciones ----

const fail = error => ({ ok: false, error });
const STATUS = { invalid: 400, invite: 400, taken: 400, full: 400, session: 401, limit: 429, unknown: 500 };

async function register(body, req, c, deps, randomBytes) {
  const [limit, seconds] = LIMITS.registerIp;
  if (!(await deps.attemptHit(await limitKey(c.pepper, 'register:ip', req.ip || '?'), limit, seconds))) return fail('limit');
  // La invitación se comprueba antes de crear nada (y sin revelar su longitud)
  const invite = typeof body.invite === 'string' ? body.invite : '';
  if (!safeEqual(await sha256(invite), await sha256(c.invite))) return fail('invite');
  const username = normalizeUsername(body.username);
  if (!username || !validPassword(body.password)) return fail('invalid');
  if ((await deps.countAccounts()) >= c.maxAccounts) return fail('full');

  const created = await deps.createUser({ email: `${username}@${c.domain}`, password: body.password });
  if (created && created.error === 'taken') return fail('taken');
  if (!created || !created.id) return fail('unknown');
  // Si falla un paso, se deshace el usuario (y con él, en cascada, lo demás)
  try {
    const profile = await deps.insertProfile(created.id, username);
    if (profile === 'taken') {
      await deps.deleteUser(created.id);
      return fail('taken');
    }
    const code = makeRecoveryCode(randomBytes(13));
    await deps.insertSecret(created.id, await hashCode(code));
    return { ok: true, recoveryCode: code };
  } catch (e) {
    try { await deps.deleteUser(created.id); } catch { /* el error original es el que importa */ }
    throw e;
  }
}

async function recover(body, req, c, deps, randomBytes) {
  const username = normalizeUsername(body.username);
  const userTag = username || String(body.username ?? '').slice(0, 32);
  const [ipLimit, ipSeconds] = LIMITS.recoverIp;
  const [userLimit, userSeconds] = LIMITS.recoverUser;
  // Se cuentan todos los intentos (también los de usuarios que no existen): misma respuesta para todos
  const ipOk = await deps.attemptHit(await limitKey(c.pepper, 'recover:ip', req.ip || '?'), ipLimit, ipSeconds);
  const userOk = await deps.attemptHit(await limitKey(c.pepper, 'recover:user', userTag), userLimit, userSeconds);
  if (!ipOk || !userOk) return fail('limit');
  const code = normalizeCode(body.code);
  if (!username || !code || !validPassword(body.password)) return fail('invalid');

  const given = await hashCode(code);
  const id = await deps.findProfile(username);
  const stored = id ? await deps.getSecret(id) : null;
  if (!id || !stored || !safeEqual(given, stored)) return fail('invalid');

  // Se cambia el código solo si sigue siendo el mismo: de dos peticiones a la vez, gana una
  const next = makeRecoveryCode(randomBytes(13));
  const nextHash = await hashCode(next);
  if (!(await deps.swapSecret(id, stored, nextHash))) return fail('invalid');
  if (!(await deps.setPassword(id, body.password))) {
    await deps.swapSecret(id, nextHash, stored); // la contraseña no cambió: el código viejo vuelve a valer
    return fail('unknown');
  }
  await deps.revokeSessions(id);
  return { ok: true, recoveryCode: next };
}

async function removeAccount(body, req, c, deps) {
  const m = /^Bearer\s+(.+)$/i.exec(req.authorization || '');
  if (!m) return fail('session');
  const user = await deps.userFromToken(m[1].trim());
  if (!user) return fail('session');
  if (typeof body.password !== 'string' || !(await deps.checkPassword(user.email, body.password))) return fail('invalid');
  await deps.deleteUser(user.id); // perfil, secretos y partidas caen en cascada
  return { ok: true };
}

// ---- Manejador ----
// req = { method, origin, ip, authorization, body (texto) }  ->  { status, headers, body (texto o null) }

export function makeHandler({ env, makeDeps, log = () => {}, randomBytes = n => crypto.getRandomValues(new Uint8Array(n)) }) {
  const reply = (status, payload, headers = {}) => ({
    status,
    headers: payload == null ? headers : { 'Content-Type': 'application/json', ...headers },
    body: payload == null ? null : JSON.stringify(payload),
  });

  return async function handle(req) {
    const cfg = readConfig(typeof env === 'function' ? env() : env);
    if (cfg.missing) {
      log(`falta el secreto ${cfg.missing}`);
      return reply(500, fail('unknown'));
    }
    const c = cfg.config;
    const origin = (req.origin || '').replace(/\/+$/, '');
    if (!origin || !c.origins.includes(origin)) return reply(403, fail('invalid'));
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return reply(204, null, cors);
    if (req.method !== 'POST') return reply(405, fail('invalid'), cors);
    if (typeof req.body !== 'string' || req.body.length > MAX_BODY) return reply(400, fail('invalid'), cors);
    let body = null;
    try { body = JSON.parse(req.body); } catch { /* no es JSON */ }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, fail('invalid'), cors);

    const action = { register, recover, delete: removeAccount }[body.action];
    if (!action) return reply(400, fail('invalid'), cors);
    try {
      const result = await action(body, req, c, makeDeps(c), randomBytes);
      return reply(result.ok ? 200 : STATUS[result.error] || 400, result, cors);
    } catch (e) {
      // Solo la acción y el tipo de error: los mensajes podrían llevar datos
      log(`error interno en ${body.action} (${(e && e.name) || 'Error'})`);
      return reply(500, fail('unknown'), cors);
    }
  };
}
