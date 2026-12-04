'use strict';
// «La última hebra» (spec 004): el escape room como datos. Lo ejecuta src/escape.js y lo valida
// tools/check-escape.js (siempre se puede terminar, sin bloqueos, con pista para cada código).
// Plantillas: {código} se rellena con el código del intento; {código.2}, con su 2.º elemento.
(() => {
  const GUESTS = ['LEONOR', 'ANSELMO', 'EL NOTARIO', 'EL NIÑO', 'LA COCINERA', 'EL DOCTOR'];
  const BOOKS = ['EL ESPEJO', 'LA ARAÑA', 'EL RELOJ', 'LA COSTURA', 'EL VALS', 'EL INVIERNO', 'LA LLAVE', 'EL ADIÓS'];
  const NOTES = ['DO', 'RE', 'MI', 'FA', 'SOL', 'LA', 'SI'];

  MD.ESCAPE = {
    name: 'La última hebra',
    rooms: MD.ROOMS.map(r => r.id),
    start: { room: 'torre', c: 10, r: 9, items: ['doblon'] },

    items: {
      doblon: { name: 'Doblón de 1923', desc: 'El doblón de oro que te llevaste la otra vez. Pesa más de lo que debería.' },
      aguja: { name: 'Aguja de plata', desc: 'Larga como tu mano. Corta el hilo gris como si fuera humo.' },
      alpiste: { name: 'Alpiste', desc: 'Un saquito de alpiste del cuarto de las doncellas.' },
      llave_mayordomo: { name: 'Llave del mayordomo', desc: 'Diminuta, con una A grabada. Huele a paloma.' },
      llave_paso: { name: 'Llave de paso', desc: 'Una llave de latón para abrir o cerrar el agua.' },
      placa: { name: 'Placa fotográfica', desc: 'Una placa de cristal sin revelar. Habría que revelarla a oscuras.' },
      foto: { name: 'Foto de Leonor', desc: 'Leonor cose junto a una ventana. Detrás, un reloj de cuco marca las {cuco}.' },
      fragmento: { name: 'Fragmento de espejo', desc: 'Un trozo de espejo con forma de lágrima. No te refleja.' },
      tijeras: { name: 'Tijeras de plata', desc: 'Las tijeras de costura de Leonor. Cortan hasta los nudos.' },
      llave_servicio: { name: 'Llave de servicio', desc: 'La llave del montaplatos. Estaba dentro de una muñeca.' },
      manivela: { name: 'Manivela', desc: 'Una manivela de hierro. Encaja en algo que sube y baja.' },
      partitura: { name: 'Partitura completa', desc: 'El «Vals de medianoche» entero. Los últimos compases: {vals}.' },
      llave_cuerda: { name: 'Llave de cuerda', desc: 'Una llave grande, de las que dan cuerda a los relojes.' },
      pendulo: { name: 'Péndulo', desc: 'Un péndulo de latón con una araña grabada.' },
    },

    codes: {
      rayitas: { kind: 'digits', len: 4 },
      estrellas: { kind: 'digits', len: 4 },
      cuco: { kind: 'time' },
      comensales: { kind: 'order', of: GUESTS, len: 4 },
      puros: { kind: 'fixed', value: '3110' },
      libros: { kind: 'order', of: BOOKS, len: 3 },
      vals: { kind: 'notes', of: NOTES, len: 6 },
    },
    // Lo que el cuaderno apunta solo al encontrar cada pista
    clues: {
      rayitas: 'Rayitas de Anselmo: {rayitas.1} rojas, {rayitas.2} azules, {rayitas.3} verdes, {rayitas.4} negras.',
      estrellas: 'La Araña del telescopio: {estrellas.1}, {estrellas.2}, {estrellas.3} y {estrellas.4}.',
      cuco: 'En la foto, el reloj de cuco marca las {cuco}.',
      comensales: 'Orden de la mesa: {comensales}.',
      puros: 'Testamento de Leonor: 31 de octubre.',
      libros: 'Lista de libros: {libros}.',
      vals: 'Final del vals: {vals}.',
    },

    // Puertas cosidas. Las que no salen aquí están abiertas.
    threads: {
      fina: { tools: ['aguja', 'tijeras'], say: 'LA PUERTA ESTÁ COSIDA CON HILO GRIS.', cut: 'CORTAS EL HILO. LA PUERTA SE ABRE.' },
      nudo: { tools: ['tijeras'], say: 'UN NUDO GORDO DE SEDA. LA AGUJA NO PUEDE CON ÉL.', cut: 'LAS TIJERAS CORTAN EL NUDO.' },
      llave: { tools: ['llave_mayordomo'], consumes: true, say: 'CERRADA CON LLAVE. EN LA CERRADURA HAY UNA PLUMA BLANCA.', cut: 'LA LLAVE DIMINUTA GIRA. LA PUERTA SE ABRE.' },
    },
    doors: [
      { a: 'torre', b: 'observatorio', thread: 'fina' },
      { a: 'observatorio', b: 'desvan', thread: 'fina' },
      { a: 'desvan', b: 'doncellas', thread: 'fina' },
      { a: 'desvan', b: 'palomar', thread: 'fina' },
      { a: 'desvan', b: 'mayordomo', thread: 'llave' },
      { a: 'desvan', b: 'trastero', thread: 'fina' },
      { a: 'desvan', b: 'deposito', thread: 'fina' },
      { a: 'trastero', b: 'oscuro', thread: 'fina' },
      { a: 'dormitorio', b: 'galeria', thread: 'fina' },
      { a: 'dormitorio', b: 'vestidor', thread: 'nudo' },
      { a: 'dormitorio', b: 'bano', thread: 'fina' },
      { a: 'galeria', b: 'estudio', thread: 'fina' },
      { a: 'galeria', b: 'capilla', thread: 'fina' },
      { a: 'galeria', b: 'ninos', thread: 'fina' },
      { a: 'galeria', b: 'invitados', thread: 'nudo' },
      { a: 'galeria', b: 'costura', thread: 'fina' },
      { a: 'costura', b: 'lavanderia', thread: 'nudo' },
      { a: 'cocina', b: 'salon', thread: 'nudo' },
      { a: 'cocina', b: 'despensa', thread: 'fina' },
      { a: 'salon', b: 'comedor', thread: 'nudo' },
      { a: 'salon', b: 'musica', thread: 'nudo' },
      { a: 'salon', b: 'biblioteca', thread: 'nudo' },
      { a: 'salon', b: 'vestibulo', thread: 'nudo' },
      { a: 'biblioteca', b: 'fumar', thread: 'fina' },
    ],
    // Escaleras y montaplatos: sala:up|down|lift
    passages: {
      'desvan:down': { flags: ['espejo'], say: 'AL FONDO DE LA ESCALERA, EL ESPEJO ES CRISTAL DURO.' },
      'dormitorio:up': { flags: ['espejo'], say: 'EL ESPEJO ES CRISTAL DURO.' },
      'galeria:down': { never: true, say: 'UN CAPULLO ENORME TAPA LA ESCALERA DE SERVICIO. LATE.' },
      'biblioteca:up': { never: true, say: 'UN CAPULLO TAPA LA ESCALERA SECRETA.' },
      'galeria:lift': { flags: ['montaplatos'], say: 'EL MONTAPLATOS ESTÁ PARADO.' },
      'cocina:lift': { flags: ['montaplatos'], say: 'EL MONTAPLATOS ESTÁ PARADO.' },
    },

    objects: [
      // ---- Acto I · El ático («La tela») ----
      { id: 'capullo', room: 'torre', c: 10, r: 10, kind: 'examine', name: 'Capullo',
        text: 'El capullo de seda donde despertaste. Por dentro aún está tibio.' },
      { id: 'nido', room: 'torre', c: 10, r: 4, kind: 'take', name: 'Nido de La Tejedora', gives: { items: ['aguja'] },
        text: 'En el nido de La Tejedora, entre hilos grises, brilla una aguja de plata. La coges.' },
      { id: 'cuaderno', room: 'torre', c: 4, r: 6, kind: 'examine', name: 'Cuaderno de Anselmo', gives: { flags: ['cuaderno'], clue: 'rayitas' },
        text: '«Para cuando vuelva. Baje. Busque. Y despídase como es debido.» En la última página, rayitas de colores: {rayitas.1} rojas, {rayitas.2} azules, {rayitas.3} verdes y {rayitas.4} negras. Debajo: «La combinación de mi escritorio».',
        after: 'El cuaderno de Anselmo. Rayitas: {rayitas.1} rojas, {rayitas.2} azules, {rayitas.3} verdes y {rayitas.4} negras.' },
      { id: 'maquinaria', room: 'torre', c: 15, r: 10, kind: 'examine', name: 'Maquinaria del reloj',
        text: 'La maquinaria del gran reloj está quieta. Falta el péndulo: alguien lo bajó a la casa. Abajo, en el vestíbulo, la esfera marca las 00:00:01.' },

      { id: 'telescopio', room: 'observatorio', c: 12, r: 5, kind: 'examine', name: 'Telescopio', gives: { clue: 'estrellas' },
        text: 'Por el telescopio se ve la constelación de la Araña. Cuatro estrellas brillan más que las otras. En la carta celeste, de la cabeza a la última pata: {estrellas.1}, {estrellas.2}, {estrellas.3} y {estrellas.4}.' },
      { id: 'carta_astral', room: 'observatorio', c: 4, r: 7, kind: 'examine', name: 'Carta astral',
        text: 'Una carta astral: «Leonor, nacida bajo la Araña». Al margen, con otra letra: «Costurera, como su madre».' },

      { id: 'espejo_atico', room: 'desvan', c: 0, r: 4, kind: 'use', name: 'Espejo', needs: { items: ['fragmento'] }, consumes: ['fragmento'], gives: { flags: ['espejo'] },
        locked: 'Al fondo de la escalera de caracol, el espejo es cristal duro. Le falta un trozo con forma de lágrima.',
        text: 'Encajas el fragmento. El cristal tiembla y vuelve a ceder como agua fría. Ya puedes bajar.',
        after: 'El espejo vuelve a ser agua fría.' },
      { id: 'baules', room: 'desvan', c: 4, r: 2, kind: 'examine', name: 'Baúles',
        text: 'Baúles de ropa de luto, todos iguales. En uno pone, con tiza: «PARA EL 31».' },

      { id: 'alpiste', room: 'doncellas', c: 2, r: 7, kind: 'take', name: 'Saquito', gives: { items: ['alpiste'] },
        text: 'Junto a un cubo de latón y un plumero, un saquito de alpiste. Alguien daba de comer a las palomas.' },
      { id: 'camas', room: 'doncellas', c: 6, r: 4, kind: 'examine', name: 'Camas',
        text: 'Las camas de las doncellas, hechas con esmero. En una almohada hay una puntada de hilo gris.' },

      { id: 'paloma', room: 'palomar', c: 8, r: 2, kind: 'use', name: 'Paloma', needs: { items: ['alpiste'] }, consumes: ['alpiste'], gives: { items: ['llave_mayordomo'] },
        locked: 'Una paloma blanca te mira desde la viga. En la anilla de la pata lleva una llave diminuta. No baja.',
        text: 'Esparces el alpiste. La paloma baja, picotea... y se deja quitar la llave de la anilla.',
        after: 'La paloma duerme, con el buche lleno.' },

      { id: 'escritorio', room: 'mayordomo', c: 11, r: 3, kind: 'lock', name: 'Escritorio de Anselmo', code: 'rayitas',
        prompt: 'EL ESCRITORIO DE ANSELMO. CUATRO RUEDAS: ROJA, AZUL, VERDE Y NEGRA.', gives: { items: ['llave_paso'] },
        text: 'Clic. Dentro, entre recibos de velas, hay una llave de paso de latón.',
        after: 'El escritorio de Anselmo, abierto y ordenado.' },
      { id: 'librea', room: 'mayordomo', c: 13, r: 6, kind: 'examine', name: 'Armario', gives: { memory: 'm4' },
        text: 'La librea de Anselmo, colgada y planchada. En el bolsillo, un papel doblado.' },

      { id: 'baul', room: 'trastero', c: 12, r: 7, kind: 'lock', name: 'Baúl', code: 'estrellas',
        prompt: 'UN BAÚL CON CANDADO DE CUATRO CIFRAS. EN LA TAPA, UNA ARAÑA DE LATÓN.', gives: { items: ['placa'] },
        text: 'El candado cede. Dentro, envuelta en terciopelo, una placa fotográfica sin revelar.',
        after: 'El baúl está vacío.' },
      { id: 'maniqui', room: 'trastero', c: 15, r: 3, kind: 'examine', name: 'Maniquí',
        text: 'Un maniquí con un vestido de novia a medio coser. Las puntadas son perfectas.' },

      { id: 'cubeta', room: 'oscuro', c: 7, r: 6, kind: 'use', name: 'Cubetas', needs: { items: ['placa'] }, consumes: ['placa'], gives: { items: ['foto'], clue: 'cuco' },
        locked: 'Cubetas con líquido de revelar. Aquí se podría revelar una placa.',
        text: 'La imagen aparece poco a poco: Leonor cose junto a una ventana. Detrás, un reloj de cuco marca las {cuco}. Te guardas la foto.',
        after: 'Las cubetas huelen a vinagre.' },
      { id: 'fotos', room: 'oscuro', c: 12, r: 2, kind: 'examine', name: 'Fotos',
        text: 'Fotos colgadas a secar. En todas, la misma escalinata. En ninguna sales tú.' },

      { id: 'valvula', room: 'deposito', c: 2, r: 7, kind: 'use', name: 'Válvula', needs: { items: ['llave_paso'] }, consumes: ['llave_paso'], gives: { flags: ['deposito'] },
        locked: 'Una válvula sin volante. Necesita una llave de paso.',
        text: 'Giras la llave. El agua baja con un gorgoteo largo. En el fondo del depósito brilla algo.',
        after: 'La válvula está abierta.' },
      { id: 'agua', room: 'deposito', c: 8, r: 6, kind: 'examine', name: 'Depósito', hideWhen: 'deposito',
        text: 'Agua negra hasta arriba. Algo brilla en el fondo, demasiado hondo.' },
      { id: 'fondo', room: 'deposito', c: 8, r: 6, kind: 'take', name: 'Fondo del depósito', show: ['deposito'], gives: { items: ['fragmento'] },
        text: 'Metes el brazo en el lodo frío y sacas un fragmento de espejo con forma de lágrima.' },

      // ---- Acto II · La planta noble («El patrón») ----
      { id: 'joyero', room: 'dormitorio', c: 2, r: 2, kind: 'examine', name: 'Joyero de Leonor', gives: { flags: ['pista_moneda'] },
        text: 'El joyero de Leonor está vacío. Solo hay una tarjeta: «A los muertos de esta casa se les despide con una moneda en la mano».' },
      { id: 'cama', room: 'dormitorio', c: 9, r: 5, kind: 'examine', name: 'Cama',
        text: 'La cama está hecha con sábanas grises. No es seda de gusano.' },

      { id: 'armarios', room: 'vestidor', c: 6, r: 2, kind: 'examine', name: 'Armarios', gives: { memory: 'm6' },
        text: 'Vestidos negros, todos cosidos a mano. En un bolsillo, una hoja escrita con hilo en vez de tinta.' },
      { id: 'banera', room: 'bano', c: 11, r: 5, kind: 'examine', name: 'Bañera',
        text: 'La bañera está llena de hilo gris enredado, como un nido abandonado.' },

      { id: 'montaplatos', room: 'galeria', c: 24, r: 1, kind: 'use', name: 'Montaplatos', needs: { items: ['manivela', 'llave_servicio'] }, consumes: ['manivela', 'llave_servicio'], gives: { flags: ['montaplatos'] },
        locked: 'El montaplatos está parado: le falta la manivela y la portezuela está cerrada con llave.',
        text: 'Encajas la manivela y abres con la llave de servicio. El montaplatos cruje. Ya puedes bajar a la cocina.',
        after: 'El montaplatos funciona: entra y baja a la cocina.' },
      { id: 'capullo_galeria', room: 'galeria', c: 1, r: 4, kind: 'examine', name: 'Capullo',
        text: 'Un capullo enorme tapa la escalera de servicio. Late, despacio. Mejor no tocarlo.' },
      { id: 'retrato_servicio', room: 'galeria', c: 10, r: 1, kind: 'examine', name: 'Retrato del servicio',
        text: 'El retrato del servicio de 1923. La cara arañada ya tiene rasgos: son los tuyos.' },

      { id: 'cuco', room: 'costura', c: 11, r: 1, kind: 'lock', name: 'Reloj de cuco', code: 'cuco',
        prompt: 'UN RELOJ DE CUCO PARADO. DEBAJO, UN COSTURERO CERRADO CON UN RESORTE.', gives: { items: ['tijeras'] },
        text: 'Al dar las {cuco}, sale el cuco... y el costurero se abre con un chasquido. Dentro hay unas tijeras de plata.',
        after: 'El cuco duerme dentro de su casita.' },
      { id: 'maquina', room: 'costura', c: 5, r: 4, kind: 'examine', name: 'Máquina de coser', gives: { memory: 'm1' },
        text: 'La máquina de coser de Leonor. Sigue enhebrada con hilo gris. Debajo del pedal, una hoja doblada.' },

      { id: 'sabanas', room: 'lavanderia', c: 11, r: 2, kind: 'use', name: 'Sábanas', needs: { items: ['tijeras'] }, gives: { items: ['manivela'] },
        locked: 'Entre las sábanas tendidas cuelga algo de hierro, cosido con un nudo gordo.',
        text: 'Cortas el nudo y cae una manivela.',
        after: 'Sábanas tendidas desde 1923. Siguen húmedas.' },

      { id: 'muneca', room: 'ninos', c: 9, r: 3, kind: 'use', name: 'Muñeca de trapo', needs: { items: ['tijeras'] }, gives: { items: ['llave_servicio'] },
        locked: 'Una muñeca de trapo con la tripa cosida a puntadas gordas. Dentro suena algo de metal.',
        text: 'Cortas las puntadas. Dentro está la llave de servicio, envuelta en un papel: «Para que alguien pueda irse».',
        after: 'La muñeca, abierta y vacía, sonríe igual.' },
      { id: 'caballito', room: 'ninos', c: 3, r: 7, kind: 'examine', name: 'Caballito', gives: { memory: 'm3' },
        text: 'Un caballito de madera. En la silla, el niño grabó con un clavo un reloj con cara de señora.' },

      { id: 'retrato_capilla', room: 'capilla', c: 8, r: 3, kind: 'examine', name: 'Retrato de Leonor', gives: { memory: 'm5', flags: ['pista_moneda'] },
        text: 'Un retrato pequeño de Leonor entre velas. «Leonor Dumerd, costurera. 1871-1923.» Debajo, una mano de bronce vacía, con la palma hacia arriba.' },
      { id: 'testamento', room: 'estudio', c: 9, r: 4, kind: 'examine', name: 'Testamento',
        text: 'El testamento inacabado. Alguien ha completado la firma con hilo gris: «Leonor».' },
      { id: 'caja_fuerte', room: 'estudio', c: 17, r: 3, kind: 'examine', name: 'Caja fuerte',
        text: 'La caja fuerte está abierta y vacía. Huele a lavanda.' },
      { id: 'armario_invitados', room: 'invitados', c: 16, r: 2, kind: 'examine', name: 'Armario', gives: { memory: 'm2' },
        text: 'El armario de invitados huele a cera. En el fondo, una lista larguísima de tareas.' },

      // ---- Acto III · La planta baja («El adiós») ----
      { id: 'plato13', room: 'cocina', c: 10, r: 4, kind: 'examine', name: 'Plato número 13', gives: { clue: 'comensales' },
        text: 'Un solo plato en la mesa de la cocina: el número 13, «para quien venga a limpiar». Debajo, una tarjeta con el orden de la mesa del comedor: {comensales}.' },
      { id: 'tarros', room: 'despensa', c: 4, r: 4, kind: 'examine', name: 'Tarros',
        text: 'Tarros de membrillo de 1923. Siguen perfectos. Ni una mota de polvo.' },
      { id: 'chimenea', room: 'salon', c: 17, r: 1, kind: 'examine', name: 'Chimenea',
        text: 'En la chimenea no hay ceniza: hay un ovillo de hilo gris del tamaño de un perro.' },

      { id: 'mesa', room: 'comedor', c: 11, r: 5, kind: 'sequence', name: 'Mesa del comedor', code: 'comensales',
        prompt: 'CUATRO SILLAS CON TARJETAS EN BLANCO. ¿EN QUÉ ORDEN SE SIENTAN?', gives: { items: ['partitura'], clue: 'vals' },
        text: 'Al colocar la última tarjeta, el cajón del aparador se abre solo. Dentro está la partitura completa del vals: {vals}.',
        after: 'La mesa está puesta para doce.' },

      { id: 'piano', room: 'musica', c: 6, r: 4, kind: 'sequence', name: 'Piano', code: 'vals', needs: { items: ['partitura'] },
        prompt: 'EL PIANO. TOCA EL FINAL DEL «VALS DE MEDIANOCHE».', gives: { items: ['llave_cuerda'] },
        locked: 'Sobre el atril, media partitura del «Vals de medianoche». Faltan los últimos compases.',
        text: 'Suena el vals entero. La tapa del piano se abre: dentro hay una llave de cuerda.',
        after: 'El piano guarda silencio.' },

      { id: 'carta_notario', room: 'fumar', c: 9, r: 1, kind: 'examine', name: 'Carta enmarcada', gives: { clue: 'puros' },
        text: 'Una carta del notario Ortells: «el testamento se leerá cuando la casa esté en orden». Fecha del testamento: 31 de octubre.' },
      { id: 'puros', room: 'fumar', c: 5, r: 4, kind: 'lock', name: 'Caja de puros', code: 'puros',
        prompt: 'UNA CAJA DE PUROS CON CANDADO DE CUATRO CIFRAS: DÍA Y MES.', gives: { clue: 'libros' },
        text: 'Dentro no hay puros: hay una lista de libros con letra de Leonor: {libros}.',
        after: 'La lista de libros: {libros}.' },

      { id: 'estanteria', room: 'biblioteca', c: 8, r: 4, kind: 'sequence', name: 'Estantería', code: 'libros',
        prompt: 'MILES DE LIBROS. ¿CUÁLES SACAS, Y EN QUÉ ORDEN?', gives: { items: ['pendulo'] },
        text: 'Al sacar el tercero se oye un clic, y se abre un hueco detrás de los libros. Dentro hay un péndulo de latón.',
        after: 'El hueco de la estantería está vacío.' },
      { id: 'capullo_biblioteca', room: 'biblioteca', c: 4, r: 1, kind: 'examine', name: 'Capullo',
        text: 'La escalera secreta está tapada por un capullo. Desde dentro se oye latir.' },

      { id: 'gran_reloj', room: 'vestibulo', c: 7, r: 1, kind: 'use', name: 'Gran reloj', needs: { items: ['pendulo', 'llave_cuerda'] }, consumes: ['pendulo', 'llave_cuerda'], gives: { flags: ['reloj'] },
        locked: 'El gran reloj marca las 00:00:01 y no anda. Le falta el péndulo, y está sin cuerda.',
        text: 'Cuelgas el péndulo y das cuerda. Tic. Tac. 00:00:02. Por primera vez en sesenta y cinco años, el tiempo sigue.',
        after: 'El gran reloj anda. Tic. Tac.' },
      { id: 'retrato_leonor', room: 'vestibulo', c: 13, r: 1, kind: 'use', name: 'Retrato de Leonor', needs: { items: ['doblon'], flags: ['reloj'] }, consumes: ['doblon'], gives: { flags: ['despedida'] },
        locked: 'El retrato de Leonor. Su mano pintada está abierta, como si esperara algo. Pero en esta casa el tiempo sigue parado.',
        text: 'Dejas el doblón de 1923 en la mano pintada. La mano se cierra. «Adiós, señora Dumerd.» En la puerta principal, el hilo de plata se afloja.',
        after: 'Leonor sonríe en el retrato. Juraría que antes no sonreía.' },
      { id: 'puerta', room: 'vestibulo', c: 9, r: 9, kind: 'exit', name: 'Puerta principal', gives: { flags: ['fin'] },
        blocked: {
          reloj: 'Un hilo de plata cose la puerta principal. No se corta. Y el tiempo sigue parado.',
          despedida: 'El hilo de plata no se corta. Algo falta en esta casa: nadie se ha despedido.',
        },
        text: 'Empujas la puerta principal. Se abre.' },
    ],

    // Cuaderno de Anselmo: el primer objetivo sin cumplir es el actual. 3 ayudas cada uno (+2 min).
    objectives: [
      { id: 'aguja', title: 'Busca con qué cortar los hilos', until: ['item:aguja'], hints: [
        'Algo brilla en el centro de la torre.',
        'Acércate al nido de La Tejedora y pulsa acción.',
        'Coge la aguja de plata del nido, en el centro de la torre.'] },
      { id: 'torre', title: 'Sal de la torre', until: ['hilo:observatorio|torre'], hints: [
        'Las puertas están cosidas con hilo gris.',
        'Camina contra la puerta llevando la aguja.',
        'Empuja la puerta norte de la torre: la aguja corta el hilo sola.'] },
      { id: 'paloma', title: 'Consigue la llave del cuarto del mayordomo', until: ['item:llave_mayordomo'], hints: [
        'En la cerradura del mayordomo hay una pluma blanca.',
        'Las palomas bajan si les das de comer. Busca comida en el cuarto de las doncellas.',
        'Coge el alpiste del cuarto de las doncellas y úsalo con la paloma del palomar.'] },
      { id: 'escritorio', title: 'Abre el escritorio de Anselmo', until: ['item:llave_paso'], hints: [
        'Anselmo lo apuntaba todo en su cuaderno.',
        'En la última página del cuaderno hay rayitas de colores: cuéntalas.',
        'La combinación es {rayitas}: roja, azul, verde y negra.'] },
      { id: 'deposito', title: 'Vacía el depósito de agua', until: ['deposito'], hints: [
        'Algo brilla en el fondo del depósito.',
        'La válvula del depósito necesita una llave.',
        'Usa la llave de paso en la válvula del depósito y coge lo que hay en el fondo.'] },
      { id: 'foto', title: 'Descubre qué guarda el baúl del trastero', until: ['item:foto'], hints: [
        'El baúl del trastero tiene una araña de latón en la tapa.',
        'Mira la constelación de la Araña con el telescopio del observatorio.',
        'El código del baúl es {estrellas}. Revela la placa en las cubetas del cuarto oscuro.'] },
      { id: 'espejo', title: 'Baja por el espejo', until: ['espejo'], hints: [
        'La bajada del espejo está en la pared oeste del desván.',
        'Al espejo le falta un trozo con forma de lágrima.',
        'Usa el fragmento del fondo del depósito en el espejo del desván.'] },
      { id: 'tijeras', title: 'Encuentra con qué cortar los nudos', until: ['item:tijeras'], hints: [
        'Leonor era costurera.',
        'En el cuarto de costura hay un reloj de cuco parado. La foto de Leonor muestra una hora.',
        'Pon el reloj de cuco a las {cuco}.'] },
      { id: 'montaplatos', title: 'Baja a la planta baja', until: ['montaplatos'], hints: [
        'La escalera de servicio está tapada. Queda el montaplatos de la galería.',
        'Al montaplatos le faltan la manivela y la llave de servicio. Busca en la lavandería y en el cuarto de los niños.',
        'Corta con las tijeras las sábanas de la lavandería y la muñeca de los niños. Luego, al montaplatos.'] },
      { id: 'partitura', title: 'Completa el vals', until: ['item:partitura'], hints: [
        'En la cocina hay un plato que no es de la familia.',
        'La tarjeta del plato 13 dice cómo sentar a los invitados del comedor.',
        'En el comedor, coloca las tarjetas así: {comensales}.'] },
      { id: 'cuerda', title: 'Abre el piano', until: ['item:llave_cuerda'], hints: [
        'El piano de la sala de música está cerrado.',
        'Toca el final del vals con la partitura completa.',
        'Toca estas notas: {vals}.'] },
      { id: 'pendulo', title: 'Encuentra el péndulo del gran reloj', until: ['item:pendulo'], hints: [
        'En la sala de fumar se guarda algo del notario.',
        'La caja de puros se abre con la fecha del testamento: día y mes. Dentro hay una lista de libros.',
        'Caja de puros: 3110. En la biblioteca, saca: {libros}.'] },
      { id: 'reloj', title: 'Pon en marcha el gran reloj', until: ['reloj'], hints: [
        'El gran reloj está en el vestíbulo.',
        'Necesitas el péndulo y la llave de cuerda.',
        'Usa el péndulo y la llave de cuerda en el gran reloj del vestíbulo.'] },
      { id: 'despedida', title: 'Despídete de la señora', until: ['despedida'], hints: [
        '«Se le olvidó despedirse.»',
        'En esta casa, a los muertos se les despide con una moneda en la mano.',
        'Deja el doblón de 1923 en la mano del retrato de Leonor, en el vestíbulo.'] },
      { id: 'salir', title: 'Sal por la puerta principal', until: ['fin'], hints: [
        'La puerta principal está en el vestíbulo.',
        'El hilo de plata ya se ha aflojado.',
        'Ve a la puerta principal del vestíbulo y pulsa acción.'] },
    ],

    // Memorias de seda (opcionales): la vida de Leonor
    memories: {
      m1: { title: 'La costurera', text: 'Leonor cosía para las señoras de la ciudad. Un Dumerd le encargó un traje de novia... y se casó con ella.' },
      m2: { title: 'Ni una mota', text: 'La casa nunca le pareció bastante limpia. «Si se ve el polvo, se ve de dónde vengo», le decía a Anselmo.' },
      m3: { title: 'La señora del reloj', text: 'El niño de la cocinera la dibujaba con un reloj por cara. Ella guardó el dibujo en su joyero.' },
      m4: { title: 'Anselmo', text: 'Anselmo pudo irse en 1923. Se quedó «hasta que la señora descanse». Lleva sesenta y cinco años de servicio.' },
      m5: { title: 'La noche del 31', text: 'Murió con la aguja en la mano, a las doce menos cinco, cosiendo el último dobladillo de la casa.' },
      m6: { title: 'Las puertas', text: 'No cosió las puertas para encerrar a nadie. Las cosió para que nadie se fuera sin decirle adiós.' },
    },

    text: {
      wrong: 'ESO NO SIRVE AQUÍ.',
      missing: 'FALTA ALGO.',
      badCode: 'NO SE ABRE.',
      intro: [
        '31 de octubre de 1988. Un año después llega otra carta lacrada. No tiene matasellos: solo un hilo de seda gris atado al lacre.',
        'Dentro, una línea con letra de mujer: «Se le olvidó despedirse. - L. D.»',
        'Despiertas en lo alto de la Torre del reloj, envuelto en seda. El gran reloj marca las 00:00:01 y no avanza.',
        'La casa brilla, impecable. Pero cada puerta está cosida con hilo gris, y la puerta principal, con hilo de plata.',
        'Junto a ti, el cuaderno de Anselmo. «Para cuando vuelva. Baje. Busque. Y despídase como es debido.»\n\nBUSCA · COMBINA · BAJA · DESPÍDETE',
      ],
      ending: [
        'El gran reloj del vestíbulo sigue andando: 00:00:02, 00:00:03...',
        'El doblón descansa en la mano del retrato. «Ahora sí está todo en orden», dice una voz que ya no da miedo.',
        'Sales. Amanece. A tu espalda, la mansión apaga sus luces una a una.',
      ],
      endingAll: 'Al pasar el umbral oyes tu nombre, dicho por primera vez en sesenta y cinco años: Leonor te da las gracias.',
    },
  };
})();
