'use strict';
// Escenas: título, intro, juego, pausa, medianoche, resumen del bucle y tienda.
(() => {
  const P = MD.PAL;
  const g = MD.gfx, font = MD.font;
  const lv = id => MD.state.lv(id);
  const text = (c, s, x, y, col, o) => font.draw(c, s, x, y, col, o);

  let current = 'title', t = 0, regions = [];
  const SC = {};

  function go(name, data = {}) {
    current = name;
    t = 0;
    MD.input.clear();
    if (SC[name].enter) SC[name].enter(data);
  }

  const region = (x, y, w, h, fn) => regions.push({ x, y, w, h, fn });

  function toggleSound() {
    MD.meta.settings.sound = !MD.meta.settings.sound;
    MD.audio.setMuted(!MD.meta.settings.sound);
    MD.state.save();
  }

  function startLoop() {
    MD.play.newRun();
    go('play');
  }

  // Menú vertical genérico (título y pausa)
  function menuKey(scene, a) {
    const items = scene.items();
    if (a === 'up') { scene.sel = (scene.sel + items.length - 1) % items.length; MD.audio.sfx('move'); }
    else if (a === 'down') { scene.sel = (scene.sel + 1) % items.length; MD.audio.sfx('move'); }
    else if (a === 'confirm' || a === 'action') { MD.audio.sfx('select'); items[scene.sel].fn(); }
  }

  function drawMenu(c, scene, y, gap = 13) {
    scene.items().forEach((item, i) => {
      const sel = i === scene.sel;
      const w = font.measure(item.label) + 16;
      if (sel) g.R(c, MD.W / 2 - w / 2, y + i * gap - 3, w, 12, P.wine1);
      text(c, sel ? `> ${item.label} <` : item.label, MD.W / 2, y + i * gap, sel ? P.gold2 : P.ash, { align: 'center' });
      region(MD.W / 2 - w / 2, y + i * gap - 3, w, 12, () => { scene.sel = i; MD.audio.sfx('select'); item.fn(); });
    });
  }

  // ---- Título ----
  SC.title = {
    enter() {
      this.sel = 0;
      this.confirm = false;
      this.flash = 0;
      this.nextFlash = 3 + Math.random() * 4;
      MD.audio.music('vals');
    },
    items() {
      if (this.confirm) {
        return [
          { label: 'NO, VOLVER', fn: () => { this.confirm = false; this.sel = 0; } },
          { label: 'SÍ, BORRAR Y EMPEZAR', fn: () => { MD.state.reset(); go('intro'); } },
        ];
      }
      const list = [];
      if (MD.meta.started) list.push({ label: 'CONTINUAR', fn: continueGame });
      list.push({ label: 'NUEVA PARTIDA', fn: () => {
        if (MD.meta.started) { this.confirm = true; this.sel = 0; } else { MD.state.reset(); go('intro'); }
      } });
      list.push({ label: `SONIDO: ${MD.meta.settings.sound ? 'SÍ' : 'NO'}`, fn: toggleSound });
      return list;
    },
    update(dt) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 0.3;
        this.nextFlash = 6 + Math.random() * 8;
        MD.audio.sfx('thunder');
      }
      this.flash = Math.max(0, this.flash - dt);
    },
    key(a) { menuKey(this, a); },
    render(c) {
      c.drawImage(g.titleBg(), 0, 0);
      if (this.flash > 0) {
        g.dither(c, 0, 0, MD.W, 120, this.flash > 0.15 ? 0.5 : 0.25, P.blue3);
        g.line(c, 40, 0, 52, 30, P.paper);
        g.line(c, 52, 30, 46, 34, P.paper);
        g.line(c, 46, 34, 60, 70, P.paper);
      }
      text(c, 'MANSONDUMERD', MD.W / 2, 16, P.gold2, { align: 'center', scale: 3, shadow: P.wine1 });
      text(c, 'TREINTA SEGUNDOS PARA MEDIANOCHE. PARA SIEMPRE.', MD.W / 2, 44, P.ash, { align: 'center' });
      g.dither(c, MD.W / 2 - 80, 118, 160, this.items().length * 13 + 8, 0.75, P.ink);
      if (this.confirm) text(c, '¿BORRAR TODO EL PROGRESO?', MD.W / 2, 106, P.wine4, { align: 'center', shadow: P.ink });
      drawMenu(c, this, 124);
      const notice = MD.state.notice();
      if (notice) text(c, notice, MD.W / 2, 96, P.clean, { align: 'center', shadow: P.ink });
      text(c, 'V0.2 · FASE 1: LA PLANTA BAJA', 4, MD.H - 9, P.mauve);
    },
  };

  function continueGame() {
    MD.state.clearNotice();
    if (MD.meta.inRun) {
      // Se cerró a mitad de un bucle: dieron las doce mientras no estabas.
      MD.meta.inRun = false;
      MD.state.save();
      go('shop', { notice: 'MIENTRAS NO ESTABAS, DIERON LAS DOCE.' });
    } else go('shop');
  }

  // ---- Introducción ----
  SC.intro = {
    enter() { this.i = 0; this.shown = 0; MD.audio.music(null); MD.state.clearNotice(); },
    update(dt) {
      const full = MD.INTRO[this.i].length;
      if (this.shown < full) {
        const before = Math.floor(this.shown);
        this.shown = Math.min(full, this.shown + dt * 45);
        if (Math.floor(this.shown) !== before && Math.floor(this.shown) % 2 === 0) MD.audio.sfx('type');
      }
    },
    key(a) {
      if (a === 'back') { finishIntro(); return; }
      if (['confirm', 'action', 'tap', 'start'].includes(a)) {
        const full = MD.INTRO[this.i].length;
        if (this.shown < full) this.shown = full;
        else if (++this.i >= MD.INTRO.length) finishIntro();
        else this.shown = 0;
      }
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.ink);
      const card = MD.INTRO[this.i];
      const lines = font.wrap(card.slice(0, Math.floor(this.shown)), 46);
      const fullLines = font.wrap(card, 46);
      const y0 = Math.round(MD.H / 2 - (fullLines.length * 11) / 2) - 6;
      lines.forEach((l, k) => text(c, l, 24, y0 + k * 11, l.includes('LIMPIA') || l.includes('·') ? P.gold2 : P.bone));
      for (let k = 0; k < MD.INTRO.length; k++) g.R(c, MD.W / 2 - MD.INTRO.length * 4 + k * 8, MD.H - 22, 5, 2, k === this.i ? P.gold2 : P.dusk);
      text(c, 'ESPACIO: SEGUIR · ESC: SALTAR', MD.W / 2, MD.H - 12, P.mauve, { align: 'center' });
    },
  };

  function finishIntro() {
    MD.meta.started = true;
    MD.state.save();
    startLoop();
  }

  // ---- Juego ----
  SC.play = {
    enter() { MD.audio.music('ragtime'); },
    update(dt) { MD.play.update(dt); },
    key(a) {
      if (MD.play.hasDialog()) {
        if (['confirm', 'action', 'back', 'tap'].includes(a)) MD.play.closeDialog();
        return;
      }
      if (a === 'pause' || a === 'back') go('pause');
    },
    render(c) { MD.play.render(c, false); },
  };

  // ---- Pausa ----
  SC.pause = {
    enter() { this.sel = 0; MD.state.save(); },
    items() {
      return [
        { label: 'CONTINUAR', fn: () => go('play') },
        { label: 'TOCAR LAS DOCE YA', fn: () => toMidnight() },
        { label: `SONIDO: ${MD.meta.settings.sound ? 'SÍ' : 'NO'}`, fn: toggleSound },
        { label: 'GUARDAR Y SALIR', fn: () => go('title') },
      ];
    },
    key(a) {
      if (a === 'pause' || a === 'back') { go('play'); return; }
      menuKey(this, a);
    },
    render(c) {
      MD.play.render(c, true);
      g.dither(c, 0, 0, MD.W, MD.H, 0.6, P.ink);
      g.box(c, 80, 48, 160, 92);
      text(c, 'PAUSA', MD.W / 2, 58, P.gold2, { align: 'center', scale: 2 });
      drawMenu(c, this, 82);
      text(c, 'EL RELOJ ESTÁ DETENIDO', MD.W / 2, 150, P.ash, { align: 'center', shadow: P.ink });
    },
  };

  // ---- Medianoche: 12 campanadas ----
  function toMidnight() { go('midnight'); }
  SC.midnight = {
    enter() {
      this.summary = MD.play.endRun();
      this.bells = 0;
      MD.audio.music(null);
      MD.audio.tempo(1);
      MD.say('Dan las doce.');
    },
    update() {
      while (this.bells < 12 && t >= this.bells * 0.2) { this.bells++; MD.audio.sfx('bell'); }
      if (t > 3.2) go('summary', this.summary);
    },
    key(a) { if (t > 1 && ['confirm', 'action', 'tap'].includes(a)) go('summary', this.summary); },
    render(c) {
      MD.play.render(c, true);
      g.dither(c, 0, 0, MD.W, MD.H, Math.min(1, t / 2.4), P.ink);
      text(c, '00:00:00', MD.W / 2, 70, this.bells % 2 ? P.paper : P.gold2, { align: 'center', scale: 3, shadow: P.wine1 });
      text(c, `DAN LAS DOCE · ${this.bells}`, MD.W / 2, 104, P.ash, { align: 'center' });
    },
  };

  // ---- Resumen del bucle (todo se cobró al limpiar: aquí solo se cuenta) ----
  SC.summary = {
    enter(s) {
      this.s = s;
      this.reveal = 0;
      const lines = [];
      for (const [type, st] of Object.entries(MD.STAINS)) if (s.counts[type]) lines.push([`${st.name} ×${s.counts[type]}`, '']);
      lines.push(['Salas impecables', String(s.roomsCleared)]);
      if (s.bestStreak > 1) lines.push(['Mejor racha', String(s.bestStreak)]);
      if (s.newGears) lines.push(['Engranajes nuevos', `+${s.newGears} @`]);
      for (const r of s.records.slice(0, 2)) lines.push([`Récord: ${r.name}`, MD.fmtTime(r.t) + (r.prev != null ? ` (antes ${MD.fmtTime(r.prev)})` : '')]);
      lines.push(['Cobrado en este bucle', `${MD.fmt(s.earned)} $`]);
      this.lines = lines;
      const A = MD.ANSELMO;
      const pool = s.newGears && !s.floorOpen ? A.gear : s.floorOpen && !MD.meta.stairsFound.includes(0) ? A.floor : s.loop === 1 ? A.first : A.generic;
      this.quote = pool[(s.loop * 7) % pool.length];
      MD.audio.music('vals');
      MD.say(`Resumen del bucle ${s.loop}: cobrado ${Math.floor(s.earned)} monedas.`);
    },
    update(dt) {
      const before = Math.floor(this.reveal);
      this.reveal = Math.min(this.lines.length, this.reveal + dt * 5);
      if (Math.floor(this.reveal) !== before) MD.audio.sfx('coin');
    },
    key(a) {
      if (!['confirm', 'action', 'tap', 'start'].includes(a)) return;
      if (this.reveal < this.lines.length) this.reveal = this.lines.length;
      else { MD.audio.sfx('select'); go('shop'); }
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      g.dither(c, 0, 0, MD.W, MD.H, 0.25, P.shadow);
      text(c, `FIN DEL BUCLE ${this.s.loop}`, MD.W / 2, 8, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      g.box(c, 8, 32, 52, 60, P.shadow, P.gold0);
      g.drawAnselmo(c, 14, 38, t, t < 2);
      text(c, 'ANSELMO', 34, 96, P.ash, { align: 'center' });
      g.box(c, 66, 32, 246, 108);
      this.lines.slice(0, Math.floor(this.reveal)).forEach(([label, value], i) => {
        const last = i === this.lines.length - 1;
        const y = 40 + i * 11;
        if (last) g.R(c, 72, y - 3, 234, 1, P.gold0);
        text(c, label, 74, y, last ? P.gold2 : P.bone);
        text(c, value, 304, y, last ? P.gold3 : P.ash, { align: 'right' });
      });
      font.wrap(`«${this.quote}»`, 50).forEach((l, i) => text(c, l, 10, 146 + i * 10, P.ash));
      if (this.reveal >= this.lines.length && Math.floor(t * 2) % 2) text(c, 'ESPACIO: IR AL CUARTO DE ANSELMO', MD.W / 2, 170, P.gold2, { align: 'center' });
    },
  };

  // ---- Tienda: el cuarto de Anselmo ----
  function itemInfo(u) {
    const meta = MD.meta;
    if (u.clock) {
      const l = meta.clockLevel, max = MD.CLOCK.length - 1;
      const info = { u, name: u.name, level: l, max, desc: u.desc };
      if (l >= max) return { ...info, state: 'max', effect: `BUCLE ${MD.fmtTime(MD.CLOCK[l])} · COMPLETO` };
      const coins = MD.CLOCK_COINS[l], gears = MD.CLOCK_GEARS[l];
      const ok = meta.coins >= coins && meta.gears >= gears;
      return { ...info, coins, gears, state: ok ? 'ok' : 'poor', effect: `BUCLE ${MD.fmtTime(MD.CLOCK[l])} → ${MD.fmtTime(MD.CLOCK[l + 1])}` };
    }
    if (u.locked) return { u, name: '? ? ? ?', state: 'locked', effect: `REQUIERE: ${u.locked}`, desc: 'Todavía no sabes qué hay aquí.' };
    const l = lv(u.id);
    const info = { u, name: u.name, level: l, max: u.max, desc: u.desc };
    if (u.req) {
      for (const [id, need] of Object.entries(u.req)) {
        if (lv(id) < need) {
          const other = MD.UPGRADES.find(x => x.id === id);
          return { ...info, state: 'req', effect: `REQUIERE ${other.name.toUpperCase()} NV ${need}` };
        }
      }
    }
    if (l >= u.max) return { ...info, state: 'max', effect: `${u.fx(l)} · AL MÁXIMO` };
    const coins = MD.cost(u, l);
    return { ...info, coins, state: MD.meta.coins >= coins ? 'ok' : 'poor', effect: `${u.fx(l)} → ${u.fx(l + 1)}` };
  }

  function buy(info) {
    if (info.state !== 'ok') { MD.audio.sfx('deny'); return; }
    const meta = MD.meta;
    meta.coins -= info.coins;
    if (info.u.clock) {
      meta.gears -= info.gears;
      meta.clockLevel++;
    } else {
      meta.upgrades[info.u.id] = lv(info.u.id) + 1;
    }
    MD.audio.sfx('buy');
    MD.state.save();
    MD.say(`Comprado: ${info.u.name}.`);
  }

  function anselmoTip() {
    const meta = MD.meta;
    const clock = itemInfo(MD.CLOCK_ITEM);
    if (clock.state === 'ok') return 'CON MÁS TIEMPO LLEGARÍA MÁS LEJOS. EL RELOJ ESPERA.';
    if (clock.state === 'poor' && meta.gears < (clock.gears || 0)) return 'NECESITO MÁS PIEZAS DEL RELOJ: LIMPIE SALAS NUEVAS.';
    if (!lv('robot') && meta.coins >= 150) return 'UN ROBOT TRABAJA AUNQUE USTED NO FRIEGUE.';
    if (lv('fregona') < 3) return 'UNA BUENA FREGONA LO CAMBIA TODO.';
    return 'GASTE. EL DINERO NO SIRVE DE NADA EN UN BUCLE.';
  }

  SC.shop = {
    enter(d) { this.tab = 0; this.sel = 0; this.notice = d.notice || ''; MD.audio.music('vals'); },
    items() { const tab = MD.TABS[this.tab].id; return tab === 'reloj' ? [MD.CLOCK_ITEM] : MD.UPGRADES.filter(u => u.tab === tab); },
    key(a) {
      const n = this.items().length; // la fila n es el botón de empezar
      if (a === 'left' || a === 'right') {
        this.tab = (this.tab + (a === 'left' ? MD.TABS.length - 1 : 1)) % MD.TABS.length;
        this.sel = Math.min(this.sel, this.items().length);
        MD.audio.sfx('move');
      } else if (a === 'up') { this.sel = (this.sel + n) % (n + 1); MD.audio.sfx('move'); }
      else if (a === 'down') { this.sel = (this.sel + 1) % (n + 1); MD.audio.sfx('move'); }
      else if (a === 'start') { MD.audio.sfx('select'); startLoop(); }
      else if (a === 'confirm' || a === 'action') {
        if (this.sel === n) { MD.audio.sfx('select'); startLoop(); } else buy(itemInfo(this.items()[this.sel]));
      } else if (a === 'back') go('title');
    },
    render(c) {
      const meta = MD.meta;
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      // Cabecera
      g.R(c, 0, 0, MD.W, 21, P.ink);
      text(c, 'EL CUARTO DE ANSELMO', 6, 3, P.gold2);
      c.drawImage(g.coinIcon, 214, 3);
      text(c, MD.fmt(meta.coins), 223, 3, P.gold3);
      c.drawImage(g.gearIcon, 276, 3);
      text(c, String(meta.gears), 285, 3, P.bone);
      text(c, this.notice || anselmoTip(), 6, 14, this.notice ? P.clean : P.mauve);
      // Pestañas
      let x = 4;
      MD.TABS.forEach((tab, i) => {
        const w = font.measure(tab.name) + 8;
        const sel = i === this.tab;
        g.R(c, x, 24, w, 11, sel ? P.wine1 : P.shadow);
        if (sel) g.R(c, x, 34, w, 1, P.gold2);
        text(c, tab.name, x + 4, 26, tab.locked ? P.stone : sel ? P.gold2 : P.ash);
        const idx = i;
        region(x, 24, w, 11, () => { this.tab = idx; this.sel = 0; MD.audio.sfx('move'); });
        x += w + 3;
      });
      // Mejoras
      const items = this.items();
      items.forEach((u, i) => {
        const info = itemInfo(u);
        const y = 39 + i * 25, sel = i === this.sel;
        g.R(c, 4, y, 312, 23, sel ? P.dusk : P.shadow);
        if (sel) g.R(c, 4, y, 2, 23, P.gold2);
        const nameCol = info.state === 'ok' ? P.gold2 : info.state === 'poor' ? P.bone : P.mauve;
        text(c, info.name, 10, y + 4, nameCol);
        if (info.max) {
          if (info.max <= 12) for (let k = 0; k < info.max; k++) g.R(c, 312 - (info.max - k) * 6, y + 4, 4, 5, k < info.level ? P.gold2 : P.stone);
          else text(c, `NV ${info.level}/${info.max}`, 312, y + 4, P.ash, { align: 'right' });
        }
        text(c, info.effect, 10, y + 14, info.state === 'locked' || info.state === 'req' ? P.stone : P.ash);
        if (info.coins != null && info.state !== 'max') {
          const costText = `${MD.fmt(info.coins)} $${info.gears ? `  ${info.gears} @` : ''}`;
          text(c, costText, 312, y + 14, info.state === 'ok' ? P.gold3 : P.wine4, { align: 'right' });
        }
        region(4, y, 312, 23, () => { if (this.sel === i) buy(itemInfo(u)); else { this.sel = i; MD.audio.sfx('move'); } });
      });
      // Descripción
      const selected = this.sel < items.length ? itemInfo(items[this.sel]) : null;
      const desc = selected ? selected.desc : '←→ PESTAÑA · ↑↓ ELEGIR · ESPACIO COMPRAR · R EMPEZAR';
      font.wrap(desc, 52).slice(0, 2).forEach((l, i) => text(c, l, 6, 142 + i * 10, P.ash));
      // Botón de empezar
      const startSel = this.sel === items.length;
      const label = `VOLVER A LAS ${MD.clockText(MD.CLOCK[meta.clockLevel])}`;
      const bw = font.measure(label) + 24;
      g.box(c, MD.W / 2 - bw / 2, 162, bw, 15, startSel ? P.wine2 : P.wine1, startSel ? P.gold2 : P.gold0);
      text(c, label, MD.W / 2, 166, startSel ? P.gold3 : P.bone, { align: 'center' });
      region(MD.W / 2 - bw / 2, 162, bw, 15, () => { MD.audio.sfx('select'); startLoop(); });
    },
  };

  // ---- Bucle de escenas ----
  function handle(events) {
    for (const e of events) {
      if (e.type === 'tap') {
        const hit = regions.find(r => e.x >= r.x && e.x < r.x + r.w && e.y >= r.y && e.y < r.y + r.h);
        if (hit) hit.fn();
        else if (SC[current].key) SC[current].key('tap');
      } else if (SC[current].key) SC[current].key(e.action);
    }
  }

  function update(dt) {
    t += dt;
    if (SC[current].update) SC[current].update(dt);
  }

  function render() {
    regions = [];
    SC[current].render(g.ctx);
  }

  function onHide() {
    if (current === 'play') go('pause');
    MD.state.save();
  }

  function boot() {
    MD.audio.setMuted(!MD.meta.settings.sound);
    const debug = location.hash.slice(1);
    if (debug === 'jugar') { MD.meta.started = true; startLoop(); return; }
    if (debug === 'tienda') { MD.meta.started = true; go('shop'); return; }
    go('title');
  }

  MD.scenes = { boot, handle, update, render, onHide, toMidnight, current: () => current };
})();
