'use strict';
// Estado permanente (meta): lo único que sobrevive al bucle.
// El estado del bucle vive en play.js y se regenera desde cero cada vez.
(() => {
  const KEY = 'mansondumerd-v2';
  const OLD_KEY = 'mansondumerd-demo-v1';
  const BACKUP_KEY = 'mansondumerd-v2-respaldo';
  let notice = '';
  let rev = 0;          // revisión del guardado que tiene esta pestaña
  let stale = false;    // otra pestaña guardó después: esta deja de guardar para no pisarla
  let storageOk = true;
  let lastBody = '';    // lo último guardado o adoptado (sin la revisión): si no cambia nada, no se escribe
  const body = m => JSON.stringify({ ...m, rev: 0 });

  function fresh() {
    let calm = false;
    try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* sin matchMedia */ }
    return {
      version: 2,
      rev: 0,                  // sube en cada guardado (evita que una pestaña antigua pise a otra)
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
      // Opciones (F6): sangre = false muestra tinta; shake = temblores y destellos; crt = líneas de barrido.
      // Si el sistema pide menos movimiento, los temblores empiezan desactivados.
      settings: { sound: true, music: true, blood: true, shake: !calm, crt: false },
    };
  }

  // ---- Saneado: un guardado viejo, editado a mano o a medias no puede romper el juego ----
  const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
  const int = (v, lo, hi, def) => Math.round(num(v, lo, hi, def));
  const list = (v, ok) => (Array.isArray(v) ? [...new Set(v.filter(ok))] : []);
  const dict = (v, ok) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter(([k, x]) => ok(k, x))) : {});
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);

  function sanitize(saved) {
    const base = fresh();
    const roomIds = new Set(MD.ROOMS.map(r => r.id));
    const noteIds = new Set(Object.keys(MD.NOTES));
    const ups = Object.fromEntries(MD.UPGRADES.filter(u => !u.info).map(u => [u.id, u.max]));
    const s = saved.stats && typeof saved.stats === 'object' ? saved.stats : {};
    const st = saved.settings && typeof saved.settings === 'object' ? saved.settings : {};
    const floor = f => Number.isInteger(f) && f >= 0 && f <= 2;
    const upgrades = {};
    for (const [id, l] of Object.entries(dict(saved.upgrades, k => k in ups))) {
      const v = int(l, 0, ups[id], 0);
      if (v) upgrades[id] = v;
    }
    const meta = {
      ...base,
      rev: int(saved.rev, 0, Number.MAX_SAFE_INTEGER, 0),
      started: bool(saved.started, false),
      inRun: bool(saved.inRun, false),
      coins: num(saved.coins, 0, Number.MAX_SAFE_INTEGER, 0),
      gears: int(saved.gears, 0, 999, 0),
      clockLevel: int(saved.clockLevel, 0, MD.CLOCK.length - 1, 0),
      upgrades,
      clearedOnce: list(saved.clearedOnce, id => roomIds.has(id)),
      floorsDone: list(saved.floorsDone, floor),
      stairsFound: list(saved.stairsFound, floor),
      lore: list(saved.lore, id => noteIds.has(id)),
      maxFloor: int(saved.maxFloor, 0, 2, 0),
      maidFreed: bool(saved.maidFreed, false),
      won: bool(saved.won, false),
      stats: {
        ...base.stats, ...s,
        loops: int(s.loops, 0, 1e9, 0),
        earned: num(s.earned, 0, Number.MAX_SAFE_INTEGER, 0),
        cleaned: int(s.cleaned, 0, 1e12, 0),
        kills: int(s.kills, 0, 1e12, 0),
        playTime: num(s.playTime, 0, 1e9, 0),
        roomRecords: dict(s.roomRecords, (k, x) => roomIds.has(k) && Number.isFinite(x) && x >= 0),
        firstClearAt: dict(s.firstClearAt, (k, x) => roomIds.has(k) && Number.isFinite(x)),
        history: Array.isArray(s.history) ? s.history.filter(h => h && typeof h === 'object' && Array.isArray(h.buys)).slice(-300) : [],
      },
      trial: saved.trial && Number.isFinite(saved.trial.best)
        ? { best: saved.trial.best, splits: Array.isArray(saved.trial.splits) ? saved.trial.splits : [] } : null,
      settings: {
        sound: bool(st.sound, base.settings.sound),
        music: bool(st.music, base.settings.music),
        blood: bool(st.blood, base.settings.blood),
        shake: bool(st.shake, base.settings.shake),
        crt: bool(st.crt, base.settings.crt),
      },
    };
    if (saved.runSnap && typeof saved.runSnap === 'object' && Array.isArray(saved.runSnap.buys)) meta.runSnap = saved.runSnap;
    return meta;
  }

  function load() {
    let raw = null;
    try {
      if (localStorage.getItem(OLD_KEY)) {
        localStorage.removeItem(OLD_KEY);
        notice = 'NUEVA VERSIÓN: LA PARTIDA DE LA DEMO SE HA REINICIADO';
      }
      raw = localStorage.getItem(KEY);
      const saved = JSON.parse(raw);
      if (saved && saved.version === 2) return sanitize(saved);
    } catch { /* JSON roto o sin almacenamiento */ }
    // Algo había y no se puede leer: se guarda una copia antes de que el primer guardado la pise
    if (raw) {
      try { localStorage.setItem(BACKUP_KEY, raw); } catch { /* nada */ }
      notice = 'GUARDADO ILEGIBLE: HAY UNA COPIA DE RESPALDO'; // clave mansondumerd-v2-respaldo
    }
    return fresh();
  }

  function storedRev() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && Number.isFinite(s.rev) ? s.rev : 0;
    } catch { return 0; }
  }

  function save() {
    if (stale) return false;
    try {
      // Nada nuevo que guardar: no se sube la revisión (una pestaña inactiva que se cierra no deja
      // sin guardado a la que está jugando)
      const now = body(MD.meta);
      if (now === lastBody && storedRev() === rev) return true;
      // Otra pestaña ha guardado después que esta: no se pisa su progreso
      if (storedRev() > rev) {
        stale = true;
        notice = 'PARTIDA ABIERTA EN OTRA PESTAÑA: ESTA YA NO GUARDA';
        return false;
      }
      rev++;
      MD.meta.rev = rev;
      localStorage.setItem(KEY, JSON.stringify(MD.meta));
      lastBody = now;
      storageOk = true;
      return true;
    } catch {
      storageOk = false;
      return false;
    }
  }

  function reset() {
    const settings = MD.meta.settings;
    MD.meta = fresh();
    MD.meta.settings = settings;
    MD.meta.rev = rev;
    try { localStorage.removeItem('mansondumerd-fantasma'); } catch { /* nada */ }
    save();
  }

  // Si otra pestaña guarda mientras esta está en un menú, se adopta su partida (es la más nueva)
  addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    const scene = MD.scenes && MD.scenes.current();
    if (['title', 'shop', 'stats', 'options'].includes(scene)) {
      MD.meta = load();
      rev = MD.meta.rev;
      lastBody = body(MD.meta);
      stale = false;
      notice = '';
    }
  });

  MD.meta = load();
  rev = MD.meta.rev;
  lastBody = body(MD.meta);
  try {
    localStorage.setItem('mansondumerd-prueba', '1');
    localStorage.removeItem('mansondumerd-prueba');
  } catch { storageOk = false; }

  MD.state = {
    save,
    reset,
    sanitize,
    lv: id => MD.meta.upgrades[id] || 0,
    notice: () => notice,
    clearNotice: () => { notice = ''; },
    canSave: () => storageOk,
    stale: () => stale,
  };
})();
