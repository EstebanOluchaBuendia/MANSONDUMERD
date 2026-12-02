# Verificación de Supabase (S04, spec §9)

Proyecto de producción, comprobado con `node --env-file=.env --test tests/cloud/spike.test.js`.
Solo cuentas `zz_` + 8 caracteres, borradas por id al terminar (también si la prueba falla). Ninguna clave en este archivo.

## 1. Cuentas sin correo — ✅ 2026-12-02

| Comprobación | Resultado real |
|---|---|
| Alta administrativa `POST /auth/v1/admin/users` con `email_confirm: true` y dominio `players.invalid` | **200**. Se acepta el dominio. |
| ¿Se envía correo? | **No**: `confirmation_sent_at` vacío y `email_confirmed_at` puesto al crearla. |
| Login con contraseña (`grant_type=password`) | **200** |
| Token de refresco | **200** |

`ACCOUNT_DOMAIN=players.invalid` sirve: no hace falta un subdominio propio.

## 2. Registro libre desactivado — ✅ 2026-12-02

| Comprobación | Resultado real |
|---|---|
| `GET /auth/v1/settings` | `disable_signup: true`, proveedor Email activado |
| Alta pública `POST /auth/v1/signup` (clave pública) | **422 `signup_disabled`** |
| Alta administrativa y login | Funcionan (ver §1) |

Historia: la primera ejecución dio `disable_signup: false` (registro abierto) y el alta pública se rechazaba solo por
el dominio (`400 email_address_invalid`, también con `@example.com`), lo que no demostraba nada. Esteban lo cerró
(GUIA 3.2) y se repitió. Por eso la prueba comprueba `disable_signup` y no solo el rechazo del alta.

## 3. Sesiones revocadas desde SQL — ✅ 2026-12-02

Cuenta `zz_myoo06xg` (id `d761f033-8fc6-4e55-a2da-5e0827b1702c`). Esteban ejecutó en el *SQL Editor*
`delete from auth.sessions where user_id = '<ese id>';`.

| Comprobación | Resultado real |
|---|---|
| Refresco con el token anterior | **400 `refresh_token_not_found`**: borrar `auth.sessions` invalida el refresco |
| Vida del token de acceso | `expires_in` = **3600 s** (1 h) |
| `GET /auth/v1/user` con el token de acceso anterior | 403 `bad_jwt`, pero a los 116 min ya había caducado: no dice si el de acceso sobrevive a la revocación |

Consecuencia para el diseño: tras `revoke_sessions`, un token de acceso ya emitido puede seguir valiendo **hasta 1 h**
en la API de datos (es un JWT). Lo que borra o cambia datos debe comprobar la sesión en la base o aceptar ese margen;
el refresco deja de funcionar al momento.

La cuenta se borró al terminar. No queda ninguna cuenta `zz_` de estas pruebas.

## 4. Función `account` (S06, GUIA paso 5) — ✅ 2026-12-02

- Secretos puestos con Supabase CLI 3.5.0 (`secrets set --env-file`, archivo temporal borrado al terminar):
  `INVITE_CODE` (el mismo de `.env`), `ACCOUNT_DOMAIN=players.invalid`,
  `ALLOWED_ORIGINS=http://localhost:8080,https://mansondumerd.onrender.com`, `PEPPER` (aleatorio, 32 bytes; no se
  guarda en ningún otro sitio: si se cambia, solo se reinician los contadores de intentos), `MAX_ACCOUNTS=100`.
- Desplegada con `functions deploy account --remote=… --use-api`.
- `tests/cloud/account.test.js`: 6/6 (origen no permitido, invitación mala/buena/repetida, recuperación, carrera de
  recuperaciones, límite de 5/h por usuario, borrado de cuenta con sus filas).

## Estado

S04 a S06 comprobados contra producción.
