# Plan 001 · Guardado y cuentas

> Para agentes: sigue `AGENTS.md`. Lee solo las secciones que cite tu tarea.

**Objetivo:** ranuras locales, cuentas sin email y sincronización con Supabase, sin romper el modo individual.
**Arquitectura:** un almacén local puro es la fuente inmediata; una cola lo copia a Supabase con control de versión. Las cuentas se crean en una Edge Function.
**Tecnología:** JavaScript sin compilar · `supabase-js` 2.120.0 local · Supabase Free · `node:test`.
**Spec:** [spec.md](spec.md) · **Tareas:** [tasks.md](tasks.md)

## 1. Restricciones

- Node ≥ 22. Dependencias de ejecución: solo `src/vendor/supabase.js` (2.120.0, global `supabase`; 222 KB, 57 KB comprimido), cargado bajo demanda.
- 3 ranuras por propietario. Nombre de partida 1–20. `data` ≤ 128 KB (131072 bytes de JSON UTF-8).
- Usuario `^[a-z0-9_]{3,16}$` tras pasar a minúsculas. Contraseña 8–72 bytes UTF-8.
- Invitación ≥ 12 caracteres. Máximo 100 cuentas.
- Límites: registro 10/h por IP; recuperación 5/h por usuario y 20/h por IP.
- Nunca mostrar éxito sin confirmación. Nunca perder una versión sin elección.

## 2. Archivos

| Archivo | Responsabilidad |
|---|---|
| `package.json`, `tests/helpers/game.js` | Pruebas sin navegador |
| `src/config.js` | `MD.config` pública |
| `src/meta.js` | `MD.freshMeta`, `MD.sanitizeMeta` (extraídas de `state.js`, sin navegador) |
| `src/saves.js` | Almacén local de ranuras |
| `src/state.js` | Fachada: enlaza `MD.meta` con la ranura activa |
| `src/form.js` | Formularios HTML |
| `src/scenes-saves.js` | Ranuras, conflicto |
| `src/scenes-account.js` | Cuenta |
| `src/cloud.js` | Único código que habla con Supabase |
| `src/sync.js` | Decisiones y cola |
| `supabase/migrations/0001_saves.sql` | Tablas, RLS y funciones |
| `supabase/functions/account/{index.ts,logic.js}` | Registro, recuperación, borrado |
| `tools/export-saves.js` | Copia manual para Esteban |
| `tests/*.test.js`, `tests/cloud/*.test.js` | Las de `cloud` usan `tests/helpers/cloud.js` y se omiten sin variables de entorno |

Orden final en `index.html`: `core, data, config, font, audio, gfx, meta, saves, cloud, sync, state, input, form, creatures, play, scenes, scenes-saves, scenes-account, main`.

## 3. Contrato local

Claves (`<o>` = `guest` o id de usuario; `<n>` = 1–3):
`md3:owner` · `md3:settings` · `md3:migrated` · `md3:index:<o>` `{active}` · `md3:slot:<o>:<n>` · `md3:ghost:<o>:<n>` · `md3:backup:<o>:<n>` · `md3:deleted:<o>` `[{id,cloudRev}]`.

```
Registro = { id, slot, name, createdAt, updatedAt, rev, cloudRev, dirty, meta }  // fechas en ms; meta SIN settings
Summary  = { floor, rooms, roomsTotal, playTime, loops, won }
MD.summary(meta) -> Summary
MD.makeSaves({ storage, now, uuid, fresh, sanitize }) -> saves

saves.owner() / setOwner(o)            saves.active() / setActive(n|null)
saves.list() -> [Registro|null ×3]     saves.get(n) -> Registro|null
saves.open(n) -> Registro|null         // fija {id, rev} de esta instancia; write solo acepta lo que parte de ahí
saves.create(n, name) -> Registro      // sustituye: respalda y registra borrado si tenía cloudRev>0
saves.write(n, meta) -> { ok:true, rev } | { ok:false, reason:'stale'|'quota'|'missing' }
saves.rename(n, name)                  saves.copy(from, to, name)      // id nuevo, cloudRev 0, copia el fantasma
saves.remove(n)                        saves.putRecord(n, reg)         // lo usa la sincronización
saves.markSynced(n, id, rev, cloudRev) // dirty=false solo si rev sigue siendo la misma
saves.backup(n)                        saves.deleted() / clearDeleted(id)
saves.ghost(n) / setGhost(n, obj)      saves.settings() / setSettings(s)
saves.migrateV2() -> { migrated, notice }   saves.clearOwner(o)
```

`write` relee el registro: si su `rev` es mayor que la que esta pestaña abrió, o cambió el `id`, devuelve `stale`. Si no cambia `meta`, no escribe. `name` inválido o ranura fuera de 1–3: lanza `TypeError`.

Fachada: `MD.state.openSlot(n)`, `newSlot(n,name)`, `saveNow() -> boolean`, `status(n)`, `active()`, `ghost()`/`setGhost(g)` (fantasma de la ranura abierta), `slots()`, `copySlot(from,to,name)`, `renameSlot(n,name)`, `removeSlot(n)` (mantienen coherente la ranura abierta), `saves` (el almacén); se conservan `save`, `reset`, `sanitize`, `lv`, `notice`, `clearNotice`, `canSave`, `stale`. Sin ranura activa, `save()` devuelve `false` y no escribe.

`status`: `local | syncing | cloud | offline | conflict | error` → `GUARDADO AQUÍ | SUBIENDO | EN LA NUBE | SIN CONEXIÓN | CONFLICTO | NO SE PUDO GUARDAR`.

## 4. Contrato de nube

```
MD.config = { supabaseUrl:'', supabaseKey:'', accountDomain:'', onlineUrl:'' }
MD.cloud.enabled() · user() -> {id,username}|null · init() · onChange(fn)
register({username,password,invite}) -> {ok,recoveryCode}
login({username,password}) · recover({username,code,password}) -> {ok,recoveryCode} · logout() · deleteAccount({password})
listSaves({mode='solo'}) -> {ok,saves:[{id,slot,name,rev,summary,updatedAt,deleted}]}
getSave(id) -> {ok,save}
putSave({id,slot,name,baseRev,data,summary}) -> {ok,rev} | {ok:false,error:'conflict',rev,deleted}
deleteSave({id,baseRev}) -> igual
Todas: {ok:false,error}. error: network|paused|session|invalid|taken|invite|limit|full|conflict|unknown
```

Email técnico: `<usuario>@<accountDomain>`.

SQL:

```
profiles(id uuid pk -> auth.users on delete cascade, username text unique, created_at)
account_secrets(user_id uuid pk -> auth.users cascade, recovery_hash bytea, updated_at)
auth_attempts(key text, window_start timestamptz, hits int, pk(key,window_start))
saves(id uuid pk, user_id -> auth.users cascade, mode text check solo|coop, slot smallint 1..3,
      name text 1..20, rev bigint, data jsonb, summary jsonb, updated_at, deleted_at)
unique(user_id,mode,slot) where deleted_at is null

save_put(p_id,p_slot,p_name,p_base_rev,p_data,p_summary) -> jsonb   -- authenticated; siempre mode='solo', user=auth.uid()
save_delete(p_id,p_base_rev) -> jsonb                               -- authenticated; solo modo solo
attempt_hit(p_key,p_limit,p_seconds) -> boolean                     -- service_role; atómica; purga > 24 h
revoke_sessions(p_user) -> void                                     -- service_role
```

`save_put`: bloquea la fila; `base_rev=0` inserta; si la versión no coincide devuelve `{"status":"conflict","rev":n,"deleted":bool}`. **Reintento tras respuesta perdida:** si data, nombre y ranura ya son iguales, devuelve `{"status":"ok","rev":actual}`. Ranura ocupada por otro id → conflicto. Un id de otro usuario → error genérico. Sin permisos directos de INSERT/UPDATE/DELETE para `anon` ni `authenticated`.

Función `account` (`verify_jwt=false`): `POST {action, …}`; `action` = `register|recover|delete`. Secretos: `INVITE_CODE`, `ACCOUNT_DOMAIN`, `ALLOWED_ORIGINS`, `PEPPER`, `MAX_ACCOUNTS`. Claves de Supabase: Supabase da a la función `SUPABASE_URL` y los diccionarios JSON `SUPABASE_SECRET_KEYS` y `SUPABASE_PUBLISHABLE_KEYS` (usa la entrada `default`; nunca las antiguas `SUPABASE_SERVICE_ROLE_KEY`/`ANON_KEY`). Si falta un dato obligatorio: error 500 y en el registro solo el **nombre** que falta. Claves de límite = HMAC-SHA256 con `PEPPER` de IP o usuario. Respuestas `{ok:false,error}` con los códigos anteriores.

`logic.js` (puro): `normalizeUsername`, `validPassword`, `makeRecoveryCode(bytes13) -> 20 caracteres en 5 grupos de 4` (alfabeto `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, 100 bits), `normalizeCode`, `hashCode`, `safeEqual`.

`tests/helpers/cloud.js`: `makeUser()` crea `zz_xxxxxxxx` y anota su id; `cleanup()` (siempre, en `after`) borra **solo** esos id y sus filas. No existe otra forma de borrar. Variables, en `.env`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ACCOUNT_DOMAIN`, `INVITE_CODE`.

## 5. Sincronización

```
MD.syncDecide(local, remote) -> none|push|pull|conflict|remoteDeleted
MD.makeSync({ saves, cloud, clock, isOnline }) -> { start, enqueue(n), flush, status(n), conflicts, resolve(n,'local'|'remote'|'both'), adoptGuest, logout(force) }
```

Comparación: local cambió = `dirty`; nube cambió = `remote.rev !== local.cloudRev`. Ambas + JSON canónico igual → `none` y se adopta la versión. Ambas distintas → `conflict`. Borrado remoto: sin cambios locales → respaldar y quitar; con cambios → `remoteDeleted`. Los borrados locales pendientes se envían antes que las subidas. Espera para agrupar: 1,5 s. Reintentos: 2, 4, 8, 16, 32, 60 s.

`resolve('local')` sube con la versión remota actual; `remote` respalda y adopta; `both` crea id nuevo en ranura libre y deja la nube en la original.

## 6. Foco de revisión

1. **Dos pestañas, cuenta distinta:** al cambiar `md3:owner`, la otra debe dejar de guardar (S01).
2. **`localStorage` lleno a mitad de migración o copia:** no queda una ranura a medias y el original sigue (S01).
3. **Respuesta perdida tras guardar en la nube:** repetir no crea conflicto ni duplicado (S05, S09).
4. **Cambia la ranura mientras sube:** la respuesta tardía no marca como subida otra partida (S09).
5. **Cerrar sesión con subida en curso:** la respuesta tardía no recrea copias borradas (S11).
