# Spec 004 · ScapeRoom: «La última hebra»

Estado: **aprobada e implementada (2026-12-04)**, E01–E10 en `feature/004-scaperoom` · Decisiones comunes: [../README.md](../README.md)

Leyenda: **[E]** pedido por Esteban · **[P]** propuesta de esta spec, se puede cambiar al revisar.

## 1. Por qué

Quien termina el juego al 100 % no tiene nada más que hacer aparte del contrarreloj. Esteban quiere un **escape room** que se desbloquee al completarlo. Empieza en la sala de la araña, el jefe final, y obliga a recorrer la casa buscando pistas hasta la salida.

Es un modo distinto: no se limpia, no hay bucles y no hay tienda. Se explora, se examina y se combinan objetos. Usa la misma mansión, que el jugador ya conoce de memoria, pero vista de otra forma.

## 2. Objetivos y límites

**Objetivos**
- [E] Se desbloquea al completar el juego al 100 %.
- [E] Se empieza en la Torre del reloj, la sala de La Tejedora, y se termina saliendo por la puerta principal del vestíbulo.
- [E] Pistas repartidas por la casa. Una historia que continúa la del juego base.
- [P] Unos 45–75 minutos la primera vez. Se puede rejugar porque los códigos cambian en cada intento.
- [P] Sin muertes y sin combate. El reloj solo mide la marca; no hay derrota por tiempo.
- [P] Ayuda progresiva: el Cuaderno de Anselmo da pistas, y cada una suma minutos a la marca.
- [P] Se puede cerrar el juego a mitad y volver al mismo punto.
- [P] Se juega igual con teclado, táctil y mando, y con el lector de pantalla.

**Fuera de alcance:** cooperativo (002), salas nuevas, editor de puzles, combate contra La Tejedora, voces grabadas.

**Sería un fracaso si:**
- Un puzle se puede romper: gastar un objeto y quedarse atascado sin salida.
- Hace falta adivinar algo que ninguna pista indica.
- Rompe la partida normal o el guardado.
- Un texto no cabe a 320×180.

## 3. Cómo es hoy

- **Modos de bucle.** `play.js` tiene dos: `normal` y `trial`. El contrarreloj (`startLoop('trial')`) aparece en el título solo con `meta.won`.
- **Cuándo es el 100 %.**
  - Ganar exige la torre, y la torre exige el resto del ático impecable con el reloj a las 23:55. Los pisos inferiores se abren limpiándolos.
  - El final verdadero exige, además, las 12 notas (`meta.lore`).
  - Así, `meta.won && meta.lore.length === MD.NOTE_COUNT` equivale al 100 %.
- **Lo que ya existe y sirve:**
  - Salas como datos en `MD.ROOMS`: 27 salas en 3 pisos, puertas por dígito, muebles por letra.
  - La puerta principal `X` del vestíbulo, «siempre cerrada».
  - Escalera secreta de la biblioteca (`E`), espejo y bajadas (`U`), montaplatos (`M`).
  - Notas con su cuadro de texto (`dialog`), el plano (M), el sprite de telaraña (`drawWeb`) y La Tejedora (`madre`) en la Torre del reloj.
- **No existe todavía:** objetos que se cogen, inventario, puertas que se abren con un objeto, candados de código ni puzles de secuencia.

## 4. Enfoques valorados

| Enfoque | Por qué no / por qué sí |
|---|---|
| Aventura de texto aparte | Pierde la mansión y el pixel art, que es la gracia |
| Puzles programados uno a uno en `play.js` | Imposible de probar y de mantener; `play.js` ya es enorme |
| **Puzles como datos + motor puro + validador** | Elegido. Los puzles viven en `src/escape-data.js` y un motor sin dibujo (`src/escape.js`) los ejecuta. Una herramienta (`tools/check-escape.js`) demuestra que siempre se puede terminar. |

## 5. La historia [P]

### 5.1 Lo que sabe el jugador

En el juego base se cuenta esto:
- En **octubre de 1987**, a la agencia *Limpiezas Ocaso* llega una carta de 1923.
- La **Mansión Dumerd** repite su última noche, el 31 de octubre de 1923, hasta que esté impecable.
- **Leonor Dumerd** murió esa noche, con la casa sucia, dejando escrito: «que nadie se marche».
- **Anselmo**, el mayordomo, lleva 23.412 bucles esperando.
- Las piezas del reloj estaban escondidas, y en lo alto de la torre vivía **La Tejedora**.
- En el final verdadero, el jugador sale al amanecer, se ve en una foto del servicio de 1923 y se lleva un doblón.

### 5.2 Lo que cuenta este modo

**La Tejedora era Leonor.** Antes de casarse con un Dumerd fue costurera. La noche en que murió tejió la casa entera para que nadie saliera, y el tiempo quedó enredado en su tela. Al limpiar la torre, el jugador la venció... pero no la despidió. Y una casa no deja ir a nadie hasta que se despide de su dueña.

**Intro** (tarjetas, como `MD.INTRO`):
1. «31 de octubre de 1988. Un año después llega otra carta lacrada. No tiene matasellos: solo un hilo de seda gris atado al lacre.»
2. «Dentro, una línea con letra de mujer: "Se le olvidó despedirse. — L. D."»
3. «Despiertas en lo alto de la Torre del reloj, envuelto en seda. El gran reloj marca las 00:00:01 y no avanza.»
4. «La casa brilla, impecable. Pero cada puerta está cosida con hilo gris, y la puerta principal, con hilo de plata.»
5. «Junto a ti, el cuaderno de Anselmo, abierto por una página nueva: "Para cuando vuelva. Baje. Busque. Y despídase como es debido."»

**Final:**
1. El gran reloj del vestíbulo vuelve a andar: 00:00:02.
2. El doblón queda en la mano del retrato de Leonor. El hilo de plata se afloja solo.
3. «Ahora sí está todo en orden», dice una voz que ya no da miedo.
4. Sales. Amanece. A tu espalda, la mansión apaga sus luces una a una.
5. Última tarjeta: «Fin de *La última hebra*», con el tiempo, las pistas usadas y las memorias encontradas.

**Memorias de seda** (6, opcionales, como las notas): cuentan la vida de Leonor.
1. La costurera que se casó con un Dumerd.
2. La casa que nunca le pareció lo bastante limpia.
3. El niño que dibujó «la señora del reloj».
4. Anselmo, que se quedó por lealtad.
5. La noche del 31 de octubre de 1923.
6. Por qué cosió las puertas.

Encontrar las 6 añade una frase al final: Leonor da las gracias por su nombre a quien limpió.

### 5.3 Tono

Misterio amable, como el juego base: inquietante pero no gore. La Tejedora no ataca. Se oye correr por las paredes y a veces se ve su sombra o un hilo que se mueve.

## 6. Lo que ve el jugador [P]

### 6.1 Acceso

- **Título:** «LA ÚLTIMA HEBRA», debajo de CONTRARRELOJ, solo con el 100 %. Si hay un intento a medias: «LA ÚLTIMA HEBRA (CONTINUAR)» y «EMPEZAR DE NUEVO», con confirmación.
- **Al conseguir el final verdadero,** la pantalla de victoria añade: «NUEVO: LA ÚLTIMA HEBRA (TÍTULO)».
- **Partidas que ya están al 100 %:** se desbloquea sola y el título avisa una vez.

### 6.2 Controles

Son los del juego, más el inventario:

| Acción | Teclado | Táctil | Mando |
|---|---|---|---|
| Moverse | Flechas / WASD | Cruceta | Stick / cruceta |
| Examinar / usar (junto a un objeto) | Espacio / Enter | A | A |
| Mochila: elegir qué llevas en la mano | I o Mayús | Botón B | X |
| Cuaderno (objetivo y pistas) | C | Desde la pausa | Desde la pausa |
| Plano | M o Tab | Tocar el HUD | Y |
| Pausa | Esc / P | II | Start |

- Con un objeto elegido en la mano, «usar» lo aplica a lo que tengas delante. Si no encaja, una frase lo dice («ESO NO SIRVE AQUÍ»).
- Un **destello** suave marca lo que se puede examinar. Se puede quitar en Opciones, en la línea de «temblores y destellos».

### 6.3 Pantallas

- **HUD:**
  - Arriba a la izquierda, el reloj del modo: tiempo real, en formato 00:12:34.
  - Arriba en el centro, la sala.
  - Abajo, una tira con los objetos del inventario, como máximo 8.
- **Examinar:** el mismo cuadro de texto que las notas.
- **Candado:** ruedas de 3–4 cifras o símbolos (↑↓ cambia, ←→ mueve entre ruedas). Se abre sin pulsar nada en cuanto la combinación es correcta. Con el dedo, cada rueda tiene sus dos flechas.
- **Secuencia** (piano, campanas): se tocan las piezas en orden. Si te equivocas, suena «mal» y se vuelve a empezar.
- **Cuaderno:**
  - Muestra el objetivo actual y las pistas que ya se han encontrado, que se apuntan solas.
  - Tiene el botón «PEDIR AYUDA (+2 MIN)».
  - Cada objetivo tiene 3 ayudas: una sugerencia, una más clara y la solución.
- **Final:** las tarjetas y un resumen con tiempo, ayudas, memorias y la mejor marca.

### 6.4 Puertas cosidas

- **Hilo gris fino:** se corta con la Aguja de plata.
- **Nudo grueso:** se corta con las Tijeras de plata.
- **Hilo de plata** (solo la puerta principal): no se corta; se abre en el final.
- **Capullo:** tapa la escalera de servicio de la biblioteca durante todo el modo. Por eso el camino es otro: ático, espejo, planta noble, montaplatos, planta baja.

## 7. El recorrido [P]

Hay tres actos, uno por piso, de arriba abajo. Los códigos `[•]` se sortean en cada intento y las pistas los muestran ya resueltos para ese intento. Las salas que no salen aquí guardan memorias de seda o textos de ambiente.

### Acto I · El ático («La tela»)

| # | Sala | Qué pasa | Necesita | Da |
|---|---|---|---|---|
| 1 | Torre del reloj | Romper el capullo pulsando acción (tutorial). Examinar el nido de La Tejedora. | — | **Aguja de plata**, **Cuaderno de Anselmo** |
| 2 | Torre → Observatorio | Cortar el hilo de la puerta (tutorial de «usar objeto»). | Aguja | Paso |
| 3 | Observatorio | Telescopio: cuatro estrellas de la constelación de la Araña brillan más; sus números de catálogo `[•]`. | — | Pista (código del baúl) |
| 4 | Desván | El centro del piso. Cortar hilos de Doncellas, Palomar y Trastero. Mayordomo tiene cerradura, no hilo. | Aguja | Paso |
| 5 | Cuarto de las doncellas | El saco de alpiste junto a los útiles de la 003. | — | **Alpiste** |
| 6 | Palomar | La paloma lleva una llave en la anilla pero no baja; con alpiste, baja. | Alpiste (se gasta) | **Llave del mayordomo** |
| 7 | Cuarto del mayordomo | El escritorio de Anselmo pide un candado de 4 cifras. Las rayitas de su cuaderno (grupos de cinco), contadas por colores, dan `[•]`. | Llave del mayordomo | **Llave de paso** |
| 8 | Trastero | Baúl con candado `[•]` (las estrellas). | Código | **Placa fotográfica** |
| 9 | Cuarto oscuro | Revelar la placa en la cubeta: Leonor cose con un reloj de pared detrás que marca `[•]`. | Placa (se gasta) | **Foto de Leonor** |
| 10 | Depósito de agua | Abrir la válvula: baja el agua y en el fondo brilla algo. | Llave de paso | **Fragmento de espejo** |
| 11 | Desván, bajada | El espejo del ático es cristal duro con un hueco; con el fragmento vuelve a ser «agua fría». | Fragmento | Baja a la planta noble |

### Acto II · La planta noble («El patrón»)

| # | Sala | Qué pasa | Necesita | Da |
|---|---|---|---|---|
| 12 | Dormitorio principal | Se llega por el espejo. El joyero de Leonor está vacío salvo una nota: «A los muertos de esta casa se les despide con una moneda en la mano». | — | Pista (despedida) |
| 13 | Galería de retratos | El centro del piso; puertas con hilo fino. El montaplatos está parado: falta la manivela y está cerrado con llave. | Aguja | Paso |
| 14 | Cuarto de costura | La máquina de Leonor. Reloj de cuco parado: ponerlo a la hora de la foto `[•]` abre el costurero. | Foto (pista) | **Tijeras de plata** |
| 15 | Cuarto de los niños | Muñeca de trapo cosida (nudo): dentro, lo que escondió el niño para que alguien pudiera irse. | Tijeras | **Llave de servicio** |
| 16 | Lavandería | Sábanas cosidas en un nudo; entre ellas cuelga la manivela. | Tijeras | **Manivela** |
| 17 | Capilla | Velas y un retrato pequeño de Leonor. Memoria de seda 5. Confirma la despedida: «una moneda en la mano de la señora». | — | Pista |
| 18 | Galería, montaplatos | Poner la manivela y abrir con la llave: se baja a la cocina. | Manivela, Llave de servicio | Baja a la planta baja |

### Acto III · La planta baja («El adiós»)

| # | Sala | Qué pasa | Necesita | Da |
|---|---|---|---|---|
| 19 | Cocina | El plato n.º 13, el de «quien venga a limpiar» (nota 2). Debajo, una tarjeta con el orden de los comensales. | — | Pista (orden) |
| 20 | Salón central | El centro del piso; puertas con nudo. | Tijeras | Paso |
| 21 | Comedor | 12 sillas con tarjetas: ordenarlas como dice la tarjeta (secuencia). Se abre el cajón del aparador. | Pista 19 | **Partitura completa** |
| 22 | Sala de fumar | Carta del notario (nota 5) y caja de puros con la fecha del testamento: 31-10. Dentro, una lista de libros. | — | Pista (libros) |
| 23 | Biblioteca | Sacar 3 libros en el orden de la lista (secuencia): hueco detrás. | Pista 22 | **Péndulo** |
| 24 | Sala de música | Tocar el «Vals de medianoche» en el piano (secuencia de 6 notas de la partitura `[•]`): se abre la tapa. | Partitura | **Llave de cuerda** |
| 25 | Vestíbulo | Gran reloj: poner el péndulo y darle cuerda. 00:00:02. | Péndulo, Llave de cuerda | Reloj en marcha |
| 26 | Vestíbulo | El doblón de 1923 (lo llevas desde el principio) en la mano del retrato de Leonor. | Doblón, reloj en marcha | **Se abre la puerta principal** |

- Si se intenta salir antes, la puerta da pistas: «EL HILO DE PLATA NO SE CORTA. ALGO FALTA EN ESTA CASA» y «EL TIEMPO SIGUE PARADO».
- El paso 26 no obliga a volver a la capilla: la pista se encuentra arriba y la acción se hace abajo.

### Rejugar

- Cambian en cada intento: los cinco códigos, el orden de los comensales, los libros y las notas del vals. Se eligen con una semilla por intento.
- No cambian: la estructura, las salas y los objetos.

## 8. Reglas de datos

- `meta.escape = { seen, runs, done, best, bestHints, memories: [] }`. La mejor marca se guarda en segundos, ya con la penalización de las ayudas.
- `meta.escapeRun` guarda el intento a medias, o `null`. Contiene:
  - `seed`, la sala y la posición;
  - `t`, el tiempo jugado;
  - `flags`, los objetos y el objeto elegido;
  - `hints`, las ayudas pedidas;
  - `log`, que se guarda para depurar, con un tope.
- Las dos claves van dentro de la partida, en su ranura, y se sincronizan con la nube como el resto (001).
- `sanitizeMeta` descarta lo que no exista en `MD.ESCAPE`. Si `escapeRun` está roto, se descarta y el intento empieza de cero, con aviso.
- Desbloqueo: `MD.escapeUnlocked(meta)` = `meta.won && meta.lore.length === MD.NOTE_COUNT`. No se guarda: se calcula.
- El modo `escape` no toca las monedas, los engranajes, las mejoras, la historia de bucles ni el fantasma del contrarreloj.

## 9. Criterios de aceptación

| Id | Criterio |
|---|---|
| H1 | Sin el 100 % no aparece en el título; con él, sí. Una partida antigua al 100 % lo desbloquea y avisa una vez. |
| H2 | `tools/check-escape.js` demuestra con cada semilla de prueba (≥ 200) que el modo se termina, y que ningún objeto gastado hace falta después. |
| H3 | Cada código, orden y secuencia tiene al menos una pista en el juego que lo da, comprobada por el validador. |
| H4 | Cerrar a mitad y volver deja la misma sala, objetos, estado de puzles y tiempo (con un margen de 2 s). |
| H5 | Terminar el modo no cambia nada de `meta` fuera de `escape` y `escapeRun`. |
| H6 | Un recorrido automático con la solución termina en el navegador sin errores de consola, a 60 fps, en menos de 3 minutos. |
| H7 | Todo se puede jugar con teclado, táctil y mando; los textos se anuncian con `MD.say`. |
| H8 | Todos los textos caben a 320×180 y usan solo caracteres de `MD.font.has`; `check-assets` y `check-data` en verde. |
| H9 | Las ayudas: 3 por objetivo, +2 min cada una, la tercera da la solución exacta del intento. |
| H10 | `npm test` en verde, sin tocar el balance del juego base. |

## 10. Comprobar antes de construir encima

- Que el modo `escape` puede reutilizar el cambio de sala, las puertas, el plano y los cuadros de `play.js` sin manchas, criaturas ni reloj de bucle. Es la primera tarea (E01); si no se puede, se apunta y se para.
- Que las salas citadas tienen sitio libre para cada objeto. Si no, se mueve el objeto a otra celda o a otra sala del mismo piso, sin cambiar los mapas.

## 11. Acciones manuales de Esteban

- Revisar la historia y el recorrido. Es lo más fácil de cambiar ahora y lo más caro después.
- Jugar el modo una vez sin ayudas (punto de parada) y decir qué puzle se le hizo injusto o demasiado fácil.

## 12. Libertad del implementador

El dibujo de los objetos, del capullo y de los hilos; el texto exacto de examinar; la distribución exacta del cuaderno. Siempre que quepa, se lea y siga la historia.

## 13. Decisiones pendientes

1. **Orden con la 002.**
   - Propuesta: hacer la 004 antes, porque la 002 aún no ha empezado.
   - El modo vive en archivos propios (`escape*.js`) y entra en `play.js` por unos pocos ganchos.
   - La 002 (tarea N0x, «Separar la lógica») tendrá que mover esos ganchos.
2. **Tiempo límite.** Propuesta: sin derrota, solo marca. Alternativa: un «modo reto» de 60:00 al terminarlo una vez.
3. **Recompensa en el juego base.** Propuesta: ninguna, solo historia, marca y un sello en el título («* HEBRA CORTADA *»).

## 14. Reparto

10 tareas: [tasks.md](tasks.md).
