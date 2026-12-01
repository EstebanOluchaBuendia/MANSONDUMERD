# Guía de Esteban

Todo lo que haces **tú**. El agente programa; tú creas cuentas, pegas claves en los paneles y pruebas. Haz cada paso solo cuando toque y en orden. Cada bloque de configuración acaba con **✔ Debe pasar**: si no pasa, no sigas y mira [Si pasa algo](#si-pasa-algo).

> Los nombres de los botones pueden variar un poco. Si no ves uno, para y pregunta al agente **sin pegar claves ni capturas donde se vean**.

## Cómo trabajar cada día

1. Abre una conversación **nueva** (Codex, Claude, Antigravity…).
2. Escribe:

   > Lee AGENTS.md y haz la siguiente tarea pendiente de specs/001-guardado/tasks.md. Solo esa.

   Cuando acabes la 001, cambia a `specs/002-online/tasks.md`.
3. Cada tarea dice qué modelo usar: **económico**, **medio** o **potente**. No gastes uno superior si no hace falta.
4. Cuando marque la casilla, prueba lo que diga y cierra la conversación.
5. Si se atasca: «Anota el bloqueo en la tarea y para». Abre otra conversación con un modelo más potente.

## Reglas de oro

- **No metas tarjeta** en Render ni Supabase. Sin ella no pueden cobrarte.
- **Públicas** (pueden ir en `src/config.js`): URL de Supabase y clave que empieza por `sb_publishable_`.
- **Secretas** (nunca en el repo ni en el chat): `sb_secret_…`, contraseña de la base de datos, código de invitación, `PEPPER`.
- Si una secreta se escapa: créala de nuevo en el panel y elimina la antigua.
- No cambies la dirección web del juego: la gente perdería de vista sus partidas.
- **Todo lo que llega a `main` se publica** si Render tiene la publicación automática. Fusiona solo en los puntos de parada.

## Cómo se enlaza todo

```
 JUGADOR ──► JUEGO (Render actual) ──clave pública──► SUPABASE
                  │                                      ▲
                  └──► SERVIDOR ONLINE (Render nuevo) ───┘
                                        clave secreta
```

Cada pieza lee sus datos de **un sitio distinto**. El `.env` de tu PC **no se sube**: ni GitHub ni Render lo ven. Por eso los del servidor se escriben en el panel de Render.

| Sitio | Quién lo lee | Qué contiene | ¿Va a GitHub? |
|---|---|---|---|
| `.env` (tu PC) | Solo las pruebas del agente | Claves para comprobar Supabase | **No** |
| `src/config.js` | El juego, en el navegador | Solo datos públicos | Sí |
| Supabase → Edge Functions → Secrets | La función de cuentas | Invitación y secretos de cuentas | **No** |
| Render → servidor online → Environment | El servidor online | Conexión con Supabase y permisos | **No** |

El juego es una web que se descarga el jugador: **no puede usar `.env` ni guardar secretos**. Por eso tiene `src/config.js`, y no hay que poner variables en el servicio actual de Render.

| Dato | De dónde sale | `.env` | `config.js` | Secrets Supabase | Environment Render |
|---|---|:---:|:---:|:---:|:---:|
| URL de Supabase | Paso 3.3 | `SUPABASE_URL` | `supabaseUrl` | automático | `SUPABASE_URL` |
| Clave `sb_publishable_…` | Paso 3.3 | `SUPABASE_PUBLISHABLE_KEY` | `supabaseKey` | automático | `SUPABASE_PUBLISHABLE_KEY` |
| Clave `sb_secret_…` 🔒 | Una por sitio: `pc` (3.3) y `render` (7.1) | `SUPABASE_SECRET_KEY` (`pc`) | **nunca** | automático | `SUPABASE_SECRET_KEY` (`render`) |
| Dominio técnico | `players.invalid` o el de S04 | `ACCOUNT_DOMAIN` | `accountDomain` | `ACCOUNT_DOMAIN` | — |
| Código de invitación 🔒 | Lo generas en 3.4 | `INVITE_CODE` | **nunca** | `INVITE_CODE` | — |
| Cadena `PEPPER` 🔒 | La generas en 5.1 | — | **nunca** | `PEPPER` | — |
| Máximo de cuentas | `100` | — | — | `MAX_ACCOUNTS` | — |
| Direcciones permitidas | URL del juego | — | — | `ALLOWED_ORIGINS` | `ALLOWED_ORIGINS` |
| Quién puede crear salas | Vuestros usuarios | — | — | — | `ONLINE_ALLOWLIST` |
| URL del servidor online | Render, paso 7 | — | `onlineUrl` | — | — |

«Automático» = Supabase ya se lo da a su función; no lo añadas.

## Paso 1 · Antes de empezar

- [ ] Instala [Node.js](https://nodejs.org) LTS (22 o superior). Comprueba:

  ```powershell
  node -v
  ```
- [ ] Fusiona en GitHub la PR de las specs cuando Jaime te avise. Luego descárgala y crea la rama de trabajo:

  ```powershell
  git checkout main
  ```

  ```powershell
  git pull
  ```

  ```powershell
  git checkout -b feature/001-guardado
  ```
- [ ] Apunta la **dirección del juego**: en Render, abre su servicio y cópiala de debajo del nombre. Con `https://` y sin `/` final, por ejemplo `https://mansondumerd.onrender.com`. En esta guía se llama URL-DEL-JUEGO.
- [ ] En ese mismo servicio, apunta: ¿es **Static Site** o **Web Service**? ¿Qué rama publica?
- [ ] En Render → Billing: confirma que **no hay método de pago**. Si lo hay y no lo usas para otra cosa, quítalo. Comprueba que no tienes otros servicios gratis gastando horas o tráfico.

Con esto puedes hacer **C02, S01, S02 y S03**.

## Paso 2 · Probar las ranuras (tras S03)

- [ ] Arranca el juego y ábrelo en `http://localhost:8080`:

  ```powershell
  python -m http.server 8080
  ```
- [ ] Crea 3 partidas, renombra, copia, borra, cierra a mitad de un bucle y vuelve: debes llegar a la tienda con tu dinero.
- [ ] **Punto de parada 1:** se puede fusionar en `main`. Antes, abre la web publicada en tu navegador de siempre; después de publicar, tu partida antigua debe estar en la ranura 1.

## Paso 3 · Crear Supabase (antes de S04)

Un único proyecto, **el de producción**, que se crea vacío. Las comprobaciones del agente usan cuentas desechables (`zz_…`) que borran al terminar, y hasta el paso 6 el público no lo usa.

**3.1 Crear el proyecto**

- [ ] Entra en [supabase.com/dashboard](https://supabase.com/dashboard) y crea tu cuenta. Si pide una organización: plan **Free**, sin tarjeta.
- [ ] Crea un proyecto nuevo (*New project*): nombre `mansondumerd`, región de Europa. Genera la contraseña de la base y guárdala en tu gestor de contraseñas.
- [ ] Si aparecen opciones de seguridad: **Data API activada** y exposición automática de tablas (*Automatically expose new tables*) **desactivada**. Si no aparecen, sigue: el SQL de S05 pone los permisos.

✔ Debe pasar: el proyecto termina de crearse y se abre su panel.

**3.2 Cerrar el registro libre**

- [ ] Menú **Authentication → Sign In / Providers**. Desactiva **Allow new users to sign up** y guarda. Así solo entra gente con tu invitación.
- [ ] En esa pantalla, deja **Email** activado: el juego lo usa por dentro, aunque nadie verá ni escribirá un email.

✔ Debe pasar: recargas la página y sigue desactivado.

**3.3 Copiar los datos**

- [ ] **Identificador:** las 20 letras de la dirección del navegador, después de `supabase.com/dashboard/project/`. Donde esta guía ponga IDENTIFICADOR, escribe el tuyo.
- [ ] **URL:** botón **Connect**, arriba. Es `https://IDENTIFICADOR.supabase.co`.
- [ ] **Clave pública:** *Settings → API Keys*, la `sb_publishable_…`.
- [ ] **Clave secreta:** en esa pantalla, en *Secret keys*, crea una **nueva** llamada `pc` y cópiala. No borres la que se llama `default`: la necesita la función de cuentas. No uses las antiguas `anon` y `service_role`.

**3.4 Dejarlos en tu PC**

Abre una terminal **tuya** en la carpeta del juego (no la del agente).

- [ ] Genera el código de invitación y guárdalo en tu gestor:

  ```powershell
  node -e "console.log(require('crypto').randomBytes(8).toString('hex'))"
  ```
- [ ] Crea el archivo vacío. Así Windows no le añade `.txt`:

  ```powershell
  New-Item .env -ItemType File
  ```
- [ ] Ábrelo:

  ```powershell
  notepad .env
  ```
- [ ] Pega esto con tus valores, sin comillas ni espacios alrededor del `=`, y guarda:

  ```
  SUPABASE_URL=https://IDENTIFICADOR.supabase.co
  SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
  SUPABASE_SECRET_KEY=sb_secret_...
  ACCOUNT_DOMAIN=players.invalid
  INVITE_CODE=el-codigo-generado
  ```
- [ ] Comprueba que git no lo subirá:

  ```powershell
  git check-ignore .env
  ```

✔ Debe pasar: responde `.env`. Si no responde nada, **para** y díselo al agente.

**3.5 Comprobar que funciona**

- [ ] Dile al agente: «Paso 3 hecho, haz S04. No abras `.env`».
- [ ] Si te da una sentencia para el *SQL Editor*, comprueba que solo afecta al id que indica y ejecútala.

✔ Debe pasar: las comprobaciones de `specs/001-guardado/verificacion.md` son correctas. Si el agente dice que hay que cambiar `ACCOUNT_DOMAIN`, hazlo en `.env` y repite.

## Paso 4 · Aplicar las tablas (durante S05)

El agente deja el SQL en `supabase/migrations/`. Aplícalo con estos comandos y **nunca** pegándolo en el *SQL Editor*: se descuadraría el registro de cambios. Usa tu terminal, en la carpeta del juego. Si pregunta si instala `supabase`, responde `y`.

- [ ] Inicia sesión. Se abre el navegador; acepta y vuelve a la terminal:

  ```powershell
  npx supabase@3.5.0 login
  ```
- [ ] Comprueba que ves tu proyecto y que el identificador es el mismo:

  ```powershell
  npx supabase@3.5.0 projects list
  ```
- [ ] Ensaya sin cambiar nada:

  ```powershell
  npx supabase@3.5.0 db push --remote=IDENTIFICADOR --dry-run
  ```

✔ Debe pasar: solo lista los `.sql` nuevos (en S05, `0001_saves.sql`). Si aparece otro, **para**.

- [ ] Súbelos y confirma. **Pon siempre `--remote=`**: sin él, la herramienta trabaja contra tu PC. Si pide la contraseña de la base, escríbela tú:

  ```powershell
  npx supabase@3.5.0 db push --remote=IDENTIFICADOR
  ```

✔ Debe pasar: en Supabase → *Table Editor* aparecen `profiles`, `account_secrets`, `auth_attempts` y `saves`. Si repites el ensayo, no queda nada pendiente.

- [ ] Dile al agente: «Paso 4 hecho». Él ejecuta las pruebas.

## Paso 5 · Publicar la función de cuentas (durante S06)

**5.1 Secretos**

- [ ] Genera `PEPPER` en tu terminal y guárdala en tu gestor:

  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- [ ] Supabase → **Edge Functions → Secrets**. Añade estos cinco y guarda. Nada que empiece por `SUPABASE_`: Supabase ya lo pone y no deja añadirlo.

  | Nombre | Valor |
  |---|---|
  | `INVITE_CODE` | El mismo de `.env` |
  | `ACCOUNT_DOMAIN` | El mismo de `.env` |
  | `ALLOWED_ORIGINS` | `http://localhost:8080,URL-DEL-JUEGO` |
  | `PEPPER` | La que acabas de generar |
  | `MAX_ACCOUNTS` | `100` |

Si cambias un secreto más adelante, se aplica al momento: no hay que publicar otra vez.

**5.2 Publicar**

- [ ] En tu terminal:

  ```powershell
  npx supabase@3.5.0 functions deploy account --remote=IDENTIFICADOR --use-api
  ```

✔ Debe pasar: en Supabase → *Edge Functions* aparece `account`.

- [ ] Dile al agente: «Paso 5 hecho». Él ejecuta las pruebas.
- [ ] Para S07, dale la URL, la clave **pública** y `ACCOUNT_DOMAIN`. La secreta no.

Si el agente cambia después la función, repite 5.2.

Después: **S07 a S11**.

## Paso 6 · Publicar el guardado (durante S12)

- [ ] Supabase → Authentication → Users: no debe quedar ninguna cuenta `zz_…`. Borra solo las que empiecen así.
- [ ] Cambia `INVITE_CODE` por el definitivo en los secretos de la función.
- [ ] Deja `ALLOWED_ORIGINS` solo con la URL del juego. (Para seguir programando en tu PC, añade temporalmente `http://localhost:8080`.)
- [ ] **Retira la clave secreta de tu PC:** en *Settings → API Keys* elimina **solo** la clave `pc` (nunca `default`) y borra el archivo. Si más adelante una tarea la necesita, repite 3.3 y 3.4 y retírala al acabar.

  ```powershell
  Remove-Item .env
  ```
- [ ] **Punto de parada 2:** fusiona en `main`, espera la publicación y prueba: crear cuenta, jugar, entrar desde el móvil.
- [ ] Reparte el código de invitación en privado.
- [ ] Crea en Supabase otra clave secreta llamada `copias` y guárdala en tu gestor: solo sirve para lo siguiente.
- [ ] Copia de seguridad: en una terminal tuya, en la carpeta del juego, define las dos variables (la segunda es secreta; cierra la terminal al acabar) y ejecuta. Guarda el archivo de `backups/` fuera del repo. Repítelo una vez al mes y antes de cada migración.

  ```powershell
  $env:SUPABASE_URL = "https://IDENTIFICADOR.supabase.co"
  ```

  ```powershell
  $env:SUPABASE_SECRET_KEY = (Get-Credential -UserName supabase -Message "Clave copias").GetNetworkCredential().Password
  ```

  ```powershell
  node tools/export-saves.js
  ```

Para el online:

```powershell
git checkout main
```

```powershell
git pull
```

```powershell
git checkout -b feature/002-online
```

Después: **N01 a N14**. N01–N06 no añaden nada visible: comprueba que el juego sigue **igual**.

## Paso 7 · Crear el servidor online (durante N14)

Es un servicio **nuevo**. No toques el que ya publica el juego. Haz 7.1–7.5 cuando N14 llegue a **Verifica**.

**7.1 Preparar**

- [ ] Los que vayáis a probar necesitáis cuenta en el juego. Creadla desde la **web publicada** si no la tenéis.
- [ ] En Supabase → *Settings → API Keys*, crea una clave secreta nueva llamada `render`. Cópiala; no la pongas en ningún archivo.
- [ ] Sube la rama. Render descarga el código de GitHub:

  ```powershell
  git push -u origin feature/002-online
  ```

✔ Debe pasar: en GitHub, al elegir la rama `feature/002-online`, se ve `server/index.js`.

**7.2 Rellenar el formulario**

- [ ] Entra en [dashboard.render.com](https://dashboard.render.com) → **New → Web Service** → *Git Provider* → `MANSONDUMERD` → **Connect**. Si no sale, da permiso al repositorio en [github.com/apps/render](https://github.com/apps/render/installations/new).
- [ ] Rellena **sin pulsar todavía el botón final**:

  | Campo | Valor |
  |---|---|
  | Name | `mansondumerd-online` |
  | Region | `Frankfurt` |
  | Branch | `feature/002-online` (cambia a `main` en el paso 9) |
  | Language | Node |
  | Root Directory | Vacío (si no aparece, sigue) |
  | Build Command | `npm ci --prefix server` |
  | Start Command | `node server/index.js` |
  | Plan | **Free**. Míralo dos veces: si pide tarjeta, **para** |
  | Advanced → Health Check Path | `/health` |

**7.3 Escribir las variables y crear**

- [ ] En **Environment Variables**, en ese mismo formulario (si no salen, en *Advanced*), una fila por dato. Sin comillas ni espacios y con el nombre exacto:

  | Nombre | Valor |
  |---|---|
  | `SUPABASE_URL` | `https://IDENTIFICADOR.supabase.co` |
  | `SUPABASE_PUBLISHABLE_KEY` | Tu `sb_publishable_…` |
  | `SUPABASE_SECRET_KEY` 🔒 | La clave `render` de 7.1 |
  | `ALLOWED_ORIGINS` | `http://localhost:8080,URL-DEL-JUEGO` |
  | `ONLINE_ALLOWLIST` | Vuestros usuarios del juego, en minúsculas: `esteban,jaime` |

  No añadas `PORT`: lo pone Render.
- [ ] Pulsa **Deploy web service** (o *Deploy*) y espera a que acabe.

✔ Debe pasar: el servicio aparece como activo (*Live*). Si falla, mira *Logs*: `Falta la variable: NOMBRE` te dice cuál corregir.

Para corregir una variable: servicio → **Environment → Edit** → cambia → **Save and deploy**. Para publicar otra vez: **Manual Deploy → Deploy latest commit**.

- [ ] *Settings → Build → Build Filters → Edit → Add Included Path*: añade `server/**` y `src/**`, y guarda. Así no gasta minutos de compilación al cambiar documentos.

**7.4 Comprobar el servidor**

- [ ] Copia su dirección, arriba en la página (`https://mansondumerd-online….onrender.com`), y ábrela añadiendo `/health`. Si dormía, tarda un minuto.

✔ Debe pasar: se ve `"ok":true`.

**7.5 Enlazar el juego con el servidor**

- [ ] Dile al agente: «Pon `https://mansondumerd-online….onrender.com` en `onlineUrl` de `src/config.js`, en la rama de trabajo». No es secreta. Sin `/` final ni `/health`.
- [ ] Arranca el juego en tu PC y ábrelo en `http://localhost:8080`. Usa `localhost`, no `127.0.0.1`: para el servidor son direcciones distintas.

  ```powershell
  python -m http.server 8080
  ```
- [ ] Entra con tu cuenta, pulsa **JUGAR ONLINE** y crea una sala. Otra persona entra con el código desde su PC.

✔ Debe pasar: os veis moveros. Si dice que no tienes acceso, revisa `ONLINE_ALLOWLIST`; si no conecta, `ALLOWED_ORIGINS`.

- [ ] **Punto de parada 3:** probad juntos. Cada uno arranca el juego en su PC con `python -m http.server 8080` desde esa rama. No lo fusiones todavía.

Después: **N15 y N16**.

## Paso 8 · Tablas del online (durante N17)

- [ ] **Ya hay partidas de gente: haz primero la copia del paso 6.** Crea otra vez la clave `pc` y `.env` (3.3 y 3.4), repite el paso 4 leyendo bien el ensayo (debe listar solo `0002_online.sql`) y, al pasar las pruebas, retira la clave `pc` y `.env` como en el paso 6.
- [ ] Prueba: jugar un bucle, pulsar **Manual Deploy → Restart service** en Render y reabrir la partida.

Después: **N18, N19 y N20**.

## Paso 9 · Publicar el online (durante N20)

- [ ] Confirma otra vez que Render **no tiene tarjeta** y mira el tráfico usado este mes.
- [ ] Haz una copia de seguridad.
- [ ] En la medición de carga, el agente te pedirá añadir `METRICS_TOKEN` (cadena aleatoria). **Bórrala** de Render al acabar.
- [ ] **Punto de parada 4:** con `ONLINE_ALLOWLIST` limitada, fusiona en `main`. **Solo después de fusionar**, en Render cambia el servidor a la rama `main` (*Settings*, campo *Branch*; antes, `main` no tiene `server/` y el despliegue falla) y deja `ALLOWED_ORIGINS` solo con la URL del juego. El `onlineUrl` de la rama ya es el definitivo. Espera el despliegue, abre `/health` y prueba una sala desde la web publicada.
- [ ] Si todo va bien, pon `ONLINE_ALLOWLIST=*`.
- [ ] A las 24 h y después cada semana: mira el tráfico en Render. El online debe cerrarse solo hacia 3,5 GB.

## Si pasa algo

| Síntoma | Qué hacer |
|---|---|
| «Nube no disponible» | Supabase → proyecto → **Resume project** si está pausado |
| El online tarda ~1 min | Normal: Render estaba dormido |
| El online no abre | Render → Logs. Copia el error **sin claves** al agente |
| Alguien olvidó la contraseña | Con su código de recuperación. Sin él, no se recupera |
| Render: `Falta la variable: X` | Añádela en *Environment* con ese nombre exacto → *Save and deploy* |
| Render no encuentra `server` al compilar | La rama elegida no lo tiene. Revisa *Branch* |
| El online no conecta, pero `/health` va bien | `ALLOWED_ORIGINS` de Render: con `https://`, sin `/` final, separado por comas y sin espacios |
| Crear cuenta da 403 | Falta esa dirección en `ALLOWED_ORIGINS` de los secretos de Supabase |
| Crear cuenta da 500 | Supabase → Edge Functions → `account` → *Logs*: dice qué secreto falta |
| `permission denied` (42501) al guardar | Falta un permiso en el SQL: pasa el error al agente para una migración nueva |
| `npx supabase` no te deja | Repite `login`; comprueba el IDENTIFICADOR con `projects list` |
| Supabase o Render piden tarjeta | No la pongas. Comprueba que elegiste **Free** y para |
| Se escapó una clave secreta | Crea otra, cámbiala donde se usaba, comprueba que funciona y elimina la vieja |
| Llegan cuentas de desconocidos | Cambia `INVITE_CODE`; las existentes siguen |
| Publicaste algo roto | Pide al agente «revierte el último cambio publicado con git revert en una rama» y fusiónala |
