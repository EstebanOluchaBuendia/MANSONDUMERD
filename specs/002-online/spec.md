# Spec 002 · Cooperativo online

Estado: **aprobada (2026-12-01)** · Decisiones comunes y límites: [../README.md](../README.md) · Depende de [001](../001-guardado/spec.md)

Leyenda: **[E]** pedido o aceptado por el equipo · **[P]** propuesta de esta spec, se puede cambiar al revisar.

## 1. Por qué

Esteban quiere crear una partida online, configurarla e invitar a otros a limpiar la mansión a la vez, compartiendo recursos y mejoras.

## 2. Objetivos y límites

**Objetivos**
- [E] Crear y configurar partida, invitar y jugar simultáneamente.
- [E] Cooperativo: misma mansión, dinero y mejoras comunes.
- [E] 0 €: Render y Supabase gratuitos.
- [E] Empieza desde cero; todos compran; solo el creador reabre; pensado para amigos.
- [P] 2–4 jugadores, cada uno libre de ir por su cuenta.
- [P] El modo individual queda igual y funciona aunque el online no esté.

**Fuera de alcance:** competitivo, contrarreloj online, chat, amigos, búsqueda pública de partidas, varios servidores, entrar a mitad de un bucle, espectadores.

**Sería un fracaso si:** cambia el juego individual, un cliente puede inventarse dinero, se supera el presupuesto y se suspende la web, o una desconexión borra progreso.

## 3. Cómo es hoy

- `play.js` mezcla lógica, dibujo, sonido y estado global (`run`, `player`, `helpers`, `webs`).
- Un jugador y una sala activa (`run.roomId`). Las criaturas solo se mueven en esa sala. Doncella: la sala abierta más sucia del piso.
- `dialog` y pausa detienen el reloj; `hitstop` y `slowmo` alteran la simulación.
- `MD.effects(lv)` y `MD.state.lv` leen el `MD.meta` global. Precios y requisitos de tienda están en `scenes.js` (`itemInfo`, `buy`).
- Las salas iniciales son deterministas. La simulación usa `Math.random`, mezclado con efectos visuales.
- Verificado: `data`, `state`, `creatures` y `play` corren en Node con gráficos y sonido simulados; ~14 µs/tick en un PC. **No** se ha medido en Render.
- El dibujo de manchas solo depende de su etapa (0–3): no hace falta enviar el progreso exacto.
- `boot` usa `location.hash` para `#jugar` y `#tienda`.

## 4. Enfoques valorados

| Enfoque | Compromiso | Decisión |
|---|---|---|
| **Servidor Node que ejecuta la partida** | Hay que separar la lógica | **Elegido** |
| Navegador del anfitrión manda | Si se oculta o cierra, se detiene la partida | Descartado |
| P2P (WebRTC) | Lo anterior más fallos de red | Descartado |
| Supabase Realtime | Reparte mensajes, no ejecuta el juego; 100 mensajes/s gratis | Descartado |
| Cloudflare Durable Objects | Sin cobro por salida; otra plataforma | Plan B |

## 4b. Aclaraciones (2026-12-01)

- P: ¿Progreso inicial? → **R: desde cero**, 30 s y sin mejoras. No se copian partidas individuales.
- P: ¿Quién compra? → **R: todos**, al momento y del bote común.
- P: ¿Quién reabre una partida guardada? → **R: solo quien la creó.** El resto puede jugar sin cuenta.
- P: ¿Para quién? → **R: amigos y conocidos.** Crear sala exige cuenta, y la cuenta exige la invitación de la 001. Unirse solo exige el código de sala.

Resueltas por coherencia [P]:
- Jugar online no cambia monedas, notas, récords ni desbloqueos de ninguna partida individual.
- **Creador** = dueño del guardado (no cambia). **Anfitrión** = manda en la sala (puede cambiar).
- "Todos listos" cuenta solo a los conectados. Cada compra muestra quién compró qué.
- Al empezar una partida nueva, la introducción se ve una vez en el lobby y se puede saltar; no consume reloj.
- El código de sala deja de servir al cerrarla. Al reabrir se genera otro.
- Al volver al lobby tras ganar se puede seguir jugando con la misma partida y sus reliquias.

## 5. Flujo del jugador [P]

```
TÍTULO → JUGAR ONLINE → CREAR / UNIRSE → LOBBY → BUCLE → RESUMEN → TIENDA → BUCLE…
                                           ▲                          │
                                           └──────── SALIR ◄──────────┘
```

```
┌────── SALA DUMERD-7K2P9X ──────┐
│ ★ ESTEBAN   ROJO    LISTO      │
│   JAIME     AZUL    LISTO      │
│   ANA       VERDE   ...        │
│   (LIBRE)                      │
│ DIFICULTAD: NORMAL             │
│ INVITAR   LISTO   EMPEZAR  SALIR│
└────────────────────────────────┘
```

- **Crear:** requiere cuenta. Se elige una de 3 ranuras cooperativas (nueva **desde cero**, o una guardada propia), máximo de jugadores (2–4) y dificultad (relajada, normal, dura).
- **Unirse:** código o enlace `#unir=CODIGO`. No requiere cuenta; nombre de 3–12 caracteres dibujables. Nombre y color no se repiten en la sala.
- **Empezar:** el anfitrión, con al menos 2 conectados y todos listos. Cuenta atrás 3-2-1. Si luego queda 1, puede continuar.
- **Despertar:** `DESPERTANDO LA MANSIÓN…`, reintentos hasta 120 s, cancelable.
- **Estados con texto claro:** código inexistente, sala llena, versión antigua, servidor lleno, sin conexión, presupuesto agotado.
- Al abrir un bucle se ven los demás con su color y nombre. El HUD indica quién está en otra sala y el plano dónde. Se distingue por nombre además de por color.

## 6. Reglas del cooperativo [P]

| Tema | Regla |
|---|---|
| Salas | Se simulan todas las ocupadas. Las vacías quedan quietas, salvo el trabajo de la doncella |
| Criaturas | Persiguen al jugador vivo más cercano de su sala. "Vivo" = conectado; aquí no se muere |
| Jugadores | No chocan entre sí. Cada uno tiene racha, esprint, ralentización e invulnerabilidad propios |
| Mordisco | Resta del reloj común; solo el mordido queda invulnerable |
| Dinero | Todo al bote común. La racha multiplica solo lo que limpia su jugador |
| Fiebre | Común |
| Ayudantes | Un solo equipo, sin multiplicarse: se reparten por turno entre jugadores. Si su dueño se va, pasan al siguiente |
| Doncella | Una; sala abierta más sucia y sin jugadores, entre los pisos ocupados |
| Notas e historia | El descubrimiento es común. El texto se abre solo a quien lo encuentra y el reloj sigue; los demás ven un aviso |
| Pausa u ocultar pestaña | Menú personal; el personaje queda quieto y el reloj sigue |
| Parada de impacto/cámara lenta | Solo visual, en cada navegador |
| Puertas y escaleras | Se abren para todos; cada uno las cruza por su cuenta |
| Jefa | Objetivo: el más cercano en la torre. Sus hilos los friega cualquiera |
| Medianoche | Termina para todos: resumen de 8 s y tienda |
| Tienda | [E] Todos compran. Empieza cuando todos están listos o a los 60 s. Comprar quita el "listo" propio |
| Compra simultánea | El servidor procesa en orden; cada petición tiene id y no se cobra dos veces |
| Victoria | Para todos. Final personal; al terminar, vuelta al lobby |
| Entrar a mitad | Espera con reloj y resumen hasta la tienda |

**Dificultad:** al iniciar cada bucle se fija según los conectados y no cambia si alguien sale. Trabajo de mancha y vida de criatura: ×1 / ×1,6 / ×2,2 / ×2,8 para 1–4 jugadores; además relajada ×0,8, normal ×1, dura ×1,25. Pago y precios no cambian. Son valores iniciales en `MD.COOP` (`data.js`), por ajustar con pruebas.

## 7. Desconexiones y salida [P]

- Al caer, el personaje queda quieto, sin recibir mordiscos. Tiene 60 s para recuperar su puesto con una credencial de reconexión de 128 bits guardada en `sessionStorage`. Después puede volver como nuevo jugador si hay sitio y respetando la espera.
- El anfitrión es quien manda en lobby: dificultad, expulsar y empezar. Si falta 15 s, pasa al conectado más antiguo.
- La partida guardada sigue siendo de quien la creó y [E] solo su cuenta puede reabrirla. La sala abierta puede continuar sin su creador; si se cierra, hay que esperar a que la reabra.
- Si nadie está conectado durante 60 s, el bucle termina como medianoche, se guarda y se cierra la sala.
- 10 min sin actividad de nadie: guardar y cerrar (no gasta horas de Render).
- Reinicio o despliegue: con SIGTERM se deja de aceptar, se avisa, se cierra el bucle conservando lo cobrado y se guarda. Una caída brusca puede perder solo lo ganado desde el último guardado.

## 8. Guardado cooperativo

- 3 ranuras `coop` por cuenta en la tabla `saves` de la 001; se muestran en JUGAR ONLINE. No hay copia local y no se mezclan con las individuales.
- El servidor comprueba la sesión del creador con Supabase y es el único que escribe `coop`, con clave secreta y control de versión.
- Guarda al acabar el bucle, al salir de la tienda y al cerrar. Mantiene reintentos y muestra `PENDIENTE DE GUARDAR`. No inicia otro bucle hasta confirmar o hasta que el anfitrión acepte continuar sin guardar.
- Una partida no puede abrirse en dos salas. Todo dato cargado se sanea.
- `stats` y récords son del equipo; no existe contrarreloj ni fantasma.

## 9. Arquitectura

```
Navegador: entrada + predicción + dibujo + sonido
        │ WebSocket: intenciones        ▲ instantáneas y eventos
        ▼                               │
Render: transporte → salas/lobby → simulación compartida → Supabase
```

### 9.1 Lógica compartida

- Una simulación **sin DOM, sonido, dibujo, almacenamiento ni globales mutables**. Recibe meta, jugadores, entradas, `dt` y generador aleatorio; produce estado y eventos (sonido, aviso, partículas…).
- La usan el modo individual y el servidor: no hay dos copias de reglas.
- Puede haber varias simulaciones en un proceso sin interferir.
- Funciona como script clásico en navegador y como módulo en Node, sin compilación.
- Tienda (precio, requisitos, compra) se extrae a lógica compartida.
- **Orden obligatorio:** separar primero azar de simulación y azar visual; grabar pruebas de referencia; después mover código. Así las partículas no alteran la referencia.

### 9.2 Servidor

- Carpeta `server/`, Node LTS, única dependencia de producción prevista: `ws`, versión exacta. Arranca desde la raíz del repo para acceder a `src/`.
- Web Service separado del juego. `/health` responde estado y versión sin datos privados.
- Simulación a 60 ticks/s con límite de recuperación; instantáneas a 10/s.
- Máximo inicial: 5 salas y 20 conexiones. Se confirma midiendo en Render.
- Transporte separado de salas y simulación (facilita el plan B).

### 9.3 Protocolo

- WebSocket binario con versión. El cliente envía solo entradas numeradas y peticiones; **nunca** posición, dinero o resultado.
- Sala propia: estado completo al entrar/reconectar y después cambios. Otras salas: solo datos de plano, puertas y compañeros.
- Las manchas se envían al cambiar de etapa. Sonidos y efectos se derivan de eventos.
- El cliente predice su movimiento y se corrige con la última entrada confirmada; a los demás los interpola con ~150 ms. Dinero y compras no se predicen.
- Sin compresión por mensaje. Si un cliente no consume a tiempo, se sustituyen instantáneas atrasadas por una actual.
- Tras 10 s sin tráfico, ping; tras 30 s sin respuesta, desconexión.

### 9.4 Seguridad

- Origen permitido, mensajes ≤ 1 KB (crear y reconectar ≤ 4 KB, por el token), máximo 30 mensajes/s y validación de cada campo. Exceso: desconexión.
- Código de 6 caracteres aleatorios base32; 10 intentos de unión/min por IP. No se publican salas.
- El token de cuenta no va en la URL ni en registros. Nombres filtrados y dibujados en canvas.
- La clave secreta solo existe en variables de entorno de Render.

## 10. Presupuesto de tráfico (obligatorio)

- Objetivo: **≤ 2 KB/s de salida medios por jugador**, con 4 en la misma sala, contando 70 bytes estimados por mensaje.
- Contador mensual UTC en Supabase, solo accesible para el servidor. Se acumula cada 60 s y al cerrar, de forma atómica e idempotente.
- Al arrancar se lee; si no se puede, el online no abre. Si fallan las actualizaciones 5 min, termina el bucle y cierra. Tras una caída se suma una reserva prudente por el minuto no confirmado.
- 3,0 GB: aviso discreto. 3,4 GB: no se crean salas. **3,5 GB: termina el bucle, guarda y cierra el online hasta el mes siguiente.**
- El navegador no mantiene conexión en menús generales ni despierta el servidor sin que el jugador elija online.
- El contador no ve la descarga de la web ni todo el tráfico de red; antes de publicar y cada mes se contrasta con el panel de Render.

## 11. Criterios de aceptación

| ID | Criterio |
|---|---|
| O1 | Las pruebas de referencia individuales dan el mismo resultado antes y después de separar la lógica |
| O2 | Dos simulaciones en un proceso no comparten estado; la lógica no accede a DOM, audio ni almacenamiento |
| O3 | Dos navegadores crean, se unen por código/enlace, se ven moverse y limpian la misma mancha una sola vez |
| O4 | Cuatro jugadores en cuatro salas avanzan a la vez; las criaturas solo persiguen a quien está en su sala |
| O5 | Pausar, leer u ocultar la pestaña no detiene a los demás |
| O6 | Dos compras simultáneas nunca dejan saldo negativo ni se cobran dos veces |
| O7 | Un cliente modificado no puede cambiar dinero, posición, reloj o mejoras |
| O8 | Reconectar antes de 60 s recupera al mismo personaje; si cae el anfitrión, la partida sigue |
| O9 | Reiniciar el servidor no pierde el último guardado confirmado |
| O10 | Solo el dueño reabre su partida; otra cuenta o un invitado no puede |
| O11 | Con 4 jugadores durante 10 min: ≤ 2 KB/s por jugador |
| O12 | En Render gratis, con 2 salas de 4 durante 10 min, p95 de cada ciclo < 16 ms y sin retraso creciente |
| O13 | Simulando 150 ms de latencia y 2 % de pérdida se puede jugar y no hay saltos permanentes |
| O14 | Los umbrales de tráfico funcionan, sobreviven a reinicios y no afectan al individual |
| O15 | Con servidor caído o sin configurar, el título y el individual funcionan |
| O16 | Un bucle cooperativo completo, incluida la jefa y la victoria, termina y guarda |
| O17 | Una partida nueva empieza con 30 s y sin mejoras aunque el creador tenga una individual avanzada; ninguna partida individual cambia al jugar online |
| O18 | Los validadores actuales y las pruebas de la 001 siguen en verde |

Si O12 falla, se reduce la capacidad anunciada (mínimo 1 sala de 4) antes de plantear el plan B.

## 12. Acciones manuales de Esteban

1. Verificar que Render no tiene método de pago ni otros servicios que consuman horas.
2. Crear el Web Service gratuito desde el mismo repo, sin mover la URL del juego.
3. Configurar en Render los secretos y el origen permitido; nunca enviarlos por chat.
4. Añadir al juego solo la URL pública del servidor.

## 13. Libertad del implementador

Formato binario exacto, estructura de módulos, animación de unión y detalles de predicción. No puede cambiar reglas visibles, límites, seguridad ni criterios O sin consultar.

## 14. Reparto y puntos de parada

**A, 6 tareas:** separar azares y pruebas de referencia · eventos · instancia de simulación · varios jugadores · varias salas y ayudantes · reloj, notas y tienda compartida. → *El juego individual no cambia.*
**B, 4:** servidor y conexión · códigos y lobby · protocolo · ciclo e instantáneas.
**C, 4:** conexión y despertar · pantallas (incluye introducción) · compañeros e interpolación · predicción. → *Primera prueba online, solo entre vosotros: aún sin contador ni guardado. Hasta acabar D, el servidor solo deja crear salas a los usuarios de una lista en sus variables de entorno.*
**D, 6:** fases y tienda · dificultad · guardado · reconexión y anfitrión · presupuesto de tráfico · carga, seguridad y publicación. → *Publicable.*
