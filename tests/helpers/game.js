'use strict';
// Carga la lógica del juego en un contexto vm, sin navegador, sin dibujo y sin sonido.
// createGame({ storage, files }) -> { MD, storage, setInput({ x, y, action }), tick(n) }
//   storage: almacén compartido (memoryStorage) para simular varias pestañas o recargas
//   files:   { 'src/state.js': 'código' } sustituye el contenido de un script
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const STEP = 1 / 60;

const noop = () => {};
// Objeto comodín: cualquier propiedad o llamada devuelve otro comodín; como número vale 0
const proxy = () => new Proxy(noop, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : proxy()),
  apply: () => proxy(),
  set: () => true,
});

function memoryStorage() {
  const data = new Map();
  return {
    getItem: k => (data.has(String(k)) ? data.get(String(k)) : null),
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: k => { data.delete(String(k)); },
    clear: () => { data.clear(); },
    key: i => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
}

// scenes: true carga también scenes.js (MD.scenes, MD.sceneKit) con dibujo y sonido de mentira
function createGame({ storage = memoryStorage(), files = {}, scenes = false } = {}) {
  const input = { x: 0, y: 0, action: false };
  const ctx = {
    localStorage: storage,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    addEventListener: noop,
    removeEventListener: noop,
    document: { getElementById: () => null, addEventListener: noop, hidden: false },
    console,
    crypto: globalThis.crypto,
    performance,
    setTimeout,
    clearTimeout,
  };
  ctx.window = ctx;
  vm.createContext(ctx);

  const load = file => {
    const code = files[file] ?? fs.readFileSync(path.join(ROOT, file), 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  };

  load('src/core.js');
  ctx.MD = ctx.window.MD;
  const MD = ctx.MD;
  load('src/data.js');
  load('src/escape-data.js');
  load('src/config.js');
  MD.gfx = proxy();
  MD.audio = proxy();
  MD.font = proxy();
  MD.scenes = proxy();
  MD.input = {
    axis: () => ({ x: input.x, y: input.y }),
    held: name => (name === 'action' ? input.action : false),
    clear: noop,
  };
  for (const file of ['src/meta.js', 'src/escape.js', 'src/saves.js', 'src/sync.js', 'src/state.js', 'src/creatures.js', 'src/play.js']) load(file);
  if (scenes) { load('src/scenes.js'); load('src/scenes-escape.js'); }

  return {
    MD,
    storage,
    setInput({ x = 0, y = 0, action = false } = {}) { Object.assign(input, { x, y, action }); },
    tick(n = 1) { for (let i = 0; i < n; i++) MD.play.update(STEP); },
  };
}

module.exports = { createGame, memoryStorage };
