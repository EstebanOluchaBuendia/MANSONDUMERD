# MANSONDUMERD · guía para agentes

Juego incremental en JavaScript puro + canvas 320×180. Sin framework ni compilación. Textos y comentarios en **español**.

## Cómo hacer una tarea

1. Abre `specs/001-guardado/tasks.md` (o `003-robots`, `004-scaperoom`, `002-online`) y toma la **primera casilla sin marcar**.
2. Lee solo el fichero de esa tarea y lo que ponga en **Lee**. De los planes, solo las secciones citadas (`grep -n "^## "` y lee ese tramo).
3. Escribe primero las pruebas indicadas y mira cómo fallan. Después, el código mínimo.
4. Ejecuta **Verifica** de la tarea y `npm test`. No digas que funciona sin haberlo ejecutado.
5. Marca la casilla, haz **un** commit (`S03: …`) y termina. No empieces la siguiente.

Una tarea = una conversación. Si se necesita un paso humano, para y di: «Haz el paso N de GUIA-ESTEBAN.md». Si algo falla dos veces por la misma causa, anótalo bajo `## Bloqueos` en la tarea y para.

## Ahorro de tokens (obligatorio)

- **No leas enteros:** `MEJORAS_Y_AMPLIACIONES.md`, `src/gfx.js`, `src/data.js`, `src/play.js`, `src/scenes.js`, `src/vendor/*`, ni las specs (solo la sección que cite la tarea).
- Busca la función con grep y lee solo su tramo. Los números de línea cambian; usa nombres.
- No releas lo que acabas de editar. No imprimas ficheros grandes ni logs completos (`| tail -20`).
- No refactorices ni «mejores» lo que la tarea no pide. Sin subagentes salvo petición.

## Reglas

- **Git:** rama `feature/001-guardado`, `feature/003-robots`, `feature/004-scaperoom` o `feature/002-online`. **Nunca** commit ni push directo a `main`: Render lo publica solo.
- **Un solo Supabase, el de producción.** Las pruebas de nube usan únicamente cuentas `zz_` + 8 caracteres aleatorios y borran solo los id que crearon. Prohibido vaciar tablas, borrar por patrón o abrir `.env*`.
- **Secretos:** nunca en el repo, en el chat ni en logs. `src/config.js` solo lleva datos públicos.
- **0 €:** nada de servicios de pago, tarjetas ni pings para mantener despierto el servidor.
- Sin dependencias nuevas salvo las que nombra el plan, con versión exacta.
- El modo individual debe funcionar siempre sin red, sin cuenta y sin `config.js`.
- Colores solo de `MD.PAL`; caracteres solo los de `MD.font.has`. `tools/check-assets.js` lo comprueba.
- Script clásico (IIFE con `'use strict'`) que cuelga de `MD`. Uno nuevo se añade a `index.html` en el orden del plan.
- No cambies la URL del juego ni borres claves `mansondumerd-*` de `localStorage`.

## Mapa

| Archivo | Contiene | Busca |
|---|---|---|
| `src/core.js` | `MD`, constantes, paleta, utilidades | `MD.rng`, `MD.fmt`, `MD.cost`, `MD.say` |
| `src/data.js` | Salas, precios, fórmulas, textos | `MD.ROOMS`, `MD.UPGRADES`, `MD.effects`, `MD.CLOCK` |
| `src/state.js` | Progreso permanente `MD.meta` y guardado | `fresh`, `sanitize`, `load`, `save`, `reset` |
| `src/play.js` | Un bucle: lógica + dibujo + sonido mezclados | `newRun`, `update`, `control`, `work`, `cleaned`, `render`, `endRun` |
| `src/creatures.js` | IA; recibe un `ctx` de `creatureCtx` | `spawnRoom`, `update`, `updateMother` |
| `src/scenes.js` | Pantallas `SC.*`, menús, tienda | `go`, `menuKey`, `drawMenu`, `itemInfo`, `buy`, `onHide`, `boot` |
| `src/input.js` | Teclado, táctil, mando | `axis`, `held`, `drain` |
| `src/gfx.js` / `font.js` / `audio.js` | Dibujo / fuente / sonido | `drawHero`, `stainLayer`, `sfx` |
| `src/main.js` | Bucle a 60 Hz y pantalla de error | `frame`, `crash` |
| `src/escape*.js`, `scenes-escape.js` | «La última hebra» (spec 004): datos, motor y pantallas | `MD.ESCAPE`, `MD.makeEscape`, `newEscape`, `tools/check-escape.js` |
| `tools/` | Validadores y simulador | — |

`MD.meta` = lo que sobrevive. `run` (en `play.js`) = el bucle; se regenera y **no** se guarda.

## Comandos

```
npm test                    # validadores + pruebas (existe desde la tarea C02)
node tools/check-data.js
node tools/check-assets.js
node tools/balance-sim.js
python -m http.server 8080  # jugar en http://localhost:8080
```

Avisos: la página oculta no recibe `requestAnimationFrame`; `#jugar` y `#tienda` saltan al juego y a la tienda; `input.js` escucha el teclado de toda la página.
