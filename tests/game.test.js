'use strict';
// Pruebas de la lógica del juego sin navegador (carga los scripts en un contexto vm).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game.js');

const totalStains = rooms => Object.values(rooms).reduce((n, rs) => n + rs.stains.length, 0);

test('la mansión inicial es determinista', () => {
  const a = createGame();
  a.MD.play.newRun('normal');
  const roomsA = JSON.stringify(a.MD.play.debug().run.rooms);

  const b = createGame();
  b.MD.play.newRun('normal');
  const runB = b.MD.play.debug().run;

  assert.equal(JSON.stringify(runB.rooms), roomsA);
  assert.equal(totalStains(runB.rooms), 1156);
});

test('fregar paga', () => {
  const game = createGame();
  const { MD } = game;
  MD.meta.clockLevel = 11;
  MD.play.newRun('normal');
  for (let i = 0; i < 3600 / 40; i++) {
    const a = i * 2.4;
    game.setInput({ x: Math.cos(a), y: Math.sin(a), action: true });
    game.tick(40);
  }
  const run = MD.play.debug().run;
  assert.ok(run.cleaned > 0, 'debería haber fregado alguna mancha');
  assert.equal(MD.meta.coins, run.earned);
});

test('sanitize es idempotente', () => {
  const { MD } = createGame();
  for (const input of [MD.meta, {}]) {
    const once = MD.state.sanitize(input);
    const twice = MD.state.sanitize(once);
    assert.deepEqual(twice, once);
  }
});
