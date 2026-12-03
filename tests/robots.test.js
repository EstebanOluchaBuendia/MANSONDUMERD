'use strict';
// Robots por dificultad de mancha (spec 003).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game.js');

const TYPES = ['polvo', 'barro', 'cera', 'hollin', 'tela', 'sangre', 'seca', 'restos'];
const effects = (MD, levels) => MD.effects(id => levels[id] || 0);
const cleanable = fx => TYPES.filter(t => fx.robotCan(t));

test('cada nivel de robot friega hasta su dificultad', () => {
  const { MD } = createGame();
  assert.deepEqual(cleanable(effects(MD, {})), []);
  assert.deepEqual(cleanable(effects(MD, { robot: 1 })), ['polvo', 'barro']);
  assert.deepEqual(cleanable(effects(MD, { robot: 2 })), ['polvo', 'barro']);
  assert.deepEqual(cleanable(effects(MD, { robot: 3 })), ['polvo', 'barro', 'cera', 'hollin']);
  assert.deepEqual(cleanable(effects(MD, { robot: 4 })), ['polvo', 'barro', 'cera', 'hollin', 'tela']);
  for (const robot of [5, 6]) {
    assert.deepEqual(cleanable(effects(MD, { robot })), ['polvo', 'barro', 'cera', 'hollin', 'tela', 'sangre', 'restos']);
  }
});

test('la Aspiradora da los mismos números que antes', () => {
  const { MD } = createGame();
  // Copia de los valores anteriores a la spec 003 (productos 0 y 2, con y sin aspiradora)
  const before = {
    '0,0': [1, 1, 1, 1, 1, 1, 1, 1],
    '1,0': [0.4, 0.4, 1, 1, 1, 1, 1, 1],
    '0,2': [1, 1, 1, 1, 0.5625, 0.5625, 0.5625, 0.5625],
    '1,2': [0.4, 0.4, 1, 1, 0.5625, 0.5625, 0.5625, 0.5625],
  };
  for (const [key, expected] of Object.entries(before)) {
    const [aspiradora, productos] = key.split(',').map(Number);
    const fx = effects(MD, { aspiradora, productos });
    assert.deepEqual(TYPES.map(t => fx.workMult(t)), expected, key);
  }
});

test('datos de dificultad coherentes', () => {
  const { MD } = createGame();
  for (const t of TYPES) {
    const tier = MD.STAINS[t].tier;
    assert.ok(Number.isInteger(tier) && tier >= 1 && tier <= 5, t);
    assert.equal('robot' in MD.STAINS[t], false, t);
  }
  const robot = MD.UPGRADES.find(u => u.id === 'robot');
  assert.equal(MD.ROBOT_TIERS.length, robot.max + 1);
  assert.equal(MD.TIER_NAMES.length, 6);
});

for (const level of [1, 3]) test(`en el juego, el robot nv ${level} solo friega hasta su dificultad`, () => {
  const game = createGame();
  const { MD } = game;
  MD.meta.upgrades.robot = level;
  MD.meta.clockLevel = 11;
  MD.play.newRun('normal');
  const dbg = MD.play.debug();
  const rs = dbg.run.rooms[dbg.run.roomId];
  // Una mancha de cada tipo en la sala: el robot solo debe tocar las de su dificultad
  rs.stains.slice(0, TYPES.length).forEach((s, i) => { s.type = TYPES[i]; });
  const seen = new Set();
  for (let i = 0; i < 60 * 40; i++) {
    game.tick(1);
    for (const h of dbg.helpers) if (h.target) seen.add(h.target.type);
  }
  assert.ok(seen.size > 0, 'el robot no trabajó');
  for (const t of seen) assert.ok(MD.STAINS[t].tier <= MD.ROBOT_TIERS[level], t);
  if (level === 3) assert.ok(seen.has('cera') || seen.has('hollin'), 'nv 3 debería fregar cera u hollín');
});

// ---- R02 · Útiles de la doncella ----
test('los Útiles: sangre seca y ritmo ×1,5', () => {
  const { MD } = createGame();
  const without = effects(MD, { robot: 5 });
  const withTools = effects(MD, { robot: 5, utiles: 1 });
  assert.equal(without.robotCan('seca'), false);
  assert.equal(withTools.robotCan('seca'), true);
  assert.ok(Math.abs(withTools.robotRate - without.robotRate * 1.5) < 1e-9);
  assert.equal(withTools.miniRate, Math.max(0.3, withTools.robotRate * 0.5));
});

test('la doncella ya no existe; los Útiles ocupan su sitio', () => {
  const { MD } = createGame();
  assert.equal('maidRate' in MD.effects(() => 0), false);
  assert.equal(MD.UPGRADES.some(u => u.id === 'doncella'), false);
  const tools = MD.UPGRADES.find(u => u.id === 'utiles');
  assert.equal(tools.tab, 'ayudantes');
  assert.equal(tools.need, 'tools');
  assert.equal(JSON.stringify(tools.req), JSON.stringify({ robot: 5 }));
  assert.equal(MD.ROOMS.filter(r => r.hasTools).length, 1);
  assert.equal(MD.ROOMS.some(r => 'freesMaid' in r), false);
});

test('maidFreed de una partida vieja pasa a maidTools', () => {
  const { MD } = createGame();
  const m = MD.sanitizeMeta({ maidFreed: true });
  assert.equal(m.maidTools, true);
  assert.equal('maidFreed' in m, false);
  assert.equal(MD.sanitizeMeta({}).maidTools, false);
  assert.equal(MD.sanitizeMeta({ maidTools: true, maidFreed: false }).maidTools, true);
});

test('limpiar el Cuarto de las doncellas deja los Útiles', () => {
  const game = createGame();
  const { MD } = game;
  MD.meta.clockLevel = 11;
  MD.play.newRun('normal');
  const dbg = MD.play.debug();
  const room = MD.ROOMS.find(r => r.hasTools);
  dbg.clearRoom(room.id);
  game.tick(120);
  assert.equal(MD.meta.maidTools, true);
  assert.equal(MD.play.debug().dialog && MD.play.debug().dialog.title, MD.TOOLS_TEXT.title);
});
