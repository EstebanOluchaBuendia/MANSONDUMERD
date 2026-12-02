# Spec 001 · Guardado y cuentas

Estado: **aprobada (2026-12-01)** · Decisiones comunes y límites: [../README.md](../README.md)

Leyenda: **[E]** pedido o aceptado por el equipo · **[P]** propuesta de esta spec, se puede cambiar al revisar.

## 1. Por qué

Hoy solo existe una partida automática, guardada en un navegador, y "NUEVA PARTIDA" la borra. Esteban quiere crear, cargar y guardar partidas con una experiencia de juego cuidada y, si tienes cuenta, seguir en otro dispositivo.

## 2. Objetivos y límites

**Objetivos**
- [E] Nueva partida, cargar y guardar manualmente, manteniendo el autoguardado.
- [E] Partidas en Supabase con usuario y contraseña, sin email.
- [E] Nada de exportar o importar ficheros para el jugador.
- [E] Cuentas solo para quien tenga el código de invitación de Esteban.
- [P] Jugar sin cuenta y sin internet, gracias a una copia local invisible.
- [P] No perder nunca una partida en silencio.

**Fuera de alcance:** login con redes sociales, recuperación por email, guardar el instante exacto de un bucle, evitar trampas en solitario, compartir partidas, varias cuentas abiertas a la vez.

**Sería un fracaso si:** se pierde la partida actual de alguien, hay que crear cuenta para jugar, una caída de Supabase bloquea el juego o un usuario puede ver datos de otro.

## 3. Cómo es hoy

- `src/state.js`: `fresh`, `sanitize`, `load`, `save`, `reset`. Clave `mansondumerd-v2`. Usa `rev`/`stale` para que dos pestañas no se pisen.
- `MD.meta` es el progreso permanente. El bucle (`run` en `play.js`) **no** se guarda: al cerrar a mitad, dan las doce y se conserva lo cobrado.
- Fantasma del contrarreloj: clave global `mansondumerd-fantasma`.
- `SC.title` (`scenes.js`) ofrece CONTINUAR y NUEVA PARTIDA (borra). `settings` va dentro de la partida.
- `input.js` captura WASD, Espacio, etc. en toda la página: **impide escribir en un formulario** si no se corrige.

## 4. Enfoques valorados

| Enfoque | Compromiso | Decisión |
|---|---|---|
| Ranuras + exportar ficheros | Simple, mala experiencia | Descartado por el equipo |
| Solo Supabase | Una sola copia; sin red o en pausa no se juega | Descartado [P] |
| **Local primero + Supabase** | Hay que resolver sincronización y conflictos | **Elegido** |

Acceso: se descartaron Google (decisión del equipo), email, Discord y código sin contraseña. Elegido **usuario + contraseña + código de recuperación** [E].

## 4b. Aclaraciones (2026-12-01)

- P: ¿Guardar y salir a mitad de un bucle? → **R: al volver, a la tienda.** Se conserva el progreso; el bucle termina.
- P: ¿Para quién es? → **R: amigos y conocidos.** Crear cuenta exige un código de invitación común; jugar en solitario sin cuenta sigue abierto a todos.

Resueltas por coherencia [P]:
- En la pausa hay dos acciones: `GUARDAR AHORA` sigue en el bucle; `SALIR AL TÍTULO` lo termina y guarda, como hoy.
- CONTINUAR abre siempre la tienda de la última ranura usada por el propietario actual.
- Al cambiar de cuenta se conserva la ranura activa de cada propietario por separado.
- Si la ranura local está ocupada y llega otra partida distinta de la nube para ella, es un conflicto.

## 5. Lo que ve el jugador

### 5.1 Título [P]

`CONTINUAR` (última ranura; solo si existe) · `NUEVA PARTIDA` · `CARGAR PARTIDA` · `CUENTA` · y las opciones actuales.
`CONTRARRELOJ` y `ESTADÍSTICAS` usan la ranura activa.

### 5.2 Ranuras [P]

```
┌───────────── CARGAR PARTIDA ─────────────┐
│ > 1 · LA CASA DE ESTEBAN     GUARDADO    │
│     ÁTICO · 24/27 SALAS · 1 H 12 MIN     │
│   2 · SEGUNDA VUELTA         SUBIENDO    │
│     PISO 2 · 14/27 SALAS · 48 MIN        │
│   3 · VACÍA                              │
│   JUGAR  RENOMBRAR  COPIAR  BORRAR       │
└──────────────────────────────────────────┘
```

- 3 ranuras individuales por cuenta y otras 3 de invitado en el dispositivo.
- NUEVA PARTIDA pide ranura y nombre. Una ocupada se puede sustituir tras confirmar; la opción preseleccionada es NO.
- Nombre: 1–20 caracteres que la fuente del juego pueda dibujar. Por defecto, `PARTIDA N`.
- COPIAR duplica en otra ranura: sirve de punto de guardado.
- BORRAR pide confirmación mostrando el nombre de la partida.
- Se maneja con teclado, ratón, táctil y mando, salvo escribir texto, que usa teclado físico o en pantalla.

### 5.3 Guardar

- Autoguardado local como hoy. `GUARDAR AHORA` en la pausa y en la tienda (tecla `G` y zona táctil).
- [E] Guardar durante un bucle conserva monedas y descubrimientos; **no** permite retomarlo. El texto lo explica: `PROGRESO GUARDADO. EL BUCLE NO SE PUEDE RETOMAR`.
- Estados visibles: `GUARDADO AQUÍ`, `SUBIENDO`, `EN LA NUBE`, `SIN CONEXIÓN`, `CONFLICTO`, `NO SE PUDO GUARDAR`. Nunca se muestra éxito sin confirmación real.
- La pantalla de error de `main.js` solo dirá que está guardada si `save()` devolvió `true`.

### 5.4 Cuenta

```
USUARIO / CONTRASEÑA → ENTRAR · CREAR CUENTA · HE OLVIDADO MI CONTRASEÑA · JUGAR SIN CUENTA
```

- Usuario: 3–16, `a-z 0-9 _`, sin distinguir mayúsculas, único y no modificable. Contraseña: 8–72 bytes UTF-8.
- [E] Crear cuenta pide además el código de invitación. Entrar y recuperar no lo piden. Si es incorrecto, mensaje claro y no se crea nada.
- La pantalla de registro explica qué se guarda (usuario, partidas y, temporalmente, hashes técnicos para limitar intentos), que no hay email y cómo borrar la cuenta.
- Al crear la cuenta se muestra **una sola vez** el código: 20 caracteres aleatorios base32 sin letras confusas (`K7QM-2XPA-…`), con COPIAR. Hay que confirmar que se ha guardado para continuar.
- Recuperar: usuario + código + contraseña nueva. Genera otro código e invalida el anterior y las sesiones abiertas.
- Error de acceso genérico: no revela si existe el usuario. En el registro sí se indica que el nombre está ocupado.
- CERRAR SESIÓN y BORRAR CUENTA (contraseña + confirmación; avisa de que es irreversible).
- Formularios HTML reales con estilo del juego, etiquetas y `autocomplete` correcto.

### 5.5 Conflicto

Se muestra en el título o la tienda, **nunca en mitad de un bucle**:

```
┌────── HAY DOS VERSIONES DE «LA CASA» ──────┐
│  ESTE DISPOSITIVO        NUBE              │
│  24/27 · 1 H 12 MIN      22/27 · 1 H 05    │
│  HOY 18:40               HOY 17:10         │
│  USAR ESTA   USAR NUBE   CONSERVAR AMBAS   │
└────────────────────────────────────────────┘
```

CONSERVAR AMBAS requiere una ranura libre. La versión descartada queda como respaldo local.

## 6. Reglas de datos

### 6.1 Local

- Propietario: `guest` o el id de la cuenta. Las claves separan propietario y ranura; también el fantasma del contrarreloj.
- Registro: `{id, slot, name, createdAt, updatedAt, rev, cloudRev, dirty, meta}`. `cloudRev` es la última versión de nube conocida.
- `settings` pasa a ser único por dispositivo.
- Se mantiene la protección entre pestañas, ahora por ranura.
- Todo `meta`, local o de nube, pasa por `sanitize`.
- **Migración única y repetible sin daños:** `mansondumerd-v2` y su fantasma → ranura 1 de invitado. No se borra la clave v2. Si está ilegible, se conserva el respaldo actual. Si falla al escribir, se sigue con v2 y se reintenta.

### 6.2 Supabase

| Tabla | Contenido | Acceso del navegador |
|---|---|---|
| `profiles` | id, usuario único | Leer la propia fila |
| `saves` | id, user_id, mode, slot, name, rev, data, summary, updated_at, deleted_at | Leer las propias; escribir solo con las funciones de guardado |
| `account_secrets` | hash del código de recuperación | Ninguno |
| `auth_attempts` | contadores con IP y usuario en hash | Ninguno |

- `mode`: `solo` o `coop`. El navegador solo escribe `solo`; `coop` queda para el servidor de la 002.
- Una sola partida viva por (usuario, modo, ranura). `data` ≤ 128 KB.
- Guardar, renombrar y borrar son atómicos y reciben la versión base: si no coincide, devuelven conflicto y **no** escriben. El borrado deja una marca para que otro dispositivo no resucite la partida.
- `summary` (piso, salas, tiempo, bucles, ganada) permite listar sin descargar `data`.
- RLS activo en todas las tablas. Las funciones con privilegios comprueban `auth.uid()`, fijan `search_path` y revocan permisos públicos que no hagan falta.
- El SQL se guarda como migraciones en `supabase/migrations/`.

### 6.3 Cuentas

- Una Edge Function `account` atiende registro, recuperación y borrado. Acceder usa Supabase Auth con un email técnico derivado del usuario.
- El dominio técnico debe ser reservado o controlado por Esteban, nunca de terceros.
- El registro crea usuario, perfil y hash; si falla un paso, deshace los anteriores.
- El código de recuperación tiene 100 bits aleatorios y se guarda solo su hash SHA-256, comparado en tiempo constante.
- El código de invitación es un secreto de la Edge Function (≥ 12 caracteres), no está en el repo ni en el navegador y Esteban puede cambiarlo sin afectar a las cuentas existentes. Se comprueba en el servidor antes de crear nada.
- Máximo 100 cuentas (configurable). Los contadores de intentos se borran a las 24 h.
- Límites: registro 10/h por IP; recuperación 5/h por usuario y 20/h por IP. Login: límites de Supabase.
- La función valida la entrada por su cuenta; `verify_jwt` no cuenta como autenticación. CORS limitado a los orígenes del juego.
- La clave secreta vive solo en Supabase/Render. `src/config.js` contiene únicamente URL y clave pública; si está vacío, se oculta la nube y el juego funciona.
- El cliente de Supabase se incluye con versión exacta, en un archivo propio, y se carga solo al usar cuenta o tener sesión.

## 7. Sincronización

1. Primero se escribe en local; la nube nunca retrasa el juego.
2. Se sube al acabar un bucle, al salir de la tienda, al guardar a mano y al volver la conexión. **No** cada 2 segundos. Compras seguidas se agrupan.
3. Reintentos: 2, 4, 8… hasta 60 s. Una sola subida por partida a la vez.
4. Al entrar se leen los resúmenes y se descarga solo lo necesario.
5. Si solo cambió la nube, se adopta; si solo lo local, se sube; si cambiaron ambas, conflicto. Datos iguales no son conflicto.
6. Si la nube borró una partida que cambió en local, se ofrece conservarla como nueva o aceptar el borrado.
7. **Primer acceso:** cada partida de invitado va a una ranura libre de la cuenta. Si no caben, se pregunta. Se conserva el original hasta confirmar la subida; una interrupción no duplica partidas (el `id` no cambia).
8. **Cerrar sesión:** intenta subir. Si todo está subido, borra del dispositivo las copias de esa cuenta. Si no, avisa y permite cancelar. Las de invitado no se tocan.
9. Sesión caducada: se sigue jugando en local y se pide entrar al volver al título.

## 8. Criterios de aceptación

| ID | Criterio |
|---|---|
| G1 | Una partida v2 aparece idéntica en la ranura 1, aunque la migración se ejecute dos veces |
| G2 | Jugar, borrar o sustituir una ranura no altera las otras ni sus fantasmas |
| G3 | Sin `config.js`, sin red o con Supabase pausado se puede jugar y guardar en local |
| G4 | Dos pestañas con la misma ranura no se pisan |
| G5 | Crear cuenta y entrar en un segundo navegador muestra las mismas partidas |
| G6 | Jugar en A y B sin conexión produce conflicto al volver; ninguna versión se pierde sin elegir |
| G7 | Cortar la red en cualquier subida no duplica ni pierde partidas |
| G8 | El usuario A no puede leer ni escribir filas de B llamando directamente a la API; sin sesión no se ve nada |
| G9 | El navegador no puede escribir partidas `coop` ni saltarse el control de versión |
| G10 | El código de recuperación funciona una sola vez y las sesiones anteriores dejan de poder renovarse |
| G11 | Se puede escribir `WASD`, espacios y Enter en los formularios sin mover el juego |
| G12 | Cerrar sesión en un PC compartido no deja partidas de esa cuenta en el almacenamiento |
| G13 | Un guardado corrupto o de más de 128 KB no rompe el juego ni sustituye uno bueno |
| G14 | Todo es utilizable en 320×180, móvil y teclado; lectores de pantalla anuncian estados y errores |
| G15 | Sin código de invitación válido no se crea cuenta, tampoco llamando directamente a la API; con él sí, y cambiarlo no bloquea cuentas existentes |
| G16 | Al volver tras cerrar a mitad de bucle se llega a la tienda con lo ya cobrado |
| G17 | Los tres validadores actuales siguen en verde |

Se automatizan G1–G4, G6–G9, G13 y G15–G17; el resto puede ser una lista manual en el plan.

## 9. Comprobar antes de construir encima

No están confirmadas en la documentación. Son la primera tarea del bloque B, en el proyecto de producción todavía vacío y con cuentas desechables:

1. Que Supabase acepta el email técnico elegido y no envía correo al crear con `email_confirm: true`.
2. Que, con el registro público desactivado, siguen funcionando la creación administrativa y el login.
3. Cómo revocar sesiones al cambiar la contraseña (G10).
4. El nombre global del cliente de Supabase en la versión elegida.

Si alguna falla, se anota y se propone una alternativa **antes** de seguir. No se relaja G8, G10 ni G15: en particular, el registro público de Supabase no puede quedar como vía para saltarse la invitación.

## 10. Acciones manuales de Esteban

1. Confirmar en Render si el juego es Static Site o Web Service y que no hay tarjeta.
2. Crear el proyecto Supabase Free y facilitar al repo solo URL y clave pública.
3. Elegir el código de invitación, guardarlo como secreto y repartirlo en privado.
4. Configurar los demás secretos y orígenes permitidos en los paneles, siguiendo la guía de la fase.
5. Hacer la exportación manual (`tools/export-saves.js`, clave por variable de entorno, salida fuera de git) antes de cada migración.

## 11. Libertad del implementador

Nombres internos, módulos, SQL exacto, disposición de píxeles dentro de los bocetos y organización de tests. No puede cambiar las decisiones [E], los criterios G ni los límites sin consultar.

## 12. Reparto

**A, 3 tareas:** almacén y migración · pantallas de ranuras · guardar ahora y fantasmas.
**B, 5:** comprobación inicial · tablas y RLS · función de cuentas · cliente de cuenta · pantallas de cuenta.
**C, 4:** cola de subida · conflictos y borrados · primer acceso y cierre de sesión · exportación, pruebas y publicación.
