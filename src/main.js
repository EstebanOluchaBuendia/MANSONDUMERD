'use strict';
// Bucle principal con paso de tiempo fijo (60 Hz): misma ruta, mismo resultado.
(() => {
  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += dt;
    MD.input.poll();
    MD.scenes.handle(MD.input.drain());
    while (acc >= STEP) {
      MD.scenes.update(STEP);
      acc -= STEP;
    }
    MD.audio.update();
    MD.scenes.render();
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) MD.scenes.onHide();
    last = performance.now();
  });
  addEventListener('pagehide', () => MD.state.save());

  MD.scenes.boot();
  requestAnimationFrame(frame);
})();
