'use strict';
// Motor de «La última hebra» (spec 004) con unos datos de juguete: 3 salas, candado, secuencia y puertas.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game.js');

const { MD } = createGame();
const plain = v => JSON.parse(JSON.stringify(v));

const TOY = {
  rooms: ['a', 'b', 'c'],
  start: { room: 'a', c: 2, r: 2, items: ['moneda'] },
  items: { moneda: { name: 'Moneda' }, aguja: { name: 'Aguja' }, tijeras: { name: 'Tijeras' }, llave: { name: 'Llave' }, caja: { name: 'Caja' } },
  codes: {
    num: { kind: 'digits', len: 4 },
    hora: { kind: 'time' },
    orden: { kind: 'order', of: ['ANA', 'BEA', 'CAR', 'DAN', 'EVA'], len: 3 },
    vals: { kind: 'notes', of: ['DO', 'RE', 'MI', 'FA', 'SOL', 'LA', 'SI'], len: 6 },
  },
  threads: {
    fina: { tools: ['aguja', 'tijeras'], say: 'HILO FINO', cut: 'CORTAS EL HILO' },
    nudo: { tools: ['tijeras'], say: 'UN NUDO', cut: 'CORTAS EL NUDO' },
    plata: { flag: 'salida', say: 'HILO DE PLATA', cut: 'SE AFLOJA' },
    capullo: { never: true, say: 'CAPULLO' },
  },
  doors: [{ a: 'a', b: 'b', thread: 'fina' }, { a: 'b', b: 'c', thread: 'nudo' }],
  passages: { 'a:down': { flags: ['espejo'], say: 'CRISTAL DURO' }, 'c:up': { never: true, say: 'CAPULLO' } },
  objects: [
    { id: 'nido', room: 'a', c: 1, r: 1, kind: 'take', text: 'UNA AGUJA', gives: { items: ['aguja'] } },
    { id: 'pista', room: 'a', c: 3, r: 1, kind: 'examine', text: 'NÚMERO {num}, SEGUNDA CIFRA {num.2}, HORA {hora}', gives: { clue: 'num', memory: 'm1' } },
    { id: 'baul', room: 'b', c: 1, r: 1, kind: 'lock', code: 'num', prompt: 'BAÚL', text: 'SE ABRE', gives: { items: ['tijeras'] } },
    { id: 'piano', room: 'b', c: 2, r: 1, kind: 'sequence', code: 'vals', prompt: 'PIANO', text: 'SUENA', gives: { items: ['llave'] } },
    { id: 'puerta', room: 'c', c: 1, r: 1, kind: 'use', needs: { items: ['llave'] }, consumes: ['llave'], text: 'ABIERTA', locked: 'CERRADA', after: 'YA ABIERTA', gives: { flags: ['espejo'] } },
    { id: 'salida', room: 'c', c: 2, r: 1, kind: 'exit', blocked: { espejo: 'FALTA EL ESPEJO' }, needs: { items: ['moneda'] }, consumes: ['moneda'], text: 'FIN' },
  ],
  objectives: [
    { id: 'o1', title: 'COGE LA AGUJA', until: ['item:aguja'], hints: ['MIRA EL NIDO', 'EL NIDO DE LA SALA A', 'COGE LA AGUJA DEL NIDO'] },
    { id: 'o2', title: 'ABRE EL BAÚL', until: ['item:tijeras'], hints: ['HAY UN NÚMERO', 'ESTÁ EN LA SALA A', 'EL CÓDIGO ES {num}'] },
  ],
  memories: { m1: { title: 'M1', text: 'RECUERDO' } },
  text: { wrong: 'ESO NO SIRVE AQUÍ', missing: 'FALTA ALGO', badCode: 'NO SE ABRE' },
};

const make = (seed = 7, saved = null) => MD.makeEscape({ seed, data: TOY, saved });

test('coger, examinar y gastar objetos', () => {
  const E = make();
  assert.deepEqual(plain(E.state.items), ['moneda']);
  const r = E.interact('nido');
  assert.deepEqual(plain(r.gained), ['aguja']);
  assert.equal(E.visible('nido'), false, 'lo cogido desaparece');
  assert.equal(E.interact('nido').say, '', 'no se coge dos veces');
  assert.match(E.interact('pista').say, new RegExp(E.codes.num));
  assert.equal(E.state.memories.has('m1'), true);
  assert.equal(E.interact('puerta').say, 'CERRADA', 'sin llave no se abre');
});

test('con un objeto en la mano que no encaja: ESO NO SIRVE AQUÍ, y no se gasta nada', () => {
  const E = make();
  E.interact('nido');
  E.hold('aguja');
  const r = E.interact('puerta');
  assert.equal(r.wrong, true);
  assert.equal(r.say, 'ESO NO SIRVE AQUÍ');
  assert.equal(E.has('aguja'), true);
  assert.match(E.interact('pista').say, /NÚMERO/, 'lo que no pide nada se examina igual');
});

test('candado: mal no abre; bien da la recompensa una vez', () => {
  const E = make();
  const open = E.interact('baul');
  assert.equal(open.open, 'lock');
  const wrong = E.codes.num === '1234' ? '4321' : '1234';
  assert.equal(E.answer('baul', wrong).ok, false);
  assert.equal(E.has('tijeras'), false);
  const ok = E.answer('baul', E.codes.num);
  assert.equal(ok.ok, true);
  assert.equal(E.has('tijeras'), true);
  assert.equal(E.answer('baul', E.codes.num).ok, false, 'no da dos veces');
  assert.equal(E.interact('baul').say, 'SE ABRE');
});

test('secuencia: el prefijo se comprueba y la buena da la llave', () => {
  const E = make();
  assert.equal(E.interact('piano').open, 'sequence');
  const seq = E.codes.vals;
  assert.equal(E.prefixOk('piano', seq.slice(0, 3)), true);
  const bad = seq.slice(0, 2).concat(seq[2] === 'DO' ? 'RE' : 'DO');
  assert.equal(E.prefixOk('piano', bad), false);
  assert.equal(E.answer('piano', bad).ok, false);
  assert.equal(E.answer('piano', seq).ok, true);
  assert.equal(E.has('llave'), true);
});

test('puertas: fina con aguja, nudo solo con tijeras, y quedan cortadas', () => {
  const E = make();
  assert.equal(E.door('a', 'b').open, false);
  assert.equal(E.thread('a', 'b'), 'fina');
  E.interact('nido');
  const cut = E.door('b', 'a');
  assert.equal(cut.open, true);
  assert.equal(cut.cut, true);
  assert.equal(E.thread('a', 'b'), null);
  assert.equal(E.door('b', 'c').open, false, 'la aguja no corta nudos');
  E.answer('baul', E.codes.num);
  assert.equal(E.door('b', 'c').open, true);
  assert.equal(E.door('a', 'c').open, true, 'sin puerta definida: abierta');
});

test('pasos: el espejo pide su flag; el capullo nunca', () => {
  const E = make();
  assert.equal(E.passage('a', 'down').open, false);
  assert.equal(E.passage('c', 'up').open, false);
  E.interact('nido'); E.answer('baul', E.codes.num); E.answer('piano', E.codes.vals);
  E.interact('puerta');
  assert.equal(E.passage('a', 'down').open, true);
  assert.equal(E.passage('c', 'up').open, false);
  assert.equal(E.passage('b', 'up').open, true, 'sin paso definido: libre');
});

test('salida: dice qué falta y termina con todo', () => {
  const E = make();
  assert.equal(E.interact('salida').say, 'FALTA EL ESPEJO');
  E.interact('nido'); E.answer('baul', E.codes.num); E.answer('piano', E.codes.vals); E.interact('puerta');
  const end = E.interact('salida');
  assert.equal(end.done, true);
  assert.equal(E.state.done, true);
  E.tick(10);
  assert.equal(E.state.t, 0, 'terminado, el tiempo no corre');
});

test('códigos: misma semilla, mismos códigos; con reglas; plantillas rellenas', () => {
  assert.equal(JSON.stringify(make(5).codes), JSON.stringify(make(5).codes));
  const seen = new Set();
  for (let s = 1; s <= 100; s++) {
    const c = make(s).codes;
    seen.add(c.num);
    assert.match(c.num, /^\d{4}$/);
    assert.ok(!/^(\d)\1\1\1$/.test(c.num), `cuatro iguales: ${c.num}`);
    assert.match(c.hora, /^([1-9]|1[0-2]):[0-5][05]$/);
    assert.equal(new Set(c.orden).size, 3);
    for (let i = 2; i < c.vals.length; i++) assert.ok(!(c.vals[i] === c.vals[i - 1] && c.vals[i] === c.vals[i - 2]), 'tres notas iguales');
    const say = make(s).interact('pista').say;
    assert.doesNotMatch(say, /\{/);
    assert.ok(say.includes(`SEGUNDA CIFRA ${c.num[1]}`));
  }
  assert.ok(seen.size >= 90, `códigos distintos: ${seen.size}`);
});

test('ayudas: 3 por objetivo, +120 s, la 3.ª con la solución; la 4.ª no suma', () => {
  const E = make();
  assert.equal(E.objective().id, 'o1');
  const a = E.hint(), b = E.hint(), c = E.hint(), d = E.hint();
  assert.equal(a.penalty, 120);
  assert.equal(b.penalty, 120);
  assert.equal(c.say, 'COGE LA AGUJA DEL NIDO');
  assert.equal(d.penalty, 0);
  assert.equal(E.hintsUsed(), 3);
  E.interact('nido');
  assert.equal(E.objective().id, 'o2');
  E.hint(); E.hint();
  assert.equal(E.hint().say, `EL CÓDIGO ES ${E.codes.num}`);
  E.tick(30);
  assert.equal(E.score(), 30 + 6 * 120);
});

test('guardar y volver: mismo estado; un guardado roto empieza de cero', () => {
  const E = make(99);
  E.interact('nido'); E.interact('pista'); E.hint(); E.tick(12.34); E.hold('aguja');
  E.setPos('b', 40, 50);
  const snap = plain(E.snapshot());
  const F = make(1, snap);
  assert.equal(F.restored, true);
  assert.equal(JSON.stringify(F.codes), JSON.stringify(E.codes), 'la semilla viaja en el guardado');
  assert.equal(JSON.stringify(plain(F.snapshot())), JSON.stringify(snap));
  for (const broken of [null, 'x', { seed: 'no' }, { seed: 1, room: 'nada' }]) {
    const G = make(3, broken);
    assert.equal(G.restored, false);
    assert.equal(G.state.room, 'a');
  }
  const H = make(3, { ...snap, items: ['aguja', 'inventado'], solved: ['nido', 'fantasma'] });
  assert.deepEqual(plain(H.state.items), ['aguja']);
  assert.deepEqual([...H.state.solved], ['nido']);
});

test('ninguna función lanza con ids que no existen', () => {
  const E = make();
  assert.doesNotThrow(() => {
    E.interact('no'); E.answer('no', '1'); E.answer('nido', '1'); E.door('x', 'y'); E.passage('x', 'y');
    E.hold('no'); E.prefixOk('no', []); E.at('no'); E.setPos('no', 1, 2); E.tick(NaN); E.tick(-5);
  });
  assert.equal(E.state.t, 0);
});
