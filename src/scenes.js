'use strict';
// Escenas: título, intro, juego, pausa, medianoche, resumen, tienda, estadísticas, opciones, final y contrarreloj.
(() => {
  const P = MD.PAL;
  const g = MD.gfx, font = MD.font;
  const lv = id => MD.state.lv(id);
  const text = (c, s, x, y, col, o) => font.draw(c, s, x, y, col, o);
  const VERSION = 'V1.0 · LA MANSIÓN COMPLETA';

  let current = 'title', t = 0, regions = [];
  const SC = {};

  function go(name, data = {}) {
    current = name;
    t = 0;
    regions = []; // las zonas táctiles de la escena anterior ya no valen
    MD.input.clear();
    if (SC[name].enter) SC[name].enter(data);
  }

  const region = (x, y, w, h, fn) => regions.push({ x, y, w, h, fn });
  // Lectores de pantalla: anuncia la opción elegida al moverse por un menú
  const announce = label => MD.say(String(label).toLowerCase());

  function applySettings() {
    const s = MD.meta.settings;
    MD.audio.setMuted(!s.sound);
    MD.audio.setMusicOn(s.music !== false);
  }

  // ---- Estado del guardado (plan §3) ----
  const STATUS_TEXT = {
    local: 'GUARDADO AQUÍ', syncing: 'SUBIENDO', cloud: 'EN LA NUBE',
    offline: 'SIN CONEXIÓN', conflict: 'CONFLICTO', error: 'NO SE PUDO GUARDAR',
  };
  const STATUS_SHORT = { local: 'GUARDADO', syncing: 'SUBIENDO', cloud: 'EN LA NUBE', offline: 'SIN RED', conflict: 'CONFLICTO', error: 'NO GUARDADO' };
  const statusColor = st => (st === 'error' || st === 'conflict' ? P.wine4 : st === 'local' || st === 'cloud' ? P.clean : P.ash);
  // Indicador de la ranura abierta; devuelve su ancho (0 si no hay partida abierta)
  function drawStatus(c, x, y, { align = 'right', short = false } = {}) {
    const st = MD.state.status();
    if (!st) return 0;
    const label = (short ? STATUS_SHORT : STATUS_TEXT)[st];
    text(c, label, x, y, statusColor(st), { align, shadow: P.ink });
    return font.measure(label);
  }
  // Guardar a petición del jugador: siempre se anuncia, salga bien o mal
  function saveNow() {
    if (current === 'play' || current === 'pause') MD.play.saveProgress();
    const ok = MD.state.saveNow();
    MD.audio.sfx(ok ? 'select' : 'deny');
    MD.say(ok ? 'Progreso guardado' : 'No se pudo guardar la partida');
    return ok;
  }

  function startLoop(mode = 'normal') {
    MD.play.newRun(mode);
    go('play');
  }

  // Menú vertical genérico
  function menuKey(scene, a) {
    const items = scene.items();
    if (a === 'up') { scene.sel = (scene.sel + items.length - 1) % items.length; MD.audio.sfx('move'); announce(items[scene.sel].label); }
    else if (a === 'down') { scene.sel = (scene.sel + 1) % items.length; MD.audio.sfx('move'); announce(items[scene.sel].label); }
    else if (a === 'confirm' || a === 'action') { MD.audio.sfx('select'); items[scene.sel].fn(); }
  }

  function drawMenu(c, scene, y, cx = MD.W / 2, gap = 13) {
    scene.items().forEach((item, i) => {
      const sel = i === scene.sel;
      const w = font.measure(item.label) + 16;
      if (sel) g.R(c, cx - w / 2, y + i * gap - 3, w, 12, P.wine1);
      text(c, sel ? `> ${item.label} <` : item.label, cx, y + i * gap, sel ? P.gold2 : P.ash, { align: 'center' });
      region(cx - w / 2, y + i * gap - 3, w, 12, () => { scene.sel = i; MD.audio.sfx('select'); item.fn(); });
    });
  }

  function typeOut(scene, dt, full) {
    if (scene.shown >= full) return;
    const before = Math.floor(scene.shown);
    scene.shown = Math.min(full, scene.shown + dt * 45);
    if (Math.floor(scene.shown) !== before && Math.floor(scene.shown) % 2 === 0) MD.audio.sfx('type');
  }

  // ---- Título ----
  SC.title = {
    enter() {
      this.sel = 0;
      this.flash = 0;
      this.nextFlash = 3 + Math.random() * 4;
      MD.audio.music('vals');
      // Aviso de una vez: la partida acaba de llegar al 100 % (o ya lo estaba antes de existir el modo)
      this.escNew = false;
      if (MD.state.active() != null && MD.escapeUnlocked(MD.meta) && !MD.meta.escape.seen) {
        MD.meta.escape.seen = true;
        MD.state.save();
        this.escNew = true;
        MD.say('Nuevo: La última hebra.');
      }
    },
    // CONTINUAR, CONTRARRELOJ y ESTADÍSTICAS usan la ranura activa (la última abierta)
    items() {
      const open = MD.state.active() != null;
      const list = [];
      if (open) list.push({ label: 'CONTINUAR', fn: () => (MD.meta.started ? continueGame() : go('intro')) });
      list.push({ label: 'NUEVA PARTIDA', fn: () => go('slots', { mode: 'new' }) });
      list.push({ label: 'CARGAR PARTIDA', fn: () => go('slots', { mode: 'load' }) });
      // Solo con la nube configurada y desde https/localhost (desde file:// no hay cuenta)
      if (SC.account && MD.cloud && MD.cloud.enabled()) {
        const u = MD.cloud.user();
        list.push({ label: u ? `CUENTA: ${u.username.toUpperCase()}` : 'CUENTA', fn: () => go('account') });
      }
      if (open && MD.meta.won) list.push({ label: 'CONTRARRELOJ', fn: () => startLoop('trial') });
      // La última hebra (spec 004): solo con el 100 %. Con un intento a medias, un submenú para seguir o empezar
      if (open && MD.escapeUnlocked(MD.meta) && MD.escapeScenes) {
        list.push({ label: 'LA ÚLTIMA HEBRA', fn: () => (MD.meta.escapeRun ? go('escMenu') : MD.escapeScenes.start(false)) });
      }
      if (open && MD.meta.started) list.push({ label: 'ESTADÍSTICAS', fn: () => go('stats', { back: 'title' }) });
      list.push({ label: 'OPCIONES', fn: () => go('options', { back: 'title' }) });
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
    key(a) {
      menuKey(this, a);
    },
    render(c) {
      c.drawImage(g.titleBg(), 0, 0);
      if (this.flash > 0 && MD.meta.settings.shake !== false) {
        g.dither(c, 0, 0, MD.W, 120, this.flash > 0.15 ? 0.5 : 0.25, P.blue3);
        g.line(c, 40, 0, 52, 30, P.paper);
        g.line(c, 52, 30, 46, 34, P.paper);
        g.line(c, 46, 34, 60, 70, P.paper);
      }
      text(c, 'MANSONDUMERD', MD.W / 2, 16, P.gold2, { align: 'center', scale: 3, shadow: P.wine1 });
      text(c, 'TREINTA SEGUNDOS PARA MEDIANOCHE. PARA SIEMPRE.', MD.W / 2, 44, P.ash, { align: 'center' });
      const n = this.items().length;
      const y0 = 172 - n * 12 - 4;
      // Fondo sólido: con tramado se colaban las ventanas encendidas entre las letras
      g.R(c, MD.W / 2 - 80, y0 - 6, 160, n * 12 + 8, P.ink);
      g.dither(c, MD.W / 2 - 84, y0 - 6, 4, n * 12 + 8, 0.5, P.ink);
      g.dither(c, MD.W / 2 + 80, y0 - 6, 4, n * 12 + 8, 0.5, P.ink);
      drawMenu(c, this, y0, MD.W / 2, 12);
      const notice = MD.state.notice();
      if (notice) text(c, notice, MD.W / 2, 60, P.clean, { align: 'center', shadow: P.ink });
      else if (this.escNew) text(c, 'NUEVO: LA ÚLTIMA HEBRA', MD.W / 2, 60, P.gold3, { align: 'center', shadow: P.ink });
      else if (!MD.state.canSave()) text(c, 'SIN ALMACENAMIENTO: EL PROGRESO NO SE GUARDARÁ', MD.W / 2, 60, P.wine4, { align: 'center', shadow: P.ink });
      else if (MD.state.stale()) text(c, 'OTRA PESTAÑA TIENE LA PARTIDA: ESTA NO GUARDA', MD.W / 2, 60, P.wine4, { align: 'center', shadow: P.ink });
      // Un botón de mando no cuenta como gesto para el navegador: el sonido necesita una tecla o un clic
      else if (!MD.audio.running() && padConnected()) text(c, 'CON MANDO: PULSA UNA TECLA O HAZ CLIC PARA OÍRLO', MD.W / 2, 60, P.ash, { align: 'center', shadow: P.ink });
      drawStatus(c, MD.W - 4, 4);
      if (MD.meta.escape && MD.meta.escape.done) text(c, '* HEBRA CORTADA *', MD.W - 4, MD.H - 9, P.clean, { align: 'right' });
      else if (MD.meta.won) text(c, '* MANSIÓN LIMPIA *', MD.W - 4, MD.H - 9, P.gold2, { align: 'right' });
      text(c, VERSION, 4, MD.H - 9, P.mauve);
    },
  };

  const padConnected = () => {
    try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].some(p => p && p.connected); } catch { return false; }
  };

  function continueGame() {
    MD.state.clearNotice();
    if (MD.meta.inRun) {
      // Se cerró a mitad de un bucle: dieron las doce mientras no estabas.
      // El bucle cuenta en la historia (métricas §8.4) con lo que llevaba hecho.
      MD.meta.inRun = false;
      if (MD.meta.runSnap) {
        MD.meta.stats.history.push(MD.meta.runSnap);
        if (MD.meta.stats.history.length > 300) MD.meta.stats.history.shift();
        delete MD.meta.runSnap;
      }
      MD.state.save();
      go('shop', { notice: 'MIENTRAS NO ESTABAS, DIERON LAS DOCE.' });
    } else go('shop');
  }

  // ---- Introducción ----
  SC.intro = {
    enter() { this.i = 0; this.shown = 0; MD.audio.music(null); MD.state.clearNotice(); },
    update(dt) { typeOut(this, dt, MD.INTRO[this.i].length); },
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
      drawCard(c, MD.INTRO[this.i], this.shown, MD.INTRO.length, this.i, 'ESPACIO: SEGUIR · ESC: SALTAR');
    },
  };

  function drawCard(c, card, shown, count, index, footer) {
    const lines = font.wrap(card.slice(0, Math.floor(shown)), 46);
    const fullLines = font.wrap(card, 46);
    const y0 = Math.round(MD.H / 2 - (fullLines.length * 11) / 2) - 6;
    lines.forEach((l, k) => text(c, l, 24, y0 + k * 11, l.includes('LIMPIA') || l.includes('·') ? P.gold2 : P.bone, { shadow: P.ink }));
    for (let k = 0; k < count; k++) g.R(c, MD.W / 2 - count * 4 + k * 8, MD.H - 22, 5, 2, k === index ? P.gold2 : P.dusk);
    text(c, footer, MD.W / 2, MD.H - 12, P.mauve, { align: 'center', shadow: P.ink });
  }

  function finishIntro() {
    MD.meta.started = true;
    MD.state.save();
    startLoop();
  }

  // ---- Juego ----
  SC.play = {
    update(dt) {
      MD.play.update(dt);
      if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) MD.play.prewarm(); // un fondo cada medio segundo
    },
    key(a) {
      if (MD.play.hasDialog()) {
        if (['confirm', 'action', 'back', 'tap'].includes(a)) MD.play.closeDialog();
        return;
      }
      // La última hebra: acción examina o usa; esprint e I abren la mochila; C, el cuaderno
      if (MD.play.mode() === 'escape' && MD.escapeScenes) {
        if (a === 'action' || a === 'confirm') MD.escapeScenes.act();
        else if (a === 'dash' || a === 'inventory') go('escInv');
        else if (a === 'notebook') go('escBook');
        else if (a === 'pause' || a === 'back') go('pause');
        else if (a === 'map') MD.play.togglePlan();
        return;
      }
      // Durante la cámara lenta de la victoria no se pausa: el final llega en 1,6 s
      if (a === 'pause' || a === 'back') { if (!MD.play.won()) go('pause'); }
      else if (a === 'dash') MD.play.tryDash();
      else if (a === 'map') MD.play.togglePlan();
    },
    render(c) {
      MD.play.render(c, false);
      // en el móvil: tocar el HUD abre el plano (con una nota abierta, el toque la cierra)
      if (!MD.play.hasDialog()) region(160, 0, 160, MD.HUD, () => MD.play.togglePlan());
    },
  };

  // ---- Pausa ----
  SC.pause = {
    enter(d = {}) { this.sel = d.sel || 0; this.msg = ''; MD.play.saveProgress(); },
    items() {
      const trial = MD.play.mode() === 'trial';
      // La última hebra: no hay bucle que cerrar; salir guarda el intento y se retoma desde el título
      if (MD.play.mode() === 'escape') {
        return [
          { label: 'CONTINUAR', fn: () => go('play') },
          { label: 'CUADERNO', fn: () => go('escBook', { back: 'pause' }) },
          { label: 'MOCHILA', fn: () => go('escInv', { back: 'pause' }) },
          { label: 'OPCIONES', fn: () => go('options', { back: 'pause' }) },
          { label: 'SALIR AL TÍTULO', fn: () => { MD.play.saveProgress(); go('title'); } },
        ];
      }
      return [
        { label: 'CONTINUAR', fn: () => go('play') },
        // Guarda lo cobrado; el bucle en sí no se puede retomar (todo se regenera)
        { label: 'GUARDAR AHORA', fn: () => {
          this.msg = saveNow() ? 'PROGRESO GUARDADO. EL BUCLE NO SE PUEDE RETOMAR' : 'NO SE PUDO GUARDAR';
        } },
        { label: trial ? 'ABANDONAR' : 'TOCAR LAS DOCE YA', fn: () => toMidnight() },
        { label: 'OPCIONES', fn: () => go('options', { back: 'pause' }) },
        { label: 'ESTADÍSTICAS', fn: () => go('stats', { back: 'pause' }) },
        // El bucle no se puede reanudar (todo se regenera): salir cierra el bucle con lo cobrado
        { label: 'SALIR AL TÍTULO', fn: () => { MD.play.endRun(); go('title'); } },
      ];
    },
    key(a) {
      if (a === 'pause' || a === 'back') { go('play'); return; }
      menuKey(this, a);
    },
    render(c) {
      MD.play.render(c, true);
      g.dither(c, 0, 0, MD.W, MD.H, 0.6, P.ink);
      const withPlan = lv('plano') > 0 || MD.play.mode() === 'escape';
      const cx = withPlan ? 248 : MD.W / 2;
      g.box(c, cx - 70, 30, 140, 126);
      text(c, 'PAUSA', cx, 38, P.gold2, { align: 'center', scale: 2 });
      drawMenu(c, this, 60, cx, 14);
      if (withPlan) MD.play.drawPlan(c, 6, 42, false);
      drawStatus(c, cx, 143, { align: 'center' }); // dentro del recuadro: arriba a la derecha está el HUD
      if (this.msg) text(c, this.msg, MD.W / 2, 158, this.msg.startsWith('NO') ? P.wine4 : P.clean, { align: 'center', shadow: P.ink });
      else text(c, 'EL RELOJ ESTÁ DETENIDO', MD.W / 2, 158, P.ash, { align: 'center', shadow: P.ink });
    },
  };

  // ---- Opciones (F6) ----
  SC.options = {
    enter(d) { this.back = d.back || 'title'; this.sel = 0; this.help = false; },
    items() {
      const s = MD.meta.settings;
      const yes = v => (v === false ? 'NO' : 'SÍ');
      const flip = key => () => { s[key] = s[key] === false; MD.state.save(); applySettings(); };
      return [
        { label: `SONIDO: ${yes(s.sound)}`, fn: flip('sound') },
        { label: `MÚSICA: ${yes(s.music)}`, fn: flip('music') },
        { label: `SANGRE: ${s.blood === false ? 'TINTA' : 'SÍ'}`, fn: () => { s.blood = s.blood === false; MD.state.save(); g.clearStainCache(); g.resetStains(); } },
        { label: `TEMBLORES Y DESTELLOS: ${yes(s.shake)}`, fn: flip('shake') },
        { label: `FILTRO CRT: ${s.crt ? 'SÍ' : 'NO'}`, fn: () => { s.crt = !s.crt; MD.state.save(); } },
        { label: 'CONTROLES', fn: () => { this.help = !this.help; } },
        { label: 'VOLVER', fn: () => go(this.back) },
      ];
    },
    key(a) {
      // La ayuda de controles se cierra con cualquier botón o toque (no tiene menú)
      if (this.help) { if (['back', 'confirm', 'action', 'tap', 'pause'].includes(a)) { this.help = false; MD.audio.sfx('move'); } return; }
      if (a === 'back') { go(this.back); return; }
      menuKey(this, a);
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      text(c, 'OPCIONES', MD.W / 2, 8, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      if (this.help) {
        const rows = [
          ['MOVERSE', 'FLECHAS / WASD · STICK · JOYSTICK'],
          ['FREGAR Y GOLPEAR', 'ESPACIO / J / Z · BOTÓN A'],
          ['ESPRINTAR (PATINES)', 'MAYÚS / K / L · BOTÓN X · B TÁCTIL'],
          ['PLANO', 'M / TAB · BOTÓN Y · TOCAR EL HUD'],
          ['PAUSA', 'ESC / P · START · II TÁCTIL'],
          ['EMPEZAR (TIENDA)', 'R'],
        ];
        rows.forEach(([a, b], i) => { text(c, a, 14, 36 + i * 16, P.gold3); text(c, b, 14, 44 + i * 16, P.ash); });
        text(c, 'ESC O TOCAR: VOLVER', MD.W / 2, 168, P.mauve, { align: 'center' });
        return;
      }
      drawMenu(c, this, 40, MD.W / 2, 15);
      text(c, 'TINTA: LA SANGRE SE VUELVE TINTA GRIS.', MD.W / 2, 154, P.mauve, { align: 'center' });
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
  function anselmoSays(s) {
    const A = MD.ANSELMO, meta = MD.meta;
    if (s.newGears && !s.floorOpen) return A.gear;
    if (s.floorOpen && !meta.stairsFound.includes(0)) return A.floor;
    if (s.floorOpen1 && !meta.stairsFound.includes(1)) return A.floor1;
    if (meta.maidTools && !lv('utiles')) return A.tools;
    if (s.maxFloor >= 2) return A.attic;
    if (s.maxFloor >= 1) return A.blood;
    return s.loop === 1 ? A.first : A.generic;
  }

  SC.summary = {
    enter(s) {
      this.s = s;
      this.reveal = 0;
      const lines = [];
      if (s.mode === 'trial') lines.push(['Contrarreloj', s.timeLeft > 0 ? 'ABANDONADO' : 'TIEMPO AGOTADO']);
      const counts = Object.entries(MD.STAINS).filter(([type]) => s.counts[type]).map(([type, st]) => `${st.name} ×${s.counts[type]}`);
      for (let i = 0; i < counts.length; i += 2) lines.push([counts.slice(i, i + 2).join('   '), '']);
      lines.push(['Salas impecables', String(s.roomsCleared)]);
      if (s.kills) lines.push(['Bichos fuera', String(s.kills)]);
      if (s.bitten) lines.push(['Segundos perdidos por mordiscos', String(s.bitten)]);
      if (s.bestStreak > 1) lines.push(['Mejor racha', String(s.bestStreak)]);
      if (s.feverCount) lines.push(['Fiebres de limpieza', String(s.feverCount)]);
      if (s.sealEarned) lines.push(['Sellos de impecable', `${MD.fmt(s.sealEarned)} $`]);
      if (s.newGears) lines.push(['Engranajes nuevos', `+${s.newGears} @`]);
      // La fila mide 38 caracteres: el nombre de la sala se recorta para que quepa el «antes»
      for (const r of s.records.slice(0, 2)) {
        const value = MD.fmtTime(r.t) + (r.prev != null ? ` (antes ${MD.fmtTime(r.prev)})` : '');
        let label = `Récord: ${r.name}`;
        if (label.length + value.length + 1 > 38) label = label.slice(0, 38 - value.length - 2) + '.';
        lines.push([label, value]);
      }
      lines.push(['Cobrado en este bucle', `${MD.fmt(s.earned)} $`]);
      this.lines = lines.slice(-9);
      const pool = anselmoSays(s);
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
      else { MD.audio.sfx('select'); go(this.s.mode === 'trial' ? 'title' : 'shop'); }
    },
    render(c) {
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      g.dither(c, 0, 0, MD.W, MD.H, 0.25, P.shadow);
      text(c, this.s.mode === 'trial' ? 'CONTRARRELOJ' : `FIN DEL BUCLE ${this.s.loop}`, MD.W / 2, 8, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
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
      if (this.reveal >= this.lines.length && Math.floor(t * 2) % 2) text(c, this.s.mode === 'trial' ? 'ESPACIO: VOLVER AL TÍTULO' : 'ESPACIO: IR AL CUARTO DE ANSELMO', MD.W / 2, 170, P.gold2, { align: 'center' });
    },
  };

  // ---- Final: la mansión impecable antes de medianoche ----
  function toVictory(summary) {
    if (summary.mode === 'trial') go('trialResult', summary);
    else go('ending', summary);
  }

  SC.ending = {
    enter(s) {
      this.s = s;
      this.phase = 'bells';
      this.bells = 0;
      this.i = 0;
      this.shown = 0;
      const all = MD.meta.lore.length >= MD.NOTE_COUNT;
      // La última nota, si se la llevó al ganar sin haberla leído, se lee aquí
      const late = s.autoNote && MD.NOTES[s.autoNote];
      const noteCard = late ? [`${late.title.toUpperCase()}: «${late.text}»`] : [];
      this.cards = [...MD.ENDING, ...noteCard, all ? MD.ENDING_TRUE : MD.ENDING_NORMAL];
      this.trueEnding = all;
      MD.audio.music(null);
      MD.say('La mansión está impecable. Suenan las doce.');
    },
    update(dt) {
      if (this.phase === 'bells') {
        while (this.bells < 12 && t >= this.bells * 0.6) { this.bells++; MD.audio.sfx('bell'); }
        if (t > 7.6) { this.phase = 'cards'; MD.audio.music('amanecer'); MD.audio.sfx('fanfare'); }
      } else if (this.phase === 'cards') typeOut(this, dt, this.cards[this.i].length);
    },
    key(a) {
      if (!['confirm', 'action', 'tap', 'start'].includes(a)) return;
      if (this.phase === 'bells') { if (t > 2) t = 7.6; return; }
      if (this.phase === 'cards') {
        const full = this.cards[this.i].length;
        if (this.shown < full) this.shown = full;
        else if (++this.i >= this.cards.length) { this.phase = 'credits'; this.creditT = 0; }
        else this.shown = 0;
        return;
      }
      go('shop', { notice: 'RELIQUIAS Y CONTRARRELOJ DESBLOQUEADOS' });
    },
    render(c) {
      if (this.phase === 'bells') {
        g.R(c, 0, 0, MD.W, MD.H, P.ink);
        text(c, this.bells >= 12 ? '00:00:01' : '00:00:00', MD.W / 2, 64, this.bells % 2 ? P.paper : P.gold2, { align: 'center', scale: 3, shadow: P.wine1 });
        text(c, this.bells >= 12 ? 'EL RELOJ AVANZA' : `${this.bells} / 12`, MD.W / 2, 100, P.ash, { align: 'center' });
        return;
      }
      // Amanece: el cielo del título se va dorando con cada tarjeta
      c.drawImage(g.titleBg(), 0, 0);
      const dawn = this.phase === 'credits' ? 1 : (this.i + 1) / this.cards.length;
      // El cielo se dora tarjeta a tarjeta; solo se oscurece la banda del texto para poder leer
      g.dither(c, 0, 0, MD.W, 40, dawn * 0.85, P.gold2);
      g.dither(c, 0, 40, MD.W, 40, dawn * 0.75, P.gold1);
      g.dither(c, 0, 80, MD.W, 40, dawn * 0.6, P.wine4);
      if (dawn > 0.6) for (let y = 60; y > 30; y -= 2) g.R(c, 150 - (60 - y), y + 40, 20 + (60 - y) * 2, 1, P.gold3);
      g.dither(c, 0, this.phase === 'credits' ? 0 : 52, MD.W, this.phase === 'credits' ? MD.H : 76, 0.7, P.ink);
      if (this.phase === 'cards') {
        drawCard(c, this.cards[this.i], this.shown, this.cards.length, this.i, 'ESPACIO: SEGUIR');
        return;
      }
      const s = MD.meta.stats;
      text(c, 'MANSONDUMERD', MD.W / 2, 14, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      text(c, this.trueEnding ? 'FINAL VERDADERO' : 'FINAL', MD.W / 2, 36, this.trueEnding ? P.clean : P.bone, { align: 'center' });
      const rows = [
        ['Tiempo total', `${Math.round(s.playTime / 60)} min`],
        ['Bucles', String(s.loops)],
        ['Manchas limpias', MD.fmt(s.cleaned)],
        ['Bichos', MD.fmt(s.kills || 0)],
        ['Notas encontradas', `${MD.meta.lore.length} / ${MD.NOTE_COUNT}`],
        ['Último bucle', MD.fmtTime(this.s.elapsed)],
      ];
      rows.forEach(([a, b], i) => { text(c, a, 70, 54 + i * 11, P.bone, { shadow: P.ink }); text(c, b, 250, 54 + i * 11, P.gold3, { align: 'right', shadow: P.ink }); });
      text(c, 'GRACIAS POR JUGAR', MD.W / 2, 128, P.gold2, { align: 'center', shadow: P.ink });
      text(c, 'NUEVO: CONTRARRELOJ (TÍTULO) Y RELIQUIAS (TIENDA)', MD.W / 2, 140, P.clean, { align: 'center', shadow: P.ink });
      if (this.trueEnding) text(c, 'NUEVO: LA ÚLTIMA HEBRA (TÍTULO)', MD.W / 2, 150, P.gold3, { align: 'center', shadow: P.ink });
      if (Math.floor(t * 2) % 2) text(c, 'ESPACIO: CONTINUAR', MD.W / 2, 162, P.ash, { align: 'center', shadow: P.ink });
    },
  };

  // ---- Contrarreloj: resultado ----
  SC.trialResult = {
    enter(s) { this.s = s; MD.audio.music('amanecer'); MD.audio.sfx(s.trialRecord ? 'fanfare' : 'complete'); },
    key(a) { if (['confirm', 'action', 'tap', 'start', 'back'].includes(a) && t > 0.6) go('title'); },
    render(c) {
      const s = this.s, best = MD.meta.trial && MD.meta.trial.best;
      const fmt = e => `${Math.floor(e / 60)}:${String(Math.floor(e % 60)).padStart(2, '0')}.${String(Math.floor((e % 1) * 100)).padStart(2, '0')}`;
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      text(c, 'CONTRARRELOJ', MD.W / 2, 10, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      text(c, fmt(s.elapsed), MD.W / 2, 40, P.clean, { align: 'center', scale: 3, shadow: P.ink });
      if (s.trialRecord && Math.floor(t * 3) % 2) text(c, '¡NUEVO RÉCORD!', MD.W / 2, 72, P.gold3, { align: 'center' });
      else if (best != null) text(c, `RÉCORD: ${fmt(best)}`, MD.W / 2, 72, P.ash, { align: 'center' });
      ['Planta baja', 'Planta noble', 'Ático'].forEach((name, i) => {
        const v = s.splits[i];
        text(c, name, 90, 94 + i * 12, P.bone);
        text(c, v == null ? '-' : fmt(v), 230, 94 + i * 12, P.gold3, { align: 'right' });
      });
      text(c, 'TU FANTASMA TE ACOMPAÑARÁ EN EL PRÓXIMO INTENTO', MD.W / 2, 142, P.blue3, { align: 'center' });
      if (Math.floor(t * 2) % 2) text(c, 'ESPACIO: VOLVER AL TÍTULO', MD.W / 2, 162, P.ash, { align: 'center' });
    },
  };

  // ---- Tienda: el árbol de mejoras ----
  const FLOOR_NAMES = ['A LA PLANTA BAJA', 'AL PISO 2', 'AL ÁTICO'];
  const NEED_TEXT = {
    floor0: 'DEJAR IMPECABLE LA PLANTA BAJA',
    tools: 'ENCONTRAR ALGO EN EL ÁTICO',
    win: 'TERMINAR EL JUEGO',
  };
  const needMet = need => !need
    || (need === 'floor0' && MD.meta.floorsDone.includes(0))
    || (need === 'tools' && MD.meta.maidTools)
    || (need === 'win' && MD.meta.won);
  const reqText = req => Object.entries(req).map(([id, n]) => `${MD.UPGRADES.find(x => x.id === id).name.toUpperCase()} NV ${n}`).join(' + ');
  const reqMet = req => Object.entries(req || {}).every(([id, n]) => lv(id) >= n);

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
    const hiddenNode = x => (x.gate || 0) > meta.maxFloor || (x.need && x.need !== 'floor0' && !needMet(x.need));
    if (u.info) {
      // Una sinergia no se enseña mientras alguno de sus requisitos siga oculto ("? ? ? ?")
      const reqs = Object.keys(u.req).map(id => MD.UPGRADES.find(x => x.id === id));
      if (reqs.some(hiddenNode)) return { u, name: '? ? ? ?', state: 'locked', effect: 'REQUIERE: DESCUBRIR MÁS MEJORAS', desc: 'Todavía no sabes qué hay aquí.' };
      const on = reqMet(u.req);
      return { u, name: u.name, state: on ? 'max' : 'req', effect: on ? 'ACTIVA' : `REQUIERE ${u.short || reqText(u.req)}`, desc: u.desc };
    }
    const hidden = hiddenNode(u);
    if (hidden) {
      const why = (u.gate || 0) > meta.maxFloor ? `LLEGAR ${FLOOR_NAMES[u.gate]}` : NEED_TEXT[u.need];
      return { u, name: '? ? ? ?', state: 'locked', effect: `REQUIERE: ${why}`, desc: 'Todavía no sabes qué hay aquí.' };
    }
    const l = lv(u.id);
    const info = { u, name: u.name, level: l, max: u.max, desc: u.desc };
    if (!needMet(u.need)) return { ...info, state: 'req', effect: `REQUIERE: ${NEED_TEXT[u.need]}` };
    if (!reqMet(u.req)) return { ...info, state: 'req', effect: `REQUIERE ${reqText(u.req)}` };
    if (l >= u.max) return { ...info, state: 'max', effect: `${u.fx(l)} · AL MÁXIMO` };
    const price = MD.cost(u, l);
    if (u.currency === 'gears') return { ...info, gears: price, state: meta.gears >= price ? 'ok' : 'poor', effect: `${u.fx(l)} → ${u.fx(l + 1)}` };
    return { ...info, coins: price, state: MD.meta.coins >= price ? 'ok' : 'poor', effect: `${u.fx(l)} → ${u.fx(l + 1)}` };
  }

  // Solo el siguiente nodo que abre (el de nivel más cercano aún no alcanzado): dos nombres no caben en una línea
  function unlocks(u) {
    return MD.UPGRADES.filter(x => x.req && x.req[u.id] > lv(u.id) && !x.info)
      .sort((a, b) => a.req[u.id] - b.req[u.id]).slice(0, 1)
      .map(x => `${x.name.toUpperCase()} (NV ${x.req[u.id]})`);
  }

  function buy(info) {
    if (info.state !== 'ok') { MD.audio.sfx('deny'); return; }
    const meta = MD.meta;
    if (info.coins) meta.coins -= info.coins;
    if (info.gears) meta.gears -= info.gears;
    if (info.u.clock) meta.clockLevel++;
    else meta.upgrades[info.u.id] = lv(info.u.id) + 1;
    const last = meta.stats.history[meta.stats.history.length - 1];
    if (last) last.buys.push(info.u.id);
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
    if (meta.maxFloor >= 1 && !lv('escoba')) return 'ARRIBA HAY RATAS. UNA ESCOBA DE VERDAD, POR FAVOR.';
    if (meta.maxFloor >= 2 && !lv('farol')) return 'EN EL ÁTICO NO SE VE NADA. COMPRE UN FAROL.';
    if (meta.maidTools && !lv('utiles') && lv('robot') >= 5) return 'ESOS ÚTILES VIEJOS... SUS ROBOTS SABRÍAN USARLOS.';
    if (!lv('plano') && meta.floorsDone.includes(0)) return 'CON UN PLANO NO SE PERDERÍA TANTO.';
    if (meta.clockLevel >= MD.CLOCK.length - 1 && !meta.won) return 'LA TORRE YA ESPERA. LIMPIE TODO EL ÁTICO Y SUBA.';
    return 'GASTE. EL DINERO NO SIRVE DE NADA EN UN BUCLE.';
  }

  const ROWS = 4, ROW_H = 24, LIST_Y = 38;
  // Al entrar en la tienda se ignoran las compras un instante (quien aporrea Espacio para saltar
  // el resumen no compra sin querer) y, con el dedo, la primera pulsación en una fila solo la elige.
  const SHOP_GRACE = 0.4;
  SC.shop = {
    enter(d) {
      this.tab = 0; this.sel = 0; this.scroll = 0; this.armed = -1; this.notice = d.notice || ''; this.bad = false;
      MD.audio.music('vals');
      // Spec 003: lo gastado en la doncella ya se devolvió al abrir la partida; aquí se avisa una vez
      if (MD.meta.refund > 0) {
        this.notice = `LA DONCELLA SE FUE. LE DEVUELVO ${MD.fmt(MD.meta.refund)} MONEDAS.`;
        MD.say(this.notice);
        MD.meta.refund = 0;
        MD.state.save();
      }
    },
    save() {
      const ok = saveNow();
      this.notice = ok ? 'PARTIDA GUARDADA.' : 'NO SE PUDO GUARDAR.';
      this.bad = !ok;
    },
    items() {
      const tab = MD.TABS[this.tab].id;
      return tab === 'reloj' ? [MD.CLOCK_ITEM, ...MD.UPGRADES.filter(u => u.tab === 'reloj')] : MD.UPGRADES.filter(u => u.tab === tab);
    },
    setTab(i) {
      this.tab = (i + MD.TABS.length) % MD.TABS.length;
      this.sel = 0;
      this.scroll = 0;
      this.armed = -1;
      MD.audio.sfx('move');
      MD.say(`Rama ${MD.TABS[this.tab].name.toLowerCase()}`);
    },
    // Lectores de pantalla: nombre, efecto y precio de la fila elegida
    announceSel() {
      const items = this.items();
      if (this.sel >= items.length) { announce('Empezar el bucle'); return; }
      const info = itemInfo(items[this.sel]);
      const price = [info.coins != null ? `${MD.fmt(info.coins)} monedas` : '', info.gears != null ? `${info.gears} engranajes` : ''].filter(Boolean).join(' y ');
      announce(`${info.name}. ${info.effect}. ${price}`);
    },
    key(a) {
      const n = this.items().length; // la fila n es el botón de empezar
      const ready = t >= SHOP_GRACE;
      if (a === 'left' || a === 'right') this.setTab(this.tab + (a === 'left' ? -1 : 1));
      else if (a === 'up') { this.sel = (this.sel + n) % (n + 1); MD.audio.sfx('move'); this.announceSel(); }
      else if (a === 'down') { this.sel = (this.sel + 1) % (n + 1); MD.audio.sfx('move'); this.announceSel(); }
      else if (a === 'start') { if (!ready) return; MD.audio.sfx('select'); startLoop(); return; }
      else if (a === 'save') { this.save(); return; }
      else if (a === 'confirm' || a === 'action') {
        if (!ready) return;
        if (this.sel === n) { MD.audio.sfx('select'); startLoop(); return; }
        buy(itemInfo(this.items()[this.sel]));
      } else if (a === 'back' || a === 'pause') { go('title'); return; } // II táctil = volver (al título están las opciones)
      if (this.sel < n) this.scroll = MD.clamp(this.scroll, this.sel - ROWS + 1, this.sel);
    },
    render(c) {
      const meta = MD.meta;
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      g.R(c, 0, 0, MD.W, 21, P.ink);
      text(c, 'EL CUARTO DE ANSELMO', 6, 3, P.gold2);
      c.drawImage(g.coinIcon, 214, 3);
      text(c, MD.fmt(meta.coins), 223, 3, P.gold3);
      c.drawImage(g.gearIcon, 276, 3);
      text(c, String(meta.gears), 285, 3, P.bone);
      text(c, this.notice || anselmoTip(), 6, 14, this.bad ? P.wine4 : this.notice ? P.clean : P.mauve);
      let x = 4;
      MD.TABS.forEach((tab, i) => {
        const w = font.measure(tab.name) + 8;
        const sel = i === this.tab;
        const allLocked = tab.id !== 'reloj' && MD.UPGRADES.filter(u => u.tab === tab.id).every(u => itemInfo(u).state === 'locked');
        g.R(c, x, 24, w, 11, sel ? P.wine1 : P.shadow);
        if (sel) g.R(c, x, 34, w, 1, P.gold2);
        text(c, tab.name, x + 4, 26, allLocked ? P.stone : sel ? P.gold2 : P.ash);
        region(x, 24, w, 11, () => this.setTab(i));
        x += w + 3;
      });
      const items = this.items();
      items.slice(this.scroll, this.scroll + ROWS).forEach((u, k) => {
        const i = this.scroll + k;
        const info = itemInfo(u);
        const y = LIST_Y + k * ROW_H, sel = i === this.sel;
        g.R(c, 4, y, 306, ROW_H - 2, sel ? P.dusk : P.shadow);
        if (sel) g.R(c, 4, y, 2, ROW_H - 2, P.gold2);
        const nameCol = info.state === 'ok' ? P.gold2 : info.state === 'poor' ? P.bone : info.state === 'max' ? P.clean : P.mauve;
        text(c, info.name, 10, y + 3, nameCol);
        if (info.max) {
          if (info.max <= 12) for (let q = 0; q < info.max; q++) g.R(c, 306 - (info.max - q) * 6, y + 3, 4, 5, q < info.level ? P.gold2 : P.stone);
          else text(c, `NV ${info.level}/${info.max}`, 306, y + 3, P.ash, { align: 'right' });
        }
        text(c, info.effect, 10, y + 13, info.state === 'locked' || info.state === 'req' ? P.stone : P.ash);
        if ((info.coins != null || info.gears != null) && info.state !== 'max') {
          const parts = [];
          if (info.coins != null) parts.push(`${MD.fmt(info.coins)} $`);
          if (info.gears != null) parts.push(`${info.gears} @`);
          text(c, parts.join('  '), 306, y + 13, info.state === 'ok' ? P.gold3 : P.wine4, { align: 'right' });
        }
        // Con el dedo: primer toque elige la fila, segundo toque (en la misma fila) compra
        region(4, y, 306, ROW_H - 2, () => {
          if (this.sel === i && this.armed === i && t >= SHOP_GRACE) buy(itemInfo(u));
          else { this.sel = i; this.armed = i; MD.audio.sfx('move'); this.announceSel(); }
        });
      });
      if (items.length > ROWS) {
        const h = ROWS * ROW_H - 2;
        g.R(c, 313, LIST_Y, 3, h, P.shadow);
        g.R(c, 313, LIST_Y + Math.round((h * this.scroll) / items.length), 3, Math.round((h * ROWS) / items.length), P.gold0);
        region(310, LIST_Y, 10, h / 2, () => { this.scroll = Math.max(0, this.scroll - 1); });
        region(310, LIST_Y + h / 2, 10, h / 2, () => { this.scroll = Math.min(items.length - ROWS, this.scroll + 1); });
      }
      const selected = this.sel < items.length ? items[this.sel] : null;
      let lines;
      if (selected) {
        const info = itemInfo(selected);
        lines = font.wrap(info.desc, 52).slice(0, 2);
        const opens = info.state === 'locked' ? [] : unlocks(selected);
        if (opens.length) lines.push(`DESBLOQUEA: ${opens.join(', ')}`);
      } else lines = ['←→ RAMA · ↑↓ ELEGIR · ESPACIO COMPRAR · R EMPEZAR', 'G GUARDAR (O TOCA EL ESTADO, ABAJO A LA IZQUIERDA)'];
      lines.slice(0, 3).forEach((l, i) => text(c, l, 6, 136 + i * 9, l.startsWith('DESBLOQUEA') ? P.gold1 : P.ash));
      const startSel = this.sel === items.length;
      const label = `VOLVER A LAS ${MD.clockText(MD.CLOCK[meta.clockLevel])}`;
      const bw = font.measure(label) + 24;
      g.box(c, MD.W / 2 - bw / 2, 164, bw, 15, startSel ? P.wine2 : P.wine1, startSel ? P.gold2 : P.gold0);
      text(c, label, MD.W / 2, 168, startSel ? P.gold3 : P.bone, { align: 'center' });
      region(MD.W / 2 - bw / 2, 164, bw, 15, () => { if (t < SHOP_GRACE) return; MD.audio.sfx('select'); startLoop(); });
      // Estado del guardado: tocarlo guarda (como la tecla G)
      const sw = drawStatus(c, 6, 168, { align: 'left', short: true });
      if (sw) region(2, 163, sw + 8, 16, () => this.save());
    },
  };

  // ---- Estadísticas y métricas de prueba (MEJORAS_Y_AMPLIACIONES.md §8.4) ----
  function kpis() {
    const s = MD.meta.stats;
    const minute = sec => (sec == null ? null : Math.round(sec / 6) / 10);
    const floorMinute = f => {
      const v = MD.ROOMS.filter(r => r.floor === f).map(r => s.firstClearAt[r.id]);
      return v.every(x => x != null) ? minute(Math.max(...v)) : null;
    };
    const closed = s.history.slice(0, -1);
    return {
      playMinutes: minute(s.playTime),
      loops: s.loops,
      salonOpenMinute: minute(s.firstClearAt.vestibulo),
      floor0Minute: floorMinute(0),
      floor1Minute: floorMinute(1),
      wonMinute: minute(s.wonAt),
      loopsWithoutPurchasePct: closed.length ? Math.round((100 * closed.filter(h => !h.buys.length).length) / closed.length) : null,
      avgLoopSeconds: s.history.length ? Math.round(s.history.reduce((a, h) => a + h.used, 0) / s.history.length) : null,
    };
  }

  function downloadReport() {
    const meta = MD.meta;
    const report = {
      game: 'MANSONDUMERD', version: VERSION, date: new Date().toISOString(),
      kpis: kpis(), clockLevel: meta.clockLevel, upgrades: meta.upgrades, coins: Math.floor(meta.coins), gears: meta.gears,
      won: meta.won, notes: meta.lore.length, trial: meta.trial,
      firstClearAt: meta.stats.firstClearAt, roomRecords: meta.stats.roomRecords, history: meta.stats.history,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `mansondumerd-informe-${Date.now()}.json`;
    a.style.display = 'none';
    document.body.appendChild(a); // algunos navegadores solo descargan enlaces que están en la página
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); // margen para descargas lentas (Safari/iOS)
    MD.audio.sfx('buy');
  }

  SC.stats = {
    enter(d) { this.back = d.back || 'title'; this.sel = 0; this.page = 0; },
    items() {
      return [
        { label: 'DESCARGAR INFORME', fn: downloadReport },
        { label: `VER ${['RÉCORDS DEL PISO 2', 'RÉCORDS DEL ÁTICO', 'RÉCORDS DE LA PLANTA BAJA'][this.page]}`, fn: () => { this.page = (this.page + 1) % 3; } },
        { label: 'VOLVER', fn: () => go(this.back) },
      ];
    },
    key(a) {
      if (a === 'back') { go(this.back); return; }
      menuKey(this, a);
    },
    render(c) {
      const s = MD.meta.stats, k = kpis();
      g.R(c, 0, 0, MD.W, MD.H, P.night);
      text(c, 'ESTADÍSTICAS', MD.W / 2, 6, P.gold2, { align: 'center', scale: 2, shadow: P.wine1 });
      const val = v => (v == null ? '-' : String(v));
      const rows = [
        ['Tiempo de juego', `${val(k.playMinutes)} min`],
        ['Bucles', val(k.loops)],
        ['Manchas limpias', MD.fmt(s.cleaned)],
        ['Bichos', MD.fmt(s.kills || 0)],
        ['Monedas ganadas', MD.fmt(s.earned)],
        ['Notas', `${MD.meta.lore.length} / ${MD.NOTE_COUNT}`],
        ['Salón abierto (min)', val(k.salonOpenMinute)],
        ['Planta baja (min)', val(k.floor0Minute)],
        ['Planta noble (min)', val(k.floor1Minute)],
        ['Mansión limpia (min)', val(k.wonMinute)],
        ['Contrarreloj', MD.meta.trial ? MD.fmtTime(MD.meta.trial.best) : '-'],
      ];
      rows.forEach(([label, value], i) => {
        text(c, label, 8, 26 + i * 9, P.bone);
        text(c, value, 180, 26 + i * 9, P.gold3, { align: 'right' });
      });
      const floor = this.page;
      text(c, `RÉCORDS · ${MD.FLOOR_NAMES[floor].toUpperCase()}`, 252, 26, P.gold2, { align: 'center' });
      MD.ROOMS.filter(r => r.floor === floor).forEach((r, i) => {
        const rec = s.roomRecords[r.id];
        const name = r.name.replace('Sala de ', '').replace('Cuarto de los ', '').replace('Cuarto de las ', '').replace('Cuarto de ', '').replace('Cuarto del ', '').replace('Dormitorio ', 'Dorm. ').replace(' de retratos', '').replace(' de agua', '');
        text(c, name.slice(0, 15), 192, 36 + i * 9, P.ash);
        text(c, rec == null ? '-' : MD.fmtTime(rec), 314, 36 + i * 9, P.bone, { align: 'right' });
      });
      drawMenu(c, this, 134, MD.W / 2, 13);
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
    // Tiempo de juego (§8.4): sin contar menús ni la pausa, donde el reloj está detenido
    if (!['title', 'slots', 'account', 'conflict', 'stats', 'options', 'pause'].includes(current)) MD.meta.stats.playTime += dt;
    if (current !== 'play') MD.play.prewarm(); // fondos de sala listos antes de entrar
    if (SC[current].update) SC[current].update(dt);
  }

  // Filtro CRT opcional: líneas de barrido con tramado (sin transparencias)
  function crt(c) {
    for (let y = 0; y < MD.H; y += 2) g.dither(c, 0, y, MD.W, 1, 0.35, P.ink);
  }

  function render() {
    regions = [];
    SC[current].render(g.ctx);
    if (MD.meta.settings.crt) crt(g.ctx);
  }

  // Pestaña oculta o ventana sin foco: pausa (salvo en la cámara lenta de la victoria) y guarda
  function onHide() {
    if (current === 'play' && !MD.play.won()) go('pause');
    if (current === 'play' || current === 'pause' || (MD.play.mode() === 'escape' && current.startsWith('esc') && current !== 'escEnd')) MD.play.saveProgress();
    else MD.state.save();
  }

  // Atajos de prueba (#jugar, #tienda): sin ranura abierta, usan la primera libre o la 1
  function ensureSlot() {
    if (MD.state.active() != null) return;
    const free = MD.state.slots().indexOf(null) + 1;
    if (free) MD.state.newSlot(free, `PARTIDA ${free}`);
    else MD.state.openSlot(1);
  }

  function boot() {
    applySettings();
    const debug = location.hash.slice(1);
    if (debug === 'jugar') { ensureSlot(); MD.meta.started = true; startLoop(); return; }
    if (debug === 'tienda') { ensureSlot(); MD.meta.started = true; go('shop'); return; }
    go('title');
  }

  MD.scenes = { boot, handle, update, render, onHide, toMidnight, toVictory, current: () => current };
  // Piezas para las escenas que viven en otros archivos (scenes-saves.js, scenes-account.js)
  MD.sceneKit = { SC, go, region, menuKey, drawMenu, text, startLoop, continueGame, STATUS_TEXT, drawStatus, saveNow };
})();
