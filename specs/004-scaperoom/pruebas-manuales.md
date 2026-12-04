# Pruebas · 004 La última hebra

## Recorrido automático (E10, 2026-12-04)

Edge sin ventana (puppeteer-core) sobre `index.html` de `feature/004-scaperoom`, con teclas reales: flechas, Espacio y Escape. La solución la da `tools/check-escape.js`. El personaje se coloca junto a cada objeto, y los candados y secuencias se resuelven con las flechas.

| Comprobación | Resultado |
|---|---|
| Partida al 100 % → título → «LA ÚLTIMA HEBRA» → intro | OK; la intro se salta con Escape |
| Acto I completo; se cierra la pestaña y se vuelve (CONTINUAR) | Misma sala (desván), objetos, flags, puzles resueltos y tiempo (7,1 → 7,4 s) |
| Acto II completo; se cierra y se vuelve | Igual (galería, con las tijeras) |
| Secuencia del comedor con un error a propósito | Vuelve a empezar y después se resuelve |
| Acto III y salida | Llega al final; `meta.escape` con `done`, 1 intento y mejor marca; `escapeRun = null` |
| Monedas y engranajes de la partida | Intactos (777 y 3) |
| Rendimiento y consola | 60 fps y ningún error |
| Duración del recorrido | 28 s (H6: menos de 3 min) |
| Título tras terminar | «* HEBRA CORTADA *» |

También se revisaron capturas a 320×180 de:
- título, intro, torre, mochila llena, candado de cifras, reloj de cuco, mesa, libros, piano, cuaderno (objetivo y pistas) y pausa;
- hilos finos y nudos en las puertas, hilo de plata en la puerta principal, fragmento en el depósito y final.

Arreglos que salieron de estas pruebas:
- El pie de la secuencia se salía de la pantalla.
- En el ático no se veían los objetos: en este modo el farol alumbra al menos 6 casillas.
- Al llegar por una escalera o por el montaplatos con la tecla aún pulsada se volvía al instante. Ahora hay medio segundo de margen.

## Automático en `npm test`

- `tools/check-escape.js`: «OK: 200 semillas, 154 estados, 0 bloqueos · solución en 25 pasos · mochila máx. 7».
- Pruebas por archivo:

| Archivo | Qué prueba |
|---|---|
| `tests/escape.test.js` | Motor |
| `tests/escape-data.test.js` | Validador |
| `tests/escape-meta.test.js` | Desbloqueo, guardado y título |
| `tests/escape-play.test.js` | Modo en el juego y actos II y III |
| `tests/escape-ui.test.js` | Pantallas |

## Para Esteban

| # | Qué hacer | Esperado | Hecho |
|---|---|---|---|
| 1 | Con tu partida al 100 %, abre el título | «NUEVO: LA ÚLTIMA HEBRA» una vez y la entrada en el menú | [ ] |
| 2 | Juega el modo entero **sin ayudas** | Se termina; apunta qué puzle te sobra, te falta o te parece injusto | [ ] |
| 3 | Juega pidiendo ayudas en un par de objetivos | +2 min por ayuda; la 3.ª da la solución de *tu* intento | [ ] |
| 4 | Cierra el navegador a mitad y vuelve | CONTINUAR te deja donde estabas | [ ] |
| 5 | Móvil real: botón A para examinar, B para la mochila y toques en candados y teclas | Se juega sin teclado | [ ] |
| 6 | Mando: A examinar, X mochila, Y plano, Start pausa | Funciona | [ ] |
| 7 | Lector de pantalla (NVDA o Narrador) | Anuncia sala, objeto cercano, ruedas, notas y ayudas | [ ] |
| 8 | Encuentra las 6 memorias de seda | El final añade la frase de Leonor | [ ] |
