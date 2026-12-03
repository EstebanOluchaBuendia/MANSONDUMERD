'use strict';
// Único código que habla con Supabase (plan 001 §4). El resto del juego solo usa MD.cloud.
// - Sin configuración (src/config.js vacío) o abierto desde file://: enabled() es false y no hay ninguna petición.
// - El cliente oficial (src/vendor/supabase.js, 2.120.0) se carga solo al usarse o si hay sesión guardada.
// - Ninguna función lanza: todas devuelven { ok:true, … } o { ok:false, error }.
//   error: network | paused | session | invalid | taken | invite | limit | full | conflict | unknown
(() => {
  const ERRORS = new Set(['network', 'paused', 'session', 'invalid', 'taken', 'invite', 'limit', 'full', 'conflict', 'unknown']);
  const STORAGE_KEY = 'md3:auth'; // sesión de Supabase (la gestiona el cliente: persistencia y renovación)
  const VENDOR = 'src/vendor/supabase.js';

  const fail = (error, extra) => ({ ok: false, error: ERRORS.has(error) ? error : 'unknown', ...extra });
  const normalizeUsername = raw => {
    const u = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return /^[a-z0-9_]{3,16}$/.test(u) ? u : null;
  };

  // Traduce una respuesta HTTP fallida a un código de error del juego
  function classify(status, data, text) {
    if (data && data.ok === false && ERRORS.has(data.error)) return data.error; // respuesta de la función account
    if (/paused/i.test(text || '')) return 'paused';
    if (status === 401) return 'session';
    if (status === 429) return 'limit';
    const message = data && typeof data.message === 'string' ? data.message : '';
    if (message === 'session') return 'session';
    if (message === 'invalid') return 'invalid';
    if (status >= 500) return 'paused'; // proyecto dormido, reiniciándose o caído: se reintenta más tarde
    if (status === 400 || status === 404) return 'invalid';
    return 'unknown';
  }
  // Errores de supabase-js (auth)
  function authError(e) {
    if (!e) return 'unknown';
    if (e.name === 'AuthRetryableFetchError' || e.status === 0) return 'network';
    if (/paused/i.test(e.message || '')) return 'paused';
    if (e.status === 429) return 'limit';
    if (e.status >= 500) return 'paused';
    if (e.status === 400 || e.code === 'invalid_credentials') return 'invalid';
    return 'unknown';
  }

  function safeLocalStorage() {
    try {
      const s = window.localStorage;
      s.getItem(STORAGE_KEY);
      return s;
    } catch {
      const m = new Map();
      return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
    }
  }

  // Carga el cliente oficial con una etiqueta <script> (solo en el navegador)
  function loadVendorScript() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = VENDOR;
      s.async = true;
      s.onload = () => (window.supabase && window.supabase.createClient ? resolve(window.supabase) : reject(new Error('vendor')));
      s.onerror = () => { s.remove(); reject(new Error('vendor')); };
      document.head.appendChild(s);
    });
  }

  MD.makeCloud = ({
    config,
    fetch: doFetch = (...a) => fetch(...a),
    loadVendor = loadVendorScript,
    storage = safeLocalStorage(),
    secure = () => typeof location !== 'undefined' && /^https?:$/.test(location.protocol),
  } = {}) => {
    const cfg = config || {};
    const url = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
    const key = String(cfg.supabaseKey || '');
    const domain = String(cfg.accountDomain || '');
    const listeners = new Set();
    let client = null;
    let loading = null;
    let current = null; // { id, username } o null

    const enabled = () => {
      try { return Boolean(url && key && domain) && !/^sb_secret_/.test(key) && secure(); } catch { return false; }
    };
    const hasSession = () => { try { return Boolean(storage.getItem(STORAGE_KEY)); } catch { return false; } };

    function setUser(session) {
      const u = session && session.user;
      const next = u ? { id: u.id, username: String(u.email || '').split('@')[0] } : null;
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      for (const fn of listeners) { try { fn(current ? { ...current } : null); } catch { /* un oyente roto no para a los demás */ } }
    }

    // Cliente listo (lo carga la primera vez). Si no se puede cargar, error 'network' y se reintenta en la próxima llamada.
    async function ensure() {
      if (client) return client;
      if (!loading) {
        loading = (async () => {
          let lib;
          try { lib = await loadVendor(); } catch { throw Object.assign(new Error('vendor'), { cloudError: 'network' }); }
          const c = lib.createClient(url, key, {
            auth: { storageKey: STORAGE_KEY, storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
          });
          // Entrar, salir y caducar (el refresco falla -> SIGNED_OUT) llegan por aquí
          c.auth.onAuthStateChange((event, session) => setUser(session));
          try {
            const { data } = await c.auth.getSession();
            setUser(data && data.session);
          } catch { /* sin sesión legible: se sigue sin cuenta */ }
          client = c;
          return c;
        })();
        loading.catch(() => { loading = null; });
      }
      return loading;
    }

    async function token() {
      const c = await ensure();
      const { data } = await c.auth.getSession();
      return (data && data.session && data.session.access_token) || null;
    }

    async function http(path, { method = 'GET', auth, body } = {}) {
      const headers = { apikey: key };
      if (auth) headers.Authorization = `Bearer ${auth}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      let res;
      try {
        res = await doFetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch { return { error: 'network' }; }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      return res.ok ? { data } : { error: classify(res.status, data, text) };
    }

    // Envuelve cada función pública: nunca lanza y sin configuración no hace nada
    const api = fn => async (...args) => {
      if (!enabled()) return fail('network');
      try {
        const r = await fn(...args);
        return r && typeof r === 'object' ? r : fail('unknown');
      } catch (e) {
        return fail((e && e.cloudError) || 'unknown');
      }
    };

    const account = (body, auth) => http('/functions/v1/account', { method: 'POST', body, auth });

    async function login({ username, password } = {}) {
      const u = normalizeUsername(username);
      if (!u || typeof password !== 'string') return fail('invalid');
      const c = await ensure();
      const { data, error } = await c.auth.signInWithPassword({ email: `${u}@${domain}`, password });
      if (error) return fail(authError(error));
      setUser(data && data.session);
      return { ok: true };
    }

    // Tras registrarse o recuperar se entra directamente (si eso falla, el código sigue siendo válido)
    async function withLogin(r, username, password) {
      if (r.ok) { try { await login({ username, password }); } catch { /* se puede entrar luego */ } }
      return r;
    }

    async function rpcSave(fn, args) {
      const t = await token();
      if (!t) return fail('session');
      const r = await http(`/rest/v1/rpc/${fn}`, { method: 'POST', auth: t, body: args });
      if (r.error) return fail(r.error);
      const d = r.data || {};
      if (d.status === 'ok' && Number.isFinite(d.rev)) return { ok: true, rev: d.rev };
      if (d.status === 'conflict') return fail('conflict', { rev: d.rev, deleted: Boolean(d.deleted) });
      return fail('unknown');
    }

    const view = row => ({
      id: row.id, slot: row.slot, name: row.name, rev: row.rev, summary: row.summary ?? null,
      updatedAt: Date.parse(row.updated_at) || 0, deleted: Boolean(row.deleted_at),
    });

    const cloud = {
      enabled,
      hasSession,
      user: () => (current ? { ...current } : null),
      onChange(fn) { if (typeof fn === 'function') listeners.add(fn); return () => listeners.delete(fn); },

      // Al arrancar: solo si hay sesión guardada se carga el cliente (que la renueva si hace falta)
      init: api(async () => {
        if (!hasSession()) return fail('session');
        await ensure();
        return current ? { ok: true } : fail('session');
      }),

      login: api(login),

      logout: api(async () => {
        if (!client) { setUser(null); return { ok: true }; }
        const { error } = await client.auth.signOut({ scope: 'local' });
        setUser(null);
        return error ? fail(authError(error)) : { ok: true };
      }),

      register: api(async ({ username, password, invite } = {}) => {
        const u = normalizeUsername(username);
        if (!u || typeof password !== 'string' || typeof invite !== 'string') return fail('invalid');
        const r = await account({ action: 'register', username: u, password, invite });
        if (r.error) return fail(r.error);
        if (!r.data || !r.data.ok || typeof r.data.recoveryCode !== 'string') return fail('unknown');
        return withLogin({ ok: true, recoveryCode: r.data.recoveryCode }, u, password);
      }),

      recover: api(async ({ username, code, password } = {}) => {
        const u = normalizeUsername(username);
        if (!u || typeof code !== 'string' || typeof password !== 'string') return fail('invalid');
        const r = await account({ action: 'recover', username: u, code, password });
        if (r.error) return fail(r.error);
        if (!r.data || !r.data.ok || typeof r.data.recoveryCode !== 'string') return fail('unknown');
        return withLogin({ ok: true, recoveryCode: r.data.recoveryCode }, u, password);
      }),

      deleteAccount: api(async ({ password } = {}) => {
        if (typeof password !== 'string') return fail('invalid');
        const t = await token();
        if (!t) return fail('session');
        const r = await account({ action: 'delete', password }, t);
        if (r.error) return fail(r.error);
        try { await client.auth.signOut({ scope: 'local' }); } catch { /* la cuenta ya no existe */ }
        setUser(null);
        return { ok: true };
      }),

      listSaves: api(async ({ mode = 'solo' } = {}) => {
        const t = await token();
        if (!t) return fail('session');
        const m = mode === 'coop' ? 'coop' : 'solo';
        const r = await http(`/rest/v1/saves?select=id,slot,name,rev,summary,updated_at,deleted_at&mode=eq.${m}&order=slot`, { auth: t });
        if (r.error) return fail(r.error);
        return { ok: true, saves: (Array.isArray(r.data) ? r.data : []).map(view) };
      }),

      getSave: api(async id => {
        if (typeof id !== 'string' || !id) return fail('invalid');
        const t = await token();
        if (!t) return fail('session');
        const r = await http(`/rest/v1/saves?select=id,slot,name,rev,data,summary,updated_at,deleted_at&id=eq.${encodeURIComponent(id)}`, { auth: t });
        if (r.error) return fail(r.error);
        const row = Array.isArray(r.data) ? r.data[0] : null;
        return row ? { ok: true, save: { ...view(row), data: row.data } } : fail('invalid');
      }),

      putSave: api(async ({ id, slot, name, baseRev, data, summary } = {}) => {
        if (typeof id !== 'string' || !Number.isInteger(slot) || typeof name !== 'string' || !Number.isInteger(baseRev)) return fail('invalid');
        return rpcSave('save_put', {
          p_id: id, p_slot: slot, p_name: name, p_base_rev: baseRev,
          p_data: typeof data === 'string' ? data : JSON.stringify(data ?? {}), p_summary: summary ?? null,
        });
      }),

      deleteSave: api(async ({ id, baseRev } = {}) => {
        if (typeof id !== 'string' || !Number.isInteger(baseRev)) return fail('invalid');
        return rpcSave('save_delete', { p_id: id, p_base_rev: baseRev });
      }),
    };
    return cloud;
  };

  MD.cloud = MD.makeCloud({ config: MD.config });
  // Hay sesión guardada: se carga el cliente para renovarla (sin sesión, nada sale a la red)
  if (MD.cloud.enabled() && MD.cloud.hasSession()) MD.cloud.init();
})();
