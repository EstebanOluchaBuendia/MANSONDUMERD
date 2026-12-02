'use strict';
// Guardar ahora, estado del guardado y continuar un bucle que se cerró a medias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, memoryStorage } = require('./helpers/game.js');

// localStorage que se puede llenar a voluntad
function fullableStorage() {
  const s = memoryStorage();
  let full = false;
  return {
    getItem: k => s.getItem(k),
    removeItem: k => s.removeItem(k),
    key: i => s.key(i),
    get length() { return s.length; },
    setItem(k, v) {
      if (full) { const e = new Error('lleno'); e.name = 'QuotaExceededError'; throw e; }
      s.setItem(k, v);
    },
    fill(on) { full = on; },
  };
}

test('saveNow devuelve true solo si la escritura se confirmó', () => {
  const storage = fullableStorage();
  const { MD } = createGame({ storage });
  assert.equal(MD.state.saveNow(), false, 'sin ranura abierta no hay nada que guardar');
  assert.equal(MD.state.newSlot(1, 'PRUEBA'), true);

  MD.meta.coins = 5;
  assert.equal(MD.state.saveNow(), true);
  assert.equal(MD.state.status(), 'local');
  assert.equal(JSON.parse(storage.getItem('md3:slot:guest:1')).meta.coins, 5);

  storage.fill(true);
  MD.meta.coins = 6;
  assert.equal(MD.state.saveNow(), false, 'con la cuota llena no se confirma');
  assert.equal(MD.state.status(), 'error');
  assert.equal(MD.state.status(1), 'error');

  storage.fill(false);
  assert.equal(MD.state.saveNow(), true, 'al haber sitio vuelve a guardar');
  assert.equal(MD.state.status(), 'local');
  assert.equal(JSON.parse(storage.getItem('md3:slot:guest:1')).meta.coins, 6);
});

test('cerrar a mitad de bucle: al volver, tienda con lo cobrado y el bucle en la historia una vez', () => {
  const storage = memoryStorage();
  const a = createGame({ storage });
  a.MD.state.newSlot(1, 'A MEDIAS');
  a.MD.meta.started = true;
  a.MD.play.newRun('normal');
  assert.equal(a.MD.meta.inRun, true);
  a.MD.meta.coins = 50;
  a.MD.play.saveProgress();
  const before = a.MD.meta.stats.history.length;

  // Recarga: otra instancia con el mismo almacenamiento
  const b = createGame({ storage, scenes: true });
  assert.equal(b.MD.state.active(), 1);
  assert.equal(b.MD.meta.inRun, true);
  b.MD.sceneKit.continueGame();
  assert.equal(b.MD.scenes.current(), 'shop');
  assert.equal(b.MD.meta.coins, 50);
  assert.equal(b.MD.meta.inRun, false);
  assert.equal(b.MD.meta.stats.history.length, before + 1);

  // Otra recarga: el bucle no se añade dos veces
  const c = createGame({ storage, scenes: true });
  c.MD.sceneKit.continueGame();
  assert.equal(c.MD.meta.coins, 50);
  assert.equal(c.MD.meta.stats.history.length, before + 1);
});
