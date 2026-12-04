'use strict';
// Modo escape dentro de play.js (spec 004): arranque, puertas y que no toque la partida.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game.js');

const T = 16;
// Motor falso: una sola puerta cosida (torre → observatorio) hasta que se corta
function fakeEngine({ cut = false } = {}) {
  const st = { room: 'torre', x: null, y: null, t: 0 };
  return {
    state: st,
    cut,
    thread(from, to) { return !this.cut && ((from === 'torre' && to === 'observatorio') || (from === 'observatorio' && to === 'torre')) ? 'fina' : null; },
    door() { return { open: false, say: 'HILO' }; },
    passage: () => ({ open: true }),
    tick(dt) { st.t += dt; },
  };
}

test('el modo escape empieza en la torre, sin manchas ni criaturas, y no llega la medianoche', () => {
  const game = createGame();
  const { MD } = game;
  Object.assign(MD.meta, { started: true, won: true });
  const before = JSON.stringify(MD.meta);
  MD.play.newRun('escape', { engine: fakeEngine() });
  const dbg = MD.play.debug();
  assert.equal(dbg.run.roomId, 'torre');
  assert.equal(MD.play.mode(), 'escape');
  for (const rs of Object.values(dbg.run.rooms)) {
    assert.equal(rs.stains.length, 0);
    assert.equal(rs.creatures.filter(c => c.alive).length, 0);
  }
  game.tick(600);
  assert.equal(MD.play.mode(), 'escape');
  assert.equal(JSON.stringify(MD.meta), before, 'el modo escape no toca la partida');
});

test('una puerta cosida no deja pasar; cortada, sí', () => {
  for (const cut of [false, true]) {
    const game = createGame();
    const { MD } = game;
    const engine = fakeEngine({ cut });
    MD.play.newRun('escape', { engine });
    const dbg = MD.play.debug();
    const rm = dbg.room;
    const door = Object.values(rm.doors).find(d => d.to === 'observatorio');
    const cell = door.cells[0];
    // Delante de la puerta (fila 2) y empujando hacia ella
    dbg.player.x = cell.c * T + 8;
    dbg.player.y = 2 * T + 12;
    game.setInput({ y: -1 });
    game.tick(90);
    game.setInput({});
    game.tick(30);
    assert.equal(MD.play.debug().run.roomId, cut ? 'observatorio' : 'torre', `cortada: ${cut}`);
  }
});

test('los otros modos siguen igual: normal empieza en el vestíbulo con manchas', () => {
  const game = createGame();
  const { MD } = game;
  MD.play.newRun('escape', { engine: fakeEngine() });
  MD.play.newRun('normal');
  const dbg = MD.play.debug();
  assert.equal(dbg.run.roomId, 'vestibulo');
  assert.ok(dbg.run.rooms.vestibulo.stains.length > 0);
});

// ---- E05 · El modo en el juego, con el motor y los datos reales ----
function hundred(game) {
  const { MD } = game;
  MD.state.newSlot(1, 'HEBRA');
  Object.assign(MD.meta, { started: true, won: true, lore: Object.keys(MD.NOTES) });
  MD.state.saveNow();
}
const at = (dbg, c, r) => { dbg.player.x = c * T + 8; dbg.player.y = r * T + 12; };

test('empezar crea un intento nuevo en la torre; retomar vuelve a su sala y posición', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  MD.escapeScenes.start(false);
  assert.equal(MD.play.mode(), 'escape');
  assert.equal(MD.play.debug().run.roomId, 'torre');
  const E = MD.play.escape();
  E.setPos('observatorio', 100, 120);
  MD.meta.escapeRun = E.snapshot();
  MD.escapeScenes.start(true);
  const dbg = MD.play.debug();
  assert.equal(dbg.run.roomId, 'observatorio');
  assert.equal(dbg.player.x, 100);
  assert.equal(dbg.player.y, 120);
  assert.equal(MD.scenes.current(), 'play', 'retomar no repite la intro');
});

test('la acción junto a un objeto lo usa; lejos, no hace nada', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  MD.escapeScenes.start(false);
  MD.sceneKit.go('play');
  const dbg = MD.play.debug();
  at(dbg, 3, 12);
  MD.escapeScenes.act();
  assert.equal(MD.play.escape().has('aguja'), false);
  assert.equal(MD.play.hasDialog(), false);
  at(dbg, 10, 5);
  MD.escapeScenes.act();
  assert.equal(MD.play.escape().has('aguja'), true);
  assert.equal(MD.play.hasDialog(), true);
  assert.ok(MD.meta.escapeRun.items.includes('aguja'), 'coger algo guarda el intento');
});

test('la puerta cosida dice por qué; con la aguja se corta y se pasa, y cambiar de sala guarda', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  MD.escapeScenes.start(false);
  MD.sceneKit.go('play');
  const dbg = MD.play.debug();
  const door = Object.values(dbg.room.doors).find(d => d.to === 'observatorio');
  const push = () => { at(dbg, door.cells[0].c, 2); game.setInput({ y: -1 }); game.tick(60); game.setInput({}); };
  push();
  assert.equal(MD.play.debug().run.roomId, 'torre');
  assert.equal(MD.play.escape().thread('torre', 'observatorio'), 'fina');
  at(dbg, 10, 5);
  MD.escapeScenes.act();
  MD.play.closeDialog();
  push();
  game.tick(30);
  assert.equal(MD.play.debug().run.roomId, 'observatorio');
  assert.equal(MD.meta.escapeRun.room, 'observatorio');
});

test('el modo no toca monedas, engranajes, mejoras, historia ni fantasma (H5)', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  Object.assign(MD.meta, { coins: 1234, gears: 5, upgrades: { robot: 3, fregona: 4 } });
  MD.state.setGhost({ time: 99, frames: [[0, 1, 2, 1, 1]] });
  const keep = () => JSON.stringify([MD.meta.coins, MD.meta.gears, MD.meta.upgrades, MD.meta.stats.history, MD.meta.trial, MD.state.ghost()]);
  const before = keep();
  MD.escapeScenes.start(false);
  MD.sceneKit.go('play');
  const dbg = MD.play.debug();
  at(dbg, 10, 5);
  MD.escapeScenes.act();
  MD.play.closeDialog();
  for (let i = 0; i < 10; i++) { game.setInput({ x: Math.cos(i), y: Math.sin(i) }); game.tick(100); }
  assert.equal(keep(), before);
});

// ---- E07 · Acto II: espejo, capullo y montaplatos, moviéndose de verdad ----
const { solve } = require('../tools/check-escape.js');
function solutionUntil(MD, lastId) {
  const path = solve(MD.ESCAPE).path;
  const i = path.findIndex(a => a.obj === lastId);
  return path.slice(0, i + 1);
}
function applyPath(E, MD, path) {
  for (const a of path) {
    if (a.door) { E.door(a.door[0], a.door[1]); continue; }
    const r = E.interact(a.obj);
    if (r.open) E.answer(a.obj, E.codes[MD.ESCAPE.objects.find(o => o.id === a.obj).code]);
  }
}
function walk(game, x, y, frames = 60) { game.setInput({ x, y }); game.tick(frames); game.setInput({}); game.tick(20); }

test('Acto II: por el espejo al dormitorio, el capullo no deja bajar y el montaplatos lleva a la cocina', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  MD.escapeScenes.start(false);
  MD.sceneKit.go('play');
  const E = MD.play.escape();
  applyPath(E, MD, solutionUntil(MD, 'espejo_atico'));
  assert.equal(E.flag('espejo'), true);
  // Desván: hacia el oeste, por la escalera del espejo
  MD.play.debug().warp('desvan');
  let dbg = MD.play.debug();
  at(dbg, 2, 4);
  walk(game, -1, 0);
  assert.equal(MD.play.debug().run.roomId, 'dormitorio');
  // Solución del Acto II (sin el montaplatos)
  applyPath(E, MD, solutionUntil(MD, 'montaplatos').filter(a => !solutionUntil(MD, 'espejo_atico').includes(a)));
  assert.equal(E.flag('montaplatos'), true);
  // Galería: el capullo tapa la escalera de servicio (oeste)
  MD.play.debug().warp('galeria');
  dbg = MD.play.debug();
  at(dbg, 2, 4);
  walk(game, -1, 0);
  assert.equal(MD.play.debug().run.roomId, 'galeria', 'el capullo no deja bajar');
  // Montaplatos (fila 1, columna de la M): sube y baja a la cocina
  const lift = dbg.room.liftCell;
  at(dbg, lift.c, 2);
  walk(game, 0, -1, 90);
  assert.equal(MD.play.debug().run.roomId, 'cocina');
});

test('el montaplatos sin manivela o sin llave dice qué falta', () => {
  const game = createGame({ scenes: true });
  const { MD } = game;
  hundred(game);
  MD.escapeScenes.start(false);
  const E = MD.play.escape();
  const r = E.interact('montaplatos');
  assert.match(r.say, /manivela/);
  assert.equal(E.passage('galeria', 'lift').open, false);
  assert.equal(E.passage('cocina', 'lift').open, false);
  assert.equal(E.passage('galeria', 'down').open, false);
  assert.equal(E.passage('biblioteca', 'up').open, false);
});
