# Verificación de Supabase (S04, spec §9)

Proyecto de producción, comprobado con `node --env-file=.env --test tests/cloud/spike.test.js`.
Solo cuentas `zz_` + 8 caracteres, borradas por id al terminar. Ninguna clave en este archivo.

## 1. Cuentas sin correo (2026-12-02)

| Comprobación | Resultado real |
|---|---|
| Alta administrativa `POST /auth/v1/admin/users` con `email_confirm: true` y dominio `players.invalid` | **200**. Se acepta el dominio. |
| ¿Se envía correo? | No: `confirmation_sent_at` vacío y `email_confirmed_at` puesto al crearla. Pendiente que Esteban lo confirme en el panel (*Authentication → Logs*: ningún envío a `@players.invalid`). |
| Login con contraseña (`grant_type=password`) | **200** |
| Token de refresco | **200** |
| Vida del token de acceso | `expires_in` = **3600 s** (1 h) |

`ACCOUNT_DOMAIN=players.invalid` sirve: no hace falta un subdominio propio.

## 2. Registro libre desactivado (2026-12-02)

| Comprobación | Resultado real |
|---|---|
| `GET /auth/v1/settings` → `disable_signup` | **false: el registro libre está ABIERTO.** ❌ |
| Alta pública `POST /auth/v1/signup` con `@players.invalid` | 400 `email_address_invalid` |
| Alta pública con `@example.com` | 400 `email_address_invalid` |
| Alta administrativa y login | Funcionan (ver §1) |

El rechazo del alta pública llega por el **dominio**, no por el registro cerrado: no demuestra nada. Con el
registro abierto, cualquiera con la clave pública (va dentro del juego) podría crear cuentas con otro dominio.
G8 no se relaja.

**Acción (Esteban, GUIA paso 3.2):** *Authentication → Sign In / Providers* → desactivar **Allow new users to
sign up** y guardar; **Email** sigue activado. Después, repetir la prueba: debe dar `disable_signup: true`.

## 3. Sesiones revocadas desde SQL

Pendiente. Fase «preparar» hecha el 2026-12-02: cuenta `zz_myoo06xg`, id `d761f033-8fc6-4e55-a2da-5e0827b1702c`.

Sentencia para el *SQL Editor* (solo afecta a ese id):

```sql
delete from auth.sessions where user_id = 'd761f033-8fc6-4e55-a2da-5e0827b1702c';
```

Después: `SPIKE_SESSIONS=comprobar node --env-file=.env --test tests/cloud/spike.test.js`, que comprueba que el
token de refresco ya no sirve y borra la cuenta.

## Estado

**Parado** hasta que el registro libre esté cerrado y se haya comprobado §3. No seguir con S05.
