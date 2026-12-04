wdsadasdw# MANSONDUMERD — Mejoras y ampliaciones

> Documento de diseño para pasar de la demo actual (2 salas, turnos de 2 minutos) a un **incremental de bucle temporal en pixel art 8 bits**, de 1–2 horas, en el que empiezas con 30 segundos y terminas limpiando una mansión de 3 pisos en 5 minutos.

**Visión en una frase:** *Treinta segundos para medianoche, para siempre: limpia, cobra, mejora y repite hasta que la mansión Dumerd quede impecable antes de que suenen las doce.*

> **Estado:** F0–F6 implementadas: el juego se puede terminar (ver [§13](#13-hoja-de-ruta-por-fases)). Queda pendiente la prueba con jugadores reales. Decisión posterior al primer borrador: **no hay venta**; cada mancha se cobra en el momento de limpiarla.

---

## Índice

1. [Análisis de la demo actual](#1-análisis-de-la-demo-actual)
2. [Pilares de diseño](#2-pilares-de-diseño)
3. [Lore y pantalla principal](#3-lore-y-pantalla-principal)
4. [El bucle de juego](#4-el-bucle-de-juego)
5. [La mansión: 3 pisos y 27 salas](#5-la-mansión-3-pisos-y-27-salas)
6. [Suciedad, sangre y criaturas](#6-suciedad-sangre-y-criaturas)
7. [Árbol de mejoras](#7-árbol-de-mejoras)
8. [Balance y curva bola de nieve](#8-balance-y-curva-bola-de-nieve)
9. [Dirección de arte 8 bits](#9-dirección-de-arte-8-bits)
10. [Audio chiptune](#10-audio-chiptune)
11. [Sensación trepidante (*game feel*)](#11-sensación-trepidante-game-feel)
12. [Arquitectura técnica](#12-arquitectura-técnica)
13. [Hoja de ruta por fases](#13-hoja-de-ruta-por-fases)
14. [Ideas para después](#14-ideas-para-después)
15. [Apéndices](#15-apéndices)

---

## 1. Análisis de la demo actual

> Las referencias a `game.js` de esta sección corresponden a la demo original (commit `0184b55`). En F0 ese archivo se sustituyó por los módulos de `src/`.

### 1.1 Qué hay hoy

| Elemento | Estado en la demo |
|---|---|
| Salas | 2 (Vestíbulo y Salón), una puerta fija al norte |
| Turno | 120 s ([game.js:8](game.js#L8)); "Cerrar turno" manual |
| Suciedad | 2 tipos: mugre (1 moneda) y sangre (4 monedas) ([game.js:10](game.js#L10)) |
| Mejoras | 4, de un solo nivel, booleanas ([game.js:17-22](game.js#L17-L22)) |
| Progreso | Las manchas **se conservan** de un día a otro |
| Apertura | El salón abre al 90 % del vestíbulo ([game.js:9](game.js#L9)) |
| Victoria | Salón al 100 % → se revela el mosaico de la familia |
| Render | Canvas 400×254 dibujado con `fillRect` cada fotograma |
| Audio | Pitidos con osciladores Web Audio |
| Plataformas | Teclado + D-pad táctil de 4 botones |

### 1.2 Lo que funciona y hay que conservar

- **Manchas procedurales con semilla** ([game.js:40-45](game.js#L40-L45), [game.js:65-82](game.js#L65-L82)): misma semilla → misma mansión. Encaja perfecto con un bucle temporal en el que todo se repite igual.
- **La mancha se encoge mientras la frotas** ([game.js:557-570](game.js#L557-L570)): da información visual clara del progreso.
- **Fregar ralentiza al personaje** (43 frente a 74 px/s, [game.js:397](game.js#L397)): crea la tensión "moverme o limpiar".
- **Ordenación por Y** de muebles, personaje y robot ([game.js:657-661](game.js#L657-L661)): base correcta para una vista cenital 3/4.
- **Robot con búsqueda de caminos BFS** ([game.js:321-350](game.js#L321-L350)): reutilizable para ayudantes y criaturas.
- **Pausa automática al cambiar de pestaña** y guardado tolerante a fallos.
- **Etiquetas ARIA y controles táctiles**: buena base de accesibilidad.
- **El mosaico de la familia** como recompensa visual: se mantiene como guiño en el Salón central.

### 1.3 Diferencias entre la demo y la visión

| Requisito nuevo | Demo actual | Cambio necesario |
|---|---|---|
| Empezar con 30 s | 120 s | `BASE_TIME = 30`, ampliable hasta 300 s con mejoras |
| Reiniciar de 0 cada bucle | Las manchas persisten entre días ([game.js:276-284](game.js#L276-L284) no regenera nada) | Separar estado **permanente** (meta) y **del bucle** (run) |
| Mansión de 3 pisos | 2 salas | 27 salas definidas por datos |
| Puertas al 100 % | Al 90 % y solo vestíbulo→salón | Cada sala abre sus puertas al 100 % |
| Sin sangre en las primeras salas | El vestíbulo tiene 10 manchas de sangre ([game.js:12](game.js#L12)) | Piso 1 sin sangre |
| Criaturas desde el 2.º piso | No existen | Sistema de criaturas + armas |
| Árbol de mejoras nivelado | 4 mejoras booleanas | ~30 nodos con niveles y costes exponenciales |
| Bola de nieve | Progreso lineal | Multiplicadores por piso, racha, ayudantes, fiebre |
| Lore | Una línea de texto | Intro, notas coleccionables, final |

### 1.4 Problemas técnicos detectados

| # | Problema | Dónde | Impacto |
|---|---|---|---|
| T1 | El estado del bucle y el permanente están mezclados en `game` | [game.js:84-88](game.js#L84-L88) | Impide "volver a empezar de 0 con las mejoras" |
| T2 | Puertas con coordenada fija `x = 200` | [game.js:404-406](game.js#L404-L406), [game.js:286-296](game.js#L286-L296) | No escala a varias puertas por sala |
| T3 | El robot se destruye al cambiar de sala y solo limpia mugre | [game.js:292](game.js#L292), [game.js:361](game.js#L361) | El ayudante pierde todo el valor en una mansión grande |
| T4 | Todo el fondo se redibuja cada fotograma (~4.000 `fillRect` solo en `pattern`) | [game.js:428-433](game.js#L428-L433), [game.js:646-663](game.js#L646-L663) | Coste de CPU innecesario; en móvil se notará con 27 salas |
| T5 | Se crea un generador aleatorio por mancha y por fotograma | [game.js:561](game.js#L561) | Más trabajo por fotograma |
| T6 | Canvas 400×254 escalado con `width:100%` | [index.html:16](index.html#L16), `styles.css` | **Escalado no entero**: píxeles de tamaños distintos, rompe la estética 8 bits |
| T7 | El reloj se descuenta en dos sitios (`update` y `frame`) | [game.js:389-390](game.js#L389-L390), [game.js:672-675](game.js#L672-L675) | Lógica frágil; mejor un paso de tiempo fijo |
| T8 | `load()` descarta el guardado si cambia el número de salas | [game.js:93](game.js#L93) | Cualquier ampliación borra partidas sin aviso |
| T9 | Se guarda el array completo de manchas cada 2 s | [game.js:683](game.js#L683) | Innecesario si el bucle se regenera desde la semilla |
| T10 | "Vender todo" y "Vender y empezar día" hacen lo mismo | [game.js:222-224](game.js#L222-L224) | Redundancia en la interfaz |
| T11 | D-pad táctil sin diagonales | [index.html:20](index.html#L20) | Movimiento torpe en móvil |
| T12 | Interfaz en HTML con `system-ui` y Georgia | `styles.css` | Rompe la ilusión de consola de 8 bits |
| T13 | Tras ganar no queda nada que hacer | [game.js:225-229](game.js#L225-L229) | Sin rejugabilidad |

### 1.5 Análisis del pixel art actual

- **Resolución y escala:** 400×254 no es una resolución "de consola" ni tiene proporción 16:9; al estirarse al ancho del contenedor, cada píxel lógico ocupa 2,3 o 2,7 píxeles reales y se ven filas más gruesas que otras.
- **Paleta:** hay ~70 colores hexadecimales sueltos por el código. Un juego de 8 bits se reconoce por una **paleta cerrada** y pocos colores por sprite.
- **Sprites sin contorno:** el personaje (≈10×20 px) y los muebles se funden con el suelo, que tiene la misma gama de marrones.
- **Perspectiva inconsistente:** solo hay pared al norte; los laterales son una línea y el sur no existe. En un *top-down* 3/4 (estilo aventura de 8 bits) la pared norte se ve de frente y las demás como un borde grueso.
- **Animación:** el balanceo de la fregona usa `Math.sin` continuo; en 8 bits las animaciones son **por fotogramas** (8–12 fps), lo que da ese "salto" característico.
- **Interfaz:** el HUD está fuera del canvas con tipografía del sistema. En una consola el HUD es parte de la imagen, con fuente de mapa de bits.

---

## 2. Pilares de diseño

1. **Treinta segundos de verdad.** El primer bucle es casi imposible: apenas te da para el vestíbulo. Cada segundo cuenta.
2. **Todo vuelve, salvo tú.** Cada bucle la mansión está sucia, las puertas cerradas y las criaturas vivas. Solo conservas dinero, mejoras, tiempo de reloj y conocimiento.
3. **Bola de nieve doble.** Entre bucles (mejoras) y dentro del bucle (racha, fiebre, ayudantes): cuanto más avanzas, más rápido avanzas.
4. **Lo que tardaba 30 s, ahora tarda 3.** El vestíbulo que te costó el primer bucle se limpia en un suspiro al final. El jugador debe *sentir* su progreso en las salas iniciales.
5. **Una mansión que se aprende.** El trazado es siempre el mismo. Las escaleras, una vez encontradas, no se olvidan. Optimizar la ruta es parte del juego.
6. **Consola de 8 bits honesta.** Resolución baja, paleta cerrada, escala entera, chiptune de 4 canales.
7. **Final en 5 minutos.** El último reto: la mansión entera, 27 salas y un jefe, antes de medianoche, con el reloj al máximo (23:55).

---

## 3. Lore y pantalla principal

### 3.1 Premisa

- **Tú** trabajas para *Limpiezas Ocaso*, una agencia de limpieza pequeña y sin suerte.
- **La familia Dumerd**: Doña Leonor Dumerd, matriarca obsesionada con la perfección y con los relojes, murió una víspera de Todos los Santos de 1923 a medianoche… con la casa sucia.
- **Anselmo**, el mayordomo, lleva atrapado en esa noche tanto tiempo como la propia casa. Es el único que recuerda cada bucle. Es tu tendero.
- **El gran reloj** del vestíbulo está desmontado: Leonor escondió sus engranajes por la casa. Mientras no esté completo y la casa no esté limpia, la medianoche no llega nunca.

**Por qué vuelve a empezar todo:** la casa está atrapada en los últimos segundos antes de medianoche. Cuando suenan las doce, todo regresa a las 23:59:30.

**Por qué conservas las mejoras:** el cuarto de servicio de Anselmo está *fuera del bucle*. Lo que compras allí no se resetea.

**Por qué te pagan cada mancha:** "La suciedad de esta casa es tiempo podrido", dice Anselmo. Cada mancha que desaparece devuelve un poco de tiempo a la casa, y él la paga al momento con los doblones de la familia. No hay nada que vender: la mugre no sirve para nada más. Cuanto más arriba, más podrido el tiempo: la sangre seca del ático se paga a precio de oro.

**Por qué tienes más tiempo con las mejoras:** cada engranaje que recuperas permite a Anselmo retrasar la hora de inicio del bucle: 23:59:30 → 23:59:15 → … → **23:55:00**.

**Por qué hay ratas y arañas arriba:** se alimentan del tiempo estancado. Cuanto más arriba, más viejas, más grandes y más sangre dejan.

### 3.2 Texto de introducción (pantalla principal)

Tarjetas con efecto máquina de escribir, se pueden saltar con cualquier tecla:

> **1.** *Octubre de 1987. A la agencia Limpiezas Ocaso llega una carta lacrada. El matasellos es de 1923.*
>
> **2.** *«Se requiere limpieza completa de la Mansión Dumerd antes de la medianoche del 31 de octubre. Pago: mil doblones de oro. — A., mayordomo.»*
>
> **3.** *Llegas tarde. Al cruzar la puerta, el gran reloj del vestíbulo marca las 23:59:30. Tienes treinta segundos.*
>
> **4.** *Suenan las doce campanadas… y vuelves a estar en la entrada. La mansión está sucia otra vez. El reloj marca, otra vez, las 23:59:30.*
>
> **5.** *Un anciano con librea te espera junto a un carrito de escobas.*
> *«Otra vez usted. No se asuste: yo también lo recuerdo todo. Le pagaré cada mancha que limpie. Encuentre las piezas del reloj y le daré más tiempo.»*
>
> **6.** *«Esta casa no dejará llegar la medianoche hasta que esté impecable.»*
>
> **LIMPIA · COBRA · MEJORA · REPITE**

Lema bajo el logo de la pantalla de título: ***Treinta segundos para medianoche. Para siempre.***

### 3.3 Revelación progresiva: 12 notas

Una nota por sala clave. Se leen una vez y quedan en el **Diario** (persistente). No dan ventaja de juego, salvo el final verdadero si se reúnen todas.

| # | Sala | Nota | Qué revela |
|---|---|---|---|
| 1 | Vestíbulo | Carta de encargo | El encargo y la fecha imposible |
| 2 | Comedor | Menú de la última cena | 31/10/1923; un cubierto de más "para la nueva limpiadora" |
| 3 | Sala de música | Partitura *Vals de medianoche* | El tema musical del juego; Leonor lo tocaba cada noche |
| 4 | Despensa | Lista de Anselmo | "Contratar personal de limpieza para esta noche" |
| 5 | Sala de fumar | Carta del notario | El testamento se lee "cuando la casa esté en orden" |
| 6 | Galería de retratos | Retrato rayado | Un retrato del servicio con una cara arañada |
| 7 | Cuarto de los niños | Dibujo infantil | "La señora del reloj no deja salir a nadie" |
| 8 | Estudio | Testamento inacabado | Leonor desmontó el reloj para que el tiempo "esperase" |
| 9 | Dormitorio principal | Diario de Leonor | "Si muero con la casa sucia, que nadie se marche" |
| 10 | Cuarto del mayordomo | Cuaderno de Anselmo | Lleva contados 23.412 bucles |
| 11 | Cuarto oscuro | Foto del servicio, 1923 | **Tú apareces en la foto** |
| 12 | Torre del reloj | Último engranaje | Las últimas palabras de Leonor |

### 3.4 Finales

- **Final normal** (mansión al 100 % antes de medianoche): el reloj da las doce *de verdad*. Amanece. Anselmo te paga, sonríe y se desvanece. Créditos.
- **Final verdadero** (además, las 12 notas): tras los créditos, sales de la mansión… y es 1987. La casa es una ruina abandonada. En tu bolsillo hay un doblón de 1923. En la foto del servicio, tu cara ya no está.
- **Después del final:** modo contrarreloj (récord personal) y estadísticas (ver [§14](#14-ideas-para-después)).

---

## 4. El bucle de juego

### 4.1 Esquema

```
 [23:59:30 · Entrada] -> [Limpiar y cobrar al instante] -> [00:00 · 12 campanadas]
          ^                                                         |
          |                                                         v
 [La mansión vuelve a      <- [Cuarto de Anselmo:  <- [Resumen del bucle:
  estar sucia]                 comprar mejoras]         lo cobrado y los récords]
```

1. **Inicio (23:59:30 en el primer bucle).** Apareces en la entrada del vestíbulo. El reloj del HUD es la **hora de la mansión**, no una cuenta atrás: le da personalidad y comunica el lore sin texto.
2. **Juego.** Limpias, abres puertas al 100 %, cazas criaturas, buscas escaleras. **Cada mancha se cobra en el momento** (número flotante y monedas subiendo en el HUD).
3. **Medianoche.** Al llegar a 00:00 (o al elegir *Tocar las doce ya* en la pausa), suenan 12 campanadas rápidas y la pantalla se funde con un tramado (*dither*).
4. **Resumen.** Anselmo repasa el bucle: manchas por tipo, salas impecables, mejor racha, engranajes nuevos, récords por sala y total cobrado. No hay venta ni decisión: es solo información y satisfacción.
5. **Tienda.** El cuarto de Anselmo con el árbol de mejoras (ver [§7](#7-árbol-de-mejoras)).
6. **Reinicio total.** Botón *"Volver a las 23:5X:XX"*.

### 4.2 Qué se reinicia y qué se conserva

| Se reinicia cada bucle | Se conserva para siempre |
|---|---|
| Todas las manchas y su progreso | Monedas (se cobran al limpiar cada mancha) |
| Criaturas, nidos y jefe | Engranajes no gastados |
| Puertas y escaleras (cerradas) | Niveles de todas las mejoras |
| Posición (entrada del vestíbulo) | Nivel del reloj (duración del bucle) |
| Racha, fiebre y ayudantes reclutados | **Escaleras descubiertas** (marcadas en el mapa) |
| | Salas limpiadas alguna vez (engranaje ya cobrado) |
| | Notas leídas, estadísticas, récords |

**Regla de salida a mitad de bucle:** si el jugador cierra el juego en mitad de un bucle, al volver se considera que *dieron las doce* y se abre la tienda. Como todo se cobra al limpiar, no se pierde dinero; solo el resto del bucle. Así no hace falta guardar el estado de 27 salas y no hay trucos de "cerrar y recargar".

### 4.3 Duración del bucle

| Nivel de reloj | Hora de inicio | Duración |
|---|---|---|
| 0 (inicial) | 23:59:30 | 0:30 |
| 1 | 23:59:15 | 0:45 |
| 2 | 23:59:00 | 1:00 |
| 3 | 23:58:45 | 1:15 |
| 4 | 23:58:30 | 1:30 |
| 5 | 23:58:00 | 2:00 |
| 6 | 23:57:30 | 2:30 |
| 7 | 23:57:00 | 3:00 |
| 8 | 23:56:30 | 3:30 |
| 9 | 23:56:00 | 4:00 |
| 10 | 23:55:30 | 4:30 |
| 11 (máximo) | **23:55:00** | **5:00** |

El tiempo **nunca** se gana dentro del bucle: el límite de 5:00 es sagrado y es el reto final. Lo que mejora es tu velocidad.

### 4.4 El tiempo como vida

No hay barra de salud. Si una criatura te alcanza, **pierdes segundos** (−1 s una rata, −2 s una araña, −3 s una rata gorda…) con un retroceso breve y un parpadeo rojo del reloj. Es coherente con el lore (las criaturas "comen tiempo") y mantiene la presión sin introducir muertes.

---

## 5. La mansión: 3 pisos y 27 salas

### 5.1 Reglas de navegación

1. **Una sala abre sus puertas cuando está al 100 %** (todas las manchas limpias y ninguna criatura viva).
2. Las salas ya limpias en el bucle actual se pueden recorrer libremente.
3. **Las escaleras de cada piso se abren cuando todas las salas de ese piso están al 100 %** en el bucle actual.
4. **La primera vez hay que buscarlas.** Al completar el piso suena un chirrido de piedra y aparece el texto *"Algo se ha movido en la planta baja…"*. Pistas: corriente de aire (partículas que flotan hacia la escalera) y sonido más fuerte al acercarse.
5. **Siempre están en el mismo sitio.** Una vez descubiertas, quedan marcadas en el mapa para siempre y en bucles siguientes la puerta secreta brilla al completar el piso.
6. **Ayuda para el último 10 %** (característica base, no mejora): cuando una sala supera el 90 %, las manchas restantes parpadean cada segundo y el HUD muestra *"Quedan 3"*. Buscar la última mancha durante 15 s es frustrante y rompe el ritmo.

### 5.2 Piso 1 · Planta baja — *"La casa de las apariencias"*

Sin sangre ni criaturas. Polvo, barro, cera y hollín. Es el tutorial extendido y la sala de máquinas de la bola de nieve.

```
 [Despensa]---[Cocina]              [Biblioteca (E)]---[Sala de fumar]
                 |                         |
 [Comedor]---[ ======= SALÓN CENTRAL ======= ]---[Sala de música]
                             |
                        [Vestíbulo]
                             |
                          entrada
```
*(E) = escalera oculta tras una estantería que gira.*

| # | Sala | Tamaño (tiles) | Suciedad | Detalle / secreto |
|---|---|---|---|---|
| 1 | Vestíbulo | 20×10 | 24 polvo, 6 barro | Gran reloj de pie; nota 1. **El bucle 1 apenas da para limpiarlo** |
| 2 | Salón central | 36×18 (con cámara) | 30 polvo, 16 barro, 6 cera | Distribuidor con 4 anexos. Al 100 % aparece el **mosaico Dumerd** (guiño a la demo) |
| 3 | Comedor | 24×12 | 20 polvo, 10 barro, 10 cera | Mesa de 12 cubiertos; nota 2 |
| 4 | Sala de música | 20×12 | 26 polvo, 8 cera, 6 barro | Al 100 % el piano toca el *Vals de medianoche*; nota 3 |
| 5 | Cocina | 22×12 | 18 barro, 12 hollín, 6 cera | Fogones; puerta a la despensa |
| 6 | Despensa | 12×8 | 12 polvo, 10 barro | Sala corta y rápida; nota 4 |
| 7 | Biblioteca | 24×14 | 34 polvo, 10 cera, 4 hollín | **Escalera secreta** al piso 2 |
| 8 | Sala de fumar | 14×10 | 14 hollín, 8 cera, 10 polvo | Ceniceros volcados; nota 5 |

Tras el vestíbulo llegas al Salón central con **4 salas anexas** (Comedor, Sala de música, Cocina, Biblioteca) y 2 sub-anexos (Despensa y Sala de fumar). Al completar las 8 se abre la escalera.

### 5.3 Piso 2 · Planta noble — *"La casa de los secretos"*

Aparecen **ratas y arañas**. Primera sangre. Telarañas. Multiplicador de valor ×2,5.

```
               [Estudio]   [Capilla] [Cuarto de niños]
                   |           |             |
 (escalera)---[ ====== GALERÍA DE RETRATOS ====== ]---[Dorm. principal (E)]---[Vestidor]
                   |           |                                |
              [Invitados]  [Costura]                    [Baño principal]
                               |
                         [Lavandería]
```
*(E) = el espejo de cuerpo entero del dormitorio principal es la puerta a la escalera del ático.*

| # | Sala | Suciedad | Criaturas | Detalle / secreto |
|---|---|---|---|---|
| 9 | Galería de retratos | 30 polvo, 10 barro, 6 telaraña, 4 sangre | 4 ratas | **Primer contacto**: pasillo largo con cámara; nota 6 |
| 10 | Dormitorio de invitados | 24 polvo, 8 telaraña, 4 sangre | 3 ratas, 2 arañas | Cama con dosel (obstáculo grande) |
| 11 | Cuarto de los niños | 24 polvo, 10 barro, 8 telaraña | 4 arañas | Caja de música; nota 7 |
| 12 | Estudio | 26 polvo, 10 cera, 8 telaraña | 4 arañas, 2 ratas | Caja fuerte; nota 8 |
| 13 | Capilla | 20 cera, 14 polvo, 6 sangre | 4 ratas, 3 arañas | Vidriera que tiñe la luz |
| 14 | Cuarto de costura | 18 polvo, 14 telaraña | 6 arañas | Maniquíes (obstáculos) |
| 15 | Lavandería | 20 barro, 8 sangre, 6 telaraña | 6 ratas | Madriguera bajo el lavadero |
| 16 | Vestidor | 20 polvo, 10 telaraña, 4 sangre | 3 arañas, 3 ratas | Sala pequeña y densa |
| 17 | Baño principal | 16 barro, 8 sangre, 4 telaraña | 5 ratas | Las ratas salen del desagüe |
| 18 | Dormitorio principal | 24 polvo, 12 sangre, 10 telaraña, 6 cera | 5 ratas, 5 arañas | Espejo-escalera; nota 9 |

### 5.4 Piso 3 · Ático y torre — *"La casa de la verdad"*

Oscuro (visión limitada sin el Farol), ratas gordas, arañas tejedoras, nidos y sangre seca. Multiplicador ×6.

```
               [Doncellas] [Mayordomo] [Palomar]
                    |           |          |
 (escalera)---[ ========== DESVÁN ========== ]---[Trastero]---[Cuarto oscuro]
                    |            |
               [Depósito]  [Observatorio]
                                 |
                         [TORRE DEL RELOJ]
```

| # | Sala | Suciedad | Criaturas | Detalle / secreto |
|---|---|---|---|---|
| 19 | Desván | 40 polvo, 14 sangre seca, 14 telaraña | 5 ratas gordas, 6 arañas | Distribuidor oscuro |
| 20 | Cuarto de las doncellas | 22 polvo, 8 sangre seca, 8 telaraña | 3 ratas gordas, 1 tejedora | Al limpiarlo por primera vez aparecen los **Útiles de la doncella** (desbloquean su nodo; spec 003) |
| 21 | Cuarto del mayordomo | 20 polvo, 10 sangre seca, 8 cera | 4 ratas gordas | Nota 10 |
| 22 | Trastero | 44 polvo, 20 barro, 12 sangre seca | 6 ratas gordas, 2 nidos | Laberinto de muebles |
| 23 | Cuarto oscuro | 16 hollín, 10 sangre seca, 8 telaraña | 2 tejedoras, 4 arañas | Luz roja (cambio de paleta); nota 11 |
| 24 | Palomar | 24 barro, 10 sangre seca, 8 restos | 5 ratas gordas, 1 nido | Plumas en el aire |
| 25 | Depósito de agua | 30 barro, 8 sangre seca, 6 telaraña | 2 tejedoras, 3 ratas gordas | Charcos que ralentizan |
| 26 | Observatorio | 26 polvo, 12 sangre seca, 10 telaraña | 3 tejedoras, 1 nido | La luna, quieta en la ventana |
| 27 | **Torre del reloj** | 30 sangre seca, 30 telaraña, 16 restos | **La Tejedora** (jefe) + 4 tejedoras | Solo abre con el reloj a 23:55 **y** las otras 8 salas del ático al 100 %; nota 12 |

**Total: 27 salas · 12 notas · 3 escaleras secretas · 1 jefe.**

---

## 6. Suciedad, sangre y criaturas

### 6.1 Tipos de mancha

`Trabajo` = segundos de fregado con la fregona básica. `Valor` = monedas antes de multiplicadores.

| Mancha | Pisos | Trabajo | Valor | Lectura visual (también sin color) |
|---|---|---|---|---|
| Polvo | 1–3 | 0,5 | 1 | Motas grises sueltas |
| Barro | 1–3 | 0,9 | 2 | Charco marrón con borde |
| Cera | 1–3 | 1,4 | 3 | Gotas redondas color crema con brillo |
| Hollín | 1–3 | 1,6 | 4 | Mancha negra difusa con tramado |
| Telaraña | 2–3 | 1,2 | 5 | Líneas blancas en esquinas y bajo muebles |
| Sangre | 2 | 2,2 | 9 | Salpicadura roja con gotas satélite |
| Sangre seca | 3 | 3,5 | 16 | Costra granate oscura, borde agrietado |
| Restos | 3 | 2,8 | 12 | Huesecillos y pelo |

**Multiplicador de piso:** ×1 · ×2,5 · ×6.

### 6.2 Regla de la sangre

- **Piso 1: cero sangre.** Ni manchas iniciales ni criaturas. El jugador aprende a limpiar en paz y la primera rata llega como sorpresa.
- **Piso 2:** la sangre aparece de dos formas: unas pocas manchas antiguas y, sobre todo, la que dejan las criaturas al morir.
- **Piso 3:** sangre seca (más trabajo y más valor) y restos.
- **Opción de accesibilidad "Sin sangre":** la sangre pasa a ser *tinta morada* con el mismo valor y la misma mecánica.

### 6.3 Criaturas

| Criatura | Piso | Vida | Comportamiento | Ensucia mientras vive | Al morir deja | Te quita |
|---|---|---|---|---|---|---|
| Rata | 2 | 2 | Corre pegada a las paredes, huye si te acercas | Huellas de barro cada 2 tiles | 1 sangre + 1 barro | 1 s |
| Araña | 2–3 | 3 | Espera en esquinas, salta cuando pasas cerca | 1 telaraña cada 6 s | 1 sangre + 1 telaraña | 2 s + pegajoso 1 s |
| Rata gorda | 3 | 12 | Embiste en línea recta, se aturde contra la pared | Huellas de barro y restos | 2 sangre seca + 2 restos | 3 s |
| Tejedora | 3 | 22 | Dispara telas que te ralentizan | 1 telaraña cada 3 s | 3 sangre seca + 2 telaraña | 3 s + red 2 s |
| Nido de ratas | 3 | 45 | Inmóvil; genera una rata gorda cada 8 s | — | 4 sangre seca + 3 restos | — |
| **La Tejedora** (jefa) | Torre | 500 | 3 fases (ver abajo) | Telas por toda la sala | 20 sangre seca + 10 restos | 5 s |

Todas dan además una **recompensa por captura** de 6 monedas × multiplicador de piso (×25 la jefa).

**Cómo se pelea (implementado en F3):** no hay botón de golpe aparte. **La fregona es la escoba**: al fregar se golpea a todo lo que haya delante, en el radio del cabezal (+ el alcance del tirachinas). Así los controles se quedan en un solo botón, también en el móvil. Las ratas salen de las madrigueras (`H` en la pared) y dejan huellas de barro (máx. 14 manchas extra por sala y bucle). Las arañas tejen y saltan. Las ratas gordas embisten en línea recta y quedan aturdidas si chocan contra la pared. Las tejedoras disparan tela que ralentiza. Los nidos generan ratas gordas hasta que se destruyen.

**Decisión estratégica clave:** las criaturas vivas **siguen ensuciando**, y una sala **no llega al 100 % mientras quede una viva**. ¿Las matas primero (rápido, pero luego hay sangre que limpiar) o limpias primero y ellas siguen ensuciando? Con la escoba dejan sangre (más dinero y más trabajo); con el spray o el vapor mueren "limpias" (menos dinero, menos tiempo). Al principio conviene la sangre; en el sprint final, la limpieza.

**La Tejedora (jefa final):**
1. **Fase 1:** cae del techo y dispara telas en abanico. Hay que esquivarlas mientras se le hace daño.
2. **Fase 2 (60 % de vida):** se esconde entre los engranajes y suelta crías. Limpiar las telas que la sujetan la deja expuesta.
3. **Fase 3 (25 %):** se lanza a por ti; cada golpe que recibe salpica sangre por toda la torre.
4. **Muerte:** salpicadura enorme. La última mancha de la mansión es la suya: al limpiarla, cámara lenta, 12 campanadas *reales* y final.

### 6.4 Generación procedural de la sangre

- Al morir: 1 mancha grande en la posición de la criatura y 2–5 gotas desplazadas **en la dirección del golpe**.
- Las gotas se sitúan solo en casillas transitables (como hoy en [game.js:65-82](game.js#L65-L82)).
- El rastro de huellas de las ratas se genera sobre la marcha, con un límite de manchas por sala para no saturar.
- Todo con generador con semilla: mismo bucle, misma sangre (si haces lo mismo).

---

## 7. Árbol de mejoras

### 7.1 Monedas y engranajes

- **Monedas (doblones):** se cobran al instante por cada mancha limpia (valor × multiplicador de piso × racha × Tarifa nocturna). No hay venta. Pagan todas las mejoras.
- **Engranajes:** hay uno escondido bajo la suciedad de **cada sala**; aparece la **primera vez** que la limpias al 100 % (27 en total) y los pisos completados por primera vez dan +2 extra (33 en total). Pagan el **reloj**, junto con monedas.

Así el tiempo queda ligado a la exploración (no se puede comprar 5 minutos solo acumulando monedas en el vestíbulo) y el poder queda ligado a la economía. Las dos monedas se alimentan entre sí: más poder → salas nuevas → engranajes → más tiempo → más dinero.

### 7.2 Fórmula de coste

```
coste(nivel) = base × crecimiento ^ nivel        (nivel actual, empezando en 0)
```

**Fuente única de verdad (F2):** todos estos números viven en [src/data.js](src/data.js): `MD.UPGRADES` para costes y requisitos, y `MD.effects()` para lo que hace cada nivel. El juego y el simulador cargan ese mismo archivo, así que **no hay que copiar números a mano**: se cambian en `data.js` y se ejecuta `node tools/balance-sim.js`. Desde F2, los 28 nodos del árbol están en el simulador. La columna *Mecánica* indica en qué fase funciona en el juego: las de F3/F4 ya tienen sus números, pero necesitan criaturas u oscuridad.

### 7.3 Rama ⏱ Relojería (engranajes + monedas) (S)

| Nivel | Duración | Engranajes | Monedas |
|---|---|---|---|
| 1 | 0:45 | 1 | 20 |
| 2 | 1:00 | 1 | 80 |
| 3 | 1:15 | 2 | 250 |
| 4 | 1:30 | 2 | 700 |
| 5 | 2:00 | 2 | 2.000 |
| 6 | 2:30 | 3 | 5.000 |
| 7 | 3:00 | 3 | 12.000 |
| 8 | 3:30 | 3 | 25.000 |
| 9 | 4:00 | 4 | 45.000 |
| 10 | 4:30 | 4 | 70.000 |
| 11 | 5:00 · *Llave de la torre* | 5 | 100.000 |

Engranajes necesarios para el reloj: 30 de 33. Antes de la torre se pueden conseguir exactamente 30 (26 salas + 2 por el piso 1 + 2 por el piso 2), así que el nivel 11 exige **haber limpiado alguna vez todas las salas menos la torre**: la torre solo se abre cuando de verdad toca. Los 3 restantes (torre + piso 3 completo) llegan con el final y se gastan en Reliquias para el modo contrarreloj.

**Reliquias (engranajes posteriores al final, compra única; en la pestaña RELOJ):**

| Reliquia | Coste | Efecto | Mecánica |
|---|---|---|---|
| Campanilla de plata | 1 ⚙ | Las escaleras ya descubiertas se abren con el piso al 95 % en vez del 100 % | F2 |
| Llave de servicio | 1 ⚙ | Atajo permanente Cocina ↔ Galería: trampilla del montaplatos en la pared norte de las dos salas. En contrarreloj ahorra pasos, pero la torre exige la mansión entera | F3 |
| Retrato de Leonor | 1 ⚙ | +10 % de pago por cada mancha | F2 |

Las reliquias no se pueden comprar antes del final: si se gastaran engranajes en ellas, faltarían para el reloj de 5:00 y la torre no se abriría nunca.

### 7.4 Rama 🧽 Limpieza

| Mejora | Niveles | Efecto por nivel | Base | Crec. | Requisito | Mecánica |
|---|---|---|---|---|---|---|
| Fregona reforzada | 20 | +22 % de poder (compuesto) | 12 | ×1,75 | — | F1 |
| Cabezal múltiple | 6 | +1 mancha simultánea y +4 px de radio | 80 | ×3,4 | Fregona 3 | F1 |
| Productos químicos | 4 | −25 % de trabajo en sangre, telaraña y restos (compuesto) | 400 | ×3,0 | Piso 2 | F2 |
| Aspiradora de trineo | 1 | Polvo y barro cuestan un 60 % menos; el polvo bajo tus pies se aspira al caminar | 1.500 | — | Piso 2 | F2 |
| Vaporeta industrial | 3 | ×1,6 de poder; aura de 1 tile que limpia mientras caminas | 90.000 | ×3,2 | Piso 3 | F2 |
| Pulidora "Medianoche" | 1 | Deja una estela de 3 tiles limpia tras de ti | 400.000 | — | Vaporeta 3 · Piso 3 | F2 |

### 7.5 Rama 🏃 Movilidad

| Mejora | Niveles | Efecto | Base | Crec. | Requisito | Mecánica |
|---|---|---|---|---|---|---|
| Zapatillas de suela blanda | 10 | +10 % de velocidad | 20 | ×1,8 | — | F1 |
| Brújula de manchas | 1 | Flecha hacia la mancha restante más cercana (sala ≥ 80 %) | 150 | — | — | F1 |
| Plano de la mansión | 1 | Plano con la tecla M (y en la pausa): % por sala, sala actual, escaleras descubiertas | 300 | — | Planta baja impecable alguna vez | F2 |
| Patines | 3 | Esprint (Mayús, K o botón B): 3 tiles, recarga 2 s → 1,5 s → 1 s | 2.000 | ×3,5 | Zapatillas 4 | F2 |
| Farol de aceite | 3 | Radio de visión en el ático: 3 → 5 → 7 → sala entera | 5.000 | ×2,5 | Piso 3 | F4 |

### 7.6 Rama 🤖 Ayudantes

| Mejora | Niveles | Efecto | Base | Crec. | Requisito | Mecánica |
|---|---|---|---|---|---|---|
| Robot fregador | 6 | Friega solo: 1,2 trabajo/s, ×1,8 por nivel. Con cada nivel, manchas más difíciles: nv 1–2 polvo y barro · 3 cera y hollín · 4 telarañas · 5–6 sangre y restos (spec 003). **Te sigue entre salas** (arregla T3) | 150 | ×2,3 | — | F1 |
| Gato Bigotes | 3 | Persigue y caza todas las ratas de la sala desde el nivel 1 (a las gordas les hace daño); cada nivel corre más (×1 / ×1,31 / ×1,63) | 2.500 | ×3,0 | Piso 2 | F3 |
| Ejército de robots | 3 | Al completar una sala, se queda un minirrobot que te sigue el resto del bucle (máx. 2/4/8; friega a la mitad que el robot y las mismas manchas) | 15.000 | ×4,0 | Robot 4 | F2 |
| Útiles de la doncella | 1 | Robots y minirrobots friegan también sangre seca y van ×1,5 (sustituye a la Doncella fantasma; spec 003) | 250.000 | — | Encontrarlos (sala 20) · Robot 5 · Piso 3 | F2 |

### 7.7 Rama ⚔ Armas (aparecen al llegar al piso 2)

| Arma / mejora | Niveles | Efecto | Base | Crec. | Requisito | Mecánica |
|---|---|---|---|---|---|---|
| Escoba de combate | 10 | +1 de daño (base 1, 2 golpes/s). Mata con sangre | 300 | ×2,2 | Piso 2 | F3 |
| Spray insecticida | 4 | Daño de la escoba ×(1 + 0,5 × nivel); las arañas mueren **sin sangre** | 1.500 | ×2,6 | Piso 2 | F3 |
| Botas de puntera | 1 | Pisotón: mata ratas normales al contacto | 4.000 | — | Escoba 3 | F3 |
| Trampas | 3 | Cada bucle empieza con 2/4/6 trampas puestas en madrigueras | 8.000 | ×3,0 | Piso 2 | F3 |
| Tirachinas de jabón | 3 | Al fregar también aciertas a las criaturas a +60/80/100 px (60 % del daño): menos carreras | 12.000 | ×2,6 | Piso 3 | F4 |
| *Vapor letal* (sinergia) | — | Con Vaporeta 2 + Spray 4: las criaturas pequeñas mueren al tocar el aura y no manchan | gratis | — | Vaporeta 2 + Spray 4 | F4 |

### 7.8 Rama 💰 Negocio

| Mejora | Niveles | Efecto | Base | Crec. | Requisito | Mecánica |
|---|---|---|---|---|---|---|
| Racha | 8 | Sube el tope del multiplicador de racha: ×1,5 → +0,25 por nivel (máx. ×3,5) | 50 | ×2,8 | — | F1* |
| Tarifa nocturna | 10 | +10 % de pago por cada mancha limpia | 120 | ×2,6 | — | F1 |
| Sello de impecable | 3 | +15 % / +30 % / +50 % del valor de la sala al dejarla al 100 % | 3.000 | ×3,5 | Tarifa 3 | F2 |
| Fiebre de limpieza | 3 | Completar 2 salas en menos de 20 s activa la fiebre: +25 % de velocidad y poder durante 5/8/12 s | 6.000 | ×3,2 | Racha 3 | F2 |

\* El simulador modela la racha como un multiplicador medio (1,25 + 0,10 por nivel, limitado por el tope de `MD.effects`); conviene medir la racha real en pruebas (el informe guarda la mejor racha de cada bucle).

**Ajuste de F2:** con los precios iniciales, Patines, Sello, Fiebre y Ejército aceleraban tanto el final que el último bucle solo necesitaba 217 de los 300 s (la regla pide ≥ 225). Se probaron cuatro combinaciones y se eligió la que deja el sprint final en 236 s (79 %): Patines 800 → 2.000, Sello 1.000 → 3.000, Fiebre 3.000 → 6.000 y Ejército 6.000 → 15.000.

### 7.9 Cómo debe verse la tienda

```
+--------------------------- EL CUARTO DE ANSELMO ----------------------------+
|  Bucle anterior: 9 salas, mejor racha 41 ................ +1.488 ¤          |
|  ¤ 4.339     Engranajes 5     Próximo reloj: 2:30 (3 engr. + 5.000 ¤)       |
+-----------------------------------------------------------------------------+
| [RELOJ] [LIMPIEZA] [MOVILIDAD] [AYUDANTES] [ARMAS] [NEGOCIO]                |
|                                                                             |
|  [icono] FREGONA REFORZADA      ■■■■■■□□□□□□□□□□□□□□   Nv 6/20              |
|          Poder 3,30 -> 4,02 (+22 %)                    Coste: 345 ¤         |
|  [icono] CABEZAL MÚLTIPLE       ■■□□□□                 Nv 2/6               |
|          3 manchas -> 4 manchas                        Coste: 925 ¤         |
|  [ ? ]   ????????               Requiere: llegar al piso 2                  |
|                                                                             |
|                                    [ VOLVER A LAS 23:58:30 ]                |
+-----------------------------------------------------------------------------+
```

- Cada mejora muestra **el valor actual → el siguiente** (no solo "+22 %").
- Las mejoras bloqueadas aparecen como siluetas con su requisito: generan curiosidad.
- **Sugerencia de Anselmo:** una línea que recomienda la compra más útil ("Con más tiempo llegaría a la biblioteca").
- Atajo de teclado: `Intro` repite la última compra; `R` empieza el bucle.

---

## 8. Balance y curva bola de nieve

### 8.1 Fuentes de la bola de nieve

**Entre bucles (meta):**
- Mejoras multiplicativas que se combinan: poder × manchas simultáneas × velocidad + ayudantes.
- Multiplicador de piso (×1 → ×2,5 → ×6): llegar más lejos multiplica los ingresos.
- Tiempo de reloj (×10 entre el inicio y el final).

**Dentro del bucle:**
- **Racha:** cada mancha limpiada en menos de 1,5 s tras la anterior suma; multiplicador = 1 + 0,05 × racha hasta el tope.
- **Fiebre de limpieza:** encadenar salas acelera aún más.
- **Ejército de robots:** cada sala completada añade un ayudante para el resto del bucle.
- **Salas iniciales triviales:** como el piso 1 tarda cada vez menos, sobra más tiempo para los pisos que pagan más.

### 8.2 Curva simulada

Resultado de `node tools/balance-sim.js` con las 27 salas reales de `src/data.js` y el árbol completo (28 nodos). El jugador simulado recorre la mansión en orden, cobra cada mancha al limpiarla y compra primero reloj y después la mejora más barata, con 25 s de tienda por bucle.

| Bucle | Reloj | Salas al 100 % | Ingresos del bucle | Minuto acumulado | Hito |
|---|---|---|---|---|---|
| 1 | 0:30 | 1 | 47 | 1 | Vestíbulo justo al sonar las doce |
| 6 | 0:45 | 2 | 230 | 7 | Primer Salón central |
| 8 | 1:15 | 5 | 490 | 10 | Compra el primer robot |
| 11 | 1:30 | 8 | 880 | 15 | **Piso 1 completo**, escalera encontrada |
| 13 | 2:00 | 9 | 2.431 | 19 | Galería completada (**primera rata y primera sangre** en el bucle 12, minuto ~17) |
| 15 | 2:30 | 13 | 6.502 | 25 | Mitad del piso 2 |
| 17 | 3:00 | 18 | 15.257 | 32 | **Piso 2 completo** |
| 20 | 4:00 | 23 | 78.130 | 44 | Ático a medias |
| 21 | 4:30 | 26 | 115.791 | 49 | Todo menos la torre |
| 22 | **5:00** | **27** | 146.052 | **53** | **Victoria** (266 s de 300) |

**Lectura:**
- **22 bucles y ~53 minutos** para un jugador eficiente. Un jugador real (explora, lee notas, falla) tarda entre 1,3 y 1,8 veces más: **75–100 minutos**. Dentro del objetivo de 1–2 horas.
- **Ingresos ×2.700** entre el primer y el último bucle: bola de nieve real.
- **Salas por bucle:** 1 → 27. El vestíbulo pasa de **~30 s a ~3 s**.
- El último bucle usa **266 de los 300 s**: el sprint final es exigente pero tiene margen para errores.
- **Bucles sin compra:** 19 %, siempre ahorrando para el reloj. Aceptable; nunca hay más de un bucle seguido sin progreso.
- **Salas nuevas por bucle:** 0,73 → 1,67 → 1,80. Cada piso se conquista más rápido que el anterior (regla 3).
- **Minutos por piso:** 15 · 16,5 · 21. El ático es el más largo en minutos porque cada bucle dura ya 4–5 min e incluye a la jefa: es el clímax.
- **Ajuste de F3:** multiplicador de piso ×1 · ×3 · ×7,2 (antes ×2,5 · ×6) y reloj más barato en monedas en los niveles 5–10. Con eso el piso 2 bajó de 21 a 16,5 minutos.
- **Comprobado en el juego real** (bot en Edge): con todas las mejoras, la mansión entera, incluida La Tejedora, se limpia en un bucle con 40 s de margen. Con mejoras intermedias, el bot llega al final del piso 2 antes de las doce, que es lo esperado para esa etapa.

### 8.3 Reglas de balance (para cuando se toquen números)

1. **Regla de 1–2 bucles:** la siguiente compra relevante debe poder pagarse en 1–2 bucles.
2. **Sin muros:** nunca más de 2 bucles seguidos sin sala nueva **ni** compra. En las primeras versiones del simulador apareció un muro de 9 bucles cuando el último nivel de reloj costaba 600.000 monedas; se resolvió pagando el reloj con engranajes.
3. **Bola de nieve: cada piso se conquista más rápido que el anterior**, medido en **salas nuevas por bucle**. *Cambio de F3:* la regla original pedía menos **minutos** por piso, pero eso es imposible con este diseño. El bucle se alarga a propósito (de 30 s a 5 min), así que cada bucle de los pisos altos cuesta más minutos reales. Se probaron 216 combinaciones de reloj, monedas, manchas y multiplicadores, y ninguna lo cumplía. Lo que el jugador percibe es cuánto avanza por bucle, y eso sí crece en cada piso. Los minutos por piso quedan como dato informativo (15 · 16,5 · 21).
4. **El 5:00 tiene que hacer falta:** el reloj máximo es la llave de la torre y el último bucle debe usar al menos el 75 % del tiempo.
5. **Rendimientos decrecientes suaves** en cabezal y ayudantes para que ninguna rama sola gane la partida.
6. Toda mejora nueva entra en `src/data.js` (`MD.UPGRADES` + `MD.effects`). Si su efecto no es una fórmula que el simulador ya use, se modela en `roomCost()` de `tools/balance-sim.js` antes de fijar su precio.
7. **Automático:** `node tools/balance-sim.js` comprueba las reglas 2, 3 y 4, la duración y los bucles sin compra, y termina con error si alguna falla. `node tools/check-data.js` valida las salas y el árbol: requisitos que existen, efectos sin `NaN` en todos los niveles y textos que caben en la tienda.

### 8.4 Métricas para las pruebas con jugadores

| Métrica | Objetivo |
|---|---|
| Minuto en que se abre el Salón central | 5–9 |
| Minuto de la primera sangre | 18–28 |
| Duración total | 60–120 min |
| % de bucles sin compra | < 25 % |
| Tiempo máximo buscando la última mancha de una sala | < 8 s |
| Abandono antes del piso 2 | < 30 % |

Conviene guardar estas estadísticas en el propio juego (pantalla de estadísticas) para que los probadores las compartan.

---

## 9. Dirección de arte 8 bits

### 9.1 Restricciones de "consola"

| Restricción | Valor propuesto | Por qué |
|---|---|---|
| Resolución interna | **320×180** | 16:9, escala exacta a 1280×720 (×4) y 1920×1080 (×6) |
| Escalado | **Solo múltiplos enteros**, con bandas negras | Todos los píxeles del mismo tamaño |
| Suavizado | `imageSmoothingEnabled = false` + `image-rendering: pixelated` | Nada de desenfoque |
| Rejilla | Tiles de 16×16 (compuestos por bloques de 8×8) | Estándar de la época |
| Sala de una pantalla | 20×10 tiles (320×160) + 20 px de HUD | Las salas grandes usan cámara |
| Paleta | **32 colores fijos** (ver [§15.1](#151-paleta-propuesta-32-colores)) | Coherencia y aspecto "de cartucho" |
| Colores por sprite | 3–4 + contorno | Legibilidad |
| Animación | Por fotogramas, 8–12 fps | El "salto" característico |
| Posiciones | Siempre enteras (cámara incluida) | Sin parpadeo de subpíxel |
| Transparencia | Sin alfa: tramado (*dither*) ordenado | Las consolas no mezclaban colores |
| Fuente | Mapa de bits 8×8 (o 5×7 en celda de 6×8) | El texto también es píxel |

Es un estilo **"neo 8 bits"**: respeta el espíritu (resolución, paleta, fotogramas) sin las limitaciones técnicas reales (límite de sprites por línea, etc.).

### 9.2 Perspectiva y sala tipo

Vista cenital 3/4, como las aventuras de 8 bits:
- **Pared norte** de 2 tiles de alto vista de frente: cuadros, ventanas con luna, candelabros, puertas.
- **Paredes laterales y sur** como borde de 1 tile visto desde arriba, con puertas como huecos.
- **Luz** siempre desde arriba a la izquierda: sombra de 1 px abajo a la derecha en muebles y personajes.

```
+--------------------------------------------------------------+
| 23:59:41  ¤1.234  Engr.3  RACHA x2,5  VESTÍBULO ▓▓▓▓░ 87%    |  <- HUD (20 px)
+--------------------------------------------------------------+
|############[ventana]######[RELOJ]########[ventana]###########|  <- pared norte (2 tiles)
|##############################################################|
|#                                                            #|
|#   [sofá]              :::alfombra:::            [planta]   #|
|#                       :::        :::                       #|
|#                       :::  (tú)  :::                       #|
|#   [planta]            :::        :::              [sofá]   #|
|#                                                            #|
|#########################[ entrada ]##########################|
+--------------------------------------------------------------+
```

### 9.3 Tilesets por piso

| Piso | Suelo | Paredes | Ambiente |
|---|---|---|---|
| 1 · Planta baja | Mármol ajedrezado (vestíbulo), parquet en espiga, alfombras burdeos con flecos | Papel pintado dorado y zócalo de madera | Cálido: dorados y maderas |
| 2 · Planta noble | Moqueta granate gastada, baldosa hidráulica (baño, lavandería) | Papel pintado despegado, retratos | Vino y violeta, más oscuro |
| 3 · Ático | Tablones con huecos, vigas | Madera desnuda, tejado inclinado | Frío: azules y grises, luz de luna |

Cada tileset: ~48 tiles (suelo ×4 variantes, bordes, esquinas, puertas abiertas/cerradas/brillando, escalera secreta cerrada/abierta, 10–15 muebles).

### 9.4 Sprites y animaciones

| Sprite | Tamaño | Animaciones (fotogramas) |
|---|---|---|
| Protagonista | 16×16 | 4 direcciones × (reposo 2, andar 4, fregar 2, golpear 3, daño 1) + celebrar 2 |
| Fregona (capa aparte) | 16×16 | Se dibuja encima según dirección; cambia de aspecto con el nivel de Fregona/Cabezal |
| Robot | 12×12 | Andar 2, limpiar 2 |
| Gato | 16×12 | Andar 4, saltar 2 |
| Rata / Rata gorda | 12×8 / 16×12 | Correr 2, morir 2 |
| Araña / Tejedora | 10×8 / 16×16 | Andar 2, saltar 2, disparar 2 |
| Nido | 16×16 | Latido 2 |
| La Tejedora | 48×48 | Por fase: reposo 2, ataque 3, herida 1 |
| Anselmo (tienda) | 32×48 retrato | Hablar 2, pestañear 1 |
| Manchas | 16×16 | 3 estados por tipo: 100 % / 66 % / 33 %, ×4 variantes |

**Contorno selectivo:** 1 px oscuro alrededor de personajes, criaturas y muebles altos (no del suelo). Es lo que más legibilidad aporta.

Se recomienda dibujar en **Aseprite** o **LibreSprite** y exportar una hoja de sprites PNG + JSON. Dibujar a mano con `fillRect` (como ahora) se puede mantener para prototipar, pero no escala a 27 salas y ~40 sprites.

### 9.5 Luz y oscuridad

- Capa de oscuridad por sala **pre-renderizada** con tramado Bayer 4×4 (sin alfa).
- Piso 1: casi sin oscuridad. Piso 2: viñeta suave. Piso 3: solo ves dentro del radio del Farol y de las velas.
- Últimos 10 segundos del bucle: la viñeta se tiñe de rojo con tramado y late con el tic-tac.

### 9.6 Efectos de pantalla

- **Temblor** de 1–2 px enteros al matar y al abrir una puerta.
- **Destello** blanco de 1 fotograma al golpear (cambio de paleta del sprite).
- **Transición entre salas:** barrido de pantalla en la dirección de la puerta (como el cambio de pantalla de las aventuras clásicas), 0,25 s.
- **Fin del bucle:** fundido por tramado en 12 pasos sincronizados con las campanadas.
- **Filtro CRT** opcional (líneas de barrido), desactivado por defecto.

### 9.7 Interfaz dentro del canvas

- HUD, menús, tienda y textos se dibujan **en el canvas** con la fuente de mapa de bits y cuadros de diálogo con borde de 9 piezas.
- Para accesibilidad se mantiene una capa HTML invisible con `aria-live` que anuncia el reloj, la sala y los mensajes (aprovecha lo que ya hay).
- Pantalla de título: silueta de la mansión con relámpagos, el reloj de la torre a las 23:59:30 y el menú `NUEVA PARTIDA · CONTINUAR · DIARIO · OPCIONES`.

---

## 10. Audio chiptune

### 10.1 Motor de 4 canales (Web Audio, sin librerías)

| Canal | Implementación | Uso |
|---|---|---|
| Pulso 1 | `OscillatorNode` + `PeriodicWave` con ciclo de trabajo 12,5 / 25 / 50 % | Melodía |
| Pulso 2 | Igual | Armonía y efectos |
| Triángulo | `OscillatorNode` tipo `triangle` | Bajo |
| Ruido | `AudioBuffer` generado con un LFSR de 15 bits | Percusión, fregado, explosiones |

El `tone()` actual ([game.js:107-120](game.js#L107-L120)) es la semilla de este motor.

### 10.2 Música

| Pista | Cuándo | Tempo | Carácter |
|---|---|---|---|
| *Vals de medianoche* | Título y tienda | 3/4, 90 bpm | Menor, de caja de música |
| *Ragtime del polvo* | Piso 1 | 120 bpm | Juguetón |
| *Nocturno de las ratas* | Piso 2 | 140 bpm | Tenso, bajo insistente |
| *Engranajes* | Piso 3 | 160 bpm | Percusión de tic-tac |
| *La Tejedora* | Jefa | 170 bpm | Frenético |
| *Doce campanadas* | Final | — | El vals en mayor |

**Música dinámica:** en los últimos 30 s el tempo sube un 15 %; en los últimos 10 s entra un tic-tac en el canal de ruido.

### 10.3 Efectos de sonido

Fregar (ruido filtrado), mancha limpia (arpegio corto; **el tono sube con la racha**), sala al 100 % (fanfarria de 4 notas), puerta, escalera secreta (ruido grave largo), golpe, chillido de rata, araña, daño (pitido descendente), compra, línea del resumen del bucle, campanada.

---

## 11. Sensación trepidante (*game feel*)

1. **Números flotantes** (`+3`, `+16`) con la fuente de mapa de bits, de color según el tipo de mancha.
2. **Contador de racha** grande que tiembla al subir de nivel y se rompe con un sonido al perderla.
3. **Pausa de impacto** de 40 ms al matar una criatura.
4. **Brillo de "¡IMPECABLE!"** al dejar una sala al 100 %, con las puertas abriéndose a la vez.
5. **Cámara lenta** en la última mancha de la mansión.
6. **Cobro inmediato:** cada mancha suelta su número flotante y el contador de monedas del HUD sube mientras friegas; el resumen del bucle destaca los récords batidos.
7. **Mostrar el progreso:** en la tienda, una línea *"Bucle anterior: vestíbulo en 0:07 (récord: 0:05)"*. Ver bajar los tiempos de las primeras salas es la recompensa de la bola de nieve.
8. **Controles inmediatos:** sin aceleración ni inercia; el personaje para en seco.
9. **Ayudantes visibles:** con 1 robot, 8 mini-robots y 1 gato la pantalla debe parecer un enjambre; es la imagen de "voy rapidísimo".

---

## 12. Arquitectura técnica

### 12.1 Estructura de archivos

Mantener JavaScript sin dependencias, separado en módulos:

```
index.html
src/
  main.js              arranque y bucle principal
  state.js             estado meta + estado del bucle, guardado y migración
  data/
    rooms.js           27 salas en ASCII (ver 15.2)
    upgrades.js        árbol de mejoras (los mismos números que el simulador)
    creatures.js
    stains.js
    lore.js            notas e intro
  systems/
    input.js           teclado, táctil (joystick 8 direcciones), mando
    movement.js        colisión por tiles
    cleaning.js        fregado, racha, fiebre
    creatures.js       IA, ataques, rastro de suciedad
    helpers.js         robot, gato (BFS reutilizado)
    economy.js         pago por mancha, compras, reloj
    doors.js           puertas al 100 %, escaleras, descubrimiento
  render/
    renderer.js        capas, cámara, escala entera
    sprites.js         hoja de sprites + animaciones
    font.js            fuente de mapa de bits
    fx.js              partículas, temblor, transiciones
  ui/
    hud.js  shop.js  menus.js  intro.js
  audio/
    chip.js            motor de 4 canales
    music.js           secuenciador
assets/
  sprites.png  sprites.json  tiles-p1.png  tiles-p2.png  tiles-p3.png
tools/
  balance-sim.js
```

**Ojo:** los módulos ES (`<script type="module">`) no cargan abriendo `index.html` con doble clic (`file://`). Dos opciones:
- Desarrollo con un servidor local (`npx serve .`).
- Empaquetar a un solo archivo con **esbuild** (`npx esbuild src/main.js --bundle --outfile=game.js`) para que el `index.html` siga funcionando sin servidor.

### 12.2 Estado: meta frente a bucle (arregla T1, T8, T9)

```js
// Persistente: se guarda en localStorage
meta = {
  version: 2,
  coins: 0, gears: 0, clockLevel: 0,
  upgrades: { fregona: 0, cabezal: 0 /* … */ },
  clearedOnce: [],         // ids de salas que ya dieron engranaje
  stairsFound: [],         // [1, 2]
  lore: [],                // notas leídas
  stats: { loops: 0, best: null, roomRecords: {}, dirt: 0, blood: 0, kills: 0 },
  settings: { sound: true, blood: true, crt: false }
};

// Del bucle: se genera desde cero en cada bucle a partir de semillas fijas
run = {
  loop, timeLeft, roomId, x, y,
  rooms: { [id]: { stains, creatures, complete } },
  haul: { polvo: 0 /* … */ },
  streak: 0, fever: 0, helpers: []
};
```

- **Migración:** si se encuentra un guardado `mansondumerd-demo-v1`, se descarta mostrando *"Nueva versión: partida reiniciada"* en lugar de fallar en silencio.
- El estado del bucle **no se guarda** (ver la regla de salida de [§4.2](#42-qué-se-reinicia-y-qué-se-conserva)).

### 12.3 Bucle de tiempo fijo (arregla T7)

```js
const STEP = 1 / 60;
let acc = 0;
function frame(now) {
  acc += Math.min(0.25, (now - last) / 1000);
  last = now;
  while (acc >= STEP) { update(STEP); acc -= STEP; }
  render();
  requestAnimationFrame(frame);
}
```

Un único sitio descuenta el reloj, la física es determinista y la misma ruta da el mismo resultado (útil para el modo contrarreloj).

### 12.4 Render por capas (arregla T4, T5, T6)

1. **Fondo de la sala** (suelo, paredes, muebles fijos): se dibuja **una vez** al entrar en un canvas fuera de pantalla.
2. **Manchas:** otro canvas fuera de pantalla que solo se repinta cuando cambia una mancha.
3. **Sprites dinámicos** ordenados por Y (se mantiene la idea de [game.js:657-661](game.js#L657-L661)).
4. **Partículas** con *pool* de objetos (sin crear objetos cada fotograma).
5. **Oscuridad** pre-renderizada por sala.
6. **HUD.**

Escalado entero:

```js
const W = 320, H = 180;
function resize() {
  const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
  canvas.style.width = `${W * s}px`;
  canvas.style.height = `${H * s}px`;
}
```

### 12.5 Salas como datos (arregla T2)

Cada sala se escribe como un mapa ASCII; las puertas, la colisión y los puntos de aparición salen del propio mapa (ver [§15.2](#152-formato-de-sala-en-ascii)). Las puertas dejan de depender de `x = 200` y una sala puede tener las que haga falta.

### 12.6 Controles

Controles implementados (F6):

| Acción | Teclado | Mando (Gamepad API) | Táctil |
|---|---|---|---|
| Moverse | WASD / flechas | Stick izquierdo / cruceta | Joystick virtual de 8 direcciones |
| Fregar **y golpear** | Espacio / J / Z | A | Botón A |
| Esprint (Patines) | Mayús / K / L | X | Botón B |
| Plano | M / Tab | Y / Select | Tocar el HUD |
| Pausa | Esc / P | Start / B | Botón II |
| Empezar (en la tienda) | R | — | Botón de la tienda |

Las teclas no se pueden reasignar todavía. Queda como idea en §14.

---

## 13. Hoja de ruta por fases

| Fase | Contenido | Hecho cuando… |
|---|---|---|
| **F0 · Cimientos** ✅ | Resolución 320×180 con escala entera, paso de tiempo fijo, estado meta/bucle, salas en ASCII, render por capas | La demo actual funciona igual con la nueva base y a 60 fps en móvil |
| **F1 · El bucle** ✅ | 30 s, reinicio total, reloj 23:59:30, cobro inmediato por mancha y resumen del bucle, tienda nueva, **Piso 1 completo** (8 salas), puertas al 100 %, escalera secreta, intro con lore | Se juegan los primeros 15 minutos de principio a fin |
| **F2 · Árbol de mejoras** ✅* | Las 6 ramas con niveles; simulador sincronizado con `src/data.js` | El simulador y el juego usan los mismos números; prueba con 3 personas (*herramientas listas, prueba pendiente) |
| **F3 · Piso 2** ✅ | 10 salas, ratas, arañas, sangre, armas, gato; ajustar el ritmo del piso 2 (regla 3 de §8.3) | La primera sangre llega entre el minuto 18 y el 28 (simulador: ~17–19) |
| **F4 · Piso 3 y final** ✅ | 9 salas, oscuridad, nidos, La Tejedora, 12 notas, finales | Se puede terminar el juego en 60–120 min (simulador: 53 min óptimos → 70–95 reales) |
| **F5 · Arte y audio** ✅ | Sprites de criaturas, 3 tilesets nuevos, muebles, música de 4 canales | Ningún color fuera de la paleta; todas las pistas en su sitio (`tools/check-assets.js`) |
| **F6 · Pulido** ✅* | *Game feel*, accesibilidad, móvil, estadísticas, contrarreloj | Métricas de [§8.4](#84-métricas-para-las-pruebas-con-jugadores) dentro de objetivo (*pendiente de la prueba con jugadores) |

Recomendación: **no pasar de F1 hasta que los primeros 15 minutos enganchen**. Si el bucle de 30 s no es divertido en el piso 1, más salas no lo arreglan.

**Qué quedó en F0 + F1 (implementado):**
- Scripts clásicos en `src/` con un espacio de nombres `MD`, sin herramientas de compilación: `index.html` funciona abriéndolo con doble clic. Orden de carga: `core → data → font → audio → gfx → state → input → play → scenes → main`.
- Fuente de mapa de bits 5×7 propia (con tildes y Ñ), paleta de 32 colores, tramado Bayer en lugar de transparencias, chiptune de 4 canales con dos pistas (*Vals de medianoche* y *Ragtime del polvo*).
- Mejoras del piso 1 en la tienda: Reloj, Fregona, Cabezal, Zapatillas, Brújula, Robot, Racha y Tarifa nocturna; las de los pisos 2 y 3 aparecen bloqueadas.
- Notas 1–5 del lore en el piso 1 (pausan el reloj al leerlas).
- Atajos de depuración: `index.html#jugar` empieza un bucle directamente y `index.html#tienda` abre la tienda. Desde la consola, `MD.play.debug()` devuelve el estado del bucle.
- Probado con un bot en Edge sin interfaz: el bucle 1 limpia el vestíbulo justo antes de las doce (48 monedas, como predice el simulador) y, con mejoras, el bot recorre las 8 salas, consigue 10 engranajes y descubre la escalera sin errores de consola.

**Qué quedó en F2 (implementado):**
- **Fuente única de verdad:** `src/data.js` contiene los 28 nodos (`MD.UPGRADES`), las fórmulas (`MD.effects()`), las 8 manchas y las 6 criaturas. `play.js` ya no tiene fórmulas propias, y `tools/balance-sim.js` carga el mismo archivo. Del simulador solo salen las salas de los pisos 2 y 3, que aún no existen; se sustituyen solas cuando se añadan a `data.js`.
- **Mecánicas nuevas en el juego:** Patines (esprint con Mayús/K/B), Plano (tecla M y en la pausa), Ejército de robots (minirrobots), Fiebre de limpieza, Sello de impecable, Campanilla y Retrato. También Aspiradora, Vaporeta (aura), Pulidora (estela) y Doncella (limpia otra sala en paralelo), que siguen bloqueadas hasta su piso pero ya funcionan.
- **Tienda como árbol:** pestañas por rama, lista con desplazamiento, requisitos ("REQUIERE ZAPATILLAS NV 4"), qué abre cada nodo ("DESBLOQUEA: PATINES (NV 4)"), nodos ocultos (`? ? ? ?`) hasta llegar a su piso, reliquias pagadas con engranajes y el nodo de sinergia *Vapor letal*.
- **Pruebas con jugadores:** el juego guarda tiempo de juego, un registro por bucle (salas, monedas, compras, mejor racha) y el minuto en que se limpia cada sala por primera vez. *ESTADÍSTICAS* (en el título y la pausa) muestra las métricas de §8.4 y descarga un informe JSON. `node tools/playtest-report.js informe*.json` lo compara con los objetivos y con la curva del simulador.
- **Herramientas:** `tools/check-data.js` valida salas y árbol; `tools/balance-sim.js` comprueba las reglas de balance y falla si alguna no se cumple.
- **Pendiente para cerrar F2 del todo:** la prueba con 3 personas. Hay que pasar el juego, pedir el informe al terminar cada sesión y ejecutar `playtest-report.js`.

**Qué quedó en F3 · Piso 2 (implementado):**
- **10 salas** (Galería, Estudio, Capilla, Niños, Invitados, Costura, Lavandería, Dormitorio principal, Vestidor y Baño), generadas con un script para evitar errores de conteo y validadas con `check-data.js`.
- **Escaleras reales entre pisos:** la estantería de la Biblioteca sube a la Galería y el espejo del Dormitorio sube al Desván. Las de bajada (`U`) están siempre abiertas. La primera vez que se cruza cada una sale su texto de lore.
- **Criaturas** en `src/creatures.js` (rata y araña en este piso). **El tiempo es la vida**: cada mordisco quita segundos, con retroceso, destello rojo e invulnerabilidad de 1 s. Una sala no está impecable mientras quede un bicho vivo, y el HUD muestra "BICHOS N".
- **Sangre al morir**, en la dirección del golpe. Funcionan Escoba, Spray (las arañas mueren sin sangre), Botas, Trampas en las madrigueras, Gato Bigotes (caza ratas por su cuenta) y Productos químicos.
- **Ritmo:** ver §8.2 y la regla 3 reformulada en §8.3.

**Qué quedó en F4 · Ático y final (implementado):**
- **9 salas** con oscuridad: el Farol da 3/5/7 tiles o la sala entera, y las velas también iluminan. El Cuarto oscuro tiene luz roja. Aparecen ratas gordas, tejedoras y nidos, además de sangre seca y restos.
- **La Tejedora** en 3 fases. En la 1 dispara abanicos de tela. En la 2 (al 60 %) se esconde: hay que fregar 4 hilos y suelta crías. En la 3 (al 25 %) persigue al jugador. Tiene barra de vida y música propia. Al morir deja una gran mancha y aparece la nota 12.
- **La torre** está bloqueada (candado) hasta tener el reloj a 23:55 **y** el resto del ático impecable en ese mismo bucle.
- **La doncella** se libera al limpiar su cuarto por primera vez y desbloquea su mejora. Están las **12 notas** de lore.
- **Final:** cámara lenta al dejar la torre impecable, 12 campanadas reales, amanecer y 4 tarjetas. Después, el final verdadero (con las 12 notas) o el normal, y los créditos con estadísticas. Al terminar se desbloquean reliquias y contrarreloj.

**Qué quedó en F5 · Arte y audio (implementado):**
- **Tilesets nuevos:** moqueta azul noche (la sangre roja se lee bien encima), baldosa hidráulica y tablones viejos del ático. **Muebles nuevos:** cama, escritorio, caja fuerte, bancos, vidriera, lavadero, bañera, jaulas, tanque, juguetes, armario, maniquí, telescopio, engranajes, madrigueras, espejo y escaleras de bajada.
- **Sprites:** rata, rata gorda, araña, tejedora (2 fotogramas, mirando a ambos lados), nido, La Tejedora (patas articuladas), gato, doncella fantasma, trampa y proyectil. También siluetas de un color para destellos y para el fantasma (sin transparencias).
- **Manchas nuevas:** telaraña, sangre, sangre seca y restos. Se distinguen por la forma, no solo por el color.
- **4 pistas nuevas** con percusión de ruido: *Nocturno de las ratas* (piso 2), *Engranajes* (ático), *La Tejedora* (jefa) y *Amanecer* (final). Son 6 en total. También 8 efectos nuevos: golpe, chapoteo, mordisco, araña, nido, rugido, tela y fanfarria.
- `tools/check-assets.js` comprueba que no haya ningún color fuera de la paleta en `src/` ni en `styles.css`, que todos los `P.xxx` existan y que las voces de cada pista duren lo mismo. Detectó una pista desincronizada, ya corregida.
- **No se hizo:** hojas de sprites dibujadas a mano en Aseprite. Todo sigue siendo pixel art generado por código con la paleta cerrada. Pasar a hojas de sprites es una mejora posible, no un requisito.

**Qué quedó en F6 · Pulido (implementado):**
- **Sensación de juego:** pausa de impacto al matar (0,05 s, y 0,4 s con la jefa), temblores, números flotantes, cámara lenta final, aviso de "BICHOS" y una pista la primera vez que aparecen criaturas.
- **Opciones:** sonido, música, sangre o tinta (accesibilidad), temblores y destellos, filtro CRT y una pantalla de controles.
- **Mando** con la Gamepad API. **Móvil:** joystick, botón A, botón B (esprint), pausa, y tocar el HUD para abrir el plano.
- **Contrarreloj:** se desbloquea con el final. Mansión completa a 5:00 con las mejoras actuales, cronómetro al centésimo, parciales por piso, récord y **fantasma de la mejor ruta** (se guarda en otra clave de `localStorage`). En este modo no aparecen las notas.
- **Estadísticas ampliadas:** bichos, notas, minuto de cada piso y de la victoria, récords por sala de los 3 pisos y mejor contrarreloj. El informe JSON los incluye.
- **Probado** con bots en Edge sin interfaz: partida completa hasta el final, contrarreloj con fantasma, F1 sin cambios (48 monedas en el primer bucle), oscuridad, tinta, opciones, créditos y salas nuevas. Ningún error de consola.

**Auditoría y correcciones (diciembre de 2026):**

*Fallos que afectaban a la partida:*
- **Lavandería:** la madriguera estaba sobre un lavadero y dos ratas nacían dentro del mueble, así que la sala no se podía completar. Ahora la madriguera está en la columna 14. Además, el juego descarta cualquier madriguera sin suelo debajo y `check-data` lo comprueba.
- **Victoria:** se guarda en cuanto la torre queda limpia, y no se puede pausar durante la cámara lenta. Si la nota 12 no se había recogido, se recoge sola y se lee en el final.
- **Tienda:** durante los primeros 0,4 s ignora las compras, para que quien aporrea Espacio al salir del resumen no compre sin querer. Con el dedo, el primer toque en una fila la elige y el segundo compra.

*Mejoras que no hacían lo que decía su texto:*
- **Llave de servicio:** ahora abre un **montaplatos** (celda `M` en la pared norte de la cocina y de la galería).
- **Gato, Spray y Tirachinas:** sus textos dicen ahora lo que hacen de verdad (§7.4–7.5).
- **Vapor letal:** ya no deja manchas al matar.
- **Efectos sin uso:** se han eliminado del código `catShare`, `chase` y `damage`.

*Contrarreloj:*
- Los mordiscos suman al tiempo.
- La Campanilla no cuenta.
- La torre exige la mansión entera.
- Los intentos no suman bucles.
- El fantasma ya no va adelantado.
- El cronómetro parpadea en los últimos 30 s del límite.

*Guardado:*
- Al cargar se sanean los tipos y los rangos.
- Si el guardado es ilegible, se guarda una copia de respaldo y se avisa.
- Una revisión por guardado impide que una pestaña antigua pise a la que está jugando.
- Si una pestaña inactiva se cierra sin cambios, no escribe nada.
- Se avisa si no hay almacenamiento.
- Si se sale a mitad de un bucle, el bucle queda en la historia (métricas §8.4).
- La pausa ya no cuenta como tiempo de juego.

*Robustez y entrada:*
- Un error dentro del bucle principal ya no congela el juego: guarda la partida y lo avisa en pantalla.
- La ventana sin foco pausa el juego.
- Audio:
  - Se desbloquea al soltar el dedo (iOS y Android).
  - Se reanuda tras una interrupción de iOS.
  - Se para con la pestaña oculta.
  - Las canciones se funden al cambiar en vez de solaparse.
  - El tempo vuelve a 1 con cada canción.
- Joystick: un solo dedo.
- Mando: se prefiere el que tiene mapeo estándar.
- Los controles táctiles aparecen también en portátiles convertibles.

*Rendimiento:*
- Los fondos de sala se precalculan en los menús, sin tirones al entrar en salas nuevas.
- La jefa y los nidos se dibujan desde caché.
- La oscuridad del ático agrupa los bloques: de ~800 rellenos a unas decenas.
- Menos objetos creados por fotograma.

*Pantalla y accesibilidad:*
- En móvil en vertical se usa escala fraccionaria cuando la entera desperdicia más del 15 % de la pantalla.
- Los menús y la tienda se anuncian al lector de pantalla.
- Los temblores empiezan desactivados si el sistema pide reducir el movimiento.

*Herramientas:*
- `check-data` comprueba además:
  - que todo el suelo sea alcanzable;
  - que las madrigueras y el montaplatos estén bien colocados;
  - que las puertas midan lo mismo en las dos salas;
  - que las salas no se solapen en el plano;
  - que los requisitos no pidan más que el máximo;
  - que los engranajes alcancen para pagar el reloj;
  - que cada mejora y cada efecto se use en el juego;
  - que no falte ningún glifo.
- `check-assets` detecta cualquier forma de color fuera de la paleta y las pistas que no se pueden analizar.
- `playtest-report` aguanta informes incompletos.

### Spec 003 · Robots y Útiles de la doncella (2026-12-03)

- **Fuera la doncella fantasma:** limpiaba salas enteras sin el jugador y cobraba todos sus premios. Quien la compró recupera lo gastado (aviso una vez en la tienda).
- **Robots por dificultad:** cada mancha tiene dificultad 1–5 y el Robot friega más tipos con cada nivel; los minirrobots, igual. Ritmo 1,2 trabajo/s (×1,8) y coste ×2,3.
- **Útiles de la doncella:** su cuarto deja un cubo y un plumero que desbloquean el nodo: sangre seca y ×1,5 para los robots.
- **Simulador:** los robots solo cuentan sobre las manchas que saben fregar; regla nueva de 15–40 % de ayuda en los pisos 2 y 3 (sale 24 %).

### Spec 004 · La última hebra (2026-12-04)

- **Escape room tras el 100 %** (ganar con las 12 notas). Se empieza envuelto en seda en la Torre del reloj y se sale por la puerta principal del vestíbulo.
- **Historia:** La Tejedora era Leonor Dumerd, costurera, que cosió la casa para que nadie se fuera sin despedirse. En 1988 llega su carta: «Se le olvidó despedirse».
- **Tres actos, de arriba abajo:** el ático (aguja, paloma, escritorio de Anselmo, depósito y espejo), la planta noble (reloj de cuco, tijeras, muñeca, lavandería y montaplatos) y la planta baja (plato 13, comedor, puros, biblioteca, piano, gran reloj y retrato).
- **Rejugable:** los códigos cambian en cada intento. Hay 6 memorias de seda opcionales, el cuaderno de Anselmo con ayudas (+2 min), sin derrota y con mejor marca.
- **Puzles como datos** (`src/escape-data.js`), motor puro (`src/escape.js`) y validador (`tools/check-escape.js`, en `npm test`) que demuestra que no hay bloqueos.
- No toca monedas, mejoras ni historia de la partida; el intento a medias viaja en la ranura (y en la nube).
---

## 14. Ideas para después

- **Teclas reasignables** en Opciones (hoy los controles son fijos, ver §12.6).
- **Hojas de sprites dibujadas a mano** (Aseprite) en lugar del pixel art generado por código.
- **Nueva partida +**: mansión "invertida" con criaturas desde el piso 1 y multiplicadores mayores.
- **Sótano secreto** (piso −1) con las calderas del reloj, accesible solo con el final verdadero.
- **Retos diarios** con semilla del día ("hoy la sangre vale el doble").
- **Logros** (limpiar el vestíbulo en menos de 2 s, terminar sin matar con escoba, encontrar las 12 notas…).
- **Diario ilustrado**: las notas con una ilustración de 64×64 cada una.

---

## 15. Apéndices

### 15.1 Paleta propuesta (32 colores)

Construida a partir de los tonos que ya usa la demo (vino, madera, dorado de vela), ordenada en rampas:

| Rampa | Colores |
|---|---|
| Neutros (tinta → hueso) | `#0d0a10` `#1c1721` `#2b2230` `#3e3140` `#5a4858` `#7d6a78` `#a8949c` `#d9c8c4` `#f4ece0` |
| Madera | `#2a1a17` `#4a2d24` `#6b4332` `#8f5f43` `#b8845a` `#ddb27c` |
| Vino y sangre | `#3a1420` `#5c1f2a` `#8c2a32` `#c2403f` `#e8766a` |
| Oro y vela | `#7a5a22` `#c08f3a` `#f0c860` `#fff2b2` |
| Verde (plantas, moho) | `#233528` `#3f5c3a` `#6e8a52` |
| Azul (noche, ático) | `#1b2440` `#34467a` `#5b7bb5` `#9cc3e6` |
| Limpio / mágico | `#7fd6b8` |

Uso por piso: el piso 1 tira de madera y oro; el 2, de vino y neutros; el 3, de azules y neutros oscuros. El destello de "limpio" (`#7fd6b8`) es el único color que no aparece en ningún decorado, así que siempre destaca.

### 15.2 Formato de sala en ASCII

```js
{
  id: 'vestibulo', floor: 1, name: 'Vestíbulo', seed: 1101,
  map: [
    '####################',
    '#w....R......w.....#',
    '#..................#',
    '#.ss.....aaaa...ss.#',
    '#........aaaa......#',
    '#..p.....aaaa....p.#',
    '#........aaaa......#',
    '#..................#',
    '#..................#',
    '#########DD#########',
  ],
  // # pared · . suelo · a alfombra · s sofá · p planta · w ventana
  // R reloj de pie · D puerta · E escalera secreta · H madriguera · N nido
  doors: { N: 'salon-central', S: 'entrada' },
  stains: { polvo: 24, barro: 6 },
  creatures: {},
  gear: true,
  lore: 'nota-1'
}
```

### 15.3 Simulador de balance

[tools/balance-sim.js](tools/balance-sim.js) carga [src/data.js](src/data.js), el mismo archivo que el juego, y reproduce la tabla de [§8.2](#82-curva-simulada):

```
node tools/check-data.js                    # salas, escaleras, criaturas, notas y árbol coherentes
node tools/check-assets.js                  # paleta de 32 colores respetada y pistas de música sincronizadas
node tools/balance-sim.js                   # curva por bucle + reglas de §8.3 (sale con error si alguna falla)
node tools/balance-sim.js verbose           # además, qué compra el jugador en cada bucle
node tools/playtest-report.js informe.json  # informe de un jugador frente a objetivos y simulador
```

Uso recomendado: al cambiar un coste, una vida o una cantidad de manchas en `src/data.js`, ejecutar `check-data` y `balance-sim`. Los dos deben terminar sin errores antes de dar el cambio por bueno.

### 15.4 Correspondencia con los puntos pedidos

| Punto | Dónde se trata |
|---|---|
| 1 · Mansión de 3 pisos con muchas salas | [§5](#5-la-mansión-3-pisos-y-27-salas): 27 salas (8 + 10 + 9) |
| 2 · Árbol de mejoras y armas nivelado | [§7](#7-árbol-de-mejoras), [§8](#8-balance-y-curva-bola-de-nieve) |
| 3 · Empezar con 30 s, cobrar, comprar, repetir | [§4](#4-el-bucle-de-juego) |
| 4 · Volver a empezar de 0 con las mejoras | [§4.2](#42-qué-se-reinicia-y-qué-se-conserva), [§12.2](#122-estado-meta-frente-a-bucle-arregla-t1-t8-t9) |
| 5 · Limpiar la mansión en 5 minutos | [§4.3](#43-duración-del-bucle), [§7.3](#73-rama--relojería-engranajes--monedas-s), [§8.2](#82-curva-simulada) |
| 6 · Criaturas desde el 2.º piso con sangre y suciedad | [§6.3](#63-criaturas) |
| 7 · Sin sangre en las primeras salas | [§6.2](#62-regla-de-la-sangre) |
| 8 · Bola de nieve real | [§8.1](#81-fuentes-de-la-bola-de-nieve), [§11](#11-sensación-trepidante-game-feel) |
| 9 · Completable en 1–2 horas | [§8.2](#82-curva-simulada) |
| 10 · Lore en la pantalla principal | [§3](#3-lore-y-pantalla-principal) |
| 11 · Navegación al 100 %, salón con anexos, escaleras fijas | [§5.1](#51-reglas-de-navegación), [§5.2](#52-piso-1--planta-baja--la-casa-de-las-apariencias) |
| 12 · Experiencia 2D pixel art 8 bits | [§1.5](#15-análisis-del-pixel-art-actual), [§9](#9-dirección-de-arte-8-bits), [§10](#10-audio-chiptune) |
