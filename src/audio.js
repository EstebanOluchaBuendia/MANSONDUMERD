'use strict';
// Motor chiptune: pulsos (12,5 / 25 / 50 %), triángulo y ruido LFSR. Sin librerías.
(() => {
  let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  const waves = {};
  let muted = false;
  let wanted = null;   // canción pedida antes de poder sonar
  let song = null, step = 0, nextT = 0, tempo = 1;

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
      if (ac.state === 'suspended') ac.resume().catch(() => {});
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
    musicBus.gain.value = 0.55;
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
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxBus);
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
    thunder: t => noise(t, 1.8, 0.2, { type: 'lowpass', freq: 300, rate: 0.3 }),
  };

  function sfx(name, ...args) {
    if (!ac || muted || !SFX[name]) return;
    SFX[name](ac.currentTime + 0.005, ...args);
  }

  // ---- Música ----
  // Cada token es un paso (corchea): nota, acorde "A3+C4+E4", "=" alarga la nota anterior, "-" silencio.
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
  };
  for (const s of Object.values(SONGS)) {
    for (const v of s.voices) {
      v.events = [];
      let last = null;
      for (const tok of v.seq.trim().split(/\s+/)) {
        if (tok === '-') { v.events.push(null); last = null; }
        else if (tok === '=') { v.events.push(null); if (last) last.len++; }
        else { last = { freqs: tok.split('+').map(freq), len: 1 }; v.events.push(last); }
      }
    }
  }

  function music(name) {
    if (!ac) { wanted = name; return; }
    if (!name) { song = null; return; }
    if (song && song.name === name) return;
    song = { name, ...SONGS[name] };
    step = 0;
    nextT = ac.currentTime + 0.06;
  }

  function update() {
    if (!ac || !song || muted) return;
    const stepDur = 60 / (song.bpm * tempo) / song.spb;
    if (nextT < ac.currentTime - 0.25) nextT = ac.currentTime + 0.02;
    while (nextT < ac.currentTime + 0.2) {
      for (const v of song.voices) {
        const ev = v.events[step % v.events.length];
        if (ev) for (const f of ev.freqs) tone(v.wave, f, nextT, ev.len * stepDur * 0.92, v.vol, { hold: 0.6, bus: musicBus });
      }
      nextT += stepDur;
      step++;
    }
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.value = muted ? 0 : 0.55;
  }

  MD.audio = { init, sfx, music, update, setMuted, tempo: v => { tempo = v; } };
})();
