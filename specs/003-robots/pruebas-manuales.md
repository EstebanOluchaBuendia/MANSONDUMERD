# 003 · Pruebas en el navegador

Hechas el 2026-12-03 con Edge sin ventana (puppeteer-core), abriendo `index.html` de la rama `feature/003-robots`.

| Caso | Resultado |
|---|---|
| Partida vieja con `doncella: 3` y `maidFreed: true` → tienda | Aviso «LA DONCELLA SE FUE. LE DEVUELVO 4.187.500 MONEDAS.»; monedas 100 → 4.187.600; Útiles disponibles |
| Recargar esa partida | Sin aviso y sin otra devolución (4.187.600) |
| Partida nueva, Robot nv 3, una mancha de cada tipo | El robot solo tocó polvo, barro y cera |
| Limpiar el Cuarto de las doncellas | Cuadro «Los útiles de la doncella» y `maidTools` activo |
| Pestaña Ayudantes con Robot nv 3, 4 y 5 | Efecto «3,9/S HASTA CERA → 7,0/S HASTA TELAS»; «DESBLOQUEA» muestra solo el siguiente nodo y cabe |
| Nodo Útiles | «SIN ÚTILES → ROBOTS: SANGRE SECA, X1,5 · 250.000»; descripción en dos líneas |
| Consola | Sin errores |

Encontrado y arreglado en esta prueba: con dos nodos por desbloquear, la línea «DESBLOQUEA» se salía de la pantalla. Ahora solo enseña el siguiente.

## Para Esteban

1. `python -m http.server 8080` y abre `http://localhost:8080`.
2. Con tu partida de siempre: si tenías la doncella, al entrar en la tienda verás el aviso y las monedas devueltas. Recarga y comprueba que no se repite.
3. Juega un par de bucles con robots: deben ayudar a fregar cada vez más tipos de mancha.
4. Si te convence, fusiona `feature/003-robots` a `main`.
