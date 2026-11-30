'use strict';
// Estado permanente (meta): lo único que sobrevive al bucle.
// El estado del bucle vive en play.js y se regenera desde cero cada vez.
(() => {
  const KEY = 'mansondumerd-v2';
  const OLD_KEY = 'mansondumerd-demo-v1';
  let notice = '';

  function fresh() {
    return {
      version: 2,
      started: false,          // ha visto la intro y empezado a jugar
      inRun: false,            // se cerró el juego a mitad de un bucle
      coins: 0,
      gears: 0,
      clockLevel: 0,
      upgrades: {},
      clearedOnce: [],         // salas que ya dieron su engranaje
      floorsDone: [],          // pisos completados alguna vez (+2 engranajes)
      stairsFound: [],         // escaleras descubiertas (por piso)
      lore: [],                // notas leídas
      maxFloor: 0,             // piso más alto pisado (desbloquea ramas del árbol)
      maidFreed: false,        // doncella liberada en el ático (F4)
      won: false,              // final alcanzado: desbloquea las reliquias
      // playTime en segundos; history: un registro por bucle para las pruebas con jugadores (§8.4)
      stats: { loops: 0, earned: 0, cleaned: 0, kills: 0, roomRecords: {}, playTime: 0, firstClearAt: {}, history: [] },
      trial: null,             // contrarreloj: { best, splits } (el fantasma va en otra clave)
      // Opciones (F6): sangre = false muestra tinta; shake = temblores y destellos; crt = líneas de barrido
      settings: { sound: true, music: true, blood: true, shake: true, crt: false },
    };
  }

  function load() {
    try {
      if (localStorage.getItem(OLD_KEY)) {
        localStorage.removeItem(OLD_KEY);
        notice = 'NUEVA VERSIÓN: LA PARTIDA DE LA DEMO SE HA REINICIADO';
      }
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && saved.version === 2) {
        const base = fresh();
        return {
          ...base, ...saved,
          stats: { ...base.stats, ...saved.stats },
          settings: { ...base.settings, ...saved.settings },
        };
      }
    } catch { /* sin almacenamiento: se juega igual, sin guardar */ }
    return fresh();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(MD.meta));
      return true;
    } catch {
      return false;
    }
  }

  function reset() {
    const settings = MD.meta.settings;
    MD.meta = fresh();
    MD.meta.settings = settings;
    try { localStorage.removeItem('mansondumerd-fantasma'); } catch { /* nada */ }
    save();
  }

  MD.meta = load();
  MD.state = {
    save,
    reset,
    lv: id => MD.meta.upgrades[id] || 0,
    notice: () => notice,
    clearNotice: () => { notice = ''; },
  };
})();
