'use strict';
// Progreso permanente (meta): forma inicial, saneado y resumen. Sin navegador ni almacenamiento.
(() => {
  function freshMeta() {
    let calm = false;
    try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* sin matchMedia */ }
    return {
      version: 2,
      rev: 0,                  // heredado de v2; la revisión de verdad la lleva el registro de la ranura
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
      maidTools: false,        // Útiles de la doncella encontrados en el ático (spec 003)
      refund: 0,               // monedas devueltas por la doncella (spec 003) que aún no se han avisado
      won: false,              // final alcanzado: desbloquea las reliquias
      // La última hebra (spec 004): resumen del modo y el intento a medias (null si no hay)
      escape: { seen: false, runs: 0, done: false, best: null, bestHints: 0, memories: [] },
      escapeRun: null,
      // playTime en segundos; history: un registro por bucle para las pruebas con jugadores (§8.4)
      stats: { loops: 0, earned: 0, cleaned: 0, kills: 0, roomRecords: {}, playTime: 0, firstClearAt: {}, history: [] },
      trial: null,             // contrarreloj: { best, splits } (el fantasma va en otra clave)
      // Opciones (F6): sangre = false muestra tinta; shake = temblores y destellos; crt = líneas de barrido.
      // Si el sistema pide menos movimiento, los temblores empiezan desactivados.
      // Viven en MD.meta mientras se juega, pero se guardan aparte (md3:settings), no en la ranura.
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

  // La doncella fantasma se quitó en la spec 003. Sus precios se guardan aquí para devolver lo gastado.
  const OLD_MAID = { base: 250000, growth: 3.5, max: 3 };
  const maidSpent = l => { let sum = 0; for (let k = 0; k < l; k++) sum += MD.cost(OLD_MAID, k); return sum; };

  // ---- La última hebra (spec 004) ----
  const ESC = () => MD.ESCAPE || { rooms: [], items: {}, memories: {}, objects: [] };
  function sanitizeEscape(e) {
    const s = e && typeof e === 'object' ? e : {};
    const mem = Object.keys(ESC().memories);
    const best = Number.isFinite(s.best) && s.best > 0 ? s.best : null;
    return {
      seen: bool(s.seen, false),
      runs: int(s.runs, 0, 1e6, 0),
      done: bool(s.done, false),
      best,
      bestHints: best == null ? 0 : int(s.bestHints, 0, 999, 0),
      memories: list(s.memories, id => mem.includes(id)),
    };
  }
  // El intento a medias: lo que no se entienda se tira (el motor vuelve a empezar)
  function sanitizeEscapeRun(r) {
    const D = ESC();
    if (!r || typeof r !== 'object' || Array.isArray(r) || !Number.isFinite(r.seed) || !D.rooms.includes(r.room)) return null;
    const objIds = new Set(D.objects.map(o => o.id));
    const strs = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.length <= 60) : []);
    const items = strs(r.items).filter(id => id in D.items).slice(0, 8);
    const hints = {};
    if (r.hints && typeof r.hints === 'object') for (const [k, v] of Object.entries(r.hints)) if (typeof k === 'string' && Number.isInteger(v)) hints[k] = Math.max(0, Math.min(3, v));
    return {
      seed: r.seed >>> 0, room: r.room,
      x: Number.isFinite(r.x) ? r.x : null, y: Number.isFinite(r.y) ? r.y : null,
      t: num(r.t, 0, 1e7, 0),
      flags: [...new Set(strs(r.flags))].slice(0, 300),
      items, held: typeof r.held === 'string' && items.includes(r.held) ? r.held : null,
      hints,
      solved: [...new Set(strs(r.solved).filter(id => objIds.has(id)))],
      memories: [...new Set(strs(r.memories).filter(id => id in D.memories))],
      log: strs(r.log).slice(-60),
      done: false,
    };
  }
  // Se desbloquea con el 100 %: el final verdadero (ganar con las 12 notas). Se calcula, no se guarda.
  const escapeUnlocked = m => Boolean(m && m.won && Array.isArray(m.lore) && m.lore.length >= MD.NOTE_COUNT);

  function sanitizeMeta(saved) {
    const base = freshMeta();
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
    // Devolución: la mejora vieja desaparece en este mismo objeto, así que al guardarse no se repite
    const oldUps = saved.upgrades && typeof saved.upgrades === 'object' ? saved.upgrades : {};
    const back = maidSpent(int(oldUps.doncella, 0, OLD_MAID.max, 0));
    const MAX = Number.MAX_SAFE_INTEGER;
    const meta = {
      ...base,
      rev: int(saved.rev, 0, Number.MAX_SAFE_INTEGER, 0),
      started: bool(saved.started, false),
      inRun: bool(saved.inRun, false),
      coins: Math.min(MAX, num(saved.coins, 0, MAX, 0) + back),
      gears: int(saved.gears, 0, 999, 0),
      clockLevel: int(saved.clockLevel, 0, MD.CLOCK.length - 1, 0),
      upgrades,
      clearedOnce: list(saved.clearedOnce, id => roomIds.has(id)),
      floorsDone: list(saved.floorsDone, floor),
      stairsFound: list(saved.stairsFound, floor),
      lore: list(saved.lore, id => noteIds.has(id)),
      maxFloor: int(saved.maxFloor, 0, 2, 0),
      maidTools: bool(saved.maidTools, bool(saved.maidFreed, false)), // maidFreed: nombre anterior a la spec 003
      refund: Math.min(MAX, int(saved.refund, 0, MAX, 0) + back),
      won: bool(saved.won, false),
      escape: sanitizeEscape(saved.escape),
      escapeRun: sanitizeEscapeRun(saved.escapeRun),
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

  // Resumen para listar partidas sin abrirlas (piso empieza en 1, tiempo en segundos)
  function summary(meta) {
    const m = sanitizeMeta(meta && typeof meta === 'object' ? meta : {});
    return {
      floor: m.maxFloor + 1,
      rooms: m.clearedOnce.length,
      roomsTotal: MD.ROOMS.length,
      playTime: Math.round(m.stats.playTime),
      loops: m.stats.loops,
      won: m.won,
    };
  }

  MD.freshMeta = freshMeta;
  MD.sanitizeMeta = sanitizeMeta;
  MD.escapeUnlocked = escapeUnlocked;
  MD.summary = summary;
})();
