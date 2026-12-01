// Compara los informes de las pruebas con jugadores (ESTADÍSTICAS → DESCARGAR INFORME)
// con los objetivos de MEJORAS_Y_AMPLIACIONES.md §8.4 y con la curva del simulador.
// Uso: node tools/playtest-report.js informe-ana.json informe-luis.json ...
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const files = process.argv.slice(2);
if (!files.length) {
  console.log('Uso: node tools/playtest-report.js informe1.json [informe2.json ...]');
  process.exit(1);
}

const sim = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'balance-sim.js'), 'json'], { encoding: 'utf8' }));
// Más allá del último bucle del simulador (el jugador real tarda más) no hay con qué comparar
const simAt = loop => sim.log.find(l => l.loop === loop) || null;

const TARGETS = [
  { key: 'salonOpenMinute', label: 'Salón abierto (min)', ok: v => v >= 5 && v <= 9, goal: '5–9' },
  { key: 'floor0Minute', label: 'Planta baja impecable (min)', ok: v => v >= 12 && v <= 30, goal: '12–30' },
  { key: 'loopsWithoutPurchasePct', label: 'Bucles sin compra (%)', ok: v => v < 25, goal: '< 25' },
  { key: 'avgLoopSeconds', label: 'Duración media del bucle (s)', ok: () => true, goal: 'informativo' },
  { key: 'playMinutes', label: 'Tiempo jugado (min)', ok: () => true, goal: 'informativo' },
];

const pad = (s, n) => String(s).padEnd(n);
let failed = 0;
for (const file of files) {
  let r;
  try {
    r = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.log(`\n=== ${path.basename(file)}: no se puede leer (${e.message}) ===`);
    failed++;
    continue;
  }
  if (!r || r.game !== 'MANSONDUMERD') console.log(`\n(aviso: ${path.basename(file)} no parece un informe de MANSONDUMERD)`);
  const kpis = (r && r.kpis) || {};
  const history = Array.isArray(r && r.history) ? r.history : [];
  console.log(`\n=== ${path.basename(file)} · ${r.version || '?'} · ${r.date || '?'} ===`);
  for (const t of TARGETS) {
    const v = kpis[t.key];
    const mark = v == null ? '  -  ' : t.ok(v) ? ' OK  ' : 'FUERA';
    console.log(`  ${mark} ${pad(t.label, 30)} ${pad(v == null ? '-' : v, 8)} objetivo ${t.goal}`);
  }
  if (!history.length) { console.log('  (el informe no trae historia de bucles)'); continue; }
  // Ritmo real frente al simulador: salas por bucle y minuto acumulado
  console.log('\n  bucle | salas jugador / sim | min jugador / sim | compras');
  for (const h of history) {
    const s = simAt(h.loop);
    const at = Number.isFinite(h.at) ? (h.at / 60).toFixed(1) : '-';
    console.log(`  ${String(h.loop).padStart(5)} | ${String(h.rooms).padStart(5)} / ${String(s ? s.cleared : '-').padEnd(5)}  | ${String(at).padStart(6)} / ${String(s ? s.minutes : '-').padEnd(6)} | ${(h.buys || []).join(', ')}`);
  }
  // Ritmo: en el último bucle que el simulador también jugó
  const comparable = history.filter(h => simAt(h.loop) && Number.isFinite(h.at));
  const last = comparable[comparable.length - 1];
  if (last) {
    const s = simAt(last.loop);
    const ratio = s.minutes ? (last.at / 60 / s.minutes).toFixed(2) : '-';
    console.log(`\n  Ritmo frente al simulador en el bucle ${last.loop}: x${ratio} (se espera entre x1,3 y x1,8)`);
  }
  if (history.length > sim.log.length) console.log(`  El jugador necesitó ${history.length} bucles; el simulador, ${sim.log.length}.`);
}
process.exitCode = failed ? 1 : 0;
