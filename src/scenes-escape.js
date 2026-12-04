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
    MD.state.save();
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

  MD.escapeScenes = {
    start: startEscape,
    act,
    finish,
    engine: () => E,
  };
})();
