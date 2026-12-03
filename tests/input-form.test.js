'use strict';
// input.js con un formulario HTML: escribir en un campo no mueve al personaje ni navega los menús.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const noop = () => {};

function loadInput() {
  const listeners = {};
  const state = { formOpen: false };
  const ctx = {
    MD: {
      W: 320,
      H: 180,
      audio: { init: noop },
      gfx: { canvas: { addEventListener: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 180 }) } },
      form: { isOpen: () => state.formOpen },
    },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    document: { getElementById: () => null },
    matchMedia: () => ({ matches: false }),
    navigator: {},
    console,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/input.js'), 'utf8'), ctx, { filename: 'src/input.js' });

  const fire = (type, code, target) => {
    const ev = { type, code, target, repeat: false, ctrlKey: false, metaKey: false, altKey: false, prevented: false };
    ev.preventDefault = () => { ev.prevented = true; };
    for (const fn of listeners[type] || []) fn(ev);
    return ev;
  };
  return { input: ctx.MD.input, state, fire };
}

const field = { tagName: 'INPUT' };
const page = { tagName: 'BODY' };

test('teclas dentro de un campo de texto no van al juego', () => {
  const { input, fire } = loadInput();
  for (const code of ['KeyW', 'Space', 'Enter']) {
    const ev = fire('keydown', code, field);
    assert.equal(ev.prevented, false, `${code} debe llegar al campo`);
  }
  assert.equal(input.drain().length, 0, 'nada en la cola');
  assert.equal(input.held('up'), false);
  assert.deepEqual({ ...input.axis() }, { x: 0, y: 0 });
});

test('fuera de un campo, las teclas sí van al juego', () => {
  const { input, fire } = loadInput();
  for (const code of ['KeyW', 'Space', 'Enter']) {
    const ev = fire('keydown', code, page);
    assert.equal(ev.prevented, true, `${code} se captura`);
  }
  assert.deepEqual(Array.from(input.drain(), e => e.action), ['up', 'action', 'confirm']);
  assert.equal(input.held('up'), true);
});

test('con el formulario abierto, axis es 0 y held falso', () => {
  const { input, state, fire } = loadInput();
  fire('keydown', 'KeyD', page);
  fire('keydown', 'Space', page);
  input.drain();
  state.formOpen = true;
  assert.deepEqual({ ...input.axis() }, { x: 0, y: 0 });
  assert.equal(input.held('action'), false);
  const ev = fire('keydown', 'KeyS', page);
  assert.equal(ev.prevented, false, 'el diálogo recibe la tecla');
  assert.equal(input.drain().length, 0);
  state.formOpen = false;
  assert.equal(input.axis().x, 1, 'al cerrar, lo que sigue pulsado vuelve a contar');
});
