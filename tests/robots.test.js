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

// ---- R03 · Devolución de la doncella ----
const { memoryStorage } = require('./helpers/game.js');
const SLOT = 'md3:slot:guest:1';
// Partida guardada antes de la spec 003, con la doncella comprada
function oldSave(storage, patch) {
  const a = createGame({ storage });
  a.MD.state.newSlot(1, 'VIEJA');
  a.MD.meta.started = true;
  a.MD.meta.coins = 1000;
  a.MD.state.saveNow();
  const rec = JSON.parse(storage.getItem(SLOT));
  delete rec.meta.maidTools; // las partidas viejas no tenían estos campos
  delete rec.meta.refund;
  Object.assign(rec.meta, patch(rec.meta));
  storage.setItem(SLOT, JSON.stringify(rec));
}

test('sanear devuelve lo gastado en la doncella, una sola vez', () => {
  const { MD } = createGame();
  const cases = [[1, 250000], [2, 1125000], [3, 4187500]];
  for (const [level, back] of cases) {
    const m = MD.sanitizeMeta({ coins: 10, upgrades: { doncella: level, robot: 2 } });
    assert.equal(m.coins, 10 + back, `nv ${level}`);
    assert.equal(m.refund, back);
    assert.equal(JSON.stringify(m.upgrades), JSON.stringify({ robot: 2 }));
    const again = MD.sanitizeMeta(JSON.parse(JSON.stringify(m)));
    assert.equal(again.coins, m.coins, 'sanear otra vez no suma');
    assert.equal(again.refund, back);
  }
  assert.equal(MD.sanitizeMeta({ refund: 5, upgrades: { doncella: 1 } }).refund, 250005, 'se acumula');
  const top = MD.sanitizeMeta({ coins: Number.MAX_SAFE_INTEGER - 1, upgrades: { doncella: 3 } });
  assert.equal(top.coins, Number.MAX_SAFE_INTEGER);
  assert.ok(Number.isFinite(top.refund));
  assert.equal(MD.sanitizeMeta({ upgrades: { doncella: 'x' } }).refund, 0);
  assert.equal(MD.freshMeta().refund, 0);
});

test('ranura con doncella: devolución al abrir, aviso en la tienda una vez', () => {
  const storage = memoryStorage();
  oldSave(storage, () => ({ upgrades: { doncella: 2 }, maidFreed: true }));

  // Abrir sin entrar en la tienda: el aviso queda pendiente y no se suma dos veces
  const b = createGame({ storage });
  assert.equal(b.MD.meta.coins, 1000 + 1125000);
  assert.equal(b.MD.meta.refund, 1125000);
  assert.equal(b.MD.meta.maidTools, true);
  b.MD.state.saveNow();
  const c = createGame({ storage, scenes: true });
  assert.equal(c.MD.meta.coins, 1000 + 1125000);
  assert.equal(c.MD.meta.refund, 1125000);

  c.MD.sceneKit.continueGame();
  assert.equal(c.MD.scenes.current(), 'shop');
  assert.match(c.MD.sceneKit.SC.shop.notice, /DONCELLA/);
  assert.equal(c.MD.meta.refund, 0);
  const saved = JSON.parse(storage.getItem(SLOT)).meta;
  assert.equal(saved.refund, 0);
  assert.equal('doncella' in saved.upgrades, false);
  assert.equal(saved.coins, 1000 + 1125000);

  const d = createGame({ storage, scenes: true });
  d.MD.sceneKit.continueGame();
  assert.equal(d.MD.meta.coins, 1000 + 1125000);
  assert.doesNotMatch(d.MD.sceneKit.SC.shop.notice, /DONCELLA/);
});

test('migración v2 con doncella: misma devolución', () => {
  const storage = memoryStorage();
  const { MD } = createGame({ storage: memoryStorage() });
  const v2 = MD.freshMeta();
  Object.assign(v2, { started: true, coins: 7, upgrades: { doncella: 3 } });
  storage.setItem('mansondumerd-v2', JSON.stringify(v2));
  const g = createGame({ storage });
  assert.equal(g.MD.state.active(), 1);
  assert.equal(g.MD.meta.coins, 7 + 4187500);
  assert.equal(g.MD.meta.refund, 4187500);
});

test('el resumen de una partida con doncella no cambia lo guardado', () => {
  const storage = memoryStorage();
  oldSave(storage, () => ({ upgrades: { doncella: 1 } }));
  const raw = storage.getItem(SLOT);
  const { MD } = createGame({ storage: memoryStorage() });
  const s = MD.summary(JSON.parse(raw).meta);
  assert.equal(s.floor, 1);
  assert.equal(storage.getItem(SLOT), raw);
});

test('copia de la nube con doncella: se devuelve al abrirla', () => {
  const { MD } = createGame();
  const saves = MD.makeSaves({ storage: memoryStorage(), now: () => 1, uuid: () => '00000000-0000-4000-8000-000000000001', fresh: MD.freshMeta, sanitize: MD.sanitizeMeta });
  // Así guarda sync.js lo que baja de Supabase: el registro tal cual, saneado al leerlo
  saves.putRecord(1, { id: 'nube-1', rev: 3, cloudRev: 3, dirty: false, meta: { version: 2, coins: 5, upgrades: { doncella: 1 } } });
  const m = saves.open(1).meta;
  assert.equal(m.coins, 250005);
  assert.equal(m.refund, 250000);
  assert.equal('doncella' in m.upgrades, false);
});
