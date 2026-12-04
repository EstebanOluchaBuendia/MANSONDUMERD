'use strict';
// Motor chiptune: pulsos (12,5 / 25 / 50 %), triángulo y ruido LFSR. Sin librerías.
(() => {
  let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  const waves = {};
  let muted = false;
  let hiddenNow = false;
  let musicOn = true;
  let wanted = null;   // canción pedida antes de poder sonar
  let song = null, step = 0, nextT = 0, tempo = 1;
  let songBus = null;  // ganancia propia de la canción que suena: al cambiar se funde y se desconecta

  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(name) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(name);
    if (!m) return 0;
    const semis = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (12 * (Number(m[3]) + 1) + semis - 69) / 12);
  }
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  function init() {
    if (ac) {
      // 'suspended' (sin gesto todavía) o 'interrupted' (iOS tras una llamada o al bloquear)
      if (ac.state !== 'running' && ac.state !== 'closed' && !hiddenNow) ac.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ac = new Ctx();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ac.destination);
    sfxBus = ac.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(master);
    musicBus = ac.createGain();
    musicBus.gain.value = musicOn ? 0.55 : 0;
    musicBus.connect(master);
    for (const [name, duty] of [['p12', 0.125], ['p25', 0.25], ['p50', 0.5]]) {
      const n = 40, real = new Float32Array(n), imag = new Float32Array(n);
      for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      waves[name] = ac.createPeriodicWave(real, imag);
    }
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lfsr = 1;
    for (let i = 0; i < data.length; i++) {
      const bit = (lfsr ^ (lfsr >> 1)) & 1;
      lfsr = (lfsr >> 1) | (bit << 14);
      data[i] = lfsr & 1 ? 0.8 : -0.8;
    }
    if (wanted) { const w = wanted; wanted = null; music(w); }
  }

  function tone(wave, f, t, dur, vol, opts = {}) {
    if (!ac || !f) return;
    const o = ac.createOscillator();
    const g = ac.createGain();
    if (wave === 'tri') o.type = 'triangle';
    else o.setPeriodicWave(waves[wave] || waves.p50);
    o.frequency.setValueAtTime(f, t);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    if (opts.hold) g.gain.setValueAtTime(vol, t + dur * opts.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(opts.bus || sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noise(t, dur, vol, opts = {}) {
    if (!ac) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = opts.rate || 1;
    const filter = ac.createBiquadFilter();
    filter.type = opts.type || 'bandpass';
    filter.frequency.value = opts.freq || 2000;
    filter.Q.value = opts.q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003); // ataque corto: sin clics
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(opts.bus || sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  const CLEAN_BASE = { polvo: 76, barro: 72, cera: 79, hollin: 69 };
  const SFX = {
    move: t => tone('p25', 660, t, 0.05, 0.05),
    select: t => { tone('p50', 523, t, 0.06, 0.07); tone('p50', 784, t + 0.06, 0.08, 0.07); },
    deny: t => tone('p25', 150, t, 0.18, 0.08, { slide: 90 }),
    buy: t => [523, 659, 784, 1047].forEach((f, i) => tone('p25', f, t + i * 0.05, 0.09, 0.07)),
    scrub: t => noise(t, 0.07, 0.05, { freq: 1800 + Math.random() * 900, q: 2 }),
    clean: (t, type, streak) => {
      const m = (CLEAN_BASE[type] || 74) + Math.min(streak, 24) * 0.5;
      tone('p25', midi(m), t, 0.05, 0.05);
      tone('p25', midi(m + 7), t + 0.04, 0.07, 0.05);
    },
    complete: t => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('p50', f, t + i * 0.07, 0.12, 0.07)),
    door: t => { noise(t, 0.12, 0.05, { freq: 400 }); tone('tri', 180, t, 0.14, 0.1, { slide: 110 }); },
    gear: t => [1319, 1568, 2093, 2637].forEach((f, i) => tone('p12', f, t + i * 0.06, 0.12, 0.05)),
    bell: t => { tone('tri', 196, t, 1.6, 0.18); tone('p50', 392, t, 0.9, 0.05); tone('p25', 588, t, 0.5, 0.03); },
    tick: t => noise(t, 0.03, 0.09, { freq: 5000, q: 4 }),
    rumble: t => { noise(t, 1.4, 0.16, { type: 'lowpass', freq: 220, rate: 0.25 }); tone('tri', 55, t, 1.2, 0.16, { slide: 40 }); },
    coin: t => { tone('p25', 988, t, 0.04, 0.05); tone('p25', 1319, t + 0.04, 0.07, 0.05); },
    type: t => tone('p12', 880 + Math.random() * 80, t, 0.025, 0.025),
    streakBreak: t => tone('p25', 440, t, 0.2, 0.05, { slide: 180 }),
    paper: t => { noise(t, 0.15, 0.06, { freq: 3500, q: 0.8 }); tone('p12', 1568, t + 0.1, 0.2, 0.04); },
    dash: t => { noise(t, 0.16, 0.08, { type: 'highpass', freq: 1500 }); tone('p25', 330, t, 0.12, 0.04, { slide: 990 }); },
    hit: t => { noise(t, 0.05, 0.06, { freq: 900, q: 2 }); tone('p25', 220, t, 0.05, 0.04, { slide: 160 }); },
    squish: t => { noise(t, 0.18, 0.08, { type: 'lowpass', freq: 600 }); tone('tri', 160, t, 0.15, 0.1, { slide: 60 }); },
    bite: t => { tone('p50', 330, t, 0.12, 0.07, { slide: 110 }); noise(t, 0.1, 0.07, { freq: 2500, q: 1.5 }); },
    spider: t => tone('p12', 1400, t, 0.08, 0.03, { slide: 2200 }),
    spawn: t => noise(t, 0.25, 0.06, { type: 'lowpass', freq: 400, rate: 0.5 }),
    roar: t => { tone('p50', 110, t, 0.6, 0.08, { slide: 70 }); tone('p25', 117, t, 0.6, 0.05, { slide: 66 }); noise(t, 0.6, 0.1, { type: 'lowpass', freq: 500, rate: 0.4 }); },
    web: t => { noise(t, 0.12, 0.05, { type: 'highpass', freq: 3000 }); tone('p12', 900, t, 0.1, 0.03, { slide: 600 }); },
    fanfare: t => [440, 554, 659, 880, 1109, 1319].forEach((f2, i) => tone('p50', f2, t + i * 0.12, 0.5, 0.06, { hold: 0.5 })),
    thunder: t => noise(t, 1.8, 0.2, { type: 'lowpass', freq: 300, rate: 0.3 }),
    // La última hebra (spec 004)
    note: (t, i = 0) => { const m = [60, 62, 64, 65, 67, 69, 71][i % 7]; tone('tri', midi(m), t, 0.5, 0.12); tone('p25', midi(m + 12), t, 0.25, 0.03); },
    unlock: t => { noise(t, 0.06, 0.06, { freq: 3000, q: 3 }); tone('p25', 784, t + 0.05, 0.08, 0.05); tone('p25', 1175, t + 0.12, 0.1, 0.05); },
    scratch: t => { for (let k = 0; k < 4; k++) noise(t + k * 0.08, 0.05, 0.03, { freq: 2400 + k * 350, q: 3 }); },
    clockStart: t => { tone('tri', 196, t, 1.4, 0.15); tone('p50', 392, t, 0.7, 0.04); [0.6, 1.1, 1.6, 2.1].forEach(d => noise(t + d, 0.03, 0.09, { freq: 5000, q: 4 })); },
  };

  function sfx(name, ...args) {
    // Con el audio parado no se programan sonidos: al reanudar sonarían todos de golpe
    if (!ac || muted || !SFX[name] || ac.state !== 'running') return;
    SFX[name](ac.currentTime + 0.005, ...args);
  }

  // ---- Música ----
  // Cada token es un paso (corchea): nota, acorde "A3+C4+E4", "=" alarga la nota anterior, "-" silencio.
  // En la voz de ruido (wave 'noise'): x = charles, X = caja, K = bombo.
  const SONGS = {
    vals: { bpm: 100, spb: 2, voices: [
      { wave: 'p50', vol: 0.05, seq: 'E5 = = = C5 = F5 = = = D5 = G#4 = B4 = E5 = A4 = = = = - A4 = C5 = F5 = F5 = E5 = D5 = B4 = G#4 = B4 = A4 = = = = -' },
      { wave: 'tri', vol: 0.12, seq: 'A3 = - - - - D3 = - - - - E3 = - - - - A3 = - - - - F3 = - - - - D3 = - - - - E3 = - - - - A3 = - - - -' },
      { wave: 'p25', vol: 0.022, seq: '- - A3+C4+E4 - A3+C4+E4 - - - A3+D4+F4 - A3+D4+F4 - - - G#3+B3+E4 - G#3+B3+E4 - - - A3+C4+E4 - A3+C4+E4 - - - A3+C4+F4 - A3+C4+F4 - - - A3+D4+F4 - A3+D4+F4 - - - G#3+B3+D4 - G#3+B3+D4 - - - A3+C4+E4 - A3+C4+E4 -' },
    ] },
    ragtime: { bpm: 132, spb: 2, voices: [
      { wave: 'p25', vol: 0.045, seq: 'E5 G5 C6 - G5 E5 C5 - F5 A5 C6 - A5 F5 C5 - D5 G5 B5 - G5 D5 B4 - C5 E5 G5 = E5 - C5 - C5 E5 A5 - E5 C5 A4 - D5 F5 A5 - F5 D5 A4 - B4 D5 G5 - F5 D5 B4 - C5 = - - G4 = - -' },
      { wave: 'tri', vol: 0.13, seq: 'C3 - G3 - C3 - G3 - F3 - C4 - F3 - C4 - G3 - D4 - G3 - D4 - C3 - G3 - E3 - G3 - A3 - E4 - A3 - E4 - D3 - A3 - D3 - A3 - G3 - D4 - G3 - B3 - C3 - G3 - C3 - - -' },
    ] },
    // Piso 2: tenso, bajo insistente
    nocturno: { bpm: 140, spb: 2, voices: [
      { wave: 'p50', vol: 0.04, seq: 'E5 = = - D#5 E5 - - C5 = = - B4 C5 - - D5 = F5 = A5 - G#5 - B4 = = = G#4 = = - E5 = = - D#5 E5 - A5 G5 = F5 = E5 = C5 - D5 = C5 = B4 = G#4 - A4 = = = = - - -' },
      { wave: 'tri', vol: 0.13, seq: 'A2 - A3 - E3 - A3 - F2 - F3 - C3 - F3 - D3 - D4 - A3 - D4 - E2 - E3 - B2 - G#3 - A2 - A3 - E3 - A3 - F2 - F3 - C3 - F3 - E2 - E3 - B2 - G#3 - A2 - A3 - E3 - A3 -' },
      { wave: 'noise', vol: 1, seq: 'K - x - X - x - K - x - X - x - K - x - X - x - K - x - X - x x K - x - X - x - K - x - X - x - K - x - X - x - K - x - X X X X' },
    ] },
    // Ático: tic-tac de engranajes
    engranajes: { bpm: 160, spb: 2, voices: [
      { wave: 'p25', vol: 0.035, seq: 'D5 F5 A5 F5 D5 F5 A5 F5 C5 E5 G5 E5 C5 E5 G5 E5 Bb4 D5 F5 D5 Bb4 D5 F5 D5 A4 C#5 E5 C#5 A4 C#5 E5 G5 D5 F5 A5 F5 D5 F5 A5 F5 Bb4 D5 G5 D5 Bb4 D5 G5 D5 A4 C#5 E5 A5 G5 E5 C#5 A4 D5 = = = - - - -' },
      { wave: 'tri', vol: 0.13, seq: 'D3 - D3 - A2 - D3 - C3 - C3 - G2 - C3 - Bb2 - Bb2 - F3 - Bb2 - A2 - A2 - E3 - A2 - D3 - D3 - A2 - D3 - G2 - G2 - D3 - G2 - A2 - A2 - E3 - C#3 - D3 - - - D3 - - -' },
      { wave: 'noise', vol: 1, seq: 'x - x - x - x X x - x - x - x X x - x - x - x X x - x - x - x X x - x - x - x X x - x - x - x X x - x - x - x X K - - - K - - -' },
    ] },
    // La Tejedora
    tejedora: { bpm: 172, spb: 2, voices: [
      { wave: 'p25', vol: 0.045, seq: 'E5 - G5 - F#5 - E5 - D5 - E5 - B4 - - - C5 - E5 - D5 - C5 - B4 - D#5 - F#5 - B5 - E5 - G5 - B5 - A5 - G5 - F#5 - E5 - D5 - C5 - E5 - G5 - B5 - A5 - F#5 - D#5 - B4 -' },
      { wave: 'tri', vol: 0.14, seq: 'E2 E2 E3 E2 E2 E2 D3 E2 C3 C3 C4 C3 D3 D3 D4 D3 A2 A2 A3 A2 B2 B2 B3 B2 E2 E2 E3 E2 E2 E2 D3 E2 C3 C3 C4 C3 D3 D3 D4 D3 A2 A2 A3 A2 B2 B2 B3 D#3 E2 E2 E3 E2 E2 E2 D3 E2 B2 B2 B3 B2 B2 B2 D#3 F#3' },
      { wave: 'noise', vol: 1, seq: 'K x X x K x X x K x X x K x X x K x X x K x X x K x X x K K X X K x X x K x X x K x X x K x X x K x X x K x X x K x X x K K X X' },
    ] },
    // Final: el vals de medianoche, por fin en mayor
    amanecer: { bpm: 88, spb: 2, voices: [
      { wave: 'p50', vol: 0.05, seq: 'C#5 = = = A4 = D5 = = = B4 = E5 = C#5 = A4 = B4 = = = = - C#5 = E5 = A5 = F#5 = E5 = D5 = C#5 = B4 = E5 = A4 = = = = -' },
      { wave: 'tri', vol: 0.12, seq: 'A3 = - - - - D3 = - - - - A3 = - - - - E3 = - - - - A3 = - - - - D3 = - - - - E3 = - - - - A3 = - - - -' },
      { wave: 'p25', vol: 0.022, seq: '- - A3+C#4+E4 - A3+C#4+E4 - - - A3+D4+F#4 - A3+D4+F#4 - - - A3+C#4+E4 - A3+C#4+E4 - - - G#3+B3+E4 - G#3+B3+E4 - - - A3+C#4+E4 - A3+C#4+E4 - - - A3+D4+F#4 - A3+D4+F#4 - - - G#3+B3+E4 - G#3+B3+E4 - - - A3+C#4+E4 - A3+C#4+E4 -' },
    ] },
  };
  for (const s of Object.values(SONGS)) {
    for (const v of s.voices) {
      v.events = [];
      let last = null;
      for (const tok of v.seq.trim().split(/\s+/)) {
        if (v.wave === 'noise') { v.events.push(tok === '-' ? null : { perc: tok, len: 1 }); continue; }
        if (tok === '-') { v.events.push(null); last = null; }
        else if (tok === '=') { v.events.push(null); if (last) last.len++; }
        else { last = { freqs: tok.split('+').map(freq), len: 1 }; v.events.push(last); }
      }
    }
  }

  function music(name) {
    if (name && !SONGS[name]) return; // nombre desconocido: mejor silencio que un error en cada fotograma
    if (!ac) { wanted = name; return; }
    if (song && name && song.name === name) return;
    tempo = 1; // cada canción empieza a su velocidad (la fiebre la acelera desde play.js)
    // La canción anterior se funde en 60 ms: sus notas ya programadas no se solapan con la nueva
    if (songBus) {
      const old = songBus;
      old.gain.setTargetAtTime(0, ac.currentTime, 0.02);
      setTimeout(() => old.disconnect(), 400);
      songBus = null;
    }
    if (!name) { song = null; return; }
    songBus = ac.createGain();
    songBus.connect(musicBus);
    song = { name, ...SONGS[name] };
    step = 0;
    nextT = ac.currentTime + 0.06;
  }

  function update() {
    if (!ac || !song || muted || !musicOn || ac.state !== 'running') return;
    const stepDur = 60 / (song.bpm * tempo) / song.spb;
    // Tras un tirón o una pausa, se retoma desde ahora (si no, se amontonan notas en el pasado)
    if (nextT < ac.currentTime) nextT = ac.currentTime + 0.02;
    while (nextT < ac.currentTime + 0.2) {
      for (const v of song.voices) {
        const ev = v.events[step % v.events.length];
        if (ev && ev.perc) perc(ev.perc, nextT);
        else if (ev) for (const f of ev.freqs) tone(v.wave, f, nextT, ev.len * stepDur * 0.92, v.vol, { hold: 0.6, bus: songBus });
      }
      nextT += stepDur;
      step++;
    }
  }

  function perc(kind, t) {
    if (kind === 'x') noise(t, 0.03, 0.025, { freq: 7000, q: 3, bus: songBus });
    else if (kind === 'X') noise(t, 0.08, 0.05, { freq: 1800, q: 0.8, bus: songBus });
    else if (kind === 'K') tone('tri', 120, t, 0.1, 0.16, { slide: 45, bus: songBus });
  }

  function setMusicOn(on) {
    musicOn = on;
    if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ac.currentTime, 0.03);
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ac.currentTime, 0.03);
  }

  // Pestaña oculta: el audio se para del todo (ahorra batería y no suena nada en segundo plano)
  function setHidden(hidden) {
    hiddenNow = hidden;
    if (!ac) return;
    if (hidden && ac.state === 'running') ac.suspend().catch(() => {});
    else if (!hidden && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
  }

  MD.audio = {
    init, sfx, music, update, setMuted, setMusicOn, setHidden,
    tempo: v => { tempo = v; },
    running: () => Boolean(ac && ac.state === 'running'),
    songs: () => Object.keys(SONGS),
  };
})();
