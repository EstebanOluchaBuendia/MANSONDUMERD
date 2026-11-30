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
const NEEDS = new Set(['floor0', 'maid', 'win']);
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

if (errors.length) {
  console.log(`${errors.length} problema(s):`);
  errors.forEach(e => console.log('  -', e));
  process.exitCode = 1;
} else {
  console.log(`OK: ${MD.ROOMS.length} salas, ${MD.UPGRADES.length} nodos del árbol, ${Object.keys(MD.STAINS).length} tipos de mancha.`);
}
