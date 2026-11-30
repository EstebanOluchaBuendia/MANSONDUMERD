// Comprobaciones de arte y audio (F5):
//  - Ningún color fuera de la paleta de 32 (MD.PAL): ni hexadecimales sueltos en src/ ni P.xxx inexistentes.
//  - Todas las pistas de música se analizan bien y sus voces duran lo mismo (si no, se desincronizan).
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
for (const file of fs.readdirSync(src).filter(f => f.endsWith('.js'))) {
  const code = fs.readFileSync(path.join(src, file), 'utf8');
  if (file !== 'core.js') {
    for (const m of code.matchAll(/#[0-9a-fA-F]{6}\b/g)) err(`${file}: color fuera de la paleta ${m[0]}`);
  }
  for (const m of code.matchAll(/\bP\.([a-zA-Z0-9]+)/g)) {
    if (!(m[1] in MD.PAL)) err(`${file}: P.${m[1]} no existe en la paleta`);
  }
}
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
for (const m of css.matchAll(/#([0-9a-fA-F]{6})/g)) {
  if (!palette.has(`#${m[1].toLowerCase()}`)) err(`styles.css: color fuera de la paleta #${m[1]}`);
}

// ---- Música ----
const audio = fs.readFileSync(path.join(src, 'audio.js'), 'utf8');
const songs = {};
for (const m of audio.matchAll(/\n\s{4}(\w+): \{ bpm: (\d+), spb: (\d+), voices: \[([\s\S]*?)\n\s{4}\] \}/g)) {
  songs[m[1]] = [...m[4].matchAll(/wave: '(\w+)'[^}]*seq: '([^']*)'/g)].map(v => ({ wave: v[1], tokens: v[2].trim().split(/\s+/) }));
}
const NOTE = /^([A-G][#b]?\d)(\+[A-G][#b]?\d)*$/;
for (const [name, voices] of Object.entries(songs)) {
  const lengths = voices.map(v => v.tokens.length);
  if (new Set(lengths).size !== 1) err(`música "${name}": las voces no duran lo mismo (${lengths.join(', ')} pasos)`);
  voices.forEach((v, i) => v.tokens.forEach((tok, k) => {
    const ok = v.wave === 'noise' ? /^[-xXK]$/.test(tok) : tok === '-' || tok === '=' || NOTE.test(tok);
    if (!ok) err(`música "${name}" voz ${i + 1}, paso ${k + 1}: token "${tok}" no válido`);
  }));
}
const used = ['vals', 'ragtime', 'nocturno', 'engranajes', 'tejedora', 'amanecer'];
for (const name of used) if (!songs[name]) err(`falta la pista "${name}"`);

if (errors.length) {
  console.log(`${errors.length} problema(s):`);
  errors.forEach(e => console.log('  -', e));
  process.exitCode = 1;
} else {
  console.log(`OK: paleta de ${palette.size} colores respetada en src/ y styles.css; ${Object.keys(songs).length} pistas válidas (${Object.entries(songs).map(([n, v]) => `${n} ${v[0].tokens.length} pasos`).join(', ')}).`);
}
