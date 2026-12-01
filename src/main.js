'use strict';
// Bucle principal con paso de tiempo fijo (60 Hz): misma ruta, mismo resultado.
(() => {
  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;
  let crashed = false;

  function frame(now) {
    // El siguiente fotograma se pide primero: un error puntual no congela el juego para siempre
    if (!crashed) requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += dt;
    try {
      MD.input.poll();
      MD.scenes.handle(MD.input.drain());
      while (acc >= STEP) {
        MD.scenes.update(STEP);
        acc -= STEP;
      }
      MD.audio.update();
      MD.scenes.render();
    } catch (err) {
      crash(err);
    }
  }

  // Error inesperado: se guarda la partida y se avisa en pantalla en lugar de quedarse congelado
  function crash(err) {
    crashed = true;
    console.error(err);
    try { MD.state.save(); } catch { /* nada */ }
    const c = MD.gfx.ctx, P = MD.PAL;
    MD.gfx.R(c, 0, 0, MD.W, MD.H, P.ink);
    MD.font.draw(c, 'ALGO SE HA ROTO EN LA MANSIÓN', MD.W / 2, 70, P.wine4, { align: 'center' });
    MD.font.draw(c, 'LA PARTIDA ESTÁ GUARDADA. RECARGA LA PÁGINA.', MD.W / 2, 86, P.bone, { align: 'center' });
    MD.font.draw(c, String(err && err.message || err).slice(0, 50), MD.W / 2, 110, P.mauve, { align: 'center' });
    MD.say('Error inesperado. La partida está guardada: recarga la página.');
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) MD.scenes.onHide();
    MD.audio.setHidden(document.hidden);
    last = performance.now();
  });
  // Ventana sin foco (otro monitor, otra app): también pausa
  addEventListener('blur', () => MD.scenes.onHide());
  addEventListener('pagehide', () => MD.scenes.onHide());

  MD.scenes.boot();
  requestAnimationFrame(frame);
})();
