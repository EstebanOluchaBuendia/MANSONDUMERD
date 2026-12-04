'use strict';
// Pantallas de La última hebra (spec 004): candado, secuencia, mochila, cuaderno e intro.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game.js');

function setup() {
  const game = createGame({ scenes: true });
  const { MD } = game;
  MD.state.newSlot(1, 'HEBRA');
  Object.assign(MD.meta, { started: true, won: true, lore: Object.keys(MD.NOTES) });
  MD.state.saveNow();
  MD.escapeScenes.start(false);
  const E = MD.escapeScenes.engine();
  const key = (...actions) => actions.forEach(a => MD.scenes.handle([{ type: 'key', action: a }]));
  const open = id => { const res = E.interact(id); assert.ok(res.open, `${id} abre su pantalla`); MD.sceneKit.go(res.open === 'lock' ? 'escLock' : 'escSeq', { obj: MD.ESCAPE.objects.find(o => o.id === id), res }); };
  return { game, MD, E, key, open };
}

test('candado de cifras: flechas cambian rueda y valor; la buena abre sola; Escape no cambia nada', () => {
  const { MD, E, key, open } = setup();
  open('baul');
  key('back');
  assert.equal(MD.scenes.current(), 'play');
  assert.equal(E.has('placa'), false);
  open('baul');
  const code = E.codes.estrellas;
  [...code].forEach((d, i) => {
    if (i) key('right');
    for (let k = 0; k < Number(d); k++) key('up');
  });
  assert.equal(MD.scenes.current(), 'play', 'vuelve al juego');
  assert.equal(E.has('placa'), true);
  assert.equal(MD.play.hasDialog(), true, 'cuenta qué hay dentro');
});

test('candado de hora (reloj de cuco): horas 1–12 y minutos de 5 en 5', () => {
  const { E, key, open } = setup();
  open('cuco');
  const [h, m] = E.codes.cuco.split(':').map(Number);
  for (let k = 0; k < h - 1; k++) key('up');
  key('right');
  for (let k = 0; k < m / 5; k++) key('up');
  assert.equal(E.has('tijeras'), true);
});

test('secuencia: un error vuelve a empezar; la buena da la recompensa', () => {
  const { MD, E, open } = setup();
  open('mesa');
  const seq = MD.sceneKit.SC.escSeq;
  const code = E.codes.comensales;
  const wrong = seq.options.findIndex(o => o !== code[0]);
  seq.press(wrong);
  assert.equal(seq.list.length, 0);
  assert.equal(E.has('partitura'), false);
  for (const name of code) seq.press(seq.options.indexOf(name));
  assert.equal(E.has('partitura'), true);
  assert.equal(MD.scenes.current(), 'play');
});

test('mochila: lo que llevas en la mano se usa donde encaja y no donde no', () => {
  const { MD, E, key } = setup();
  E.interact('nido');
  E.interact('alpiste');
  MD.sceneKit.go('play');
  key('inventory');
  assert.equal(MD.scenes.current(), 'escInv');
  const inv = MD.sceneKit.SC.escInv;
  inv.sel = E.state.items.indexOf('aguja');
  key('action');
  assert.equal(E.state.held, 'aguja');
  assert.equal(E.interact('paloma').wrong, true);
  assert.equal(E.has('alpiste'), true, 'no se gasta nada');
  E.hold('alpiste');
  assert.deepEqual(JSON.parse(JSON.stringify(E.interact('paloma').gained)), ['llave_mayordomo']);
});

test('cuaderno: objetivo y ayudas; cada una +2 min y la 3.ª da la solución', () => {
  const { MD, E, key } = setup();
  E.interact('nido');
  E.door('torre', 'observatorio');
  MD.sceneKit.go('escBook');
  assert.equal(E.objective().id, 'paloma');
  key('action', 'action', 'action');
  assert.equal(E.hintsUsed(), 3);
  assert.match(E.objective().seen[2], /alpiste/);
  key('action');
  assert.equal(E.hintsUsed(), 3, 'no hay cuarta');
  assert.equal(MD.meta.escapeRun.hints.paloma, 3, 'las ayudas se guardan');
  key('right');
  assert.equal(MD.sceneKit.SC.escBook.tab, 1);
  key('back');
  assert.equal(MD.scenes.current(), 'play');
});

test('intro: cinco tarjetas y se puede saltar', () => {
  const { MD, key } = setup();
  assert.equal(MD.scenes.current(), 'escIntro');
  for (let i = 0; i < 5; i++) key('action', 'action');
  assert.equal(MD.scenes.current(), 'play');
  MD.escapeScenes.start(false);
  key('back');
  assert.equal(MD.scenes.current(), 'play');
});
