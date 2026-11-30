'use strict';
// Gráficos: escala entera, sprites de mapa de píxeles, tiles y capas cacheadas.
(() => {
  const P = MD.PAL, T = MD.T;
  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  canvas.width = MD.W;
  canvas.height = MD.H;
  ctx.imageSmoothingEnabled = false;

  // Escala entera en píxeles físicos: todos los píxeles del juego miden lo mismo.
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const s = Math.max(1, Math.floor(Math.min((innerWidth * dpr) / MD.W, (innerHeight * dpr) / MD.H)));
    canvas.style.width = `${(MD.W * s) / dpr}px`;
    canvas.style.height = `${(MD.H * s) / dpr}px`;
  }
  addEventListener('resize', resize);
  resize();

  function R(c, x, y, w, h, col) {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  }

  function line(c, x0, y0, x1, y1, col) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) R(c, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 1, 1, col);
  }

  function fromMap(rows, pal) {
    const [c, x] = MD.canvas(rows[0].length, rows.length);
    rows.forEach((row, y) => [...row].forEach((ch, i) => { if (pal[ch]) R(x, i, y, 1, 1, pal[ch]); }));
    return c;
  }

  function mirror(src) {
    const [c, x] = MD.canvas(src.width, src.height);
    x.translate(src.width, 0);
    x.scale(-1, 1);
    x.drawImage(src, 0, 0);
    return c;
  }

  // ---- Tramado ordenado (Bayer 4×4): sustituye a la transparencia ----
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const patterns = new Map();
  function dither(c, x, y, w, h, level, color) {
    const L = Math.round(MD.clamp(level, 0, 1) * 16);
    if (L <= 0) return;
    if (L >= 16) { R(c, x, y, w, h, color); return; }
    const key = color + L;
    let pat = patterns.get(key);
    if (!pat) {
      const [pc, px] = MD.canvas(4, 4);
      for (let i = 0; i < 16; i++) if (BAYER[i] < L) R(px, i % 4, Math.floor(i / 4), 1, 1, color);
      pat = ctx.createPattern(pc, 'repeat');
      patterns.set(key, pat);
    }
    c.fillStyle = pat;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // ---- Personaje (16×16) ----
  const HERO_PAL = { o: P.ink, h: P.wood1, s: P.wood5, S: P.wood4, e: P.ink, u: P.blue1, U: P.blue0, a: P.bone, A: P.ash, b: P.shadow };
  const HEAD = { top: ['................', '.....oooooo.....', '....ohhhhhho....', '...ohhhhhhhho...'] };
  const BODY = {
    D: ['...ohsssssSho...', '...osesssseso...', '...ossssssSSo...', '....oSSSSSSo....',
      '...oauuuuuuao...', '..ouoaaaaaaouo..', '..ouoaaaaaaouo..', '..osoaaaaaaoso..', '...ooAAAAAAoo...'],
    U: ['...ohhhhhhhho...', '...ohhhhhhhho...', '...oShhhhhhSo...', '....oSSSSSSo....',
      '...ouuuuuuuuo...', '..ouuuuaauuuuo..', '..ouuuuuuuuuuo..', '..osuuuuuuuuso..', '...ooUUUUUUoo...'],
    R: ['...ohhhhsssso...', '...ohhhsssseo...', '...ohhSsssssso..', '....oSSSSSSo....',
      '....ouuuuaao....', '....ouuouaaao...', '....ouuouaaao...', '....ouuosaaao...', '....ooUUUUUo....'],
  };
  const LEGS = {
    A: ['....oUUooUUo....', '....obbo.obbo...', '....ooo..ooo....'],
    B: ['....oUUooUUo....', '...obbo..oUUo...', '...ooo...obbo...'],
    C: ['....oUUooUUo....', '...oUUo..obbo...', '...obbo...ooo...'],
    SA: ['....oUUoUUo.....', '....obbobbo.....', '....oooooo......'],
    SB: ['....oUUooUUo....', '...obbo..obbo...', '...ooo....ooo...'],
  };
  const hero = {};
  for (const dir of ['D', 'U', 'R']) {
    const cycle = dir === 'R' ? ['SA', 'SB', 'SA', 'SB'] : ['A', 'B', 'A', 'C'];
    hero[dir] = cycle.map(l => fromMap([...HEAD.top, ...BODY[dir], ...LEGS[l]], HERO_PAL));
  }
  hero.L = hero.R.map(mirror);

  function drawHero(c, x, y, fx, fy, moving, scrubbing, t, cabezal) {
    x = Math.round(x);
    y = Math.round(y);
    const dir = Math.abs(fx) > Math.abs(fy) + 0.01 ? (fx > 0 ? 'R' : 'L') : fy < 0 ? 'U' : 'D';
    const frame = moving ? Math.floor(t * 8) % 4 : 0;
    const bob = scrubbing && Math.floor(t * 12) % 2 ? 1 : 0;
    dither(c, x - 5, y - 1, 10, 2, 0.5, P.ink);
    const hand = { D: [5, -6], U: [-5, -6], R: [3, -5], L: [-3, -5] }[dir];
    const wiggle = scrubbing ? (Math.floor(t * 12) % 2 ? 2 : -2) : 0;
    const tipX = Math.round(x + fx * 11 - fy * wiggle);
    const tipY = Math.round(y - 4 + fy * 9 + fx * wiggle);
    const mop = () => {
      line(c, x + hand[0], y + hand[1], tipX, tipY, P.wood4);
      const w = Math.min(16, 5 + 2 * cabezal);
      if (Math.abs(fx) > Math.abs(fy)) {
        R(c, tipX - 1, tipY - Math.floor(w / 2), 3, w, P.bone);
        R(c, tipX - 1, tipY + Math.ceil(w / 2) - 1, 3, 1, P.ash);
      } else {
        R(c, tipX - Math.floor(w / 2), tipY - 1, w, 3, P.bone);
        R(c, tipX - Math.floor(w / 2), tipY + 1, w, 1, P.ash);
      }
      if (scrubbing && Math.floor(t * 12) % 2) { R(c, tipX - 4, tipY - 3, 1, 1, P.blue3); R(c, tipX + 4, tipY + 2, 1, 1, P.paper); }
    };
    if (dir === 'U') mop();
    c.drawImage(hero[dir][frame], x - 8, y - 15 + bob);
    if (dir !== 'U') mop();
  }

  // ---- Robot (12×10) ----
  const robotSprite = fromMap([
    '...oooooo...', '..oAAAAAAo..', '.oAaaaaaaAo.', '.oAagaaaaAo.', 'oAAAAAAAAAAo',
    'oUUUUUUUUUUo', 'oUuUuUuUuUUo', '.oUUUUUUUUo.', '..obbbbbbo..', '...oooooo...',
  ], { o: P.ink, A: P.ash, a: P.bone, g: P.clean, U: P.stone, u: P.mauve, b: P.shadow });
  function drawRobot(c, x, y, t, working) {
    x = Math.round(x);
    y = Math.round(y);
    dither(c, x - 5, y - 1, 10, 2, 0.5, P.ink);
    const bob = working && Math.floor(t * 10) % 2 ? 1 : 0;
    c.drawImage(robotSprite, x - 6, y - 10 + bob);
    if (Math.floor(t * 3) % 2) R(c, x - 2, y - 7 + bob, 1, 1, P.wine3);
    if (working) { R(c, x - 7, y - 1, 1, 1, P.blue3); R(c, x + 6, y - 2, 1, 1, P.blue3); }
  }

  // ---- Iconos ----
  const coinIcon = fromMap(['..###..', '.#$$$#.', '#$%$$$#', '#$%$$$#', '#$$$$$#', '.#$$$#.', '..###..'], { '#': P.gold0, $: P.gold2, '%': P.gold3 });
  const gearIcon = fromMap(['.#.#.#.', '#######', '.##.##.', '##...##', '.##.##.', '#######', '.#.#.#.'], { '#': P.ash });

  // ---- Manchas (16×16, 4 variantes × 3 estados por tipo) ----
  const stainCache = new Map();
  function stainSprite(type, variant, stage) {
    const key = `${type}${variant}${stage}`;
    let s = stainCache.get(key);
    if (s) return s;
    const [c, x] = MD.canvas(16, 16);
    const rnd = MD.rng(5000 + variant * 977 + type.length * 131);
    const size = [0, 0.45, 0.72, 1][stage];
    const radial = Array.from({ length: 8 }, () => 0.7 + rnd() * 0.45);
    const radius = a => {
      const f = ((a / (Math.PI * 2)) * 8 + 8) % 8;
      const i = Math.floor(f), k = f - i;
      return radial[i] * (1 - k) + radial[(i + 1) % 8] * k;
    };
    const blob = (R0, fill, edge, ditherInner) => {
      for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
        const dx = px - 7.5, dy = (py - 7.5) * 1.15;
        const d = Math.hypot(dx, dy), r = R0 * radius(Math.atan2(dy, dx));
        if (d < r) {
          const col = d > r - 1.3 ? edge : fill;
          if (ditherInner && col === fill && (px + py) % 2) continue;
          R(x, px, py, 1, 1, col);
        }
      }
    };
    if (type === 'polvo') {
      const n = Math.round(16 * size);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, d = rnd() * (6.5 * size + 1);
        R(x, 7.5 + Math.cos(a) * d, 7.5 + Math.sin(a) * d * 0.85, rnd() < 0.3 ? 2 : 1, 1, [P.ash, P.bone, P.mauve][i % 3]);
      }
    } else if (type === 'barro') {
      blob(6.5 * size + 0.8, P.wood1, P.wood0, false);
      for (let i = 0; i < 3 * size; i++) R(x, 5 + rnd() * 5, 5 + rnd() * 5, 2, 1, P.wood2);
    } else if (type === 'cera') {
      const drops = Math.max(1, Math.round(4 * size));
      for (let i = 0; i < drops; i++) {
        const cx = 4 + rnd() * 8, cy = 4 + rnd() * 8, r = 1 + rnd() * 1.6 * size;
        for (let py = -2; py <= 2; py++) for (let px = -2; px <= 2; px++) if (px * px + py * py <= r * r) R(x, cx + px, cy + py, 1, 1, P.bone);
        R(x, cx - 1, cy - 1, 1, 1, P.gold3);
        R(x, cx, cy + Math.ceil(r), 1, 1, P.ash);
      }
    } else {
      blob(6.8 * size + 0.8, P.ink, P.shadow, true);
    }
    stainCache.set(key, c);
    return c;
  }

  // ---- Tiles de sala ----
  const PAPER = { wine: [P.wine1, P.wine0], green: [P.green1, P.green0], blue: [P.blue1, P.blue0], wood: [P.wood2, P.wood1], stone: [P.stone, P.dusk] };
  const BOOKS = [P.wine2, P.blue1, P.green1, P.gold1, P.bone, P.wine3, P.blue2, P.wood3];
  const FLOOR_SOLID = new Set(['t', 'h', 's', 'P', 'c', 'F', 'B', 'x']);
  const TALL = new Set(['p', 'L', 'K', 'g']);

  function floorTile(c, type, x, y, col, row, rnd) {
    if (type === 'marmol') {
      const light = (col + row) % 2 === 0;
      R(c, x, y, 16, 16, light ? P.mauve : P.stone);
      R(c, x, y + 15, 16, 1, light ? P.stone : P.dusk);
      R(c, x + 15, y, 1, 16, light ? P.stone : P.dusk);
      if (light) for (let i = 0; i < 3; i++) R(c, x + 2 + Math.floor(rnd() * 11), y + 2 + Math.floor(rnd() * 11), 2, 1, P.ash);
    } else if (type === 'parquet') {
      // Tablas largas: las juntas dependen de la posición en la sala, no del tile.
      R(c, x, y, 16, 16, P.wood2);
      for (let i = 0; i < 4; i++) {
        const py = y + i * 4, plank = row * 4 + i;
        R(c, x, py + 3, 16, 1, P.wood1);
        for (let k = 0; k < 16; k++) if ((x + k + plank * 17) % 44 === 0) R(c, x + k, py, 1, 3, P.wood1);
        if (rnd() < 0.6) R(c, x + Math.floor(rnd() * 11), py + 1, 4 + Math.floor(rnd() * 3), 1, P.wood3);
      }
    } else if (type === 'baldosa') {
      R(c, x, y, 16, 16, P.wood3);
      for (const [ox, oy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) R(c, x + ox, y + oy, 7, 1, P.wood4);
      R(c, x, y + 7, 16, 1, P.wood1);
      R(c, x, y + 15, 16, 1, P.wood1);
      R(c, x + 7, y, 1, 16, P.wood1);
      R(c, x + 15, y, 1, 16, P.wood1);
    } else {
      R(c, x, y, 16, 16, P.wood1);
      for (let i = 0; i < 4; i++) {
        R(c, x + i * 4 + 3, y, 1, 16, P.wood0);
        if (rnd() < 0.5) R(c, x + i * 4 + 1, y + Math.floor(rnd() * 14), 1, 2, P.wood2);
      }
    }
  }

  function carpetTile(c, room, x, y, col, row) {
    const is = (cc, rr) => room.map[rr] && room.map[rr][cc] === 'a';
    R(c, x, y, 16, 16, P.wine1);
    if ((col + row) % 2 === 0) { R(c, x + 6, y + 7, 4, 2, P.wine2); R(c, x + 7, y + 6, 2, 4, P.wine2); }
    else R(c, x + 7, y + 7, 2, 2, P.gold0);
    if (!is(col, row - 1)) { R(c, x, y, 16, 3, P.wine2); R(c, x, y + 1, 16, 1, P.gold1); }
    if (!is(col, row + 1)) { R(c, x, y + 13, 16, 3, P.wine2); R(c, x, y + 14, 16, 1, P.gold1); }
    if (!is(col - 1, row)) { R(c, x, y, 3, 16, P.wine2); R(c, x + 1, y, 1, 16, P.gold1); }
    if (!is(col + 1, row)) { R(c, x + 13, y, 3, 16, P.wine2); R(c, x + 14, y, 1, 16, P.gold1); }
  }

  function wallUpper(c, room, x, y) {
    const [base, dark] = PAPER[room.paper];
    R(c, x, y, 16, 16, base);
    for (let i = 1; i < 16; i += 4) R(c, x + i, y, 1, 16, dark);
    R(c, x, y, 16, 3, P.wood1);
    R(c, x, y + 3, 16, 1, P.gold0);
  }

  function wallFace(c, room, x, y) {
    const [base, dark] = PAPER[room.paper];
    R(c, x, y, 16, 6, base);
    for (let i = 1; i < 16; i += 4) R(c, x + i, y, 1, 6, dark);
    R(c, x, y + 6, 16, 1, P.gold1);
    R(c, x, y + 7, 16, 1, P.wood3);
    R(c, x, y + 8, 16, 6, P.wood2);
    R(c, x + 2, y + 9, 12, 4, P.wood1);
    R(c, x + 3, y + 10, 10, 2, P.wood2);
    R(c, x, y + 14, 16, 2, P.wood0);
  }

  function wallTop(c, x, y, side) {
    R(c, x, y, 16, 16, P.shadow);
    if (side === 'W') { R(c, x + 13, y, 3, 16, P.dusk); R(c, x + 15, y, 1, 16, P.stone); }
    if (side === 'E') { R(c, x, y, 3, 16, P.dusk); R(c, x, y, 1, 16, P.stone); }
    if (side === 'S') { R(c, x, y, 16, 3, P.dusk); R(c, x, y, 16, 1, P.stone); }
  }

  function windowDeco(c, x, y) {
    const top = y - 12;
    R(c, x, top, 2, 19, P.wine2);
    R(c, x + 14, top, 2, 19, P.wine2);
    R(c, x + 2, top, 12, 19, P.wood1);
    R(c, x + 3, top + 1, 10, 16, P.blue0);
    R(c, x + 3, top + 9, 10, 8, P.blue1);
    R(c, x + 7, top + 1, 2, 16, P.wood3);
    R(c, x + 3, top + 8, 10, 1, P.wood3);
    R(c, x + 4, top + 2, 2, 2, P.bone);
    R(c, x + 11, top + 4, 1, 1, P.gold3);
    R(c, x + 1, top + 17, 14, 2, P.wood4);
  }

  function painting(c, x, y, rnd) {
    const top = y - 10;
    R(c, x + 2, top, 12, 12, P.gold0);
    R(c, x + 3, top + 1, 10, 10, P.gold1);
    R(c, x + 4, top + 2, 8, 8, [P.green0, P.wine0, P.blue0][Math.floor(rnd() * 3)]);
    R(c, x + 6, top + 3, 4, 4, P.wood4);
    R(c, x + 5, top + 7, 6, 3, P.ink);
  }

  function shelfFace(c, x, y, seed) {
    const rnd = MD.rng(seed);
    const top = y - 13;
    R(c, x, top, 16, 29, P.wood1);
    R(c, x, top, 16, 2, P.wood2);
    for (let s = 0; s < 4; s++) {
      const sy = top + 3 + Math.floor(s * 6.5);
      let bx = x + 1;
      while (bx < x + 15) {
        const w = 1 + Math.floor(rnd() * 2), h = 4 + Math.floor(rnd() * 2);
        R(c, bx, sy + 5 - h, Math.min(w, x + 15 - bx), h, BOOKS[Math.floor(rnd() * BOOKS.length)]);
        bx += w;
      }
      R(c, x, sy + 5, 16, 1, P.wood0);
    }
  }

  function fireplace(c, x, y) {
    const top = y - 6;
    R(c, x + 1, top, 30, 22, P.stone);
    R(c, x + 1, top, 30, 1, P.ash);
    R(c, x - 1, top - 2, 34, 3, P.wood3);
    R(c, x - 1, top - 2, 34, 1, P.wood4);
    R(c, x + 7, top + 6, 18, 16, P.ink);
    R(c, x + 8, top + 7, 16, 15, P.night);
    R(c, x + 10, y + 12, 12, 2, P.wood1);
    R(c, x + 12, y + 11, 2, 1, P.gold0);
    R(c, x + 18, y + 11, 2, 1, P.wine2);
    R(c, x + 6, top - 7, 2, 5, P.bone);
    R(c, x + 24, top - 7, 2, 5, P.bone);
  }

  function entrance(c, x, y) {
    R(c, x, y, 32, 16, P.shadow);
    R(c, x + 1, y, 30, 6, P.wood2);
    R(c, x + 1, y, 30, 1, P.wood4);
    R(c, x + 15, y, 2, 6, P.wood1);
    R(c, x + 12, y + 2, 1, 2, P.gold2);
    R(c, x + 19, y + 2, 1, 2, P.gold2);
  }

  // Muebles bajos: se pintan en la capa de fondo
  function furniture(c, room, ch, x, y, col, row) {
    const same = (dc, dr) => room.map[row + dr] && room.map[row + dr][col + dc] === ch;
    if (ch === 't') {
      R(c, x, y, 16, 16, P.wood3);
      if (!same(0, -1)) R(c, x, y + 1, 16, 1, P.wood4);
      if (!same(-1, 0)) R(c, x, y, 1, 16, P.wood2);
      if (!same(1, 0)) R(c, x + 15, y, 1, 16, P.wood2);
      if (!same(0, 1)) { R(c, x, y + 11, 16, 5, P.wood1); if (!same(-1, 0)) R(c, x + 1, y + 14, 2, 2, P.wood0); if (!same(1, 0)) R(c, x + 13, y + 14, 2, 2, P.wood0); }
      if (!same(0, -1) && !same(-1, 0)) R(c, x, y, 16, 1, P.wood1);
    } else if (ch === 'h') {
      R(c, x + 3, y + 2, 10, 4, P.wood1);
      R(c, x + 4, y + 3, 8, 2, P.wood2);
      R(c, x + 3, y + 6, 10, 7, P.wood0);
      R(c, x + 4, y + 7, 8, 5, P.wood3);
      R(c, x + 4, y + 13, 2, 2, P.wood0);
      R(c, x + 10, y + 13, 2, 2, P.wood0);
    } else if (ch === 's') {
      R(c, x + 1, y + 1, 14, 14, P.ink);
      R(c, x + 2, y + 2, 12, 5, P.wine1);
      R(c, x + 2, y + 7, 12, 6, P.wine2);
      R(c, x + 4, y + 8, 8, 2, P.wine3);
      R(c, x + 2, y + 5, 2, 8, P.wine1);
      R(c, x + 12, y + 5, 2, 8, P.wine1);
      R(c, x + 3, y + 13, 2, 2, P.gold0);
      R(c, x + 11, y + 13, 2, 2, P.gold0);
    } else if (ch === 'P') {
      R(c, x, y, 16, 16, P.ink);
      R(c, x + (same(-1, 0) ? 0 : 1), y + 1, 16 - (same(-1, 0) ? 0 : 1) - (same(1, 0) ? 0 : 1), 10, P.shadow);
      if (!same(0, -1)) R(c, x, y + 1, 16, 1, P.dusk);
      if (!same(0, 1)) {
        R(c, x, y + 10, 16, 5, P.bone);
        for (let k = 1; k < 16; k += 3) R(c, x + k, y + 10, 1, 3, P.ink);
      }
    } else if (ch === 'c' || ch === 'F') {
      R(c, x, y, 16, 9, ch === 'F' ? P.ink : P.ash);
      R(c, x, y + 8, 16, 1, P.mauve);
      R(c, x, y + 9, 16, 7, ch === 'F' ? P.shadow : P.wood2);
      R(c, x + 2, y + 10, 12, 4, ch === 'F' ? P.night : P.wood1);
      R(c, x + 7, y + 11, 2, 1, P.gold1);
      if (ch === 'F') { R(c, x + 3, y + 2, 4, 4, P.stone); R(c, x + 4, y + 3, 2, 2, P.ink); R(c, x + 9, y + 2, 4, 4, P.stone); R(c, x + 10, y + 3, 2, 2, P.ink); }
    } else if (ch === 'B') {
      R(c, x + 3, y + 3, 10, 12, P.ash);
      R(c, x + 4, y + 2, 8, 12, P.bone);
      R(c, x + 6, y + 1, 4, 2, P.wood3);
      R(c, x + 10, y + 4, 2, 9, P.ash);
    } else if (ch === 'x') {
      R(c, x + 1, y + 1, 14, 14, P.wood1);
      R(c, x + 2, y + 2, 12, 12, P.wood3);
      line(c, x + 2, y + 2, x + 13, y + 13, P.wood2);
      line(c, x + 13, y + 2, x + 2, y + 13, P.wood2);
    }
  }

  // Muebles altos: se dibujan ordenados por Y con el personaje
  function tallSprite(c, s, ox, oy, t) {
    const x = s.x + ox, y = s.y + oy;
    if (s.type === 'p') {
      R(c, x + 4, y + 9, 8, 6, P.wood3);
      R(c, x + 3, y + 8, 10, 2, P.wood4);
      R(c, x + 5, y + 14, 6, 2, P.wood1);
      for (const [a, b, w, h] of [[2, -2, 5, 4], [8, -6, 5, 5], [5, -9, 4, 4], [9, 0, 5, 4], [4, 3, 8, 5]]) R(c, x + a, y + b, w, h, P.green1);
      for (const [a, b] of [[3, -1], [9, -5], [6, -8], [10, 1], [6, 4]]) R(c, x + a, y + b, 2, 1, P.green2);
    } else if (s.type === 'L') {
      R(c, x + 5, y + 13, 6, 2, P.gold0);
      R(c, x + 7, y - 6, 2, 19, P.gold1);
      R(c, x + 3, y - 6, 10, 2, P.gold1);
      for (const dx of [3, 7, 11]) {
        R(c, x + dx, y - 10, 2, 4, P.bone);
        const flick = Math.sin(t * 9 + dx + s.x) > 0;
        R(c, x + dx, y - (flick ? 13 : 12), 2, flick ? 3 : 2, P.gold2);
        R(c, x + dx, y - 11, 1, 1, P.gold3);
      }
    } else if (s.type === 'K') {
      const top = s.top ? 8 : 0;
      R(c, x, y - top, 16, 16 + top, P.wood0);
      R(c, x + 1, y - top, 14, 16 + top, P.wood1);
      if (s.top) R(c, x, y - top, 16, 3, P.wood2);
      const rnd = MD.rng(s.seed);
      for (let sy = y - top + 4; sy < y + 14; sy += 6) {
        let bx = x + 2;
        while (bx < x + 14) {
          const w = 1 + Math.floor(rnd() * 2);
          R(c, bx, sy, Math.min(w, x + 14 - bx), 4, BOOKS[Math.floor(rnd() * BOOKS.length)]);
          bx += w;
        }
        R(c, x + 1, sy + 4, 14, 1, P.wood0);
      }
    } else if (s.type === 'g') {
      R(c, x + 5, y + 13, 6, 2, P.wood1);
      R(c, x + 7, y + 6, 2, 8, P.wood2);
      R(c, x + 3, y - 4, 10, 10, P.blue1);
      R(c, x + 4, y - 5, 8, 12, P.blue1);
      R(c, x + 5, y - 3, 3, 3, P.green1);
      R(c, x + 8, y + 1, 3, 2, P.green1);
      R(c, x + 2, y + 1, 12, 1, P.gold1);
    }
  }

  // ---- Elementos dinámicos de pared ----
  function drawShelfSecret(c, x, y, open, t, found) {
    if (!open) { shelfFace(c, x, y, 777); return; }
    const top = y - 13;
    R(c, x, top, 16, 29, P.wood0);
    R(c, x + 2, top + 2, 12, 27, P.ink);
    for (let i = 0; i < 5; i++) R(c, x + 3, top + 6 + i * 5, 10, 2, P.dusk);
    if (found || Math.floor(t * 2) % 2) R(c, x + 2, top + 1, 12, 1, P.gold2);
  }

  function drawGrandClock(c, x, y, secs, t) {
    const top = y - 14;
    R(c, x + 2, top, 12, 30, P.wood0);
    R(c, x + 3, top + 1, 10, 28, P.wood2);
    R(c, x + 3, top + 1, 10, 10, P.gold1);
    R(c, x + 4, top + 2, 8, 8, P.bone);
    const cx = x + 7.5, cy = top + 5.5;
    const minA = ((secs / 60) % 60) / 60 * Math.PI * 2 - Math.PI / 2;
    const hourA = ((secs / 3600) % 12) / 12 * Math.PI * 2 - Math.PI / 2;
    line(c, Math.round(cx), Math.round(cy), Math.round(cx + Math.cos(minA) * 3), Math.round(cy + Math.sin(minA) * 3), P.ink);
    line(c, Math.round(cx), Math.round(cy), Math.round(cx + Math.cos(hourA) * 2), Math.round(cy + Math.sin(hourA) * 2), P.wine2);
    R(c, x + 5, top + 13, 6, 12, P.ink);
    const swing = Math.round(Math.sin(t * 3.2) * 2);
    R(c, x + 7 + swing, top + 13, 1, 8, P.gold0);
    R(c, x + 6 + swing, top + 20, 3, 3, P.gold2);
    R(c, x + 2, y + 13, 12, 3, P.wood1);
  }

  function drawDoor(c, door, room, ox, oy, open) {
    const cs = door.cells;
    const minC = Math.min(...cs.map(k => k.c)), minR = Math.min(...cs.map(k => k.r));
    const n = cs.length;
    if (door.dir === 'N') {
      const x = minC * T + ox, y = T + oy, w = n * T;
      R(c, x - 1, y - 13, w + 2, 29, P.wood0);
      R(c, x, y - 12, w, 28, P.wood3);
      R(c, x + 2, y - 10, w - 4, 26, open ? P.ink : P.wood2);
      if (open) {
        R(c, x + 2, y + 12, w - 4, 4, P.wood1);
        dither(c, x + 2, y - 10, w - 4, 12, 0.5, P.night);
      } else {
        R(c, x + w / 2 - 1, y - 10, 2, 26, P.wood1);
        for (const px of [x + 4, x + w / 2 + 3]) { R(c, px, y - 7, w / 2 - 7, 8, P.wood1); R(c, px, y + 4, w / 2 - 7, 8, P.wood1); }
        R(c, x + w / 2 - 4, y + 2, 2, 2, P.gold2);
        R(c, x + w / 2 + 2, y + 2, 2, 2, P.gold2);
      }
    } else if (door.dir === 'S') {
      const x = minC * T + ox, y = (room.h - 1) * T + oy, w = n * T;
      if (open) { R(c, x, y, w, 16, P.ink); R(c, x, y, w, 2, P.wood3); dither(c, x, y + 2, w, 6, 0.5, P.wood1); }
      else { R(c, x, y, w, 16, P.shadow); R(c, x + 1, y, w - 2, 6, P.wood2); R(c, x + 1, y, w - 2, 1, P.wood4); R(c, x + w / 2 - 1, y, 2, 6, P.wood1); }
    } else {
      const x = (door.dir === 'W' ? 0 : room.w - 1) * T + ox, y = minR * T + oy, h = n * T;
      const inner = door.dir === 'W' ? x + 13 : x;
      if (open) { R(c, x, y, 16, h, P.ink); R(c, inner, y, 3, h, P.wood3); dither(c, door.dir === 'W' ? x + 8 : x + 3, y, 5, h, 0.5, P.wood1); }
      else { R(c, x, y, 16, h, P.shadow); R(c, door.dir === 'W' ? x + 10 : x, y + 1, 6, h - 2, P.wood2); R(c, door.dir === 'W' ? x + 15 : x, y + 1, 1, h - 2, P.wood4); R(c, door.dir === 'W' ? x + 10 : x, y + h / 2 - 1, 6, 2, P.wood1); }
    }
  }

  // ---- Caché por sala: fondo estático, capa de manchas y lista de muebles altos ----
  const bgCache = new Map();
  const stainLayers = new Map();

  function roomBg(room) {
    let entry = bgCache.get(room.id);
    if (entry) return entry;
    const [c, x] = MD.canvas(room.w * T, room.h * T);
    const rnd = MD.rng(room.seed * 7 + 3);
    const talls = [];
    for (let row = 0; row < room.h; row++) {
      for (let col = 0; col < room.w; col++) {
        const px = col * T, py = row * T;
        if (col === 0 || col === room.w - 1) wallTop(x, px, py, row === 0 ? 'N' : col === 0 ? 'W' : 'E');
        else if (row === 0) wallUpper(x, room, px, py);
        else if (row === room.h - 1) wallTop(x, px, py, 'S');
        else if (row === 1) wallFace(x, room, px, py);
        else {
          floorTile(x, room.floorType, px, py, col, row, rnd);
          if (room.map[row][col] === 'a') carpetTile(x, room, px, py, col, row);
        }
      }
    }
    for (let row = 0; row < room.h; row++) {
      for (let col = 0; col < room.w; col++) {
        const ch = room.map[row][col], px = col * T, py = row * T;
        if (ch === 'w') windowDeco(x, px, py);
        else if (ch === 'C') painting(x, px, py, rnd);
        else if (ch === 'k') shelfFace(x, px, py, room.seed + col * 31);
        else if (ch === 'f' && room.map[row][col + 1] === 'f') fireplace(x, px, py);
        else if (ch === 'X' && room.map[row][col + 1] === 'X') entrance(x, px, py);
        else if (FLOOR_SOLID.has(ch)) furniture(x, room, ch, px, py, col, row);
        else if (TALL.has(ch)) talls.push({ type: ch, x: px, y: py, sortY: py + T, seed: room.seed + col * 13 + row * 7, top: room.map[row - 1][col] !== ch });
      }
    }
    entry = { canvas: c, talls };
    bgCache.set(room.id, entry);
    return entry;
  }

  function stainLayer(room, stains) {
    let e = stainLayers.get(room.id);
    if (!e) {
      const [c, x] = MD.canvas(room.w * T, room.h * T);
      e = { c, x, dirty: true };
      stainLayers.set(room.id, e);
    }
    if (e.dirty) {
      e.x.clearRect(0, 0, e.c.width, e.c.height);
      for (const s of stains) if (s.remaining > 0) e.x.drawImage(stainSprite(s.type, s.variant, s.stage), Math.round(s.x - 8), Math.round(s.y - 8));
      e.dirty = false;
    }
    return e.c;
  }
  const markStains = id => { const e = stainLayers.get(id); if (e) e.dirty = true; };
  const resetStains = () => stainLayers.forEach(e => { e.dirty = true; });

  // ---- Otros elementos ----
  function drawNote(c, x, y, t) {
    x = Math.round(x);
    y = Math.round(y);
    if (Math.floor(t * 2) % 2) { R(c, x - 6, y - 7, 1, 1, P.gold3); R(c, x + 6, y - 2, 1, 1, P.gold3); }
    R(c, x - 4, y - 5, 9, 11, P.ink);
    R(c, x - 3, y - 4, 7, 9, P.paper);
    R(c, x + 2, y - 4, 2, 2, P.ash);
    for (let i = 0; i < 3; i++) R(c, x - 2, y - 2 + i * 2, 5, 1, P.ash);
  }

  function drawMosaic(c, cx, cy) {
    for (let row = -7; row <= 7; row++) {
      const span = 7 - Math.abs(row);
      for (let col = -span; col <= span; col++) {
        const ring = Math.abs(row) + Math.abs(col);
        const color = ring === 7 ? P.gold2 : ring === 6 ? P.gold0 : ring % 2 ? P.blue1 : P.blue0;
        R(c, cx + col * 4 - 2, cy + row * 4 - 2, 4, 4, color);
      }
    }
    R(c, cx - 7, cy - 9, 14, 12, P.gold1);
    R(c, cx - 5, cy + 3, 10, 4, P.gold1);
    R(c, cx - 2, cy + 7, 4, 3, P.gold1);
    R(c, cx - 5, cy - 7, 10, 9, P.wine2);
    R(c, cx - 1, cy - 6, 2, 7, P.gold3);
    R(c, cx - 4, cy - 4, 8, 2, P.gold3);
  }

  function drawArrow(c, x, y, angle, col) {
    for (let i = 0; i < 5; i++) {
      const d = 14 + i;
      const w = 4 - i;
      for (let k = -w; k <= w; k++) {
        const px = x + Math.cos(angle) * d - Math.sin(angle) * k * 0.6;
        const py = y + Math.sin(angle) * d + Math.cos(angle) * k * 0.6;
        R(c, px, py, 1, 1, col);
      }
    }
  }

  function box(c, x, y, w, h, fill = P.night, border = P.gold1) {
    R(c, x, y, w, h, P.ink);
    R(c, x + 1, y + 1, w - 2, h - 2, border);
    R(c, x + 2, y + 2, w - 4, h - 4, fill);
  }

  // ---- Anselmo (retrato 40×48) ----
  function drawAnselmo(c, x, y, t, talking) {
    R(c, x + 4, y + 31, 32, 17, P.ink);
    R(c, x + 6, y + 33, 28, 15, P.shadow);
    R(c, x + 15, y + 31, 10, 10, P.paper);
    R(c, x + 16, y + 32, 8, 3, P.ink);
    R(c, x + 19, y + 32, 2, 3, P.wine2);
    R(c, x + 12, y + 38, 2, 2, P.gold2);
    R(c, x + 26, y + 38, 2, 2, P.gold2);
    R(c, x + 10, y + 6, 20, 26, P.ink);
    R(c, x + 11, y + 8, 18, 23, P.wood5);
    R(c, x + 11, y + 8, 2, 23, P.wood4);
    R(c, x + 12, y + 6, 16, 3, P.wood5);
    R(c, x + 9, y + 12, 3, 11, P.bone);
    R(c, x + 28, y + 12, 3, 11, P.bone);
    R(c, x + 14, y + 15, 5, 1, P.bone);
    R(c, x + 21, y + 15, 5, 1, P.bone);
    const blink = Math.floor(t * 0.7) % 5 === 0 && t % 1.43 < 0.15;
    R(c, x + 15, y + 17, 3, blink ? 1 : 2, P.ink);
    R(c, x + 22, y + 17, 3, blink ? 1 : 2, P.ink);
    R(c, x + 19, y + 18, 2, 5, P.wood4);
    R(c, x + 15, y + 24, 10, 2, P.bone);
    R(c, x + 18, y + 27, 4, talking && Math.floor(t * 8) % 2 ? 2 : 1, P.wood2);
    R(c, x + 16, y + 30, 8, 2, P.wood4);
  }

  // ---- Fondo de la pantalla de título ----
  let titleCache = null;
  function titleBg() {
    if (titleCache) return titleCache;
    const [c, x] = MD.canvas(MD.W, MD.H);
    const rnd = MD.rng(42);
    R(x, 0, 0, MD.W, MD.H, P.ink);
    const bands = [P.ink, P.night, P.blue0, P.shadow];
    for (let i = 0; i < bands.length - 1; i++) {
      const y0 = i * 40;
      R(x, 0, y0, MD.W, 40, bands[i]);
      dither(x, 0, y0 + 20, MD.W, 20, 0.5, bands[i + 1]);
    }
    R(x, 0, 120, MD.W, 60, P.shadow);
    for (let i = 0; i < 60; i++) R(x, rnd() * MD.W, rnd() * 90, 1, 1, rnd() < 0.2 ? P.gold3 : P.ash);
    for (let py = -14; py <= 14; py++) for (let px = -14; px <= 14; px++) if (px * px + py * py <= 196) R(x, 286 + px, 78 + py, 1, 1, P.bone);
    R(x, 280, 72, 4, 3, P.ash);
    R(x, 290, 84, 5, 4, P.ash);
    R(x, 284, 86, 2, 2, P.ash);
    // mansión
    const sil = P.ink;
    R(x, 60, 92, 200, 70, sil);
    for (let i = 0; i < 18; i++) { R(x, 60 + i * 2, 92 - i, 200 - i * 4 > 0 ? 64 - i * 3 : 0, 1, sil); R(x, 196 + i * 2, 92 - i, 64 - i * 3, 1, sil); }
    R(x, 140, 40, 40, 60, sil);
    for (let i = 0; i < 14; i++) R(x, 140 + i * 1.5, 40 - i, 40 - i * 3, 1, sil);
    R(x, 159, 18, 2, 10, sil);
    for (let py = -8; py <= 8; py++) for (let px = -8; px <= 8; px++) if (px * px + py * py <= 64) R(x, 160 + px, 62 + py, 1, 1, P.bone);
    line(x, 160, 62, 160, 55, P.ink);
    line(x, 160, 62, 159, 57, P.ink);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 9; col++) {
      if (col === 4) continue;
      const lit = rnd() < 0.45;
      R(x, 70 + col * 21, 102 + row * 18, 7, 10, lit ? P.gold1 : P.night);
      if (lit) R(x, 71 + col * 21, 103 + row * 18, 5, 4, P.gold2);
    }
    R(x, 152, 140, 16, 22, P.gold0);
    R(x, 0, 160, MD.W, 20, P.ink);
    for (let i = 0; i < 12; i++) { const tx = rnd() < 0.5 ? rnd() * 50 : 270 + rnd() * 50; R(x, tx, 120 + rnd() * 30, 8 + rnd() * 10, 50, P.ink); }
    dither(x, 0, 150, MD.W, 12, 0.25, P.mauve);
    titleCache = c;
    return c;
  }

  MD.gfx = {
    canvas, ctx, R, line, dither, box,
    drawHero, drawRobot, drawNote, drawMosaic, drawArrow, drawAnselmo, drawDoor, drawGrandClock, drawShelfSecret,
    tallSprite, roomBg, stainLayer, markStains, resetStains, stainSprite, titleBg,
    coinIcon, gearIcon,
  };
})();
