# Spec 003 · Robots que limpian todo y adiós a la doncella

Estado: **borrador (2026-12-03)**, con las decisiones de Esteban incluidas; falta aprobar spec, plan y tareas · Decisiones comunes: [../README.md](../README.md)

Leyenda: **[E]** pedido o aceptado por Esteban · **[P]** propuesta de esta spec, se puede cambiar al revisar.

## 1. Por qué

La doncella fantasma rompe el juego. Limpia salas enteras en las que el jugador no entra y se lleva todos los premios de sala impecable: engranajes, Sello, Fiebre, minirrobots, escaleras y récords. Con el nivel 1 vacía la planta baja mientras el jugador hace una sola sala.

Al mismo tiempo, los robots solo friegan polvo y barro, y en los pisos 2 y 3 casi no tienen trabajo.

Esteban prefiere que **los robots te ayuden a limpiar todo conforme mejoran** y que **la doncella desaparezca**.

## 2. Objetivos y límites

**Objetivos**
- [E] Quitar la doncella fantasma: la mejora, su lógica y sus textos.
- [E] Los robots y los minirrobots limpian manchas más difíciles con cada nivel.
- [E] El Cuarto de las doncellas deja los **Útiles de la doncella**, un nodo nuevo que ocupa su sitio en el árbol: los robots también friegan sangre seca y van ×1,5.
- [E] A quien compró la doncella se le devuelve todo lo gastado y se le avisa una vez.
- [P] Los ayudantes ayudan en tu sala; ninguno limpia salas en las que no estás.
- [P] El simulador modela bien a los robots y comprueba cuánto ayudan.

**Fuera de alcance:** nuevos tipos de ayudante, cambiar el gato, rediseñar el ático, nuevos sprites.

**Sería un fracaso si:** alguien pierde monedas, una partida vieja no abre, el aviso sale dos veces, o los robots terminan el juego por ti.

## 3. Cómo es hoy

- `MD.STAINS` (`data.js`) marca con `robot: true` el polvo y el barro. Los ayudantes (`updateHelpers`, `play.js`) solo friegan manchas con esa marca, y la Aspiradora usa la misma marca en `MD.effects().workMult`.
- Robot: 6 niveles, `0,6 × 1,8^(nv−1)` de trabajo/s. Ejército: 2/4/8 minirrobots a la mitad de ritmo (mínimo 0,3).
- Doncella: mejora `doncella` (3 niveles, 250.000 × 3,5^nv, `need: 'maid'`). `updateMaid` limpia la sala abierta más sucia del piso. Se libera al limpiar por primera vez la sala con `freesMaid` (`meta.maidFreed`).
- `sanitizeMeta` (`meta.js`) descarta en silencio las mejoras que ya no existen.
- `tools/balance-sim.js` suma el ritmo de los robots a todo el trabajo de la sala (los sobrevalora) y nunca compra la doncella.
- La spec 002 (cooperativo) cuenta con la doncella. Aún no ha empezado.

## 4. Enfoques valorados

| Enfoque | Por qué no |
|---|---|
| Rebajar la doncella | Sigue limpiando salas por ti; el problema es su diseño, no su número |
| Robots que limpian todo desde el nivel 1 | Sin progresión: las mejoras dejan de sentirse |
| **Dificultad por mancha y nivel de robot** | Elegido: progresión clara y reutiliza lo que ya existe |

## 4b. Decisiones (2026-12-03)

1. [E] La doncella se quita entera. El Cuarto de las doncellas sigue siendo una sala normal del ático.
2. [E] Al limpiarlo por primera vez aparecen los Útiles de la doncella, que desbloquean su nodo.
3. [E] Devolución íntegra y con aviso, una sola vez.
4. [E] Esta spec va antes que la 002, que se actualiza para no contar con la doncella.

## 5. Lo que ve el jugador

### 5.1 Robots [P]

- Cada mancha tiene una **dificultad**: 1 polvo y barro · 2 cera y hollín · 3 telaraña · 4 sangre y restos · 5 sangre seca.
- Dificultad máxima que limpian los robots según el nivel del Robot: nv 1–2 → 1 · nv 3 → 2 · nv 4 → 3 · nv 5–6 → 4. Con los Útiles → 5.
- Los minirrobots limpian lo mismo que el robot, a su ritmo.
- La tienda dice hasta dónde llega: el efecto del Robot y su descripción nombran la mancha más difícil que limpia ahora y la del nivel siguiente.
- El robot sigue yendo a la mancha más cercana que sepa limpiar.

### 5.2 Útiles de la doncella [E]

- Al dejar impecable el Cuarto de las doncellas por primera vez sale un cuadro: «Los útiles de la doncella» y un texto corto (bajo las camas hay un cubo de latón y un plumero; Anselmo sabrá darles uso). No hay fantasma.
- Nodo nuevo en la pestaña Ayudantes, en el lugar de la doncella: **Útiles de la doncella**, nivel único. Requisito mientras no se cumple: «ENCONTRAR ALGO EN EL ÁTICO». [P] También pide Robot nv 5.
- Efecto: robots y minirrobots limpian sangre seca y friegan ×1,5.
- Anselmo, mientras no se compre: frase que sugiere que sus robots sabrían usarlos.

### 5.3 Devolución [E]

- Al abrir una partida que tenía la doncella, se suman las monedas gastadas: nv 1 = 250.000 · nv 2 = 1.125.000 · nv 3 = 4.187.500.
- La primera vez que entra en la tienda ve un aviso: «LA DONCELLA SE HA IDO DE LA MANSIÓN. TE DEVOLVEMOS X MONEDAS.» Sale una vez por partida, aunque cierre el juego antes de verlo.

## 6. Reglas de datos

- `MD.STAINS[tipo].tier` (1–5) sustituye a `robot`. La Aspiradora afecta a dificultad 1, con los mismos números que hoy.
- `meta.maidFreed` pasa a llamarse `meta.maidTools`; al sanear se lee cualquiera de las dos.
- `meta.refund` guarda las monedas devueltas pendientes de avisar. Vale 0 tras el aviso.
- La devolución ocurre al sanear: se quita `doncella` de las mejoras y se suman monedas en el mismo objeto, así que al guardarse no puede repetirse.
- Las copias en la nube y las ranuras sin abrir se sanean al abrirse: cada copia devuelve una vez.

## 7. Balance [P]

- Siguen valiendo todas las reglas actuales del simulador (45–70 min, bola de nieve, etc.).
- Regla nueva: en el último bucle del simulador, robots y minirrobots hacen **entre el 15 % y el 40 %** del trabajo de limpieza de los pisos 2 y 3.
- Palancas permitidas: ritmo y nivel máximo del Robot (hasta 8), coste del Robot, Ejército y Útiles. Las demás mejoras no se tocan salvo que sea imprescindible, y se explica en el commit.

## 8. Criterios de aceptación

| Id | Criterio |
|---|---|
| G1 | Un robot de nivel *n* solo friega manchas de dificultad ≤ la de su nivel; los minirrobots, igual. |
| G2 | Con los Útiles, robots y minirrobots friegan sangre seca y su ritmo es ×1,5. |
| G3 | El nodo Útiles aparece en Ayudantes, bloqueado hasta limpiar el Cuarto de las doncellas una vez. |
| G4 | No queda lógica ni texto de la doncella: `grep -ri "maid\|doncella" src tools` solo devuelve el nombre e id de la sala, los Útiles y la devolución. |
| G5 | Partida con doncella nv 3: recibe 4.187.500 monedas, ve el aviso una vez y al reabrirla no recibe nada más. |
| G6 | Partida v2 y copia de la nube con doncella: misma devolución, una vez. |
| G7 | `maidFreed: true` en una partida vieja desbloquea los Útiles. |
| G8 | La Aspiradora da los mismos números que antes. |
| G9 | `npm test` pasa, con la regla nueva del simulador. |
| G10 | La spec 002 y `MEJORAS_Y_AMPLIACIONES.md` ya no describen la doncella. |

## 9. Comprobar antes de construir encima

- Que `sanitizeMeta` se llama al abrir ranuras locales, migrar la v2 y abrir copias de la nube (001).
- Que el texto nuevo cabe a 320×180 y usa solo caracteres de `MD.font.has` (`tools/check-assets.js`).

## 10. Acciones manuales de Esteban

- Revisar y aprobar esta spec, el plan y las tareas.
- Al final, jugar una partida con la doncella comprada y otra nueva, y fusionar a `main`.

## 11. Libertad del implementador

Dónde y cómo se dibuja el aviso, el texto exacto de los cuadros y el formato del efecto en la tienda, siempre que quepa y se entienda.

## 12. Reparto

5 tareas: [tasks.md](tasks.md).
