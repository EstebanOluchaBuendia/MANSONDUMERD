'use strict';
// La última hebra (spec 004): desbloqueo, guardado del intento en la ranura y entrada en el título.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, memoryStorage } = require('./helpers/game.js');

const plain = v => JSON.parse(JSON.stringify(v));
const lore = MD => Object.keys(MD.NOTES);

test('se desbloquea con el 100 %: ganar con las 12 notas', () => {
  const { MD } = createGame();
  assert.equal(MD.escapeUnlocked({ won: false, lore: lore(MD) }), false);
  assert.equal(MD.escapeUnlocked({ won: true, lore: lore(MD).slice(0, 11) }), false);
  assert.equal(MD.escapeUnlocked({ won: true, lore: lore(MD) }), true);
  assert.equal(MD.escapeUnlocked(null), false);
});

test('saneado: valores iniciales, lo válido se queda, lo desconocido se va, lo roto es null', () => {
  const { MD } = createGame();
  const fresh = MD.sanitizeMeta({});
  assert.deepEqual(plain(fresh.escape), { seen: false, runs: 0, done: false, best: null, bestHints: 0, memories: [] });
  assert.equal(fresh.escapeRun, null);

  const E = MD.makeEscape({ seed: 42 });
  E.interact('nido'); E.interact('cuaderno'); E.hint(); E.tick(30); E.setPos('torre', 100, 120);
  const run = plain(E.snapshot());
  const m = MD.sanitizeMeta({ escape: { seen: true, runs: 2, done: true, best: 1234.5, bestHints: 3, memories: ['m1', 'mx'] }, escapeRun: run });
  assert.deepEqual(plain(m.escape), { seen: true, runs: 2, done: true, best: 1234.5, bestHints: 3, memories: ['m1'] });
  assert.equal(m.escapeRun.seed, run.seed);
  assert.deepEqual(plain(m.escapeRun.items), run.items);
  assert.deepEqual(plain(m.escapeRun.solved), run.solved);

  const odd = MD.sanitizeMeta({ escapeRun: { ...run, items: ['aguja', 'inventado'], solved: ['nido', 'nada'], memories: ['m9'] } });
  assert.deepEqual(plain(odd.escapeRun.items), ['aguja']);
  assert.deepEqual(plain(odd.escapeRun.solved), ['nido']);
  assert.deepEqual(plain(odd.escapeRun.memories), []);
  for (const broken of ['x', 5, [], { seed: 1, room: 'luna' }, { room: 'torre' }]) assert.equal(MD.sanitizeMeta({ escapeRun: broken }).escapeRun, null);
});

test('el intento viaja en la ranura: guardar y reabrir deja lo mismo', () => {
  const storage = memoryStorage();
  const a = createGame({ storage });
  a.MD.state.newSlot(1, 'HEBRA');
  const E = a.MD.makeEscape({ seed: 7 });
  E.interact('nido'); E.tick(12); E.setPos('observatorio', 50, 60);
  a.MD.meta.escapeRun = E.snapshot();
  a.MD.state.saveNow();
  const b = createGame({ storage });
  assert.deepEqual(plain(b.MD.meta.escapeRun), plain(a.MD.meta.escapeRun));
  const F = b.MD.makeEscape({ saved: b.MD.meta.escapeRun });
  assert.equal(F.restored, true);
  assert.equal(F.state.room, 'observatorio');
  assert.equal(F.has('aguja'), true);
});

function titleGame(patch) {
  const game = createGame({ scenes: true });
  const { MD } = game;
  MD.state.newSlot(1, 'P');
  Object.assign(MD.meta, { started: true }, patch(MD));
  MD.state.saveNow();
  MD.sceneKit.go('title');
  return game;
}
const labels = MD => MD.sceneKit.SC.title.items().map(i => i.label);

test('título: sin el 100 % no hay entrada; con él, sí, y avisa una vez', () => {
  const a = titleGame(MD => ({ won: true, lore: lore(MD).slice(0, 11) }));
  assert.equal(labels(a.MD).includes('LA ÚLTIMA HEBRA'), false);
  assert.equal(a.MD.sceneKit.SC.title.escNew, false);

  const b = titleGame(MD => ({ won: true, lore: lore(MD) }));
  assert.equal(labels(b.MD).includes('LA ÚLTIMA HEBRA'), true);
  assert.equal(b.MD.sceneKit.SC.title.escNew, true);
  assert.equal(b.MD.meta.escape.seen, true);
  b.MD.sceneKit.go('title');
  assert.equal(b.MD.sceneKit.SC.title.escNew, false, 'el aviso sale una vez');
});

test('título: sin intento empieza con la intro; con intento, CONTINUAR o EMPEZAR DE NUEVO (con NO elegido)', () => {
  const game = titleGame(MD => ({ won: true, lore: lore(MD) }));
  const { MD } = game;
  const pick = label => MD.sceneKit.SC.title.items().find(i => i.label === label).fn();
  pick('LA ÚLTIMA HEBRA');
  assert.equal(MD.scenes.current(), 'escIntro');
  assert.equal(MD.play.mode(), 'escape');
  assert.ok(MD.meta.escapeRun, 'el intento se guarda al empezar');
  const seed = MD.meta.escapeRun.seed;

  MD.sceneKit.go('title');
  pick('LA ÚLTIMA HEBRA');
  assert.equal(MD.scenes.current(), 'escMenu');
  const menu = MD.sceneKit.SC.escMenu;
  assert.deepEqual(plain(menu.items().map(i => i.label)), ['CONTINUAR', 'EMPEZAR DE NUEVO', 'VOLVER']);
  menu.items()[1].fn();
  assert.equal(menu.sel, 0);
  assert.equal(menu.items()[0].label, 'NO, VOLVER', 'NO preseleccionado');
  menu.items()[0].fn();
  assert.equal(MD.meta.escapeRun.seed, seed, 'decir que no no toca nada');
  menu.items()[0].fn(); // CONTINUAR
  assert.equal(MD.scenes.current(), 'play');
  assert.equal(MD.meta.escapeRun.seed, seed);
});
