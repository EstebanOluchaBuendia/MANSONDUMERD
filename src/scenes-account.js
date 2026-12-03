'use strict';
// Cuenta (spec 001 §5.4): entrar, crear cuenta, recuperar, cerrar sesión y borrar la cuenta.
// Los datos se escriben en formularios HTML (form.js); aquí solo se decide qué pedir y qué mostrar.
// Toda la comunicación con Supabase pasa por MD.cloud.
(() => {
  const { SC, go, region, menuKey, drawMenu, text } = MD.sceneKit;
  const P = MD.PAL, g = MD.gfx, font = MD.font;
  const say = s => MD.say(String(s).toLowerCase());
  const bytes = s => new TextEncoder().encode(s).length;

  const MESSAGES = {
    invalid: 'USUARIO O CONTRASEÑA INCORRECTOS',
    taken: 'ESE USUARIO YA EXISTE',
    invite: 'CÓDIGO DE INVITACIÓN INCORRECTO',
    limit: 'DEMASIADOS INTENTOS. ESPERA UN RATO',
    full: 'NO SE ADMITEN MÁS CUENTAS',
    network: 'NUBE NO DISPONIBLE. PUEDES SEGUIR JUGANDO',
    paused: 'NUBE NO DISPONIBLE. PUEDES SEGUIR JUGANDO',
    session: 'LA SESIÓN HA CADUCADO. VUELVE A ENTRAR',
    unknown: 'ALGO HA FALLADO. INTÉNTALO DE NUEVO',
  };
  const message = (error, overrides = {}) => overrides[error] || MESSAGES[error] || MESSAGES.unknown;

  // Comprobaciones locales (el servidor vuelve a comprobarlo todo)
  function checkUsername(u) {
    return /^[a-z0-9_]{3,16}$/.test(String(u || '').trim().toLowerCase()) ? null : 'USUARIO: DE 3 A 16 LETRAS (A-Z), NÚMEROS O _';
  }
  function checkPassword(p, repeat) {
    const n = bytes(p || '');
    if (n < 8 || n > 72) return 'CONTRASEÑA: DE 8 A 72 CARACTERES';
    if (repeat !== undefined && p !== repeat) return 'LAS CONTRASEÑAS NO COINCIDEN';
    return null;
  }

  const F = {
    user: { id: 'username', label: 'Usuario', type: 'text', maxLength: 16, autocomplete: 'username' },
    pass: { id: 'password', label: 'Contraseña', type: 'password', maxLength: 72, autocomplete: 'current-password' },
    newPass: { id: 'password', label: 'Contraseña nueva', type: 'password', maxLength: 72, autocomplete: 'new-password' },
    repeat: { id: 'repeat', label: 'Repite la contraseña', type: 'password', maxLength: 72, autocomplete: 'new-password' },
    invite: { id: 'invite', label: 'Código de invitación', type: 'text', maxLength: 64, autocomplete: 'off' },
    code: { id: 'code', label: 'Código de recuperación', type: 'text', maxLength: 29, autocomplete: 'one-time-code' },
  };
  const PRIVACY = 'Se guarda tu usuario, tus partidas y, durante 24 h, huellas técnicas cifradas para limitar intentos. '
    + 'No hay email: si pierdes la contraseña, solo te salva el código de recuperación. Puedes borrar la cuenta desde aquí.';

  const presentCode = (title, code) => MD.form.showCode({
    title,
    note: 'Guárdalo en un lugar seguro. Es la única forma de recuperar la cuenta si olvidas la contraseña. No volverá a mostrarse.',
    code,
  });

  SC.account = {
    enter() {
      this.sel = 0;
      this.msg = '';
      this.bad = false;
      this.confirm = null;
      this.busy = false;
      // Hay sesión guardada pero aún no se ha cargado el cliente: se espera sin bloquear el juego
      if (MD.cloud.hasSession() && !MD.cloud.user()) {
        this.busy = true;
        MD.cloud.init().then(() => { this.busy = false; this.sel = 0; });
      }
      say(this.user() ? `cuenta ${this.user().username}` : 'cuenta. sin sesión');
    },
    user: () => MD.cloud.user(),
    here: () => MD.scenes.current() === 'account',
    show(msg, bad = false) {
      this.msg = msg;
      this.bad = bad;
      say(msg);
    },

    items() {
      if (this.confirm) return this.confirm.items();
      if (this.busy) return [{ label: 'VOLVER', fn: () => go('title') }];
      if (this.user()) {
        return [
          { label: 'CERRAR SESIÓN', fn: () => this.logout() },
          { label: 'BORRAR CUENTA', fn: () => this.askDelete() },
          { label: 'VOLVER', fn: () => go('title') },
        ];
      }
      return [
        { label: 'ENTRAR', fn: () => this.login() },
        { label: 'CREAR CUENTA', fn: () => this.register() },
        { label: 'HE OLVIDADO MI CONTRASEÑA', fn: () => this.recover() },
        { label: 'JUGAR SIN CUENTA', fn: () => go('title') },
      ];
    },

    async login() {
      const v = await MD.form.open({
        title: 'ENTRAR',
        fields: [F.user, F.pass],
        submitLabel: 'ENTRAR',
        onSubmit: async x => {
          if (checkUsername(x.username) || !x.password) return MESSAGES.invalid;
          const r = await MD.cloud.login({ username: x.username, password: x.password });
          return r.ok ? null : message(r.error);
        },
      });
      if (v) await this.afterLogin(`HAS ENTRADO COMO ${this.user() ? this.user().username.toUpperCase() : ''}`);
    },

    // Tras entrar: las partidas de invitado pasan a la cuenta y se descargan las de la cuenta
    async afterLogin(okMessage) {
      const sync = MD.state.sync;
      if (!sync) { if (this.here()) { this.sel = 0; this.show(okMessage); } return; }
      this.busy = true;
      const r = await sync.adoptGuest(info => this.askReplace(info));
      this.busy = false;
      this.sel = 0;
      if (!this.here()) return;
      if (r.ok) {
        const moved = r.moved.length;
        this.show(moved ? `${okMessage}. ${moved === 1 ? 'TU PARTIDA PASA' : `TUS ${moved} PARTIDAS PASAN`} A LA CUENTA` : okMessage);
      } else if (r.error === 'network' || r.error === 'paused') {
        this.show('SIN CONEXIÓN: TUS PARTIDAS PASARÁN A LA CUENTA AL VOLVER A ENTRAR', true);
      } else this.show(message(r.error), true);
    },

    // Una partida de invitado no cabe en la cuenta: dejarla como invitado (elegido) o sustituir la de la cuenta
    askReplace({ slot, guest, occupant }) {
      return new Promise(resolve => {
        const done = choice => { this.confirm = null; resolve(choice); };
        this.confirm = {
          sel: 0,
          question: `RANURA ${slot}: «${guest.name}» NO CABE EN TU CUENTA`,
          cancel: () => resolve('keep'),
          items: () => [
            { label: 'DEJARLA COMO INVITADO', fn: () => done('keep') },
            { label: `SUSTITUIR «${occupant.name}»`, fn: () => done('replace') },
          ],
        };
        say(`${this.confirm.question}. dejarla como invitado`);
      });
    },

    async register() {
      let code = null;
      const v = await MD.form.open({
        title: 'CREAR CUENTA',
        note: PRIVACY,
        fields: [F.user, { ...F.newPass, label: 'Contraseña (8 a 72 caracteres)' }, F.repeat, F.invite],
        submitLabel: 'CREAR CUENTA',
        onSubmit: async x => {
          const bad = checkUsername(x.username) || checkPassword(x.password, x.repeat) || (x.invite.trim() ? null : 'FALTA EL CÓDIGO DE INVITACIÓN');
          if (bad) return bad;
          const r = await MD.cloud.register({ username: x.username, password: x.password, invite: x.invite.trim() });
          if (!r.ok) return message(r.error);
          code = r.recoveryCode;
          return null;
        },
      });
      if (!v || !code) return;
      await presentCode('TU CÓDIGO DE RECUPERACIÓN', code);
      code = null;
      await this.afterLogin('CUENTA CREADA. YA HAS ENTRADO');
    },

    async recover() {
      let code = null;
      const v = await MD.form.open({
        title: 'RECUPERAR LA CUENTA',
        note: 'Usuario, código de recuperación y una contraseña nueva. Recibirás un código nuevo y se cerrarán las sesiones abiertas.',
        fields: [F.user, F.code, F.newPass, F.repeat],
        submitLabel: 'RECUPERAR',
        onSubmit: async x => {
          const bad = checkUsername(x.username) || checkPassword(x.password, x.repeat);
          if (bad) return bad;
          const r = await MD.cloud.recover({ username: x.username, code: x.code, password: x.password });
          if (!r.ok) return message(r.error, { invalid: 'CÓDIGO INCORRECTO' });
          code = r.recoveryCode;
          return null;
        },
      });
      if (!v || !code) return;
      await presentCode('TU NUEVO CÓDIGO DE RECUPERACIÓN', code);
      code = null;
      await this.afterLogin('CONTRASEÑA CAMBIADA. YA HAS ENTRADO');
    },

    // Cerrar sesión: se sube lo pendiente y se borran del dispositivo las copias de la cuenta.
    // Si algo no se pudo subir, se pregunta (CANCELAR elegido).
    async logout(force = false) {
      const sync = MD.state.sync;
      this.busy = true;
      const r = sync ? await sync.logout(force) : await MD.cloud.logout();
      this.busy = false;
      this.sel = 0;
      if (!this.here()) return;
      if (!r.ok && r.error === 'pending') {
        this.confirm = {
          sel: 0, // CANCELAR
          question: 'HAY CAMBIOS QUE AÚN NO ESTÁN EN LA NUBE',
          items: () => [
            { label: 'CANCELAR', fn: () => { this.confirm = null; say('cancelado'); } },
            { label: 'SALIR Y PERDER LO NO SUBIDO', fn: () => { this.confirm = null; this.logout(true); } },
          ],
        };
        say(`${this.confirm.question}. cancelar`);
        return;
      }
      this.show(r.ok ? 'SESIÓN CERRADA' : message(r.error), !r.ok);
    },

    askDelete() {
      const scene = this;
      this.confirm = {
        sel: 0, // NO
        question: '¿BORRAR LA CUENTA? NO SE PUEDE DESHACER',
        items: () => [
          { label: 'NO', fn: () => { scene.confirm = null; say('cancelado'); } },
          { label: 'SÍ, BORRAR LA CUENTA', fn: () => { scene.confirm = null; scene.deleteAccount(); } },
        ],
      };
      say(`${this.confirm.question}. no`);
    },

    async deleteAccount() {
      const v = await MD.form.open({
        title: 'BORRAR LA CUENTA',
        note: 'Se borran tu usuario y todas tus partidas en la nube. Es irreversible. Las partidas de este dispositivo sin cuenta no se tocan.',
        fields: [F.pass],
        submitLabel: 'BORRAR PARA SIEMPRE',
        onSubmit: async x => {
          if (!x.password) return 'ESCRIBE TU CONTRASEÑA';
          const r = await MD.cloud.deleteAccount({ password: x.password });
          return r.ok ? null : message(r.error, { invalid: 'CONTRASEÑA INCORRECTA' });
        },
      });
      if (!v) return;
      // El servidor confirmó el borrado: fuera también las copias de la cuenta en este dispositivo
      if (MD.state.sync) await MD.state.sync.logout(true);
      if (this.here()) { this.sel = 0; this.show('CUENTA BORRADA'); }
    },

    key(a) {
      if (MD.form.isOpen()) return;
      if (a === 'back' || a === 'pause') {
        if (this.confirm) {
          const c = this.confirm;
          this.confirm = null;
          if (c.cancel) c.cancel();
          MD.audio.sfx('move');
          say('cancelado');
          return;
        }
        go('title');
        return;
      }
      if (this.confirm) { menuKey(this.confirm, a); return; }
      menuKey(this, a);
    },

    render(c) {
      c.drawImage(g.titleBg(), 0, 0);
      g.dither(c, 0, 0, MD.W, MD.H, 0.75, P.ink);
      text(c, 'CUENTA', MD.W / 2, 10, P.gold2, { align: 'center', scale: 2, shadow: P.ink });
      const u = this.user();
      const who = this.busy ? 'CONECTANDO…' : u ? `HAS ENTRADO COMO ${u.username.toUpperCase()}` : 'SIN CUENTA: TUS PARTIDAS SOLO ESTÁN AQUÍ';
      text(c, who, MD.W / 2, 34, u ? P.clean : P.ash, { align: 'center', shadow: P.ink });
      if (u && !this.busy) text(c, 'TUS PARTIDAS SE GUARDAN TAMBIÉN EN LA NUBE', MD.W / 2, 46, P.mauve, { align: 'center', shadow: P.ink });

      const n = this.items().length;
      const y0 = 70;
      g.R(c, MD.W / 2 - 90, y0 - 6, 180, n * 14 + 8, P.ink);
      if (!this.confirm) drawMenu(c, this, y0, MD.W / 2, 14);
      if (this.msg) text(c, this.msg, MD.W / 2, 150, this.bad ? P.wine4 : P.clean, { align: 'center', shadow: P.ink });

      const back = 'VOLVER';
      const bw = font.measure(back) + 12;
      g.R(c, 8, MD.H - 14, bw, 12, P.dusk);
      text(c, back, 8 + bw / 2, MD.H - 11, P.bone, { align: 'center' });
      region(8, MD.H - 14, bw, 12, () => { if (!MD.form.isOpen()) { MD.audio.sfx('move'); this.key('back'); } });

      if (this.confirm) {
        const q = this.confirm.question;
        const w = Math.max(170, font.measure(q) + 20);
        g.dither(c, 0, 0, MD.W, MD.H, 0.5, P.ink);
        g.R(c, MD.W / 2 - w / 2, 58, w, 56, P.ink);
        g.R(c, MD.W / 2 - w / 2, 58, w, 2, P.wine3);
        text(c, q, MD.W / 2, 66, P.wine4, { align: 'center' });
        drawMenu(c, this.confirm, 84, MD.W / 2, 13);
      }
    },
  };

  // Si la sesión cambia mientras se está en esta pantalla (caduca, se cierra en otra pestaña), el menú se rehace
  MD.cloud.onChange(() => { if (MD.scenes.current() === 'account') SC.account.sel = 0; });
})();
