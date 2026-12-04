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
