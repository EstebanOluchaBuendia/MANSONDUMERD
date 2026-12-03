// Comprueba la coherencia de src/data.js: salas (anchos, puertas emparejadas, llegadas libres,
// sitio para las manchas) y árbol de mejoras (ids, requisitos, pestañas, efectos por nivel).
// Uso: node tools/check-data.js
'use strict';
const path = require('path');
global.window = global;
global.document = { getElementById: () => null };
require(path.join(__dirname, '..', 'src', 'core.js'));
require(path.join(__dirname, '..', 'src', 'data.js'));
const MD = global.MD;

const errors = [];
const err = msg => errors.push(msg);

// ---- Salas ----
const byId = Object.fromEntries(MD.ROOMS.map(r => [r.id, r]));
for (const r of MD.ROOMS) {
  const w = r.map[0].length, h = r.map.length;
  r.map.forEach((row, i) => { if (row.length !== w) err(`${r.id}: la fila ${i} mide ${row.length} (esperado ${w})`); });
  const doors = {};
  r.map.forEach((row, y) => [...row].forEach((ch, x) => { if (/[1-9]/.test(ch)) (doors[ch] ||= []).push([x, y]); }));
  for (const [d, cells] of Object.entries(doors)) {
    const target = byId[r.doors[d]];
    if (!target) { err(`${r.id}: la puerta ${d} no tiene destino`); continue; }
    if (!target.map.some(row => row.includes(d))) err(`${r.id}: la puerta ${d} no existe en ${target.id}`);
    if (target.doors[d] !== r.id) err(`${r.id}: la puerta ${d} de ${target.id} no vuelve aquí`);
    for (const [x, y] of cells) {
      const [ix, iy] = y === 1 ? [x, 2] : y === h - 1 ? [x, h - 2] : x === 0 ? [1, y] : [w - 2, y];
      if (!'.a'.includes(r.map[iy][ix])) err(`${r.id}: la llegada por la puerta ${d} está bloqueada en ${ix},${iy}`);
    }
  }
  for (const d of Object.keys(r.doors)) if (!doors[d]) err(`${r.id}: la puerta ${d} está declarada pero no aparece en el mapa`);
  let free = 0;
  for (let y = 2; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if ('.a'.includes(r.map[y][x])) free++;
  const need = Object.values(r.stains).reduce((a, b) => a + b, 0);
  if (free - 8 < need) err(`${r.id}: poco sitio para ${need} manchas (${free} celdas libres)`);
  for (const type of Object.keys(r.stains)) if (!MD.STAINS[type]) err(`${r.id}: tipo de mancha desconocido "${type}"`);
  if (r.note && !'.a'.includes(r.map[r.note.r][r.note.c])) err(`${r.id}: la nota está sobre un obstáculo`);
  if (r.note && !MD.NOTES[r.note.id]) err(`${r.id}: la nota ${r.note.id} no tiene texto`);
  if (!r.plan || r.plan.length !== 4) err(`${r.id}: falta su posición en el plano (plan)`);
}

// ---- Escaleras, criaturas, jefa y notas ----
for (const r of MD.ROOMS) {
  const has = ch => r.map.some(row => row.includes(ch));
  if (r.stairsUp) {
    const t = byId[r.stairsUp];
    if (!t) err(`${r.id}: stairsUp a una sala que no existe (${r.stairsUp})`);
    else if (t.stairsDown !== r.id) err(`${r.id}: la escalera de ${t.id} no baja aquí`);
    if (!has('E')) err(`${r.id}: tiene stairsUp pero no hay "E" en el mapa`);
    if (t && t.floor !== r.floor + 1) err(`${r.id}: la escalera no sube un piso`);
  } else if (has('E')) err(`${r.id}: hay "E" en el mapa pero no stairsUp`);
  if (r.stairsDown && !has('U')) err(`${r.id}: tiene stairsDown pero no hay "U" en el mapa`);
  if (!r.stairsDown && has('U')) err(`${r.id}: hay "U" en el mapa pero no stairsDown`);
  for (const kind of Object.keys(r.creatures || {})) if (!MD.CREATURES[kind]) err(`${r.id}: criatura desconocida "${kind}"`);
  if (r.floor === 0 && r.creatures && Object.keys(r.creatures).length) err(`${r.id}: la planta baja no lleva criaturas`);
  if (r.floor === 0 && Object.keys(r.stains).some(t => t === 'sangre' || t === 'seca')) err(`${r.id}: la planta baja no lleva sangre`);
  if ((r.creatures || {}).madre && !r.boss) err(`${r.id}: la jefa necesita posición (boss)`);
  if (r.boss && !'.a'.includes(r.map[r.boss[1]][r.boss[0]])) err(`${r.id}: la jefa aparece sobre un obstáculo`);
  const late = r.noteAfterBoss;
  if (late && (!MD.NOTES[late.id] || !'.a'.includes(r.map[late.r][late.c]))) err(`${r.id}: nota tras la jefa no válida`);
}
const towers = MD.ROOMS.filter(r => r.towerLock);
if (towers.length !== 1) err(`debe haber exactamente una torre (towerLock), hay ${towers.length}`);
const notesInRooms = new Set(MD.ROOMS.flatMap(r => [r.note && r.note.id, r.noteAfterBoss && r.noteAfterBoss.id]).filter(Boolean));
for (const id of Object.keys(MD.NOTES)) if (!notesInRooms.has(id)) err(`la nota ${id} no está en ninguna sala`);
for (const f of [0, 1, 2]) {
  const plans = MD.ROOMS.filter(r => r.floor === f).map(r => r.plan);
  for (const [x, y, w, h] of plans) if (x < 0 || y < 0 || x + w > 41 || y + h > 23) err(`piso ${f}: una sala se sale del plano (${x},${y},${w},${h})`);
}

// ---- Árbol de mejoras ----
const ids = new Set();
const tabs = new Set(MD.TABS.map(t => t.id));
const NEEDS = new Set(['floor0', 'tools', 'win']);
for (const u of MD.UPGRADES) {
  if (ids.has(u.id)) err(`mejora repetida: ${u.id}`);
  ids.add(u.id);
  if (!tabs.has(u.tab)) err(`${u.id}: pestaña desconocida "${u.tab}"`);
  if (u.need && !NEEDS.has(u.need)) err(`${u.id}: condición desconocida "${u.need}"`);
  if (!['F1', 'F2', 'F3', 'F4'].includes(u.live)) err(`${u.id}: falta "live" (fase en la que funciona)`);
  if (!u.desc) err(`${u.id}: falta la descripción`);
  if (u.info) continue;
  if (!(u.max >= 1) || !(u.base > 0) || !(u.growth >= 1)) err(`${u.id}: max/base/growth no válidos`);
  // En la tienda caben ~39 caracteres para "actual → siguiente" (el precio va a la derecha)
  for (let l = 0; l <= u.max; l++) {
    const label = u.fx(l);
    if (typeof label !== 'string' || /undefined|NaN/.test(label)) err(`${u.id}: el efecto del nivel ${l} es "${label}"`);
    const row = l < u.max ? `${label} → ${u.fx(l + 1)}` : `${label} · AL MÁXIMO`;
    if (row.length > (l < u.max ? 39 : 49)) err(`${u.id}: no cabe en la tienda: "${row}"`);
  }
}
for (const u of MD.UPGRADES) for (const id of Object.keys(u.req || {})) if (!ids.has(id)) err(`${u.id}: requiere "${id}", que no existe`);

// ---- Fórmulas: sin NaN con todo a 0 y con todo al máximo ----
for (const [label, lv] of [['nivel 0', () => 0], ['nivel máximo', id => (MD.UPGRADES.find(u => u.id === id) || {}).max || 0]]) {
  const E = MD.effects(lv);
  for (const [key, value] of Object.entries(E)) {
    if (typeof value === 'number' && !Number.isFinite(value)) err(`MD.effects (${label}): ${key} = ${value}`);
  }
  for (const type of Object.keys(MD.STAINS)) if (!(E.workMult(type) > 0)) err(`MD.effects (${label}): workMult(${type}) no válido`);
}

// ---- Dificultad de las manchas y robots (spec 003) ----
for (const [type, s] of Object.entries(MD.STAINS)) {
  if (!Number.isInteger(s.tier) || s.tier < 1 || s.tier >= MD.TIER_NAMES.length) err(`mancha ${type}: tier ${s.tier} fuera de 1–${MD.TIER_NAMES.length - 1}`);
}
{
  const robot = MD.UPGRADES.find(u => u.id === 'robot');
  if (MD.ROBOT_TIERS.length !== robot.max + 1) err(`MD.ROBOT_TIERS debe tener ${robot.max + 1} entradas (Robot max ${robot.max})`);
  MD.ROBOT_TIERS.forEach((t, i) => { if (i && t < MD.ROBOT_TIERS[i - 1]) err('MD.ROBOT_TIERS no puede bajar con el nivel'); });
}

// ---- Comprobaciones añadidas tras la auditoría ----
const fs = require('fs');
require(path.join(__dirname, '..', 'src', 'font.js'));
const isFloor = ch => ch === '.' || ch === 'a';
const SRC = fs.readdirSync(path.join(__dirname, '..', 'src')).filter(f => f.endsWith('.js'))
  .map(f => [f, fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')]);
const gameCode = SRC.filter(([f]) => f !== 'data.js').map(([, s]) => s).join('\n');

for (const r of MD.ROOMS) {
  const w = r.map[0].length, h = r.map.length;
  // Madrigueras: las ratas salen a la celda de debajo, que tiene que ser suelo
  r.map[1].split('').forEach((ch, c) => { if (ch === 'H' && !isFloor(r.map[2][c])) err(`${r.id}: la madriguera de la columna ${c} no tiene suelo debajo`); });
  for (let y = 0; y < h; y++) if (y !== 1 && r.map[y].includes('H')) err(`${r.id}: madriguera fuera de la pared norte (fila ${y})`);
  if (r.start && !isFloor(r.map[r.start[1]][r.start[0]])) err(`${r.id}: el inicio está sobre un obstáculo`);
  // Todo el suelo se alcanza desde alguna entrada (puertas, escaleras, montaplatos, inicio)
  const seen = new Set(), queue = [];
  const push = (c, y) => { const k = `${c},${y}`; if (!seen.has(k) && y >= 0 && y < h && c >= 0 && c < w && isFloor(r.map[y][c])) { seen.add(k); queue.push([c, y]); } };
  r.map.forEach((row, y) => [...row].forEach((ch, c) => {
    if (/[1-9]/.test(ch)) { push(c, y + 1); push(c, y - 1); push(c + 1, y); push(c - 1, y); }
    if ('EM'.includes(ch)) push(c, 2);
    if (ch === 'U') push(c + 1, y);
  }));
  if (r.start) push(r.start[0], r.start[1]);
  for (let i = 0; i < queue.length; i++) { const [c, y] = queue[i]; push(c + 1, y); push(c - 1, y); push(c, y + 1); push(c, y - 1); }
  let unreachable = 0;
  for (let y = 2; y < h - 1; y++) for (let c = 1; c < w - 1; c++) if (isFloor(r.map[y][c]) && !seen.has(`${c},${y}`)) unreachable++;
  if (unreachable) err(`${r.id}: ${unreachable} celdas de suelo no se pueden alcanzar`);
  // Puertas del mismo tamaño en las dos salas
  for (const [d, to] of Object.entries(r.doors)) {
    const t = byId[to];
    if (!t) continue;
    const count = m => m.join('').split(d).length - 1;
    if (count(r.map) !== count(t.map)) err(`${r.id}: la puerta ${d} mide ${count(r.map)} aquí y ${count(t.map)} en ${t.id}`);
  }
  // Montaplatos (Llave de servicio)
  const hasM = r.map[1].includes('M');
  if (r.lift) {
    const t = byId[r.lift];
    if (!t || t.lift !== r.id) err(`${r.id}: el montaplatos no está emparejado (${r.lift})`);
    if (!hasM) err(`${r.id}: tiene lift pero no hay "M" en la pared norte`);
    else if (!isFloor(r.map[2][r.map[1].indexOf('M')])) err(`${r.id}: la llegada del montaplatos está bloqueada`);
  } else if (r.map.some(row => row.includes('M'))) err(`${r.id}: hay "M" en el mapa pero no lift`);
}
// Plano: las salas de un piso no se solapan
for (const f of [0, 1, 2]) {
  const rs = MD.ROOMS.filter(r => r.floor === f && r.plan);
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const [ax, ay, aw, ah] = rs[i].plan, [bx, by, bw, bh] = rs[j].plan;
    if (ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah) err(`piso ${f}: ${rs[i].id} y ${rs[j].id} se solapan en el plano`);
  }
}
// Requisitos alcanzables (nivel pedido ≤ máximo de la mejora requerida)
for (const u of MD.UPGRADES) for (const [id, n] of Object.entries(u.req || {})) {
  const need = MD.UPGRADES.find(x => x.id === id);
  if (need && n > need.max) err(`${u.id}: pide ${id} nivel ${n} y su máximo es ${need.max}`);
}
// Economía de engranajes: lo que se gana antes de la torre tiene que pagar el reloj entero
{
  const before = MD.ROOMS.filter(r => !r.towerLock);
  const floorsBefore = [0, 1, 2].filter(f => MD.ROOMS.filter(r => r.floor === f).every(r => !r.towerLock));
  const income = before.length + 2 * floorsBefore.length;
  const clock = MD.CLOCK_GEARS.reduce((a, b) => a + b, 0);
  if (income < clock) err(`engranajes: antes de la torre se ganan ${income} y el reloj cuesta ${clock}: la torre es inalcanzable`);
  else if (income === clock) console.log(`aviso: engranajes justos (${income} para ${clock}): quitar una sala deja la torre inalcanzable`);
}
// Cada mejora y cada efecto tiene que usarse en el juego (si no, se vende algo que no hace nada)
for (const u of MD.UPGRADES) {
  if (u.info) continue;
  const used = new RegExp(`lv\\('${u.id}'\\)`).test(gameCode) || new RegExp(`lv\\('${u.id}'\\)`).test(SRC.find(([f]) => f === 'data.js')[1].split('MD.effects')[1]);
  if (!used) err(`${u.id}: ninguna parte del juego lee su nivel (lv('${u.id}'))`);
}
for (const key of Object.keys(MD.effects(() => 0))) {
  if (!new RegExp(`\\bfx\\.${key}\\b`).test(gameCode)) err(`MD.effects.${key}: el juego no lo usa (fx.${key})`);
}
// Glifos: ningún texto visible puede tener caracteres sin dibujo en la fuente (saldrían como "?")
{
  const texts = [];
  const collect = v => { if (typeof v === 'string') texts.push(v); else if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
  collect([MD.NOTES, MD.INTRO, MD.FLOOR_NAMES, MD.ENDING, MD.ENDING_TRUE, MD.ENDING_NORMAL, MD.ANSELMO, MD.STAIRS_TEXT, MD.STAIRS_HINT, MD.STAIRS_OPEN, MD.TOOLS_TEXT, MD.TOWER_TEXT]);
  for (const r of MD.ROOMS) texts.push(r.name);
  for (const u of [...MD.UPGRADES, MD.CLOCK_ITEM]) { texts.push(u.name, u.desc); if (u.fx) for (let l = 0; l <= (u.max || 0); l++) texts.push(u.fx(l)); }
  for (const [, s] of SRC) for (const m of s.matchAll(/(?:text|font\.draw)\(c, '([^']*)'/g)) texts.push(m[1]);
  for (const s of texts) for (const ch of MD.font.norm(s)) if (ch !== '\n' && !MD.font.has(ch)) err(`glifo que falta: "${ch}" en «${s.slice(0, 40)}»`);
}

if (errors.length) {
  console.log(`${errors.length} problema(s):`);
  errors.forEach(e => console.log('  -', e));
  process.exitCode = 1;
} else {
  console.log(`OK: ${MD.ROOMS.length} salas, ${MD.UPGRADES.length} nodos del árbol, ${Object.keys(MD.STAINS).length} tipos de mancha.`);
}
