# Plan 003 · Robots que limpian todo y adiós a la doncella

> Para agentes: sigue `AGENTS.md`. Lee solo las secciones que cite tu tarea.

**Objetivo:** que los robots limpien manchas más difíciles con cada nivel, sustituir la doncella por el nodo Útiles de la doncella y devolver lo gastado en ella.
**Arquitectura:** los números viven en `src/data.js` (`MD.STAINS`, `MD.UPGRADES`, `MD.effects`). `play.js` solo pregunta a `fx`. La devolución ocurre en `sanitizeMeta` y el aviso en la tienda.
**Tecnología:** JavaScript sin compilar · `node:test` · `tools/balance-sim.js`.
**Spec:** [spec.md](spec.md) · **Tareas:** [tasks.md](tasks.md)

## 1. Restricciones

- Sin dependencias nuevas, sin sprites nuevos y sin cambiar la URL ni las claves de guardado.
- El modo individual sigue funcionando sin red ni cuenta.
- Textos en español, colores de `MD.PAL` y caracteres de `MD.font.has`.
- No leer enteros `src/gfx.js`, `src/data.js`, `src/play.js`, `src/scenes.js` ni `MEJORAS_Y_AMPLIACIONES.md`: buscar por nombre.
- Cada tarea deja el juego jugable y `npm test` en verde.

## 2. Archivos

| Archivo | Cambio |
|---|---|
| `src/data.js` | `tier` en `MD.STAINS`; `MD.ROBOT_TIERS`, `MD.TIER_NAMES`; nodo `utiles` en lugar de `doncella`; `MD.effects`; `MD.TOOLS_TEXT` en lugar de `MD.MAID_TEXT`; `ANSELMO.tools`; sala `hasTools` en lugar de `freesMaid` |
| `src/play.js` | `updateHelpers` usa `fx.robotCan`; fuera `updateMaid`, `run.maidRoom`, su HUD, su punto en el plano, su aviso y su aparición; `roomRewards` marca `meta.maidTools` y abre `MD.TOOLS_TEXT` |
| `src/scenes.js` | `NEED_TEXT.tools`, `needMet`, `anselmoSays`, consejo de la tienda, aviso de devolución en `SC.shop` |
| `src/meta.js` | `maidTools`, `refund`, devolución en `sanitizeMeta` |
| `src/gfx.js` | Quitar `drawMaid` y su exportación |
| `tools/check-data.js` | `NEEDS` con `tools`; `tier` 1–5 en cada mancha |
| `tools/balance-sim.js` | Robots por dificultad, Útiles, regla del 15–40 % |
| `tests/robots.test.js` | Nuevo: efectos y devolución |
| `MEJORAS_Y_AMPLIACIONES.md`, `specs/002-online/*` | Quitar la doncella del diseño vigente |

## 3. Contrato de datos

```js
MD.STAINS.polvo = { …, tier: 1 }        // sin `robot`
// polvo 1 · barro 1 · cera 2 · hollin 2 · tela 3 · sangre 4 · restos 4 · seca 5
MD.ROBOT_TIERS = [0, 1, 1, 2, 3, 4, 4]  // índice = nivel del Robot (ampliable si sube max)
MD.TIER_NAMES = ['', 'POLVO', 'CERA', 'TELAS', 'SANGRE', 'SANGRE SECA'] // «HASTA CERA» en la tienda

// Nodo nuevo, donde estaba `doncella`
{ id: 'utiles', tab: 'ayudantes', name: 'Útiles de la doncella', max: 1, base: 250000, growth: 1,
  gate: 2, need: 'tools', req: { robot: 5 }, live: 'F2', fx, desc }

// MD.effects(lv)
robotTier            // lv('utiles') ? 5 : MD.ROBOT_TIERS[lv('robot')]
robotRate            // 1.2 × 1.8^(nv−1) × (lv('utiles') ? 1.5 : 1); 0 sin robot (R04: antes 0,6; coste ×2,3 por nivel, antes ×3)
miniRate             // max(0.3, robotRate × 0.5), como hoy
robotCan(type)       // MD.STAINS[type].tier <= robotTier
workMult(type)       // Aspiradora: tier === 1 → ×0.4 (mismos números que hoy)
// Desaparece maidRate.
```

- Los números de ritmo, `max` y costes los ajusta R04. Este contrato es el punto de partida.
- `MD.ROBOT_TIERS` tiene `max + 1` entradas; `tools/check-data.js` lo comprueba.

## 4. Partidas guardadas

```js
// meta.js, constante histórica (la mejora ya no está en data.js)
const OLD_MAID = { base: 250000, growth: 3.5, max: 3 };
// sanitizeMeta(saved):
//   l = int(saved.upgrades?.doncella, 0, 3, 0)
//   devuelto = Σ_{k<l} MD.cost(OLD_MAID, k)           // 250.000 · 1.125.000 · 4.187.500
//   coins = min(MAX_SAFE, coins + devuelto)
//   refund = int(saved.refund, 0, MAX_SAFE, 0) + devuelto
//   maidTools = bool(saved.maidTools, bool(saved.maidFreed, false))
// freshMeta: maidTools: false, refund: 0   (sin maidFreed)
```

- La devolución es idempotente: el objeto saneado ya no tiene `doncella`, y al guardarse no hay nada que devolver.
- `summary()` sanea sin efectos visibles: no muestra monedas.
- **Aviso:** al entrar en `SC.shop` con `meta.refund > 0`, se muestra el aviso con el mecanismo de mensajes que ya tenga la tienda. Después `refund = 0` y se llama a `MD.state.save()`.

## 5. Simulador

- `roomCost`: el ritmo de robots y minirrobots solo cuenta sobre el trabajo de manchas que `E.robotCan` acepta. Primero ese trabajo se reparte entre el jugador y los ayudantes; el resto es solo del jugador.
- Sin `maidRate`. `need: 'tools'` se cumple tras la primera limpieza de la sala `hasTools`.
- Cada bucle guarda el trabajo hecho por los ayudantes y el total, por piso.
- Regla nueva en la comprobación final: en el último bucle, los ayudantes hacen entre el 15 % y el 40 % del trabajo de los pisos 2 y 3.

## 6. Foco de revisión

- Devolución: un solo cobro aunque se sanee muchas veces; suma correcta; tope `MAX_SAFE_INTEGER`.
- Aviso: aparece aunque se cierre el juego antes de verlo, y nunca dos veces.
- Ningún ayudante friega fuera de la sala del jugador.
- La Aspiradora no cambia.
- Que el texto quepa a 320×180.
