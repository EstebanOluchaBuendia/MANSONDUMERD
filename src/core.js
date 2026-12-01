'use strict';
// Núcleo: espacio de nombres, constantes, paleta y utilidades compartidas.
(() => {
  const MD = (window.MD = {});

  MD.W = 320;          // resolución interna
  MD.H = 180;
  MD.T = 16;           // tamaño de tile
  MD.HUD = 20;         // alto de la barra superior
  MD.VIEW_H = MD.H - MD.HUD;

  // Paleta cerrada de 32 colores (MEJORAS_Y_AMPLIACIONES.md §15.1)
  MD.PAL = {
    ink: '#0d0a10', night: '#1c1721', shadow: '#2b2230', dusk: '#3e3140', stone: '#5a4858',
    mauve: '#7d6a78', ash: '#a8949c', bone: '#d9c8c4', paper: '#f4ece0',
    wood0: '#2a1a17', wood1: '#4a2d24', wood2: '#6b4332', wood3: '#8f5f43', wood4: '#b8845a', wood5: '#ddb27c',
    wine0: '#3a1420', wine1: '#5c1f2a', wine2: '#8c2a32', wine3: '#c2403f', wine4: '#e8766a',
    gold0: '#7a5a22', gold1: '#c08f3a', gold2: '#f0c860', gold3: '#fff2b2',
    green0: '#233528', green1: '#3f5c3a', green2: '#6e8a52',
    blue0: '#1b2440', blue1: '#34467a', blue2: '#5b7bb5', blue3: '#9cc3e6',
    clean: '#7fd6b8',
  };

  // Generador con semilla: la misma semilla produce siempre la misma mansión.
  MD.rng = seed => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  MD.shuffle = (list, rnd) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };

  MD.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  MD.canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return [c, x];
  };

  // 12345 -> "12.345"
  MD.fmt = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  // 75 -> "1:15"
  MD.fmtTime = s => {
    s = Math.max(0, Math.round(s));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  // Segundos que faltan para medianoche -> hora de la mansión "23:59:30"
  MD.clockText = remaining => {
    const secs = 86400 - Math.ceil(Math.max(0, remaining));
    const h = Math.floor(secs / 3600) % 24;
    const m = Math.floor(secs / 60) % 60;
    const s = secs % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  };

  MD.cost = (u, level) => Math.round(u.base * Math.pow(u.growth, level));

  // Anuncios para lectores de pantalla
  // Se vacía y se escribe en el siguiente instante: así se anuncia también un texto repetido
  // (comprar dos niveles seguidos de la misma mejora)
  MD.say = text => {
    const el = document.getElementById('live');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 30);
  };
})();
