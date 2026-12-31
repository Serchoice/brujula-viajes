// Buscadores: genera enlaces de búsqueda ya rellenados con los datos del viaje
/* global window */
(function () {
  const enc = encodeURIComponent;
  const IATA = {
    'madrid': 'MAD', 'barcelona': 'BCN', 'valencia': 'VLC', 'sevilla': 'SVQ', 'malaga': 'AGP', 'bilbao': 'BIO', 'alicante': 'ALC',
    'palma': 'PMI', 'palma de mallorca': 'PMI', 'mallorca': 'PMI', 'ibiza': 'IBZ', 'menorca': 'MAH', 'tenerife': 'TFS', 'gran canaria': 'LPA',
    'las palmas': 'LPA', 'lanzarote': 'ACE', 'fuerteventura': 'FUE', 'la palma': 'SPC', 'santiago de compostela': 'SCQ', 'santiago': 'SCQ',
    'vigo': 'VGO', 'a coruna': 'LCG', 'coruna': 'LCG', 'asturias': 'OVD', 'oviedo': 'OVD', 'santander': 'SDR', 'zaragoza': 'ZAZ',
    'granada': 'GRX', 'almeria': 'LEI', 'murcia': 'RMU', 'jerez': 'XRY', 'valladolid': 'VLL', 'san sebastian': 'EAS', 'vitoria': 'VIT',
    'pamplona': 'PNA', 'girona': 'GRO', 'reus': 'REU', 'menorca mahon': 'MAH', 'badajoz': 'BJZ', 'leon': 'LEN', 'logrono': 'RJL',
    'londres': 'LON', 'paris': 'PAR', 'roma': 'ROM', 'milan': 'MIL', 'lisboa': 'LIS', 'oporto': 'OPO', 'berlin': 'BER', 'munich': 'MUC',
    'amsterdam': 'AMS', 'bruselas': 'BRU', 'dublin': 'DUB', 'edimburgo': 'EDI', 'praga': 'PRG', 'viena': 'VIE', 'budapest': 'BUD',
    'atenas': 'ATH', 'estambul': 'IST', 'copenhague': 'CPH', 'estocolmo': 'STO', 'oslo': 'OSL', 'helsinki': 'HEL', 'zurich': 'ZRH',
    'ginebra': 'GVA', 'venecia': 'VCE', 'florencia': 'FLR', 'napoles': 'NAP', 'cracovia': 'KRK', 'varsovia': 'WAW', 'marrakech': 'RAK',
    'nueva york': 'NYC', 'new york': 'NYC', 'miami': 'MIA', 'cancun': 'CUN', 'mexico': 'MEX', 'buenos aires': 'BUE', 'bogota': 'BOG',
    'lima': 'LIM', 'tokio': 'TYO', 'bangkok': 'BKK', 'dubai': 'DXB', 'el cairo': 'CAI', 'reikiavik': 'REK', 'malta': 'MLA', 'niza': 'NCE'
  };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(',')[0].trim();
  const iata = (codigo, ciudad) => (codigo && codigo.trim().toUpperCase()) || IATA[norm(ciudad)] || '';
  const yymmdd = d => d ? d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) : '';
  const fechaLarga = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const google = q => 'https://www.google.com/search?hl=es&q=' + enc(q);

  const SERVICIOS_TXT = { chimenea: 'chimenea', piscina: 'piscina', wifi: 'wifi', spa: 'spa', desayuno: 'desayuno incluido', bano: 'baño privado', parking: 'parking privado' };
  const TIPO_TXT = { hotel: 'hotel', cabanas: 'cabañas', camping: 'camping', rural: 'casa rural', apartamento: 'apartamento', pension: 'pensión', hostal: 'hostal' };

  function ctx(v, destino) {
    const dest = destino || (v.destinos && v.destinos[0]) || '';
    const g = Calc.grupo(v), adultos = g.adultos, habs = g.habs;
    return {
      dest, origen: v.origen || '', ida: v.ida || '', vuelta: v.vuelta || '', adultos, habs, ninos: g.ninos, edades: g.edades, v,
      kNinos: g.ninos ? '/' + g.ninos + 'children-' + g.edades.join('-') : '', kNinosVuelo: g.ninos ? '/children-' + g.edades.join('-') : '',
      oIata: iata(v.iataOrigen, v.origen), dIata: iata(destino ? '' : v.iataDestino, dest),
      servicios: (v.servicios || []).map(s => SERVICIOS_TXT[s]).filter(Boolean),
      tipos: Calc.tiposAloj(v), tipo: Calc.tiposAloj(v).map(t => TIPO_TXT[t]).filter(Boolean).join(' o ') || 'alojamiento', pmin: v.precioModo === 'rango' ? +v.precioMin || 0 : 0, pmax: v.precioModo === 'rango' ? +v.precioMax || 0 : 0
    };
  }

  // Cada proveedor: { nombre, nota, url, etiqueta? }
  const P = {
    alojamiento(v, destino) {
      const c = ctx(v, destino);
      const extras = c.servicios.join(' ');
      const nflt = c.pmax ? '&nflt=' + enc('price=EUR-' + (c.pmin || 0) + '-' + c.pmax + '-1') : '';
      const list = [
        { nombre: 'Booking.com', etiqueta: 'Más barato primero', nota: 'Hoteles, apartamentos y casas. Ordenado por precio; filtra los servicios en la columna izquierda.',
          url: Calc.urlBooking(v, c.dest, '&order=price' + nflt) },
        { nombre: 'Quehoteles.com', etiqueta: 'Muchos alojamientos', quehoteles: true, nota: 'Buscador con muchísimos hoteles y apartamentos. Se abre ya con tu destino, fechas y viajeros para reservar ahí mismo.', url: 'https://www.quehoteles.com' },
        { nombre: 'Kayak Hoteles', etiqueta: 'Comparador', nota: 'Compara el mismo hotel en muchas webs de reserva a la vez.',
          url: `https://www.kayak.es/hotels/${enc(c.dest)}/${c.ida}/${c.vuelta}/${c.adultos}adults${c.kNinos}?sort=price_a` },
        { nombre: 'Google Hoteles', etiqueta: 'Comparador', nota: 'Muestra precios de varias webs y enlaza a la web propia del establecimiento.',
          url: `https://www.google.com/travel/search?hl=es&q=${enc(c.tipo + ' en ' + c.dest + ' ' + extras)}` },
        { nombre: 'Airbnb', nota: 'Apartamentos, casas y cabañas de particulares.',
          url: `https://www.airbnb.es/s/${enc(c.dest)}/homes?checkin=${c.ida}&checkout=${c.vuelta}&adults=${c.adultos}${c.ninos ? '&children=' + c.ninos : ''}${c.pmin ? '&price_min=' + c.pmin : ''}${c.pmax ? '&price_max=' + c.pmax : ''}` },
        { nombre: 'Escapada Rural', nota: 'Casas rurales y cabañas en España.', url: google(`site:escapadarural.com ${c.tipo} ${c.dest} ${extras}`) },
        { nombre: 'Clubrural', nota: 'Alojamientos rurales con opiniones.', url: google(`site:clubrural.com ${c.tipo} ${c.dest} ${extras}`) },
        { nombre: 'Campings', nota: 'Campings, bungalows y glamping.', url: google(`camping bungalow ${c.dest} ${extras} reservar`) },
        { nombre: 'Web propia del alojamiento', etiqueta: 'Suele ser más barato', nota: 'Busca webs oficiales: a veces ofrecen mejor precio o regalos reservando directo.',
          url: google(`${c.tipo} ${c.dest} ${extras} web oficial reserva directa`) },
        { nombre: 'Cupones de alojamiento', etiqueta: 'Cupones', nota: 'Códigos de descuento vigentes para Booking, Airbnb, etc.',
          url: google(`código descuento ${c.tipo} booking airbnb ${new Date().toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}`) }
      ];
      if (c.tipos.includes('camping')) list.unshift(list.splice(6, 1)[0]);
      if (c.tipos.includes('rural') || c.tipos.includes('cabanas')) list.unshift(...list.splice(c.tipos.includes('camping') ? 5 : 4, 2));
      return list;
    },

    vuelos(v, destino) {
      const c = ctx(v, destino);
      const ruta = c.oIata && c.dIata;
      const q = `Flights from ${c.origen} to ${c.dest} on ${c.ida}` + (c.vuelta ? ` through ${c.vuelta}` : ' one way') + ` ${c.adultos} adults` + (c.ninos ? ` ${c.ninos} children` : '');
      const list = [
        { nombre: 'Google Flights', etiqueta: 'Más barato', nota: 'Calendario de precios, horarios de salida/llegada y aviso de bajadas.',
          url: `https://www.google.com/travel/flights?hl=es&curr=EUR&q=${enc(q)}` },
        { nombre: 'Skyscanner', etiqueta: 'Comparador', nota: ruta ? 'Compara aerolíneas y agencias. Puedes ver “mes más barato”.' : 'Indica los códigos de aeropuerto en el viaje para rellenar la búsqueda.',
          url: ruta ? `https://www.skyscanner.es/transporte/vuelos/${c.oIata.toLowerCase()}/${c.dIata.toLowerCase()}/${yymmdd(c.ida)}/${c.vuelta ? yymmdd(c.vuelta) + '/' : ''}?adultsv2=${c.adultos}${c.ninos ? '&childrenv2=' + c.edades.join('%7C') : ''}&cabinclass=economy&rtn=${c.vuelta ? 1 : 0}` : 'https://www.skyscanner.es/' },
        { nombre: 'Kayak', nota: 'Ordenado por precio, con filtros de escalas y horarios.',
          url: ruta ? `https://www.kayak.es/flights/${c.oIata}-${c.dIata}/${c.ida}${c.vuelta ? '/' + c.vuelta : ''}/${c.adultos}adults${c.kNinosVuelo}?sort=price_a` : 'https://www.kayak.es/flights' },
        { nombre: 'Momondo', nota: 'Suele encontrar combinaciones de aerolíneas distintas más baratas.',
          url: ruta ? `https://www.momondo.es/flight-search/${c.oIata}-${c.dIata}/${c.ida}${c.vuelta ? '/' + c.vuelta : ''}/${c.adultos}adults${c.kNinosVuelo}?sort=price_a` : 'https://www.momondo.es/' },
        { nombre: 'Ryanair', nota: 'Low cost. La selección de asientos juntos se paga aparte.', url: 'https://www.ryanair.com/es/es' },
        { nombre: 'Vueling', nota: 'Low cost con tarifas que incluyen asiento.', url: 'https://www.vueling.com/es' },
        { nombre: 'Iberia', nota: 'Selección de asiento al reservar o en el check-in.', url: 'https://www.iberia.com/es/' },
        { nombre: 'Cupones de vuelos', etiqueta: 'Cupones', nota: 'Códigos descuento y promociones de aerolíneas.', url: google('código descuento vuelos aerolínea ' + new Date().getFullYear()) }
      ];
      return list;
    },

    trenes(v, destino) {
      const c = ctx(v, destino);
      const cuando = fechaLarga(c.ida);
      return [
        { nombre: 'Google (horarios de tren)', etiqueta: 'Vista rápida', nota: 'Horarios, duración y trenes directos para la fecha indicada.', url: google(`tren ${c.origen} ${c.dest} ${cuando}`) },
        { nombre: 'Trainline', etiqueta: 'Comparador', nota: 'Compara Renfe, Iryo y Ouigo. Filtro “solo directos”.', url: 'https://www.thetrainline.com/es' },
        { nombre: 'Omio', nota: 'Compara tren, autobús y avión en una sola búsqueda.', url: 'https://www.omio.es/' },
        { nombre: 'Renfe (AVE, Avlo, Alvia, Media Distancia)', etiqueta: 'Asientos juntos', nota: 'Al comprar puedes elegir asiento en el plano del coche para ir juntos.', url: 'https://www.renfe.com/es/es' },
        { nombre: 'Iryo', etiqueta: 'Alta velocidad', nota: 'Alta velocidad; permite elegir asiento.', url: 'https://iryo.eu/es/home' },
        { nombre: 'Ouigo', etiqueta: 'Low cost', nota: 'Alta velocidad low cost; el asiento elegido se paga aparte.', url: 'https://www.ouigo.com/es/' },
        { nombre: 'Trenes internacionales', nota: 'Rail Europe / SNCF Connect para Francia y Europa.', url: 'https://www.sncf-connect.com/es-es' },
        { nombre: 'Ofertas y descuentos de tren', etiqueta: 'Cupones', nota: 'Tarjetas, abonos y promociones vigentes.', url: google('ofertas billetes tren descuento ' + new Date().getFullYear()) }
      ];
    },

    coche(v, destino) {
      const c = ctx(v, destino);
      const lugar = v.alquilerLugar === 'origen' ? c.origen : c.dest;
      return [
        { nombre: 'Kayak Coches', etiqueta: 'Precio total', nota: 'Compara agencias; muestra precio total con tasas.', url: `https://www.kayak.es/cars/${enc(lugar)}/${v.alquilerIda || c.ida}/${v.alquilerVuelta || c.vuelta}?sort=price_a` },
        { nombre: 'DiscoverCars', etiqueta: 'Seguro completo', nota: 'Precio final con seguro a todo riesgo opcional.', url: 'https://www.discovercars.com/es' },
        { nombre: 'Rentalcars', nota: 'Gran oferta de agencias en aeropuertos y estaciones.', url: 'https://www.rentalcars.com/es/' },
        { nombre: 'Google', nota: 'Agencias locales cerca de ' + lugar + '.', url: google(`alquiler coche ${lugar} ${fechaLarga(v.alquilerIda || c.ida)} precio total`) },
        { nombre: 'Cupones de alquiler', etiqueta: 'Cupones', nota: 'Códigos descuento de agencias de alquiler.', url: google('código descuento alquiler coche ' + new Date().getFullYear()) }
      ];
    },

    actividades(v, destino) {
      const c = ctx(v, destino);
      const mes = c.ida ? new Date(c.ida + 'T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : '';
      return [
        { nombre: 'GetYourGuide', etiqueta: 'Reservar', nota: 'Tours, entradas y visitas guiadas con cancelación gratis.', url: `https://www.getyourguide.es/s/?q=${enc(c.dest)}&date_from=${c.ida}&date_to=${c.vuelta}` },
        { nombre: 'Civitatis', etiqueta: 'En español', nota: 'Visitas guiadas y free tours en español.', url: google(`site:civitatis.com ${c.dest}`) },
        { nombre: 'Tiqets', nota: 'Entradas a museos y monumentos sin colas.', url: `https://www.tiqets.com/es/search?q=${enc(c.dest)}` },
        { nombre: 'Museos', nota: 'Museos y horarios, incluidos días gratuitos.', url: google(`museos ${c.dest} entradas horarios días gratis`) },
        { nombre: 'Eventos y espectáculos', nota: 'Conciertos, teatro y espectáculos en tus fechas.', url: google(`eventos espectáculos ${c.dest} ${mes}`) },
        { nombre: 'Ticketmaster', nota: 'Conciertos y grandes espectáculos.', url: `https://www.ticketmaster.es/search?q=${enc(c.dest)}` },
        { nombre: 'Parques temáticos', nota: 'Parques temáticos y de atracciones cercanos.', url: google(`parques temáticos cerca de ${c.dest} entradas oferta`) },
        { nombre: 'Experiencias de terror', etiqueta: 'Escalofríos', nota: 'Pasajes del terror, escape rooms y rutas de misterio.', url: google(`pasaje del terror escape room ruta misterio ${c.dest}`) }
      ];
    },

    chollos(v) {
      const o = v ? iata(v.iataOrigen, v.origen) : '';
      return [
        { nombre: 'Google Flights Explorar', etiqueta: 'Sin destino fijo', nota: 'Mapa con los destinos más baratos desde tu ciudad.', url: 'https://www.google.com/travel/explore?hl=es&curr=EUR' },
        { nombre: 'Skyscanner “A cualquier lugar”', etiqueta: 'Sin destino fijo', nota: 'Lista los destinos ordenados por precio.', url: o ? `https://www.skyscanner.es/transporte/vuelos/${o.toLowerCase()}/anywhere/` : 'https://www.skyscanner.es/' },
        { nombre: 'Kayak Explore', nota: 'Destinos según presupuesto.', url: o ? `https://www.kayak.es/explore/${o}` : 'https://www.kayak.es/explore' },
        { nombre: 'Viajeros Piratas', etiqueta: 'Chollos', nota: 'Errores de tarifa, paquetes y ofertas flash.', url: 'https://www.viajerospiratas.es/' },
        { nombre: 'Chollometro Viajes', etiqueta: 'Comunidad', nota: 'Ofertas votadas por la comunidad.', url: 'https://www.chollometro.com/grupo/viajes' },
        { nombre: 'Holidayguru', nota: 'Escapadas y paquetes vuelo + hotel.', url: 'https://www.holidayguru.es/' },
        { nombre: 'Travelzoo', nota: 'Selección semanal de ofertas.', url: 'https://www.travelzoo.com/es/' },
        { nombre: 'Escapadas Renfe y ofertas tren', nota: 'Promociones de alta velocidad.', url: google('ofertas renfe iryo ouigo billetes baratos esta semana') }
      ];
    }
  };

  window.Proveedores = P;
  window.ProvUtil = { iata, fechaLarga, IATA };
})();
