// Simulador de balance de MANSONDUMERD.
// Modela un jugador "razonable" que recorre la mansión en orden,
// cobrando cada mancha al limpiarla y compra primero reloj y después la mejora más barata.
// No sustituye al playtest: sirve para detectar muros de grind y para ver
// cuántos bucles / minutos dura la partida cuando se cambian los números.
//
// Uso:  node tools/balance-sim.js          (resumen)
//       node tools/balance-sim.js verbose  (todos los bucles + compras)
'use strict';
const VERBOSE = process.argv.includes('verbose');
const SHOP_SECONDS = 25; // tiempo medio en la tienda entre bucles

// work = segundos de fregado con poder 1 · value = monedas base
const STAIN = {
  polvo:  { work: 0.5, value: 1 },
  barro:  { work: 0.9, value: 2 },
  cera:   { work: 1.4, value: 3 },
  hollin: { work: 1.6, value: 4 },
  tela:   { work: 1.2, value: 5 },
  sangre: { work: 2.2, value: 9 },
  seca:   { work: 3.5, value: 16 },
  restos: { work: 2.8, value: 12 },
};
const FLOOR_MULT = [1, 2.5, 6];
const BOUNTY = 6; // monedas base por criatura
const CREATURE = {
  rata:     { hp: 2,   blood: 1,  dirt: 1,  chase: 1.0 },
  arana:    { hp: 3,   blood: 1,  dirt: 1,  chase: 1.2 },
  ratazo:   { hp: 12,  blood: 2,  dirt: 2,  chase: 1.4 },
  tejedora: { hp: 22,  blood: 3,  dirt: 2,  chase: 1.6 },
  nido:     { hp: 45,  blood: 4,  dirt: 3,  chase: 0.5 },
  madre:    { hp: 500, blood: 20, dirt: 10, chase: 0 },
};
// [nombre, piso (0..2), manchas, criaturas]
const ROOMS = [
  ['Vestíbulo', 0, { polvo: 24, barro: 6 }],
  ['Salón central', 0, { polvo: 30, barro: 16, cera: 6 }],
  ['Comedor', 0, { polvo: 20, barro: 10, cera: 10 }],
  ['Sala de música', 0, { polvo: 26, cera: 8, barro: 6 }],
  ['Cocina', 0, { barro: 18, hollin: 12, cera: 6 }],
  ['Despensa', 0, { polvo: 12, barro: 10 }],
  ['Biblioteca', 0, { polvo: 34, cera: 10, hollin: 4 }],
  ['Sala de fumar', 0, { hollin: 14, cera: 8, polvo: 10 }],
  ['Galería de retratos', 1, { polvo: 30, barro: 10, tela: 6, sangre: 4 }, { rata: 4 }],
  ['Dormitorio de invitados', 1, { polvo: 24, tela: 8, sangre: 4 }, { rata: 3, arana: 2 }],
  ['Cuarto de los niños', 1, { polvo: 24, barro: 10, tela: 8 }, { arana: 4 }],
  ['Baño principal', 1, { barro: 16, sangre: 8, tela: 4 }, { rata: 5 }],
  ['Estudio', 1, { polvo: 26, cera: 10, tela: 8 }, { arana: 4, rata: 2 }],
  ['Capilla', 1, { cera: 20, polvo: 14, sangre: 6 }, { rata: 4, arana: 3 }],
  ['Lavandería', 1, { barro: 20, sangre: 8, tela: 6 }, { rata: 6 }],
  ['Cuarto de costura', 1, { polvo: 18, tela: 14 }, { arana: 6 }],
  ['Vestidor', 1, { polvo: 20, tela: 10, sangre: 4 }, { arana: 3, rata: 3 }],
  ['Dormitorio principal', 1, { polvo: 24, sangre: 12, tela: 10, cera: 6 }, { rata: 5, arana: 5 }],
  ['Desván', 2, { polvo: 40, seca: 14, tela: 14 }, { ratazo: 5, arana: 6 }],
  ['Cuarto de las doncellas', 2, { polvo: 22, seca: 8, tela: 8 }, { ratazo: 3, tejedora: 1 }],
  ['Cuarto del mayordomo', 2, { polvo: 20, seca: 10, cera: 8 }, { ratazo: 4 }],
  ['Trastero', 2, { polvo: 44, barro: 20, seca: 12 }, { ratazo: 6, nido: 2 }],
  ['Cuarto oscuro', 2, { hollin: 16, seca: 10, tela: 8 }, { tejedora: 2, arana: 4 }],
  ['Palomar', 2, { barro: 24, seca: 10, restos: 8 }, { ratazo: 5, nido: 1 }],
  ['Depósito de agua', 2, { barro: 30, seca: 8, tela: 6 }, { tejedora: 2, ratazo: 3 }],
  ['Observatorio', 2, { polvo: 26, seca: 12, tela: 10 }, { tejedora: 3, nido: 1 }],
  ['Torre del reloj', 2, { seca: 30, tela: 30, restos: 16 }, { madre: 1, tejedora: 4 }],
];
const FLOOR_END = [7, 17, 26]; // última sala de cada piso
const STAIRS_FIRST_SEARCH = 14; // segundos buscando la escalera la primera vez
const STAIRS_KNOWN = 3;

// Mejoras: coste(nivel) = base * growth^nivel ; gate = piso alcanzado necesario
const UPGRADES = [
  { id: 'fregona',    max: 20, base: 12,     growth: 1.75, gate: 0 },
  { id: 'cabezal',    max: 6,  base: 80,     growth: 3.4,  gate: 0 },
  { id: 'productos',  max: 4,  base: 400,    growth: 3.0,  gate: 1 },
  { id: 'aspiradora', max: 1,  base: 1500,   growth: 1,    gate: 1 },
  { id: 'vapor',      max: 3,  base: 90000,  growth: 3.2,  gate: 2 },
  { id: 'zapatillas', max: 10, base: 20,     growth: 1.8,  gate: 0 },
  { id: 'brujula',    max: 1,  base: 150,    growth: 1,    gate: 0 },
  { id: 'robot',      max: 6,  base: 150,    growth: 3.0,  gate: 0 },
  { id: 'gato',       max: 3,  base: 2500,   growth: 3.0,  gate: 1 },
  { id: 'doncella',   max: 3,  base: 250000, growth: 3.5,  gate: 2 },
  { id: 'escoba',     max: 10, base: 300,    growth: 2.2,  gate: 1 },
  { id: 'spray',      max: 4,  base: 1500,   growth: 2.6,  gate: 1 },
  { id: 'tirachinas', max: 3,  base: 12000,  growth: 2.6,  gate: 2 },
  { id: 'racha',      max: 8,  base: 50,     growth: 2.8,  gate: 0 },
  { id: 'tarifa',     max: 10, base: 120,    growth: 2.6,  gate: 0 },
];
// Relojería: duración del bucle por nivel y su coste (engranajes + monedas)
const CLOCK = [30, 45, 60, 75, 90, 120, 150, 180, 210, 240, 270, 300];
const CLOCK_GEARS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5];
const CLOCK_COINS = [20, 80, 250, 700, 2000, 5000, 12000, 25000, 45000, 70000, 100000];

const cost = (u, lvl) => Math.round(u.base * Math.pow(u.growth, lvl));

function stats(L) {
  const lv = id => L[id] || 0;
  const speed = 1 + 0.10 * lv('zapatillas');
  return {
    power: Math.pow(1.22, lv('fregona')) * Math.pow(1.6, lv('vapor')),
    eff: Math.min(1 + lv('cabezal'), 1 + 0.9 * lv('cabezal')),
    speed,
    helper: (lv('robot') ? 0.6 * Math.pow(1.8, lv('robot') - 1) : 0)
          + (lv('doncella') ? 4 * Math.pow(2, lv('doncella') - 1) : 0),
    dps: (1 + lv('escoba')) * 2 * (1 + 0.5 * lv('spray')),
    chase: 1 / (1 + 0.4 * lv('tirachinas')) / speed,
    combo: 1.25 + 0.10 * lv('racha'),
    pay: 1 + 0.10 * lv('tarifa'),
  };
}

function roomCost([, floor, stains, creatures = {}], L, S) {
  let work = 0, value = 0, count = 0;
  const workMod = t => {
    let m = 1;
    if ((t === 'polvo' || t === 'barro') && L.aspiradora) m *= 0.4;
    if (['sangre', 'seca', 'tela', 'restos'].includes(t)) m *= Math.pow(0.75, L.productos || 0);
    return m;
  };
  const add = (t, n) => { work += n * STAIN[t].work * workMod(t); value += n * STAIN[t].value; count += n; };
  for (const [t, n] of Object.entries(stains)) add(t, n);
  let combat = 0;
  for (const [c, n] of Object.entries(creatures)) {
    const C = CREATURE[c];
    const hunted = (c === 'rata' || c === 'ratazo') ? n * (1 - 0.25 * (L.gato || 0)) : n;
    combat += hunted * (C.hp / S.dps + C.chase * S.chase);
    add(floor === 2 ? 'seca' : 'sangre', n * C.blood);
    add(floor === 2 ? 'restos' : 'barro', n * C.dirt);
    value += n * BOUNTY;
  }
  const clean = work / (S.power * S.eff + S.helper);
  const move = count * 0.32 * (L.brujula ? 0.8 : 1) / (S.speed * Math.sqrt(S.eff));
  return { time: clean + move + combat + 2 / S.speed, value: value * FLOOR_MULT[floor] * S.combo * S.pay };
}

function simulate() {
  const L = {};
  const firstClear = new Set(), foundStairs = new Set();
  let coins = 0, gears = 0, clock = 0, loop = 0, real = 0, maxFloor = 0;
  const log = [];
  while (loop < 200) {
    loop++;
    const S = stats(L);
    const runTime = CLOCK[clock];
    let t = runTime;
    let earned = 0, cleared = 0, newGears = 0;
    for (let i = 0; i < ROOMS.length; i++) {
      if (i > 0 && FLOOR_END.includes(i - 1)) {
        const floor = FLOOR_END.indexOf(i - 1);
        const search = foundStairs.has(floor) ? STAIRS_KNOWN : STAIRS_FIRST_SEARCH;
        if (t < search) { t = 0; break; }
        t -= search; foundStairs.add(floor); maxFloor = Math.max(maxFloor, floor + 1);
      }
      // La torre solo se abre con el reloj al máximo (23:55)
      if (i === ROOMS.length - 1 && clock < CLOCK.length - 1) break;
      const rc = roomCost(ROOMS[i], L, S);
      if (rc.time <= t) {
        t -= rc.time; earned += rc.value; cleared++;
        if (!firstClear.has(i)) {
          firstClear.add(i);
          const g = 1 + (FLOOR_END.includes(i) ? 2 : 0);
          gears += g; newGears += g;
        }
      } else { earned += rc.value * (t / rc.time) * 0.9; t = 0; break; }
    }
    const used = runTime - t;
    const won = cleared === ROOMS.length;
    real += used + (won ? 0 : SHOP_SECONDS);
    coins += Math.round(earned);
    const bought = [];
    if (!won) {
      for (;;) {
        if (clock < CLOCK.length - 1 && gears >= CLOCK_GEARS[clock] && coins >= CLOCK_COINS[clock]) {
          gears -= CLOCK_GEARS[clock]; coins -= CLOCK_COINS[clock]; clock++;
          bought.push(`reloj→${CLOCK[clock]}s`); continue;
        }
        const options = UPGRADES.filter(u => (L[u.id] || 0) < u.max && u.gate <= maxFloor)
          .map(u => ({ u, c: cost(u, L[u.id] || 0) })).sort((a, b) => a.c - b.c);
        if (!options.length || options[0].c > coins) break;
        // Ahorra para el reloj si ya casi lo puede pagar
        const next = CLOCK_COINS[clock];
        if (clock < CLOCK.length - 1 && gears >= CLOCK_GEARS[clock] && coins >= next * 0.6 && coins - options[0].c < next) break;
        coins -= options[0].c; L[options[0].u.id] = (L[options[0].u.id] || 0) + 1;
        bought.push(options[0].u.id);
      }
    }
    log.push({ loop, clock: runTime, used: Math.round(used), cleared, earned: Math.round(earned), newGears, minutes: real / 60, bought });
    if (won) break;
  }
  return { log, L, clock };
}

const { log, L } = simulate();
console.log('bucle | reloj usado | salas | ganado   | min acumulados');
for (const l of log) {
  console.log(`${String(l.loop).padStart(5)} | ${String(l.clock).padStart(4)}s ${String(l.used).padStart(4)}s | ${String(l.cleared).padStart(2)}/27 | ${String(l.earned).padStart(8)} | ${l.minutes.toFixed(1)}`);
  if (VERBOSE && l.bought.length) console.log('        compras:', l.bought.join(', '));
}
const last = log[log.length - 1];
console.log(`\nBucles: ${last.loop} · tiempo de juego óptimo ≈ ${Math.round(last.minutes)} min (jugador real ×1.3–1.8)`);
console.log('Niveles finales:', JSON.stringify(L));
