// Viajes temáticos: lugares destacados, rutas guiadas, dónde comer y sugerencias
/* global window */
(function () {
  const enc = encodeURIComponent;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const google = q => 'https://www.google.com/search?hl=es&q=' + enc(q);
  const maps = q => 'https://www.google.com/maps/search/' + enc(q);

  // kw: palabras para buscar en español · en: en inglés (tours internacionales) · comer: tipo de restaurante · aloj: alojamiento temático
  const TEMAS = {
    terror: { nombre: 'Terror y misterio', emoji: '🎃', kw: 'terror misterio leyendas fantasmas', en: 'ghost tour horror', comer: 'restaurante temático terror', bar: 'bar temático terror gótico', aloj: 'hotel encantado con leyenda', eventos: 'pasaje del terror festival de cine de terror',
      destinos: ['Londres', 'Edimburgo', 'Transilvania (Rumanía)', 'Praga', 'París', 'Palermo', 'Salem (EE. UU.)', 'Toledo', 'Zugarramurdi (Navarra)', 'Belchite (Zaragoza)', 'Trasmoz (Zaragoza)', 'Madrid'],
      ideas: ['Haz el tour nocturno: casi todas las rutas de fantasmas empiezan al anochecer.', 'Busca pasajes del terror y escape rooms de terror en el destino.', 'Consulta si hay festivales de cine fantástico o de terror en tus fechas (p. ej. Sitges en octubre).', 'Cementerios históricos y criptas: revisa horarios, muchos cierran pronto.', 'Halloween y Día de Muertos: fechas con eventos especiales, pero precios más altos.', 'Prepara el viaje con películas o novelas ambientadas en el destino.'] },
    misterio: { nombre: 'Misterio y enigmas', emoji: '🕵️', kw: 'misterio enigmas leyendas lugares misteriosos', en: 'mystery tour unexplained legends', comer: 'restaurante temático misterio', bar: 'bar temático misterio speakeasy detectives', aloj: 'hotel con leyenda misteriosa', eventos: 'cena con misterio juego de detectives murder mystery escape room',
      destinos: ['Londres', 'Edimburgo', 'Praga', 'Toledo', 'Valencia (Grial)', 'Santiago de Compostela', 'Loch Ness (Escocia)', 'Roswell (EE. UU.)', 'Nazca (Perú)', 'Stonehenge (Reino Unido)', 'Rennes-le-Château (Francia)', 'Barcelona'],
      ideas: ['Cenas con misterio (murder mystery): un crimen teatralizado que resolvéis mientras cenáis.', 'Escape rooms y juegos de detectives por la ciudad (city games, gymkanas con pistas).', 'Rutas de leyendas, crímenes históricos y lugares inexplicables, mejor al anochecer.', 'Busca museos de lo insólito, sociedades secretas, templarios y enigmas arqueológicos del destino.', 'Consulta foros y redes: los viajeros comparten experiencias de misterio que no salen en las guías.'] },
    medieval: { nombre: 'Historia y medieval', emoji: '🏰', kw: 'castillos medieval historia', en: 'castle medieval history tour', comer: 'restaurante medieval', bar: 'taberna medieval', aloj: 'parador castillo hotel histórico', eventos: 'mercado medieval recreación histórica',
      destinos: ['Ávila', 'Segovia', 'Toledo', 'Carcasona (Francia)', 'Brujas (Bélgica)', 'Edimburgo', 'Cracovia', 'Rothenburg (Alemania)', 'Sigüenza', 'Albarracín'],
      ideas: ['Duerme en un Parador o castillo-hotel.', 'Busca mercados medievales y recreaciones históricas en tus fechas.', 'Muchas murallas y castillos tienen visitas teatralizadas.'] },
    cine: { nombre: 'Cine y series', emoji: '🎬', kw: 'lugares de rodaje cine series', en: 'film locations tour', comer: 'restaurante temático cine', bar: 'bar temático películas', aloj: 'hotel temático cine', eventos: 'festival de cine estreno',
      destinos: ['Londres', 'Nueva York', 'Los Ángeles', 'Dubrovnik', 'Irlanda del Norte', 'Almería (Tabernas)', 'Girona', 'Peñíscola', 'Nueva Zelanda'],
      ideas: ['Busca tours por localizaciones de rodaje de tus series favoritas.', 'Estudios de cine visitables y museos del cine.', 'Mira si hay estrenos o festivales en tus fechas.'] },
    gastronomia: { nombre: 'Gastronomía', emoji: '🍽️', kw: 'gastronomía tapas mercados', en: 'food tour tasting', comer: 'restaurante típico mejor valorado', bar: 'bar de tapas', aloj: 'hotel gastronómico', eventos: 'jornadas gastronómicas feria',
      destinos: ['San Sebastián', 'Bilbao', 'Logroño', 'Sevilla', 'Lyon', 'Bolonia', 'Oporto', 'Tokio', 'Ciudad de México', 'Lima'],
      ideas: ['Reserva restaurantes con antelación: los más buscados se llenan semanas antes.', 'Haz un food tour el primer día para orientarte.', 'Visita los mercados de abastos por la mañana.'] },
    vino: { nombre: 'Vino y enoturismo', emoji: '🍷', kw: 'bodegas enoturismo cata', en: 'wine tasting tour', comer: 'restaurante en bodega', bar: 'vinoteca', aloj: 'hotel bodega enoturismo', eventos: 'feria del vino vendimia',
      destinos: ['La Rioja', 'Ribera del Duero', 'Priorat', 'Jerez', 'Burdeos', 'Toscana', 'Valle del Duero (Portugal)', 'Mendoza'],
      ideas: ['Si vais en coche, designad conductor o contratad un tour con transporte.', 'Septiembre–octubre: vendimia y fiestas del vino.'] },
    naturaleza: { nombre: 'Naturaleza y aventura', emoji: '🏔️', kw: 'rutas senderismo naturaleza aventura', en: 'hiking adventure tour', comer: 'restaurante de montaña', bar: 'refugio', aloj: 'cabañas en la naturaleza', eventos: 'actividades de aventura',
      destinos: ['Picos de Europa', 'Pirineo aragonés', 'Sierra de Gredos', 'Islandia', 'Dolomitas', 'Fiordos noruegos', 'Azores', 'Asturias'],
      ideas: ['Revisa la previsión del tiempo y los permisos de acceso a parques.', 'Algunas rutas requieren reserva previa (cupo diario).'] },
    navidad: { nombre: 'Navidad', emoji: '🎄', kw: 'mercadillos de navidad luces navideñas', en: 'christmas market tour', comer: 'restaurante menú navideño', bar: 'mercado de navidad', aloj: 'hotel con encanto centro', eventos: 'mercadillo navideño belén cabalgata',
      destinos: ['Estrasburgo', 'Colmar', 'Viena', 'Núremberg', 'Praga', 'Vigo', 'Madrid', 'Laponia (Rovaniemi)'],
      ideas: ['Los mercadillos suelen abrir desde finales de noviembre.', 'Las luces de Vigo y Madrid se encienden a finales de noviembre o principios de diciembre.'] },
    arte: { nombre: 'Arte y museos', emoji: '🎨', kw: 'museos arte galerías', en: 'art museum guided tour', comer: 'restaurante de diseño', bar: 'café histórico', aloj: 'hotel boutique de diseño', eventos: 'exposiciones temporales',
      destinos: ['Madrid', 'Bilbao', 'Florencia', 'París', 'Ámsterdam', 'Viena', 'Nueva York', 'Barcelona'],
      ideas: ['Compra entradas con horario para evitar colas.', 'Muchos museos tienen horas o días gratuitos.'] }
  };

  // Lugares destacados (seleccionados a mano) por temática y zona
  const DESTACADOS = {
    terror: [
      { zona: ['londres', 'london', 'reino unido', 'inglaterra'], lugares: [
        ['The London Dungeon', 'Espectáculo de terror con actores sobre la historia más oscura de Londres (South Bank).', 'lugar'],
        ['Ruta de Jack el Destripador', 'Paseo guiado nocturno por Whitechapel, escenario de los crímenes de 1888.', 'ruta'],
        ['Cementerio de Highgate', 'Cementerio victoriano gótico; la parte oeste solo se visita con guía.', 'lugar'],
        ['Torre de Londres', 'Prisión y lugar de ejecuciones; leyendas de fantasmas como Ana Bolena.', 'lugar'],
        ['Ghost bus / tours de fantasmas', 'Recorridos teatralizados por el Londres encantado.', 'ruta']] },
      { zona: ['edimburgo', 'edinburgh', 'escocia'], lugares: [
        ['The Real Mary King\'s Close', 'Callejones subterráneos del siglo XVII bajo la Royal Mile.', 'lugar'],
        ['Edinburgh Vaults', 'Bóvedas bajo el South Bridge, famosas por sus tours de fantasmas.', 'ruta'],
        ['Greyfriars Kirkyard', 'Cementerio con el mausoleo de Mackenzie y tours nocturnos.', 'lugar'],
        ['Edinburgh Dungeon', 'Espectáculo de terror sobre la historia escocesa.', 'lugar']] },
      { zona: ['rumania', 'rumanía', 'transilvania', 'carpatos', 'cárpatos', 'bran', 'brasov', 'brașov', 'sighisoara', 'bucarest'], lugares: [
        ['Castillo de Bran', 'El “castillo de Drácula”, cerca de Brașov, en los Cárpatos.', 'lugar'],
        ['Sighișoara', 'Ciudadela medieval y casa natal de Vlad Țepeș, el Empalador.', 'lugar'],
        ['Castillo de Poienari', 'Fortaleza de Vlad Țepeș en lo alto de la carretera Transfăgărășan (unos 1.500 escalones).', 'lugar'],
        ['Bosque de Hoia-Baciu', 'Junto a Cluj-Napoca, conocido como uno de los bosques “más encantados” del mundo; hay tours nocturnos.', 'ruta'],
        ['Paso de Borgo (Tihuța)', 'Paso de los Cárpatos donde Bram Stoker situó el castillo de Drácula.', 'lugar'],
        ['Tour de Drácula por Transilvania', 'Rutas guiadas de varios días por los lugares de la leyenda.', 'ruta']] },
      { zona: ['praga', 'prague', 'kutna hora', 'chequia', 'república checa'], lugares: [
        ['Osario de Sedlec (Kutná Hora)', 'Capilla decorada con los huesos de miles de personas, a 1 h de Praga.', 'lugar'],
        ['Tour de fantasmas y leyendas de Praga', 'Recorrido nocturno por la Ciudad Vieja: el Golem, el reloj astronómico…', 'ruta'],
        ['Museo de la Tortura de Praga', 'Instrumentos de tortura medievales.', 'lugar']] },
      { zona: ['paris', 'parís', 'francia'], lugares: [
        ['Catacumbas de París', 'Osario subterráneo con los restos de millones de parisinos; conviene reservar hora.', 'lugar'],
        ['Cementerio de Père-Lachaise', 'Cementerio monumental con tumbas célebres y rutas guiadas.', 'ruta'],
        ['Tour de los misterios de París', 'Leyendas, crímenes y fantasmas de la ciudad.', 'ruta']] },
      { zona: ['palermo', 'sicilia', 'italia'], lugares: [
        ['Catacumbas de los Capuchinos (Palermo)', 'Miles de cuerpos momificados expuestos con sus ropas.', 'lugar']] },
      { zona: ['salem', 'massachusetts', 'boston'], lugares: [
        ['Salem Witch Museum', 'Museo sobre los juicios de brujas de 1692.', 'lugar'],
        ['Tours de brujas de Salem', 'Especialmente populares en octubre.', 'ruta']] },
      { zona: ['toledo'], lugares: [
        ['Ruta de leyendas de Toledo', 'Rutas guiadas nocturnas por leyendas, misterios y el Toledo subterráneo.', 'ruta'],
        ['Cuevas de Hércules', 'Espacio subterráneo ligado a la leyenda de los tesoros de Toledo.', 'lugar']] },
      { zona: ['zugarramurdi', 'navarra', 'baztan', 'baztán'], lugares: [
        ['Cuevas de Zugarramurdi', 'Lugar de los akelarres y del proceso de la Inquisición de 1610.', 'lugar'],
        ['Museo de las Brujas', 'Historia de la brujería y del proceso de Logroño.', 'lugar']] },
      { zona: ['belchite', 'zaragoza', 'aragon', 'aragón'], lugares: [
        ['Pueblo viejo de Belchite', 'Pueblo en ruinas desde la Guerra Civil; visitas guiadas diurnas y nocturnas.', 'ruta']] },
      { zona: ['trasmoz', 'moncayo'], lugares: [
        ['Trasmoz, pueblo de brujas', 'El pueblo “excomulgado y maldito”, con su castillo y el Museo de la Brujería.', 'lugar']] },
      { zona: ['madrid'], lugares: [
        ['Ruta de fantasmas y leyendas de Madrid', 'Paseo nocturno por el Madrid de los Austrias y sus casas encantadas.', 'ruta'],
        ['Palacio de Linares (Casa de América)', 'Palacio famoso por la leyenda de Raimundita.', 'lugar']] },
      { zona: ['barcelona'], lugares: [
        ['Ruta de la Barcelona misteriosa', 'Leyendas, crímenes y fantasmas del Barrio Gótico.', 'ruta']] }
    ],
    misterio: [
      { zona: ['londres', 'london'], lugares: [
        ['Sherlock Holmes Museum', 'Casa-museo en el 221B de Baker Street.', 'lugar'],
        ['Ruta de Jack el Destripador', 'Paseo guiado nocturno por Whitechapel siguiendo el caso sin resolver.', 'ruta'],
        ['The Sherlock Holmes Experience / juegos de detectives', 'Experiencias y city games para resolver un caso por Londres.', 'ruta']] },
      { zona: ['edimburgo', 'edinburgh', 'escocia', 'loch ness', 'inverness'], lugares: [
        ['Lago Ness y castillo de Urquhart', 'El misterio de Nessie, con cruceros por el lago.', 'lugar'],
        ['The Real Mary King\'s Close', 'Calles subterráneas con historias de peste y misterio.', 'lugar'],
        ['Capilla de Rosslyn', 'Capilla del siglo XV llena de símbolos, templarios y enigmas.', 'lugar']] },
      { zona: ['toledo'], lugares: [
        ['Toledo misterioso y subterráneo', 'Cuevas de Hércules, baños árabes y leyendas de la ciudad de las tres culturas.', 'ruta']] },
      { zona: ['valencia'], lugares: [
        ['Santo Cáliz (Catedral de Valencia)', 'La copa que la tradición identifica con el Santo Grial.', 'lugar']] },
      { zona: ['praga', 'prague'], lugares: [
        ['Leyenda del Golem y barrio judío', 'Ruta por Josefov y la sinagoga Vieja-Nueva.', 'ruta'],
        ['Reloj astronómico y alquimistas', 'Callejón del Oro y museo de alquimistas y magos.', 'lugar']] },
      { zona: ['madrid'], lugares: [
        ['Madrid misterioso', 'Rutas de crímenes, casas encantadas y leyendas del Madrid de los Austrias.', 'ruta']] },
      { zona: ['barcelona'], lugares: [
        ['Barcelona de los enigmas', 'Leyendas, alquimia y símbolos del Barrio Gótico.', 'ruta']] }
    ]
  };

  function tema(v) {
    if (!v || !v.tematica) return null;
    if (v.tematica === 'personalizada') {
      const t = (v.tematicaTexto || 'temático').trim();
      return { nombre: t, emoji: '✨', kw: t, en: t + ' tour', comer: 'restaurante temático ' + t, bar: 'bar temático ' + t, aloj: 'hotel temático ' + t, eventos: t + ' eventos', destinos: [], ideas: ['Usa palabras concretas en la temática (p. ej. “Harry Potter”, “Egipto antiguo”, “jazz”) para afinar las búsquedas.'] };
    }
    return TEMAS[v.tematica] || null;
  }

  function destacados(v, destino) {
    const lista = DESTACADOS[v.tematica] || [];
    const d = norm(destino + ' ' + (v.detalles || ''));
    return lista.filter(z => z.zona.some(k => d.includes(norm(k)))).flatMap(z => z.lugares);
  }

  function busquedas(v, destino) {
    const t = tema(v); if (!t) return [];
    const dest = destino || '';
    const mes = v.ida ? new Date(v.ida + 'T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : '';
    return [
      { grupo: 'Lugares que visitar', items: [
        { nombre: 'Lugares ' + t.nombre.toLowerCase(), nota: 'Los imprescindibles de la temática en ' + dest + '.', url: google(`lugares ${t.kw} que visitar en ${dest}`) },
        { nombre: 'En el mapa', nota: 'Lugares de la temática en Google Maps, con opiniones y horarios.', url: maps(`${t.kw.split(' ')[0]} ${dest}`) },
        { nombre: 'YouTube', nota: 'Vídeos de viajeros sobre la temática en el destino.', url: 'https://www.youtube.com/results?search_query=' + enc(dest + ' ' + t.kw.split(' ').slice(0, 2).join(' ')) },
        { nombre: 'Blogs de viajes', nota: 'Rutas y lugares contados por blogueros.', url: google(`blog ${t.kw.split(' ').slice(0, 2).join(' ')} ${dest} ruta lugares`) },
        { nombre: 'Tripadvisor', nota: 'Atracciones valoradas por viajeros.', url: google(`site:tripadvisor.es ${t.kw} ${dest}`) }] },
      { grupo: 'Rutas temáticas con guía', items: [
        { nombre: 'GetYourGuide', nota: 'Tours guiados con reserva y cancelación gratis.', url: `https://www.getyourguide.es/s/?q=${enc(dest + ' ' + t.en)}&date_from=${v.ida || ''}&date_to=${v.vuelta || ''}` },
        { nombre: 'Civitatis', nota: 'Rutas guiadas en español.', url: google(`site:civitatis.com ${dest} ${t.kw}`) },
        { nombre: 'Free tours y guías locales', nota: 'Rutas de guías locales, a veces “paga lo que quieras”.', url: google(`ruta guiada ${t.kw} ${dest} free tour`) }] },
      ...(v.tematica === 'terror' ? [{ grupo: 'Espectáculos, escape rooms y pasajes del terror', items: [
        { nombre: 'Escape rooms de terror', nota: 'Salas de escape de terror cerca del destino, con teléfono, opiniones y web para reservar.', url: maps(`escape room terror ${dest}`) },
        { nombre: 'Escape Room Lover', etiqueta: 'Ranking', nota: 'Directorio con valoraciones de escape rooms por nivel de miedo.', url: google(`site:escaperoomlover.com terror ${dest}`) },
        { nombre: 'Pasajes del terror', nota: 'Pasajes y casas del terror con actores.', url: maps(`pasaje del terror ${dest}`) },
        { nombre: 'Espectáculos de terror', nota: 'Teatro de terror, shows inmersivos y experiencias de miedo en tus fechas.', url: google(`espectáculo teatro de terror inmersivo ${dest} ${mes}`) },
        { nombre: 'Entradas (Atrápalo)', nota: 'Entradas con descuento para espectáculos y experiencias.', url: google(`site:atrapalo.com terror ${dest}`) },
        { nombre: 'Entradas (Ticketmaster)', nota: 'Espectáculos y eventos con entradas oficiales.', url: `https://www.ticketmaster.es/search?q=${enc('terror ' + dest)}` },
        { nombre: 'Experiencias internacionales', nota: 'Haunted houses, horror shows y ghost experiences (fuera de España).', url: google(`haunted house horror experience escape room ${dest} tickets`) },
        { nombre: 'Festivales y eventos de terror', nota: 'Festivales de cine de terror, Halloween y noches temáticas.', url: google(`festival terror halloween evento ${dest} ${mes}`) }] }] : v.tematica === 'misterio' ? [{ grupo: 'Escape rooms, cenas con misterio y juegos de detectives', items: [
        { nombre: 'Escape rooms', nota: 'Salas de escape cerca del destino, con opiniones y web para reservar.', url: maps(`escape room ${dest}`) },
        { nombre: 'Cenas con misterio', nota: 'Cenas espectáculo con un crimen que resolver (murder mystery).', url: google(`cena con misterio murder mystery ${dest}`) },
        { nombre: 'Juegos de detectives por la ciudad', nota: 'City games y gymkanas con pistas al aire libre.', url: google(`juego de detectives por la ciudad city game ${dest}`) },
        { nombre: 'Rutas de leyendas y enigmas', nota: 'Visitas guiadas de misterio, crímenes y leyendas.', url: google(`ruta guiada misterio leyendas enigmas ${dest}`) },
        { nombre: 'Entradas (Fever)', nota: 'Experiencias inmersivas y planes originales.', url: google(`site:feverup.com misterio ${dest}`) }] }] : [{ grupo: 'Experiencias y espectáculos', items: [
        { nombre: 'Experiencias temáticas', nota: 'Escape rooms, talleres y experiencias de la temática.', url: maps(`${t.kw.split(' ')[0]} experiencia ${dest}`) },
        { nombre: 'Espectáculos', nota: 'Espectáculos relacionados con la temática en tus fechas.', url: google(`espectáculo ${t.kw} ${dest} ${mes}`) }] }]),
      { grupo: 'Lo que cuentan en foros, redes y noticias', items: [
        { nombre: 'Foros de viajeros', nota: 'Reddit, Tripadvisor, Los Viajeros y Minube: experiencias reales y consejos.', url: google(`${t.kw.split(' ').slice(0, 2).join(' ')} ${dest} (site:reddit.com OR site:tripadvisor.es OR site:losviajeros.com OR site:minube.com)`) },
        { nombre: 'Redes sociales', nota: 'Publicaciones de Instagram, TikTok y Facebook sobre la temática en el destino.', url: google(`${t.kw.split(' ').slice(0, 2).join(' ')} ${dest} (site:instagram.com OR site:tiktok.com OR site:facebook.com)`) },
        { nombre: 'Noticias', nota: 'Novedades, aperturas y eventos recientes.', url: 'https://www.google.com/search?hl=es&tbm=nws&q=' + enc(`${t.kw.split(' ').slice(0, 2).join(' ')} ${dest}`) },
        { nombre: 'A nivel mundial (inglés)', nota: 'Lo que recomiendan viajeros de todo el mundo.', url: google(`best ${t.en} ${dest} reddit`) }] },
      { grupo: 'Dónde comer o cenar', items: [
        { nombre: 'Restaurantes temáticos', nota: 'Restaurantes ambientados en la temática.', url: maps(`${t.comer} ${dest}`) },
        { nombre: 'Bares y locales temáticos', nota: 'Bares y cafés con ambientación especial.', url: maps(`${t.bar} ${dest}`) },
        { nombre: 'Recomendaciones', nota: 'Artículos y blogs con locales temáticos.', url: google(`${t.comer} en ${dest} recomendaciones`) },
        { nombre: 'TheFork', nota: 'Reserva mesa con descuentos.', url: google(`site:thefork.es ${dest} ${t.comer}`) }] },
      { grupo: 'Dormir y eventos', items: [
        { nombre: 'Alojamiento temático', nota: 'Hoteles con encanto relacionados con la temática.', url: google(`${t.aloj} ${dest}`) },
        { nombre: 'Eventos en tus fechas', nota: 'Festivales, espectáculos y eventos de la temática.', url: google(`${t.eventos} ${dest} ${mes}`) },
        { nombre: 'Para prepararte', nota: 'Libros, películas y documentales ambientados en el destino.', url: google(`películas libros ${t.kw.split(' ')[0]} ambientados en ${dest}`) }] }
    ];
  }

  window.Temas = { TEMAS, tema, destacados, busquedas };
})();
