'use strict';
// Ranuras: elegir dónde empezar una partida nueva y CARGAR PARTIDA (jugar, renombrar, copiar, borrar).
// Nada se sustituye ni se borra sin confirmar; en las confirmaciones, la opción preseleccionada es NO.
(() => {
  const { SC, go, region, menuKey, drawMenu, text, continueGame } = MD.sceneKit;
  const P = MD.PAL, g = MD.gfx, font = MD.font;
  const STATUS = {
    local: 'GUARDADO AQUÍ', syncing: 'SUBIENDO', cloud: 'EN LA NUBE',
    offline: 'SIN CONEXIÓN', conflict: 'CONFLICTO', error: 'NO SE PUDO GUARDAR',
  };
  const ACTIONS = ['JUGAR', 'RENOMBRAR', 'COPIAR', 'BORRAR'];
  const ROW = 28, TOP = 26;

  const say = s => MD.say(String(s).toLowerCase());

  function duration(seconds) {
    const m = Math.floor(seconds / 60), h = Math.floor(m / 60);
    return h ? `${h} H ${m % 60} MIN` : `${m} MIN`;
  }
  // «ÁTICO · 24/27 SALAS · 1 H 12 MIN»
  function detail(rec) {
    const s = MD.summary(rec.meta);
    const floor = (MD.FLOOR_NAMES[s.floor - 1] || MD.FLOOR_NAMES[0]).toUpperCase();
    return `${floor} · ${s.rooms}/${s.roomsTotal} SALAS · ${duration(s.playTime)}${s.won ? ' · LIMPIA' : ''}`;
  }

  // Nombre: lo que la fuente del juego sabe dibujar, en mayúsculas, de 1 a 20 caracteres
  const cleanName = raw => font.norm(raw).trim().replace(/\s+/g, ' ');
  function nameError(name) {
    const chars = [...name];
    if (chars.length < 1 || chars.length > 20) return 'EL NOMBRE DEBE TENER DE 1 A 20 CARACTERES.';
    const bad = chars.find(ch => ch !== ' ' && !font.has(ch));
    return bad ? `ESTE CARÁCTER NO SE PUEDE USAR: ${bad}` : null;
  }
  async function askName(title, value) {
    const values = await MD.form.open({
      title,
      note: 'De 1 a 20 caracteres. Con mando, A acepta el nombre propuesto.',
      fields: [{ id: 'name', label: 'Nombre de la partida', type: 'text', maxLength: 20, autocomplete: 'off', value }],
      submitLabel: 'ACEPTAR',
      onSubmit: v => nameError(cleanName(v.name)),
    });
    return values ? cleanName(values.name) : null;
  }
  const copyName = name => `${[...name].slice(0, 14).join('').trim()} COPIA`;

  SC.slots = {
    enter({ mode = 'load' } = {}) {
      this.mode = mode;          // 'new' (elegir ranura para empezar) o 'load' (cargar y gestionar)
      this.copyFrom = null;      // copiando: ranura de origen
      this.confirm = null;       // { question, sel, items() }
      this.msg = '';
      this.act = 0;
      this.refresh();
      const active = MD.state.active();
      this.sel = active ? active - 1 : 0;
      say(this.header());
    },
    refresh() { this.list = MD.state.slots(); },
    rec(i = this.sel) { return this.list[i]; },
    header() {
      if (this.copyFrom) return `COPIAR ${this.list[this.copyFrom - 1].name} · ¿EN QUÉ RANURA?`;
      return this.mode === 'new' ? 'NUEVA PARTIDA · ELIGE RANURA' : 'CARGAR PARTIDA';
    },
    describe(i) {
      const rec = this.list[i];
      return rec ? `${i + 1} ${rec.name}. ${detail(rec)}` : `${i + 1} vacía`;
    },

    ask(question, label, fn) {
      const scene = this;
      this.confirm = {
        question,
        sel: 0, // NO
        items: () => [
          { label: 'NO', fn: () => { scene.confirm = null; say('cancelado'); } },
          { label, fn: () => { scene.confirm = null; fn(); } },
        ],
      };
      say(`${question} no`);
    },
    done(ok, good, bad = 'NO SE PUDO GUARDAR: NO QUEDA ESPACIO') {
      this.refresh();
      this.msg = ok ? good : bad;
      say(this.msg);
    },
    // Las respuestas de los formularios llegan más tarde: si ya se salió de la pantalla, no se hace nada
    here: () => MD.scenes.current() === 'slots',

    async newGame(n) {
      const name = await askName(`NUEVA PARTIDA · RANURA ${n}`, `PARTIDA ${n}`);
      if (!name || !this.here()) return;
      const create = () => {
        if (MD.state.newSlot(n, name)) go('intro');
        else this.done(false);
      };
      const old = this.list[n - 1];
      if (old) this.ask(`¿SUSTITUIR ${old.name}? SE PERDERÁ`, 'SÍ, SUSTITUIR', create);
      else create();
    },
    play(n) {
      if (!this.list[n - 1]) { this.newGame(n); return; }
      if (!MD.state.openSlot(n)) { this.done(false, '', 'NO SE PUEDE ABRIR ESA PARTIDA'); return; }
      if (MD.meta.started) continueGame();
      else go('intro');
    },
    async rename(n) {
      const rec = this.list[n - 1];
      const name = await askName('RENOMBRAR PARTIDA', rec.name);
      if (!name || !this.here()) return;
      this.done(MD.state.renameSlot(n, name), `AHORA SE LLAMA ${name}`);
    },
    copyTo(to) {
      const from = this.copyFrom;
      if (to === from) { MD.audio.sfx('deny'); return; }
      const src = this.list[from - 1];
      const dest = this.list[to - 1];
      const copy = () => {
        this.copyFrom = null;
        this.done(MD.state.copySlot(from, to, copyName(src.name)), `COPIADA EN LA RANURA ${to}`);
      };
      if (dest) this.ask(`¿SUSTITUIR ${dest.name} POR LA COPIA?`, 'SÍ, SUSTITUIR', copy);
      else copy();
    },
    run(i) {
      const n = i + 1;
      const rec = this.list[i];
      this.msg = '';
      if (this.copyFrom) { this.copyTo(n); return; }
      if (this.mode === 'new') { this.newGame(n); return; }
      const action = ACTIONS[this.act];
      if (!rec && action !== 'JUGAR') { MD.audio.sfx('deny'); this.msg = 'RANURA VACÍA'; say(this.msg); return; }
      if (action === 'JUGAR') this.play(n);
      else if (action === 'RENOMBRAR') this.rename(n);
      else if (action === 'COPIAR') {
        this.copyFrom = n;
        this.sel = this.list.findIndex((r, j) => j !== i && !r);
        if (this.sel < 0) this.sel = i === 0 ? 1 : 0;
        say(`${this.header()}. ${this.describe(this.sel)}`);
      } else if (action === 'BORRAR') {
        this.ask(`¿BORRAR ${rec.name}? NO SE PUEDE DESHACER`, 'SÍ, BORRAR', () => this.done(MD.state.removeSlot(n), 'PARTIDA BORRADA'));
      }
    },
    back() {
      if (this.confirm) { this.confirm = null; MD.audio.sfx('move'); say('cancelado'); return; }
      if (this.copyFrom) { this.copyFrom = null; MD.audio.sfx('move'); say(this.header()); return; }
      go('title');
    },
    moveSel(d) {
      this.sel = (this.sel + d + 3) % 3;
      MD.audio.sfx('move');
      say(this.describe(this.sel));
    },
    moveAct(d) {
      this.act = (this.act + d + ACTIONS.length) % ACTIONS.length;
      MD.audio.sfx('move');
      say(ACTIONS[this.act]);
    },

    key(a) {
      if (MD.form.isOpen()) return;
      if (a === 'back' || a === 'pause') { this.back(); return; }
      if (this.confirm) { menuKey(this.confirm, a); return; }
      if (a === 'up') this.moveSel(-1);
      else if (a === 'down') this.moveSel(1);
      else if ((a === 'left' || a === 'right') && this.mode === 'load' && !this.copyFrom) this.moveAct(a === 'left' ? -1 : 1);
      else if (a === 'confirm' || a === 'action') { MD.audio.sfx('select'); this.run(this.sel); }
    },

    render(c) {
      c.drawImage(g.titleBg(), 0, 0);
      g.dither(c, 0, 0, MD.W, MD.H, 0.75, P.ink);
      text(c, this.header(), MD.W / 2, 8, P.gold2, { align: 'center', shadow: P.ink });

      this.list.forEach((rec, i) => {
        const y = TOP + i * ROW;
        const sel = i === this.sel;
        const source = this.copyFrom === i + 1;
        g.R(c, 10, y - 4, MD.W - 20, ROW - 4, sel ? P.wine1 : P.night);
        if (source) g.R(c, 10, y - 4, 3, ROW - 4, P.gold2);
        const mark = sel ? '>' : ' ';
        text(c, `${mark} ${i + 1} · ${rec ? rec.name : 'VACÍA'}`, 16, y, sel ? P.gold2 : rec ? P.bone : P.mauve);
        if (rec) {
          const status = STATUS[MD.state.status(i + 1)] || '';
          text(c, status, MD.W - 16, y, P.clean, { align: 'right' });
          text(c, detail(rec), 30, y + 10, P.ash);
        }
        // Tocar: la primera vez elige la ranura; la segunda, hace lo que toque (con la confirmación abierta, solo cuenta ella)
        if (!this.confirm) region(10, y - 4, MD.W - 20, ROW - 4, () => {
          if (MD.form.isOpen()) return;
          if (this.sel !== i) { this.sel = i; MD.audio.sfx('move'); say(this.describe(i)); return; }
          if (this.mode === 'new' || this.copyFrom) { MD.audio.sfx('select'); this.run(i); }
        });
      });

      let y = TOP + 3 * ROW;
      if (this.mode === 'load' && !this.copyFrom) {
        const empty = !this.rec();
        const widths = ACTIONS.map(a => font.measure(a) + 12);
        const gap = 8;
        let x = MD.W / 2 - (widths.reduce((s, w) => s + w, 0) + gap * (ACTIONS.length - 1)) / 2;
        ACTIONS.forEach((label, i) => {
          const on = i === this.act;
          const off = empty && label !== 'JUGAR';
          g.R(c, x, y - 3, widths[i], 12, on ? P.wine2 : P.dusk);
          text(c, label, x + widths[i] / 2, y, off ? P.stone : on ? P.gold3 : P.bone, { align: 'center' });
          if (!this.confirm) region(x, y - 3, widths[i], 12, () => {
            if (MD.form.isOpen()) return;
            this.act = i;
            MD.audio.sfx('select');
            this.run(this.sel);
          });
          x += widths[i] + gap;
        });
      }
      y += 16;
      if (this.msg) text(c, this.msg, MD.W / 2, y, P.clean, { align: 'center', shadow: P.ink });

      // Pie: volver (también tocando) y ayuda de teclas
      const back = this.copyFrom ? 'CANCELAR' : 'VOLVER';
      const bw = font.measure(back) + 12;
      g.R(c, 8, MD.H - 14, bw, 12, P.dusk);
      text(c, back, 8 + bw / 2, MD.H - 11, P.bone, { align: 'center' });
      region(8, MD.H - 14, bw, 12, () => { if (!MD.form.isOpen()) { MD.audio.sfx('move'); this.back(); } });
      const help = this.mode === 'load' && !this.copyFrom ? '↑↓ PARTIDA · ←→ ACCIÓN · ENTER' : '↑↓ RANURA · ENTER ELEGIR';
      text(c, help, MD.W - 8, MD.H - 11, P.mauve, { align: 'right' });

      if (this.confirm) {
        const q = this.confirm.question;
        const w = Math.max(160, font.measure(q) + 20);
        g.dither(c, 0, 0, MD.W, MD.H, 0.5, P.ink);
        g.R(c, MD.W / 2 - w / 2, 58, w, 56, P.ink);
        g.R(c, MD.W / 2 - w / 2, 58, w, 2, P.wine3);
        text(c, q, MD.W / 2, 66, P.wine4, { align: 'center' });
        drawMenu(c, this.confirm, 84, MD.W / 2, 13);
      }
    },
  };
})();
