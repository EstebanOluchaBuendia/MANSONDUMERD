# Verificación de `play.js` para el modo escape (E01, spec §10)

Resultado: **se puede, sin reescribir `play.js`.** El modo vive en `newEscape`, `updateEscape` y `controlEscape`, y consulta al motor por tres ganchos.

## Se reutiliza tal cual

| Pieza | Función | Nota |
|---|---|---|
| Cambio de sala | `startTransition`, `updateTransition`, `enterRoom` | `enterRoom` no toca `meta.maxFloor` en modo escape y avisa con `hooks.onRoom` |
| Colisión y movimiento | `solid`, `boxFree`, `moveBy` | `solid` pregunta al motor por puertas (`thread`), escaleras y montaplatos (`passage`) |
| Escaleras | `takeStairs` | Sin el cuadro de «primera vez» (no toca `meta.stairsFound`) |
| Montaplatos | `takeLift` | Lo abre el motor (`passage(sala, 'lift')`), no la reliquia Llave |
| Plano | `drawPlan` | Las salas están «impecables»: el plano sirve tal cual |
| Cuadro de texto | `dialog` + `renderDialog` | Para examinar objetos |
| Fondo, muebles, puertas | `render` | Las notas del juego base no salen fuera del modo normal |

## Lo que se ha tocado

- `newRun(mode, opts)`: `'escape'` llama a `newEscape(opts)` con `opts.engine` (motor) y `opts.hooks` (`onSave`, `onRoom`).
- Las salas se crean sin manchas, criaturas ni trampas, y todas `complete`.
- `update`: en modo escape, `updateEscape`, sin reloj de bucle, medianoche, criaturas, ayudantes ni fantasma. El tiempo lo suma el motor (`tick`).
- `doorOpen`: en modo escape, abierta si el motor no tiene hilo en esa puerta.
- `saveProgress`: en modo escape, solo `hooks.onSave`.

## Funciones que el modo escape no debe llamar

`work`, `cleaned`, `completeRoom`, `roomRewards`, `checkStairs`, `victory`, `endRun`, `MD.scenes.toMidnight`, `recordGhost`, `saveGhost` y `placeTraps`.

Las pruebas de `tests/escape-play.test.js` comprueban que, tras 600 ticks, `MD.meta` queda idéntica.

## Bloqueos

Ninguno.
