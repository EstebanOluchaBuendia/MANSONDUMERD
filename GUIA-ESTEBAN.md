# Guía de Esteban

Todo lo que haces **tú**. El agente programa; tú creas cuentas, pegas claves en los paneles y pruebas. Haz cada paso solo cuando toque.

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
| Clave `sb_secret_…` 🔒 | Paso 3.3 | `SUPABASE_SECRET_KEY` | **nunca** | automático | `SUPABASE_SECRET_KEY` |
| Dominio técnico | `players.invalid` o el de S04 | `ACCOUNT_DOMAIN` | `accountDomain` | `ACCOUNT_DOMAIN` | — |
| Código de invitación 🔒 | Lo inventas tú | `INVITE_CODE` | **nunca** | `INVITE_CODE` | — |
| Cadena `PEPPER` 🔒 | La genera tu gestor | — | **nunca** | `PEPPER` | — |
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
- [ ] En Render, abre el servicio del juego y apunta: ¿es **Static Site** o **Web Service**? ¿Qué rama publica?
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

Un único proyecto, **el de producción**. Se crea ahora, vacío. Las comprobaciones del agente usan cuentas desechables (`zz_…`) que borran al terminar, y hasta el paso 6 el público no lo usa.

**3.1 Crear el proyecto**

- [ ] Entra en [supabase.com](https://supabase.com) → *Start your project* → crea tu cuenta. Si pide una organización: plan **Free**, sin tarjeta.
- [ ] *New project*: nombre `mansondumerd`, región de Europa. Pulsa *Generate a password* y guárdala en tu gestor: es la **contraseña de la base** y se pide en el paso 4.
- [ ] Si aparecen opciones de seguridad, deja la **Data API activada**. Espera a que termine de crearse.

**3.2 Cerrar el registro libre**

- [ ] Menú **Authentication → Sign In / Providers**. Desactiva **Allow new users to sign up** y guarda. Así solo entra gente con tu invitación.
- [ ] En esa pantalla, deja **Email** activado: el juego lo usa por dentro, aunque nadie verá ni escribirá un email.

**3.3 Copiar tres datos**

- [ ] **Identificador:** está en la dirección del navegador, `supabase.com/dashboard/project/`**`abcdefghijkl`**. Apúntalo.
- [ ] **URL:** `https://` + identificador + `.supabase.co`.
- [ ] **Claves:** *Project Settings → API Keys*. Una `sb_publishable_…` (pública) y una `sb_secret_…` (**secreta**). Si solo ves `anon` y `service_role`, son las antiguas: crea las nuevas en esa misma pantalla.

**3.4 Dejarlos en tu PC**

- [ ] Crea el archivo vacío, desde la carpeta del juego. Así Windows no le añade `.txt`:

  ```powershell
  New-Item .env -ItemType File
  ```
- [ ] Ábrelo **con tu editor, no mediante el agente**, pega esto con tus valores, sin comillas ni espacios, y guarda:

  ```
  SUPABASE_URL=https://abcdefghijkl.supabase.co
  SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
  SUPABASE_SECRET_KEY=sb_secret_...
  ACCOUNT_DOMAIN=players.invalid
  INVITE_CODE=tu-codigo-de-invitacion
  ```
- [ ] Comprueba que git no lo subirá. Debe responder `.env`; si no responde nada, **para** y díselo al agente:

  ```powershell
  git check-ignore .env
  ```

**3.5 Comprobar que funciona**

- [ ] Dile al agente que haga **S04**. Sus pruebas leen el archivo sin enseñar las claves; pídele que **no lo abra**.
- [ ] Si te da una sentencia para el *SQL Editor*, comprueba que solo afecta al id que indica y ejecútala.
- [ ] Debe acabar con el resultado de las comprobaciones en `specs/001-guardado/verificacion.md`. Si alguna falla, no sigas y avisa a Jaime.

## Paso 4 · Aplicar las tablas (durante S05)

El agente deja el SQL en `supabase/migrations/`. Aplícalo con la herramienta de Supabase, no pegándolo en el editor: así queda registrado.

- [ ] Inicia sesión (abre el navegador):

  ```powershell
  npx supabase@3.5.0 login
  ```
- [ ] Enlaza el proyecto con el identificador de 3.3. Si pide la contraseña de la base, escríbela tú en la terminal.

  ```powershell
  npx supabase@3.5.0 link --project-ref IDENTIFICADOR
  ```
- [ ] Comprueba cuál está enlazado: en la lista debe estar marcado `mansondumerd`.

  ```powershell
  npx supabase@3.5.0 projects list
  ```
- [ ] Ensaya sin cambiar nada. Debe listar solo los `.sql` que esperas:

  ```powershell
  npx supabase@3.5.0 db push --remote=IDENTIFICADOR --dry-run
  ```
- [ ] Súbelos y confirma. **Pon siempre `--remote=`**: sin él, la herramienta trabaja contra tu PC:

  ```powershell
  npx supabase@3.5.0 db push --remote=IDENTIFICADOR
  ```
- [ ] Dile al agente: «Paso 4 hecho». Él ejecuta las pruebas.

## Paso 5 · Publicar la función de cuentas (durante S06)

- [ ] Supabase → Edge Functions → **Secrets**. Añade:

  | Nombre | Valor |
  |---|---|
  | `INVITE_CODE` | El mismo de `.env`, 12 caracteres o más |
  | `ACCOUNT_DOMAIN` | El mismo de `.env` (o el que dejara S04) |
  | `ALLOWED_ORIGINS` | `http://localhost:8080,` y la URL exacta del juego, sin `/` final |
  | `PEPPER` | Una cadena aleatoria larga de tu gestor de contraseñas |
  | `MAX_ACCOUNTS` | `100` |
- [ ] Publica la función:

  ```powershell
  npx supabase@3.5.0 functions deploy account --remote=IDENTIFICADOR --use-api
  ```
- [ ] Dale al agente la URL y la clave **pública** para `src/config.js`. La secreta no.

Después: **S07 a S11**.

## Paso 6 · Publicar el guardado (durante S12)

- [ ] Supabase → Authentication → Users: no debe quedar ninguna cuenta `zz_…`. Borra solo las que empiecen así.
- [ ] Cambia `INVITE_CODE` por el definitivo en los secretos de la función.
- [ ] Deja `ALLOWED_ORIGINS` solo con la URL del juego. (Para seguir programando en tu PC, añade temporalmente `http://localhost:8080`.)
- [ ] **Retira la clave secreta de tu PC:** borra el archivo. Si más adelante una tarea la necesita, lo vuelves a crear y lo borras al acabar.

  ```powershell
  Remove-Item .env
  ```
- [ ] **Punto de parada 2:** fusiona en `main`, espera la publicación y prueba: crear cuenta, jugar, entrar desde el móvil.
- [ ] Reparte el código de invitación en privado.
- [ ] Copia de seguridad: en una terminal tuya, define las dos variables (la segunda es secreta; cierra la terminal al acabar) y ejecuta. Guarda el archivo de `backups/` fuera del repo. Repítelo una vez al mes y antes de cada migración.

  ```powershell
  $env:SUPABASE_URL = "https://XXXX.supabase.co"
  ```

  ```powershell
  $env:SUPABASE_SECRET_KEY = (Get-Credential -UserName supabase -Message "Clave secreta").GetNetworkCredential().Password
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

Es un servicio **nuevo**. No toques el que ya publica el juego.

**7.1 Subir la rama**

- [ ] Render descarga el código de GitHub, así que primero hay que subirlo:

  ```powershell
  git push -u origin feature/002-online
  ```

**7.2 Crear el servicio**

- [ ] [dashboard.render.com](https://dashboard.render.com) → **New → Web Service** → *Git Provider* → el repositorio `MANSONDUMERD`. Rellena:

  | Campo | Valor |
  |---|---|
  | Name | `mansondumerd-online` |
  | Region | Europa, si se puede |
  | Branch | `feature/002-online` (en el paso 9 pasará a `main`) |
  | Language | Node |
  | Root Directory | vacío (si no aparece, no hagas nada) |
  | Build Command | `npm ci --prefix server` |
  | Start Command | `node server/index.js` |
  | Instance / plan | **Free** |
  | Advanced → Health Check Path | `/health` |

**7.3 Escribir las variables**

- [ ] En **Environment Variables** (o después, en el menú *Environment* del servicio → *Add variable*), añade una fila por dato. Sin comillas, sin espacios y con el nombre exacto:

  | Nombre | Valor |
  |---|---|
  | `SUPABASE_URL` | `https://abcdefghijkl.supabase.co`, la tuya |
  | `SUPABASE_PUBLISHABLE_KEY` | Tu `sb_publishable_…` |
  | `SUPABASE_SECRET_KEY` 🔒 | Una `sb_secret_…` **nueva** creada para Render en *Supabase → API Keys*. Así puedes anular una sin afectar a la otra |
  | `ALLOWED_ORIGINS` | `http://localhost:8080,https://TU-JUEGO.onrender.com` (la dirección real del juego, sin `/` final) |
  | `ONLINE_ALLOWLIST` | `esteban,jaime` (vuestros usuarios del juego) |

  No añadas `PORT`: lo pone Render.
- [ ] Pulsa **Deploy web service**. Si cambias una variable más adelante: *Save, rebuild, and deploy*.
- [ ] *Settings → Build → Build Filters → Edit → Add Included Path*: incluye solo `server/**` y `src/**`, para no gastar minutos de compilación.

**7.4 Comprobar el servidor**

- [ ] Copia su dirección, arriba en la página (`https://mansondumerd-online….onrender.com`). Ábrela añadiendo `/health`. Puede tardar un minuto; debe verse `"ok":true`.
- [ ] Si falla, mira *Logs*. Lo habitual es un nombre de variable mal escrito. Copia el error al agente **sin claves**.

**7.5 Enlazar el juego con el servidor**

- [ ] Dile al agente: «Pon `https://mansondumerd-online….onrender.com` en `onlineUrl` de `src/config.js`, en la rama de trabajo». No es secreta.
- [ ] Abre el juego con `python -m http.server 8080` en `http://localhost:8080`: debe aparecer **JUGAR ONLINE**. Usa `localhost`, no `127.0.0.1`: para el servidor son direcciones distintas.
- [ ] Entra con tu cuenta y crea una sala. Si dice que no tienes acceso, revisa `ONLINE_ALLOWLIST`; si no conecta, `ALLOWED_ORIGINS`.

- [ ] **Punto de parada 3:** probad juntos. Cada uno arranca el juego en su PC con `python -m http.server 8080` desde esa rama. No lo fusiones todavía.

Después: **N15 y N16**.

## Paso 8 · Tablas del online (durante N17)

- [ ] **Ya hay partidas de gente: haz primero la copia del paso 6.** Crea otra vez `.env` (3.4), repite el paso 4 leyendo bien el ensayo `--dry-run` y, al pasar las pruebas, bórralo.
- [ ] Prueba: jugar un bucle, pulsar Manual Deploy / Restart en Render y reabrir la partida.

Después: **N18, N19 y N20**.

## Paso 9 · Publicar el online (durante N20)

- [ ] Confirma otra vez que Render **no tiene tarjeta** y mira el tráfico usado este mes.
- [ ] Haz una copia de seguridad.
- [ ] En la medición de carga, el agente te pedirá añadir `METRICS_TOKEN` (cadena aleatoria). **Bórrala** de Render al acabar.
- [ ] **Punto de parada 4:** con `ONLINE_ALLOWLIST` limitada, fusiona en `main`. **Solo después de fusionar**, en Render cambia el servidor a la rama `main` (antes, `main` no tiene `server/` y el despliegue falla) y deja `ALLOWED_ORIGINS` solo con la URL del juego. El `onlineUrl` de la rama ya es el definitivo. Espera el despliegue, abre `/health` y prueba una sala desde la web publicada.
- [ ] Si todo va bien, pon `ONLINE_ALLOWLIST=*`.
- [ ] A las 24 h y después cada semana: mira el tráfico en Render. El online debe cerrarse solo hacia 3,5 GB.

## Si pasa algo

| Síntoma | Qué hacer |
|---|---|
| «Nube no disponible» | Supabase → proyecto → **Resume project** si está pausado |
| El online tarda ~1 min | Normal: Render estaba dormido |
| El online no abre | Render → Logs. Copia el error **sin claves** al agente |
| Alguien olvidó la contraseña | Con su código de recuperación. Sin él, no se recupera |
| Llegan cuentas de desconocidos | Cambia `INVITE_CODE`; las existentes siguen |
| Publicaste algo roto | Pide al agente «revierte el último cambio publicado con git revert en una rama» y fusiónala |
