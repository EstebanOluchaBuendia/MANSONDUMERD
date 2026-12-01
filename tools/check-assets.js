// Comprobaciones de arte y audio (F5):
//  - Ningún color fuera de la paleta de 32 (MD.PAL): ni hexadecimales sueltos en src/ (de 3, 4, 6 u 8 cifras),
//    ni rgb()/hsl(), ni colores con nombre, ni P.xxx inexistentes. En styles.css, paleta + alfa opcional.
//  - Todas las pistas de música se analizan bien y sus voces duran lo mismo (si no, se desincronizan).
//  - Las pistas que pide el juego existen.
// Uso: node tools/check-assets.js
'use strict';
const fs = require('fs');
const path = require('path');
global.window = global;
global.document = { getElementById: () => null };
const src = path.join(__dirname, '..', 'src');
require(path.join(src, 'core.js'));
const MD = global.MD;
const errors = [];
const err = m => errors.push(m);

// ---- Paleta ----
const palette = new Set(Object.values(MD.PAL).map(c => c.toLowerCase()));
if (palette.size !== 32) err(`la paleta debe tener 32 colores únicos y tiene ${palette.size}`);
const files = fs.readdirSync(src).filter(f => f.endsWith('.js'));
for (const file of files) {
  const code = fs.readFileSync(path.join(src, file), 'utf8');
  if (file !== 'core.js') {
    for (const m of code.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z])/g)) {
      // '#' también es pared en los mapas ASCII: solo cuenta si va entre comillas como color
      const before = code[m.index - 1], after = code[m.index + m[0].length];
      if (/['"`]/.test(before) && /['"`]/.test(after)) err(`${file}: color fuera de la paleta ${m[0]}`);
    }
    for (const m of code.matchAll(/\b(?:rgba?|hsla?)\(/g)) err(`${file}: color con ${m[0]}…) (usa MD.PAL)`);
    for (const m of code.matchAll(/(?:fillStyle|strokeStyle)\s*=\s*'([a-z]+)'/g)) err(`${file}: color con nombre "${m[1]}" (usa MD.PAL)`);
  }
  for (const m of code.matchAll(/\bP\.([a-zA-Z0-9]+)/g)) {
    if (!(m[1] in MD.PAL)) err(`${file}: P.${m[1]} no existe en la paleta`);
  }
}
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
for (const m of css.matchAll(/#([0-9a-fA-F]{3,8})\b/g)) {
  // 6 cifras de la paleta, más 2 de alfa como mucho (los controles táctiles son semitransparentes)
  const hex = m[1].slice(0, 6).toLowerCase();
  if (![6, 8].includes(m[1].length) || !palette.has(`#${hex}`)) err(`styles.css: color fuera de la paleta #${m[1]}`);
}
for (const m of css.matchAll(/\b(?:rgba?|hsla?)\(/g)) err(`styles.css: color con ${m[0]}…) (usa la paleta)`);

// ---- Música ----
const audio = fs.readFileSync(path.join(src, 'audio.js'), 'utf8');
const songs = {};
for (const m of audio.matchAll(/\n\s{4}(\w+): \{ bpm: (\d+), spb: (\d+), voices: \[([\s\S]*?)\n\s{4}\] \}/g)) {
  songs[m[1]] = [...m[4].matchAll(/wave: '(\w+)'[^}]*seq: '([^']*)'/g)].map(v => ({ wave: v[1], tokens: v[2].trim().split(/\s+/) }));
}
const NOTE = /^([A-G][#b]?\d)(\+[A-G][#b]?\d)*$/;
for (const [name, voices] of Object.entries(songs)) {
  if (!voices.length) err(`música "${name}": no se ha encontrado ninguna voz`);
  const lengths = voices.map(v => v.tokens.length);
  if (new Set(lengths).size > 1) err(`música "${name}": las voces no duran lo mismo (${lengths.join(', ')} pasos)`);
  voices.forEach((v, i) => v.tokens.forEach((tok, k) => {
    const ok = v.wave === 'noise' ? /^[-xXK]$/.test(tok) : tok === '-' || tok === '=' || NOTE.test(tok);
    if (!ok) err(`música "${name}" voz ${i + 1}, paso ${k + 1}: token "${tok}" no válido`);
  }));
}
// Todas las pistas definidas se han analizado (si cambia el formato, la expresión regular no se las salta en silencio)
require(path.join(src, 'audio.js'));
for (const name of MD.audio.songs()) if (!songs[name]) err(`la pista "${name}" no se ha podido analizar`);
// Las pistas que pide el juego existen: music('x') en cualquier archivo y la lista SONGS de play.js
const code = files.map(f => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
const used = new Set([...code.matchAll(/music\('(\w+)'\)/g)].map(m => m[1]));
const list = /const SONGS = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(src, 'play.js'), 'utf8'));
if (list) for (const m of list[1].matchAll(/'(\w+)'/g)) used.add(m[1]);
else err('play.js: no se encuentra la lista SONGS de música por piso');
for (const name of used) if (!songs[name]) err(`el juego pide la pista "${name}", que no existe`);

if (errors.length) {
  console.log(`${errors.length} problema(s):`);
  errors.forEach(e => console.log('  -', e));
  process.exitCode = 1;
} else {
  console.log(`OK: paleta de ${palette.size} colores respetada en src/ y styles.css; ${Object.keys(songs).length} pistas válidas (${Object.entries(songs).map(([n, v]) => `${n} ${v[0].tokens.length} pasos`).join(', ')}); el juego usa ${used.size}.`);
}
