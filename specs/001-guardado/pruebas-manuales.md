# Pruebas manuales · 001 Guardado y cuentas

Las hace Esteban en la **web publicada** (tras el paso 6 de la guía), con su navegador de siempre y su móvil.
La columna «Agente» indica lo que ya se comprobó el 2026-12-02/03 en Edge automático contra el Supabase de
producción con cuentas `zz_` (borradas al terminar); la columna «Esteban» es para marcar en dispositivos reales.

Usa una cuenta de prueba tuya (no hace falta que empiece por `zz_`) y bórrala al acabar desde CUENTA → BORRAR CUENTA.

## Lista manual

### G5 · La misma cuenta en dos navegadores

| # | Pasos | Resultado esperado | Agente | Esteban |
|---|---|---|---|---|
| 1 | Navegador 1, sin cuenta: NUEVA PARTIDA en la ranura 1, juega un bucle y compra algo. | La ranura 1 dice GUARDADO AQUÍ. | ✅ | [ ] |
| 2 | CUENTA → CREAR CUENTA (usuario, contraseña dos veces, invitación). Guarda el código de recuperación y marca LO HE GUARDADO. | «CUENTA CREADA… TU PARTIDA PASA A LA CUENTA». CARGAR PARTIDA muestra «CUENTA TU_USUARIO» y la ranura 1 EN LA NUBE. | ✅ | [ ] |
| 3 | Navegador 2 (o el móvil): CUENTA → ENTRAR. | Aparece la misma partida, en la misma ranura, con las mismas salas y tiempo. | ✅ | [ ] |
| 4 | En el navegador 2 juega un bucle; vuelve al título en el navegador 1. | El navegador 1 muestra lo jugado en el 2 (sin preguntar, porque no cambió nada en el 1). | ✅ | [ ] |

### G10 · Código de recuperación de un solo uso

| # | Pasos | Resultado esperado | Agente | Esteban |
|---|---|---|---|---|
| 1 | Con la cuenta abierta en el navegador 2, en el navegador 1: CERRAR SESIÓN → HE OLVIDADO MI CONTRASEÑA con el código guardado y una contraseña nueva. | Se muestra un código **nuevo** (hay que marcar LO HE GUARDADO) y ya estás dentro. | ✅ | [ ] |
| 2 | Repite HE OLVIDADO MI CONTRASEÑA con el código **viejo**. | CÓDIGO INCORRECTO. | ✅ | [ ] |
| 3 | En el navegador 2, espera una hora (o recarga al día siguiente) y juega. | La sesión ha caducado: el título avisa de que hay que volver a entrar; la contraseña vieja ya no sirve. | ✅ (refresco rechazado al momento) | [ ] |

### G11 · Escribir en los formularios no mueve el juego

| # | Pasos | Resultado esperado | Agente | Esteban |
|---|---|---|---|---|
| 1 | CARGAR PARTIDA → RENOMBRAR y escribe `wasd casa`, con espacios, y pulsa Enter. | El nombre queda «WASD CASA»; el menú de detrás no se ha movido. | ✅ | [ ] |
| 2 | CUENTA → ENTRAR, escribe usuario y contraseña con espacios y W A S D; Escape. | El formulario se cierra sin entrar y el foco vuelve al juego. | ✅ | [ ] |

### G12 · PC compartido limpio

| # | Pasos | Resultado esperado | Agente | Esteban |
|---|---|---|---|---|
| 1 | Con la cuenta y todo EN LA NUBE: CUENTA → CERRAR SESIÓN. | «SESIÓN CERRADA». CARGAR PARTIDA muestra «INVITADO» sin las partidas de la cuenta. | ✅ | [ ] |
| 2 | DevTools → Application → Local Storage. | No queda ninguna clave `md3:*:<id de la cuenta>:*`, ni `md3:index:<id>`, ni `md3:deleted:<id>`, ni `md3:auth`. Las `md3:*:guest:*` siguen. | ✅ | [ ] |
| 3 | Vuelve a entrar, corta la red (DevTools → Network → Offline), compra algo y CERRAR SESIÓN. | Aviso «HAY CAMBIOS QUE AÚN NO ESTÁN EN LA NUBE» con CANCELAR elegido; CANCELAR no toca nada. | ✅ | [ ] |

### G14 · 320×180, móvil, teclado y lector de pantalla

| # | Pasos | Resultado esperado | Agente | Esteban |
|---|---|---|---|---|
| 1 | Ventana pequeña (escala 1): NUEVA PARTIDA, RENOMBRAR, CREAR CUENTA y el código de recuperación. | Todo cabe sin desplazarse; los botones se ven. | ✅ | [ ] |
| 2 | Móvil real: CUENTA (tocando), ENTRAR con el teclado del móvil, CARGAR PARTIDA, BORRAR con confirmación. | Se maneja solo con el dedo; el teclado del móvil escribe en los campos. | ✅ emulado | [ ] |
| 3 | Todo con teclado: Tab dentro de los formularios, Enter, Escape, flechas en las ranuras y en el conflicto. | Nada necesita ratón. | ✅ | [ ] |
| 4 | Con un mando: menús de ranuras y cuenta; en el formulario de nombre, A acepta el nombre propuesto y B cancela. | Funciona sin teclado salvo para escribir. | ✗ (no hay mando) | [ ] |
| 5 | Lector de pantalla (NVDA o Narrador): moverse por las ranuras, un error de contraseña, guardar en la pausa. | Anuncia la ranura, «USUARIO O CONTRASEÑA INCORRECTOS» y «progreso guardado». | ✅ (texto en `role=alert`/`#live`; sin lector real) | [ ] |
| 6 | Al crear la cuenta o entrar, el gestor de contraseñas del navegador ofrece guardarla y luego la rellena. | Sí (campos con `autocomplete` username/new-password/current-password). | ✗ (no se puede en automático) | [ ] |

## Criterios G1–G17 con evidencia

| ID | Criterio | Evidencia |
|---|---|---|
| G1 | v2 idéntica en la ranura 1, aunque la migración se repita | `tests/saves.test.js` «migra v2 a la ranura 1» (la 2.ª llamada no escribe), «v2 ilegible», «cuota llena al migrar»; S01 en Edge con una partida v2 |
| G2 | Ranuras y fantasmas aislados | `tests/saves.test.js` «aislamiento», «copiar», «crear sobre ocupada» |
| G3 | Sin config, sin red o con Supabase pausado se juega y guarda en local | `tests/cloud-client.test.js` (sin configuración no hay peticiones; `paused`/`network`); `tests/sync.test.js` (reintentos); S07 sin peticiones externas; S09 dos bucles sin red a 61 fps |
| G4 | Dos pestañas no se pisan | `tests/saves.test.js` «dos pestañas», «cambio de propietario»; `tests/conflict.test.js` «adoptar la nube… otra pestaña queda obsoleta»; S03 en Edge |
| G5 | Mismas partidas en un segundo navegador | `tests/first-login.test.js` «segundo navegador»; S11 en Edge (2 navegadores); lista manual G5 |
| G6 | Conflicto sin perder versiones | `tests/conflict.test.js` (13); S10 con dos navegadores contra Supabase |
| G7 | Cortes de red sin duplicar ni perder | `tests/sync.test.js` «respuesta perdida», «cambio durante la subida»; `tests/first-login.test.js` «corte tras la 2.ª»; `tests/cloud/saves.test.js` reintento idempotente |
| G8 | A no lee ni escribe lo de B; sin sesión nada | `tests/cloud/saves.test.js` 2 y 3; `tests/cloud/spike.test.js` registro cerrado |
| G9 | Sin `coop` ni saltarse versiones desde el navegador | `tests/cloud/saves.test.js` 1, 3 y 7 |
| G10 | Código de un solo uso; sesiones anteriores sin renovar | `tests/cloud/account.test.js` 3 y 4; `tests/account-logic.test.js`; lista manual G10 |
| G11 | WASD, espacios y Enter en formularios | `tests/input-form.test.js`; S02 y S08 en Edge; lista manual G11 |
| G12 | Cerrar sesión no deja partidas de la cuenta | `tests/first-login.test.js` «salir con todo subido», «respuesta tardía tras salir»; S11 en Edge; lista manual G12 |
| G13 | Corrupto o > 128 KB no rompe ni sustituye | `tests/saves.test.js` «registro corrupto o > 131072 bytes»; `tests/cloud/saves.test.js` «131073 bytes» |
| G14 | 320×180, móvil, teclado, lectores | S02, S03, S08, S10 y S11 en Edge (320×180, 375×812 táctil, teclado); lista manual G14 (mando, lector real y gestor de contraseñas pendientes) |
| G15 | Sin invitación no hay cuenta; cambiarla no bloquea | `tests/cloud/account.test.js` 2; `tests/account-logic.test.js` «cambiar INVITE_CODE»; `tests/cloud/spike.test.js` `disable_signup: true` |
| G16 | Volver tras cerrar a mitad: tienda con lo cobrado | `tests/save-now.test.js`; S03 en Edge |
| G17 | Validadores en verde | `npm test` (check-data, check-assets, balance-sim) |

Última pasada (2026-12-03): `npm test` 83/83 · `tests/cloud` 19/19 · Supabase sin cuentas `zz_` (0 usuarios, 0 perfiles, 0 partidas).
