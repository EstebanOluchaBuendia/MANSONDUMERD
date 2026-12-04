'use strict';
// Datos de «La última hebra» y su validador (tools/check-escape.js): los datos reales pasan,
// y cada regla salta con un dato roto a propósito.
const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../tools/check-escape.js');
const MD = global.MD;

const clone = () => JSON.parse(JSON.stringify(MD.ESCAPE, (k, v) => v));
const run = D => check(D, 3).errors.join('\n');

test('los datos reales pasan el validador', () => {
  const r = check(MD.ESCAPE, 20);
  assert.deepEqual(r.errors, []);
  assert.ok(r.path.length >= 20, 'la solución recorre los tres actos');
  const ids = r.path.filter(a => a.obj).map(a => a.obj);
  for (const id of ['nido', 'paloma', 'escritorio', 'valvula', 'espejo_atico', 'cuco', 'montaplatos', 'mesa', 'piano', 'estanteria', 'gran_reloj', 'retrato_leonor', 'puerta']) {
    assert.ok(ids.includes(id), `la solución pasa por ${id}`);
  }
});

test('salas con 6 objetos como mucho, y 6 memorias', () => {
  const per = {};
  for (const o of MD.ESCAPE.objects) per[o.room] = (per[o.room] || 0) + 1;
  for (const [room, n] of Object.entries(per)) assert.ok(n <= 6, `${room}: ${n}`);
  assert.equal(Object.keys(MD.ESCAPE.memories).length, 6);
  const withMemory = MD.ESCAPE.objects.filter(o => o.gives && o.gives.memory).length;
  assert.equal(withMemory, 6);
});

test('detecta un bloqueo: gastar la aguja antes de tiempo', () => {
  const D = clone();
  D.objects.find(o => o.id === 'paloma').consumes = ['alpiste', 'aguja'];
  D.objects.find(o => o.id === 'paloma').needs = { items: ['alpiste', 'aguja'] };
  assert.match(run(D), /bloqueos|no se puede terminar/);
});

test('detecta un código sin pista', () => {
  const D = clone();
  delete D.objects.find(o => o.id === 'telescopio').gives;
  assert.match(run(D), /ninguna pista lo da/);
});

test('detecta un objeto inalcanzable o mal colocado', () => {
  const D = clone();
  D.objects.find(o => o.id === 'maniqui').c = 99;
  assert.match(run(D), /fuera del mapa/);
  const E = clone();
  E.objects.find(o => o.id === 'maniqui').room = 'comedor';
  E.objects.find(o => o.id === 'maniqui').c = 10;
  E.objects.find(o => o.id === 'maniqui').r = 5;
  assert.match(run(E), /no se puede llegar/);
});

test('detecta una puerta que no existe y un texto que no cabe', () => {
  const D = clone();
  D.doors.push({ a: 'torre', b: 'cocina', thread: 'fina' });
  assert.match(run(D), /no existe en el mapa/);
  const E = clone();
  E.objects.find(o => o.id === 'maniqui').text = 'Muy largo. '.repeat(60);
  assert.match(run(E), /líneas/);
  const F = clone();
  F.objects.find(o => o.id === 'maniqui').text = 'Un código {inventado}.';
  assert.match(run(F), /plantilla sin rellenar/);
});

test('detecta una mochila de más de 8 objetos', () => {
  const D = clone();
  D.start.items = ['doblon', 'alpiste', 'placa', 'foto', 'manivela', 'partitura', 'pendulo', 'llave_paso'];
  assert.match(run(D), /mochila llega a/);
});
