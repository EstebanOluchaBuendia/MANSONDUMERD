// Simulador de balance de MANSONDUMERD.
// Carga src/data.js, el mismo archivo que usa el juego: costes, fórmulas (MD.effects),
// manchas, criaturas y las 27 salas.
//
// Modela un jugador "razonable": recorre la mansión en orden, cobra cada mancha al
// limpiarla y, entre bucles, compra primero reloj y después la mejora más barata.
// No sustituye al playtest: sirve para detectar muros de grind y estimar la duración.
//
// Uso:  node tools/balance-sim.js            resumen + comprobación de reglas (§8.3)
//       node tools/balance-sim.js verbose    además, qué compra en cada bucle
//       node tools/balance-sim.js json       la curva en JSON (la usa playtest-report.js)
'use strict';
const path = require('path');
global.window = global;
global.document = { getElementById: () => null };
require(path.join(__dirname, '..', 'src', 'core.js'));
require(path.join(__dirname, '..', 'src', 'data.js'));
const MD = global.MD;

const MODE = process.argv[2] || '';
const SHOP_SECONDS = 25;          // tiempo medio en la tienda entre bucles
const STAIRS_FIRST_SEARCH = 14;   // segundos buscando la escalera la primera vez
const STAIRS_KNOWN = 3;
const BASE_SPEED = 62;            // px/s, igual que play.js

// Desde F4 los tres pisos existen en src/data.js. Si en el futuro se diseña un piso nuevo
// antes de implementarlo, sus salas pueden añadirse aquí como { name, floor, stains, creatures }.
const PLANNED = [];

// Se recalcula en cada simulate() para que los experimentos puedan modificar MD en memoria.
let ROOMS, FLOOR_END, TOOLS_ROOM, BUYABLE;
function setup() {
  const implementedFloors = new Set(MD.ROOMS.map(r => r.floor));
  ROOMS = [
    ...MD.ROOMS.map(r => ({ id: r.id, name: r.name, floor: r.floor, stains: r.stains, creatures: r.creatures || {}, hasTools: !!r.hasTools, towerLock: !!r.towerLock })),
    ...PLANNED.filter(p => !implementedFloors.has(p.floor)),
  ];
  FLOOR_END = [0, 1, 2].map(f => ROOMS.map(r => r.floor).lastIndexOf(f));
  TOOLS_ROOM = ROOMS.findIndex(r => r.hasTools);
  BUYABLE = MD.UPGRADES.filter(u => !u.info && u.currency !== 'gears');
}

function roomCost(room, lv, E, ctx) {
  let work = 0, robotWork = 0, base = 0, count = 0;
  const add = (type, n) => {
    const w = n * MD.STAINS[type].work * E.workMult(type);
    work += w;
    if (E.robotCan(type)) robotWork += w; // lo que robots y minirrobots saben fregar (spec 003)
    base += n * MD.STAINS[type].value;
    count += n;
  };
  for (const [type, n] of Object.entries(room.stains)) add(type, n);
  let combat = 0;
  // Aproximaciones del simulador (el juego no las calcula así, pero producen el mismo efecto):
  // - Bigotes caza todas las ratas pequeñas de la sala (las gordas siguen siendo cosa tuya).
  // - El tirachinas acierta de lejos: menos segundos persiguiendo (C.chase = segundos base de persecución).
  const chaseFactor = E.shotRange ? 1 / (1 + 0.4 * ((E.shotRange - 40) / 20)) : 1;
  for (const [kind, n] of Object.entries(room.creatures)) {
    const C = MD.CREATURES[kind];
    const hunted = kind === 'rata' && E.catSpeed ? 0 : n;
    combat += hunted * (C.hp / E.dps + (C.chase * chaseFactor) / E.speed);
    add(room.floor === 2 ? 'seca' : 'sangre', n * C.blood);
    add(room.floor === 2 ? 'restos' : 'barro', n * C.dirt);
    base += n * MD.BOUNTY;
  }
  const eff = Math.min(E.targets, 1 + 0.9 * lv('cabezal'));
  // Vapor y pulidora son del jugador (friegan de todo); robots y minirrobots solo lo de su dificultad
  const player = E.power * eff + (E.aura ? E.power * 0.3 : 0) + (E.trail ? E.power * 0.5 : 0);
  const robots = E.robotRate + (E.miniMax ? E.miniRate * Math.min(E.miniMax, ctx.clearedThisRun) : 0);
  const dash = E.dashCooldown ? 1 + (0.5 * E.dashDistance) / (E.dashCooldown * BASE_SPEED * E.speed) : 1;
  // Trabajan a la vez: o se acaba todo al ritmo conjunto, o el jugador sigue solo con lo que los robots no saben fregar
  const clean = Math.max(work / (player + robots), (work - robotWork) / player);
  const helped = Math.max(0, work - player * clean);
  const move = (count * 0.32 * (lv('brujula') ? 0.8 : 1)) / (E.speed * dash * Math.sqrt(eff));
  let time = clean + move + combat + 2 / E.speed;
  if (E.fever && ctx.feverReady) time /= 1 + (E.feverBoost - 1) * Math.min(1, E.fever / time);
  const combo = Math.min(E.streakCap, 1.25 + 0.1 * lv('racha'));
  const value = base * MD.FLOOR_MULT[room.floor] * (combo + E.seal) * E.pay;
  return { time, value, work, helped };
}

function simulate() {
  setup();
  const L = {};
  const lv = id => L[id] || 0;
  const firstClear = new Set(), foundStairs = new Set(), floorsDone = new Set();
  let coins = 0, gears = 0, clock = 0, loop = 0, real = 0, maxFloor = 0;
  const log = [];
  while (loop < 200) {
    loop++;
    const E = MD.effects(lv);
    const runTime = MD.CLOCK[clock];
    let t = runTime, earned = 0, cleared = 0;
    const completions = [];
    const help = [0, 1, 2].map(() => ({ work: 0, helped: 0 }));
    for (let i = 0; i < ROOMS.length; i++) {
      if (i > 0 && FLOOR_END.includes(i - 1)) {
        const floor = FLOOR_END.indexOf(i - 1);
        const search = foundStairs.has(floor) ? STAIRS_KNOWN : STAIRS_FIRST_SEARCH;
        if (t < search) { t = 0; break; }
        t -= search;
        foundStairs.add(floor);
        maxFloor = Math.max(maxFloor, floor + 1);
      }
      if (ROOMS[i].towerLock && clock < MD.CLOCK.length - 1) break; // la torre exige 23:55
      const elapsed = runTime - t;
      const ctx = { clearedThisRun: cleared, feverReady: completions.length >= 2 && elapsed - completions[completions.length - 2] < MD.FEVER_WINDOW };
      const rc = roomCost(ROOMS[i], lv, E, ctx);
      const share = Math.min(1, t / rc.time);
      help[ROOMS[i].floor].work += rc.work * share;
      help[ROOMS[i].floor].helped += rc.helped * share;
      if (rc.time > t) { earned += rc.value * (t / rc.time) * 0.9; t = 0; break; }
      t -= rc.time;
      earned += rc.value;
      cleared++;
      completions.push(runTime - t);
      if (!firstClear.has(i)) {
        firstClear.add(i);
        gears++;
        const floor = ROOMS[i].floor;
        if (FLOOR_END[floor] === i && !floorsDone.has(floor)) { floorsDone.add(floor); gears += 2; }
      }
    }
    const used = runTime - t;
    const won = cleared === ROOMS.length;
    real += used + (won ? 0 : SHOP_SECONDS);
    coins += earned;
    const bought = [];
    if (!won) {
      const available = u => {
        if (lv(u.id) >= u.max || (u.gate || 0) > maxFloor) return false;
        if (u.need === 'floor0' && !floorsDone.has(0)) return false;
        if (u.need === 'tools' && !firstClear.has(TOOLS_ROOM)) return false;
        if (u.need === 'win') return false;
        return Object.entries(u.req || {}).every(([id, n]) => lv(id) >= n);
      };
      for (;;) {
        if (clock < MD.CLOCK.length - 1 && gears >= MD.CLOCK_GEARS[clock] && coins >= MD.CLOCK_COINS[clock]) {
          gears -= MD.CLOCK_GEARS[clock];
          coins -= MD.CLOCK_COINS[clock];
          clock++;
          bought.push(`reloj→${MD.CLOCK[clock]}s`);
          continue;
        }
        const options = BUYABLE.filter(available).map(u => ({ u, c: MD.cost(u, lv(u.id)) })).sort((a, b) => a.c - b.c);
        if (!options.length || options[0].c > coins) break;
        const next = MD.CLOCK_COINS[clock];
        if (clock < MD.CLOCK.length - 1 && gears >= MD.CLOCK_GEARS[clock] && coins >= next * 0.6 && coins - options[0].c < next) break;
        coins -= options[0].c;
        L[options[0].u.id] = lv(options[0].u.id) + 1;
        bought.push(options[0].u.id);
      }
    }
    log.push({ loop, clock: runTime, used: Math.round(used), cleared, earned: Math.round(earned), minutes: +(real / 60).toFixed(1), bought,
      help: help.map(h => (h.work ? Math.round((100 * h.helped) / h.work) : 0)) });
    if (won) break;
  }
  return { log, L };
}

// Reglas de balance (MEJORAS_Y_AMPLIACIONES.md §8.3)
function check(log) {
  const last = log[log.length - 1];
  let stall = 0, worstStall = 0, noBuy = 0;
  for (let i = 0; i < log.length - 1; i++) {
    const progress = log[i].bought.length > 0 || (i > 0 && log[i].cleared > log[i - 1].cleared);
    stall = progress ? 0 : stall + 1;
    worstStall = Math.max(worstStall, stall);
    if (!log[i].bought.length) noBuy++;
  }
  const loops = Math.max(1, log.length - 1);
  const floorAt = f => log.find(l => l.cleared >= FLOOR_END[f] + 1);
  const span = f => {
    const end = floorAt(f), start = f ? floorAt(f - 1) : { minutes: 0, loop: 0 };
    if (!end || !start) return null;
    const rooms = FLOOR_END[f] + 1 - (f ? FLOOR_END[f - 1] + 1 : 0);
    return { minutes: +(end.minutes - start.minutes).toFixed(1), rate: +(rooms / (end.loop - start.loop)).toFixed(2) };
  };
  const spans = [0, 1, 2].map(span);
  const rising = spans.every((s, i) => s && (i === 0 || s.rate > spans[i - 1].rate));
  return [
    { rule: 'Terminado (todas las salas)', ok: last.cleared === ROOMS.length, value: `${last.cleared}/${ROOMS.length}` },
    { rule: 'Duración óptima entre 45 y 70 min', ok: last.minutes >= 45 && last.minutes <= 70, value: `${last.minutes} min` },
    { rule: 'El último bucle usa ≥75 % de los 5:00', ok: last.used >= 225, value: `${last.used} s` },
    { rule: 'Nunca más de 2 bucles sin compra ni sala nueva', ok: worstStall <= 2, value: `peor: ${worstStall}` },
    { rule: 'Bucles sin compra < 25 %', ok: noBuy / loops < 0.25, value: `${Math.round((100 * noBuy) / loops)} %` },
    { rule: 'Bola de nieve: más salas nuevas por bucle en cada piso', ok: rising, value: spans.map((x, i) => x ? `piso ${i + 1}: ${x.rate}/bucle` : '-').join(' · ') },
    { rule: 'Los robots ayudan el 15–40 % en los pisos 2 y 3 (último bucle)', ok: last.help.slice(1).every(p => p >= 15 && p <= 40), value: last.help.map((p, i) => `piso ${i + 1}: ${p} %`).join(' · ') },
    { rule: 'Minutos por piso (informativo)', ok: true, value: spans.map((x, i) => x ? `piso ${i + 1}: ${x.minutes}` : '-').join(' · ') },
  ];
}

module.exports = { simulate, check, MD };
if (require.main !== module) return;

const { log, L } = simulate();
if (MODE === 'json') {
  process.stdout.write(JSON.stringify({ log, rooms: ROOMS.length, floorEnd: FLOOR_END }));
} else {
  console.log('bucle | reloj usado | salas | cobrado  | min acumulados');
  for (const l of log) {
    console.log(`${String(l.loop).padStart(5)} | ${String(l.clock).padStart(4)}s ${String(l.used).padStart(4)}s | ${String(l.cleared).padStart(2)}/${ROOMS.length} | ${String(l.earned).padStart(8)} | ${l.minutes}`);
    if (MODE === 'verbose' && l.bought.length) console.log('        compras:', l.bought.join(', '));
    if (MODE === 'verbose') console.log('        robots:', l.help.map((p, i) => `piso ${i + 1} ${p} %`).join(' · '));
  }
  const last = log[log.length - 1];
  console.log(`\nBucles: ${last.loop} · tiempo de juego óptimo ≈ ${Math.round(last.minutes)} min (jugador real ×1,3–1,8)`);
  console.log('Niveles finales:', JSON.stringify(L));
  console.log('\nReglas de balance:');
  let fails = 0;
  for (const r of check(log)) { if (!r.ok) fails++; console.log(`  ${r.ok ? 'OK   ' : 'FALLA'} ${r.rule}: ${r.value}`); }
  process.exitCode = fails ? 1 : 0;
}
