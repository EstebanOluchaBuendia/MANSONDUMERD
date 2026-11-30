'use strict';
// Entrada: teclado, toques/clics en el canvas y controles táctiles (joystick + botones).
(() => {
  const KEYS = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'action', KeyJ: 'action', KeyZ: 'action',
    Enter: 'confirm', NumpadEnter: 'confirm',
    Escape: 'back', KeyX: 'back', KeyP: 'pause', KeyR: 'start',
  };
  const codes = new Set();
  const touchHeld = new Set();
  const queue = [];
  const joy = { x: 0, y: 0 };

  addEventListener('keydown', e => {
    const action = KEYS[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    MD.audio.init();
    if (!e.repeat) queue.push({ type: 'key', action });
    codes.add(e.code);
  });
  addEventListener('keyup', e => codes.delete(e.code));
  addEventListener('blur', () => { codes.clear(); touchHeld.clear(); joy.x = joy.y = 0; });

  const canvas = MD.gfx.canvas;
  canvas.addEventListener('pointerdown', e => {
    MD.audio.init();
    const r = canvas.getBoundingClientRect();
    queue.push({ type: 'tap', x: ((e.clientX - r.left) / r.width) * MD.W, y: ((e.clientY - r.top) / r.height) * MD.H });
  });

  // ---- Controles táctiles ----
  const touch = document.getElementById('touch');
  if (touch && matchMedia('(pointer: coarse)').matches) {
    touch.hidden = false;
    const pad = document.getElementById('joy');
    const knob = document.getElementById('knob');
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
    const endJoy = () => { joy.x = joy.y = 0; knob.style.transform = ''; };
    pad.addEventListener('pointerdown', e => { MD.audio.init(); pad.setPointerCapture(e.pointerId); moveJoy(e); e.preventDefault(); });
    pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) moveJoy(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, endJoy);

    const hold = (id, action) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        MD.audio.init();
        el.setPointerCapture(e.pointerId);
        touchHeld.add(action);
        queue.push({ type: 'key', action });
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => touchHeld.delete(action));
    };
    hold('t-a', 'action');
    hold('t-pause', 'pause');
  }

  const held = action => touchHeld.has(action) || [...codes].some(c => KEYS[c] === action);

  function axis() {
    if (joy.x || joy.y) return { x: joy.x, y: joy.y };
    return {
      x: (held('right') ? 1 : 0) - (held('left') ? 1 : 0),
      y: (held('down') ? 1 : 0) - (held('up') ? 1 : 0),
    };
  }

  MD.input = {
    axis,
    held,
    drain: () => queue.splice(0),
    clear: () => { codes.clear(); touchHeld.clear(); },
  };
})();
