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
  // Si la escala entera desperdicia más del 15 % de la pantalla (móvil en vertical, ventanas pequeñas),
  // se usa la escala que llena el hueco: algún píxel saldrá un poco más ancho, pero el juego se ve mucho mejor.
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const fit = Math.min(innerWidth / MD.W, innerHeight / MD.H);
    const s = Math.max(1, Math.floor(fit * dpr));
    const css = s / dpr < fit * 0.85 ? Math.floor(fit * 100) / 100 : s / dpr;
    canvas.style.width = `${MD.W * css}px`;
    canvas.style.height = `${MD.H * css}px`;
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

  // ---- Minirrobot (8×7) del Ejército de robots ----
  const miniSprite = fromMap([
    '..oooo..', '.oAaaAo.', 'oAagaaAo', 'oUUUUUUo', 'oUuUuUUo', '.obbbbo.', '..oooo..',
  ], { o: P.ink, A: P.ash, a: P.bone, g: P.clean, U: P.stone, u: P.mauve, b: P.shadow });
  function drawMini(c, x, y, t, working) {
    x = Math.round(x);
    y = Math.round(y);
    const bob = working && Math.floor(t * 12) % 2 ? 1 : 0;
    c.drawImage(miniSprite, x - 4, y - 7 + bob);
    if (working && Math.floor(t * 6) % 2) R(c, x + 4, y - 1, 1, 1, P.blue3);
  }

  // ---- Iconos ----
  const coinIcon = fromMap(['..###..', '.#$$$#.', '#$%$$$#', '#$%$$$#', '#$$$$$#', '.#$$$#.', '..###..'], { '#': P.gold0, $: P.gold2, '%': P.gold3 });
  const gearIcon = fromMap(['.#.#.#.', '#######', '.##.##.', '##...##', '.##.##.', '#######', '.#.#.#.'], { '#': P.ash });

  // ---- Manchas (16×16, 4 variantes × 3 estados por tipo) ----
  const stainCache = new Map();
  // Opción de accesibilidad "Sin sangre": la sangre pasa a ser tinta (mismos valores y mecánica).
  const inkMode = () => MD.meta && MD.meta.settings && MD.meta.settings.blood === false;
  function stainSprite(type, variant, stage) {
    const key = `${type}${variant}${stage}${inkMode() ? 'i' : ''}`;
    let s = stainCache.get(key);
    if (s) return s;
    const [c, x] = MD.canvas(16, 16);
    // Semilla por nombre (antes por longitud: cera/tela/seca compartían forma)
    let hash = 0;
    for (const ch of type) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = MD.rng(5000 + variant * 977 + (hash % 9973) * 131);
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
    } else if (type === 'hollin') {
      blob(6.8 * size + 0.8, P.ink, P.shadow, true);
    } else if (type === 'tela') {
      // Telaraña: radios y anillos finos, se lee por la forma aunque no se distinga el color
      const r0 = 7 * size + 0.5, spokes = 6 + variant;
      for (let k = 0; k < spokes; k++) {
        const a = (k / spokes) * Math.PI * 2 + variant;
        for (let d = 0; d < r0; d++) if ((d + k) % 4) R(x, 7.5 + Math.cos(a) * d, 7.5 + Math.sin(a) * d, 1, 1, d % 3 ? P.ash : P.paper);
      }
      for (const ring of [0.45, 0.85]) {
        const rr = r0 * ring;
        for (let k = 0; k < 24; k++) if (k % 3) { const a = (k / 24) * Math.PI * 2; R(x, 7.5 + Math.cos(a) * rr, 7.5 + Math.sin(a) * rr, 1, 1, P.bone); }
      }
    } else if (type === 'sangre' || type === 'seca') {
      const ink = inkMode();
      const fresh = type === 'sangre';
      const fill = ink ? (fresh ? P.mauve : P.dusk) : fresh ? P.wine2 : P.wine1;
      const edge = ink ? (fresh ? P.dusk : P.shadow) : fresh ? P.wine1 : P.wine0;
      const shine = ink ? P.ash : fresh ? P.wine3 : P.wood1;
      blob(5.8 * size + 0.8, fill, edge, false);
      const drops = Math.round(4 * size);
      for (let i = 0; i < drops; i++) {
        const a = rnd() * Math.PI * 2, d = 5 + rnd() * 2.5;
        R(x, 7.5 + Math.cos(a) * d, 7.5 + Math.sin(a) * d, rnd() < 0.5 ? 2 : 1, 1, fill);
      }
      if (fresh) R(x, 6, 6, 2, 1, shine);
      else for (let i = 0; i < 3 * size; i++) line(x, 5 + Math.round(rnd() * 3), 6 + Math.round(rnd() * 3), 8 + Math.round(rnd() * 3), 8 + Math.round(rnd() * 3), shine);
    } else if (type === 'restos') {
      const n = Math.max(1, Math.round(5 * size));
      for (let i = 0; i < n; i++) {
        const cx = 3 + rnd() * 10, cy = 4 + rnd() * 8;
        if (i % 2) { R(x, cx, cy, 4, 1, P.bone); R(x, cx - 1, cy - 1, 1, 3, P.paper); R(x, cx + 4, cy - 1, 1, 3, P.paper); }
        else { R(x, cx, cy, 2, 2, P.stone); R(x, cx + 1, cy - 1, 2, 1, P.mauve); }
      }
    }
    stainCache.set(key, c);
    return c;
  }
  const clearStainCache = () => stainCache.clear();

  // ---- Tiles de sala ----
  const PAPER = { wine: [P.wine1, P.wine0], green: [P.green1, P.green0], blue: [P.blue1, P.blue0], wood: [P.wood2, P.wood1], stone: [P.stone, P.dusk] };
  const BOOKS = [P.wine2, P.blue1, P.green1, P.gold1, P.bone, P.wine3, P.blue2, P.wood3];
  const FLOOR_SOLID = new Set(['t', 'h', 's', 'P', 'c', 'F', 'B', 'x', 'b', 'd', 'z', 'n', 'l', 'u', 'j', 'T', 'r']);
  const TALL = new Set(['p', 'L', 'K', 'g', 'A', 'q', 'o']);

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
    } else if (type === 'moqueta') {
      // Moqueta azul noche gastada (planta noble): la sangre roja se lee bien encima
      R(c, x, y, 16, 16, P.blue0);
      for (let k = 0; k < 4; k++) R(c, x + ((col * 5 + k * 4) % 16), y + k * 4 + 1, 1, 1, P.blue1);
      if ((col + row) % 3 === 0) { R(c, x + 7, y + 6, 2, 4, P.blue1); R(c, x + 6, y + 7, 4, 2, P.blue1); }
      if (rnd() < 0.35) R(c, x + Math.floor(rnd() * 13), y + Math.floor(rnd() * 13), 3, 2, P.night);
    } else if (type === 'hidraulica') {
      // Baldosa hidráulica (baño y lavandería)
      R(c, x, y, 16, 16, P.bone);
      R(c, x, y, 16, 1, P.ash);
      R(c, x, y, 1, 16, P.ash);
      R(c, x + 6, y + 2, 4, 1, P.blue1);
      R(c, x + 6, y + 13, 4, 1, P.blue1);
      R(c, x + 2, y + 6, 1, 4, P.blue1);
      R(c, x + 13, y + 6, 1, 4, P.blue1);
      R(c, x + 6, y + 6, 4, 4, (col + row) % 2 ? P.blue2 : P.wine2);
      R(c, x + 7, y + 7, 2, 2, P.paper);
    } else if (type === 'viejo') {
      // Tablones del ático: oscuros, con rendijas y nudos
      R(c, x, y, 16, 16, P.wood1);
      for (let i = 0; i < 4; i++) {
        R(c, x + i * 4 + 3, y, 1, 16, P.wood0);
        if ((col * 4 + i + row) % 7 === 0) R(c, x + i * 4 + 3, y + 4, 1, 6, P.ink);
        if (rnd() < 0.4) R(c, x + i * 4 + 1, y + Math.floor(rnd() * 13), 1, 3, P.wood2);
      }
      if (rnd() < 0.15) { R(c, x + 6, y + 6, 2, 2, P.wood0); R(c, x + 7, y + 7, 1, 1, P.wood2); }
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
    } else if (ch === 'b') {
      // Cama: cabecero arriba, almohada, sábana y colcha granate abajo
      R(c, x, y, 16, 16, P.paper);
      if (!same(-1, 0)) R(c, x, y, 1, 16, P.ash);
      if (!same(1, 0)) R(c, x + 15, y, 1, 16, P.ash);
      if (!same(0, -1)) { R(c, x, y, 16, 4, P.wood1); R(c, x, y, 16, 1, P.wood3); R(c, x + 3, y + 5, 10, 4, P.bone); }
      else if (!same(0, 1)) { R(c, x, y, 16, 13, P.wine2); R(c, x, y + 1, 16, 1, P.wine3); R(c, x, y + 13, 16, 3, P.wine1); }
      else { R(c, x, y + 8, 16, 8, P.wine2); R(c, x, y + 8, 16, 1, P.wine3); }
    } else if (ch === 'd') {
      R(c, x, y + 1, 16, 10, P.wood1);
      R(c, x, y + 1, 16, 1, P.wood2);
      if (!same(-1, 0)) R(c, x, y + 1, 1, 15, P.wood0);
      if (!same(1, 0)) R(c, x + 15, y + 1, 1, 15, P.wood0);
      R(c, x, y + 11, 16, 5, P.wood0);
      R(c, x + 3 + ((col * 3) % 6), y + 3, 6, 4, P.paper);
      R(c, x + 4 + ((col * 3) % 6), y + 4, 4, 1, P.ash);
      if (col % 2) R(c, x + 12, y + 3, 1, 4, P.ink);
    } else if (ch === 'z') {
      R(c, x + 2, y + 2, 12, 13, P.dusk);
      R(c, x + 3, y + 3, 10, 11, P.stone);
      R(c, x + 6, y + 6, 4, 4, P.ash);
      R(c, x + 7, y + 7, 2, 2, P.gold1);
      R(c, x + 11, y + 8, 1, 3, P.gold2);
    } else if (ch === 'n') {
      R(c, x, y + 2, 16, 4, P.wood1);
      R(c, x, y + 6, 16, 6, P.wood3);
      R(c, x, y + 6, 16, 1, P.wood4);
      if (!same(-1, 0)) R(c, x, y + 2, 2, 13, P.wood0);
      if (!same(1, 0)) R(c, x + 14, y + 2, 2, 13, P.wood0);
    } else if (ch === 'l') {
      R(c, x, y + 1, 16, 12, P.ash);
      R(c, x, y + 1, 16, 1, P.paper);
      R(c, x + 2, y + 3, 12, 7, P.blue1);
      R(c, x + 3, y + 4, 4, 1, P.blue3);
      R(c, x, y + 13, 16, 3, P.stone);
    } else if (ch === 'u') {
      R(c, x, y, 16, 16, P.paper);
      if (!same(0, -1)) R(c, x, y, 16, 2, P.ash);
      if (!same(0, 1)) { R(c, x, y + 13, 16, 3, P.ash); R(c, x + 2, y + 14, 2, 2, P.gold1); R(c, x + 12, y + 14, 2, 2, P.gold1); }
      R(c, x + (same(-1, 0) ? 0 : 3), y + (same(0, -1) ? 0 : 3), 16 - (same(-1, 0) ? 0 : 3) - (same(1, 0) ? 0 : 3), 10 + (same(0, -1) ? 3 : 0), P.blue2);
      if (!same(-1, 0)) R(c, x, y, 2, 16, P.ash);
      if (!same(1, 0)) R(c, x + 14, y, 2, 16, P.ash);
    } else if (ch === 'j') {
      R(c, x + 1, y + 2, 14, 13, P.wood0);
      R(c, x + 2, y + 9, 12, 5, P.wood4);
      for (let k = 2; k < 14; k += 3) R(c, x + k, y + 2, 1, 12, P.wood3);
      R(c, x + 1, y + 2, 14, 1, P.wood3);
      R(c, x + 6, y + 7, 3, 2, P.bone);
    } else if (ch === 'T') {
      R(c, x, y, 16, 16, P.stone);
      if (!same(0, -1)) { R(c, x, y, 16, 3, P.ash); R(c, x, y, 16, 1, P.bone); }
      if (!same(0, 1)) R(c, x, y + 12, 16, 4, P.dusk);
      if (!same(-1, 0)) R(c, x, y, 2, 16, P.dusk);
      if (!same(1, 0)) R(c, x + 14, y, 2, 16, P.dusk);
      if (row % 2) for (let k = 2; k < 16; k += 5) R(c, x + k, y + 7, 1, 1, P.ash);
    } else if (ch === 'r') {
      R(c, x + 3, y + 12, 10, 2, P.wood1);
      R(c, x + 4, y + 6, 7, 5, P.wood4);
      R(c, x + 9, y + 3, 4, 4, P.wood4);
      R(c, x + 11, y + 4, 1, 1, P.ink);
      R(c, x + 4, y + 5, 3, 1, P.wine3);
      R(c, x + 5, y + 11, 1, 2, P.wood1);
      R(c, x + 10, y + 11, 1, 2, P.wood1);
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
    } else if (s.type === 'A') {
      // Armario: 2 tiles de ancho, alto, con puertas y pomos
      const w = s.right ? 15 : 16;
      R(c, x, y - 12, w, 28, P.wood0);
      R(c, x + 1, y - 11, w - 2, 26, P.wood2);
      R(c, x + (s.left ? 1 : 0), y - 13, w - (s.left ? 1 : 0), 2, P.wood3);
      R(c, x + 3, y - 8, w - 6, 18, P.wood1);
      if (s.right) R(c, x, y - 11, 1, 26, P.wood0);
      R(c, s.left ? x + w - 3 : x + 2, y + 1, 2, 2, P.gold2);
    } else if (s.type === 'q') {
      // Maniquí de costura
      R(c, x + 7, y + 6, 2, 8, P.wood1);
      R(c, x + 4, y + 13, 8, 2, P.wood1);
      R(c, x + 4, y - 8, 8, 14, P.bone);
      R(c, x + 3, y - 6, 10, 6, P.bone);
      R(c, x + 4, y - 8, 8, 1, P.paper);
      R(c, x + 10, y - 6, 2, 11, P.ash);
      R(c, x + 6, y - 11, 4, 3, P.wood3);
      R(c, x + 5, y - 2, 6, 1, P.wine2);
    } else if (s.type === 'o') {
      // Telescopio de latón sobre trípode
      line(c, x + 8, y + 2, x + 3, y + 14, P.wood1);
      line(c, x + 8, y + 2, x + 13, y + 14, P.wood1);
      line(c, x + 8, y + 2, x + 8, y + 14, P.wood1);
      line(c, x + 2, y - 2, x + 14, y - 10, P.gold1);
      line(c, x + 2, y - 1, x + 14, y - 9, P.gold0);
      line(c, x + 3, y - 3, x + 12, y - 9, P.gold2);
      R(c, x + 13, y - 12, 3, 4, P.gold1);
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

  // Montaplatos (Llave de servicio): trampilla en la pared; abierta deja ver la cuerda
  function drawLift(c, x, y, open, t) {
    R(c, x + 1, y - 1, 14, 16, P.wood0);
    R(c, x + 2, y, 12, 14, open ? P.ink : P.wood2);
    if (open) {
      R(c, x + 7, y, 1, 14, P.wood4);
      R(c, x + 4, y + 9, 8, 3, P.wood3);
      if (Math.floor(t * 2) % 2) R(c, x + 2, y, 12, 1, P.gold2);
    } else {
      R(c, x + 2, y + 6, 12, 1, P.wood1);
      R(c, x + 7, y + 8, 2, 3, P.gold1);
      R(c, x + 7, y + 10, 2, 1, P.ink);
    }
    R(c, x + 1, y + 15, 14, 1, P.wood3);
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

  // Vidriera de la capilla (cara norte, 1 tile por ventana ojival)
  function stainedGlass(c, x, y, col) {
    const top = y - 12;
    R(c, x + 2, top, 12, 19, P.ink);
    R(c, x + 4, top - 2, 8, 2, P.ink);
    const panes = [P.wine3, P.blue2, P.gold2, P.green2, P.blue1, P.wine2];
    for (let py = 0; py < 4; py++) for (let px = 0; px < 2; px++) R(c, x + 3 + px * 5, top + 1 + py * 4, 4, 3, panes[(py + px + col) % panes.length]);
    R(c, x + 1, top + 17, 14, 2, P.stone);
  }

  // Madriguera en el zócalo: de aquí salen las ratas
  function ratHole(c, x, y) {
    R(c, x + 4, y + 8, 8, 8, P.ink);
    R(c, x + 5, y + 7, 6, 1, P.ink);
    R(c, x + 3, y + 8, 1, 8, P.wood0);
    R(c, x + 12, y + 8, 1, 8, P.wood0);
  }

  // Engranaje del mecanismo de la torre (decoración de pared)
  function gearDeco(c, x, y, col) {
    const cx = x + 8, cy = y - 3, r = col % 2 ? 7 : 6;
    for (let py = -r - 2; py <= r + 2; py++) for (let px = -r - 2; px <= r + 2; px++) {
      const d = Math.hypot(px, py), a = Math.atan2(py, px);
      const tooth = Math.cos(a * 8) > 0.4;
      if (d <= r || (tooth && d <= r + 2)) R(c, cx + px, cy + py, 1, 1, d < 2.5 ? P.ink : d < r - 2 ? P.stone : P.ash);
    }
    R(c, cx - 1, cy - 1, 2, 2, P.gold1);
  }

  // Escalera de bajada (pared oeste)
  function drawStairsDown(c, cells, ox, oy, t) {
    const minR = Math.min(...cells.map(k => k.r));
    const x = ox, y = minR * T + oy, h = cells.length * T;
    R(c, x, y, 16, h, P.ink);
    for (let i = 0; i < 4; i++) R(c, x + 2 + i * 3, y + 2, 2, h - 4, [P.dusk, P.shadow, P.night, P.ink][i]);
    R(c, x + 13, y, 3, h, P.wood3);
    if (Math.floor(t * 2) % 2) MD.font.draw(c, '↓', x + 6, y + h / 2 - 4, P.ash);
  }

  // Espejo del dormitorio principal (escalera secreta al ático)
  function drawMirror(c, x, y, open, t) {
    const top = y - 13;
    R(c, x, top, 32, 29, P.gold0);
    R(c, x + 1, top + 1, 30, 27, P.gold1);
    if (!open) {
      R(c, x + 3, top + 3, 26, 23, P.blue1);
      R(c, x + 3, top + 3, 26, 10, P.blue2);
      line(c, x + 6, top + 6, x + 12, top + 12, P.blue3);
      line(c, x + 9, top + 5, x + 16, top + 12, P.blue3);
    } else {
      R(c, x + 3, top + 3, 26, 23, P.ink);
      for (let i = 0; i < 5; i++) R(c, x + 6 + i * 2, top + 6 + i * 4, 20 - i * 4, 2, P.dusk);
      if (Math.floor(t * 2) % 2) R(c, x + 3, top + 3, 26, 1, P.blue3);
    }
  }

  function drawDoor(c, door, room, ox, oy, open, locked) {
    const cs = door.cells;
    const minC = Math.min(...cs.map(k => k.c)), minR = Math.min(...cs.map(k => k.r));
    const n = cs.length;
    if (locked) {
      // Puerta de la torre: cadenas y candado hasta las 23:55
      const x = minC * T + ox, w = n * T;
      const y = door.dir === 'S' ? (room.h - 1) * T + oy : T + oy;
      R(c, x, y, w, 16, P.shadow);
      R(c, x + 1, y + 1, w - 2, 6, P.wood1);
      line(c, x + 1, y + 1, x + w - 2, y + 6, P.ash);
      line(c, x + 1, y + 6, x + w - 2, y + 1, P.ash);
      R(c, x + w / 2 - 3, y + 3, 6, 5, P.gold1);
      R(c, x + w / 2 - 1, y + 5, 2, 2, P.ink);
      return;
    }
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
        else if (ch === 'v') stainedGlass(x, px, py, col);
        else if (ch === 'H') ratHole(x, px, py);
        else if (ch === 'G') gearDeco(x, px, py, col);
        else if (FLOOR_SOLID.has(ch)) furniture(x, room, ch, px, py, col, row);
        else if (TALL.has(ch)) {
          talls.push({
            type: ch, x: px, y: py, sortY: py + T, seed: room.seed + col * 13 + row * 7,
            top: room.map[row - 1][col] !== ch, left: room.map[row][col + 1] === ch, right: room.map[row][col - 1] === ch,
          });
        }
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

  // ======== Criaturas (F3/F4) ========
  // Siluetas de un solo color (destello al recibir daño, fantasma del contrarreloj). Sin alfa.
  const silhouettes = new Map();
  function tinted(src, color) {
    let byColor = silhouettes.get(src);
    if (!byColor) { byColor = new Map(); silhouettes.set(src, byColor); }
    let out = byColor.get(color);
    if (!out) {
      const [c, x] = MD.canvas(src.width, src.height);
      x.drawImage(src, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, src.width, src.height);
      out = c;
      byColor.set(color, out);
    }
    return out;
  }

  const CR_PAL = { o: P.ink, S: P.stone, s: P.mauve, a: P.wine4, e: P.wine3, n: P.wine4, t: P.wine4, D: P.dusk, h: P.mauve, l: P.stone, r: P.wine3, B: P.bone, w: P.wine2, k: P.ash };
  const sprites2 = (frames, pal = CR_PAL) => {
    const right = frames.map(f => fromMap(f, pal));
    return { R: right, L: right.map(mirror) };
  };
  const RAT = sprites2([
    ['........oo..', '...ooooooao.', '..oSsssSSSeo', 'ttoSSSSSSSSn', '..oSSSSSSSo.', '...o.o.o.o..'],
    ['........oo..', '...ooooooao.', '..oSsssSSSeo', 'ttoSSSSSSSSn', '..oSSSSSSSo.', '..o.o.o.o...'],
  ]);
  const BIGRAT = sprites2([
    ['..........ooo...', '....oooooooaao..', '...oDDhhhhDDDeo.', '..oDDDDDDDDDDDDo', 'ttoDDDDDDDDDDDDn', '..oDDDDDDDDDDDo.', '...oDDDDDDDDDo..', '....o.o..o.o....'],
    ['..........ooo...', '....oooooooaao..', '...oDDhhhhDDDeo.', '..oDDDDDDDDDDDDo', 'ttoDDDDDDDDDDDDn', '..oDDDDDDDDDDDo.', '...oDDDDDDDDDo..', '...o.o..o.o.....'],
  ]);
  const SPIDER = sprites2([
    ['l..l....l..l', '.l..l..l..l.', '..l.llll.l..', '...loooolo..', 'llloorrooll.', '...lohhol...', '..l.llll.l..', '.l..l..l..l.', 'l..l....l..l'],
    ['.l..l..l..l.', 'l..l....l..l', '..l.llll.l..', '...loooolo..', 'llloorrooll.', '...lohhol...', '..l.llll.l..', 'l..l....l..l', '.l..l..l..l.'],
  ], { ...CR_PAL, o: P.ink, l: P.stone, h: P.mauve });
  const WEAVER = sprites2([
    ['..l..l....l..l..', '.l..l......l..l.', 'l..l..oooo..l..l', '..l..oBBBBo..l..', '.l..oBwBBwBo..l.', 'llloBBBrrBBBolll', '...oBBwBBwBBo...', '..l.oBBBBBBo.l..', '.l...oBBBBo...l.', 'l..l..oooo..l..l', '.l..l......l..l.'],
    ['.l..l......l..l.', '..l..l....l..l..', 'l..l..oooo..l..l', '..l..oBBBBo..l..', '.l..oBwBBwBo..l.', 'llloBBBrrBBBolll', '...oBBwBBwBBo...', '..l.oBBBBBBo.l..', '.l...oBBBBo...l.', '.l..l......l..l.', 'l..l..oooo..l..l'],
  ], { ...CR_PAL, l: P.ash });
  const CAT = sprites2([
    ['..........o..o', '..........oooo', '.t........ogog', 't.oDDDDDDDDDD.', 't.oDDDDDDDDDD.', '.toDDDDDDDDDD.', '..o.o....o.o..', '..o.o....o.o..'],
    ['..........o..o', '..........oooo', '.t........ogog', 't.oDDDDDDDDDD.', 't.oDDDDDDDDDD.', '.toDDDDDDDDDD.', '...o.o..o.o...', '...o.o..o.o...'],
  ], { o: P.ink, t: P.ink, D: P.shadow, g: P.gold2 });

  function drawCreature(c, cr, ox, oy, t) {
    const x = Math.round(cr.x + ox), y = Math.round(cr.y + oy);
    const frame = cr.moving ? Math.floor(t * 10 + cr.phase) % 2 : 0;
    const flash = cr.flash > 0 && Math.floor(t * 30) % 2;
    let img = null, dx = 0, dy = 0;
    if (cr.kind === 'rata') { img = RAT[cr.fx < 0 ? 'L' : 'R'][frame]; dx = -6; dy = -6; }
    else if (cr.kind === 'ratazo') { img = BIGRAT[cr.fx < 0 ? 'L' : 'R'][frame]; dx = -8; dy = -8; }
    else if (cr.kind === 'arana') { img = SPIDER.R[frame]; dx = -6; dy = -8; }
    else if (cr.kind === 'tejedora') { img = WEAVER.R[frame]; dx = -8; dy = -10; }
    else if (cr.kind === 'nido') { drawNest(c, x, y, t, flash); return; }
    else if (cr.kind === 'madre') { drawMother(c, x, y, t, cr, flash); return; }
    dither(c, x - 5, y - 1, 10, 2, 0.5, P.ink);
    c.drawImage(flash ? tinted(img, P.paper) : img, x + dx, y + dy);
    if (cr.stun > 0 && Math.floor(t * 6) % 2) { R(c, x - 4, y + dy - 3, 1, 1, P.gold3); R(c, x + 3, y + dy - 4, 1, 1, P.gold3); }
    if (cr.hp < cr.maxHp && cr.maxHp >= 10) {
      R(c, x - 7, y + dy - 4, 14, 2, P.ink);
      R(c, x - 7, y + dy - 4, Math.round(14 * (cr.hp / cr.maxHp)), 2, P.wine3);
    }
  }

  // Sprites grandes dibujados píxel a píxel: se pintan una vez por variante y se reutilizan
  const bigCache = new Map();
  function cached(key, w, h, paint) {
    let img = bigCache.get(key);
    if (!img) { const [cc, xx] = MD.canvas(w, h); paint(xx); img = cc; bigCache.set(key, img); }
    return img;
  }

  function drawNest(c, x, y, t, flash) {
    const pulse = Math.floor(t * 3) % 2;
    // origen del sprite en (-9, -9) respecto a (x, y)
    const img = cached(`nest${flash ? 1 : 0}${pulse}`, 19, 13, k => {
      for (let py = -9; py <= 3; py++) for (let px = -9; px <= 9; px++) {
        const d = Math.hypot(px / 9, (py + 3) / 7);
        if (d <= 1) R(k, px + 9, py + 9, 1, 1, flash ? P.paper : (px * 3 + py * 5) % 7 === 0 ? P.wood2 : d > 0.85 ? P.wood1 : (px + py) % 3 ? P.wood4 : P.wood3);
      }
      R(k, 5, 5, 3, 3, P.ink);
      R(k, 11, 7, 3, 3, P.ink);
      if (pulse) { R(k, 6, 6, 1, 1, P.wine3); R(k, 12, 8, 1, 1, P.wine3); }
    });
    c.drawImage(img, Math.round(x) - 9, Math.round(y) - 9);
  }

  // La Tejedora: abdomen con calavera, 8 patas articuladas, 8 ojos.
  // Las patas se mueven cada fotograma; cuerpo y cabeza salen de la caché.
  function motherBody(flash, hidden) {
    // origen en (-15, -21) respecto a (x, y): cabeza (y-21..y-7) y abdomen (y-8..y+16)
    return cached(`mother${flash ? 1 : 0}${hidden ? 1 : 0}`, 31, 38, k => {
      const body = flash ? P.paper : hidden ? P.night : P.shadow;
      for (let py = -12; py <= 12; py++) for (let px = -15; px <= 15; px++) {
        if ((px / 15) ** 2 + (py / 12) ** 2 <= 1) R(k, px + 15, py + 25, 1, 1, body);
      }
      if (!flash) {
        R(k, 10, 22, 10, 8, P.bone);
        R(k, 11, 24, 3, 3, P.ink);
        R(k, 16, 24, 3, 3, P.ink);
        R(k, 12, 29, 6, 2, P.bone);
        for (let q = -2; q <= 2; q += 2) R(k, 15 + q, 29, 1, 2, P.ink);
      }
      for (let py = -7; py <= 7; py++) for (let px = -9; px <= 9; px++) {
        if ((px / 9) ** 2 + (py / 7) ** 2 <= 1) R(k, px + 15, py + 7, 1, 1, flash ? P.paper : P.dusk);
      }
    });
  }

  function drawMother(c, x, y, t, cr, flash) {
    const legs = flash ? P.paper : P.dusk;
    for (let k = 0; k < 8; k++) {
      const side = k < 4 ? -1 : 1, i = k % 4;
      const sway = Math.sin(t * (cr.phase3 ? 9 : 5) + k) * 3;
      const bx = x + side * 6, by = y - 6 + i * 4;
      const jx = x + side * (20 + i * 2), jy = y - 18 + i * 9 + sway;
      const fx = x + side * (26 + i * 3), fy = y - 2 + i * 7 - sway;
      line(c, Math.round(bx), Math.round(by), Math.round(jx), Math.round(jy), legs);
      line(c, Math.round(jx), Math.round(jy), Math.round(fx), Math.round(fy), legs);
      R(c, jx - 1, jy - 1, 2, 2, P.mauve);
    }
    c.drawImage(motherBody(flash, cr.hidden), Math.round(x) - 15, Math.round(y) - 21);
    const blink = Math.floor(t * 2) % 7 === 0;
    for (let k = 0; k < 8; k++) R(c, x - 7 + k * 2, y - 17 + (k % 2) * 2, 1, blink ? 0 : 2, P.wine3);
    if (cr.hidden) for (let k = 0; k < 4; k++) R(c, x - 20 + k * 13, y - 26, 1, 12, P.paper);
  }

  function drawCat(c, x, y, t, moving, fx) {
    x = Math.round(x);
    y = Math.round(y);
    dither(c, x - 5, y - 1, 10, 2, 0.5, P.ink);
    c.drawImage(CAT[fx < 0 ? 'L' : 'R'][moving ? Math.floor(t * 12) % 2 : 0], x - 7, y - 8);
  }

  function drawTrap(c, x, y, sprung) {
    x = Math.round(x);
    y = Math.round(y);
    R(c, x - 5, y - 2, 10, 4, P.stone);
    R(c, x - 5, y - 2, 10, 1, P.ash);
    for (let k = -4; k <= 4; k += 2) R(c, x + k, y - (sprung ? 4 : 3), 1, sprung ? 3 : 1, P.ash);
  }

  function drawWeb(c, x, y, t) {
    x = Math.round(x);
    y = Math.round(y);
    const s = Math.floor(t * 12) % 2;
    R(c, x - 2, y, 5, 1, P.paper);
    R(c, x, y - 2, 1, 5, P.paper);
    if (s) { R(c, x - 2, y - 2, 1, 1, P.bone); R(c, x + 2, y + 2, 1, 1, P.bone); }
    else { R(c, x + 2, y - 2, 1, 1, P.bone); R(c, x - 2, y + 2, 1, 1, P.bone); }
  }

  // Fantasma del contrarreloj: tu mejor ruta, como silueta azul que parpadea
  function drawGhost(c, x, y, fx, fy, t) {
    if (Math.floor(t * 20) % 2) return;
    const dir = Math.abs(fx) > Math.abs(fy) + 0.01 ? (fx > 0 ? 'R' : 'L') : fy < 0 ? 'U' : 'D';
    c.drawImage(tinted(hero[dir][Math.floor(t * 8) % 4], P.blue2), Math.round(x) - 8, Math.round(y) - 15);
  }

  // Destello del jugador al recibir un mordisco
  function drawHeroFlash(c, x, y, fx, fy) {
    const dir = Math.abs(fx) > Math.abs(fy) + 0.01 ? (fx > 0 ? 'R' : 'L') : fy < 0 ? 'U' : 'D';
    c.drawImage(tinted(hero[dir][0], P.wine4), Math.round(x) - 8, Math.round(y) - 15);
  }

  // ---- Oscuridad del ático: tramado por bloques de 8×8 alrededor de las fuentes de luz ----
  // Los bloques seguidos con el mismo nivel de tramado se pintan de una vez (de ~800 rellenos a unas decenas)
  function darkness(c, lights, top, height) {
    for (let by = top; by < top + height; by += 8) {
      let runX = 0, runL = 0;
      for (let bx = 0; bx <= MD.W; bx += 8) {
        let L = 0;
        if (bx < MD.W) {
          let d = Infinity;
          for (const l of lights) d = Math.min(d, Math.hypot(bx + 4 - l.x, by + 4 - l.y) - l.r);
          const level = MD.clamp(d / 28, 0, 1) * 0.9;
          L = level > 0.05 ? Math.round(level * 16) : 0;
        }
        if (bx === MD.W || L !== runL) {
          if (runL > 0) dither(c, runX, by, bx - runX, 8, runL / 16, P.ink);
          runX = bx;
          runL = L;
        }
      }
    }
  }

  // ---- La última hebra (spec 004): iconos 8×8, hilos en las puertas, capullo y sombra de La Tejedora ----
  const ICON_ROWS = {
    doblon: [['..####..', '.#$$$$#.', '#$%$$$$#', '#$%$#$$#', '#$$$#$$#', '#$$$$$$#', '.#$$$$#.', '..####..'], { '#': P.gold0, $: P.gold2, '%': P.gold3 }],
    aguja: [['.......%', '......%.', '.....%..', '....%...', '...%....', '..%.....', '.%%.....', '%.%.....'], { '%': P.paper }],
    alpiste: [['..#..#..', '...##...', '..#$$#..', '.#$$$$#.', '#$o$$o$#', '#$$o$$$#', '#$$$$$$#', '.######.'], { '#': P.wood1, $: P.wood4, o: P.gold1 }],
    llave_mayordomo: [['........', '.##.....', '#..#....', '#..#####', '.##..#.#', '........', '........', '........'], { '#': P.gold2 }],
    llave_paso: [['.######.', '.#$##$#.', '...##...', '...##...', '...##...', '...##...', '..####..', '..#..#..'], { '#': P.gold1, $: P.gold3 }],
    placa: [['########', '#bbbbbb#', '#bbBbbb#', '#bBBBbb#', '#bbBbbb#', '#bbbbbb#', '#bbbbbb#', '########'], { '#': P.ash, b: P.blue0, B: P.blue1 }],
    foto: [['########', '#pppppp#', '#ppkkpp#', '#ppkkpp#', '#pkkkkp#', '#pkkkkp#', '#pppppp#', '########'], { '#': P.wood4, p: P.paper, k: P.stone }],
    fragmento: [['...#....', '..#b#...', '..#bb#..', '.#bbbb#.', '.#bwbb#.', '#bbwbbb#', '.#bbbb#.', '..####..'], { '#': P.blue2, b: P.blue3, w: P.paper }],
    tijeras: [['%.....%.', '.%...%..', '..%.%...', '...%....', '..%.%...', '.##.##..', '#..#..#.', '.##.##..'], { '%': P.paper, '#': P.ash }],
    llave_servicio: [['........', '.##.....', '#..#....', '#..#####', '.##..#.#', '.....#..', '........', '........'], { '#': P.ash }],
    manivela: [['......##', '......##', '......#.', '......#.', '......#.', '#######.', '#.......', '##......'], { '#': P.ash }],
    partitura: [['########', '#pppppp#', '#------#', '#pp●ppp#', '#------#', '#pppp●p#', '#------#', '########'], { '#': P.bone, p: P.paper, '-': P.stone, '●': P.ink }],
    llave_cuerda: [['..##....', '.#..#...', '.#..#...', '..##....', '...#....', '...###..', '...#....', '...##...'], { '#': P.gold2 }],
    pendulo: [['...#....', '...#....', '...#....', '...#....', '..###...', '.#$$$#..', '.#$%$#..', '..###...'], { '#': P.gold1, $: P.gold2, '%': P.gold3 }],
  };
  let ICONS = null;
  function drawItemIcon(c, id, x, y) {
    if (!ICONS) ICONS = Object.fromEntries(Object.entries(ICON_ROWS).map(([k, [rows, pal]]) => [k, fromMap(rows, pal)]));
    if (ICONS[id]) c.drawImage(ICONS[id], Math.round(x), Math.round(y));
  }
  // Objeto en el suelo (para coger): su icono flotando un poco, con brillo
  function drawEscapeItem(c, o, x, y, t) {
    const id = (o.gives && o.gives.items && o.gives.items[0]) || null;
    const bob = Math.round(Math.sin(t * 3 + o.c) * 1.5);
    R(c, x - 4, y + 4, 8, 2, P.shadow);
    if (id) drawItemIcon(c, id, x - 4, y - 5 + bob);
    if (Math.floor(t * 3 + o.r) % 3 === 0) R(c, x + 4, y - 6 + bob, 1, 1, P.gold3);
  }
  // Hilos sobre una puerta cosida: 'fina' gris en aspa, 'nudo' gruesa con un nudo en medio, 'llave' una cerradura
  function drawThread(c, door, room, ox, oy, thread, t) {
    const cs = door.cells;
    const minC = Math.min(...cs.map(k => k.c)), minR = Math.min(...cs.map(k => k.r));
    const n = cs.length;
    let x, y, w, h;
    if (door.dir === 'N') { x = minC * T + ox; y = T + oy - 10; w = n * T; h = 26; }
    else if (door.dir === 'S') { x = minC * T + ox; y = (room.h - 1) * T + oy; w = n * T; h = 10; }
    else { x = (door.dir === 'W' ? 0 : room.w - 1) * T + ox + 2; y = minR * T + oy; w = 12; h = n * T; }
    if (thread === 'llave') {
      R(c, x + w / 2 - 3, y + h / 2 - 2, 6, 5, P.gold1);
      R(c, x + w / 2 - 1, y + h / 2, 2, 2, P.ink);
      return;
    }
    const col = thread === 'nudo' ? P.bone : P.ash;
    const sway = Math.floor(t * 2) % 2;
    for (let k = 0; k < 4; k++) {
      line(c, x + 1, y + 1 + k * (h / 4), x + w - 2, y + h - 2 - k * (h / 4) + sway, k % 2 ? P.paper : col);
    }
    if (thread === 'nudo') {
      R(c, x + w / 2 - 3, y + h / 2 - 3, 6, 6, P.bone);
      R(c, x + w / 2 - 2, y + h / 2 - 2, 4, 4, P.paper);
      line(c, x + w / 2 - 3, y + h / 2, x + w / 2 + 2, y + h / 2, P.ash);
    }
  }
  // Capullo de seda donde despiertas (centro en x, y)
  function drawCocoon(c, x, y, t, open) {
    x = Math.round(x); y = Math.round(y);
    R(c, x - 6, y - 3, 12, 6, P.shadow);
    for (let k = 0; k < 7; k++) R(c, x - 5 + (k % 2), y - 14 + k * 2, 10 - (k % 2) * 2, 2, k % 2 ? P.bone : P.paper);
    if (open) { R(c, x - 2, y - 13, 4, 9, P.ink); }
    line(c, x, y - 14, x + 2, y - 30 + Math.round(Math.sin(t) * 2), P.ash);
  }
  // Sombra de La Tejedora cruzando la pared del fondo (ambiente; nunca tapa un texto)
  function drawSpiderShadow(c, x, y, t) {
    x = Math.round(x); y = Math.round(y);
    dither(c, x - 6, y - 4, 12, 8, 0.75, P.ink);
    const step = Math.floor(t * 10) % 2;
    for (let k = -1; k <= 1; k += 2) for (let i = 0; i < 4; i++) {
      const lx = x + k * (6 + i * 2), ly = y - 3 + i * 2 + (i % 2 === step ? 1 : -1);
      line(c, x + k * 3, y - 2 + i, lx, ly, P.ink);
    }
  }

  MD.gfx = {
    canvas, ctx, R, line, dither, box,
    drawItemIcon, drawEscapeItem, drawThread, drawCocoon, drawSpiderShadow,
    drawHero, drawRobot, drawMini, drawNote, drawMosaic, drawArrow, drawAnselmo, drawDoor, drawGrandClock, drawShelfSecret,
    drawStairsDown, drawMirror, drawLift, drawCreature, drawCat, drawTrap, drawWeb, drawGhost, drawHeroFlash, darkness,
    tallSprite, roomBg, stainLayer, markStains, resetStains, stainSprite, clearStainCache, titleBg,
    coinIcon, gearIcon,
  };
})();
