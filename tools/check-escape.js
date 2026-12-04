// Validador de «La última hebra» (spec 004, plan §6).
// Demuestra con los datos reales que el escape room siempre se puede terminar:
//   - búsqueda en anchura por todos los estados (objetos y flags) alcanzables: ninguno queda sin salida;
//   - cada candado o secuencia tiene su pista antes; nunca hay más de 8 objetos en la mochila;
//   - la solución, jugada con el motor real, termina con 200 semillas distintas;
//   - objetos en celdas válidas, puertas que existen, plantillas rellenas y textos que caben.
// Uso: node tools/check-escape.js   ·   lo ejecuta npm test
'use strict';
const path = require('path');
global.window = global;
global.document = { getElementById: () => null };
for (const f of ['core.js', 'data.js', 'font.js', 'escape-data.js', 'escape.js']) require(path.join(__dirname, '..', 'src', f));
const MD = global.MD;

const SEEDS = 200;
const MAX_ITEMS = 8;
const DIALOG_WRAP = 42, DIALOG_LINES = 11;  // renderDialog de play.js
const BY_ID = Object.fromEntries(MD.ROOMS.map(r => [r.id, r]));
const isFloor = ch => ch === '.' || ch === 'a';

function dataErrors(D) {
  const errs = [];
  const err = m => errs.push(m);
  const objIds = new Set();
  const perRoom = {};
  for (const o of D.objects) {
    if (objIds.has(o.id)) err(`objeto repetido: ${o.id}`);
    objIds.add(o.id);
    const rm = BY_ID[o.room];
    if (!rm) { err(`${o.id}: sala desconocida ${o.room}`); continue; }
    perRoom[o.room] = (perRoom[o.room] || 0) + 1;
    const row = rm.map[o.r];
    if (!row || o.c < 0 || o.c >= row.length) { err(`${o.id}: celda fuera del mapa (${o.c},${o.r})`); continue; }
    // Sobre suelo, o pegado a una celda de suelo (muebles, paredes con cuadros, escaleras)
    const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const ch = rm.map[o.r + dy] && rm.map[o.r + dy][o.c + dx];
      return ch && isFloor(ch);
    });
    if (!near) err(`${o.id}: no se puede llegar a su celda (${o.c},${o.r}) en ${o.room}`);
    for (const id of [...((o.needs || {}).items || []), ...(o.consumes || []), ...((o.gives || {}).items || [])]) if (!D.items[id]) err(`${o.id}: objeto desconocido ${id}`);
    if ((o.kind === 'lock' || o.kind === 'sequence') && !D.codes[o.code]) err(`${o.id}: código desconocido ${o.code}`);
    const g = o.gives || {};
    if (g.clue && !D.codes[g.clue]) err(`${o.id}: pista de un código que no existe (${g.clue})`);
    if (g.memory && !D.memories[g.memory]) err(`${o.id}: memoria desconocida ${g.memory}`);
    if (!['examine', 'take', 'use', 'lock', 'sequence', 'exit'].includes(o.kind)) err(`${o.id}: tipo desconocido ${o.kind}`);
  }
  for (const [room, n] of Object.entries(perRoom)) if (n > 6) err(`${room}: ${n} objetos (máximo 6)`);
  for (const d of D.doors) {
    const a = BY_ID[d.a];
    if (!a || !Object.values(a.doors).includes(d.b)) err(`puerta ${d.a}-${d.b}: no existe en el mapa`);
    if (!D.threads[d.thread]) err(`puerta ${d.a}-${d.b}: hilo desconocido ${d.thread}`);
  }
  for (const key of Object.keys(D.passages)) {
    const [room, kind] = key.split(':');
    const rm = BY_ID[room];
    const ok = rm && ((kind === 'up' && rm.stairsUp) || (kind === 'down' && rm.stairsDown) || (kind === 'lift' && rm.lift));
    if (!ok) err(`paso ${key}: no existe en el mapa`);
  }
  for (const code of Object.keys(D.codes)) {
    if (!D.objects.some(o => (o.gives || {}).clue === code)) err(`código ${code}: ninguna pista lo da`);
  }
  const s = D.start;
  if (!BY_ID[s.room] || !isFloor(BY_ID[s.room].map[s.r][s.c])) err('el inicio no está sobre suelo');
  if (Object.keys(D.memories).length !== 6) err('tiene que haber 6 memorias de seda');
  return errs;
}

// ---- Búsqueda en anchura sobre estados abstractos ----
// Estado: objetos en la mochila, flags y objetos resueltos. Las puertas de hilo no son estado:
// se pueden pasar si llevas con qué (cortarlas es automático); la de llave sí (gasta la llave).
function solve(D) {
  const doorBy = {};
  for (const d of D.doors) { doorBy[`${d.a}|${d.b}`] = d; doorBy[`${d.b}|${d.a}`] = d; }
  const key2 = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const edges = {};
  const add = (a, b, via) => { (edges[a] ||= []).push({ to: b, via }); };
  for (const r of MD.ROOMS) {
    for (const to of Object.values(r.doors)) add(r.id, to, { door: [r.id, to] });
    if (r.stairsUp) add(r.id, r.stairsUp, { pass: `${r.id}:up` });
    if (r.stairsDown) add(r.id, r.stairsDown, { pass: `${r.id}:down` });
    if (r.lift) add(r.id, r.lift, { pass: `${r.id}:lift` });
  }
  const useful = D.objects.filter(o => o.kind === 'exit' || o.consumes || ['items', 'flags', 'clue'].some(k => (o.gives || {})[k] && (Array.isArray(o.gives[k]) ? o.gives[k].length : true)));

  function rooms(st) {
    const seen = new Set([D.start.room]), q = [D.start.room];
    while (q.length) {
      const id = q.shift();
      for (const e of edges[id] || []) {
        if (seen.has(e.to)) continue;
        let ok = true;
        if (e.via.door) {
          const d = doorBy[`${e.via.door[0]}|${e.via.door[1]}`];
          if (d) {
            const th = D.threads[d.thread];
            ok = st.flags.has(`hilo:${key2(d.a, d.b)}`) || (!th.consumes && (th.tools || []).some(t => st.items.has(t)));
          }
        } else {
          const p = D.passages[e.via.pass];
          ok = !p || (!p.never && (p.flags || []).every(f => st.flags.has(f)));
        }
        if (ok) { seen.add(e.to); q.push(e.to); }
      }
    }
    return seen;
  }

  const keyOf = st => `${[...st.items].sort().join(',')}#${[...st.flags].sort().join(',')}#${[...st.solved].sort().join(',')}`;
  const visible = (o, st) => !(o.kind === 'take' && st.solved.has(o.id)) && (o.show || []).every(f => st.flags.has(f)) && !(o.hideWhen && st.flags.has(o.hideWhen));

  function actions(st) {
    const out = [];
    const here = rooms(st);
    for (const o of useful) {
      if (st.solved.has(o.id) || !here.has(o.room) || !visible(o, st)) continue;
      const n = o.needs || {};
      if (!(n.items || []).every(i => st.items.has(i)) || !(n.flags || []).every(f => st.flags.has(f))) continue;
      if (o.kind === 'exit' && !Object.keys(o.blocked || {}).every(f => st.flags.has(f))) continue;
      if ((o.kind === 'lock' || o.kind === 'sequence') && !st.flags.has(`clue:${o.code}`)) continue;
      out.push({ obj: o.id });
    }
    // Puertas con llave (gastan la llave): se abren desde cualquiera de sus dos salas
    for (const d of D.doors) {
      const th = D.threads[d.thread];
      if (!th.consumes || st.flags.has(`hilo:${key2(d.a, d.b)}`)) continue;
      if ((here.has(d.a) || here.has(d.b)) && (th.tools || []).some(t => st.items.has(t))) out.push({ door: [d.a, d.b] });
    }
    return out;
  }

  const byId = Object.fromEntries(D.objects.map(o => [o.id, o]));
  function apply(st, a) {
    const next = { items: new Set(st.items), flags: new Set(st.flags), solved: new Set(st.solved) };
    if (a.door) {
      const d = doorBy[`${a.door[0]}|${a.door[1]}`];
      const th = D.threads[d.thread];
      const tool = th.tools.find(t => next.items.has(t));
      next.items.delete(tool);
      next.flags.add(`hilo:${key2(d.a, d.b)}`);
      return next;
    }
    const o = byId[a.obj], g = o.gives || {};
    for (const i of o.consumes || []) next.items.delete(i);
    for (const i of g.items || []) { next.items.add(i); next.flags.add(`item:${i}`); }
    for (const f of g.flags || []) next.flags.add(f);
    if (g.clue) next.flags.add(`clue:${g.clue}`);
    next.solved.add(o.id);
    return next;
  }

  const start = { items: new Set(D.start.items), flags: new Set(), solved: new Set() };
  const states = new Map([[keyOf(start), { st: start, out: [], from: null, act: null }]]);
  const q = [keyOf(start)];
  let maxItems = start.items.size, goals = [];
  while (q.length) {
    const k = q.shift();
    const node = states.get(k);
    if (node.st.solved.has('puerta') || [...node.st.flags].includes('fin')) { goals.push(k); continue; }
    for (const a of actions(node.st)) {
      const nx = apply(node.st, a);
      const nk = keyOf(nx);
      node.out.push(nk);
      if (!states.has(nk)) {
        states.set(nk, { st: nx, out: [], from: k, act: a });
        maxItems = Math.max(maxItems, nx.items.size);
        q.push(nk);
      }
    }
  }
  // Estados desde los que se llega al final (hacia atrás)
  const back = {};
  for (const [k, n] of states) for (const nk of n.out) (back[nk] ||= []).push(k);
  const good = new Set(goals), bq = goals.slice();
  while (bq.length) { const k = bq.shift(); for (const p of back[k] || []) if (!good.has(p)) { good.add(p); bq.push(p); } }
  const stuck = [...states.keys()].filter(k => !good.has(k));
  // Solución: el camino más corto hasta un final
  let path = [];
  if (goals.length) {
    for (let k = goals[0]; states.get(k).from != null; k = states.get(k).from) path.unshift(states.get(k).act);
  }
  // Contenido muerto: objetos que nunca se pueden usar en ningún estado alcanzable
  const reached = new Set();
  for (const [, n] of states) {
    const here = rooms(n.st);
    for (const o of D.objects) {
      if (!here.has(o.room) || !visible(o, n.st)) continue;
      const nd = o.needs || {};
      if ((nd.items || []).every(i => n.st.items.has(i)) && (nd.flags || []).every(f => n.st.flags.has(f))) reached.add(o.id);
    }
  }
  const dead = D.objects.filter(o => !reached.has(o.id)).map(o => o.id);
  return { states: states.size, goals: goals.length, stuck, path, maxItems, dead, stuckSample: stuck.slice(0, 3).map(k => states.get(k).st) };
}

// ---- La solución con el motor real, para muchas semillas ----
function play(D, path, seed) {
  const E = MD.makeEscape({ seed, data: D });
  for (const a of path) {
    if (a.door) { if (!E.door(a.door[0], a.door[1]).open) return { ok: false, why: `puerta ${a.door.join('-')}` }; continue; }
    const r = E.interact(a.obj);
    if (r.open) {
      const o = D.objects.find(x => x.id === a.obj);
      const ans = E.answer(a.obj, E.codes[o.code]);
      if (!ans.ok) return { ok: false, why: `${a.obj} no acepta su código` };
    }
  }
  return { ok: E.state.done, why: E.state.done ? '' : 'no termina', E };
}

function textErrors(D, E) {
  const errs = [];
  const check = (s, where, wrap, lines) => {
    const txt = E.fill(s);
    if (/\{[a-z_.\d]+\}/.test(txt)) errs.push(`${where}: plantilla sin rellenar «${txt.slice(0, 40)}»`);
    for (const ch of MD.font.norm(txt)) if (ch !== '\n' && !MD.font.has(ch)) errs.push(`${where}: glifo que falta "${ch}"`);
    if (wrap) {
      const n = MD.font.wrap(txt, wrap).length;
      if (n > lines) errs.push(`${where}: ${n} líneas (máximo ${lines}) «${txt.slice(0, 40)}»`);
    }
  };
  for (const o of D.objects) {
    for (const k of ['text', 'after', 'locked']) if (o[k]) check(o[k], `${o.id}.${k}`, DIALOG_WRAP, DIALOG_LINES);
    if (o.prompt) check(o.prompt, `${o.id}.prompt`, 50, 3);
    for (const [f, s] of Object.entries(o.blocked || {})) check(s, `${o.id}.blocked.${f}`, 50, 3);
    if (o.name) check(o.name, `${o.id}.name`, 30, 1);
  }
  for (const [id, it] of Object.entries(D.items)) { check(it.name, `item ${id}`, 22, 1); check(it.desc, `item ${id}.desc`, 50, 3); }
  for (const [id, s] of Object.entries(D.clues)) check(s, `pista ${id}`, 46, 3);
  for (const o of D.objectives) { check(o.title, `objetivo ${o.id}`, 46, 2); o.hints.forEach((h, i) => check(h, `objetivo ${o.id}.${i + 1}`, 46, 4)); }
  for (const [id, m] of Object.entries(D.memories)) { check(m.title, `memoria ${id}`, 30, 1); check(m.text, `memoria ${id}.text`, DIALOG_WRAP, DIALOG_LINES); }
  for (const s of [...D.text.intro, ...D.text.ending, D.text.endingAll]) check(s, 'texto', 46, 8);
  for (const s of Object.values(D.threads)) { check(s.say, 'hilo', 50, 2); check(s.cut, 'hilo', 50, 2); }
  for (const s of Object.values(D.passages)) check(s.say, 'paso', 50, 2);
  for (const spec of Object.values(D.codes)) for (const opt of spec.of || []) if (opt.length > 14) errs.push(`opción demasiado larga: ${opt}`);
  return errs;
}

function codeErrors(D, E) {
  const errs = [];
  for (const [id, spec] of Object.entries(D.codes)) {
    const v = E.codes[id];
    if (spec.kind === 'digits' && (!/^\d+$/.test(v) || v.length !== spec.len || /^(\d)\1+$/.test(v))) errs.push(`código ${id}: ${v}`);
    if (spec.kind === 'notes') for (let i = 2; i < v.length; i++) if (v[i] === v[i - 1] && v[i] === v[i - 2]) errs.push(`vals con tres notas iguales: ${v}`);
    if (spec.kind === 'order' && new Set(v).size !== spec.len) errs.push(`orden ${id} repetido: ${v}`);
  }
  return errs;
}

function check(D = MD.ESCAPE, seeds = SEEDS) {
  const errors = dataErrors(D);
  const res = solve(D);
  if (!res.goals) errors.push('no se puede terminar');
  if (res.stuck.length) errors.push(`${res.stuck.length} estados sin salida (bloqueos). Ejemplo: mochila [${[...res.stuckSample[0].items]}], flags [${[...res.stuckSample[0].flags].join(' ')}]`);
  if (res.maxItems > MAX_ITEMS) errors.push(`la mochila llega a ${res.maxItems} objetos (máximo ${MAX_ITEMS})`);
  if (res.dead.length) errors.push(`objetos a los que nunca se llega: ${res.dead.join(', ')}`);
  let played = 0;
  for (let s = 1; s <= seeds && res.goals; s++) {
    const seed = (s * 2654435761) >>> 0;
    const r = play(D, res.path, seed);
    if (!r.ok) { errors.push(`semilla ${seed}: ${r.why}`); break; }
    for (const e of [...codeErrors(D, r.E), ...(s <= 20 ? textErrors(D, r.E) : [])]) { errors.push(`semilla ${seed}: ${e}`); }
    if (errors.length) break;
    played++;
  }
  return { errors, states: res.states, path: res.path, played, maxItems: res.maxItems };
}

module.exports = { check, solve, play, dataErrors, MD };
if (require.main === module) {
  const r = check();
  if (r.errors.length) {
    console.log(`${r.errors.length} problema(s) en el escape room:`);
    r.errors.slice(0, 30).forEach(e => console.log('  -', e));
    process.exitCode = 1;
  } else {
    console.log(`OK: ${r.played} semillas, ${r.states} estados, 0 bloqueos · solución en ${r.path.length} pasos · mochila máx. ${r.maxItems}`);
  }
}
