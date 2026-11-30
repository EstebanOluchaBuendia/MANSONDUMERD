'use strict';
// Datos del juego: manchas, reloj, mejoras, salas, notas y textos.
// Los números de mejoras y reloj son los validados en tools/balance-sim.js.
(() => {
  const P = MD.PAL;

  // work = segundos de fregado con la fregona básica · value = monedas
  MD.STAINS = {
    polvo:  { name: 'Polvo',  work: 0.5, value: 1, robot: true,  color: P.bone },
    barro:  { name: 'Barro',  work: 0.9, value: 2, robot: true,  color: P.wood5 },
    cera:   { name: 'Cera',   work: 1.4, value: 3, robot: false, color: P.gold3 },
    hollin: { name: 'Hollín', work: 1.6, value: 4, robot: false, color: P.ash },
  };
  MD.FLOOR_MULT = [1, 2.5, 6];
  MD.STREAK_WINDOW = 1.5; // segundos máximos entre manchas para mantener la racha

  // Relojería: duración del bucle por nivel y coste del siguiente nivel
  MD.CLOCK = [30, 45, 60, 75, 90, 120, 150, 180, 210, 240, 270, 300];
  MD.CLOCK_GEARS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5];
  MD.CLOCK_COINS = [20, 80, 250, 700, 2000, 5000, 12000, 25000, 45000, 70000, 100000];

  MD.TABS = [
    { id: 'reloj', name: 'RELOJ' },
    { id: 'limpieza', name: 'LIMPIEZA' },
    { id: 'movilidad', name: 'MOVILIDAD' },
    { id: 'ayudantes', name: 'AYUDANTES' },
    { id: 'negocio', name: 'NEGOCIO' },
    { id: 'armas', name: 'ARMAS', locked: true },
  ];

  const dec = n => n.toFixed(2).replace('.', ',');

  MD.UPGRADES = [
    { id: 'fregona', tab: 'limpieza', name: 'Fregona reforzada', max: 20, base: 12, growth: 1.75,
      fx: l => `PODER ${dec(Math.pow(1.22, l))}`,
      desc: 'Friegas más rápido. Cada nivel, +22 % de poder.' },
    { id: 'cabezal', tab: 'limpieza', name: 'Cabezal múltiple', max: 6, base: 80, growth: 3.4, req: { fregona: 3 },
      fx: l => `${1 + l} ${l ? 'MANCHAS' : 'MANCHA'} A LA VEZ`,
      desc: 'Friegas varias manchas a la vez y con más alcance.' },
    { id: 'productos', tab: 'limpieza', name: 'Productos químicos', locked: 'LLEGAR AL PISO 2' },
    { id: 'aspiradora', tab: 'limpieza', name: 'Aspiradora de trineo', locked: 'LLEGAR AL PISO 2' },

    { id: 'zapatillas', tab: 'movilidad', name: 'Zapatillas de suela blanda', max: 10, base: 20, growth: 1.8,
      fx: l => `VELOCIDAD ${100 + 10 * l} %`,
      desc: 'Te mueves más rápido. Cada nivel, +10 %.' },
    { id: 'brujula', tab: 'movilidad', name: 'Brújula de manchas', max: 1, base: 150, growth: 1,
      fx: l => (l ? 'FLECHA ACTIVA' : 'SIN FLECHA'),
      desc: 'Con la sala al 80 %, una flecha señala la mancha más cercana.' },

    { id: 'robot', tab: 'ayudantes', name: 'Robot fregador', max: 6, base: 150, growth: 3,
      fx: l => (l ? `ROBOT ${dec(0.6 * Math.pow(1.8, l - 1))}/S` : 'SIN ROBOT'),
      desc: 'Te sigue de sala en sala y friega polvo y barro por su cuenta.' },
    { id: 'gato', tab: 'ayudantes', name: 'Gato Bigotes', locked: 'LLEGAR AL PISO 2' },

    { id: 'racha', tab: 'negocio', name: 'Racha', max: 8, base: 50, growth: 2.8,
      fx: l => `TOPE x${dec(1.5 + 0.25 * l)}`,
      desc: 'Encadena manchas (menos de 1,5 s entre ellas) para cobrar más por cada una.' },
    { id: 'tarifa', tab: 'negocio', name: 'Tarifa nocturna', max: 10, base: 120, growth: 2.6,
      fx: l => `PAGO +${10 * l} %`,
      desc: 'Anselmo te paga más por cada mancha limpia. Cada nivel, +10 %.' },

    { id: 'escoba', tab: 'armas', name: 'Escoba de combate', locked: 'LLEGAR AL PISO 2' },
    { id: 'spray', tab: 'armas', name: 'Spray insecticida', locked: 'LLEGAR AL PISO 2' },
  ];

  MD.CLOCK_ITEM = {
    id: 'reloj', tab: 'reloj', name: 'Reloj de pie', clock: true,
    desc: 'Anselmo repara el reloj con engranajes: el bucle empieza antes de medianoche.',
  };

  /*
   * SALAS (Piso 1 · Planta baja)
   * #  pared · = pared con zócalo · w ventana · C cuadro · k estantería de pared
   * f  chimenea (2 tiles) · R reloj de pie · E estantería secreta (escalera)
   * X  puerta de entrada (siempre cerrada) · 1-9 puertas (mismo dígito en las dos salas)
   * .  suelo · a alfombra
   * t mesa · h silla · s sofá · P piano · c encimera · F fogón · B saco · x caja
   * p planta · L candelabro · K estantería exenta · g globo terráqueo
   */
  MD.ROOMS = [
    {
      id: 'vestibulo', name: 'Vestíbulo', floor: 0, floorType: 'marmol', paper: 'wine', seed: 1101,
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
      id: 'salon', name: 'Salón central', floor: 0, floorType: 'parquet', paper: 'wine', seed: 1202,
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
      id: 'comedor', name: 'Comedor', floor: 0, floorType: 'parquet', paper: 'green', seed: 1303,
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
      id: 'musica', name: 'Sala de música', floor: 0, floorType: 'parquet', paper: 'blue', seed: 1404,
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
      id: 'cocina', name: 'Cocina', floor: 0, floorType: 'baldosa', paper: 'stone', seed: 1505,
      stains: { barro: 18, hollin: 12, cera: 6 },
      doors: { 4: 'salon', 6: 'despensa' },
      map: [
        '######################',
        '#=w==kkk==ff==kkk==w=#',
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
      id: 'despensa', name: 'Despensa', floor: 0, floorType: 'tablones', paper: 'wood', seed: 1606,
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
      id: 'biblioteca', name: 'Biblioteca', floor: 0, floorType: 'parquet', paper: 'wood', seed: 1707,
      stains: { polvo: 34, cera: 10, hollin: 4 },
      doors: { 5: 'salon', 7: 'fumar' },
      stairs: true,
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
      id: 'fumar', name: 'Sala de fumar', floor: 0, floorType: 'parquet', paper: 'green', seed: 1808,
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
  };

  MD.INTRO = [
    'Octubre de 1987. A la agencia Limpiezas Ocaso llega una carta lacrada. El matasellos es de 1923.',
    '«Se requiere limpieza completa de la Mansión Dumerd antes de la medianoche del 31 de octubre. Pago: mil doblones de oro. — A., mayordomo.»',
    'Llegas tarde. Al cruzar la puerta, el gran reloj del vestíbulo marca las 23:59:30. Tienes treinta segundos.',
    'Suenan las doce campanadas... y vuelves a estar en la entrada. La mansión está sucia otra vez. El reloj marca, otra vez, las 23:59:30.',
    'Un anciano con librea te espera junto a un carrito de escobas. «Otra vez usted. No se asuste: yo también lo recuerdo todo. Le pagaré cada mancha que limpie. Encuentre las piezas del reloj y le daré más tiempo.»',
    '«Esta casa no dejará llegar la medianoche hasta que esté impecable.»\n\nLIMPIA · COBRA · MEJORA · REPITE',
  ];

  MD.STAIRS_TEXT = {
    title: 'La escalera de servicio',
    first: 'La estantería gira sobre sí misma. Detrás, unos peldaños de piedra suben hacia la planta noble. Ahí arriba se oyen arañazos...\n\nHas llegado al final de esta versión: el piso 2 llegará en la próxima fase. La escalera queda marcada para siempre.',
    again: 'La planta noble sigue en obras. Vuelve en la próxima versión.',
  };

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
  };
})();
