'use strict';
// Juego: un bucle de la mansión. Todo lo de aquí se regenera desde cero en cada bucle;
// solo MD.meta (monedas, engranajes, mejoras, descubrimientos) sobrevive.
// Los efectos de las mejoras salen de MD.effects() (data.js), igual que en el simulador.
(() => {
  const T = MD.T, P = MD.PAL;
  const lv = id => MD.state.lv(id);
  const font = MD.font;
  const g = MD.gfx;
  const SONGS = ['ragtime', 'nocturno', 'engranajes'];

  // ---- Salas: se analizan una vez a partir del ASCII ----
  function parseRoom(def) {
    const h = def.map.length, w = def.map[0].length;
    const doors = {};
    def.map.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch >= '1' && ch <= '9') (doors[ch] ||= { id: ch, to: def.doors[ch], cells: [] }).cells.push({ c, r });
    }));
    for (const d of Object.values(doors)) {
      const first = d.cells[0];
      d.dir = first.r === 1 ? 'N' : first.r === h - 1 ? 'S' : first.c === 0 ? 'W' : 'E';
      const cx = (d.cells.reduce((a, k) => a + k.c, 0) / d.cells.length) * T + 8;
      const cy = (d.cells.reduce((a, k) => a + k.r, 0) / d.cells.length) * T + 8;
      d.arrival = {
        N: { x: cx, y: 2 * T + 12, fx: 0, fy: 1 },
        S: { x: cx, y: (h - 2) * T + 12, fx: 0, fy: -1 },
        W: { x: T + 8, y: cy + 6, fx: 1, fy: 0 },
        E: { x: (w - 2) * T + 8, y: cy + 6, fx: -1, fy: 0 },
      }[d.dir];
      d.inward = d.cells.map(k => (d.dir === 'N' ? { c: k.c, r: 2 } : d.dir === 'S' ? { c: k.c, r: h - 2 } : d.dir === 'W' ? { c: 1, r: k.r } : { c: w - 2, r: k.r }));
    }
    const find = ch => { const out = []; def.map.forEach((row, r) => [...row].forEach((x, c) => { if (x === ch) out.push({ c, r }); })); return out; };
    const secret = find('E'), down = find('U'), lift = find('M');
    // Las ratas salen a la celda de debajo de la madriguera: solo si es suelo (si no, nacerían dentro de un mueble)
    const holes = find('H').map(k => ({ c: k.c, r: 2 })).filter(k => '.a'.includes(def.map[2][k.c]));
    const cells = [];
    for (let r = 2; r < h - 1; r++) for (let c = 1; c < w - 1; c++) if ('.a'.includes(def.map[r][c])) cells.push({ c, r });
    return {
      ...def, w, h, doors, holes, cells,
      secret: secret.length ? secret[0] : null,
      secretCells: secret,
      upArrival: secret.length ? { x: (secret[0].c + 1) * T, y: 2 * T + 14, fx: 0, fy: 1 } : null,
      downCells: down,
      downArrival: down.length ? { x: T + 8, y: (down[0].r + 1) * T + 6, fx: 1, fy: 0 } : null,
      liftCell: lift.length ? lift[0] : null,
      liftArrival: lift.length ? { x: lift[0].c * T + 8, y: 2 * T + 14, fx: 0, fy: 1 } : null,
    };
  }
  const ROOMS = MD.ROOMS.map(parseRoom);
  const BY_ID = Object.fromEntries(ROOMS.map(r => [r.id, r]));
  const ROOM_INDEX = Object.fromEntries(ROOMS.map((r, i) => [r.id, i]));

  function makeStain(type, c, r, x, y, rnd, extra = {}) {
    const work = MD.STAINS[type].work * fx.workMult(type) * (extra.big ? 3 : 1);
    return { type, c, r, x, y, variant: Math.floor(rnd() * 4), work, remaining: work, stage: 3, ...extra };
  }

  function makeRoomState(room) {
    const rnd = MD.rng(room.seed);
    const banned = new Set();
    const ban = (c, r) => banned.add(`${c},${r}`);
    for (const d of Object.values(room.doors)) d.inward.forEach(k => ban(k.c, k.r));
    if (room.start) for (let dc = -1; dc <= 2; dc++) ban(room.start[0] + dc, room.start[1]);
    if (room.note) ban(room.note.c, room.note.r);
    if (room.noteAfterBoss) ban(room.noteAfterBoss.c, room.noteAfterBoss.r);
    for (const k of room.secretCells) ban(k.c, 2);
    for (const k of room.downCells) ban(1, k.r);
    if (room.liftCell) ban(room.liftCell.c, 2);
    const cells = room.cells.filter(k => !banned.has(`${k.c},${k.r}`));
    MD.shuffle(cells, rnd);
    const types = [];
    for (const [type, n] of Object.entries(room.stains)) for (let i = 0; i < n; i++) types.push(type);
    MD.shuffle(types, rnd);
    const stains = types.slice(0, cells.length).map((type, i) => {
      const { c, r } = cells[i];
      return makeStain(type, c, r, c * T + 8 + Math.floor(rnd() * 5) - 2, r * T + 8 + Math.floor(rnd() * 5) - 2, rnd);
    });
    const creatures = MD.creatures.spawnRoom(room, room.cells.filter(k => !banned.has(`${k.c},${k.r}`)), room.holes, rnd);
    return { stains, cleaned: 0, complete: false, creatures, extra: 0, decor: [] };
  }

  // ---- Estado del bucle ----
  let run = null, player = null, fx = MD.effects(lv);
  let helpers = [], particles = [], floaters = [], timers = [], webs = [];
  let banner = null, message = null, dialog = null, transition = null, dash = null, pending = null;
  let shake = 0, animT = 0, scrubbing = false, moving = false, lastScrubSfx = 0, lastHitSfx = 0, lastTick = -1, saveT = 0, showPlan = false;
  let ghost = null, lockMsgT = 0, ctxCache = null, towerMemo = null;
  // Modo escape (spec 004): el motor de puzles decide puertas, pasos y objetos. play.js solo mueve y dibuja.
  let esc = null, escHooks = {};
  let escAmb = null, escAmbT = 25; // sombra de La Tejedora: pasa cada 40–90 s
  const escaping = () => Boolean(run && run.mode === 'escape' && esc);

  const room = () => BY_ID[run.roomId];
  const rstate = id => run.rooms[id || run.roomId];
  const boost = () => (run.fever > 0 ? fx.feverBoost : 1);
  const alive = id => { let n = 0; for (const c of rstate(id).creatures) if (c.alive) n++; return n; };
  const shakeOn = () => MD.meta.settings.shake !== false;
  // Fracción limpia de una sala (una sala sin manchas cuenta como limpia: nada de NaN)
  const pct = rs => (rs.stains.length ? rs.cleaned / rs.stains.length : 1);

  function newRun(mode = 'normal', opts = {}) {
    if (mode === 'escape') { newEscape(opts); return; }
    esc = null;
    const meta = MD.meta;
    // El contrarreloj no es un bucle de la partida: no cuenta para "Bucle N" ni para las estadísticas
    if (mode === 'normal') meta.stats.loops++;
    meta.inRun = mode === 'normal';
    fx = MD.effects(lv); // las mejoras no cambian durante el bucle
    const trial = mode === 'trial';
    const duration = trial ? MD.CLOCK[MD.CLOCK.length - 1] : MD.CLOCK[meta.clockLevel];
    run = {
      mode, loop: meta.stats.loops, duration, time: duration, elapsed: 0, roomId: 'vestibulo',
      rooms: {}, earned: 0, counts: {}, cleaned: 0, roomsCleared: 0, newGears: 0, records: [], kills: 0, bitten: 0,
      streak: 0, bestStreak: 0, lastClean: -9, floorOpen: {}, visited: new Set(['vestibulo']), firstClean: false,
      completions: [], fever: 0, feverCount: 0, dashCd: 0, sealEarned: 0,
      hitstop: 0, slowmo: 0, bossDead: false, won: false, splits: [], ghostLog: [], autoNote: null,
    };
    for (const r of ROOMS) run.rooms[r.id] = makeRoomState(r);
    placeTraps();
    const v = BY_ID.vestibulo;
    player = { x: (v.start[0] + 1) * T, y: v.start[1] * T + 12, fx: 0, fy: -1, inv: 0, slow: 0, flash: 0 };
    helpers = [];
    if (fx.robotRate) helpers.push(makeHelper('robot', player.x + 18, player.y));
    if (fx.catSpeed) helpers.push(makeHelper('cat', player.x - 18, player.y));
    particles = []; floaters = []; timers = []; webs = [];
    banner = { text: trial ? '¡CONTRARRELOJ!' : 'VESTÍBULO', t: 1.4, small: !trial };
    message = null; dialog = null; transition = null; dash = null; pending = null;
    shake = 0; lastTick = -1; saveT = 0; lockMsgT = 0; scrubbing = false; moving = false; showPlan = false;
    ctxCache = null; towerMemo = null;
    ghost = trial ? loadGhost() : null;
    g.resetStains();
    MD.state.save();
    MD.audio.tempo(1);
    MD.audio.music(SONGS[0]);
    MD.say(trial ? 'Contrarreloj: limpia la mansión entera lo más rápido posible.' : `Bucle ${run.loop}. Son las ${MD.clockText(duration)}.`);
  }

  // ---- Modo escape: la mansión impecable, sin manchas, criaturas ni reloj de bucle ----
  // opts.engine: motor de MD.makeEscape (o uno falso en las pruebas). No toca MD.meta.
  function newEscape(opts) {
    esc = opts.engine || null;
    escHooks = opts.hooks || {};
    fx = MD.effects(lv);
    const st = esc && esc.state ? esc.state : {};
    const startId = BY_ID[st.room] ? st.room : (MD.ESCAPE ? MD.ESCAPE.start.room : 'torre');
    run = {
      mode: 'escape', loop: 0, duration: 0, time: 86399, elapsed: 0, roomId: startId,
      rooms: {}, earned: 0, counts: {}, cleaned: 0, roomsCleared: 0, newGears: 0, records: [], kills: 0, bitten: 0,
      streak: 0, bestStreak: 0, lastClean: -9, floorOpen: {}, visited: new Set([startId]), firstClean: true,
      completions: [], fever: 0, feverCount: 0, dashCd: 0, sealEarned: 0,
      hitstop: 0, slowmo: 0, bossDead: true, won: false, splits: [], ghostLog: [], autoNote: null,
    };
    for (const r of ROOMS) run.rooms[r.id] = { stains: [], cleaned: 0, complete: true, counted: true, creatures: [], extra: 0, decor: [] };
    const rm = BY_ID[startId];
    const s = MD.ESCAPE && MD.ESCAPE.start.room === startId ? MD.ESCAPE.start : null;
    const cx = s ? s.c * T + 8 : Math.floor(rm.w / 2) * T + 8, cy = s ? s.r * T + 12 : Math.floor(rm.h / 2) * T + 12;
    player = { x: Number.isFinite(st.x) ? st.x : cx, y: Number.isFinite(st.y) ? st.y : cy, fx: 0, fy: 1, inv: 0, slow: 0, flash: 0 };
    helpers = []; particles = []; floaters = []; timers = []; webs = []; dialogQueue = [];
    banner = { text: rm.name.toUpperCase(), t: 2, small: true };
    message = null; dialog = null; transition = null; dash = null; pending = null;
    shake = 0; lastTick = -1; saveT = 0; lockMsgT = 0; scrubbing = false; moving = false; showPlan = false;
    ctxCache = null; towerMemo = null; ghost = null;
    g.resetStains();
    MD.audio.tempo(1);
    MD.audio.music(SONGS[rm.floor]);
  }

  // ---- Objetos del modo escape ----
  const ESC_REACH = 20; // px desde el cuerpo del personaje hasta el centro de la celda del objeto
  function escNearest() {
    if (!esc || !esc.at) return null;
    let best = null, bd = ESC_REACH;
    for (const o of esc.at(run.roomId)) {
      const d = Math.hypot(player.x - (o.c * T + 8), player.y - 6 - (o.r * T + 8));
      if (d <= bd) { bd = d; best = o; }
    }
    return best;
  }
  let dialogQueue = [];
  function showDialog(d) { if (dialog) dialogQueue.push(d); else dialog = d; }

  // Acción junto a un objeto: el motor decide. Devuelve lo que pasó (o null si no hay nada cerca).
  // Si es un candado o una secuencia, devuelve { open } y la escena abre su pantalla.
  function interact() {
    if (!escaping() || dialog || transition) return null;
    const o = escNearest();
    if (!o) return null;
    const res = esc.interact(o.id);
    if (res.open) return { ...res, obj: o };
    afterEscape(o, res);
    return { ...res, obj: o };
  }

  // Tras interactuar o responder un candado: texto, objetos ganados, memorias y guardado
  function afterEscape(o, res) {
    const D = MD.ESCAPE;
    if (res.say) {
      showDialog({ title: (o.name || '').toUpperCase(), text: res.say });
      MD.say(res.say);
    }
    for (const id of res.gained || []) {
      floaters.push({ x: player.x, y: player.y - 24, text: `+ ${D.items[id].name.toUpperCase()}`, color: P.gold3, t: 1.6 });
      MD.audio.sfx('gear');
    }
    if (res.wrong) MD.audio.sfx('deny');
    if (res.used && o.gives && (o.gives.flags || []).includes('reloj')) MD.audio.sfx('clockStart');
    if (res.memory) {
      const m = D.memories[res.memory];
      showDialog({ title: `MEMORIA DE SEDA · ${m.title.toUpperCase()}`, text: m.text, note: true });
      MD.audio.sfx('paper');
    }
    if (res.done) {
      timers.push({ t: 0.2, fn: () => { if (escHooks.onDone) escHooks.onDone(); } });
    }
    if (res.gained || res.memory || res.used || res.ok || res.done) saveProgress();
  }

  // Hilo de una puerta en modo escape (null = se puede pasar)
  const escThread = (rm, door) => (esc && esc.thread ? esc.thread(rm.id, door.to) : null);
  // Escaleras y montaplatos en modo escape: kind 'up' | 'down' | 'lift'
  const escPassage = (rm, kind) => (esc && esc.passage ? esc.passage(rm.id, kind) : { open: true });

  // Trampas: las primeras ratas de los pisos 2 y 3 mueren en su madriguera al empezar el bucle
  function placeTraps() {
    let left = fx.traps;
    for (const r of ROOMS) {
      if (left <= 0 || r.floor < 1) continue;
      for (const cr of rstate(r.id).creatures) {
        if (left <= 0 || cr.kind !== 'rata') continue;
        cr.alive = false;
        left--;
        const rs = rstate(r.id);
        rs.decor.push({ kind: 'trap', x: cr.x, y: cr.y });
        addStain(r.id, 'sangre', cr.x, cr.y - 2, {});
      }
    }
  }

  // ---- Colisión por tiles ----
  // La torre abre a las 23:55 con el ático limpio. En contrarreloj, con la mansión entera limpia
  // (así la Campanilla y el montaplatos ahorran pasos, pero no permiten saltarse salas).
  // Se calcula una vez por fotograma: lo consultan cada puerta dibujada.
  function towerUnlocked() {
    if (towerMemo && towerMemo.t === animT && towerMemo.run === run) return towerMemo.v;
    const trial = run.mode === 'trial';
    const v = MD.meta.clockLevel >= MD.CLOCK.length - 1
      && ROOMS.every(r => r.towerLock || (!trial && r.floor !== 2) || rstate(r.id).complete);
    towerMemo = { t: animT, run, v };
    return v;
  }

  function doorLocked(rm, door) {
    return (rm.towerLock || BY_ID[door.to].towerLock) && !towerUnlocked();
  }

  function doorOpen(rm, door) {
    if (run.mode === 'escape') return !escThread(rm, door);
    if (doorLocked(rm, door)) return false;
    return rstate(rm.id).complete || rstate(door.to).complete;
  }

  function solid(rm, c, r) {
    if (c < 0 || r < 0 || c >= rm.w || r >= rm.h) return true;
    const ch = rm.map[r][c];
    if (ch === '.' || ch === 'a') return false;
    if (ch >= '1' && ch <= '9') return !doorOpen(rm, rm.doors[ch]);
    if (run.mode === 'escape') {
      if (ch === 'E') return !escPassage(rm, 'up').open;
      if (ch === 'U') return !escPassage(rm, 'down').open;
      if (ch === 'M') return !(rm.lift && escPassage(rm, 'lift').open);
    }
    if (ch === 'E') return !run.floorOpen[rm.floor];
    if (ch === 'U') return false;
    if (ch === 'M') return !lv('llave');
    return true;
  }

  // Las criaturas no cruzan puertas ni escaleras
  const blockedForCreatures = (rm, c, r) => (c < 0 || r < 0 || c >= rm.w || r >= rm.h ? true : !'.a'.includes(rm.map[r][c]));

  // Caja de colisión de los pies: 10×6 px
  function boxFree(rm, x, y) {
    const l = Math.floor((x - 5) / T), r = Math.floor((x + 4.9) / T);
    const t = Math.floor((y - 6) / T), b = Math.floor((y - 0.1) / T);
    return !solid(rm, l, t) && !solid(rm, r, t) && !solid(rm, l, b) && !solid(rm, r, b);
  }

  // Mueve en un eje; si choca y se va recto, desliza hacia el hueco más cercano (entrar por puertas sin precisión).
  function moveBy(rm, dx, dy, nudge) {
    const nx = player.x + dx, ny = player.y + dy;
    if (boxFree(rm, nx, ny)) { player.x = nx; player.y = ny; return true; }
    if (!nudge) return false;
    const step = Math.abs(dx || dy);
    for (let k = 1; k <= 7; k++) {
      for (const s of [1, -1]) {
        const px = dy ? s * k : 0, py = dx ? s * k : 0;
        if (boxFree(rm, nx + px, ny + py) && boxFree(rm, player.x + Math.sign(px), player.y + Math.sign(py))) {
          player.x += Math.sign(px) * Math.min(step, k);
          player.y += Math.sign(py) * Math.min(step, k);
          return true;
        }
      }
    }
    return false;
  }

  // ---- Manchas que aparecen durante el bucle (sangre, huellas, telarañas, hilos de la jefa) ----
  function addStain(roomId, type, x, y, opts) {
    const rm = BY_ID[roomId], rs = rstate(roomId);
    if (opts.footprint) { if (rs.extra >= 14) return; rs.extra++; }
    const c = MD.clamp(Math.floor(x / T), 1, rm.w - 2), r = MD.clamp(Math.floor(y / T), 2, rm.h - 2);
    if (!'.a'.includes(rm.map[r][c])) return;
    rs.stains.push(makeStain(type, c, r, MD.clamp(x, c * T + 4, c * T + 12), MD.clamp(y, r * T + 4, r * T + 12), Math.random, { anchor: !!opts.anchor, big: !!opts.big }));
    if (rs.complete) rs.complete = false;
    g.markStains(roomId);
  }

  // ---- Limpieza y pago ----
  // source: 'player' (cuenta para la racha), 'helper' (robots, vapor...)
  function work(stain, amount, source, roomId = run.roomId) {
    if (stain.remaining <= 0) return;
    stain.remaining = Math.max(0, stain.remaining - amount);
    const stage = stain.remaining <= 0 ? 0 : Math.ceil((stain.remaining / stain.work) * 3);
    if (stage !== stain.stage) { stain.stage = stage; g.markStains(roomId); }
    if (stain.remaining <= 0) cleaned(stain, source, roomId);
  }

  function cleaned(stain, source, roomId) {
    const rm = BY_ID[roomId], rs = rstate(roomId);
    let mult = 1;
    if (source === 'player') {
      run.streak = run.elapsed - run.lastClean <= MD.STREAK_WINDOW ? run.streak + 1 : 1;
      run.lastClean = run.elapsed;
      run.bestStreak = Math.max(run.bestStreak, run.streak);
      mult = Math.min(fx.streakCap, 1 + 0.05 * (run.streak - 1));
    }
    // Se cobra al instante: no hay nada que vender.
    const pay = MD.STAINS[stain.type].value * MD.FLOOR_MULT[rm.floor] * mult * fx.pay;
    earn(pay);
    MD.meta.stats.cleaned++;
    run.counts[stain.type] = (run.counts[stain.type] || 0) + 1;
    run.cleaned++;
    rs.cleaned++;
    if (roomId === run.roomId) {
      if (source === 'player') run.firstClean = true;
      floaters.push({ x: stain.x, y: stain.y - 6, text: `+${pay < 10 ? pay.toFixed(1).replace('.', ',').replace(',0', '') : MD.fmt(pay)}`, color: MD.STAINS[stain.type].color, t: 0.9 });
      for (let i = 0; i < 7; i++) {
        particles.push({ x: stain.x, y: stain.y, vx: (Math.random() - 0.5) * 50, vy: -10 - Math.random() * 30, life: 0.3 + Math.random() * 0.25, color: i % 2 ? P.clean : MD.STAINS[stain.type].color });
      }
      MD.audio.sfx('clean', stain.type, source === 'player' ? run.streak : 0);
      if (stain.anchor) { shake = 0.2; MD.audio.sfx('door'); }
    }
    checkRoom(roomId);
  }

  function earn(amount) {
    MD.meta.coins += amount;
    MD.meta.stats.earned += amount;
    run.earned += amount;
  }

  function checkRoom(roomId) {
    const rs = rstate(roomId), rm = BY_ID[roomId];
    if (rs.complete) return;
    if (rs.cleaned >= rs.stains.length && alive(roomId) === 0) completeRoom(rm);
    else checkStairs(rm.floor);
  }

  function roomValue(rm) {
    return rstate(rm.id).stains.reduce((sum, s) => sum + MD.STAINS[s.type].value, 0) * MD.FLOOR_MULT[rm.floor] * fx.pay;
  }

  function completeRoom(rm) {
    const rs = rstate(rm.id);
    rs.complete = true;
    // Si ya se contó (se ensució y se volvió a limpiar) no se cobra otra vez, pero el piso,
    // las escaleras y la victoria se comprueban igual.
    if (!rs.counted) { rs.counted = true; roomRewards(rm, rs); }
    floorChecks(rm);
    MD.state.save();
  }

  function roomRewards(rm, rs) {
    const meta = MD.meta;
    run.roomsCleared++;
    const here = rm.id === run.roomId;
    if (here) banner = { text: '¡IMPECABLE!', t: 1.6 };
    if (here && shakeOn()) shake = 0.25;
    MD.audio.sfx('complete');
    MD.say(`${rm.name} impecable. Puertas abiertas.`);
    if (here) {
      for (let i = 0; i < 30; i++) {
        particles.push({ x: player.x + (Math.random() - 0.5) * 120, y: player.y - 20 + (Math.random() - 0.5) * 60, vx: 0, vy: -15 - Math.random() * 20, life: 0.6 + Math.random() * 0.6, color: i % 3 ? P.clean : P.gold3 });
      }
    }
    if (fx.seal) {
      const bonus = roomValue(rm) * fx.seal;
      earn(bonus);
      run.sealEarned += bonus;
      if (here) floaters.push({ x: player.x, y: player.y - 30, text: `SELLO +${MD.fmt(bonus)}`, color: P.gold2, t: 1.6 });
    }
    run.completions.push(run.elapsed);
    const n = run.completions.length;
    if (fx.fever && n >= 2 && run.completions[n - 1] - run.completions[n - 2] < MD.FEVER_WINDOW) {
      run.fever = fx.fever;
      run.feverCount++;
      timers.push({ t: 0.3, fn: () => { banner = { text: '¡FIEBRE DE LIMPIEZA!', t: 1.4 }; MD.audio.sfx('gear'); } });
    }
    if (fx.miniMax && helpers.filter(h => h.kind === 'mini').length < fx.miniMax) helpers.push(makeHelper('mini', player.x, player.y));
    const prev = meta.stats.roomRecords[rm.id];
    if (run.mode === 'normal' && (prev == null || run.elapsed < prev)) {
      meta.stats.roomRecords[rm.id] = run.elapsed;
      run.records.push({ name: rm.name, t: run.elapsed, prev });
    }
    if (!meta.clearedOnce.includes(rm.id)) {
      meta.clearedOnce.push(rm.id);
      meta.stats.firstClearAt[rm.id] = Math.round(meta.stats.playTime);
      meta.gears++;
      run.newGears++;
      timers.push({ t: 0.55, fn: () => {
        MD.audio.sfx('gear');
        floaters.push({ x: player.x, y: player.y - 22, text: '+1 @', color: P.bone, t: 1.4 });
        message = { text: 'BAJO LA MUGRE HABÍA UNA PIEZA DEL RELOJ: +1 ENGRANAJE', t: 3.5 };
      } });
    }
    if (rm.hasTools && !meta.maidTools) {
      meta.maidTools = true;
      timers.push({ t: 1, fn: () => { dialog = { title: MD.TOOLS_TEXT.title, text: MD.TOOLS_TEXT.text }; } });
    }
  }

  function floorChecks(rm) {
    const meta = MD.meta;
    const floorRooms = ROOMS.filter(r => r.floor === rm.floor);
    if (floorRooms.every(r => rstate(r.id).complete)) {
      if (!run.splits[rm.floor]) run.splits[rm.floor] = run.elapsed;
      if (!meta.floorsDone.includes(rm.floor)) {
        meta.floorsDone.push(rm.floor);
        meta.gears += 2;
        run.newGears += 2;
      }
    }
    if (rm.towerLock) { if (!run.won) victory(); }
    else checkStairs(rm.floor);
  }

  // Las escaleras se abren con el piso al 100 % (o al 95 % con la Campanilla, si ya se conocen)
  function checkStairs(floor) {
    if (run.floorOpen[floor] || !ROOMS.some(r => r.floor === floor && r.stairsUp)) return;
    const rooms = ROOMS.filter(r => r.floor === floor);
    const known = MD.meta.stairsFound.includes(floor);
    // La Campanilla no cuenta en contrarreloj: allí hay que dejar la mansión entera impecable
    if (known && fx.stairsAt < 1 && run.mode !== 'trial') {
      const total = rooms.reduce((a, r) => a + rstate(r.id).stains.length, 0);
      const done = rooms.reduce((a, r) => a + rstate(r.id).cleaned, 0);
      if ((total ? done / total : 1) < fx.stairsAt || rooms.some(r => alive(r.id))) return;
    } else if (!rooms.every(r => rstate(r.id).complete)) return;
    run.floorOpen[floor] = true;
    timers.push({ t: 1.2, fn: () => {
      MD.audio.sfx('rumble');
      if (shakeOn()) shake = 0.7;
      message = { text: known ? MD.STAIRS_OPEN[floor] : MD.STAIRS_HINT[floor], t: 5 };
      MD.say(message.text);
    } });
  }

  // ---- Escaleras entre pisos ----
  function takeStairs(rm, up) {
    const meta = MD.meta;
    const targetId = up ? rm.stairsUp : rm.stairsDown;
    const target = BY_ID[targetId];
    const arrival = up ? target.downArrival : target.upArrival;
    if (up && run.mode !== 'escape' && !meta.stairsFound.includes(rm.floor)) {
      meta.stairsFound.push(rm.floor);
      MD.state.save();
      MD.audio.sfx('gear');
      dialog = { title: MD.STAIRS_TEXT[rm.floor].title, text: MD.STAIRS_TEXT[rm.floor].text };
    }
    transition = { t: 0, phase: 'out', to: targetId, arrival };
    dash = null;
    MD.audio.sfx('door');
  }

  // Montaplatos (Llave de servicio): atajo cocina ↔ galería, abierto siempre
  function takeLift(rm) {
    const target = BY_ID[rm.lift];
    transition = { t: 0, phase: 'out', to: target.id, arrival: target.liftArrival };
    dash = null;
    MD.audio.sfx('door');
  }

  // ---- Criaturas: daño, muerte, mordiscos ----
  function damageCreature(cr, amount) {
    if (!cr.alive || cr.hidden) return;
    cr.hp -= amount;
    cr.flash = 0.12;
    if (animT - lastHitSfx > 0.12) { lastHitSfx = animT; MD.audio.sfx('hit'); }
    // Fase 3 de la jefa: cada golpe salpica sangre por la torre
    if (cr.kind === 'madre' && cr.phase3 && cr.hp > 0 && animT - (cr.lastSplat || 0) > 0.8) {
      cr.lastSplat = animT;
      const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 50;
      addStain(run.roomId, 'seca', cr.x + Math.cos(a) * d, cr.y + Math.sin(a) * d * 0.7, {});
    }
    if (cr.hp <= 0) killCreature(run.roomId, cr, { clean: cr.kind === 'arana' && fx.cleanKill });
  }

  function killCreature(roomId, cr, opts = {}) {
    if (!cr.alive) return;
    cr.alive = false;
    const rm = BY_ID[roomId], def = MD.CREATURES[cr.kind];
    run.kills++;
    MD.meta.stats.kills = (MD.meta.stats.kills || 0) + 1;
    if (rm.floor >= 1) MD.meta.stats.firstFight = true; // ya sabe pelear: fuera la pista
    const big = cr.kind === 'madre';
    const bounty = MD.BOUNTY * MD.FLOOR_MULT[rm.floor] * fx.pay * (big ? 25 : 1);
    earn(bounty);
    if (roomId === run.roomId) {
      floaters.push({ x: cr.x, y: cr.y - 12, text: `+${MD.fmt(bounty)}`, color: P.gold2, t: 1 });
      // Math.max: las crías que mueren con la jefa no le quitan peso al golpe final
      run.hitstop = Math.max(run.hitstop, big ? 0.4 : 0.05);
      if (shakeOn()) shake = Math.max(shake, big ? 1 : 0.12);
      if (!opts.quiet) MD.audio.sfx(big ? 'roar' : 'squish');
      for (let i = 0; i < (big ? 60 : 10); i++) {
        particles.push({ x: cr.x, y: cr.y - 4, vx: (Math.random() - 0.5) * (big ? 160 : 70), vy: -20 - Math.random() * 40, life: 0.4 + Math.random() * 0.4, color: opts.clean ? P.clean : MD.meta.settings.blood === false ? P.mauve : P.wine3 });
      }
    }
    const spread = big ? 54 : 12;
    const blood = rm.floor >= 2 ? 'seca' : 'sangre';
    const dirt = cr.kind === 'arana' || cr.kind === 'tejedora' ? 'tela' : rm.floor >= 2 ? 'restos' : 'barro';
    // clean = muere sin manchar (spray con arañas, vapor letal, crías de la jefa)
    if (!opts.clean) {
      for (let i = 0; i < def.blood; i++) addStain(roomId, blood, cr.x + (Math.random() - 0.5) * spread, cr.y - 2 + (Math.random() - 0.5) * spread * 0.8, {});
      for (let i = 0; i < def.dirt; i++) addStain(roomId, dirt, cr.x + (Math.random() - 0.5) * spread, cr.y - 2 + (Math.random() - 0.5) * spread * 0.8, {});
    }
    if (big) {
      run.bossDead = true;
      banner = { text: 'LA TEJEDORA HA CAÍDO', t: 2.5 };
      MD.audio.music('engranajes');
      // Sus crías se disuelven con ella (en silencio: el rugido es suyo)
      for (const o of rstate(roomId).creatures) if (o.alive && o !== cr) killCreature(roomId, o, { clean: true, quiet: true });
    }
    checkRoom(roomId);
  }

  function hurt(seconds, from, slow) {
    if (player.inv > 0 || run.won) return;
    run.time -= seconds;
    run.bitten += seconds;
    if (run.mode === 'trial') run.elapsed += seconds; // en contrarreloj el mordisco suma al tiempo
    player.inv = 1;
    player.flash = 0.4;
    if (slow) player.slow = Math.max(player.slow, slow);
    const d = Math.hypot(player.x - from.x, player.y - from.y) || 1;
    moveBy(room(), ((player.x - from.x) / d) * 10, 0, false);
    moveBy(room(), 0, ((player.y - from.y) / d) * 10, false);
    floaters.push({ x: player.x, y: player.y - 20, text: `-${seconds} S`, color: P.wine4, t: 1.1 });
    if (shakeOn()) shake = 0.2;
    MD.audio.sfx('bite');
  }

  // Se crea una vez por sala y bucle (antes, unas diez funciones nuevas en cada fotograma)
  function creatureCtx() {
    if (ctxCache && ctxCache.run === run && ctxCache.id === run.roomId) { ctxCache.ctx.t = animT; return ctxCache.ctx; }
    const rm = room(), rs = rstate();
    const ctx = {
      list: rs.creatures, player, fx, t: animT,
      blocked: (c, r) => blockedForCreatures(rm, c, r),
      addStain: (type, x, y, opts) => addStain(rm.id, type, x, y, opts),
      hurt,
      kill: (cr, opts) => killCreature(rm.id, cr, opts),
      shoot: (x, y, dx, dy, speed) => webs.push({ x, y, vx: dx * speed, vy: dy * speed, life: 3 }),
      anchorsLeft: () => rs.stains.filter(s => s.anchor && s.remaining > 0).length,
      banner: text => { banner = { text, t: 1.8 }; },
      sfx: name => MD.audio.sfx(name),
      thud: () => { if (shakeOn()) shake = 0.15; MD.audio.sfx('door'); },
    };
    ctxCache = { run, id: rm.id, ctx };
    return ctx;
  }

  function updateWebs(dt) {
    const rm = room();
    for (const w of webs) {
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.life -= dt;
      if (Math.hypot(w.x - player.x, w.y - (player.y - 6)) < 7) {
        w.life = 0;
        player.slow = Math.max(player.slow, 1.5);
        floaters.push({ x: player.x, y: player.y - 20, text: '¡TELA!', color: P.paper, t: 0.8 });
        MD.audio.sfx('web');
      } else if (blockedForCreatures(rm, Math.floor(w.x / T), Math.floor(w.y / T))) {
        w.life = 0;
      }
    }
    webs = webs.filter(w => w.life > 0);
  }

  // ---- Ayudantes: robot, minirrobots y gato ----
  function makeHelper(kind, x, y) {
    return { kind, x, y, path: [], target: null, cd: 0, working: false, fx: 1 };
  }

  function bfs(rm, from) {
    const dist = new Int16Array(rm.w * rm.h).fill(-1);
    const parent = new Int16Array(rm.w * rm.h).fill(-1);
    const start = from.r * rm.w + from.c;
    dist[start] = 0;
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const here = queue[i], c = here % rm.w, r = Math.floor(here / rm.w);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc < 1 || nr < 2 || nc >= rm.w - 1 || nr >= rm.h - 1) continue;
        const next = nr * rm.w + nc;
        if (dist[next] >= 0 || !'.a'.includes(rm.map[nr][nc])) continue;
        dist[next] = dist[here] + 1;
        parent[next] = here;
        queue.push(next);
      }
    }
    return { dist, parent, start };
  }

  function pathTo(rm, res, c, r) {
    const path = [];
    for (let node = r * rm.w + c; node !== res.start && node >= 0; node = res.parent[node]) {
      path.push({ x: (node % rm.w) * T + 8, y: Math.floor(node / rm.w) * T + 12 });
    }
    return path.reverse();
  }

  function updateHelpers(dt) {
    const rm = room(), rs = rstate();
    helpers.forEach((h, idx) => {
      h.working = false;
      if (h.kind === 'cat') { updateCat(h, dt, rm, rs); return; }
      const rate = h.kind === 'robot' ? fx.robotRate : fx.miniRate;
      if (h.target && h.target.remaining <= 0) { h.target = null; h.path = []; }
      h.cd -= dt;
      if (!h.target && h.cd <= 0) {
        h.cd = 0.35 + idx * 0.03;
        const here = { c: MD.clamp(Math.floor(h.x / T), 1, rm.w - 2), r: MD.clamp(Math.floor((h.y - 4) / T), 2, rm.h - 2) };
        const res = bfs(rm, here);
        const taken = new Set(helpers.map(o => o.target).filter(Boolean));
        let best = null, bestD = Infinity;
        for (const s of rs.stains) {
          if (s.remaining <= 0 || !fx.robotCan(s.type) || taken.has(s)) continue;
          const d = res.dist[s.r * rm.w + s.c];
          if (d >= 0 && d < bestD) { best = s; bestD = d; }
        }
        if (best) { h.target = best; h.path = pathTo(rm, res, best.c, best.r); }
        else if (Math.hypot(player.x - h.x, player.y - h.y) > 30 + idx * 6) {
          const pc = Math.floor(player.x / T), pr = Math.floor((player.y - 3) / T);
          if (res.dist[pr * rm.w + pc] > 0) h.path = pathTo(rm, res, pc, pr).slice(0, -1);
        }
      }
      const next = h.path[0];
      if (next) {
        const d = Math.hypot(next.x - h.x, next.y - h.y), step = (h.kind === 'robot' ? 42 : 50) * dt;
        if (d <= step) { h.x = next.x; h.y = next.y; h.path.shift(); }
        else { h.x += ((next.x - h.x) * step) / d; h.y += ((next.y - h.y) * step) / d; }
      } else if (h.target) {
        h.working = true;
        work(h.target, rate * dt, 'helper');
      }
    });
  }

  // Bigotes caza ratas: va directo a la más cercana; si no hay, sigue al jugador
  function updateCat(h, dt, rm, rs) {
    const prey = rs.creatures.filter(c => c.alive && (c.kind === 'rata' || c.kind === 'ratazo'));
    let tx = player.x - 16 * player.fx, ty = player.y + 4, target = null;
    if (prey.length) {
      target = prey.reduce((a, b) => (Math.hypot(a.x - h.x, a.y - h.y) < Math.hypot(b.x - h.x, b.y - h.y) ? a : b));
      tx = target.x; ty = target.y;
    }
    const d = Math.hypot(tx - h.x, ty - h.y);
    h.working = d > 4;
    if (d > 4) {
      const step = Math.min(d, fx.catSpeed * dt);
      const nx = h.x + ((tx - h.x) / d) * step, ny = h.y + ((ty - h.y) / d) * step;
      const freeAt = (x, y) => !blockedForCreatures(rm, Math.floor(x / T), Math.floor((y - 3) / T));
      // Si el paso en diagonal choca, prueba cada eje por separado (nunca atraviesa muebles)
      if (freeAt(nx, ny)) { h.x = nx; h.y = ny; }
      else if (freeAt(nx, h.y)) h.x = nx;
      else if (freeAt(h.x, ny)) h.y = ny;
      h.fx = Math.sign(tx - h.x) || h.fx;
    }
    if (target && d < 8) {
      if (target.kind === 'rata') killCreature(rm.id, target, {});
      else { target.hp -= 8 * dt; target.flash = 0.1; if (target.hp <= 0) killCreature(rm.id, target, {}); }
    }
  }

  // ---- Cambio de sala ----
  function startTransition(door) {
    transition = { t: 0, phase: 'out', to: door.to, arrival: BY_ID[door.to].doors[door.id].arrival };
    dash = null;
    MD.audio.sfx('door');
  }

  function enterRoom(id, a) {
    const prevFloor = room().floor;
    run.roomId = id;
    const rm = BY_ID[id];
    player.x = a.x;
    player.y = a.y;
    player.fx = a.fx;
    player.fy = a.fy;
    helpers.forEach((h, i) => Object.assign(h, { x: a.x - a.fx * (4 + i * 3), y: a.y - a.fy * (4 + i * 3), path: [], target: null, cd: 0.3 + i * 0.05 }));
    particles = [];
    floaters = [];
    webs = [];
    if (run.mode !== 'escape' && rm.floor > MD.meta.maxFloor) { MD.meta.maxFloor = rm.floor; MD.state.save(); }
    if (rm.floor !== prevFloor) {
      banner = { text: MD.FLOOR_NAMES[rm.floor].toUpperCase(), t: 2 };
      showPlan = false;
    } else if (!run.visited.has(id)) {
      banner = { text: rm.name.toUpperCase(), t: 1.4, small: true };
    }
    run.visited.add(id);
    run.arrivedAt = animT;
    updateMusic();
    MD.say(run.mode === 'escape' ? rm.name : `${rm.name}. ${Math.floor(pct(rstate()) * 100)} por ciento limpio.`);
    if (run.mode === 'escape' && escHooks.onRoom) escHooks.onRoom(id);
  }

  function updateMusic() {
    const rm = room();
    if (rm.boss && !run.bossDead) MD.audio.music('tejedora');
    else MD.audio.music(SONGS[rm.floor]);
  }

  function updateTransition(dt) {
    transition.t += dt;
    if (transition.phase === 'out' && transition.t >= 0.16) {
      enterRoom(transition.to, transition.arrival);
      transition.phase = 'in';
      transition.t = 0;
    } else if (transition.phase === 'in' && transition.t >= 0.16) {
      transition = null;
    }
  }

  // ---- Victoria: la torre impecable con la mansión entera limpia ----
  function victory() {
    const meta = MD.meta;
    run.won = true;
    run.slowmo = 1.4;
    banner = { text: '¡LA MANSIÓN ESTÁ IMPECABLE!', t: 3 };
    // Se guarda ya: si se cierra el juego durante la cámara lenta, la victoria no se pierde
    if (!meta.won) { meta.won = true; meta.stats.wonAt = Math.round(meta.stats.playTime); meta.stats.wonLoop = run.loop; }
    // La última nota aparece al caer la jefa: si no la ha recogido, se la lleva igual (final verdadero)
    const late = ROOMS.find(r => r.noteAfterBoss);
    if (run.mode === 'normal' && late && !meta.lore.includes(late.noteAfterBoss.id)) {
      meta.lore.push(late.noteAfterBoss.id);
      run.autoNote = late.noteAfterBoss.id;
    }
    MD.state.save();
    timers.push({ t: 1.6, fn: () => MD.scenes.toVictory(endRun()) });
  }

  // ---- Acciones del jugador desde el teclado (las llama scenes.js) ----
  function tryDash() {
    if (!run || dialog || transition || dash) return;
    if (!fx.dashCooldown) {
      if (MD.meta.stats.loops > 1) message = { text: 'CON PATINES PODRÍAS ESPRINTAR (TIENDA: MOVILIDAD)', t: 2.5 };
      return;
    }
    if (run.dashCd > 0) return;
    const ax = MD.input.axis();
    const len = Math.hypot(ax.x, ax.y);
    const dx = len ? ax.x / len : player.fx, dy = len ? ax.y / len : player.fy;
    dash = { t: 0.15, dx, dy };
    run.dashCd = fx.dashCooldown;
    player.inv = Math.max(player.inv, 0.2);
    MD.audio.sfx('dash');
  }

  function togglePlan() {
    if (run && run.mode !== 'escape' && !lv('plano')) {
      message = { text: MD.meta.floorsDone.includes(0) ? 'EL PLANO DE LA MANSIÓN ESTÁ EN LA TIENDA (MOVILIDAD)' : 'TODAVÍA NO TIENES EL PLANO DE LA MANSIÓN', t: 2.5 };
      return;
    }
    showPlan = !showPlan;
    MD.audio.sfx('paper');
  }

  // ---- Actualización ----
  function update(rawDt) {
    if (run.mode === 'escape') { updateEscape(rawDt); return; }
    animT += rawDt;
    if (dialog) return; // leer una nota detiene el reloj
    if (run.hitstop > 0) { run.hitstop -= rawDt; return; }
    let dt = rawDt;
    if (run.slowmo > 0) { run.slowmo -= rawDt; dt = rawDt * 0.3; }
    if (!run.won) {
      run.time -= dt;
      run.elapsed += dt;
    }
    const sec = Math.ceil(run.time);
    if (run.time <= 10 && sec !== lastTick && sec > 0) { lastTick = sec; MD.audio.sfx('tick'); }
    MD.audio.tempo(run.fever > 0 ? 1.2 : run.time <= 30 && run.duration > 30 ? 1.15 : 1);
    if (run.time <= 0 && !run.won) {
      run.time = 0;
      MD.scenes.toMidnight();
      return;
    }
    run.fever = Math.max(0, run.fever - dt);
    run.dashCd = Math.max(0, run.dashCd - dt);
    player.inv = Math.max(0, player.inv - dt);
    player.slow = Math.max(0, player.slow - dt);
    player.flash = Math.max(0, player.flash - dt);
    if (transition) updateTransition(dt);
    else if (!run.won) control(dt);
    if (!transition) {
      MD.creatures.update(creatureCtx(), dt);
      updateWebs(dt);
    }
    updateHelpers(dt);
    recordGhost(dt);

    if (run.streak > 1 && run.elapsed - run.lastClean > MD.STREAK_WINDOW) {
      if (run.streak >= 5) MD.audio.sfx('streakBreak');
      run.streak = 0;
    }
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 90 * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.y -= 14 * dt; f.t -= dt; }
    floaters = floaters.filter(f => f.t > 0);
    for (const tm of timers) { tm.t -= rawDt; if (tm.t <= 0) tm.fn(); }
    timers = timers.filter(tm => tm.t > 0);
    for (const d of rstate().decor) if (d.t) d.t -= dt;
    if (banner && (banner.t -= dt) <= 0) banner = null;
    if (message && (message.t -= dt) <= 0) message = null;
    lockMsgT = Math.max(0, lockMsgT - dt);
    shake = Math.max(0, shake - dt);
    if ((saveT += dt) > 2) { saveT = 0; saveProgress(); }
  }

  // ---- Modo escape: sin bucle, sin medianoche, sin fregar. El tiempo lo lleva el motor ----
  function updateEscape(rawDt) {
    animT += rawDt;
    const dt = Math.min(rawDt, 0.1);
    if (esc && esc.tick) esc.tick(dt); // leer también cuenta: es parte de resolver
    if (esc && esc.flag && esc.flag('reloj')) run.time -= dt; // el gran reloj vuelve a andar
    if ((escAmbT -= dt) <= 0) {
      escAmbT = 40 + Math.random() * 50;
      escAmb = { t: 0, dur: 3, y: (2.2 + Math.random() * 1.2) * T, dir: Math.random() < 0.5 ? 1 : -1, w: room().w * T };
      MD.audio.sfx('scratch');
    }
    if (escAmb && (escAmb.t += dt) > escAmb.dur) escAmb = null;
    if (dialog) return;
    if (transition) updateTransition(dt);
    else controlEscape(dt);
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 90 * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.y -= 14 * dt; f.t -= dt; }
    floaters = floaters.filter(f => f.t > 0);
    for (const tm of timers) { tm.t -= rawDt; if (tm.t <= 0) tm.fn(); }
    timers = timers.filter(tm => tm.t > 0);
    if (banner && (banner.t -= dt) <= 0) banner = null;
    if (message && (message.t -= dt) <= 0) message = null;
    lockMsgT = Math.max(0, lockMsgT - dt);
    shake = Math.max(0, shake - dt);
    if ((saveT += dt) > 2) { saveT = 0; saveProgress(); }
  }

  // Aviso de lo que bloquea (puerta cosida, escalera, montaplatos), como mucho cada 2,5 s
  function blockedSay(text) {
    if (!text || lockMsgT > 0) return;
    lockMsgT = 2.5;
    message = { text, t: 3 };
    MD.say(text);
  }

  function controlEscape(dt) {
    const rm = room();
    const ax = MD.input.axis();
    const len = Math.hypot(ax.x, ax.y);
    moving = len > 0;
    scrubbing = false;
    if (moving) {
      const ux = ax.x / len, uy = ax.y / len;
      const dist = 62 * 1.35 * Math.min(1, len) * dt;
      if (ux) moveBy(rm, ux * dist, 0, Math.abs(uy) < 0.2);
      if (uy) moveBy(rm, 0, uy * dist, Math.abs(ux) < 0.2);
      player.fx = ux;
      player.fy = uy;
    }
    const c = Math.floor(player.x / T), r = Math.floor((player.y - 3) / T);
    const ch = rm.map[r] && rm.map[r][c];
    if (ch >= '1' && ch <= '9' && doorOpen(rm, rm.doors[ch])) { startTransition(rm.doors[ch]); return; }
    // Recién llegado por una escalera o el montaplatos: medio segundo antes de poder volver (tecla aún pulsada)
    const settled = animT - (run.arrivedAt || -9) > 0.5;
    if (settled && ch === 'E' && rm.stairsUp && escPassage(rm, 'up').open) { takeStairs(rm, true); return; }
    if (settled && ch === 'U' && rm.stairsDown && escPassage(rm, 'down').open) { takeStairs(rm, false); return; }
    if (settled && ch === 'M' && rm.lift && escPassage(rm, 'lift').open) { takeLift(rm); return; }
    if (!moving) return;
    // Empujar contra una puerta cosida la corta (si llevas con qué) o dice qué hace falta
    const row = rm.map[Math.floor((player.y - 3 + player.fy * 10) / T)];
    const ahead = row && row[Math.floor((player.x + player.fx * 8) / T)];
    if (ahead >= '1' && ahead <= '9' && esc && escThread(rm, rm.doors[ahead])) {
      const res = esc.door(rm.id, rm.doors[ahead].to);
      if (res.cut) {
        lockMsgT = 0;
        message = { text: res.say || 'CORTAS EL HILO', t: 2.5 };
        MD.say(message.text);
        MD.audio.sfx('web');
        for (let i = 0; i < 10; i++) particles.push({ x: player.x + player.fx * 10, y: player.y - 8, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 30, life: 0.5, color: P.paper });
        saveProgress();
      } else blockedSay(res.say);
    } else if (ahead === 'U' || ahead === 'E' || ahead === 'M') {
      const kind = ahead === 'U' ? 'down' : ahead === 'E' ? 'up' : 'lift';
      const res = escPassage(rm, kind);
      if (!res.open) blockedSay(res.say);
    }
  }

  function control(dt) {
    const rm = room(), rs = rstate();
    const ax = MD.input.axis();
    const len = Math.hypot(ax.x, ax.y);
    scrubbing = MD.input.held('action') && !dash;
    if (dash) {
      const step = (fx.dashDistance / 0.15) * Math.min(dt, dash.t);
      if (dash.dx) moveBy(rm, dash.dx * step, 0, Math.abs(dash.dy) < 0.2);
      if (dash.dy) moveBy(rm, 0, dash.dy * step, Math.abs(dash.dx) < 0.2);
      particles.push({ x: player.x, y: player.y - 2, vx: 0, vy: 0, life: 0.2, color: P.ash });
      dash.t -= dt;
      if (dash.t <= 0) dash = null;
      moving = true;
    } else {
      moving = len > 0;
      if (moving) {
        const ux = ax.x / len, uy = ax.y / len;
        const speed = 62 * fx.speed * boost() * (scrubbing ? 0.6 : 1) * (player.slow > 0 ? 0.55 : 1) * Math.min(1, len);
        const dist = speed * dt;
        if (ux) moveBy(rm, ux * dist, 0, Math.abs(uy) < 0.2);
        if (uy) moveBy(rm, 0, uy * dist, Math.abs(ux) < 0.2);
        player.fx = ux;
        player.fy = uy;
      }
    }

    // ¿Puerta, escalera o nota bajo los pies?
    const c = Math.floor(player.x / T), r = Math.floor((player.y - 3) / T);
    const ch = rm.map[r] && rm.map[r][c];
    if (ch >= '1' && ch <= '9' && doorOpen(rm, rm.doors[ch])) { startTransition(rm.doors[ch]); return; }
    if (ch === 'E' && run.floorOpen[rm.floor]) { takeStairs(rm, true); return; }
    if (ch === 'U') { takeStairs(rm, false); return; }
    if (ch === 'M' && rm.lift && lv('llave')) { takeLift(rm); return; }
    // Avisar si se empuja la puerta cerrada de la torre
    const ahead = rm.map[Math.floor((player.y - 3 + player.fy * 10) / T)];
    const aheadCh = ahead && ahead[Math.floor((player.x + player.fx * 8) / T)];
    if (aheadCh >= '1' && aheadCh <= '9' && doorLocked(rm, rm.doors[aheadCh]) && lockMsgT <= 0) {
      lockMsgT = 3;
      message = { text: MD.meta.clockLevel < MD.CLOCK.length - 1 ? MD.TOWER_TEXT.clock : MD.TOWER_TEXT.attic, t: 3 };
    }
    const note = run.mode !== 'normal' ? null : rm.note || (rm.noteAfterBoss && run.bossDead ? rm.noteAfterBoss : null);
    if (note && !MD.meta.lore.includes(note.id)) {
      const nx = note.c * T + 8, ny = note.r * T + 10;
      if (Math.hypot(player.x - nx, player.y - ny) < 11) {
        MD.meta.lore.push(note.id);
        MD.state.save();
        MD.audio.sfx('paper');
        dialog = { title: MD.NOTES[note.id].title, text: MD.NOTES[note.id].text, note: true };
        return;
      }
    }

    const power = fx.power * boost();
    // Aspiradora, aura de vapor y estela de la pulidora: limpian al caminar
    if (moving) {
      for (const s of rs.stains) {
        if (s.remaining <= 0) continue;
        const d = Math.hypot(s.x - player.x, s.y - (player.y - 4));
        if (fx.vacuum && s.type === 'polvo' && d < 9) work(s, s.remaining, 'player');
        else if (fx.trail && d < fx.trail) work(s, power * dt, 'helper');
        else if (fx.aura && d < fx.aura) work(s, power * 0.5 * dt, 'helper');
      }
    }
    if (scrubbing) {
      const tipX = player.x + player.fx * 11, tipY = player.y - 4 + player.fy * 9;
      // La fregona también es la escoba: golpea a lo que tenga delante
      const reach = fx.radius + 6 + fx.shotRange;
      for (const cr of rs.creatures) {
        if (!cr.alive) continue;
        const d = Math.hypot(cr.x - tipX, cr.y - 4 - tipY);
        if (d <= reach) {
          const near = d <= fx.radius + 6;
          damageCreature(cr, fx.dps * boost() * dt * (near ? 1 : 0.6));
          if (!near && Math.floor(animT * 8) % 2) particles.push({ x: tipX + (cr.x - tipX) * Math.random(), y: tipY + (cr.y - 4 - tipY) * Math.random(), vx: 0, vy: 0, life: 0.15, color: P.paper });
        }
      }
      // Las fx.targets manchas más cercanas dentro del radio (distancia al cuadrado, sin ordenar todo)
      const r2 = fx.radius * fx.radius, near = [];
      for (const s of rs.stains) {
        if (s.remaining <= 0) continue;
        const d2 = (s.x - tipX) ** 2 + (s.y - tipY) ** 2;
        if (d2 <= r2) near.push({ s, d2 });
      }
      if (near.length > fx.targets) near.sort((a, b) => a.d2 - b.d2);
      const targets = near.slice(0, fx.targets).map(n => n.s);
      for (const s of targets) work(s, power * dt, 'player');
      if (targets.length && animT - lastScrubSfx > 0.16) { lastScrubSfx = animT; MD.audio.sfx('scrub'); }
    }
  }

  // ---- Contrarreloj: fantasma de la mejor ruta ----
  function loadGhost() {
    try {
      const g0 = MD.state.ghost(); // fantasma de la ranura abierta
      return g0 && Array.isArray(g0.frames) ? g0 : null;
    } catch { return null; }
  }

  // Un fotograma cada 0,1 s: el fotograma k es la posición en el instante k/10 (se graba antes de avanzar)
  function recordGhost(dt) {
    if (run.mode !== 'trial' || run.won) return;
    while (run.ghostLog.length <= run.elapsed * 10) {
      run.ghostLog.push([ROOM_INDEX[run.roomId], Math.round(player.x), Math.round(player.y), Math.sign(player.fx) + 1, Math.sign(player.fy) + 1]);
    }
  }

  function saveGhost() {
    MD.state.setGhost({ time: run.elapsed, frames: run.ghostLog }); // sin espacio: no pasa nada
  }

  // ---- Render ----
  function camera(rm) {
    const rw = rm.w * T, rh = rm.h * T;
    const cx = rw <= MD.W ? -(MD.W - rw) / 2 : MD.clamp(player.x - MD.W / 2, 0, rw - MD.W);
    const cy = rh <= MD.VIEW_H ? -(MD.VIEW_H - rh) / 2 : MD.clamp(player.y - 8 - MD.VIEW_H / 2, 0, rh - MD.VIEW_H);
    return { x: Math.round(cx), y: Math.round(cy) };
  }

  function render(c, frozen) {
    const rm = room(), rs = rstate(), meta = MD.meta;
    const cam = camera(rm);
    const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
    const sy = shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
    const ox = -cam.x + sx, oy = MD.HUD - cam.y + sy;
    const t = animT;

    c.save();
    c.beginPath();
    c.rect(0, MD.HUD, MD.W, MD.VIEW_H);
    c.clip();
    g.R(c, 0, MD.HUD, MD.W, MD.VIEW_H, P.ink);
    const bg = g.roomBg(rm);
    c.drawImage(bg.canvas, ox, oy);

    for (const d of Object.values(rm.doors)) g.drawDoor(c, d, rm, ox, oy, doorOpen(rm, d), doorLocked(rm, d));
    if (rm.downCells.length) g.drawStairsDown(c, rm.downCells, ox, oy, t);
    const open = !!run.floorOpen[rm.floor], found = meta.stairsFound.includes(rm.floor);
    rm.map[1].split('').forEach((ch, col) => {
      if (ch === 'R') g.drawGrandClock(c, col * T + ox, T + oy, 86400 - run.time, t);
      if (ch === 'R' && escaping() && !esc.flag('reloj') && g.drawStoppedHand) g.drawStoppedHand(c, col * T + ox, T + oy);
      if (ch === 'E' && !rm.mirror) g.drawShelfSecret(c, col * T + ox, T + oy, open, t, found);
    });
    if (rm.mirror && rm.secret) g.drawMirror(c, rm.secret.c * T + ox, T + oy, open, t);
    if (rm.liftCell) g.drawLift(c, rm.liftCell.c * T + ox, T + oy, lv('llave') > 0, t);
    if (rm.mosaic && rs.complete) g.drawMosaic(c, 18 * T + ox, 9 * T + oy);

    c.drawImage(g.stainLayer(rm, rs.stains), ox, oy);
    const left = rs.stains.length - rs.cleaned;
    if (!rs.complete && pct(rs) >= 0.9 && Math.floor(t * 2.5) % 2) {
      for (const s of rs.stains) if (s.remaining > 0) {
        for (const [dx, dy] of [[-7, -7], [6, -7], [-7, 6], [6, 6]]) g.R(c, s.x + ox + dx, s.y + oy + dy, 2, 1, P.gold2);
      }
    }
    // Hilos de la jefa: se ven siempre, hay que fregarlos para hacerla bajar
    const boss = rs.creatures.find(cr => cr.kind === 'madre' && cr.alive);
    if (boss && boss.hidden) {
      for (const s of rs.stains) if (s.anchor && s.remaining > 0) g.line(c, Math.round(s.x + ox), Math.round(s.y + oy), Math.round(boss.x + ox), Math.round(boss.y - 8 + oy), Math.floor(t * 6) % 2 ? P.paper : P.ash);
    }
    const note = run.mode !== 'normal' ? null : rm.note || (rm.noteAfterBoss && run.bossDead ? rm.noteAfterBoss : null);
    if (note && !meta.lore.includes(note.id)) g.drawNote(c, note.c * T + 8 + ox, note.r * T + 8 + oy, t);
    for (const d of rs.decor) if (d.kind === 'trap') g.drawTrap(c, d.x + ox, d.y + oy, true);
    if (escaping()) drawEscapeWorld(c, rm, ox, oy, t, frozen);

    // Corriente de aire hacia la escalera la primera vez
    if (open && rm.secret && !found) {
      for (let i = 0; i < 6; i++) {
        const k = (t * 0.6 + i / 6) % 1;
        g.R(c, rm.secret.c * T + 12 + ox + Math.sin(t * 3 + i) * 10, (2 + 5 * (1 - k)) * T + oy, 1, 1, P.ash);
      }
    }

    if (fx.aura && moving && !frozen) {
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * (fx.trail || fx.aura);
        g.R(c, player.x + ox + Math.cos(a) * d, player.y - 4 + oy + Math.sin(a) * d * 0.7, 1, 1, i ? P.blue3 : P.paper);
      }
    }

    // Fantasma del contrarreloj
    if (ghost && run.mode === 'trial' && !frozen) {
      const fr = ghost.frames[Math.floor(run.elapsed * 10)];
      if (fr && fr[0] === ROOM_INDEX[rm.id]) g.drawGhost(c, fr[1] + ox, fr[2] + oy, fr[3] - 1, fr[4] - 1, t);
    }

    const sprites = bg.talls.map(s => ({ y: s.sortY, draw: () => g.tallSprite(c, s, ox, oy, t) }));
    const heroBlink = player.inv > 0 && player.flash <= 0 && Math.floor(t * 20) % 2;
    sprites.push({ y: player.y, draw: () => {
      if (player.flash > 0 && Math.floor(t * 20) % 2) g.drawHeroFlash(c, player.x + ox, player.y + oy, player.fx, player.fy);
      else if (!heroBlink) g.drawHero(c, player.x + ox, player.y + oy, player.fx, player.fy, moving && !frozen, scrubbing && !frozen, t, lv('cabezal'));
    } });
    for (const h of helpers) {
      if (h.kind === 'cat') sprites.push({ y: h.y, draw: () => g.drawCat(c, h.x + ox, h.y + oy, t, h.working, h.fx) });
      else sprites.push({ y: h.y, draw: () => (h.kind === 'robot' ? g.drawRobot : g.drawMini)(c, h.x + ox, h.y + oy, t, h.working) });
    }
    for (const cr of rs.creatures) if (cr.alive) sprites.push({ y: cr.y, draw: () => g.drawCreature(c, cr, ox, oy, t) });
    sprites.sort((a, b) => a.y - b.y).forEach(s => s.draw());
    for (const w of webs) g.drawWeb(c, w.x + ox, w.y + oy, t);

    for (const p of particles) g.R(c, p.x + ox, p.y + oy, 1, 1, p.color);

    // Luz: cuarto oscuro en rojo y ático a oscuras (farol + velas)
    if (rm.redLight) g.dither(c, 0, MD.HUD, MD.W, MD.VIEW_H, 0.3, P.wine1);
    // En La última hebra el farol siempre alumbra al menos 6 casillas: hay que poder ver lo que se busca
    const lightR = run.mode === 'escape' ? Math.max(fx.light, 6) : fx.light;
    if (rm.floor === 2 && lightR < 99) {
      const lights = [{ x: player.x + ox, y: player.y - 8 + oy, r: lightR * T }];
      for (const s of bg.talls) if (s.type === 'L') lights.push({ x: s.x + 8 + ox, y: s.y + oy, r: 40 });
      for (const k of rm.downCells.slice(0, 1)) lights.push({ x: ox + 8, y: k.r * T + 16 + oy, r: 20 });
      g.darkness(c, lights, MD.HUD, MD.VIEW_H);
    }

    for (const f of floaters) font.draw(c, f.text, f.x + ox, f.y + oy, f.color, { align: 'center', shadow: P.ink });

    if (fx.dashCooldown && run.dashCd > 0 && !frozen) {
      g.R(c, player.x + ox - 6, player.y + oy + 2, 12, 2, P.ink);
      g.R(c, player.x + ox - 6, player.y + oy + 2, Math.round(12 * (1 - run.dashCd / fx.dashCooldown)), 2, P.blue2);
    }

    if (lv('brujula') && !rs.complete && pct(rs) >= 0.8) {
      let best = null, bd = Infinity;
      for (const s of rs.stains) if (s.remaining > 0) { const d = Math.hypot(s.x - player.x, s.y - player.y); if (d < bd) { bd = d; best = s; } }
      if (best && bd > 20) g.drawArrow(c, player.x + ox, player.y - 8 + oy, Math.atan2(best.y - player.y + 8, best.x - player.x), P.gold2);
    }

    let infoY = MD.HUD + 6;
    if (boss) {
      g.R(c, 60, MD.HUD + 3, 200, 6, P.ink);
      g.R(c, 61, MD.HUD + 4, Math.round(198 * Math.max(0, boss.hp / boss.maxHp)), 4, boss.hidden ? P.stone : P.wine3);
      font.draw(c, boss.hidden ? 'LA TEJEDORA (ESCONDIDA)' : 'LA TEJEDORA', MD.W / 2, MD.HUD + 11, P.bone, { align: 'center', shadow: P.ink });
      infoY += 18;
    }
    if (run.streak >= 3) {
      const mult = Math.min(fx.streakCap, 1 + 0.05 * (run.streak - 1));
      const fade = 1 - (run.elapsed - run.lastClean) / MD.STREAK_WINDOW;
      font.draw(c, `RACHA ${run.streak}  x${mult.toFixed(2).replace('.', ',')}`, 6, infoY, P.gold3, { shadow: P.ink });
      g.R(c, 6, infoY + 9, Math.round(60 * MD.clamp(fade, 0, 1)), 2, P.gold2);
      infoY += 14;
    }
    if (run.fever > 0) {
      font.draw(c, `FIEBRE ${Math.ceil(run.fever)}`, 6, infoY, Math.floor(t * 8) % 2 ? P.wine4 : P.gold2, { shadow: P.ink });
      infoY += 12;
    }

    if (banner) {
      const big = !banner.small;
      const by = MD.HUD + (boss ? 40 : big ? 24 : 10);
      font.draw(c, banner.text, MD.W / 2, by, big ? P.gold2 : P.bone, { align: 'center', scale: big && banner.text.length <= 24 ? 2 : 1, shadow: P.wine1 });
    }

    let hint = null;
    const near = escaping() && !frozen && !dialog ? escNearest() : null;
    if (message) hint = message.text;
    else if (escaping()) hint = near ? `ESPACIO: ${(near.name || '').toUpperCase()}` : null;
    else if (meta.stats.loops === 1 && !run.firstClean) hint = 'MANTÉN ESPACIO (O A) PARA FREGAR';
    else if (meta.stats.loops === 1 && run.roomId === 'vestibulo' && !rs.complete) hint = 'LIMPIA EL 100 % PARA ABRIR LAS PUERTAS';
    else if (rm.floor >= 1 && alive(rm.id) && !meta.stats.firstFight) hint = 'FRIEGA A LOS BICHOS PARA ECHARLOS: CADA MORDISCO TE QUITA SEGUNDOS';
    if (hint) {
      const lines = font.wrap(hint, 50);
      const h = lines.length * 10 + 6;
      g.dither(c, 0, MD.H - h - 2, MD.W, h + 2, 0.75, P.ink);
      lines.forEach((l, i) => font.draw(c, l, MD.W / 2, MD.H - h + 2 + i * 10, P.bone, { align: 'center' }));
    }

    if (run.fever > 0 && !frozen) {
      g.dither(c, 0, MD.HUD, 4, MD.VIEW_H, 0.5, P.gold2);
      g.dither(c, MD.W - 4, MD.HUD, 4, MD.VIEW_H, 0.5, P.gold2);
    }
    if (transition) {
      const k = transition.phase === 'out' ? transition.t / 0.16 : 1 - transition.t / 0.16;
      g.dither(c, 0, MD.HUD, MD.W, MD.VIEW_H, k, P.ink);
    }
    if (run.time <= 10 && !frozen && !run.won) {
      const pulse = 0.25 + 0.15 * Math.sin(t * Math.PI * 2);
      g.dither(c, 0, MD.HUD, MD.W, 6, pulse, P.wine2);
      g.dither(c, 0, MD.H - 6, MD.W, 6, pulse, P.wine2);
    }
    if (run.won) g.dither(c, 0, MD.HUD, MD.W, MD.VIEW_H, Math.min(0.5, (1.4 - run.slowmo) * 0.4), P.gold3);
    if (showPlan && !frozen) drawPlan(c, MD.W - 170, MD.HUD + 6, true);
    c.restore();

    renderHud(c, rm, rs, left);
    if (dialog) renderDialog(c);
  }

  // Plano del piso actual: % de cada sala, sala actual y escaleras conocidas
  function drawPlan(c, x, y, compact) {
    const s = 4, w = 41 * s, h = 23 * s;
    g.dither(c, x - 3, y - 3, w + 6, h + 6, 0.85, P.ink);
    g.R(c, x - 3, y - 3, w + 6, 1, P.gold0);
    g.R(c, x - 3, y + h + 2, w + 6, 1, P.gold0);
    const floor = room().floor;
    const rooms = ROOMS.filter(r => r.floor === floor && r.plan);
    const center = r => [x + (r.plan[0] + r.plan[2] / 2) * s, y + (r.plan[1] + r.plan[3] / 2) * s];
    for (const r of rooms) for (const d of Object.values(r.doors)) {
      const o = BY_ID[d.to];
      if (o && o.plan && r.id < o.id) { const [ax, ay] = center(r), [bx, by] = center(o); g.line(c, Math.round(ax), Math.round(ay), Math.round(bx), Math.round(by), doorOpen(r, d) ? P.mauve : P.dusk); }
    }
    for (const r of rooms) {
      const rs = rstate(r.id);
      const [px, py, pw, ph] = r.plan.map(v => v * s);
      const done = pct(rs);
      g.R(c, x + px, y + py, pw, ph, rs.complete ? P.green0 : P.shadow);
      g.R(c, x + px, y + py + ph - 3, Math.round(pw * done), 3, rs.complete ? P.clean : P.gold1);
      if (r.id === run.roomId && Math.floor(animT * 3) % 2 === 0) {
        g.R(c, x + px, y + py, pw, 1, P.gold2); g.R(c, x + px, y + py + ph - 1, pw, 1, P.gold2);
        g.R(c, x + px, y + py, 1, ph, P.gold2); g.R(c, x + px + pw - 1, y + py, 1, ph, P.gold2);
      }
      if (!compact || pw >= 24) font.draw(c, `${Math.floor(done * 100)}%`, x + px + pw / 2, y + py + 4, rs.complete ? P.clean : P.bone, { align: 'center' });
      if (r.stairsUp && MD.meta.stairsFound.includes(floor)) font.draw(c, '↑', x + px + pw - 6, y + py + 4, run.floorOpen[floor] ? P.gold2 : P.mauve);
      if (r.stairsDown) font.draw(c, '↓', x + px + 1, y + py + 4, P.mauve);
      if (alive(r.id) && pw >= 16) g.R(c, x + px + pw - 4, y + py + ph - 7, 2, 2, P.wine3);
    }
    font.draw(c, MD.FLOOR_NAMES[floor], x + 2, y + h - 8, P.mauve);
  }

  // ---- Modo escape: objetos, hilos y HUD ----
  function drawEscapeWorld(c, rm, ox, oy, t, frozen) {
    const flashOn = MD.meta.settings.shake !== false;
    for (const o of esc.at(rm.id)) {
      const x = o.c * T + 8 + ox, y = o.r * T + 8 + oy;
      if (o.id === 'capullo' && g.drawCocoon) g.drawCocoon(c, x, y + 6, t, true);
      if (o.kind === 'take' && g.drawEscapeItem) { g.drawEscapeItem(c, o, x, y, t); continue; }
      if (esc.solved(o.id)) continue;
      // Destello: cuatro puntos que giran (sin destellos, un punto fijo)
      if (flashOn && !frozen) {
        const a = t * 2.4 + o.c;
        for (let k = 0; k < 4; k++) {
          const ang = a + (k * Math.PI) / 2;
          g.R(c, Math.round(x + Math.cos(ang) * 6), Math.round(y + Math.sin(ang) * 4), 1, 1, k % 2 ? P.gold3 : P.paper);
        }
      } else g.R(c, x, y, 2, 2, P.gold2);
    }
    // Hilos sobre las puertas cosidas
    for (const d of Object.values(rm.doors)) {
      const th = escThread(rm, d);
      if (th && g.drawThread) g.drawThread(c, d, rm, ox, oy, th, t);
    }
    // La sombra de La Tejedora cruza la pared del fondo (sin destellos, solo se oye)
    if (escAmb && flashOn && g.drawSpiderShadow) {
      const k = escAmb.t / escAmb.dur;
      const x = escAmb.dir > 0 ? -10 + (escAmb.w + 20) * k : escAmb.w + 10 - (escAmb.w + 20) * k;
      g.drawSpiderShadow(c, x + ox, escAmb.y + oy, t);
    }
    // Hilo de plata en la puerta principal hasta la despedida
    if (rm.id === 'vestibulo' && !esc.flag('despedida')) {
      for (let k = 0; k < 4; k++) g.line(c, 9 * T + ox + 2, 9 * T + oy + 3 + k * 3, 11 * T + ox - 2, 9 * T + oy + 1 + ((k * 5) % 11), k % 2 ? P.paper : P.bone);
    }
  }

  function renderEscapeHud(c, rm) {
    g.R(c, 0, 0, MD.W, MD.HUD, P.ink);
    g.R(c, 0, MD.HUD - 1, MD.W, 1, P.dusk);
    const s = esc.state;
    const e = Math.floor(s.t);
    const clock = `${Math.floor(e / 3600)}:${String(Math.floor(e / 60) % 60).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
    font.draw(c, clock, 4, 4, P.clean, { scale: 2, shadow: P.ink });
    const hints = esc.hintsUsed ? esc.hintsUsed() : 0;
    if (hints) font.draw(c, `+${hints * 2} MIN`, 104, 11, P.wine4);
    let name = rm.name;
    if (name.length > 17) name = name.replace('Cuarto de los ', '').replace('Cuarto de las ', '').replace('Cuarto del ', '').replace('Cuarto de ', '').replace(' de retratos', '').replace('Sala de ', '');
    font.draw(c, name.slice(0, 17), 104, 3, P.bone);
    // Mochila: 8 huecos arriba a la derecha (el elegido, recuadrado en dorado)
    const items = s.items;
    for (let i = 0; i < MD.ESCAPE_LIMITS.MAX_ITEMS; i++) {
      const x = 212 + i * 13, y = 2;
      g.R(c, x, y, 12, 12, P.shadow);
      const id = items[i];
      if (!id) continue;
      if (g.drawItemIcon) g.drawItemIcon(c, id, x + 2, y + 2);
      else font.draw(c, MD.ESCAPE.items[id].name[0].toUpperCase(), x + 3, y + 3, P.gold3);
      if (s.held === id) { g.R(c, x, y, 12, 1, P.gold2); g.R(c, x, y + 11, 12, 1, P.gold2); g.R(c, x, y, 1, 12, P.gold2); g.R(c, x + 11, y, 1, 12, P.gold2); }
    }
  }

  function renderHud(c, rm, rs, left) {
    if (escaping()) { renderEscapeHud(c, rm); return; }
    const meta = MD.meta;
    g.R(c, 0, 0, MD.W, MD.HUD, P.ink);
    g.R(c, 0, MD.HUD - 1, MD.W, 1, P.dusk);
    const urgent = run.time <= 10;
    if (run.mode === 'trial') {
      const e = run.elapsed;
      const txt = `${Math.floor(e / 60)}:${String(Math.floor(e % 60)).padStart(2, '0')}.${String(Math.floor((e % 1) * 100)).padStart(2, '0')}`;
      // El contrarreloj también tiene límite (5:00 menos los mordiscos): parpadea en los últimos 30 s
      const late = run.time <= 30;
      font.draw(c, txt, 4, 4, late && Math.floor(animT * 4) % 2 ? P.wine4 : late ? P.wine3 : P.clean, { scale: 2, shadow: P.ink });
    } else {
      font.draw(c, MD.clockText(run.time), 4, 4, urgent && Math.floor(animT * 4) % 2 ? P.wine4 : urgent ? P.wine3 : player.flash > 0 ? P.wine4 : P.gold2, { scale: 2, shadow: P.wine0 });
    }
    c.drawImage(g.coinIcon, 106, 3);
    font.draw(c, MD.fmt(meta.coins), 115, 3, P.gold3);
    c.drawImage(g.gearIcon, 106, 11);
    font.draw(c, String(meta.gears), 115, 11, P.bone);
    const percent = Math.floor(pct(rs) * 100);
    const bugs = alive(rm.id);
    const status = rs.complete ? '100 %' : bugs ? `BICHOS ${bugs}` : percent >= 90 ? `QUEDAN ${left}` : `${percent} %`;
    // El nombre se recorta para no pisar el estado de la sala
    const space = Math.floor((316 - 168 - font.measure(status) - 6) / 6);
    let name = rm.name;
    if (name.length > space) name = name.replace('Cuarto de los ', '').replace('Cuarto de las ', '').replace('Cuarto del ', '').replace('Cuarto de ', '').replace('Dormitorio ', 'Dorm. ').replace(' de retratos', '').replace('Sala de ', '');
    if (name.length > space) name = name.slice(0, space - 1) + '.';
    font.draw(c, name, 168, 3, P.bone);
    font.draw(c, status, 316, 3, rs.complete ? P.clean : bugs ? P.wine4 : percent >= 90 ? P.gold2 : P.ash, { align: 'right' });
    g.R(c, 168, 12, 148, 4, P.dusk);
    g.R(c, 168, 12, Math.round(148 * pct(rs)), 4, rs.complete ? P.clean : P.gold1);
  }

  function renderDialog(c) {
    const lines = font.wrap(dialog.text, 42);
    const h = 34 + lines.length * 10;
    const y = Math.round((MD.H - h) / 2);
    g.dither(c, 0, 0, MD.W, MD.H, 0.5, P.ink);
    g.box(c, 26, y, 268, h, dialog.note ? P.paper : P.night, P.gold1);
    const ink = dialog.note ? P.wood1 : P.bone;
    font.draw(c, dialog.title, MD.W / 2, y + 8, dialog.note ? P.wine2 : P.gold2, { align: 'center' });
    lines.forEach((l, i) => font.draw(c, l, 36, y + 22 + i * 10, ink));
    font.draw(c, 'ESPACIO: SEGUIR', MD.W / 2, y + h - 10, dialog.note ? P.mauve : P.ash, { align: 'center' });
  }

  // Registro del bucle para las métricas de las pruebas (§8.4). Se guarda también a mitad de bucle
  // (meta.runSnap): si el juego se cierra sin llegar a medianoche, el bucle no se pierde de la historia.
  function snapshot() {
    const meta = MD.meta;
    return {
      loop: run.loop, clock: run.duration, used: Math.round(run.elapsed), rooms: run.roomsCleared,
      earned: Math.round(run.earned), gears: run.newGears, streak: run.bestStreak, at: Math.round(meta.stats.playTime), buys: [],
    };
  }

  function saveProgress() {
    if (run && run.mode === 'escape') {
      if (esc && esc.setPos) esc.setPos(run.roomId, player.x, player.y);
      if (escHooks.onSave) escHooks.onSave();
      return;
    }
    if (run && run.mode === 'normal' && MD.meta.inRun) MD.meta.runSnap = snapshot();
    MD.state.save();
  }

  function endRun() {
    const meta = MD.meta;
    meta.inRun = false;
    delete meta.runSnap;
    if (run.mode === 'normal') {
      meta.stats.history.push(snapshot());
      if (meta.stats.history.length > 300) meta.stats.history.shift();
    }
    let trialRecord = false;
    if (run.won) {
      if (!meta.won) { meta.won = true; meta.stats.wonAt = Math.round(meta.stats.playTime); meta.stats.wonLoop = run.loop; }
      if (run.mode === 'trial') {
        const best = meta.trial && meta.trial.best;
        if (best == null || run.elapsed < best) {
          meta.trial = { best: run.elapsed, splits: run.splits.slice() };
          saveGhost();
          trialRecord = true;
        }
      }
    }
    MD.state.save();
    showPlan = false;
    return {
      mode: run.mode, loop: run.loop, earned: run.earned, counts: { ...run.counts }, cleaned: run.cleaned,
      roomsCleared: run.roomsCleared, newGears: run.newGears, records: run.records.slice(), kills: run.kills, bitten: run.bitten,
      bestStreak: run.bestStreak, floorOpen: !!run.floorOpen[0], floorOpen1: !!run.floorOpen[1], sealEarned: run.sealEarned, feverCount: run.feverCount,
      won: run.won, elapsed: run.elapsed, timeLeft: run.time, splits: run.splits.slice(), trialRecord, autoNote: run.autoNote, maxFloor: Math.max(...[...run.visited].map(id => BY_ID[id].floor)),
    };
  }

  // ---- Utilidades de depuración (consola y pruebas automáticas) ----
  function warp(id) {
    const rm = BY_ID[id];
    const cell = rm.cells[Math.floor(rm.cells.length / 2)];
    enterRoom(id, { x: cell.c * T + 8, y: cell.r * T + 12, fx: 0, fy: 1 });
  }
  function clearRoom(id) {
    const rs = rstate(id);
    for (const cr of rs.creatures) cr.alive = false;
    for (const s of rs.stains) if (s.remaining > 0) { s.remaining = 0; s.stage = 0; rs.cleaned++; }
    g.markStains(id);
    checkRoom(id);
  }

  // Pinta por adelantado el fondo de una sala por llamada (en menús): sin tirones al entrar en salas nuevas
  let warmI = 0;
  function prewarm() {
    if (warmI < ROOMS.length) g.roomBg(ROOMS[warmI++]);
  }

  MD.play = {
    prewarm,
    newRun,
    update,
    render,
    endRun,
    drawPlan,
    tryDash,
    togglePlan,
    saveProgress,
    won: () => Boolean(run && run.won),
    autoNote: () => (run ? run.autoNote : null),
    hasDialog: () => Boolean(dialog),
    closeDialog: () => { dialog = dialogQueue.shift() || null; MD.audio.sfx('select'); },
    // Modo escape (spec 004)
    interact,
    escapeResult: (o, res) => afterEscape(o, res),
    escape: () => (escaping() ? esc : null),
    escNearest: () => (escaping() ? escNearest() : null),
    showDialog,
    floor: () => (run ? room().floor : 0),
    mode: () => (run ? run.mode : 'normal'),
    rooms: ROOMS,
    debug: () => ({
      run, player, room: run && room(), byId: BY_ID, solid: (rm, c, r) => solid(rm, c, r), dialog, helpers, fx,
      doorOpen: (rm, d) => doorOpen(rm, d), towerUnlocked, warp, clearRoom, alive,
    }),
  };
})();
