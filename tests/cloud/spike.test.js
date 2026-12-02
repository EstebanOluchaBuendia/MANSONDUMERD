'use strict';
// S04 · Comprobación inicial de Supabase (spec §9). Contra producción: solo cuentas zz_, borradas por id.
//   node --env-file=.env --test tests/cloud/spike.test.js
// Sesiones revocadas (necesita a Esteban en el SQL Editor entre las dos fases):
//   SPIKE_SESSIONS=preparar  -> crea una cuenta zz_, inicia sesión y da la sentencia SQL con su id
//   SPIKE_SESSIONS=comprobar -> el token de refresco ya no debe servir; borra la cuenta
// Sin variables de entorno, todo se omite.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { skipCloud, makeCloud } = require('../helpers/cloud.js');

const SKIP = skipCloud();
const PHASE = process.env.SPIKE_SESSIONS || '';
const STATE = path.join(os.tmpdir(), 'mansondumerd-spike-sesiones.json');
const code = r => `${r.status} ${(r.data && (r.data.error_code || r.data.code || r.data.error)) || ''}`.trim();

describe('spike: cuentas sin correo', { skip: SKIP || (PHASE ? 'fase de sesiones' : false) }, () => {
  const cloud = SKIP ? null : makeCloud();
  let user = null;
  let session = null;

  after(async () => {
    const left = await cloud.cleanup();
    assert.deepEqual(left, [], `quedan cuentas zz_ sin borrar: ${left.join(', ')}`);
  });

  test('alta administrativa con email_confirm y el dominio de cuentas', async t => {
    user = await cloud.makeUser();
    t.diagnostic(`alta administrativa -> ${code(user.res)} · dominio ${cloud.env.domain}`);
    assert.equal(user.res.ok, true, `el alta se rechazó: ${code(user.res)}`);
    const u = user.res.data;
    assert.ok(u.email_confirmed_at, 'debe quedar confirmada');
    t.diagnostic(`confirmation_sent_at: ${u.confirmation_sent_at || 'ninguno'} · email_confirmed_at: ${u.email_confirmed_at}`);
    assert.ok(!u.confirmation_sent_at, 'no debe haberse enviado correo de confirmación');
  });

  test('login con usuario y contraseña', async t => {
    assert.ok(user && user.id, 'necesita la cuenta de la prueba anterior');
    const r = await cloud.login(user);
    t.diagnostic(`login -> ${code(r)}`);
    assert.equal(r.ok, true, `login rechazado: ${code(r)}`);
    assert.ok(r.data.access_token && r.data.refresh_token);
    session = r.data;
    t.diagnostic(`vida del token de acceso: ${r.data.expires_in} s`);
  });

  // El rechazo del alta pública con players.invalid (o example.com) llega por el dominio
  // (email_address_invalid), así que no demuestra que el registro esté cerrado. La prueba de verdad es la
  // configuración pública de Auth: disable_signup. No se prueba con un dominio real para no enviar correos.
  test('registro libre desactivado y alta pública rechazada', async t => {
    const s = await cloud.call('/auth/v1/settings');
    t.diagnostic(`settings -> ${code(s)} · disable_signup: ${s.data && s.data.disable_signup} · email: ${s.data && s.data.external && s.data.external.email}`);
    assert.equal(s.ok, true);
    assert.equal(s.data.disable_signup, true, 'el registro libre está ABIERTO: desactiva «Allow new users to sign up»');
    assert.equal(s.data.external.email, true, 'el proveedor Email debe seguir activado');

    const u = cloud.newCredentials();
    const r = await cloud.call('/auth/v1/signup', { method: 'POST', body: { email: u.email, password: u.password } });
    t.diagnostic(`alta pública -> ${code(r)}`);
    const id = r.data && (r.data.id || (r.data.user && r.data.user.id));
    if (id) cloud.created.add(id); // si por error se creó, también se borra
    assert.equal(r.ok, false);
  });

  test('el token de refresco funciona', async t => {
    assert.ok(session, 'necesita la sesión del login');
    const r = await cloud.refresh(session.refresh_token);
    t.diagnostic(`refresh -> ${code(r)}`);
    assert.equal(r.ok, true);
  });
});

describe('spike: sesiones revocadas desde SQL', { skip: SKIP || (PHASE ? false : 'solo con SPIKE_SESSIONS') }, () => {
  test('preparar: cuenta zz_ con sesión abierta', { skip: PHASE !== 'preparar' && 'fase comprobar' }, async t => {
    const cloud = makeCloud();
    const user = await cloud.makeUser();
    assert.equal(user.res.ok, true, `alta: ${code(user.res)}`);
    try {
      const r = await cloud.login(user);
      assert.equal(r.ok, true, `login: ${code(r)}`);
      fs.writeFileSync(STATE, JSON.stringify({
        id: user.id, email: user.email, at: new Date().toISOString(),
        access: r.data.access_token, refresh: r.data.refresh_token, expiresIn: r.data.expires_in,
      }), { mode: 0o600 });
      cloud.created.delete(user.id); // se queda viva hasta la fase «comprobar», que la borra
      t.diagnostic(`cuenta ${user.email.split('@')[0]} · id ${user.id}`);
      t.diagnostic(`SQL para el SQL Editor: delete from auth.sessions where user_id = '${user.id}';`);
    } finally {
      await cloud.cleanup(); // si algo falló antes de guardar el estado, la cuenta no se queda
    }
  });

  test('comprobar: el refresco ya no sirve', { skip: PHASE !== 'comprobar' && 'fase preparar' }, async t => {
    assert.ok(fs.existsSync(STATE), 'primero hay que ejecutar la fase «preparar»');
    const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    const cloud = makeCloud();
    await cloud.adopt(s.id); // comprueba que es una cuenta zz_ antes de tocarla
    try {
      const minutes = Math.round((Date.now() - Date.parse(s.at)) / 60000);
      const r = await cloud.refresh(s.refresh);
      t.diagnostic(`refresh tras borrar las sesiones (${minutes} min después) -> ${code(r)}`);
      const u = await cloud.getUser(s.access);
      t.diagnostic(`GET /auth/v1/user con el token de acceso anterior -> ${code(u)} (vida declarada: ${s.expiresIn} s)`);
      assert.equal(r.ok, false, 'el token de refresco sigue sirviendo: borrar auth.sessions no basta');
    } finally {
      const left = await cloud.cleanup();
      if (!left.length) fs.rmSync(STATE, { force: true });
      assert.deepEqual(left, [], `no se pudo borrar ${left.join(', ')}`);
    }
  });
});
