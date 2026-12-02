// Edge Function `account` (verify_jwt = false en supabase/config.toml): registro, recuperación y borrado.
// Toda la lógica está en logic.js; aquí solo se conecta con Deno y con la API de Supabase.
// Secretos (Edge Functions → Secrets): INVITE_CODE, ACCOUNT_DOMAIN, ALLOWED_ORIGINS, PEPPER, MAX_ACCOUNTS.
// Supabase pone SUPABASE_URL, SUPABASE_SECRET_KEYS y SUPABASE_PUBLISHABLE_KEYS (se usa la entrada `default`).
// deno-lint-ignore-file no-explicit-any
import { makeHandler } from './logic.js';

type Reply = { status: number; ok: boolean; data: any };

function makeDeps(c: any) {
  const admin = { apikey: c.secretKey, Authorization: `Bearer ${c.secretKey}` };
  const pub = { apikey: c.publishableKey, Authorization: `Bearer ${c.publishableKey}` };

  async function call(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
    base: Record<string, string> = admin): Promise<Reply> {
    const headers: Record<string, string> = { ...base, ...(init.headers || {}) };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(c.url + path, {
      method: init.method || 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { status: res.status, ok: res.ok, data };
  }
  const fail = (what: string, r: Reply) => new Error(`${what} ${r.status}`);
  const bytea = (hash: string) => `\\x${hash}`;
  const fromBytea = (v: unknown) => (typeof v === 'string' && v.startsWith('\\x') ? v.slice(2) : null);

  return {
    async countAccounts() {
      const res = await fetch(`${c.url}/rest/v1/profiles?select=id`, { method: 'HEAD', headers: { ...admin, Prefer: 'count=exact' } });
      const total = Number((res.headers.get('content-range') || '').split('/')[1]);
      if (!res.ok || !Number.isFinite(total)) throw new Error(`countAccounts ${res.status}`);
      return total;
    },
    async createUser({ email, password }: { email: string; password: string }) {
      const r = await call('/auth/v1/admin/users', { method: 'POST', body: { email, password, email_confirm: true } });
      if (r.ok && r.data && r.data.id) return { id: r.data.id as string };
      const code = r.data && (r.data.error_code || r.data.code);
      if (code === 'email_exists' || code === 'user_already_exists') return { error: 'taken' };
      throw fail('createUser', r);
    },
    async deleteUser(id: string) {
      const r = await call(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok && r.status !== 404) throw fail('deleteUser', r);
    },
    async insertProfile(id: string, username: string) {
      const r = await call('/rest/v1/profiles', { method: 'POST', body: { id, username }, headers: { Prefer: 'return=minimal' } });
      if (r.ok) return true;
      if (r.status === 409) return 'taken';
      throw fail('insertProfile', r);
    },
    async findProfile(username: string) {
      const r = await call(`/rest/v1/profiles?select=id&username=eq.${encodeURIComponent(username)}`);
      if (!r.ok) throw fail('findProfile', r);
      return (r.data && r.data[0] && r.data[0].id) || null;
    },
    async insertSecret(userId: string, hash: string) {
      const r = await call('/rest/v1/account_secrets', {
        method: 'POST', body: { user_id: userId, recovery_hash: bytea(hash) }, headers: { Prefer: 'return=minimal' },
      });
      if (!r.ok) throw fail('insertSecret', r);
    },
    async getSecret(userId: string) {
      const r = await call(`/rest/v1/account_secrets?select=recovery_hash&user_id=eq.${encodeURIComponent(userId)}`);
      if (!r.ok) throw fail('getSecret', r);
      return r.data && r.data[0] ? fromBytea(r.data[0].recovery_hash) : null;
    },
    // Cambia el hash solo si sigue siendo el esperado (la base bloquea la fila: de dos a la vez, gana una)
    async swapSecret(userId: string, oldHash: string, newHash: string) {
      const r = await call(
        `/rest/v1/account_secrets?user_id=eq.${encodeURIComponent(userId)}&recovery_hash=eq.${encodeURIComponent(bytea(oldHash))}`,
        { method: 'PATCH', body: { recovery_hash: bytea(newHash), updated_at: new Date().toISOString() }, headers: { Prefer: 'return=representation' } },
      );
      if (!r.ok) throw fail('swapSecret', r);
      return Array.isArray(r.data) && r.data.length === 1;
    },
    async setPassword(userId: string, password: string) {
      const r = await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: 'PUT', body: { password } });
      return r.ok;
    },
    async revokeSessions(userId: string) {
      const r = await call('/rest/v1/rpc/revoke_sessions', { method: 'POST', body: { p_user: userId } });
      if (!r.ok) throw fail('revokeSessions', r);
    },
    async attemptHit(key: string, limit: number, seconds: number) {
      const r = await call('/rest/v1/rpc/attempt_hit', { method: 'POST', body: { p_key: key, p_limit: limit, p_seconds: seconds } });
      if (!r.ok) throw fail('attemptHit', r);
      return r.data === true;
    },
    async userFromToken(token: string) {
      const r = await call('/auth/v1/user', {}, { apikey: c.publishableKey, Authorization: `Bearer ${token}` });
      return r.ok && r.data && r.data.id ? { id: r.data.id as string, email: r.data.email as string } : null;
    },
    async checkPassword(email: string, password: string) {
      const r = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }, pub);
      return r.ok;
    },
  };
}

// IP del cliente: la pone el proxy de Supabase. Solo se usa, cifrada con HMAC, como clave de límite.
function clientIp(h: Headers) {
  return h.get('cf-connecting-ip') || h.get('x-real-ip') || (h.get('x-forwarded-for') || '').split(',')[0].trim() || '';
}

const handle = makeHandler({
  env: () => Deno.env.toObject(),
  makeDeps,
  log: (m: string) => console.error(m),
});

Deno.serve(async (r: Request) => {
  const out = await handle({
    method: r.method,
    origin: r.headers.get('origin'),
    ip: clientIp(r.headers),
    authorization: r.headers.get('authorization'),
    body: r.method === 'POST' ? await r.text() : '',
  });
  return new Response(out.body, { status: out.status, headers: out.headers });
});
