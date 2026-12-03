'use strict';
// Copia manual de las cuentas y partidas de Supabase (GUIA-ESTEBAN.md, paso 6). Hazla una vez al mes y antes de
// cada migración, y guarda el archivo FUERA del repositorio.
//   $env:SUPABASE_URL = "https://IDENTIFICADOR.supabase.co"
//   $env:SUPABASE_SECRET_KEY = <clave secreta «copias», sin escribirla en el historial>
//   node tools/export-saves.js
// Escribe backups/AAAA-MM-DD-HHMM.json con `profiles` y `saves` (paginadas). No incluye `account_secrets`
// ni imprime datos: solo el nombre del archivo y cuántas filas tiene. La carpeta backups/ está en .gitignore.
const fs = require('node:fs');
const path = require('node:path');

const PAGE = 500;
const pad = n => String(n).padStart(2, '0');

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!url || !key) {
    fail('Faltan variables: define SUPABASE_URL y SUPABASE_SECRET_KEY (la clave secreta «copias»). '
      + 'Mira GUIA-ESTEBAN.md, paso 6.');
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) fail('SUPABASE_URL no parece la dirección de un proyecto (https://IDENTIFICADOR.supabase.co).');
  if (!key.startsWith('sb_secret_')) fail('SUPABASE_SECRET_KEY debe ser una clave secreta (empieza por sb_secret_).');

  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  async function all(table, select, order) {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const res = await fetch(`${url}/rest/v1/${table}?select=${select}&order=${order}&limit=${PAGE}&offset=${offset}`, { headers });
      if (!res.ok) throw new Error(`${table}: respuesta HTTP ${res.status}`);
      const page = await res.json();
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  const profiles = await all('profiles', 'id,username,created_at', 'created_at.asc,id.asc');
  const saves = await all('saves', 'id,user_id,mode,slot,name,rev,data,summary,updated_at,deleted_at', 'updated_at.asc,id.asc');

  const now = new Date();
  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  let name = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  if (fs.existsSync(path.join(dir, `${name}.json`))) name += `-${pad(now.getSeconds())}`;
  const file = path.join(dir, `${name}.json`);
  const body = { exportedAt: now.toISOString(), project: url, counts: { profiles: profiles.length, saves: saves.length }, profiles, saves };
  fs.writeFileSync(file, JSON.stringify(body, null, 1), { flag: 'wx', mode: 0o600 });
  console.log(`Copia guardada en backups/${name}.json (${profiles.length} cuentas, ${saves.length} partidas). Guárdala fuera del repositorio.`);
}

main().catch(e => fail(`No se pudo hacer la copia: ${e && e.message ? e.message : e}`));
