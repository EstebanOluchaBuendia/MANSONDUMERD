# Specs de MANSONDUMERD

| Spec | Qué añade | Depende de | Estado |
|---|---|---|---|
| [001-guardado](001-guardado/spec.md) | Ranuras, cuentas y partidas en la nube | — | Implementada y fusionada |
| [002-online](002-online/spec.md) | Cooperativo online de 2–4 jugadores | 001, 003 | Aprobada; plan por revisar |
| [003-robots](003-robots/spec.md) | Robots que limpian todo; la doncella sale y deja sus Útiles | 001 | Aprobada e implementada (fusionada el 2026-12-04) |
| [004-scaperoom](004-scaperoom/spec.md) | Escape room «La última hebra» tras el 100 %: de la Torre del reloj a la puerta principal | 001, 003 | Implementada en `feature/004-scaperoom`; falta que Esteban la juegue y la fusione |

Flujo: `spec.md` (qué y por qué) → `plan.md` (cómo) → `tasks.md` (pasos). **No se programa nada hasta aprobar la spec, el plan y las tareas.**

## Decisiones comunes (no reabrir)

Decididas por el equipo:

1. **0 € obligatorio.** Solo planes gratuitos y sin método de pago en Render.
2. **Sin Google ni email.** Usuario + contraseña + código de recuperación.
3. **Supabase** guarda cuentas y partidas: un solo proyecto, el de producción. **Render** aloja el juego y el servidor online.
4. **Cooperativo:** una mansión, con dinero y mejoras comunes.
5. **Para amigos y conocidos:** las cuentas exigen código de invitación; el individual es abierto.
6. Guardar a mitad de bucle conserva el progreso y vuelve a la tienda.
7. El cooperativo empieza de cero, compran todos y solo el creador reabre la partida.
8. Debe poder desarrollarse con cualquier agente, gastando pocos tokens.

Propuestas técnicas incluidas para revisión:

- El juego sigue en JavaScript puro, sin framework ni compilación.
- Los números del juego siguen en `src/data.js`.
- Jugar en solitario nunca depende de tener internet ni cuenta.
- La URL actual del juego no cambia: las partidas locales están ligadas a ella.

## Límites gratuitos que condicionan el diseño (consultados el 2026-12-01)

| Servicio | Límite | Consecuencia |
|---|---|---|
| Render | 5 GB de salida/mes, compartidos | Presupuesto online de 3,5 GB y ≤ 2 KB/s por jugador |
| Render Web Service | Se duerme tras 15 min sin tráfico; ~1 min en despertar; sin disco; puede reiniciarse | Pantalla de espera y progreso en Supabase |
| Render | 750 h/mes | Un solo servidor; nada de pings para mantenerlo despierto |
| Render con tarjeta | Cobra el exceso de tráfico | **No añadir tarjeta** |
| Supabase | 500 MB, 5 GB de salida/mes, sin copias automáticas | Guardados ≤ 128 KB y exportación manual |
| Supabase | Pausa tras ~7 días de poca actividad; restaurable hasta 1 año | El modo local sigue funcionando |

Fuentes: [Render Free](https://render.com/docs/free), [tráfico de Render](https://render.com/docs/outbound-bandwidth), [costes de Supabase](https://supabase.com/docs/guides/platform/cost-control), [pausa de Supabase](https://supabase.com/docs/guides/platform/free-project-pausing). Comprobar de nuevo antes de publicar cada fase.

Para Esteban: [GUIA-ESTEBAN.md](../GUIA-ESTEBAN.md). Para el agente: [AGENTS.md](../AGENTS.md).

## Reglas de las tareas

- Una tarea = una conversación nueva, un commit y una casilla marcada.
- Cada tarea indicará: qué leer (archivo + función), **qué no leer**, qué cambiar, cómo verificar y cuándo está terminada.
- Se citan nombres de función, no números de línea (cambian).
- Lectura objetivo: 8.000–15.000 tokens por tarea. Nunca leer `MEJORAS_Y_AMPLIACIONES.md` ni `src/gfx.js` enteros.
- Modelo por tarea: económico, medio o potente. 9 / 14 / 10 (C01 ya está hecha).
- Si algo falla dos veces, anotar el bloqueo en la tarea y parar; no explorar sin límite.
- Nunca pedir, mostrar ni guardar en el repo una clave secreta.

## Reparto previsto: 34 tareas

| Bloque | Tareas |
|---|---:|
| Común: `AGENTS.md` (con `CLAUDE.md` y `GEMINI.md` apuntando a él) · tests de la lógica | 2 |
| 001-A Ranuras locales | 3 |
| 001-B Supabase y cuentas | 5 |
| 001-C Sincronización y publicación | 4 |
| 002-A Separar la lógica | 6 |
| 002-B Servidor | 4 |
| 002-C Navegador | 4 |
| 002-D Cooperativo completo y publicación | 6 |
