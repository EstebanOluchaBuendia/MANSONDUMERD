'use strict';
// Motor de «La última hebra» (spec 004): estado y reglas del escape room, sin dibujo.
// No usa DOM, Date ni Math.random: la semilla y el tiempo entran desde fuera. Ninguna función lanza.
//   const E = MD.makeEscape({ seed, data: MD.ESCAPE, saved })
(() => {
  const HINT_PENALTY = 120;  // segundos que suma cada ayuda del cuaderno
  const MAX_ITEMS = 8;
  const LOG_MAX = 60;
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const strList = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);

  // ---- Códigos del intento ----
  // Semilla con mezcla: semillas consecutivas no dan códigos parecidos
  function seeded(seed) {
    let s = (Number(seed) >>> 0) ^ 0x9e3779b9;
    s = Math.imul(s ^ (s >>> 16), 0x85ebca6b) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
    const rnd = MD.rng((s ^ (s >>> 16)) >>> 0 || 1);
    for (let i = 0; i < 7; i++) rnd();
    return rnd;
  }

  function makeCode(spec, rnd) {
    const pick = n => Math.floor(rnd() * n);
    if (spec.kind === 'fixed') return String(spec.value);
    if (spec.kind === 'digits') {
      for (;;) {
        const d = Array.from({ length: spec.len }, () => pick(10));
        if (d.every(x => x === d[0])) continue; // ni 0000 ni cuatro iguales
        return d.join('');
      }
    }
    if (spec.kind === 'time') return `${1 + pick(12)}:${String(pick(12) * 5).padStart(2, '0')}`;
    if (spec.kind === 'order') return MD.shuffle(spec.of.slice(), rnd).slice(0, spec.len);
    if (spec.kind === 'notes') {
      const out = [];
      while (out.length < spec.len) {
        const n = spec.of[pick(spec.of.length)];
        const k = out.length;
        if (k >= 2 && out[k - 1] === n && out[k - 2] === n) continue; // nunca tres iguales seguidas
        out.push(n);
      }
      return out;
    }
    return '';
  }

  function makeCodes(data, seed) {
    const rnd = seeded(seed);
    const codes = {};
    for (const [id, spec] of Object.entries(data.codes || {})) codes[id] = makeCode(spec, rnd);
    return codes;
  }

  // Texto de un código para las pistas: 4 cifras juntas, listas con comas, notas con guiones
  function formatCode(spec, value) {
    if (Array.isArray(value)) {
      if (spec && spec.kind === 'notes') return value.join('-');
      return value.length > 1 ? `${value.slice(0, -1).join(', ')} y ${value[value.length - 1]}` : value.join('');
    }
    return String(value);
  }

  // Plantillas: {estrellas} el código entero; {estrellas.2} su segundo elemento (cifra, nombre o nota)
  function fill(text, data, codes) {
    return String(text || '').replace(/\{([a-z_]+)(?:\.(\d+))?\}/g, (all, id, n) => {
      if (!(id in codes)) return all;
      const v = codes[id];
      if (n) { const list = Array.isArray(v) ? v : String(v).split(''); return list[Number(n) - 1] ?? all; }
      return formatCode(data.codes[id], v);
    });
  }

  const sameAnswer = (expected, value) => {
    if (Array.isArray(expected)) return Array.isArray(value) && value.length === expected.length && value.every((v, i) => v === expected[i]);
    return String(value).replace(/\s/g, '') === String(expected);
  };

  function makeEscape({ seed = 1, data = MD.ESCAPE, saved = null } = {}) {
    const objects = Object.fromEntries((data.objects || []).map(o => [o.id, o]));
    const objectives = data.objectives || [];

    const fresh = () => ({
      seed: Number(seed) >>> 0, room: data.start.room, x: null, y: null, t: 0,
      flags: new Set(), items: [...(data.start.items || [])], held: null,
      hints: {}, solved: new Set(), memories: new Set(), log: [], done: false,
    });

    // Restaura un intento guardado; si algo no cuadra, se empieza de cero (restored: false)
    function restore(s) {
      if (!isObj(s) || !Number.isFinite(s.seed) || typeof s.room !== 'string') return null;
      if (!(data.rooms || []).includes(s.room)) return null;
      const items = strList(s.items).filter(id => id in data.items);
      const st = {
        seed: s.seed >>> 0, room: s.room,
        x: Number.isFinite(s.x) ? s.x : null, y: Number.isFinite(s.y) ? s.y : null,
        t: Number.isFinite(s.t) && s.t >= 0 ? s.t : 0,
        flags: new Set(strList(s.flags)), items: [...new Set(items)].slice(0, MAX_ITEMS),
        held: typeof s.held === 'string' && items.includes(s.held) ? s.held : null,
        hints: {}, solved: new Set(strList(s.solved).filter(id => id in objects)),
        memories: new Set(strList(s.memories).filter(id => id in (data.memories || {}))),
        log: strList(s.log).slice(-LOG_MAX), done: s.done === true,
      };
      if (isObj(s.hints)) for (const [k, v] of Object.entries(s.hints)) if (objectives.some(o => o.id === k) && Number.isInteger(v)) st.hints[k] = Math.max(0, Math.min(3, v));
      return st;
    }

    let restored = false;
    let state = saved ? restore(saved) : null;
    if (state) { restored = true; seed = state.seed; } else state = fresh();
    const codes = makeCodes(data, state.seed);
    const say = text => fill(text, data, codes);
    const note = entry => { state.log.push(entry); if (state.log.length > LOG_MAX) state.log.shift(); };

    const has = id => state.items.includes(id);
    const flagsOk = list => (list || []).every(f => state.flags.has(f));
    const needsOk = o => {
      const n = o.needs || {};
      return (n.items || []).every(has) && flagsOk(n.flags);
    };
    const visible = o => !(o.kind === 'take' && state.solved.has(o.id)) && flagsOk(o.show) && !(o.hideWhen && state.flags.has(o.hideWhen));

    function addItem(id) {
      if (!has(id)) state.items.push(id);
      state.flags.add(`item:${id}`);
    }
    function removeItem(id) {
      state.items = state.items.filter(x => x !== id);
      if (state.held === id) state.held = null;
    }

    // Aplica la recompensa de un objeto (una sola vez)
    function reward(o) {
      const g = o.gives || {};
      const gained = [];
      for (const id of o.consumes || []) removeItem(id);
      for (const id of g.items || []) { addItem(id); gained.push(id); }
      for (const f of g.flags || []) state.flags.add(f);
      if (g.clue) state.flags.add(`clue:${g.clue}`);
      let memory = null;
      if (g.memory && !state.memories.has(g.memory)) { state.memories.add(g.memory); memory = g.memory; }
      state.solved.add(o.id);
      note(o.id);
      return { gained, memory };
    }

    function interact(id) {
      const o = objects[id];
      if (!o || state.done) return { say: '' };
      if (!visible(o)) return { say: '' };
      if (state.solved.has(o.id) && o.kind !== 'take') return { say: say(o.after || o.text) };
      const held = state.held;
      const wants = (o.needs && o.needs.items) || [];
      // Con algo en la mano: si este objeto pide objetos y no es ese, no sirve. Si no pide nada, se examina igual.
      if (held && (wants.length || o.kind === 'use') && !wants.includes(held)) return { say: say(data.text.wrong), wrong: true };
      if (o.kind === 'examine' || o.kind === 'take') {
        if (!needsOk(o)) return { say: say(o.locked || o.text) };
        const r = reward(o);
        return { say: say(o.text), ...r };
      }
      if (o.kind === 'use') {
        if (!needsOk(o)) return { say: say(o.locked || data.text.missing) };
        const r = reward(o);
        return { say: say(o.text), used: wants, ...r };
      }
      if (o.kind === 'lock' || o.kind === 'sequence') {
        if (!needsOk(o)) return { say: say(o.locked || data.text.missing) };
        const spec = data.codes[o.code];
        return { say: say(o.prompt || o.text), open: o.kind, code: o.code, spec, options: spec.of ? spec.of.slice() : null };
      }
      if (o.kind === 'exit') {
        for (const [flag, text] of Object.entries(o.blocked || {})) if (!state.flags.has(flag)) return { say: say(text) };
        if (!needsOk(o)) return { say: say(o.locked || data.text.missing) };
        reward(o);
        state.done = true;
        return { say: say(o.text), done: true };
      }
      return { say: say(o.text) };
    }

    function answer(id, value) {
      const o = objects[id];
      if (!o || (o.kind !== 'lock' && o.kind !== 'sequence') || state.solved.has(id) || !needsOk(o)) return { ok: false, say: '' };
      if (!sameAnswer(codes[o.code], value)) { note(`${id}:mal`); return { ok: false, say: say(o.wrong || data.text.badCode) }; }
      const r = reward(o);
      return { ok: true, say: say(o.text), ...r };
    }

    // ¿El prefijo de una secuencia va bien? (para reiniciar al primer error)
    function prefixOk(id, list) {
      const o = objects[id];
      const exp = o && codes[o.code];
      return Array.isArray(exp) && Array.isArray(list) && list.every((v, i) => v === exp[i]);
    }

    const doorKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const DOORS = Object.fromEntries((data.doors || []).map(d => [doorKey(d.a, d.b), d]));
    const THREAD = data.threads || {};

    function door(from, to) {
      const d = DOORS[doorKey(from, to)];
      if (!d) return { open: true };
      const cut = `hilo:${doorKey(from, to)}`;
      if (state.flags.has(cut)) return { open: true };
      const th = THREAD[d.thread] || {};
      if (th.never) return { open: false, say: say(th.say) };
      if (th.flag && state.flags.has(th.flag)) { state.flags.add(cut); return { open: true, cut: true, say: say(th.cut) }; }
      const tool = (th.tools || []).find(has);
      if (tool) {
        if (th.consumes) removeItem(tool);
        state.flags.add(cut);
        note(`hilo:${d.a}-${d.b}`);
        return { open: true, cut: true, thread: d.thread, say: say(th.cut) };
      }
      return { open: false, thread: d.thread, say: say(th.say) };
    }
    // Para dibujar: qué hilo tiene una puerta ahora mismo (null si no tiene o ya se cortó)
    function thread(from, to) {
      const d = DOORS[doorKey(from, to)];
      if (!d || state.flags.has(`hilo:${doorKey(from, to)}`)) return null;
      return d.thread;
    }

    function passage(room, kind) {
      const p = (data.passages || {})[`${room}:${kind}`];
      if (!p) return { open: true };
      if (p.never) return { open: false, say: say(p.say) };
      return flagsOk(p.flags) ? { open: true } : { open: false, say: say(p.say) };
    }

    // Objetivo actual: el primero de la lista que aún no se ha cumplido
    function objective() {
      const o = objectives.find(x => !flagsOk(x.until));
      if (!o) return null;
      const n = state.hints[o.id] || 0;
      return { id: o.id, title: say(o.title), seen: o.hints.slice(0, n).map(say), left: o.hints.length - n };
    }
    function hint() {
      const o = objectives.find(x => !flagsOk(x.until));
      if (!o) return { say: '' };
      const n = state.hints[o.id] || 0;
      if (n >= o.hints.length) return { say: say(o.hints[o.hints.length - 1]), penalty: 0 };
      state.hints[o.id] = n + 1;
      note(`ayuda:${o.id}`);
      return { say: say(o.hints[n]), penalty: HINT_PENALTY, level: n + 1 };
    }
    const hintsUsed = () => Object.values(state.hints).reduce((a, b) => a + b, 0);

    function hold(id) {
      if (id == null || !has(id)) { state.held = null; return null; }
      state.held = state.held === id ? null : id;
      return state.held;
    }

    function snapshot() {
      return {
        seed: state.seed, room: state.room, x: state.x, y: state.y, t: Math.round(state.t * 10) / 10,
        flags: [...state.flags], items: state.items.slice(), held: state.held, hints: { ...state.hints },
        solved: [...state.solved], memories: [...state.memories], log: state.log.slice(-LOG_MAX), done: state.done,
      };
    }

    return {
      codes,
      restored,
      get state() { return state; },
      at: room => (data.objects || []).filter(o => o.room === room && visible(o)),
      visible: id => Boolean(objects[id] && visible(objects[id])),
      solved: id => state.solved.has(id),
      interact,
      answer,
      prefixOk,
      door,
      thread,
      passage,
      objective,
      hint,
      hintsUsed,
      hold,
      has,
      flag: f => state.flags.has(f),
      tick: dt => { if (!state.done && Number.isFinite(dt) && dt > 0) state.t += dt; },
      setPos: (room, x, y) => { if ((data.rooms || []).includes(room)) { state.room = room; state.x = x; state.y = y; } },
      score: () => state.t + hintsUsed() * HINT_PENALTY,
      fill: say,
      snapshot,
    };
  }

  MD.makeEscape = makeEscape;
  MD.escapeFormat = formatCode;
  MD.ESCAPE_LIMITS = { HINT_PENALTY, MAX_ITEMS };
})();
