'use strict';
// Escenas de «La última hebra» (spec 004): menú de entrada, intro, inventario, candado,
// secuencia, cuaderno y final. Usan las piezas de scenes.js (MD.sceneKit) y el motor MD.makeEscape.
(() => {
  const P = MD.PAL;
  const g = MD.gfx, font = MD.font;
  const { SC, go, region, menuKey, drawMenu, text } = MD.sceneKit;

  let E = null; // motor del intento en curso

  // Empieza o retoma un intento. resume=true usa meta.escapeRun (si está roto, empieza de cero y avisa).
  function startEscape(resume) {
    const meta = MD.meta;
    const saved = resume ? meta.escapeRun : null;
    const seed = saved ? saved.seed : (Math.random() * 4294967296) >>> 0;
    E = MD.makeEscape({ seed, data: MD.ESCAPE, saved });
    const broken = resume && saved && !E.restored;
    meta.escapeRun = E.snapshot();
    MD.state.save();
    MD.play.newRun('escape', { engine: E, hooks: playHooks() });
    if (!resume || broken) go('escIntro', { notice: broken ? 'EL INTENTO GUARDADO NO SE PODÍA LEER: EMPIEZA DE NUEVO.' : '' });
    else go('play');
  }

  // Lo que play.js avisa: guardar el intento y llegar a la salida
  function playHooks() {
    return {
      onSave() {
        if (!E || E.state.done) return;
        MD.meta.escapeRun = E.snapshot();
        MD.state.save();
      },
      onDone: () => finish(),
      onRoom: () => MD.play.saveProgress(),
    };
  }

  // Acción en el juego: examinar o usar lo que haya cerca; candados y secuencias abren su pantalla
  function act() {
    const r = MD.play.interact();
    if (r && r.open) go(r.open === 'lock' ? 'escLock' : 'escSeq', { obj: r.obj, res: r });
  }

  // Fin del intento: solo cambia meta.escape y meta.escapeRun (spec §8, H5)
  function finish() {
    if (!E) return;
    const meta = MD.meta;
    const score = E.score(), hints = E.hintsUsed();
    const esc = meta.escape;
    const record = esc.best == null || score < esc.best;
    esc.runs++;
    esc.done = true;
    if (record) { esc.best = Math.round(score * 10) / 10; esc.bestHints = hints; }
    esc.memories = [...new Set([...esc.memories, ...E.state.memories])];
    meta.escapeRun = null;
    // saveNow y no save: se llega aquí desde el juego, donde el guardado automático no sube a la nube
    MD.state.saveNow();
    go('escEnd', { time: E.state.t, score, hints, memories: E.state.memories.size, all: E.state.memories.size >= Object.keys(MD.ESCAPE.memories).length, record });
  }

  // ---- Entrada desde el título cuando hay un intento a medias ----
  SC.escMenu = {
    enter() { this.sel = 0; this.confirm = false; },
    items() {
      if (this.confirm) {
        return [
          { label: 'NO, VOLVER', fn: () => { this.confirm = false; this.sel = 0; } },
          { label: 'SÍ, EMPEZAR DE NUEVO', fn: () => { MD.meta.escapeRun = null; MD.state.save(); startEscape(false); } },
        ];
      }
      return [
        { label: 'CONTINUAR', fn: () => startEscape(true) },
        { label: 'EMPEZAR DE NUEVO', fn: () => { this.confirm = true; this.sel = 0; MD.say('¿Empezar de nuevo? Se pierde el intento a medias.'); } },
        { label: 'VOLVER', fn: () => go('title') },
      ];
    },
    key(a) {
      if (a === 'back') { if (this.confirm) { this.confirm = false; this.sel = 0; } else go('title'); return; }
      menuKey(this, a);
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.ink);
      text(c, 'LA ÚLTIMA HEBRA', MD.W / 2, 24, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      const run = MD.meta.escapeRun;
      if (this.confirm) text(c, 'SE PERDERÁ EL INTENTO A MEDIAS. ¿SEGURO?', MD.W / 2, 60, P.wine4, { align: 'center' });
      else if (run) {
        const room = MD.ROOMS.find(r => r.id === run.room);
        text(c, `${room ? room.name.toUpperCase() : ''} · ${MD.fmtTime(run.t)}`, MD.W / 2, 60, P.ash, { align: 'center' });
      }
      drawMenu(c, this, 90, MD.W / 2, 14);
    },
  };

  // Tarjetas de texto que se escriben solas (intro y final)
  function typeOut(scene, dt, full) {
    if (scene.shown >= full) return;
    const before = Math.floor(scene.shown);
    scene.shown = Math.min(full, scene.shown + dt * 45);
    if (Math.floor(scene.shown) !== before && Math.floor(scene.shown) % 2 === 0) MD.audio.sfx('type');
  }
  function drawCard(c, card, shown, count, index, footer) {
    const lines = font.wrap(card.slice(0, Math.floor(shown)), 46);
    const all = font.wrap(card, 46);
    const y0 = Math.round(MD.H / 2 - (all.length * 11) / 2) - 6;
    lines.forEach((l, k) => text(c, l, 24, y0 + k * 11, l.includes('·') ? P.gold2 : P.bone, { shadow: P.ink }));
    for (let k = 0; k < count; k++) g.R(c, MD.W / 2 - count * 4 + k * 8, MD.H - 22, 5, 2, k === index ? P.gold2 : P.dusk);
    text(c, footer, MD.W / 2, MD.H - 12, P.mauve, { align: 'center', shadow: P.ink });
  }
  // Hilos que cuelgan de arriba, para las tarjetas
  function drawThreads(c, k) {
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 36 + Math.round(Math.sin(k * 0.7 + i) * 3);
      const h = 18 + ((i * 37) % 40);
      g.R(c, x, 0, 1, h, i % 3 ? P.ash : P.paper);
    }
  }

  // ---- Intro: la carta de 1988 ----
  SC.escIntro = {
    enter(d = {}) { this.i = 0; this.shown = 0; this.notice = d.notice || ''; this.k = 0; MD.audio.music(null); MD.say(MD.ESCAPE.text.intro[0]); },
    update(dt) { this.k += dt; typeOut(this, dt, MD.ESCAPE.text.intro[this.i].length); },
    key(a) {
      const cards = MD.ESCAPE.text.intro;
      if (a === 'back') { go('play'); return; }
      if (!['confirm', 'action', 'tap', 'start'].includes(a)) return;
      if (this.shown < cards[this.i].length) { this.shown = cards[this.i].length; return; }
      if (++this.i >= cards.length) { go('play'); return; }
      this.shown = 0;
      MD.say(cards[this.i]);
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.ink);
      drawThreads(c, this.k);
      if (this.notice) text(c, this.notice, MD.W / 2, 30, P.wine4, { align: 'center' });
      drawCard(c, MD.ESCAPE.text.intro[this.i], this.shown, MD.ESCAPE.text.intro.length, this.i, 'ESPACIO: SEGUIR · ESC: SALTAR');
    },
  };

  // Fondo común de las pantallas del modo: el juego detrás, oscurecido
  function backdrop(c, w = 280, h = 150) {
    MD.play.render(c, true);
    g.dither(c, 0, 0, MD.W, MD.H, 0.65, P.ink);
    const x = Math.round((MD.W - w) / 2), y = Math.round((MD.H - h) / 2);
    g.box(c, x, y, w, h);
    return { x, y, w, h };
  }
  const tick = dt => { if (E) E.tick(dt); };
  const back = scene => go(scene.back || 'play');
  // Vuelve al juego mostrando lo que ha pasado (texto, objetos, memoria)
  function resolved(obj, res) { go('play'); MD.play.escapeResult(obj, res); }

  // ---- Mochila: elegir lo que llevas en la mano ----
  SC.escInv = {
    enter(d = {}) {
      this.back = d.back || 'play';
      const held = E && E.state.held;
      this.sel = Math.max(0, E ? E.state.items.indexOf(held) : 0);
      this.announce();
    },
    items() { return E ? E.state.items : []; },
    announce() {
      const id = this.items()[this.sel];
      MD.say(id ? `${MD.ESCAPE.items[id].name}. ${E.fill(MD.ESCAPE.items[id].desc)}` : 'La mochila está vacía.');
    },
    update: tick,
    pick() {
      const id = this.items()[this.sel];
      if (!id) return;
      const held = E.hold(id);
      MD.audio.sfx('select');
      MD.say(held ? `En la mano: ${MD.ESCAPE.items[id].name}` : 'Manos libres');
      go('play');
    },
    key(a) {
      const n = this.items().length;
      if (a === 'back' || a === 'inventory' || a === 'dash') { back(this); return; }
      if (!n) { if (['action', 'confirm', 'tap'].includes(a)) back(this); return; }
      if (a === 'up' || a === 'left') { this.sel = (this.sel + n - 1) % n; MD.audio.sfx('move'); this.announce(); }
      else if (a === 'down' || a === 'right') { this.sel = (this.sel + 1) % n; MD.audio.sfx('move'); this.announce(); }
      else if (a === 'action' || a === 'confirm') this.pick();
    },
    render(c) {
      const b = backdrop(c, 290, 160);
      text(c, 'MOCHILA', MD.W / 2, b.y + 6, P.gold2, { align: 'center' });
      const items = this.items();
      if (!items.length) text(c, 'VACÍA', MD.W / 2, b.y + 40, P.ash, { align: 'center' });
      items.forEach((id, i) => {
        const y = b.y + 20 + i * 11, sel = i === this.sel;
        if (sel) g.R(c, b.x + 6, y - 2, b.w - 12, 10, P.wine1);
        if (g.drawItemIcon) g.drawItemIcon(c, id, b.x + 9, y - 1);
        const held = E.state.held === id;
        text(c, `${MD.ESCAPE.items[id].name.toUpperCase()}${held ? ' · EN LA MANO' : ''}`, b.x + 20, y, sel ? P.gold2 : held ? P.clean : P.bone);
        region(b.x + 6, y - 2, b.w - 12, 10, () => { if (this.sel === i) this.pick(); else { this.sel = i; MD.audio.sfx('move'); this.announce(); } });
      });
      const id = items[this.sel];
      if (id) font.wrap(E.fill(MD.ESCAPE.items[id].desc), 46).slice(0, 2).forEach((l, k) => text(c, l, b.x + 8, b.y + b.h - 30 + k * 9, P.ash));
      text(c, 'ESPACIO: EN LA MANO / SOLTAR · ESC: VOLVER', MD.W / 2, b.y + b.h - 10, P.mauve, { align: 'center' });
    },
  };

  // ---- Candado de ruedas (cifras o una hora del reloj de cuco) ----
  const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
  SC.escLock = {
    enter(d) {
      this.obj = d.obj;
      this.spec = d.res.spec;
      this.prompt = d.res.say;
      this.time = this.spec.kind === 'time';
      this.wheels = this.time ? [HOURS, MINUTES] : Array.from({ length: this.spec.len || String(this.spec.value).length }, () => '0123456789'.split(''));
      this.pos = this.wheels.map(() => 0);
      this.col = 0;
      MD.say(`${this.prompt}. Flechas arriba y abajo cambian la rueda; izquierda y derecha, de rueda.`);
    },
    update: tick,
    value() {
      const v = this.wheels.map((w, i) => w[this.pos[i]]);
      return this.time ? `${v[0]}:${v[1]}` : v.join('');
    },
    turn(i, d) {
      const n = this.wheels[i].length;
      this.pos[i] = (this.pos[i] + d + n) % n;
      MD.audio.sfx('move');
      MD.say(this.wheels[i][this.pos[i]]);
      // Se abre solo en cuanto la combinación es la buena
      if (this.value() === String(E.codes[this.obj.code])) {
        const res = E.answer(this.obj.id, this.value());
        if (res.ok) { MD.audio.sfx('unlock'); resolved(this.obj, res); }
      }
    },
    key(a) {
      if (a === 'back') { go('play'); return; }
      if (a === 'left') { this.col = (this.col + this.wheels.length - 1) % this.wheels.length; MD.audio.sfx('move'); }
      else if (a === 'right') { this.col = (this.col + 1) % this.wheels.length; MD.audio.sfx('move'); }
      else if (a === 'up') this.turn(this.col, 1);
      else if (a === 'down') this.turn(this.col, -1);
      else if (a === 'action' || a === 'confirm') { MD.audio.sfx('deny'); MD.say('No se abre.'); }
    },
    render(c) {
      const b = backdrop(c, 280, 130);
      font.wrap(this.prompt, 44).slice(0, 3).forEach((l, k) => text(c, l, MD.W / 2, b.y + 8 + k * 9, P.bone, { align: 'center' }));
      const n = this.wheels.length, w = this.time ? 30 : 22, gap = this.time ? 14 : 8;
      const total = n * w + (n - 1) * gap, x0 = Math.round(MD.W / 2 - total / 2), y = b.y + 54;
      this.wheels.forEach((wheel, i) => {
        const x = x0 + i * (w + gap), sel = i === this.col;
        g.R(c, x, y, w, 26, sel ? P.wine1 : P.shadow);
        if (sel) { g.R(c, x, y + 25, w, 1, P.gold2); }
        text(c, wheel[this.pos[i]], x + w / 2, y + 8, sel ? P.gold2 : P.bone, { align: 'center', scale: 2 });
        text(c, '↑', x + w / 2, y - 12, P.ash, { align: 'center' });
        text(c, '↓', x + w / 2, y + 30, P.ash, { align: 'center' });
        region(x, y - 16, w, 14, () => { this.col = i; this.turn(i, 1); });
        region(x, y + 28, w, 14, () => { this.col = i; this.turn(i, -1); });
        region(x, y, w, 26, () => { this.col = i; });
        if (this.time && i === 0) text(c, ':', x + w + gap / 2, y + 8, P.bone, { align: 'center', scale: 2 });
      });
      text(c, '↑↓ CAMBIAR · ←→ RUEDA · ESC: DEJARLO', MD.W / 2, b.y + b.h - 10, P.mauve, { align: 'center' });
    },
  };

  // ---- Secuencia: tarjetas de la mesa, libros de la estantería o teclas del piano ----
  SC.escSeq = {
    enter(d) {
      this.obj = d.obj;
      this.spec = d.res.spec;
      this.prompt = d.res.say;
      this.options = d.res.options || [];
      this.need = (E.codes[this.obj.code] || []).length;
      this.list = [];
      this.sel = 0;
      this.flash = 0;
      this.piano = this.spec.kind === 'notes';
      this.cols = this.piano ? this.options.length : 2;
      MD.say(`${this.prompt}. ${this.options.join(', ')}.`);
    },
    update(dt) { tick(dt); this.flash = Math.max(0, this.flash - dt); },
    press(i) {
      const opt = this.options[i];
      if (opt == null) return;
      this.list.push(opt);
      if (this.piano) MD.audio.sfx('note', i); else MD.audio.sfx('select');
      if (!E.prefixOk(this.obj.id, this.list)) {
        this.list = [];
        this.flash = 0.5;
        MD.audio.sfx('deny');
        MD.say('Mal. Otra vez desde el principio.');
        return;
      }
      if (this.list.length >= this.need) {
        const res = E.answer(this.obj.id, this.list);
        if (res.ok) { MD.audio.sfx('complete'); resolved(this.obj, res); }
      } else MD.say(opt);
    },
    key(a) {
      const n = this.options.length;
      if (a === 'back') { go('play'); return; }
      if (a === 'left') this.sel = (this.sel + n - 1) % n;
      else if (a === 'right') this.sel = (this.sel + 1) % n;
      else if (a === 'up') this.sel = (this.sel + n - this.cols) % n;
      else if (a === 'down') this.sel = (this.sel + this.cols) % n;
      else if (a === 'action' || a === 'confirm') { this.press(this.sel); return; }
      else return;
      MD.audio.sfx('move');
      MD.say(this.options[this.sel]);
    },
    render(c) {
      const b = backdrop(c, 292, 150);
      font.wrap(this.prompt, 46).slice(0, 2).forEach((l, k) => text(c, l, MD.W / 2, b.y + 6 + k * 9, P.bone, { align: 'center' }));
      // Lo que llevas puesto
      const shown = this.list.length ? this.list.join(this.piano ? ' ' : ', ') : '...';
      text(c, `${this.list.length}/${this.need}: ${shown}`.slice(0, 46), MD.W / 2, b.y + 28, this.flash > 0 ? P.wine4 : P.gold3, { align: 'center' });
      if (this.piano) {
        const w = 32, x0 = Math.round(MD.W / 2 - (this.options.length * w) / 2), y = b.y + 46;
        this.options.forEach((o, i) => {
          const x = x0 + i * w, sel = i === this.sel;
          g.R(c, x + 1, y, w - 2, 70, sel ? P.gold3 : P.paper);
          g.R(c, x + 1, y + 68, w - 2, 2, P.ash);
          if (i % 7 !== 2 && i % 7 !== 6 && i < this.options.length - 1) g.R(c, x + w - 6, y, 10, 40, P.ink);
          text(c, o, x + w / 2, y + 56, sel ? P.wine1 : P.wood1, { align: 'center' });
          region(x + 1, y, w - 2, 70, () => { this.sel = i; this.press(i); });
        });
      } else {
        const w = 130, h = 14, x0 = Math.round(MD.W / 2 - w - 3), y0 = b.y + 42;
        this.options.forEach((o, i) => {
          const x = x0 + (i % 2) * (w + 6), y = y0 + Math.floor(i / 2) * (h + 3), sel = i === this.sel;
          g.R(c, x, y, w, h, sel ? P.wine1 : P.shadow);
          text(c, o, x + w / 2, y + 4, sel ? P.gold2 : P.bone, { align: 'center' });
          region(x, y, w, h, () => { this.sel = i; this.press(i); });
        });
      }
      text(c, 'ESPACIO: ELEGIR · SI FALLAS, OTRA VEZ · ESC', MD.W / 2, b.y + b.h - 10, P.mauve, { align: 'center' });
    },
  };

  // ---- Cuaderno de Anselmo: objetivo, ayudas (+2 min) y pistas encontradas ----
  SC.escBook = {
    enter(d = {}) { this.back = d.back || 'play'; this.tab = 0; this.sel = 0; this.say(); },
    update: tick,
    say() {
      const o = E && E.objective();
      MD.say(o ? `Objetivo: ${o.title}. ${o.seen.join(' ')}` : 'No quedan objetivos.');
    },
    clues() {
      return Object.entries(MD.ESCAPE.clues).filter(([id]) => E.flag(`clue:${id}`)).map(([, s]) => E.fill(s));
    },
    ask() {
      const r = E.hint();
      if (r.say) { MD.audio.sfx(r.penalty ? 'paper' : 'deny'); MD.say(r.say); }
      MD.play.saveProgress();
    },
    key(a) {
      if (a === 'back' || a === 'notebook') { back(this); return; }
      if (a === 'left' || a === 'right') { this.tab = 1 - this.tab; MD.audio.sfx('move'); MD.say(this.tab ? 'Pistas encontradas' : 'Objetivo'); return; }
      if ((a === 'action' || a === 'confirm') && this.tab === 0) this.ask();
    },
    render(c) {
      const b = backdrop(c, 300, 168);
      g.R(c, b.x + 2, b.y + 2, b.w - 4, b.h - 4, P.paper);
      text(c, 'CUADERNO DE ANSELMO', MD.W / 2, b.y + 6, P.wine2, { align: 'center' });
      ['OBJETIVO', 'PISTAS'].forEach((name, i) => {
        const x = MD.W / 2 + (i ? 4 : -84);
        g.R(c, x, b.y + 16, 80, 10, i === this.tab ? P.wine1 : P.bone);
        text(c, name, x + 40, b.y + 18, i === this.tab ? P.gold2 : P.wood1, { align: 'center' });
        region(x, b.y + 16, 80, 10, () => { this.tab = i; });
      });
      let y = b.y + 32;
      if (this.tab === 0) {
        const o = E.objective();
        if (!o) { text(c, 'NO QUEDA NADA POR HACER. SAL.', MD.W / 2, y + 20, P.wood1, { align: 'center' }); return; }
        font.wrap(o.title.toUpperCase(), 46).forEach(l => { text(c, l, b.x + 10, y, P.wine2); y += 10; });
        y += 3;
        o.seen.forEach((h, i) => font.wrap(`${i + 1}. ${h}`, 46).forEach(l => { text(c, l, b.x + 10, y, P.wood1); y += 9; }));
        const can = o.left > 0;
        const label = can ? `PEDIR AYUDA (+2 MIN) · QUEDAN ${o.left}` : 'YA TIENES LA SOLUCIÓN';
        const bw = font.measure(label) + 12, bx = MD.W / 2 - bw / 2, by = b.y + b.h - 26;
        g.R(c, bx, by, bw, 12, can ? P.wine1 : P.ash);
        text(c, label, MD.W / 2, by + 3, can ? P.gold2 : P.wood1, { align: 'center' });
        region(bx, by, bw, 12, () => this.ask());
      } else {
        const clues = this.clues();
        if (!clues.length) text(c, 'TODAVÍA NO HAS APUNTADO NADA.', MD.W / 2, y + 20, P.wood1, { align: 'center' });
        clues.forEach(s => font.wrap(s, 46).forEach(l => { if (y < b.y + b.h - 22) text(c, l, b.x + 10, y, P.wood1); y += 9; }));
        text(c, `MEMORIAS DE SEDA: ${E.state.memories.size}/${Object.keys(MD.ESCAPE.memories).length}`, MD.W / 2, b.y + b.h - 22, P.wine2, { align: 'center' });
      }
      text(c, '←→ PÁGINA · ESPACIO: AYUDA · ESC: CERRAR', MD.W / 2, b.y + b.h - 10, P.mauve, { align: 'center' });
    },
  };

  // ---- Final: el reloj anda, amanece, y el resumen del intento ----
  const clockFmt = e => { e = Math.floor(e); return `${Math.floor(e / 3600)}:${String(Math.floor(e / 60) % 60).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; };
  SC.escEnd = {
    enter(s) {
      this.s = s;
      this.cards = [...MD.ESCAPE.text.ending, ...(s.all ? [MD.ESCAPE.text.endingAll] : [])];
      this.i = 0;
      this.shown = 0;
      this.phase = 'cards';
      this.k = 0;
      MD.audio.music('amanecer');
      MD.audio.sfx('fanfare');
      MD.say(this.cards[0]);
    },
    update(dt) { this.k += dt; if (this.phase === 'cards') typeOut(this, dt, this.cards[this.i].length); },
    key(a) {
      if (!['confirm', 'action', 'tap', 'start', 'back'].includes(a)) return;
      if (this.phase === 'summary') { go('title'); return; }
      if (this.shown < this.cards[this.i].length) { this.shown = this.cards[this.i].length; return; }
      if (++this.i >= this.cards.length) {
        this.phase = 'summary';
        MD.say(`Fin de La última hebra. Tiempo ${clockFmt(this.s.score)}.`);
      } else { this.shown = 0; MD.say(this.cards[this.i]); }
    },
    render(c) {
      c.drawImage(g.titleBg(), 0, 0);
      const dawn = this.phase === 'summary' ? 1 : (this.i + 1) / this.cards.length;
      g.dither(c, 0, 0, MD.W, 60, dawn * 0.8, P.gold2);
      g.dither(c, 0, 60, MD.W, 60, dawn * 0.6, P.wine4);
      g.dither(c, 0, this.phase === 'summary' ? 0 : 52, MD.W, this.phase === 'summary' ? MD.H : 80, 0.75, P.ink);
      if (this.phase === 'cards') { drawCard(c, this.cards[this.i], this.shown, this.cards.length, this.i, 'ESPACIO: SEGUIR'); return; }
      const s = this.s, esc = MD.meta.escape;
      text(c, 'LA ÚLTIMA HEBRA', MD.W / 2, 16, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      text(c, 'FIN', MD.W / 2, 38, P.clean, { align: 'center' });
      const rows = [
        ['Tiempo', clockFmt(s.time)],
        ['Ayudas', `${s.hints} (+${s.hints * 2} min)`],
        ['Marca', clockFmt(s.score)],
        ['Memorias de seda', `${s.memories} / ${Object.keys(MD.ESCAPE.memories).length}`],
        ['Mejor marca', esc.best != null ? clockFmt(esc.best) : '-'],
      ];
      rows.forEach(([a, b], i) => { text(c, a, 70, 58 + i * 12, P.bone, { shadow: P.ink }); text(c, b, 250, 58 + i * 12, P.gold3, { align: 'right', shadow: P.ink }); });
      if (s.record && Math.floor(this.k * 3) % 2) text(c, '¡NUEVA MEJOR MARCA!', MD.W / 2, 124, P.gold3, { align: 'center' });
      text(c, 'OTRO INTENTO, OTROS CÓDIGOS: TÍTULO · LA ÚLTIMA HEBRA', MD.W / 2, 140, P.ash, { align: 'center', shadow: P.ink });
      if (Math.floor(this.k * 2) % 2) text(c, 'ESPACIO: VOLVER AL TÍTULO', MD.W / 2, 162, P.ash, { align: 'center', shadow: P.ink });
    },
  };

  MD.escapeScenes = {
    start: startEscape,
    act,
    finish,
    engine: () => E,
  };
})();
