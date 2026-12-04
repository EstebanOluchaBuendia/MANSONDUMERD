'use strict';
// Entrada: teclado, toques/clics en el canvas, controles táctiles (joystick + botones) y mando.
(() => {
  const KEYS = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'action', KeyJ: 'action', KeyZ: 'action',
    Enter: 'confirm', NumpadEnter: 'confirm',
    Escape: 'back', KeyX: 'back', KeyP: 'pause', KeyR: 'start', KeyG: 'save',
    ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash', KeyL: 'dash', KeyM: 'map', Tab: 'map',
    KeyI: 'inventory', KeyC: 'notebook',
  };
  const codes = new Set();
  const touchHeld = new Set();
  const queue = [];
  const joy = { x: 0, y: 0 };

  // El navegador solo deja sonar el audio tras un gesto: tecla, clic o *soltar* el dedo
  // (pulsar con el dedo no cuenta). Se escucha en todos para que el primer toque ya suene.
  for (const ev of ['keydown', 'pointerup', 'touchend', 'click']) addEventListener(ev, () => MD.audio.init(), true);

  // Escribiendo en un campo o con un formulario abierto, las teclas son del formulario, no del juego
  const typing = e => {
    const el = e.target;
    return Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '')));
  };
  const formOpen = () => Boolean(MD.form && MD.form.isOpen());

  addEventListener('keydown', e => {
    const action = KEYS[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey || typing(e) || formOpen()) return;
    e.preventDefault();
    if (!e.repeat) queue.push({ type: 'key', action });
    codes.add(e.code);
  });
  addEventListener('keyup', e => codes.delete(e.code));

  const canvas = MD.gfx.canvas;
  canvas.addEventListener('pointerdown', e => {
    MD.audio.init();
    const r = canvas.getBoundingClientRect();
    queue.push({ type: 'tap', x: ((e.clientX - r.left) / r.width) * MD.W, y: ((e.clientY - r.top) / r.height) * MD.H });
  });

  // ---- Controles táctiles ----
  const touch = document.getElementById('touch');
  let knob = null;
  const endJoy = () => { joy.x = joy.y = 0; joyPointer = null; if (knob) knob.style.transform = ''; };
  let joyPointer = null;   // solo el primer dedo que toca el joystick lo mueve
  let touchReady = false;

  function setupTouch() {
    if (touchReady || !touch) return;
    touchReady = true;
    touch.hidden = false;
    const pad = document.getElementById('joy');
    knob = document.getElementById('knob');
    const moveJoy = e => {
      const r = pad.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2.6);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2.6);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      const dead = len < 0.25;
      joy.x = dead ? 0 : dx;
      joy.y = dead ? 0 : dy;
      knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
    };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (joyPointer != null) return;
      joyPointer = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      moveJoy(e);
    });
    pad.addEventListener('pointermove', e => { if (e.pointerId === joyPointer) moveJoy(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, e => { if (e.pointerId === joyPointer) endJoy(); });

    const hold = (id, action) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        touchHeld.add(action);
        queue.push({ type: 'key', action });
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => touchHeld.delete(action));
    };
    hold('t-a', 'action');
    hold('t-b', 'dash');
    hold('t-pause', 'pause');
  }
  // Pantalla táctil (aunque haya también ratón, como en los portátiles convertibles) o primer toque con el dedo
  try { if (matchMedia('(any-pointer: coarse)').matches) setupTouch(); } catch { /* sin matchMedia */ }
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setupTouch(); }, true);

  addEventListener('blur', () => { codes.clear(); touchHeld.clear(); endJoy(); });

  // ---- Mando (Gamepad API, mapeo estándar) ----
  // A fregar/aceptar · B volver/pausa · X esprint · Y o Select plano · Start pausa · cruceta o stick izquierdo
  const PAD = { 0: 'action', 1: 'back', 2: 'dash', 3: 'map', 8: 'map', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  const padHeld = new Set();
  const pad = { x: 0, y: 0 };
  function poll() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected) : [];
    // Mejor uno con el mapeo estándar (los botones de PAD solo valen ahí) y que tenga botones
    const gp = pads.find(p => p.mapping === 'standard' && p.buttons.length >= 16) || pads.find(p => p.buttons.length);
    if (!gp) { padHeld.clear(); pad.x = pad.y = 0; return; }
    const now = new Set();
    gp.buttons.forEach((b, i) => { if (b.pressed && PAD[i]) now.add(PAD[i]); });
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    pad.x = Math.abs(ax) > 0.25 ? ax : 0;
    pad.y = Math.abs(ay) > 0.25 ? ay : 0;
    // el stick también navega los menús
    if (ax < -0.6) now.add('left'); if (ax > 0.6) now.add('right');
    if (ay < -0.6) now.add('up'); if (ay > 0.6) now.add('down');
    for (const a of now) {
      if (padHeld.has(a)) continue;
      // Con un formulario abierto el mando no mueve el juego: A acepta y B cancela
      if (!formOpen()) queue.push({ type: 'key', action: a });
      else if (a === 'action') MD.form.submit();
      else if (a === 'back') MD.form.cancel();
    }
    padHeld.clear();
    now.forEach(a => padHeld.add(a));
  }

  const held = action => !formOpen()
    && (touchHeld.has(action) || padHeld.has(action) || [...codes].some(c => KEYS[c] === action));

  function axis() {
    if (formOpen()) return { x: 0, y: 0 };
    if (joy.x || joy.y) return { x: joy.x, y: joy.y };
    if (pad.x || pad.y) return { x: pad.x, y: pad.y };
    return {
      x: (held('right') ? 1 : 0) - (held('left') ? 1 : 0),
      y: (held('down') ? 1 : 0) - (held('up') ? 1 : 0),
    };
  }

  MD.input = {
    poll,
    axis,
    held,
    drain: () => queue.splice(0),
    // Al cambiar de escena: fuera los botones táctiles pulsados, pero las teclas que siguen
    // físicamente pulsadas se conservan (si no, una diagonal mantenida se pierde al salir de la pausa)
    clear: () => { touchHeld.clear(); },
  };
})();
