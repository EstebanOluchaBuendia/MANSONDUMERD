'use strict';
// Juego: un bucle de la mansión. Todo lo de aquí se regenera desde cero en cada bucle;
// solo MD.meta (monedas, engranajes, mejoras, descubrimientos) sobrevive.
(() => {
  const T = MD.T, P = MD.PAL;
  const lv = id => MD.state.lv(id);
  const font = MD.font;
  const g = MD.gfx;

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
    let secret = null;
    def.map.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'E') secret ||= { c, r }; }));
    return { ...def, w, h, doors, secret };
  }
  const ROOMS = MD.ROOMS.map(parseRoom);
  const BY_ID = Object.fromEntries(ROOMS.map(r => [r.id, r]));

  function makeStains(room) {
    const rnd = MD.rng(room.seed);
    const banned = new Set();
    const ban = (c, r) => banned.add(`${c},${r}`);
    for (const d of Object.values(room.doors)) d.inward.forEach(k => ban(k.c, k.r));
    if (room.start) for (let dc = -1; dc <= 2; dc++) ban(room.start[0] + dc, room.start[1]);
    if (room.note) ban(room.note.c, room.note.r);
    if (room.secret) { ban(room.secret.c, 2); ban(room.secret.c + 1, 2); }
    const cells = [];
    for (let r = 2; r < room.h - 1; r++) for (let c = 1; c < room.w - 1; c++) {
      if ('.a'.includes(room.map[r][c]) && !banned.has(`${c},${r}`)) cells.push({ c, r });
    }
    MD.shuffle(cells, rnd);
    const types = [];
    for (const [type, n] of Object.entries(room.stains)) for (let i = 0; i < n; i++) types.push(type);
    MD.shuffle(types, rnd);
    return types.slice(0, cells.length).map((type, i) => {
      const { c, r } = cells[i];
      const work = MD.STAINS[type].work;
      return { type, c, r, x: c * T + 8 + Math.floor(rnd() * 5) - 2, y: r * T + 8 + Math.floor(rnd() * 5) - 2, variant: Math.floor(rnd() * 4), work, remaining: work, stage: 3 };
    });
  }

  // ---- Estado del bucle ----
  let run = null, player = null, robot = null;
  let particles = [], floaters = [], timers = [];
  let banner = null, message = null, dialog = null, transition = null;
  let shake = 0, animT = 0, scrubbing = false, moving = false, lastScrubSfx = 0, lastTick = -1, saveT = 0;

  const room = () => BY_ID[run.roomId];
  const rstate = id => run.rooms[id || run.roomId];

  function newRun() {
    const meta = MD.meta;
    meta.stats.loops++;
    meta.inRun = true;
    const duration = MD.CLOCK[meta.clockLevel];
    run = {
      loop: meta.stats.loops, duration, time: duration, elapsed: 0, roomId: 'vestibulo',
      rooms: {}, earned: 0, counts: {}, cleaned: 0, roomsCleared: 0, newGears: 0, records: [],
      streak: 0, bestStreak: 0, lastClean: -9, floorOpen: false, visited: new Set(['vestibulo']), firstClean: false,
    };
    for (const r of ROOMS) run.rooms[r.id] = { stains: makeStains(r), cleaned: 0, complete: false };
    const v = BY_ID.vestibulo;
    player = { x: (v.start[0] + 1) * T, y: v.start[1] * T + 12, fx: 0, fy: -1 };
    robot = lv('robot') ? { x: player.x + 18, y: player.y, path: [], target: null, cd: 0, working: false } : null;
    particles = []; floaters = []; timers = [];
    banner = { text: 'VESTÍBULO', t: 1.4, small: true };
    message = null; dialog = null; transition = null;
    shake = 0; lastTick = -1; saveT = 0;
    g.resetStains();
    MD.state.save();
    MD.audio.tempo(1);
    MD.say(`Bucle ${run.loop}. Son las ${MD.clockText(duration)}.`);
  }

  // ---- Colisión por tiles ----
  function doorOpen(rm, door) {
    return rstate(rm.id).complete || rstate(door.to).complete;
  }

  function solid(rm, c, r) {
    if (c < 0 || r < 0 || c >= rm.w || r >= rm.h) return true;
    const ch = rm.map[r][c];
    if (ch === '.' || ch === 'a') return false;
    if (ch >= '1' && ch <= '9') return !doorOpen(rm, rm.doors[ch]);
    if (ch === 'E') return !run.floorOpen;
    return true;
  }

  // Caja de colisión de los pies: 10×6 px
  function boxFree(rm, x, y) {
    const l = Math.floor((x - 5) / T), r = Math.floor((x + 4.9) / T);
    const t = Math.floor((y - 6) / T), b = Math.floor((y - 0.1) / T);
    return !solid(rm, l, t) && !solid(rm, r, t) && !solid(rm, l, b) && !solid(rm, r, b);
  }

  // Mueve en un eje; si choca y se va recto, desliza hacia el hueco más cercano (entrar por puertas sin precisión).
  function moveBy(rm, dx, dy, nudge) {
    const nx = player.x + dx, ny = player.y + dy;
    if (boxFree(rm, nx, ny)) { player.x = nx; player.y = ny; return; }
    if (!nudge) return;
    const step = Math.abs(dx || dy);
    for (let k = 1; k <= 7; k++) {
      for (const s of [1, -1]) {
        const px = dy ? s * k : 0, py = dx ? s * k : 0;
        if (boxFree(rm, nx + px, ny + py) && boxFree(rm, player.x + Math.sign(px), player.y + Math.sign(py))) {
          player.x += Math.sign(px) * Math.min(step, k);
          player.y += Math.sign(py) * Math.min(step, k);
          return;
        }
      }
    }
  }

  // ---- Limpieza y pago ----
  function work(stain, amount, byRobot) {
    if (stain.remaining <= 0) return;
    stain.remaining = Math.max(0, stain.remaining - amount);
    const stage = stain.remaining <= 0 ? 0 : Math.ceil((stain.remaining / stain.work) * 3);
    if (stage !== stain.stage) { stain.stage = stage; g.markStains(run.roomId); }
    if (stain.remaining <= 0) cleaned(stain, byRobot);
  }

  function cleaned(stain, byRobot) {
    const rm = room(), rs = rstate();
    let mult = 1;
    if (!byRobot) {
      run.streak = run.elapsed - run.lastClean <= MD.STREAK_WINDOW ? run.streak + 1 : 1;
      run.lastClean = run.elapsed;
      run.bestStreak = Math.max(run.bestStreak, run.streak);
      mult = Math.min(1.5 + 0.25 * lv('racha'), 1 + 0.05 * (run.streak - 1));
    }
    // Se cobra al instante: no hay nada que vender.
    const pay = MD.STAINS[stain.type].value * MD.FLOOR_MULT[rm.floor] * mult * (1 + 0.1 * lv('tarifa'));
    MD.meta.coins += pay;
    MD.meta.stats.earned += pay;
    MD.meta.stats.cleaned++;
    run.earned += pay;
    run.counts[stain.type] = (run.counts[stain.type] || 0) + 1;
    run.cleaned++;
    rs.cleaned++;
    run.firstClean = true;
    floaters.push({ x: stain.x, y: stain.y - 6, text: `+${pay < 10 ? pay.toFixed(1).replace('.', ',').replace(',0', '') : MD.fmt(pay)}`, color: MD.STAINS[stain.type].color, t: 0.9 });
    for (let i = 0; i < 7; i++) {
      particles.push({ x: stain.x, y: stain.y, vx: (Math.random() - 0.5) * 50, vy: -10 - Math.random() * 30, life: 0.3 + Math.random() * 0.25, color: i % 2 ? P.clean : MD.STAINS[stain.type].color });
    }
    MD.audio.sfx('clean', stain.type, byRobot ? 0 : run.streak);
    if (rs.cleaned >= rs.stains.length) completeRoom(rm);
  }

  function completeRoom(rm) {
    const rs = rstate(rm.id), meta = MD.meta;
    rs.complete = true;
    run.roomsCleared++;
    banner = { text: '¡IMPECABLE!', t: 1.6 };
    shake = 0.25;
    MD.audio.sfx('complete');
    MD.say(`${rm.name} impecable. Puertas abiertas.`);
    for (let i = 0; i < 30; i++) {
      particles.push({ x: player.x + (Math.random() - 0.5) * 120, y: player.y - 20 + (Math.random() - 0.5) * 60, vx: 0, vy: -15 - Math.random() * 20, life: 0.6 + Math.random() * 0.6, color: i % 3 ? P.clean : P.gold3 });
    }
    const prev = meta.stats.roomRecords[rm.id];
    if (prev == null || run.elapsed < prev) {
      meta.stats.roomRecords[rm.id] = run.elapsed;
      run.records.push({ name: rm.name, t: run.elapsed, prev });
    }
    if (!meta.clearedOnce.includes(rm.id)) {
      meta.clearedOnce.push(rm.id);
      meta.gears++;
      run.newGears++;
      timers.push({ t: 0.55, fn: () => {
        MD.audio.sfx('gear');
        floaters.push({ x: player.x, y: player.y - 22, text: '+1 @', color: P.bone, t: 1.4 });
        message = { text: 'BAJO LA MUGRE HABÍA UNA PIEZA DEL RELOJ: +1 ENGRANAJE', t: 3.5 };
      } });
    }
    const floorRooms = ROOMS.filter(r => r.floor === rm.floor);
    if (floorRooms.every(r => rstate(r.id).complete)) completeFloor(rm.floor);
    MD.state.save();
  }

  function completeFloor(floor) {
    const meta = MD.meta;
    run.floorOpen = true;
    if (!meta.floorsDone.includes(floor)) {
      meta.floorsDone.push(floor);
      meta.gears += 2;
      run.newGears += 2;
    }
    timers.push({ t: 1.2, fn: () => {
      MD.audio.sfx('rumble');
      shake = 0.7;
      message = meta.stairsFound.includes(floor)
        ? { text: 'LA ESCALERA DE LA BIBLIOTECA SE HA ABIERTO', t: 4 }
        : { text: 'ALGO SE HA MOVIDO EN LA PLANTA BAJA...', t: 5 };
      MD.say('Algo se ha movido en la planta baja.');
    } });
  }

  function useStairs() {
    const meta = MD.meta, first = !meta.stairsFound.includes(0);
    player.y = 2 * T + 14;
    player.fy = 1;
    if (first) {
      meta.stairsFound.push(0);
      MD.state.save();
      MD.audio.sfx('gear');
      dialog = { title: MD.STAIRS_TEXT.title, text: MD.STAIRS_TEXT.first };
    } else {
      message = { text: MD.STAIRS_TEXT.again.toUpperCase(), t: 3 };
    }
  }

  // ---- Robot: busca la mancha de polvo o barro más cercana por BFS ----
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

  function updateRobot(dt) {
    if (!robot) return;
    const rm = room(), rs = rstate();
    robot.working = false;
    if (robot.target && robot.target.remaining <= 0) { robot.target = null; robot.path = []; }
    robot.cd -= dt;
    if (!robot.target && robot.cd <= 0) {
      robot.cd = 0.35;
      const here = { c: MD.clamp(Math.floor(robot.x / T), 1, rm.w - 2), r: MD.clamp(Math.floor((robot.y - 4) / T), 2, rm.h - 2) };
      const res = bfs(rm, here);
      let best = null, bestD = Infinity;
      for (const s of rs.stains) {
        if (s.remaining <= 0 || !MD.STAINS[s.type].robot) continue;
        const d = res.dist[s.r * rm.w + s.c];
        if (d >= 0 && d < bestD) { best = s; bestD = d; }
      }
      if (best) { robot.target = best; robot.path = pathTo(rm, res, best.c, best.r); }
      else if (Math.hypot(player.x - robot.x, player.y - robot.y) > 30) {
        const pc = Math.floor(player.x / T), pr = Math.floor((player.y - 3) / T);
        if (res.dist[pr * rm.w + pc] > 0) robot.path = pathTo(rm, res, pc, pr).slice(0, -1);
      }
    }
    const next = robot.path[0];
    if (next) {
      const d = Math.hypot(next.x - robot.x, next.y - robot.y), step = 42 * dt;
      if (d <= step) { robot.x = next.x; robot.y = next.y; robot.path.shift(); }
      else { robot.x += ((next.x - robot.x) * step) / d; robot.y += ((next.y - robot.y) * step) / d; }
    } else if (robot.target) {
      robot.working = true;
      work(robot.target, 0.6 * Math.pow(1.8, lv('robot') - 1) * dt, true);
    }
  }

  // ---- Cambio de sala ----
  function startTransition(door) {
    transition = { t: 0, phase: 'out', door };
    MD.audio.sfx('door');
  }

  function enterRoom(id, doorId) {
    run.roomId = id;
    const rm = BY_ID[id];
    const a = rm.doors[doorId].arrival;
    player.x = a.x;
    player.y = a.y;
    player.fx = a.fx;
    player.fy = a.fy;
    if (robot) Object.assign(robot, { x: a.x - a.fx * 4, y: a.y - a.fy * 4, path: [], target: null, cd: 0.3 });
    particles = [];
    if (!run.visited.has(id)) {
      run.visited.add(id);
      banner = { text: rm.name.toUpperCase(), t: 1.4, small: true };
    }
    MD.say(`${rm.name}. ${Math.floor((rstate().cleaned / rstate().stains.length) * 100)} por ciento limpio.`);
  }

  function updateTransition(dt) {
    transition.t += dt;
    if (transition.phase === 'out' && transition.t >= 0.16) {
      enterRoom(transition.door.to, transition.door.id);
      transition.phase = 'in';
      transition.t = 0;
    } else if (transition.phase === 'in' && transition.t >= 0.16) {
      transition = null;
    }
  }

  // ---- Actualización ----
  function update(dt) {
    animT += dt;
    if (dialog) return; // leer una nota detiene el reloj
    run.time -= dt;
    run.elapsed += dt;
    const sec = Math.ceil(run.time);
    if (run.time <= 10 && sec !== lastTick && sec > 0) { lastTick = sec; MD.audio.sfx('tick'); }
    MD.audio.tempo(run.time <= 30 && run.duration > 30 ? 1.15 : 1);
    if (run.time <= 0) {
      run.time = 0;
      MD.scenes.toMidnight();
      return;
    }
    if (transition) updateTransition(dt);
    else control(dt);
    updateRobot(dt);

    if (run.streak > 1 && run.elapsed - run.lastClean > MD.STREAK_WINDOW) {
      if (run.streak >= 5) MD.audio.sfx('streakBreak');
      run.streak = 0;
    }
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 90 * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.y -= 14 * dt; f.t -= dt; }
    floaters = floaters.filter(f => f.t > 0);
    for (const tm of timers) { tm.t -= dt; if (tm.t <= 0) tm.fn(); }
    timers = timers.filter(tm => tm.t > 0);
    if (banner && (banner.t -= dt) <= 0) banner = null;
    if (message && (message.t -= dt) <= 0) message = null;
    shake = Math.max(0, shake - dt);
    if ((saveT += dt) > 2) { saveT = 0; MD.state.save(); }
  }

  function control(dt) {
    const rm = room(), rs = rstate();
    const ax = MD.input.axis();
    const len = Math.hypot(ax.x, ax.y);
    moving = len > 0;
    scrubbing = MD.input.held('action');
    if (moving) {
      const ux = ax.x / len, uy = ax.y / len;
      const speed = 62 * (1 + 0.1 * lv('zapatillas')) * (scrubbing ? 0.6 : 1) * Math.min(1, len);
      const dist = speed * dt;
      if (ux) moveBy(rm, ux * dist, 0, Math.abs(uy) < 0.2);
      if (uy) moveBy(rm, 0, uy * dist, Math.abs(ux) < 0.2);
      player.fx = ux;
      player.fy = uy;
    }

    // ¿Puerta, escalera o nota bajo los pies?
    const c = Math.floor(player.x / T), r = Math.floor((player.y - 3) / T);
    const ch = rm.map[r] && rm.map[r][c];
    if (ch >= '1' && ch <= '9' && doorOpen(rm, rm.doors[ch])) { startTransition(rm.doors[ch]); return; }
    if (ch === 'E' && run.floorOpen) { useStairs(); return; }
    if (rm.note && !MD.meta.lore.includes(rm.note.id)) {
      const nx = rm.note.c * T + 8, ny = rm.note.r * T + 10;
      if (Math.hypot(player.x - nx, player.y - ny) < 11) {
        MD.meta.lore.push(rm.note.id);
        MD.state.save();
        MD.audio.sfx('paper');
        dialog = { title: MD.NOTES[rm.note.id].title, text: MD.NOTES[rm.note.id].text, note: true };
        return;
      }
    }

    if (scrubbing) {
      const tipX = player.x + player.fx * 11, tipY = player.y - 4 + player.fy * 9;
      const radius = 10 + 4 * lv('cabezal');
      const power = Math.pow(1.22, lv('fregona'));
      const targets = rs.stains
        .filter(s => s.remaining > 0 && Math.hypot(s.x - tipX, s.y - tipY) <= radius)
        .sort((a, b) => Math.hypot(a.x - tipX, a.y - tipY) - Math.hypot(b.x - tipX, b.y - tipY))
        .slice(0, 1 + lv('cabezal'));
      for (const s of targets) work(s, power * dt, false);
      if (targets.length && animT - lastScrubSfx > 0.16) { lastScrubSfx = animT; MD.audio.sfx('scrub'); }
    }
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

    for (const d of Object.values(rm.doors)) g.drawDoor(c, d, rm, ox, oy, doorOpen(rm, d));
    rm.map[1].split('').forEach((ch, col) => {
      if (ch === 'R') g.drawGrandClock(c, col * T + ox, T + oy, 86400 - run.time, t);
      if (ch === 'E') g.drawShelfSecret(c, col * T + ox, T + oy, run.floorOpen, t, meta.stairsFound.includes(rm.floor));
    });
    if (rm.mosaic && rs.complete) g.drawMosaic(c, 18 * T + ox, 9 * T + oy);

    c.drawImage(g.stainLayer(rm, rs.stains), ox, oy);
    const left = rs.stains.length - rs.cleaned;
    if (!rs.complete && rs.cleaned / rs.stains.length >= 0.9 && Math.floor(t * 2.5) % 2) {
      for (const s of rs.stains) if (s.remaining > 0) {
        for (const [dx, dy] of [[-7, -7], [6, -7], [-7, 6], [6, 6]]) g.R(c, s.x + ox + dx, s.y + oy + dy, 2, 1, P.gold2);
      }
    }
    if (rm.note && !meta.lore.includes(rm.note.id)) g.drawNote(c, rm.note.c * T + 8 + ox, rm.note.r * T + 8 + oy, t);

    // Corriente de aire hacia la escalera la primera vez
    if (run.floorOpen && rm.secret && !meta.stairsFound.includes(rm.floor)) {
      for (let i = 0; i < 6; i++) {
        const k = (t * 0.6 + i / 6) % 1;
        g.R(c, rm.secret.c * T + 12 + ox + Math.sin(t * 3 + i) * 10, (2 + 5 * (1 - k)) * T + oy, 1, 1, P.ash);
      }
    }

    const sprites = g.roomBg(rm).talls.map(s => ({ y: s.sortY, draw: () => g.tallSprite(c, s, ox, oy, t) }));
    sprites.push({ y: player.y, draw: () => g.drawHero(c, player.x + ox, player.y + oy, player.fx, player.fy, moving && !frozen, scrubbing && !frozen, t, lv('cabezal')) });
    if (robot) sprites.push({ y: robot.y, draw: () => g.drawRobot(c, robot.x + ox, robot.y + oy, t, robot.working) });
    sprites.sort((a, b) => a.y - b.y).forEach(s => s.draw());

    for (const p of particles) g.R(c, p.x + ox, p.y + oy, 1, 1, p.color);
    for (const f of floaters) font.draw(c, f.text, f.x + ox, f.y + oy, f.color, { align: 'center', shadow: P.ink });

    if (lv('brujula') && !rs.complete && rs.cleaned / rs.stains.length >= 0.8) {
      let best = null, bd = Infinity;
      for (const s of rs.stains) if (s.remaining > 0) { const d = Math.hypot(s.x - player.x, s.y - player.y); if (d < bd) { bd = d; best = s; } }
      if (best && bd > 20) g.drawArrow(c, player.x + ox, player.y - 8 + oy, Math.atan2(best.y - player.y + 8, best.x - player.x), P.gold2);
    }

    if (run.streak >= 3) {
      const mult = Math.min(1.5 + 0.25 * lv('racha'), 1 + 0.05 * (run.streak - 1));
      const fade = 1 - (run.elapsed - run.lastClean) / MD.STREAK_WINDOW;
      font.draw(c, `RACHA ${run.streak}  x${mult.toFixed(2).replace('.', ',')}`, 6, MD.HUD + 6, P.gold3, { shadow: P.ink });
      g.R(c, 6, MD.HUD + 15, Math.round(60 * MD.clamp(fade, 0, 1)), 2, P.gold2);
    }

    if (banner) {
      const big = !banner.small;
      font.draw(c, banner.text, MD.W / 2, MD.HUD + (big ? 24 : 10), big ? P.gold2 : P.bone, { align: 'center', scale: big ? 2 : 1, shadow: P.wine1 });
    }

    // Pista del primer bucle o mensaje
    let hint = null;
    if (message) hint = message.text;
    else if (meta.stats.loops === 1 && !run.firstClean) hint = 'MANTÉN ESPACIO (O A) PARA FREGAR';
    else if (meta.stats.loops === 1 && run.roomId === 'vestibulo' && !rs.complete) hint = 'LIMPIA EL 100 % PARA ABRIR LAS PUERTAS';
    if (hint) {
      const lines = font.wrap(hint, 50);
      const h = lines.length * 10 + 6;
      g.dither(c, 0, MD.H - h - 2, MD.W, h + 2, 0.75, P.ink);
      lines.forEach((l, i) => font.draw(c, l, MD.W / 2, MD.H - h + 2 + i * 10, P.bone, { align: 'center' }));
    }

    if (transition) {
      const k = transition.phase === 'out' ? transition.t / 0.16 : 1 - transition.t / 0.16;
      g.dither(c, 0, MD.HUD, MD.W, MD.VIEW_H, k, P.ink);
    }
    if (run.time <= 10 && !frozen) {
      const pulse = 0.25 + 0.15 * Math.sin(t * Math.PI * 2);
      g.dither(c, 0, MD.HUD, MD.W, 6, pulse, P.wine2);
      g.dither(c, 0, MD.H - 6, MD.W, 6, pulse, P.wine2);
    }
    c.restore();

    renderHud(c, rm, rs, left);
    if (dialog) renderDialog(c);
  }

  function renderHud(c, rm, rs, left) {
    const meta = MD.meta;
    g.R(c, 0, 0, MD.W, MD.HUD, P.ink);
    g.R(c, 0, MD.HUD - 1, MD.W, 1, P.dusk);
    const urgent = run.time <= 10;
    font.draw(c, MD.clockText(run.time), 4, 4, urgent && Math.floor(animT * 4) % 2 ? P.wine4 : urgent ? P.wine3 : P.gold2, { scale: 2, shadow: P.wine0 });
    c.drawImage(g.coinIcon, 106, 3);
    font.draw(c, MD.fmt(meta.coins), 115, 3, P.gold3);
    c.drawImage(g.gearIcon, 106, 11);
    font.draw(c, String(meta.gears), 115, 11, P.bone);
    const pct = Math.floor((rs.cleaned / rs.stains.length) * 100);
    font.draw(c, rm.name, 168, 3, P.bone);
    const status = rs.complete ? '100 %' : pct >= 90 ? `QUEDAN ${left}` : `${pct} %`;
    font.draw(c, status, 316, 3, rs.complete ? P.clean : pct >= 90 ? P.gold2 : P.ash, { align: 'right' });
    g.R(c, 168, 12, 148, 4, P.dusk);
    g.R(c, 168, 12, Math.round(148 * (rs.cleaned / rs.stains.length)), 4, rs.complete ? P.clean : P.gold1);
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

  function endRun() {
    MD.meta.inRun = false;
    MD.state.save();
    return {
      loop: run.loop, earned: run.earned, counts: { ...run.counts }, cleaned: run.cleaned,
      roomsCleared: run.roomsCleared, newGears: run.newGears, records: run.records.slice(),
      bestStreak: run.bestStreak, floorOpen: run.floorOpen,
    };
  }

  MD.play = {
    newRun,
    update,
    render,
    endRun,
    hasDialog: () => Boolean(dialog),
    closeDialog: () => { dialog = null; MD.audio.sfx('select'); },
    rooms: ROOMS,
    // Solo para pruebas automáticas (tools/) y depuración desde la consola
    debug: () => ({ run, player, room: run && room(), byId: BY_ID, solid: (rm, c, r) => solid(rm, c, r), dialog }),
  };
})();
