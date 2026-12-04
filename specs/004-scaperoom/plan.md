# Plan 004 · ScapeRoom «La última hebra»

> Para agentes: sigue `AGENTS.md`. Lee solo las secciones que cite tu tarea.

**Objetivo:** un modo `escape` que se desbloquea con el 100 %, empieza en la Torre del reloj y termina en la puerta principal, con puzles como datos que un validador demuestra resolubles.
**Arquitectura:**
- Los datos (`escape-data.js`) dicen qué hay en cada sala y qué necesita.
- Un motor puro (`escape.js`) decide qué pasa al interactuar, sin dibujar.
- `play.js` solo mueve al personaje, cambia de sala y pregunta al motor.
- Las pantallas de inventario, candado, secuencia y cuaderno van en `scenes-escape.js`.

**Tecnología:** JavaScript sin compilar · `node:test` · Edge + puppeteer-core para el recorrido automático.
**Spec:** [spec.md](spec.md) · **Tareas:** [tasks.md](tasks.md)

## 1. Restricciones

- Sin dependencias nuevas ni salas nuevas. Los mapas de `MD.ROOMS` no cambian; los objetos se colocan en celdas libres o sobre muebles que ya existen.
- Colores de `MD.PAL`, caracteres de `MD.font.has` y 320×180.
- El modo `escape` no toca monedas, engranajes, mejoras, `stats.history` ni el fantasma del contrarreloj.
- `escape.js` no usa `Math.random`, `Date` ni el DOM: semilla y tiempo entran como parámetros.
- No leer enteros `src/play.js`, `src/scenes.js`, `src/gfx.js`, `src/data.js` ni `MEJORAS_Y_AMPLIACIONES.md`.

## 2. Archivos

| Archivo | Responsabilidad |
|---|---|
| `src/escape-data.js` | `MD.ESCAPE`: textos, objetos, puzles, puertas cosidas, ayudas y memorias |
| `src/escape.js` | `MD.makeEscape({ seed, data, now })`: estado y reglas, sin dibujo |
| `src/scenes-escape.js` | Escenas: intro, inventario, candado, secuencia, cuaderno y final |
| `src/play.js` | Modo `escape`: sin manchas, criaturas, bucle ni tienda; ganchos al motor |
| `src/meta.js` | `escape`, `escapeRun`, saneado y `MD.escapeUnlocked` |
| `src/scenes.js` | Entrada en el título, aviso de desbloqueo y línea en la pantalla de victoria |
| `src/gfx.js` | Iconos de objetos (8×8), capullo, hilos sobre puertas y destello |
| `tools/check-escape.js` | Validador: resoluble con cada semilla, sin bloqueos, pistas para cada código, textos |
| `tests/escape*.test.js` | Motor, guardado y recorrido sin navegador |

Orden en `index.html`: `… data, escape-data, config, … meta, … play, scenes, scenes-saves, scenes-account, scenes-escape, main`.

## 3. Contrato de datos

```js
MD.ESCAPE = {
  start: { room: 'torre', c, r, items: ['doblon'] },
  items: { aguja: { name, desc, icon }, … },        // icon = nombre de dibujo en gfx
  codes: {                                           // se sortean con la semilla del intento
    estrellas: { kind: 'digits', len: 4 },
    rayitas:   { kind: 'digits', len: 4 },
    cuco:      { kind: 'time' },                     // HH:MM con minutos múltiplos de 5
    comensales:{ kind: 'order', of: ['...12 nombres'], len: 12 },
    libros:    { kind: 'order', of: ['...8 títulos'], len: 3 },
    vals:      { kind: 'notes', of: ['DO','RE','MI','FA','SOL','LA','SI'], len: 6 },
  },
  objects: [{
    id: 'nido', room: 'torre', c, r,
    kind: 'examine' | 'take' | 'use' | 'lock' | 'sequence' | 'exit',
    text: 'texto o plantilla con {estrellas}',       // las plantillas se rellenan con el código del intento
    needs: { items: [], flags: [], code: 'estrellas' },
    gives: { items: [], flags: [], memory: 'm1', clue: 'estrellas' },
    consumes: ['alpiste'],
    hint: 'objetivo-id',                              // a qué objetivo del cuaderno pertenece
  }],
  doors: { 'torre:8': { thread: 'fina' | 'nudo' | 'plata' | 'capullo', flag } }, // sala:dígito de puerta
  objectives: [{ id, title, until: 'flag', hints: ['sugerencia', 'más clara', 'solución con {código}'] }],
  memories: { m1: { title, text }, … },             // 6
  text: { intro: [...], ending: [...], endingAll: '...', blocked: {...}, wrong: '...' },
};
```

## 4. Motor

```js
const E = MD.makeEscape({ seed, data: MD.ESCAPE, now: () => segundos, saved })
E.codes                 // códigos de este intento (para pistas y validador)
E.state                 // { room, flags:Set, items:[], held, hints, t, memories:Set, done }
E.at(room)              // objetos visibles en la sala (los ya cogidos no salen)
E.interact(objId)       // → { say, open?: 'lock'|'sequence', gained?, used?, done? }
E.answer(objId, value)  // respuesta de candado o secuencia → { ok, say, gained? }
E.door(room, doorId)    // → { open: bool, say? } según el hilo y lo que llevas
E.hint()                // siguiente ayuda del objetivo actual (+120 s)
E.objective()           // objetivo actual y ayudas ya vistas
E.snapshot()            // objeto plano para meta.escapeRun
```

- Todo devuelve objetos planos; ninguna función lanza.
- `interact` con el objeto equivocado en la mano devuelve `text.wrong` y no gasta nada.
- Las semillas usan `MD.rng(seed)` (`core.js`). Los códigos se sortean con restricciones: sin 0000, sin cuatro iguales, y el vals sin tres notas iguales seguidas.

## 5. Integración con el juego

- `MD.play.newRun('escape', { engine, hooks })` (`hooks`: `onSave`, `onRoom`, `onDone`; el motor llega ya restaurado desde `meta.escapeRun`):
  - Salas sin manchas y sin criaturas, todas marcadas como impecables.
  - Sin reloj de bucle ni medianoche; el reloj del HUD es `E.state.t`.
  - Arranca en `start` o en la posición guardada.
- **Puertas:** antes de cruzar, `play.js` pregunta a `E.door()`. Si está cosida, dibuja el hilo y muestra la frase. Escaleras, espejo y montaplatos son objetos del motor con `kind: 'use'`, y al resolverse llevan a la sala de destino.
- **Acción junto a un objeto,** a 12 px o menos: `E.interact()`. Si abre un candado o una secuencia, se cambia a esa escena y se vuelve.
- **Guardado:** se guarda `meta.escapeRun = E.snapshot()` al cambiar de sala, tras cada interacción que cambie algo, en la pausa y al ocultar la página (`onHide`). Así se reutiliza la ranura de 001.
- **Final:**
  - `meta.escape.done = true`, `runs++`, mejor marca y memorias.
  - `meta.escapeRun = null`.
  - Tarjetas y vuelta al título.

## 6. Validador (`tools/check-escape.js`)

- **Búsqueda en anchura sobre estados** (flags + objetos), con las puertas y los objetos de `MD.ESCAPE`, para 200 semillas:
  - siempre se llega a `exit`;
  - ningún estado alcanzable queda sin salida (sin bloqueos);
  - cada objeto gastado no vuelve a hacer falta.
- **Pistas:** cada código tiene al menos un objeto alcanzable antes de su candado con `gives.clue` igual a ese código.
- **Datos:**
  - Cada objeto está en una celda transitable, o pegado a un mueble, de su sala.
  - Cada puerta existe en el mapa.
  - Cada objetivo se puede cumplir.
  - Las plantillas no dejan `{…}` sin rellenar.
- **Textos:** caracteres de `MD.font.has`, y las líneas caben a 52 caracteres en un máximo de 6 líneas por cuadro.
- Lo ejecuta `npm test`.

## 7. Foco de revisión

- Bloqueos: nada gastado ni perdido deja el intento sin solución.
- Guardar y volver en cualquier punto, también dentro de un candado.
- El modo nunca escribe fuera de `meta.escape` y `meta.escapeRun`.
- Rendimiento a 60 fps: el motor no se consulta en cada fotograma salvo `at(room)`, que se guarda en caché por sala.
- Accesibilidad: todo con teclado, táctil y mando, y anunciado.
