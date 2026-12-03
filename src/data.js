'use strict';
// Datos del juego: manchas, criaturas, reloj, mejoras, salas, notas y textos.
// FUENTE ÚNICA DE VERDAD: tools/balance-sim.js carga este mismo archivo,
// así que cualquier número que se cambie aquí cambia también en el simulador.
(() => {
  const P = MD.PAL;

  // work = segundos de fregado con la fregona básica · value = monedas
  // chem = le afectan los Productos químicos · tier = dificultad (1–5): los robots friegan hasta la de su nivel
  // y la Aspiradora rebaja la dificultad 1
  MD.STAINS = {
    polvo:  { name: 'Polvo',       work: 0.5, value: 1,  tier: 1, color: P.bone },
    barro:  { name: 'Barro',       work: 0.9, value: 2,  tier: 1, color: P.wood5 },
    cera:   { name: 'Cera',        work: 1.4, value: 3,  tier: 2, color: P.gold3 },
    hollin: { name: 'Hollín',      work: 1.6, value: 4,  tier: 2, color: P.ash },
    tela:   { name: 'Telaraña',    work: 1.2, value: 5,  tier: 3, chem: true, color: P.paper },
    sangre: { name: 'Sangre',      work: 2.2, value: 9,  tier: 4, chem: true, color: P.wine3 },
    seca:   { name: 'Sangre seca', work: 3.5, value: 16, tier: 5, chem: true, color: P.wine2 },
    restos: { name: 'Restos',      work: 2.8, value: 12, tier: 4, chem: true, color: P.ash },
  };
  MD.FLOOR_MULT = [1, 3, 7.2];
  // Dificultad máxima que friegan robots y minirrobots según el nivel del Robot (índice = nivel)
  MD.ROBOT_TIERS = [0, 1, 1, 2, 3, 4, 4];
  // Nombre corto de la mancha más difícil de cada dificultad (HASTA CERA = cera, hollín y lo anterior)
  MD.TIER_NAMES = ['', 'POLVO', 'CERA', 'TELAS', 'SANGRE', 'SANGRE SECA'];
  MD.STREAK_WINDOW = 1.5;  // segundos máximos entre manchas para mantener la racha
  MD.FEVER_WINDOW = 20;    // dos salas impecables en menos de esto activan la fiebre

  // Criaturas (pisos 2 y 3, llegan en F3/F4). bite = segundos que te quitan.
  // chase = segundos medios persiguiéndola: solo lo usa el simulador (tools/balance-sim.js).
  MD.BOUNTY = 6;
  MD.CREATURES = {
    rata:     { name: 'Rata',        hp: 2,   blood: 1,  dirt: 1,  chase: 1.0, bite: 1 },
    arana:    { name: 'Araña',       hp: 3,   blood: 1,  dirt: 1,  chase: 1.2, bite: 2 },
    ratazo:   { name: 'Rata gorda',  hp: 12,  blood: 2,  dirt: 2,  chase: 1.4, bite: 3 },
    tejedora: { name: 'Tejedora',    hp: 22,  blood: 3,  dirt: 2,  chase: 1.6, bite: 3 },
    nido:     { name: 'Nido',        hp: 45,  blood: 4,  dirt: 3,  chase: 0.5, bite: 0 },
    madre:    { name: 'La Tejedora', hp: 500, blood: 20, dirt: 10, chase: 0,   bite: 5 },
  };

  // Relojería: duración del bucle por nivel y coste del siguiente nivel
  MD.CLOCK = [30, 45, 60, 75, 90, 120, 150, 180, 210, 240, 270, 300];
  MD.CLOCK_GEARS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5];
  MD.CLOCK_COINS = [20, 80, 250, 700, 1400, 3000, 6500, 15000, 35000, 65000, 100000];

  MD.TABS = [
    { id: 'reloj', name: 'RELOJ' },
    { id: 'limpieza', name: 'LIMPIEZA' },
    { id: 'movilidad', name: 'MOVILIDAD' },
    { id: 'ayudantes', name: 'AYUDANTES' },
    { id: 'armas', name: 'ARMAS' },
    { id: 'negocio', name: 'NEGOCIO' },
  ];

  const dec = n => n.toFixed(2).replace('.', ',');
  const pick = (list, l) => list[Math.min(l, list.length - 1)];
  // Ritmo corto para la tienda: un decimal, o entero desde 10 ("6,3", "11")
  const rate = n => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace('.', ','));

  /*
   * ÁRBOL DE MEJORAS (MEJORAS_Y_AMPLIACIONES.md §7)
   * coste(nivel) = base × growth^nivel · currency 'gears' = se paga con engranajes
   * req   = { mejora: nivel } necesarios (las ramas del árbol)
   * gate  = piso al que hay que haber llegado (0 = planta baja, 1 = piso 2, 2 = ático)
   * need  = condición especial: 'floor0' (planta baja completa alguna vez), 'tools' (Útiles de la doncella encontrados), 'win' (tras el final)
   * live  = fase en la que su mecánica funciona en el juego (las de F3/F4 ya tienen sus números)
   */
  MD.UPGRADES = [
    // ---- Relojería: reliquias (los engranajes sobrantes tras el final) ----
    { id: 'campanilla', tab: 'reloj', name: 'Campanilla de plata', max: 1, base: 1, growth: 1, currency: 'gears', need: 'win', live: 'F2',
      fx: l => (l ? 'ESCALERAS AL 95 %' : 'ESCALERAS AL 100 %'),
      desc: 'Las escaleras ya descubiertas se abren con el piso al 95 %.' },
    { id: 'llave', tab: 'reloj', name: 'Llave de servicio', max: 1, base: 1, growth: 1, currency: 'gears', need: 'win', live: 'F3',
      fx: l => (l ? 'MONTAPLATOS ABIERTO' : 'SIN ATAJO'),
      desc: 'Abre el montaplatos: un atajo permanente entre la cocina y la galería del piso 2.' },
    { id: 'retrato', tab: 'reloj', name: 'Retrato de Leonor', max: 1, base: 1, growth: 1, currency: 'gears', need: 'win', live: 'F2',
      fx: l => `PAGO +${10 * l} %`,
      desc: 'La señora vigila desde la pared. Todo se paga un 10 % mejor.' },

    // ---- Limpieza ----
    { id: 'fregona', tab: 'limpieza', name: 'Fregona reforzada', max: 20, base: 12, growth: 1.75, live: 'F1',
      fx: l => `PODER ${dec(Math.pow(1.22, l))}`,
      desc: 'Friegas más rápido. Cada nivel, +22 % de poder.' },
    { id: 'cabezal', tab: 'limpieza', name: 'Cabezal múltiple', max: 6, base: 80, growth: 3.4, req: { fregona: 3 }, live: 'F1',
      fx: l => `${1 + l} ${l ? 'MANCHAS' : 'MANCHA'} A LA VEZ`,
      desc: 'Friegas varias manchas a la vez y con más alcance.' },
    { id: 'productos', tab: 'limpieza', name: 'Productos químicos', max: 4, base: 400, growth: 3, gate: 1, live: 'F2',
      fx: l => `SANGRE/TELAS -${Math.round(100 * (1 - Math.pow(0.75, l)))} %`,
      desc: 'La sangre, las telarañas y los restos cuestan un 25 % menos por nivel (compuesto).' },
    { id: 'aspiradora', tab: 'limpieza', name: 'Aspiradora de trineo', max: 1, base: 1500, growth: 1, gate: 1, live: 'F2',
      fx: l => (l ? 'POLVO Y BARRO -60 %' : 'SIN ASPIRADORA'),
      desc: 'El polvo y el barro cuestan un 60 % menos, y el polvo que pisas se aspira solo.' },
    { id: 'vapor', tab: 'limpieza', name: 'Vaporeta industrial', max: 3, base: 90000, growth: 3.2, gate: 2, live: 'F2',
      fx: l => (l ? `PODER x${dec(Math.pow(1.6, l))} + AURA` : 'SIN VAPOR'),
      desc: 'x1,6 de poder por nivel y un aura de vapor que limpia a tu alrededor mientras caminas.' },
    { id: 'pulidora', tab: 'limpieza', name: 'Pulidora «Medianoche»', max: 1, base: 400000, growth: 1, gate: 2, req: { vapor: 3 }, live: 'F2',
      fx: l => (l ? 'ESTELA DE 3 TILES' : 'SIN PULIDORA'),
      desc: 'Deja tras de ti una estela de suelo limpio de tres tiles de ancho.' },

    // ---- Movilidad ----
    { id: 'zapatillas', tab: 'movilidad', name: 'Zapatillas de suela blanda', max: 10, base: 20, growth: 1.8, live: 'F1',
      fx: l => `VELOCIDAD ${100 + 10 * l} %`,
      desc: 'Te mueves más rápido. Cada nivel, +10 %.' },
    { id: 'brujula', tab: 'movilidad', name: 'Brújula de manchas', max: 1, base: 150, growth: 1, live: 'F1',
      fx: l => (l ? 'FLECHA ACTIVA' : 'SIN FLECHA'),
      desc: 'Con la sala al 80 %, una flecha señala la mancha más cercana.' },
    { id: 'plano', tab: 'movilidad', name: 'Plano de la mansión', max: 1, base: 300, growth: 1, need: 'floor0', live: 'F2',
      fx: l => (l ? 'PLANO CON TECLA M' : 'SIN PLANO'),
      desc: 'Pulsa M para ver el plano del piso: el % de cada sala y las escaleras que conoces.' },
    { id: 'patines', tab: 'movilidad', name: 'Patines', max: 3, base: 2000, growth: 3.5, req: { zapatillas: 4 }, live: 'F2',
      fx: l => (l ? `ESPRINT CADA ${String(pick([0, 2, 1.5, 1], l)).replace('.', ',')} S` : 'SIN ESPRINT'),
      desc: 'Esprint de tres tiles: Mayús o K (mando: X; táctil: B). Recarga más rápido con cada nivel.' },
    { id: 'farol', tab: 'movilidad', name: 'Farol de aceite', max: 3, base: 5000, growth: 2.5, gate: 2, live: 'F4',
      fx: l => `VISIÓN ${['3', '5', '7', 'TOTAL'][l]}${l < 3 ? ' TILES' : ''}`,
      desc: 'Amplía lo que ves en el ático a oscuras.' },

    // ---- Ayudantes ----
    { id: 'robot', tab: 'ayudantes', name: 'Robot fregador', max: 6, base: 150, growth: 2.3, live: 'F1',
      fx: l => (l ? `${rate(1.2 * Math.pow(1.8, l - 1))}/S HASTA ${MD.TIER_NAMES[MD.ROBOT_TIERS[l]]}` : 'SIN ROBOT'),
      desc: 'Te sigue y friega solo. Nv 3: también cera y hollín. Nv 4: telarañas. Nv 5: sangre y restos.' },
    { id: 'ejercito', tab: 'ayudantes', name: 'Ejército de robots', max: 3, base: 15000, growth: 4, req: { robot: 4 }, live: 'F2',
      fx: l => (l ? `${pick([0, 2, 4, 8], l)} MINIRROBOTS` : 'SIN EJÉRCITO'),
      desc: 'Cada sala impecable suma un minirrobot que te sigue el resto del bucle.' },
    { id: 'gato', tab: 'ayudantes', name: 'Gato Bigotes', max: 3, base: 2500, growth: 3, gate: 1, live: 'F3',
      fx: l => (!l ? 'SIN GATO' : l === 1 ? 'GATO CAZADOR' : `GATO RÁPIDO x${dec((55 + 25 * l) / 80)}`),
      desc: 'Bigotes persigue y caza las ratas de la sala (dejan sangre igual). Cada nivel corre más.' },
    { id: 'utiles', tab: 'ayudantes', name: 'Útiles de la doncella', max: 1, base: 250000, growth: 1, gate: 2, need: 'tools', req: { robot: 5 }, live: 'F2',
      fx: l => (l ? 'ROBOTS: SANGRE SECA, x1,5' : 'SIN ÚTILES'),
      desc: 'Cubo de latón y plumero de cien años: tus robots friegan también sangre seca, y un 50 % más rápido.' },

    // ---- Armas (piso 2 en adelante) ----
    { id: 'escoba', tab: 'armas', name: 'Escoba de combate', max: 10, base: 300, growth: 2.2, gate: 1, live: 'F3',
      fx: l => `DAÑO ${1 + l}`,
      desc: 'Golpea a ratas y arañas. Mueren dejando sangre: más dinero y más trabajo.' },
    { id: 'spray', tab: 'armas', name: 'Spray insecticida', max: 4, base: 1500, growth: 2.6, gate: 1, live: 'F3',
      fx: l => `DAÑO x${dec(1 + 0.5 * l)}`,
      desc: 'Multiplica el daño de la escoba (+50 % por nivel). Las arañas mueren sin dejar sangre.' },
    { id: 'botas', tab: 'armas', name: 'Botas de puntera', max: 1, base: 4000, growth: 1, gate: 1, req: { escoba: 3 }, live: 'F3',
      fx: l => (l ? 'PISOTÓN A LAS RATAS' : 'SIN BOTAS'),
      desc: 'Las ratas pequeñas mueren al pisarlas.' },
    { id: 'trampas', tab: 'armas', name: 'Trampas', max: 3, base: 8000, growth: 3, gate: 1, live: 'F3',
      fx: l => `${2 * l} TRAMPAS`,
      desc: 'Cada bucle empieza con trampas puestas en las madrigueras.' },
    { id: 'tirachinas', tab: 'armas', name: 'Tirachinas de jabón', max: 3, base: 12000, growth: 2.6, gate: 2, live: 'F4',
      fx: l => (l ? `ALCANCE +${40 + 20 * l} PX` : 'SIN TIRACHINAS'),
      desc: 'Al fregar también aciertas a las criaturas lejanas (60 % del daño): menos carreras tras ellas.' },
    { id: 'vaporletal', tab: 'armas', name: 'Vapor letal (sinergia)', info: true, short: 'VAPORETA 2 + SPRAY 4', req: { vapor: 2, spray: 4 }, live: 'F4',
      fx: () => 'GRATIS AL CUMPLIR LOS REQUISITOS',
      desc: 'Con Vaporeta 2 y Spray 4, las criaturas pequeñas mueren al tocar tu aura y no manchan.' },

    // ---- Negocio ----
    { id: 'racha', tab: 'negocio', name: 'Racha', max: 8, base: 50, growth: 2.8, live: 'F1',
      fx: l => `TOPE x${dec(1.5 + 0.25 * l)}`,
      desc: 'Encadena manchas (menos de 1,5 s entre ellas) para cobrar más por cada una.' },
    { id: 'tarifa', tab: 'negocio', name: 'Tarifa nocturna', max: 10, base: 120, growth: 2.6, live: 'F1',
      fx: l => `PAGO +${10 * l} %`,
      desc: 'Anselmo te paga más por cada mancha limpia. Cada nivel, +10 %.' },
    { id: 'sello', tab: 'negocio', name: 'Sello de impecable', max: 3, base: 3000, growth: 3.5, req: { tarifa: 3 }, live: 'F2',
      fx: l => `SELLO +${pick([0, 15, 30, 50], l)} %`,
      desc: 'Bonificación extra con el valor de la sala cada vez que la dejas al 100 %.' },
    { id: 'fiebre', tab: 'negocio', name: 'Fiebre de limpieza', max: 3, base: 6000, growth: 3.2, req: { racha: 3 }, live: 'F2',
      fx: l => (l ? `FIEBRE DE ${pick([0, 5, 8, 12], l)} S` : 'SIN FIEBRE'),
      desc: 'Dos salas impecables en menos de 20 s: +25 % de velocidad y poder durante unos segundos.' },
  ];

  MD.CLOCK_ITEM = {
    id: 'reloj', tab: 'reloj', name: 'Reloj de pie', clock: true,
    desc: 'Anselmo repara el reloj con engranajes: el bucle empieza antes de medianoche.',
  };

  /*
   * FÓRMULAS: lo que hace cada nivel. Las usan el juego (play.js) y el simulador.
   * lv(id) -> nivel de la mejora.
   */
  MD.effects = lv => {
    // Útiles de la doncella: robots y minirrobots friegan sangre seca y van ×1,5
    const robotRate = lv('robot') ? 1.2 * Math.pow(1.8, lv('robot') - 1) * (lv('utiles') ? 1.5 : 1) : 0;
    const chemMult = Math.pow(0.75, lv('productos'));
    const robotTier = lv('utiles') ? 5 : MD.ROBOT_TIERS[Math.min(lv('robot'), MD.ROBOT_TIERS.length - 1)];
    return {
      power: Math.pow(1.22, lv('fregona')) * Math.pow(1.6, lv('vapor')),
      targets: 1 + lv('cabezal'),
      radius: 10 + 4 * lv('cabezal'),
      speed: 1 + 0.10 * lv('zapatillas'),
      workMult: type => (MD.STAINS[type].tier === 1 && lv('aspiradora') ? 0.4 : 1) * (MD.STAINS[type].chem ? chemMult : 1),
      vacuum: lv('aspiradora') > 0,
      aura: lv('vapor') ? 14 : 0,         // radio del aura de vapor (px)
      trail: lv('pulidora') ? 24 : 0,     // radio de la estela de la pulidora (px)
      dashCooldown: pick([0, 2, 1.5, 1], lv('patines')),
      dashDistance: 48,
      robotRate,
      robotCan: type => MD.STAINS[type].tier <= robotTier,
      miniMax: pick([0, 2, 4, 8], lv('ejercito')),
      miniRate: Math.max(0.3, robotRate * 0.5),
      catSpeed: lv('gato') ? 55 + 25 * lv('gato') : 0, // px/s del gato persiguiendo ratas
      dps: (1 + lv('escoba')) * 2 * (1 + 0.5 * lv('spray')),
      cleanKill: lv('spray') > 0,          // las arañas mueren sin sangre
      boots: lv('botas') > 0,              // las ratas pequeñas mueren al pisarlas
      traps: 2 * lv('trampas'),            // ratas que mueren en su madriguera al empezar el bucle
      lethalSteam: lv('vapor') >= 2 && lv('spray') >= 4,
      shotRange: lv('tirachinas') ? 40 + 20 * lv('tirachinas') : 0, // alcance del tirachinas (px)
      light: pick([3, 5, 7, 99], lv('farol')),
      streakCap: 1.5 + 0.25 * lv('racha'),
      pay: (1 + 0.10 * lv('tarifa')) * (lv('retrato') ? 1.1 : 1),
      seal: pick([0, 0.15, 0.3, 0.5], lv('sello')),
      fever: pick([0, 5, 8, 12], lv('fiebre')),
      feverBoost: 1.25,
      stairsAt: lv('campanilla') ? 0.95 : 1,
    };
  };

  /*
   * SALAS (Piso 1 · Planta baja)
   * #  pared · = pared con zócalo · w ventana · C cuadro · k estantería de pared
   * f  chimenea (2 tiles) · R reloj de pie · E estantería secreta (escalera) · M montaplatos (Llave de servicio)
   * X  puerta de entrada (siempre cerrada) · 1-9 puertas (mismo dígito en las dos salas)
   * .  suelo · a alfombra
   * t mesa · h silla · s sofá · P piano · c encimera · F fogón · B saco · x caja
   * p planta · L candelabro · K estantería exenta · g globo terráqueo
   */
  MD.ROOMS = [
    {
      id: 'vestibulo', name: 'Vestíbulo', floor: 0, plan: [17, 17, 6, 4], floorType: 'marmol', paper: 'wine', seed: 1101,
      stains: { polvo: 24, barro: 6 },
      doors: { 1: 'salon' },
      start: [9, 8],
      note: { id: 'nota-1', c: 16, r: 7 },
      map: [
        '####################',
        '#=w==C=R=11==C==w==#',
        '#..................#',
        '#.s....aaaaaa....s.#',
        '#......aaaaaa......#',
        '#.p....aaaaaa....p.#',
        '#......aaaaaa......#',
        '#......aaaaaa......#',
        '#.L..............L.#',
        '#########XX#########',
      ],
    },
    {
      id: 'salon', name: 'Salón central', floor: 0, plan: [12, 9, 16, 7], floorType: 'parquet', paper: 'wine', seed: 1202,
      stains: { polvo: 30, barro: 16, cera: 6 },
      doors: { 1: 'vestibulo', 2: 'comedor', 3: 'musica', 4: 'cocina', 5: 'biblioteca' },
      mosaic: true,
      map: [
        '####################################',
        '#=w====44===C====ff====C===55====w=#',
        '#..................................#',
        '#.p..ss......................ss..p.#',
        '#..................................#',
        '#...........aaaaaaaaaaaa...........#',
        '#....t......aaaaaaaaaaaa......t....#',
        '#....t......aaaaaaaaaaaa......t....#',
        '2...........aaaaaaaaaaaa...........3',
        '2...........aaaaaaaaaaaa...........3',
        '#....t......aaaaaaaaaaaa......t....#',
        '#....t......aaaaaaaaaaaa......t....#',
        '#...........aaaaaaaaaaaa...........#',
        '#..................................#',
        '#.p..ss......................ss..p.#',
        '#..................................#',
        '#..L............................L..#',
        '#################11#################',
      ],
    },
    {
      id: 'comedor', name: 'Comedor', floor: 0, plan: [3, 10, 8, 5], floorType: 'parquet', paper: 'green', seed: 1303,
      stains: { polvo: 20, barro: 10, cera: 10 },
      doors: { 2: 'salon' },
      note: { id: 'nota-2', c: 19, r: 8 },
      map: [
        '########################',
        '#=w====C===ff===C====w=#',
        '#......................#',
        '#......................#',
        '#.....h.h.h.h.h.h......#',
        '#....tttttttttttt......2',
        '#....tttttttttttt......2',
        '#.....h.h.h.h.h.h......#',
        '#......................#',
        '#.p..................p.#',
        '#......................#',
        '########################',
      ],
    },
    {
      id: 'musica', name: 'Sala de música', floor: 0, plan: [29, 10, 8, 5], floorType: 'parquet', paper: 'blue', seed: 1404,
      stains: { polvo: 26, cera: 8, barro: 6 },
      doors: { 3: 'salon' },
      note: { id: 'nota-3', c: 6, r: 5 },
      map: [
        '####################',
        '#=w===C==ww==C===w=#',
        '#..................#',
        '#...PPPP.......p...#',
        '#...PPPP...........#',
        '3....h.............#',
        '3........aaaaaa....#',
        '#........aaaaaa..s.#',
        '#........aaaaaa..s.#',
        '#.L..............L.#',
        '#..................#',
        '####################',
      ],
    },
    {
      id: 'cocina', name: 'Cocina', floor: 0, plan: [10, 2, 7, 5], floorType: 'baldosa', paper: 'stone', seed: 1505,
      stains: { barro: 18, hollin: 12, cera: 6 },
      doors: { 4: 'salon', 6: 'despensa' },
      lift: 'galeria',
      map: [
        '######################',
        '#=w==kkk==ff=Mkkk==w=#',
        '#ccccFFcc......cccccc#',
        '#....................#',
        '#......tttttttt......#',
        '#......tttttttt......#',
        '6....................#',
        '6....................#',
        '#.B................B.#',
        '#.B................B.#',
        '#....................#',
        '##########44##########',
      ],
    },
    {
      id: 'despensa', name: 'Despensa', floor: 0, plan: [3, 2, 6, 5], floorType: 'tablones', paper: 'wood', seed: 1606,
      stains: { polvo: 12, barro: 10 },
      doors: { 6: 'cocina' },
      note: { id: 'nota-4', c: 8, r: 5 },
      map: [
        '############',
        '#=kkk==kkk=#',
        '#BB......BB#',
        '#..........6',
        '#...xx.....6',
        '#...xx.....#',
        '#B........B#',
        '############',
      ],
    },
    {
      id: 'biblioteca', name: 'Biblioteca', floor: 0, plan: [23, 2, 7, 5], floorType: 'parquet', paper: 'wood', seed: 1707,
      stains: { polvo: 34, cera: 10, hollin: 4 },
      doors: { 5: 'salon', 7: 'fumar' },
      stairsUp: 'galeria',
      map: [
        '########################',
        '#kkkEEkkkkk=ww=kkkkkkkk#',
        '#......................#',
        '#.KKKK..KKKK..KKKK.....#',
        '#.KKKK..KKKK..KKKK.....#',
        '#......................#',
        '#......................7',
        '#..........tttt........7',
        '#.KKKK.....tttt...g....#',
        '#.KKKK......h.h........#',
        '#......................#',
        '#.L.....aaaaaaaa.....L.#',
        '#.......aaaaaaaa.......#',
        '###########55###########',
      ],
    },
    {
      id: 'fumar', name: 'Sala de fumar', floor: 0, plan: [31, 2, 6, 5], floorType: 'parquet', paper: 'green', seed: 1808,
      stains: { hollin: 14, cera: 8, polvo: 10 },
      doors: { 7: 'biblioteca' },
      note: { id: 'nota-5', c: 9, r: 7 },
      map: [
        '##############',
        '#=w==ff==C=w=#',
        '#............#',
        '#..s....s....#',
        '7....tt......#',
        '7....tt......#',
        '#..s....s....#',
        '#..........L.#',
        '#............#',
        '##############',
      ],
    },
    // ======== PISO 2 · PLANTA NOBLE y PISO 3 · ÁTICO (generados con un script y validados con tools/check-data.js) ========
    {
      id: 'galeria', name: 'Galería de retratos', floor: 1, plan: [1, 9, 27, 4], floorType: 'moqueta', paper: 'wine', seed: 2101,
      stains: { polvo: 30, barro: 10, tela: 6, sangre: 4 },
      creatures: { rata: 4 },
      doors: { 1: 'estudio', 2: 'capilla', 3: 'ninos', 4: 'invitados', 5: 'costura', 6: 'dormitorio' },
      stairsDown: 'biblioteca',
      lift: 'cocina',
      note: { id: 'nota-6', c: 20, r: 3 },
      map: [
        '########################################',
        '#==C==11==C===C===22==C=M=C===33==C==H=#',
        '#..p...........L...........L...........#',
        '#......................................#',
        'U..aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa..6',
        'U..aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa..6',
        '#......................................#',
        '#............nnn............nnn.....p..#',
        '##########44############55##############',
      ],
    },
    {
      id: 'estudio', name: 'Estudio', floor: 1, plan: [2, 2, 7, 5], floorType: 'parquet', paper: 'wood', seed: 2404,
      stains: { polvo: 26, cera: 10, tela: 8 },
      creatures: { arana: 4, rata: 2 },
      doors: { 1: 'galeria' },
      note: { id: 'nota-8', c: 13, r: 3 },
      map: [
        '####################',
        '#=kkkk=Hw==w==kkkk=#',
        '#..................#',
        '#................z.#',
        '#.......dddd...g...#',
        '#.........h........#',
        '#.KK...............#',
        '#.KK..aaaaaaaa..s..#',
        '#.....aaaaaaaa.....#',
        '#..................#',
        '#########11#########',
      ],
    },
    {
      id: 'capilla', name: 'Capilla', floor: 1, plan: [11, 2, 7, 5], floorType: 'parquet', paper: 'stone', seed: 2505,
      stains: { cera: 20, polvo: 14, sangre: 6 },
      creatures: { rata: 4, arana: 3 },
      doors: { 2: 'galeria' },
      map: [
        '##################',
        '#==C===vvvv===CH=#',
        '#................#',
        '#....L.tttt.L....#',
        '#................#',
        '#.nnnnn.aa.nnnnn.#',
        '#.......aa.......#',
        '#.nnnnn.aa.nnnnn.#',
        '#.......aa.......#',
        '#.......aa.......#',
        '#................#',
        '########22########',
      ],
    },
    {
      id: 'ninos', name: 'Cuarto de los niños', floor: 1, plan: [20, 2, 7, 5], floorType: 'moqueta', paper: 'green', seed: 2303,
      stains: { polvo: 24, barro: 10, tela: 8 },
      creatures: { arana: 4 },
      doors: { 3: 'galeria' },
      note: { id: 'nota-7', c: 17, r: 8 },
      map: [
        '####################',
        '#===w=====C====w===#',
        '#..................#',
        '#.bb.....x.....bb..#',
        '#.bb...........bb..#',
        '#.....aaaaaaaa.....#',
        '#.....aaaaaaaa.....#',
        '#..r..aaaaaaaa..r..#',
        '#..................#',
        '#..................#',
        '#########33#########',
      ],
    },
    {
      id: 'invitados', name: 'Dormitorio de invitados', floor: 1, plan: [3, 15, 7, 5], floorType: 'moqueta', paper: 'blue', seed: 2202,
      stains: { polvo: 24, tela: 8, sangre: 4 },
      creatures: { rata: 3, arana: 2 },
      doors: { 4: 'galeria' },
      map: [
        '####################',
        '#==w===C=44=H==w===#',
        '#...............AA.#',
        '#.bbbt.............#',
        '#.bbb..............#',
        '#.bbb..aaaaaa......#',
        '#......aaaaaa......#',
        '#......aaaaaa......#',
        '#.p....aaaaaa...s..#',
        '#..................#',
        '####################',
      ],
    },
    {
      id: 'costura', name: 'Cuarto de costura', floor: 1, plan: [14, 15, 6, 4], floorType: 'moqueta', paper: 'green', seed: 2606,
      stains: { polvo: 18, tela: 14 },
      creatures: { arana: 6 },
      doors: { 5: 'galeria', 7: 'lavanderia' },
      map: [
        '################',
        '#==w===55=kkkk=#',
        '#..............#',
        '#.q..........B.#',
        '#....tt...x....#',
        '#....tt........#',
        '#.q..........q.#',
        '#..............#',
        '#..............#',
        '#######77#######',
      ],
    },
    {
      id: 'lavanderia', name: 'Lavandería', floor: 1, plan: [14, 20, 6, 3], floorType: 'hidraulica', paper: 'stone', seed: 2707,
      stains: { barro: 20, sangre: 8, tela: 6 },
      creatures: { rata: 6 },
      doors: { 7: 'costura' },
      map: [
        '################',
        '#==w===77===w=H#',
        '#.llll....llll.#',
        '#..............#',
        '#..............#',
        '#......xx......#',
        '#..............#',
        '#.B..........B.#',
        '#..............#',
        '################',
      ],
    },
    {
      id: 'dormitorio', name: 'Dormitorio principal', floor: 1, plan: [29, 8, 7, 6], floorType: 'moqueta', paper: 'wine', seed: 2808,
      stains: { polvo: 24, sangre: 12, tela: 10, cera: 6 },
      creatures: { rata: 5, arana: 5 },
      doors: { 6: 'galeria', 8: 'vestidor', 9: 'bano' },
      stairsUp: 'desvan', mirror: true,
      note: { id: 'nota-9', c: 4, r: 8 },
      map: [
        '########################',
        '#==w===C====C===EE==w==#',
        '#.dd.................L.#',
        '#......tbbbbt..........#',
        '#.......bbbb...........#',
        '6.......bbbb...........8',
        '6......................8',
        '#......aaaaaaaa........#',
        '#......aaaaaaaa....s...#',
        '#.p....aaaaaaaa........#',
        '#......................#',
        '###########99###########',
      ],
    },
    {
      id: 'vestidor', name: 'Vestidor', floor: 1, plan: [37, 9, 4, 4], floorType: 'moqueta', paper: 'blue', seed: 2909,
      stains: { polvo: 20, tela: 10, sangre: 4 },
      creatures: { arana: 3, rata: 3 },
      doors: { 8: 'dormitorio' },
      map: [
        '##############',
        '#==C=====C===#',
        '#.AA..AA..AA.#',
        '#............#',
        '8............#',
        '8............#',
        '#....q.....q.#',
        '#............#',
        '#............#',
        '##############',
      ],
    },
    {
      id: 'bano', name: 'Baño principal', floor: 1, plan: [29, 15, 7, 4], floorType: 'hidraulica', paper: 'blue', seed: 3010,
      stains: { barro: 16, sangre: 8, tela: 4 },
      creatures: { rata: 5 },
      doors: { 9: 'dormitorio' },
      map: [
        '################',
        '#==w===99===wH=#',
        '#.cc...........#',
        '#..............#',
        '#..............#',
        '#.........uuuu.#',
        '#.........uuuu.#',
        '#.p............#',
        '#..............#',
        '################',
      ],
    },
    {
      id: 'desvan', name: 'Desván', floor: 2, plan: [1, 9, 26, 4], floorType: 'viejo', paper: 'wood', seed: 4101,
      stains: { polvo: 40, seca: 14, tela: 14 },
      creatures: { ratazo: 5, arana: 6 },
      doors: { 1: 'doncellas', 2: 'mayordomo', 3: 'palomar', 4: 'trastero', 5: 'deposito', 6: 'observatorio' },
      stairsDown: 'dormitorio',
      map: [
        '####################################',
        '#==H===11===w====22====w===33===wH=#',
        '#...x....................x.........#',
        '#..................................#',
        'U..........B.......................4',
        'U..........B..........xx...........4',
        '#..................................#',
        '#.............xx..............B....#',
        '#..................................#',
        '#######55#########66################',
      ],
    },
    {
      id: 'doncellas', name: 'Cuarto de las doncellas', floor: 2, plan: [2, 2, 7, 5], floorType: 'viejo', paper: 'stone', seed: 4202,
      stains: { polvo: 22, seca: 8, tela: 8 },
      creatures: { ratazo: 3, tejedora: 1 },
      doors: { 1: 'desvan' },
      hasTools: true,
      map: [
        '##################',
        '#===w========w===#',
        '#................#',
        '#.bb..bb....bb...#',
        '#.bb..bb....bb...#',
        '#................#',
        '#................#',
        '#.x............x.#',
        '#................#',
        '########11########',
      ],
    },
    {
      id: 'mayordomo', name: 'Cuarto del mayordomo', floor: 2, plan: [11, 2, 7, 5], floorType: 'viejo', paper: 'wood', seed: 4303,
      stains: { polvo: 20, seca: 10, cera: 8 },
      creatures: { ratazo: 4 },
      doors: { 2: 'desvan' },
      note: { id: 'nota-10', c: 6, r: 4 },
      map: [
        '################',
        '#==w======C====#',
        '#..............#',
        '#.bb......ddd..#',
        '#.bb.......h...#',
        '#..............#',
        '#............A.#',
        '#..............#',
        '#..............#',
        '#######22#######',
      ],
    },
    {
      id: 'palomar', name: 'Palomar', floor: 2, plan: [20, 2, 7, 5], floorType: 'viejo', paper: 'stone', seed: 4404,
      stains: { barro: 24, seca: 10, restos: 8 },
      creatures: { ratazo: 5, nido: 1 },
      doors: { 3: 'desvan' },
      map: [
        '##################',
        '#==w====H=====w==#',
        '#.jj..........jj.#',
        '#................#',
        '#................#',
        '#.j............j.#',
        '#.j...B........j.#',
        '#................#',
        '#................#',
        '########33########',
      ],
    },
    {
      id: 'trastero', name: 'Trastero', floor: 2, plan: [28, 8, 6, 6], floorType: 'viejo', paper: 'wood', seed: 4505,
      stains: { polvo: 44, barro: 20, seca: 12 },
      creatures: { ratazo: 6, nido: 2 },
      doors: { 4: 'desvan', 7: 'oscuro' },
      map: [
        '########################',
        '#=====w=====H====w=====#',
        '#.......x.......A......#',
        '#..xx...x.......A......#',
        '#..xx...x..............#',
        '4......................7',
        '4................x.....7',
        '#...........xx.........#',
        '#........K..xx.....BB..#',
        '#...xxx................#',
        '#......................#',
        '########################',
      ],
    },
    {
      id: 'oscuro', name: 'Cuarto oscuro', floor: 2, plan: [35, 9, 6, 4], floorType: 'viejo', paper: 'wine', seed: 4606,
      stains: { hollin: 16, seca: 10, tela: 8 },
      creatures: { tejedora: 2, arana: 4 },
      doors: { 7: 'trastero' },
      redLight: true,
      note: { id: 'nota-11', c: 12, r: 7 },
      map: [
        '################',
        '#==kkkk===kkkk=#',
        '#..........lll.#',
        '#..............#',
        '7..............#',
        '7..............#',
        '#....ttttt.....#',
        '#............x.#',
        '#..............#',
        '################',
      ],
    },
    {
      id: 'deposito', name: 'Depósito de agua', floor: 2, plan: [3, 15, 7, 5], floorType: 'viejo', paper: 'stone', seed: 4707,
      stains: { barro: 30, seca: 8, tela: 6 },
      creatures: { tejedora: 2, ratazo: 3 },
      doors: { 5: 'desvan' },
      map: [
        '##################',
        '#===w===55===w=H=#',
        '#................#',
        '#................#',
        '#....TTTTTTTT....#',
        '#....TTTTTTTT....#',
        '#....TTTTTTTT....#',
        '#.x............B.#',
        '#................#',
        '##################',
      ],
    },
    {
      id: 'observatorio', name: 'Observatorio', floor: 2, plan: [13, 15, 7, 4], floorType: 'parquet', paper: 'blue', seed: 4808,
      stains: { polvo: 26, seca: 12, tela: 10 },
      creatures: { tejedora: 3, nido: 1 },
      doors: { 6: 'desvan', 8: 'torre' },
      map: [
        '##################',
        '#==w==w=66=w==w==#',
        '#................#',
        '#................#',
        '#................#',
        '#...........o....#',
        '#................#',
        '#..ddd...........#',
        '#.............g..#',
        '#................#',
        '#................#',
        '########88########',
      ],
    },
    {
      id: 'torre', name: 'Torre del reloj', floor: 2, plan: [13, 20, 7, 3], floorType: 'viejo', paper: 'stone', seed: 4909,
      stains: { seca: 30, tela: 30, restos: 16 },
      creatures: { madre: 1, tejedora: 4 },
      doors: { 8: 'observatorio' },
      towerLock: true, boss: [10, 4],
      noteAfterBoss: { id: 'nota-12', c: 9, r: 7 },
      map: [
        '####################',
        '#=GGGGGGG88GGGGGGG=#',
        '#..................#',
        '#..................#',
        '#..................#',
        '#..................#',
        '#...x..........x...#',
        '#..................#',
        '#..................#',
        '#..................#',
        '#...x..........x...#',
        '#..................#',
        '#..................#',
        '####################',
      ],
    },
  ];

  MD.NOTES = {
    'nota-1': { title: 'Carta de encargo',
      text: '«Se requiere limpieza completa de la Mansión Dumerd antes de la medianoche del 31 de octubre. Pago: mil doblones de oro. Entre por el vestíbulo y no se entretenga. — A., mayordomo.»' },
    'nota-2': { title: 'Menú de la última cena',
      text: '31 de octubre de 1923. Consomé, perdiz y tarta de membrillo. Doce cubiertos en la mesa. Uno más, en la cocina, para quien venga a limpiar.' },
    'nota-3': { title: 'Partitura',
      text: '«Vals de medianoche», para piano. Al margen, con letra temblorosa: «Tocar cada noche a las doce menos cinco. Sin falta. — L. D.»' },
    'nota-4': { title: 'Lista de Anselmo',
      text: 'Velas: cuarenta. Cera para el parqué. Llamar a la agencia: hace falta personal de limpieza para esta noche. La señora no tolerará ni una mota.' },
    'nota-5': { title: 'Carta del notario',
      text: '«Estimada Sra. Dumerd: tal como solicita, el testamento se leerá cuando la casa esté en orden. Ni un minuto antes. Atentamente, Notaría Ortells.»' },
    'nota-6': { title: 'Retrato rayado',
      text: 'Un retrato del servicio de la casa. Alguien ha arañado una de las caras hasta borrarla. La placa dice: «Personal de la casa Dumerd, 1923. Con la nueva incorporación de esta noche.»' },
    'nota-7': { title: 'Dibujo infantil',
      text: 'Un dibujo a lápiz: una señora con un reloj en lugar de cara. Debajo, con letra de niño: «La señora del reloj no deja salir a nadie».' },
    'nota-8': { title: 'Testamento inacabado',
      text: '«...y dispongo que el gran reloj sea desmontado y sus piezas escondidas, para que el tiempo espere hasta que esta casa esté como debe estar.» La firma está a medias.' },
    'nota-9': { title: 'Diario de Leonor',
      text: '«Si muero con la casa sucia, que nadie se marche. Que nadie. Ni siquiera la persona que he contratado para esta noche.»' },
    'nota-10': { title: 'Cuaderno de Anselmo',
      text: 'Páginas y páginas de rayitas en grupos de cinco. La última dice: «Bucle 23.412. Ha vuelto a venir. Quizá esta vez.»' },
    'nota-11': { title: 'Foto del servicio, 1923',
      text: 'La foto se revela en la cubeta. El servicio de la casa Dumerd posa en la escalinata. Al final de la fila, con una fregona en la mano... estás tú.' },
    'nota-12': { title: 'El último engranaje',
      text: 'Grabado en el metal: «Que el tiempo vuelva a correr cuando la casa brille. — Leonor Dumerd, 31 de octubre de 1923.»' },
  };
  MD.NOTE_COUNT = Object.keys(MD.NOTES).length;

  MD.INTRO = [
    'Octubre de 1987. A la agencia Limpiezas Ocaso llega una carta lacrada. El matasellos es de 1923.',
    '«Se requiere limpieza completa de la Mansión Dumerd antes de la medianoche del 31 de octubre. Pago: mil doblones de oro. — A., mayordomo.»',
    'Llegas tarde. Al cruzar la puerta, el gran reloj del vestíbulo marca las 23:59:30. Tienes treinta segundos.',
    'Suenan las doce campanadas... y vuelves a estar en la entrada. La mansión está sucia otra vez. El reloj marca, otra vez, las 23:59:30.',
    'Un anciano con librea te espera junto a un carrito de escobas. «Otra vez usted. No se asuste: yo también lo recuerdo todo. Le pagaré cada mancha que limpie. Encuentre las piezas del reloj y le daré más tiempo.»',
    '«Esta casa no dejará llegar la medianoche hasta que esté impecable.»\n\nLIMPIA · COBRA · MEJORA · REPITE',
  ];

  MD.FLOOR_NAMES = ['Planta baja', 'Planta noble', 'Ático'];

  // Primera vez que se cruza cada escalera secreta (por piso de origen)
  MD.STAIRS_TEXT = [
    { title: 'La escalera de servicio',
      text: 'La estantería gira sobre sí misma. Detrás, unos peldaños de piedra suben hacia la planta noble. Ahí arriba se oyen arañazos... y huele a sangre vieja.' },
    { title: 'El espejo',
      text: 'El espejo del dormitorio ya no te refleja. Al tocarlo, el cristal cede como agua fría. Una escalera de caracol sube al ático. Ahí arriba no hay luz.' },
  ];
  MD.STAIRS_HINT = ['ALGO SE HA MOVIDO EN LA PLANTA BAJA...', 'EL ESPEJO DEL DORMITORIO HA EMPEZADO A BRILLAR...'];
  MD.STAIRS_OPEN = ['LA ESCALERA DE LA BIBLIOTECA SE HA ABIERTO', 'EL ESPEJO DEL DORMITORIO SE HA ABIERTO'];

  MD.TOOLS_TEXT = {
    title: 'Los útiles de la doncella',
    text: 'Bajo una de las camas hay un cubo de latón y un plumero. Cien años sin usarse y ni una mota de polvo. Anselmo sabrá darles uso.',
  };
  MD.TOWER_TEXT = {
    clock: 'LA TORRE SOLO SE ABRE CON EL RELOJ A LAS 23:55',
    attic: 'LA TORRE SE ABRIRÁ CON TODO EL ÁTICO IMPECABLE',
  };

  // Final. Las tarjetas "true" solo aparecen con las 12 notas.
  MD.ENDING = [
    'Suena la duodécima campanada. Esta vez, el reloj no vuelve atrás.',
    '00:00:01. La mansión Dumerd brilla de arriba abajo. Por las ventanas entra una luz que no es de luna.',
    'Anselmo te espera en el vestíbulo con una bolsa de doblones. «Mil, como se acordó. Y gracias.» Sonríe, hace una reverencia... y se desvanece.',
    'Sales por la puerta principal. Amanece.',
  ];
  MD.ENDING_TRUE = 'Es octubre de 1987. A tu espalda, la mansión es una ruina cubierta de hiedra. En tu bolsillo hay un doblón de 1923. En la foto del servicio, tu cara ya no está.';
  MD.ENDING_NORMAL = 'Algún día entenderás qué pasó aquí. Quedan notas por encontrar en la mansión.';

  MD.ANSELMO = {
    first: ['Otra vez usted. Bien: ahora ya sabe cómo funciona esto.'],
    generic: [
      'La casa está un poco menos sucia. Un poco.',
      'Cada mota cuenta, se lo aseguro.',
      'Mañana... bueno, hoy otra vez. Ya me entiende.',
      'He visto a muchos rendirse. Usted no parece de esos.',
      'La señora estaría casi orgullosa. Casi.',
    ],
    gear: ['¡Una pieza del reloj! Con esto puedo darle más tiempo.'],
    floor: ['Ha oído ese ruido, ¿verdad? La biblioteca guarda un secreto.'],
    floor1: ['El espejo de la señora... Nunca me gustó ese espejo.'],
    blood: ['Las ratas. Siempre las ratas. Pague lo que haga falta por una buena escoba.', 'La sangre se paga mejor, pero cuesta más fregarla. Usted verá.'],
    attic: ['El ático. Lleve luz: ahí arriba nadie ha encendido una vela en cien años.'],
    tools: ['¿Los útiles de la doncella? Mis robots sabrían qué hacer con ellos... por un precio.'],
  };
})();
