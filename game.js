'use strict';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const TILE = 10;
const SAVE_KEY = 'mansondumerd-demo-v1';
const BASE_TIME = 120;
const OPEN_PERCENT = 90;
const MATERIALS = { dirt: { price: 1, work: 2.1 }, blood: { price: 4, work: 4.0 } };
const ROOMS = [
  { name: 'Vestíbulo', area: [90, 53, 22, 17], start: [200, 202], stains: 47, blood: 10,
    furniture: [[2, 3, 3, 2, 'sofa'], [17, 3, 3, 2, 'sofa'], [3, 12, 2, 2, 'plant'], [17, 12, 2, 2, 'plant']] },
  { name: 'Salón', area: [30, 43, 34, 19], start: [200, 218], stains: 95, blood: 25,
    furniture: [[2, 3, 4, 2, 'sofa'], [28, 3, 4, 2, 'sofa'], [14, 3, 6, 2, 'piano'], [4, 12, 3, 2, 'sofa'], [27, 12, 3, 2, 'sofa'], [10, 9, 3, 2, 'table'], [21, 9, 3, 2, 'table'], [2, 15, 2, 2, 'plant'], [30, 15, 2, 2, 'plant']] }
];
const UPGRADES = [
  { id: 'mop', name: 'Fregona ancha', cost: 12, text: 'Limpia hasta tres manchas cercanas a la vez.' },
  { id: 'chemical', name: 'Quitamanchas', cost: 17, text: 'Limpia la sangre un 75 % más rápido.' },
  { id: 'lamp', name: 'Lámpara de trabajo', cost: 20, text: 'Añade 30 segundos a cada nuevo turno.' },
  { id: 'robot', name: 'Robot fregador', cost: 42, text: 'Recoge mugre por su cuenta en la sala en la que estés.' }
];
const keys = new Set();
const directions = [[0,-1],[-1,0],[1,0],[0,1]];
let game = load();
let screen = game.phase === 'play' ? 'intro' : game.phase;
let audio;
let muted = false;
let lastFrame = 0;
let lastSave = 0;
let lastScrub = 0;
let drawTime = 0;
let moving = false;
let scrubbing = false;
let message = '';
let messageUntil = 0;
let robot = null;
let particles = [];

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function tilePoint(room, col, row) {
  return [room.area[0] + col * TILE + 5, room.area[1] + row * TILE + 5];
}

function obstacleBounds(room, feature) {
  const [col, row, width, height] = feature;
  return [room.area[0] + col * TILE, room.area[1] + row * TILE, width * TILE, height * TILE];
}

function passable(room, x, y) {
  const [left, top, cols, rows] = room.area;
  if (x < left + 4 || y < top + 4 || x > left + cols*TILE - 4 || y > top + rows*TILE - 4) return false;
  return room.furniture.every(feature => {
    const [a, b, w, h] = obstacleBounds(room, feature);
    return x < a - 3 || y < b - 3 || x > a+w+3 || y > b+h+3;
  });
}

function createStains(room, index) {
  const random = randomGenerator(84523 + index * 670);
  const candidates = [];
  for (let row = 1; row < room.area[3]-1; row++) {
    for (let col = 1; col < room.area[2]-1; col++) {
      const [x,y] = tilePoint(room,col,row);
      if (passable(room,x,y) && Math.hypot(x-room.start[0],y-room.start[1]) > 12) candidates.push({ x,y,col,row });
    }
  }
  for (let i = candidates.length-1; i > 0; i--) {
    const swap = Math.floor(random()*(i+1));
    [candidates[i],candidates[swap]] = [candidates[swap],candidates[i]];
  }
  return candidates.slice(0,room.stains).map((tile,id) => {
    const type = id < room.blood ? 'blood' : 'dirt';
    return { ...tile, id, type, remaining: MATERIALS[type].work };
  });
}

function freshGame() {
  return { day:1, time:BASE_TIME, phase:'play', room:0, x:ROOMS[0].start[0], y:ROOMS[0].start[1],
    facing:[0,-1], stains:ROOMS.map(createStains), upgrades:{}, money:0, haul:{dirt:0,blood:0},
    sold:{dirt:0,blood:0}, unlocked:false };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved?.version === 1 && saved.game?.stains?.length === ROOMS.length && ['play','shop','won'].includes(saved.game.phase)) return saved.game;
  } catch { /* A browser can disable storage. The game can still run. */ }
  return freshGame();
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({version:1,game}));
    ui['save-state'].textContent = 'Guardado automático';
  } catch {
    ui['save-state'].textContent = 'El navegador no permite guardar';
  }
}

function tone(frequency, end, duration = .12, volume = .12, wave = 'triangle') {
  if (muted || !audio || audio.state !== 'running') return;
  const now = audio.currentTime;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency,now);
  oscillator.frequency.exponentialRampToValueAtTime(end,now+duration);
  gain.gain.setValueAtTime(volume,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now+duration);
}

function enableAudio() {
  if (muted) return;
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) return;
  if (!audio) audio = new AudioEngine();
  audio.resume().catch(() => {});
}

function progress(index) {
  const stains = game.stains[index];
  return Math.floor(100*stains.filter(stain => stain.remaining === 0).length/stains.length);
}

function announce(text, seconds = 4) {
  message = text;
  messageUntil = drawTime + seconds;
}

function setText(element, text) {
  if (element.textContent !== String(text)) element.textContent = text;
}

function updateHud() {
  const seconds = Math.ceil(game.time);
  const percent = progress(game.room);
  setText(ui.day, `Día ${game.day}`);
  setText(ui.clock, `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`);
  ui.clock.classList.toggle('urgent',seconds <= 20);
  setText(ui.dirt,game.haul.dirt);
  setText(ui.blood,game.haul.blood);
  setText(ui.money,game.money);
  setText(ui['room-name'],ROOMS[game.room].name);
  setText(ui['progress-room'],ROOMS[game.room].name);
  setText(ui.percent,`${percent} %`);
  ui.meter.style.width = `${percent}%`;
  setText(ui.route,game.unlocked ? 'Salón abierto' : 'Salón cerrado · 90 % del vestíbulo');
  ui.route.classList.toggle('active',game.unlocked);
  setText(ui['room-hint'],game.room ? 'Entrada al vestíbulo al sur' : 'Puerta del salón al norte');
  const objective = game.room ? 'Limpia el salón al 100 %.' : (game.unlocked ? 'Cruza la puerta del fondo para entrar al salón.' : 'Limpia el 90 % del vestíbulo.');
  setText(ui.status,drawTime < messageUntil ? message : objective);
  ui['finish-day'].disabled = screen !== 'play';
  ui.pause.disabled = screen !== 'play';
}

function button(label, action, primary = false) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.classList.toggle('primary',primary);
  element.addEventListener('click',action);
  return element;
}

function paragraph(text, className = '') {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
}

function displayMenu(mode) {
  screen = mode;
  keys.clear();
  const content = ui['menu-content'];
  const actions = ui['menu-actions'];
  content.replaceChildren();
  actions.replaceChildren();

  if (mode === 'intro') {
    const started = game.day > 1 || game.time < BASE_TIME;
    setText(ui['menu-title'],started ? 'Continuar partida' : 'Primer turno');
    content.append(paragraph('Limpia la mansión antes de que termine el turno. Al cerrar, vende la mugre y la sangre y compra herramientas. El salón abre cuando limpias el 90 % del vestíbulo.'));
    actions.append(button(started ? 'Continuar' : 'Empezar turno',resume,true));
  } else if (mode === 'paused') {
    setText(ui['menu-title'],'En pausa');
    content.append(paragraph('El reloj está detenido.'));
    actions.append(button('Continuar',resume,true));
  } else if (mode === 'shop') {
    setText(ui['menu-title'],`Fin del día ${game.day}`);
    const summary = document.createElement('div');
    summary.className = 'summary';
    const {dirt,blood} = game.haul;
    summary.append(paragraph(`Mugre × ${dirt} · Sangre × ${blood} · Valor: ${haulValue()} monedas`));
    const wallet = paragraph(`Monedas: ${game.money}`);
    wallet.id = 'shop-wallet';
    summary.append(wallet);
    const grid = document.createElement('div');
    grid.className = 'shop-grid';
    for (const upgrade of UPGRADES) {
      const card = document.createElement('div');
      card.className = 'upgrade';
      const title = document.createElement('strong');
      title.textContent = upgrade.name;
      const buy = button(game.upgrades[upgrade.id] ? 'Comprado' : `${upgrade.cost} monedas`,() => purchase(upgrade));
      buy.disabled = Boolean(game.upgrades[upgrade.id]) || game.money < upgrade.cost;
      buy.setAttribute('aria-label',`${upgrade.name}: ${buy.textContent}`);
      card.append(title,paragraph(upgrade.text),buy);
      grid.append(card);
    }
    content.append(summary,grid);
    const sell = button(dirt+blood ? 'Vender todo' : 'Sin residuos para vender',() => { sellHaul(); displayMenu('shop'); },true);
    sell.disabled = dirt+blood === 0;
    actions.append(sell,button(dirt+blood ? 'Vender y empezar día' : 'Empezar día',nextDay));
  } else if (mode === 'won') {
    setText(ui['menu-title'],'El salón está impecable');
    content.append(paragraph(`Has descubierto el mosaico de la familia. Días trabajados: ${game.day}. Mugre recogida: ${game.sold.dirt}. Sangre recogida: ${game.sold.blood}.`));
    actions.append(button('Ver el salón',() => { ui.menu.close(); screen = 'won'; },true));
  }
  if (!ui.menu.open) ui.menu.showModal();
  const focus = actions.querySelector('button:enabled');
  if (focus) focus.focus();
  updateHud();
}

function resume() {
  enableAudio();
  keys.clear();
  screen = 'play';
  ui.menu.close();
  document.activeElement?.blur();
  updateHud();
}

function endDay() {
  if (screen !== 'play') return;
  game.phase = 'shop';
  save();
  tone(440,210,.43,.14);
  displayMenu('shop');
}

function haulValue() {
  return game.haul.dirt*MATERIALS.dirt.price + game.haul.blood*MATERIALS.blood.price;
}

function sellHaul() {
  if (haulValue() === 0) return;
  game.money += haulValue();
  game.sold.dirt += game.haul.dirt;
  game.sold.blood += game.haul.blood;
  game.haul = {dirt:0,blood:0};
  tone(620,950,.19,.15);
  save();
}

function purchase(upgrade) {
  if (screen !== 'shop' || game.upgrades[upgrade.id] || game.money < upgrade.cost) return;
  game.money -= upgrade.cost;
  game.upgrades[upgrade.id] = true;
  tone(400,730,.19,.13);
  save();
  displayMenu('shop');
}

function nextDay() {
  if (screen !== 'shop') return;
  sellHaul();
  game.day++;
  game.time = BASE_TIME + (game.upgrades.lamp ? 30 : 0);
  game.phase = 'play';
  save();
  resume();
}

function changeRoom(index) {
  game.room = index;
  const room = ROOMS[index];
  const [,top] = room.area;
  game.x = 200;
  game.y = index === 1 ? room.area[1] + room.area[3]*TILE - 14 : top + 15;
  robot = null;
  particles = [];
  tone(300,120,.22,.09);
  save();
}

function clean(stain, amount) {
  if (stain.remaining === 0) return;
  stain.remaining = Math.max(0,stain.remaining-amount);
  if (stain.remaining > 0) return;
  game.haul[stain.type]++;
  tone(stain.type === 'blood' ? 625 : 380,740,.11,.09);
  for (let i = 0; i < 8; i++) {
    particles.push({x:stain.x,y:stain.y,vx:(Math.random()-.5)*46,vy:-8-Math.random()*32,life:.35+Math.random()*.25,type:stain.type});
  }
  if (game.room === 0 && !game.unlocked && progress(0) >= OPEN_PERCENT) {
    game.unlocked = true;
    announce('¡Se ha abierto la puerta del salón!');
    tone(500,870,.36,.15);
    save();
  }
  if (game.room === 1 && progress(1) === 100) {
    game.phase = 'won';
    sellHaul();
    save();
    displayMenu('won');
  }
}

function robotRoute(room, from, goal) {
  const [, , cols, rows] = room.area;
  const index = (col,row) => row*cols+col;
  const startingTile = index(from.col,from.row);
  const destination = index(goal.col,goal.row);
  const parent = new Int16Array(cols*rows).fill(-1);
  parent[startingTile] = startingTile;
  const queue = [startingTile];
  for (let i=0; i<queue.length && parent[destination] < 0; i++) {
    const here = queue[i];
    for (const [dx,dy] of directions) {
      const col = (here%cols)+dx;
      const row = Math.floor(here/cols)+dy;
      if (col<0 || col>=cols || row<0 || row>=rows) continue;
      const next = index(col,row);
      if (parent[next] !== -1 || !passable(room,...tilePoint(room,col,row))) continue;
      parent[next] = here;
      queue.push(next);
    }
  }
  if (parent[destination] < 0) return null;
  const path = [];
  for (let node=destination; node!==startingTile; node=parent[node]) {
    const col = node%cols;
    const row = Math.floor(node/cols);
    const [x,y] = tilePoint(room,col,row);
    path.push({col,row,x,y});
  }
  return path.reverse();
}

function updateRobot(room, stains, delta) {
  if (!game.upgrades.robot) return;
  if (!robot) {
    const col = Math.floor(room.area[2]/2)-1;
    const row = room.area[3]-2;
    const [x,y] = tilePoint(room,col,row);
    robot = {col,row,x,y,path:[],target:null};
  }
  if (!robot.path.length && (!robot.target || robot.target.remaining === 0)) {
    const nearby = stains.filter(stain => stain.type === 'dirt' && stain.remaining > 0);
    nearby.sort((a,b) => Math.hypot(a.x-robot.x,a.y-robot.y) - Math.hypot(b.x-robot.x,b.y-robot.y));
    robot.target = null;
    for (const stain of nearby) {
      const path = robotRoute(room,robot,stain);
      if (!path) continue;
      robot.path = path;
      robot.target = stain;
      break;
    }
  }
  const next = robot.path[0];
  if (next) {
    const distance = Math.hypot(next.x-robot.x,next.y-robot.y);
    const step = delta*32;
    if (distance <= step) {
      Object.assign(robot,next);
      robot.path.shift();
    } else {
      robot.x += (next.x-robot.x)*step/distance;
      robot.y += (next.y-robot.y)*step/distance;
    }
  } else if (robot.target) clean(robot.target,delta*1.65);
}

function update(delta) {
  const room = ROOMS[game.room];
  const stains = game.stains[game.room];
  game.time = Math.max(0,game.time-delta);
  if (game.time === 0) { endDay(); return; }
  const dx = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const dy = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
  moving = dx !== 0 || dy !== 0;
  scrubbing = keys.has('Space');
  if (moving) {
    const length = Math.hypot(dx,dy);
    const speed = (scrubbing ? 43 : 74)*delta;
    const x = game.x + dx*speed/length;
    const y = game.y + dy*speed/length;
    if (passable(room,x,game.y)) game.x = x;
    if (passable(room,game.x,y)) game.y = y;
    game.facing = [dx/length,dy/length];
  }
  const onDoor = Math.abs(game.x-200) < 10;
  if (onDoor && game.room === 0 && game.unlocked && dy<0 && game.y < room.area[1]+10) { changeRoom(1); return; }
  if (onDoor && game.room === 1 && dy>0 && game.y > room.area[1]+room.area[3]*TILE-10) { changeRoom(0); return; }
  if (scrubbing) {
    const radius = game.upgrades.mop ? 17 : 11;
    const reachable = stains.filter(stain => stain.remaining > 0 && Math.hypot(stain.x-game.x,stain.y-game.y) <= radius && passable(room,(stain.x+game.x)/2,(stain.y+game.y)/2));
    reachable.sort((a,b) => Math.hypot(a.x-game.x,a.y-game.y)-Math.hypot(b.x-game.x,b.y-game.y));
    for (const stain of reachable.slice(0,game.upgrades.mop ? 3 : 1)) {
      clean(stain,delta*(game.upgrades.chemical && stain.type === 'blood' ? 1.75 : 1));
      if (screen !== 'play') return;
    }
    if (reachable.length && drawTime-lastScrub>.22) {
      tone(127,68,.07,.036,'sawtooth');
      lastScrub = drawTime;
    }
  }
  updateRobot(room,stains,delta);
}

function rect(x,y,w,h,color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x),Math.round(y),w,h);
}

function pattern(x,y,w,h,colors,seed) {
  const random = randomGenerator(seed);
  for (let i=0; i<Math.ceil(w*h/26); i++) {
    rect(x+Math.floor(random()*w),y+Math.floor(random()*h),1+Math.floor(random()*2),1,colors[i%colors.length]);
  }
}

function wall(left,top,width) {
  rect(left-8,top-29,width+16,33,'#211923');
  rect(left-7,top-27,width+14,24,'#382830');
  rect(left-7,top-27,width+14,2,'#785446');
  rect(left-7,top-24,width+14,1,'#543a3a');
  for (let x=left; x<left+width; x+=20) {
    rect(x,top-22,17,15,'#31242d');
    rect(x+1,top-21,15,13,'#423039');
    rect(x+4,top-19,8,9,'#3c2b35');
  }
  rect(left-7,top-7,width+14,2,'#735044');
  rect(left-7,top-5,width+14,5,'#49323a');
  rect(left-7,top-1,width+14,2,'#95694e');
}

function doorway(x,y,open) {
  rect(x-13,y-24,26,25,'#211921');
  rect(x-11,y-25,22,2,'#a77a58');
  rect(x-12,y-23,24,22,'#845744');
  rect(x-9,y-21,18,21,open ? '#1a1520' : '#4e2f2e');
  if (open) {
    rect(x-8,y-4,16,7,'#5b413c');
    rect(x-7,y,14,1,'#a07756');
  } else {
    rect(x-7,y-18,14,6,'#634037');
    rect(x-7,y-10,14,7,'#613932');
    rect(x+4,y-11,2,3,'#c5a05b');
  }
}

function windowSprite(x,y) {
  rect(x-10,y-8,20,19,'#1b141e');
  rect(x-8,y-7,16,18,'#936450');
  rect(x-6,y-5,12,14,'#473b53');
  rect(x-5,y-4,5,12,'#66617a');
  rect(x+1,y-4,4,12,'#52475f');
  rect(x-6,y+2,12,1,'#b08870');
  rect(x,y-5,1,14,'#ae8265');
  rect(x-10,y+9,20,2,'#9c6b53');
}

function candle(x,y) {
  const flicker = Math.sin(drawTime*7+x)>.3;
  rect(x-3,y+4,7,3,'#765343');
  rect(x-1,y,3,5,'#d7b98c');
  rect(x,y-(flicker ? 5 : 4),2,flicker ? 5 : 4,'#f3aa58');
  rect(x,y-2,1,2,'#fff2b2');
}

function floor(room) {
  const [left,top,cols,rows] = room.area;
  const width = cols*TILE;
  const height = rows*TILE;
  rect(left-12,top-9,width+24,height+20,'#120f16');
  rect(left-6,top,width+12,height+5,'#6b4a42');
  rect(left-4,top+1,width+8,height+1,'#34252b');
  const palette = game.room ? ['#65504f','#705657','#625052','#765d5b'] : ['#765244','#6a493e','#805a4a','#715047'];
  const random = randomGenerator(643 + game.room);
  for (let row=0; row<rows; row++) {
    for (let col=0; col<cols; col++) {
      const x=left+col*TILE, y=top+row*TILE;
      rect(x,y,TILE,TILE,palette[Math.floor(random()*palette.length)]);
      rect(x,y+9,10,1,'#493436');
      if (game.room || (col+row)%3===0) rect(x+9,y,1,9,'#503a3b');
      rect(x+1+Math.floor(random()*5),y+2+Math.floor(random()*6),3,1,palette[(col+row)%palette.length]);
    }
  }
  wall(left,top,width);
  if (game.room === 0) doorway(200,top,game.unlocked);
  else {
    rect(185,top-24,30,24,'#39222c');
    rect(190,top-22,20,20,'#201922');
    rect(193,top-20,14,18,'#55363a');
    rect(192,top-3,16,2,'#a27250');
  }
  windowSprite(left+28,top-17);
  windowSprite(left+width-28,top-17);
  candle(left+56,top-14);
  candle(left+width-56,top-14);
  rect(left-5,top+2,5,height,'#392a33');
  rect(left+width,top+2,5,height,'#392a33');
  rect(left-6,top+height,width+12,4,'#684a41');
  rect(left-6,top+height+4,width+12,2,'#352831');
  if (game.room) {
    rect(188,top+height,24,6,'#50373e');
    rect(192,top+height,16,2,'#b08767');
    rect(196,top+height+8,8,1,'#a17d63');
    rect(198,top+height+9,4,1,'#a17d63');
  }
}

function carpet(x,y,w,h) {
  rect(x-1,y+2,w+2,h+1,'#403038');
  rect(x,y,w,h,'#664349');
  rect(x+3,y+3,w-6,h-6,'#9b755c');
  rect(x+4,y+4,w-8,h-8,'#553a47');
  for(let offset=8;offset<h-7;offset+=9) {
    rect(x+7,y+offset,1,3,'#99705d');
    rect(x+w-8,y+offset,1,3,'#99705d');
  }
}

function mosaic() {
  const complete = game.phase === 'won';
  const x = 200, y = 143;
  for (let row=-6;row<=6;row++) {
    const span = 6-Math.abs(row);
    for (let col=-span;col<=span;col++) {
      const border = Math.abs(row)+Math.abs(col)===6;
      rect(x+col*4-2,y+row*4-2,4,4,border ? (complete ? '#dfa960' : '#997154') : '#4c3f51');
    }
  }
  if (complete) {
    rect(x-9,y-11,18,13,'#d8bc76');
    rect(x-7,y+2,14,4,'#cda367');
    rect(x-4,y+6,8,4,'#cda367');
    rect(x-5,y-8,10,9,'#a24944');
    rect(x-1,y-7,2,7,'#ffe0a2');
    rect(x-4,y-5,8,2,'#ffe0a2');
  }
}

function stainSprite(stain) {
  if (stain.remaining === 0) return;
  const ratio = stain.remaining / MATERIALS[stain.type].work;
  const red = stain.type === 'blood';
  const random = randomGenerator(318 + stain.id*1129);
  const x = stain.x, y = stain.y;
  const colors = red ? ['#4c2028','#742833','#9d3b3f','#c25b50'] : ['#42332a','#50422c','#6c5636','#9b7749'];
  for (let i=0;i<Math.ceil(15*ratio);i++) {
    const dx = Math.floor((random()-.5)*13);
    const dy = Math.floor((random()-.5)*10);
    rect(x+dx,y+dy,2+Math.floor(random()*4),1+Math.floor(random()*3),colors[i%4]);
  }
  rect(x-2,y-1,3,2,colors[1]);
}

function furnitureSprite(room,feature) {
  const [x,y,w,h] = obstacleBounds(room,feature);
  const type = feature[4];
  rect(x-1,y+h-4,w+4,6,'#35262b');
  if (type === 'sofa') {
    rect(x,y-3,w,h+1,'#35242b');
    rect(x+1,y-2,w-2,8,'#8d5658');
    rect(x+4,y+1,w-8,5,'#a36d68');
    rect(x+4,y+8,w-8,h-11,'#71434b');
    rect(x+5,y+8,w-10,2,'#bf7a73');
    rect(x+w/2,y+8,1,h-11,'#4c313d');
    rect(x,y+4,4,h-6,'#70454b');
    rect(x+w-4,y+4,4,h-6,'#70454b');
    rect(x+2,y+h-2,3,4,'#9a6a53');
    rect(x+w-5,y+h-2,3,4,'#9a6a53');
  } else if (type === 'plant') {
    rect(x+4,y+h-11,w-8,10,'#97624c');
    rect(x+2,y+h-12,w-4,3,'#c08964');
    rect(x+9,y+1,2,10,'#4b5747');
    for(const [a,b,c,d] of [[2,1,5,3],[7,-4,5,4],[12,-3,5,3],[13,3,6,3],[6,5,5,4]]) rect(x+a,y+b,c,d,'#6e8260');
    rect(x+8,y-3,2,2,'#a9a379');
  } else if (type === 'table') {
    rect(x,y-2,w,h-2,'#693e36');
    rect(x+1,y-3,w-2,h-5,'#a77356');
    rect(x+3,y-1,w-6,h-9,'#8e5946');
    rect(x+5,y+4,w-10,1,'#c08b60');
    candle(x+w/2,y+4);
  } else {
    rect(x,y-5,w,h+3,'#2a2027');
    rect(x+2,y-4,w-4,h-7,'#4a343c');
    rect(x+5,y-3,w-10,1,'#a47155');
    rect(x+6,y+h-10,w-12,5,'#cbb998');
    for(let key=x+8;key<x+w-6;key+=3) rect(key,y+h-10,1,4,'#635156');
  }
}

function actor() {
  const x = Math.round(game.x), y = Math.round(game.y);
  const [fx,fy] = game.facing;
  const step = moving && screen==='play' && Math.floor(drawTime*12)%2===0 ? 2 : 0;
  rect(x-6,y+1,12,4,'#40313a');
  rect(x-4,y-3,3,5-step,'#28232c');
  rect(x+1,y-3,3,3+step,'#28232c');
  rect(x-5,y-11,10,9,'#37343e');
  rect(x-4,y-10,8,7,'#666276');
  rect(x-2,y-9,5,6,'#b5a4a3');
  rect(x-4,y-16,8,5,'#d9a17c');
  rect(x-5,y-18,10,5,'#584553');
  rect(x-4,y-19,7,3,'#a18688');
  rect(x+(fx<0 ? -5 : 0),y-15,6,1,'#c4a299');
  if (fy>=0) rect(x+(fx<0 ? -3 : 2),y-13,1,1,'#34212a');
  const scrub = scrubbing && screen==='play';
  const offset = scrub ? Math.round(Math.sin(drawTime*24)*3) : 0;
  const tipX = x+Math.round(fx*9-fy*offset);
  const tipY = y+Math.round(fy*7+fx*offset);
  const handleX = x+(fx<0 ? -4 : 4);
  for(let i=0;i<=8;i++) rect(handleX+(tipX-handleX)*i/8,y-9+(tipY-y+9)*i/8,1,1,'#d8ad77');
  rect(tipX-(game.upgrades.mop ? 4 : 2),tipY,game.upgrades.mop ? 8 : 5,2,'#d6c6ab');
  if(scrub) {
    rect(tipX-4,tipY-2,2,1,'#b8bec8');
    rect(tipX+5,tipY+2,1,1,'#dbd8c1');
  }
}

function robotSprite() {
  if(!robot)return;
  rect(robot.x-6,robot.y+2,12,3,'#3b2b31');
  rect(robot.x-4,robot.y-5,8,9,'#312930');
  rect(robot.x-5,robot.y-3,10,6,'#78605e');
  rect(robot.x-3,robot.y-4,6,2,'#b59b82');
  rect(robot.x-2,robot.y-2,2,2,'#b3c483');
  rect(robot.x+2,robot.y+1,2,1,'#e2b76e');
}

function draw() {
  const room = ROOMS[game.room];
  rect(0,0,400,254,'#1c1721');
  for(let x=0;x<400;x+=16) rect(x,0,1,254,'#211a24');
  for(let y=10;y<254;y+=14) rect(0,y,400,1,'#18151e');
  pattern(0,0,400,254,['#281e29','#211721','#291e27'],27);
  floor(room);
  if(game.room===0) carpet(175,77,50,123);
  else if(game.phase==='won') mosaic();
  else carpet(148,97,104,87);
  for(const stain of game.stains[game.room]) stainSprite(stain);
  const figures = room.furniture.map(item => ({y:obstacleBounds(room,item)[1]+item[3]*TILE,draw:() => furnitureSprite(room,item)}));
  figures.push({y:game.y,draw:actor});
  if(robot) figures.push({y:robot.y,draw:robotSprite});
  figures.sort((a,b) => a.y-b.y);
  for(const figure of figures) figure.draw();
  for(const particle of particles) rect(particle.x,particle.y,2,1,particle.type==='blood' ? '#e69c83' : '#d6c391');
}

function frame(now) {
  const elapsed = lastFrame ? (now-lastFrame)/1000 : 0;
  const delta = Math.min(.05,elapsed);
  lastFrame = now;
  drawTime += delta;
  if(screen==='play' && !document.hidden) {
    update(delta);
    if(screen==='play' && elapsed>delta) {
      game.time = Math.max(0,game.time-(elapsed-delta));
      if(game.time===0) endDay();
    }
    for(const particle of particles) {
      particle.x += particle.vx*delta;
      particle.y += particle.vy*delta;
      particle.vy += 93*delta;
      particle.life -= delta;
    }
    particles = particles.filter(particle => particle.life>0);
    if(now-lastSave>2000 && screen==='play') { save(); lastSave=now; }
  }
  updateHud();
  draw();
  requestAnimationFrame(frame);
}

const movementKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowRight','ArrowDown','Space']);
window.addEventListener('keydown',event => {
  if(event.code==='Escape' && screen==='play') { event.preventDefault(); save(); displayMenu('paused'); }
  if(screen!=='play' || !movementKeys.has(event.code) || event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  keys.add(event.code);
});
window.addEventListener('keyup',event => keys.delete(event.code));
window.addEventListener('blur',() => keys.clear());
document.addEventListener('visibilitychange',() => {
  lastFrame=0;
  if(document.hidden && screen==='play') { save(); displayMenu('paused'); }
});
window.addEventListener('pagehide',save);
for(const control of document.querySelectorAll('[data-key]')) {
  control.addEventListener('pointerdown',event => {
    if(screen!=='play')return;
    event.preventDefault();
    control.setPointerCapture(event.pointerId);
    keys.add(control.dataset.key);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) control.addEventListener(event,() => keys.delete(control.dataset.key));
}
ui.menu.addEventListener('cancel',event => {
  event.preventDefault();
  if(screen==='paused') resume();
  if(screen==='won') ui.menu.close();
});
ui.sound.addEventListener('click',() => {
  muted = !muted;
  ui.sound.setAttribute('aria-pressed',String(!muted));
  setText(ui.sound,muted ? 'Sin sonido' : 'Sonido');
  ui.sound.blur();
  enableAudio();
  tone(400,600);
});
ui.pause.addEventListener('click',() => { if(screen==='play') { save(); displayMenu('paused'); } });
ui['finish-day'].addEventListener('click',endDay);
displayMenu(screen);
requestAnimationFrame(frame);
