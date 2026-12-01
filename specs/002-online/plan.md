# Plan 002 · Cooperativo online

> Para agentes: sigue `AGENTS.md`. Lee solo las secciones que cite tu tarea. Requiere la 001 terminada.

**Objetivo:** cooperativo de 2–4 jugadores con un servidor que ejecuta la misma lógica que el individual.
**Arquitectura:** `src/sim/` contiene la simulación pura. `play.js` queda como vista. `server/` ejecuta simulaciones y envía cambios compactos por WebSocket.
**Tecnología:** Node ≥ 22 · `ws` 8.23.1 · Supabase (REST con `fetch`) · Render Web Service Free.
**Spec:** [spec.md](spec.md) · **Tareas:** [tasks.md](tasks.md)

## 1. Restricciones

- 0 €. Sin tarjeta, pings de mantenimiento ni compresión por mensaje.
- ≤ 2 KB/s de salida medios por jugador (4 en una sala; +70 bytes por mensaje).
- Simulación 60 Hz; instantáneas 10 Hz; criaturas 5 Hz; interpolación 150 ms.
- 2–4 jugadores, 5 salas, 20 conexiones. Mensaje ≤ 1 KB (CREATE/RESUME ≤ 4 KB por el token); 30 mensajes/s.
- Reconexión 60 s; anfitrión 15 s; sala vacía 60 s; inactividad 10 min; tienda 60 s; resumen 8 s; cuenta atrás 3 s.
- Presupuesto: aviso 3,0 GB; sin salas nuevas 3,4; cierre 3,5 (GB = 10⁹ bytes, mes UTC).
- El servidor no confía en posición, dinero, tiempo ni resultado del cliente.
- El individual no cambia: mismas pruebas de referencia.

## 2. Archivos

| Archivo | Responsabilidad |
|---|---|
| `src/sim/rooms.js` | `parseRoom`, `MD.SIM_ROOMS`, índices |
| `src/sim/move.js` | Colisión y movimiento puros (también para predicción) |
| `src/sim/sim.js` | `MD.makeSim` |
| `src/sim/shop.js` | Precio, requisitos y compra |
| `src/sim/node.js` | Carga aislada de lo compartido en Node (vm) |
| `src/creatures.js` | IA (recibe azar y jugadores por `ctx`) |
| `src/play.js` | Vista: dibujo, sonido, partículas; consume eventos |
| `src/net/protocol.js` | Codificación compartida |
| `src/net/client.js`, `predict.js`, `remote.js` | Conexión · predicción · estado remoto con la forma de la vista |
| `src/scenes-online.js` | Pantallas |
| `server/index.js`, `transport.js`, `lobby.js`, `match.js`, `supa.js`, `budget.js`, `config.js` | HTTP · WebSocket · salas · partida · Supabase · tráfico · entorno |
| `supabase/migrations/0002_online.sql` | `coop_put`, `usage` |
| `tools/net-bots.js` | Carga y medición |

Orden en `index.html`: `creatures` → `sim/rooms, sim/move, sim/shop, sim/sim` → `play` → `scenes…` → `net/protocol, net/predict, net/remote, net/client` → `scenes-online` → `main`.

## 3. Contrato de simulación

```
MD.makeSim({ meta, mode:'normal'|'trial'|'coop', players:[{id,name,color}], rnd, difficulty='normal' }) -> sim
sim.input(id, { x, y, action, dash }, seq)   // x,y en [-1,1]; dash = pulsación
sim.step(dt)                                 sim.drainEvents() -> Event[]
sim.setConnected(id, bool)                   sim.closeDialog()      // solo individual
sim.finished() -> null|'midnight'|'victory'  sim.endRun() -> summary
sim.state -> { run, players:Map, rooms, helpers, webs }
run      = { mode, time, elapsed, duration, earned, cleaned, fever, won, maidRoom, floorOpen, … } // sin roomId
jugador  = { id, name, color, x, y, fx, fy, roomId, inv, slow, flash, streak, lastClean, dash, dashCd, moving, scrubbing, transition, connected, ackSeq }
```

- `sim` no guarda: emite `{type:'save'}`. Modifica solo el `meta` recibido.
- `id` de jugador: 0–3. Individual: un jugador, id 0.
- Evento: `{ type, roomId?, playerId?, … }`. Sin `playerId` = todos; con `roomId` = quien esté en ella. Tipos: `sfx, music, tempo, floater, particles, banner, message, dialog, shake, hitstop, slowmo, say, stain, roomComplete, stairs, save`.
- Colores por nombre de `MD.PAL`, nunca valores.
- `rnd` para todo lo que afecte a reglas; la vista usa `Math.random`.
- En individual, la vista detiene `step` con diálogo, `hitstop` o pausa y aplica `slowmo`, en el mismo orden que hoy. En coop no se detiene.

```
MD.moveBody(body, roomDef, isSolid, dx, dy, nudge) -> boolean
MD.movePlayer(body, input, dt, { fx, roomDef, isSolid, boost }) -> void
MD.shop.info(meta, item) -> info            // mismos campos que itemInfo actual
MD.shop.buy(meta, itemId) -> { ok, error? } // error: unknown|locked|max|poor
MD.COOP = { work:[1,1.6,2.2,2.8], hp:[1,1.6,2.2,2.8], difficulty:{relax:.8,normal:1,hard:1.25}, names:{relax:'RELAJADA',normal:'NORMAL',hard:'DURA'} }
require('src/sim/node.js').loadShared() -> MD  // instancia nueva y aislada en cada llamada
```

## 4. Contrato de red

Todo mensaje es binario: byte 0 = tipo. Los calientes van empaquetados (little-endian); el resto es JSON UTF-8 desde el byte 1. Versión: `MD.PROTO = 1`.

| Cliente → servidor | Datos |
|---|---|
| 1 HELLO | `{v}` |
| 2 CREATE | `{token, slot, name, max, difficulty, color, saveName, fresh}` |
| 3 JOIN | `{code, name, color}` |
| 4 RESUME | `{code, resume}` |
| 5 LOBBY | `{op:'ready'\|'start'\|'kick'\|'difficulty'\|'continueUnsaved', value}` |
| 6 INPUT | `u16 seq, i8 x, i8 y, u8 bits` (1 fregar, 2 esprint) |
| 7 BUY | `{req, item}` |
| 8 READY | `{ready}` |
| 9 LEAVE | `{}` |

| Servidor → cliente | Datos |
|---|---|
| 64 WELCOME | `{you, code, resume, owner}` |
| 65 LOBBY | estado de la sala |
| 66 PHASE | `{phase, until, summary?}`; `lobby, countdown, loop, summary, shop, ending` |
| 67 FULL | estado de la sala propia + meta pública + plano |
| 68 SNAP | cambios (abajo) |
| 69 EVENTS | eventos visibles para ese jugador |
| 70 SHOP | `{coins, gears, clockLevel, upgrades, ready, last:{name,item}}` |
| 71 ERROR | `{code}`: `version, no_room, full, closed, server_full, auth, forbidden, budget, rate, bad, save, kicked` |

`SNAP`: `u32 tick, u16 ack, u16 décimas, u8 máscara` + bloques presentes: propio (x,y en 1/8 px `u16`, flags `u8`, slow/dashCd `u8`); compañeros en sala (id, x, y, flags = 6 B); salas de otros (id, sala = 2 B); criaturas cambiadas (índice, x, y, flags, vida % = 7 B); manchas (índice `u16`, etapa `u8`); nuevas entidades; dinero `f64`; ayudantes; porcentaje de salas cambiadas.

- Solo cambios respecto a lo último **enviado** a ese cliente. Si `bufferedAmount > 64 KB`, se deja de enviar y al bajar se manda FULL.
- La entrada se envía al cambiar, como mucho a 20/s. El esprint es un pulso: se procesa una vez por `seq`.
- Al cambiar de sala: FULL. Coordenadas, nombre, color e índices se validan antes de usarse.

## 5. Contrato de servidor

```
createServer({ env, supa, clock, log }) -> { listen, close, stats }
makeLobby({ clock, random, limits, supa, budget }) -> { create, join, resume, leave, get, count }
makeMatch({ meta, players, difficulty, clock, rnd, onSave, send }) -> { tick, input, buy, ready, disconnect, resume, stop, phase }
supa.verify(token) -> {id,username}|null     supa.coopList(user) · coopGet(user,slot)
supa.coopPut({user,id,slot,name,baseRev,data,summary}) -> {ok,rev}|{ok:false,error}
supa.usageLoad(month) -> bytes               supa.usageAdd({month,server,seq,bytes}) -> total
makeBudget({ supa, clock, limits }) -> { start, add(bytes), state, stop }   // ok|warn|noNew|closed
```

`verify`: `GET /auth/v1/user` con el token, y lee el usuario de `profiles`. Nunca por URL.

Entorno: `PORT`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `ALLOWED_ORIGINS`, `ONLINE_ALLOWLIST` (usuarios; vacío = nadie; `*` = todos, solo tras N20).

```
coop_put(p_user,p_id,p_slot,p_name,p_base_rev,p_data,p_summary) -> jsonb   -- service_role; mismas reglas que save_put
coop_delete(p_user,p_id,p_base_rev) -> jsonb                                -- service_role
usage_bytes(month text pk, bytes bigint) · usage_seen(month, server uuid, seq bigint, pk(todo))
usage_add(p_month,p_server,p_seq,p_bytes) -> bigint                          -- service_role; repetir (server,seq) no suma
```

Fases: `lobby → countdown(3 s) → loop → summary(8 s) → shop(≤60 s) → countdown…`; victoria: `loop → ending → lobby`. Ninguna fase depende de un mensaje del cliente para terminar.

Reserva prudente al arrancar: `usage_add` de 10 MB con un `server` nuevo **antes** de aceptar conexiones, descontable en cierre ordenado sumando solo lo que exceda de esa reserva. Así una caída brusca queda cubierta.

## 6. Foco de revisión

1. **Cambio de sala a la vez que cae la conexión:** al volver, el jugador está en una sola sala y sin FULL antiguo (N18).
2. **Dos compras con el mismo id tras reconectar:** una sola (N15).
3. **Guardado confirmado cuya respuesta se pierde:** el reintento no bloquea la partida como conflicto (N17).
4. **Medianoche y victoria en el mismo tick:** gana la victoria si ya era `won`; un solo resumen y un guardado (N16).
5. **Cambio de mes UTC a mitad de bucle:** cada byte va a un solo mes y el tope se recalcula (N19).
