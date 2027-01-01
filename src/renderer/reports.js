// Cálculos de presupuesto e informes (resumen, detallado y para agente de viajes)
/* global window */
(function () {
  const CATS = {
    alojamiento: '🏨 Alojamiento', vuelo: '✈️ Vuelos', tren: '🚆 Tren', coche: '🚗 Coche de alquiler',
    traslado: '🚕 Traslados', actividad: '🎟️ Actividades y entradas', comida: '🍽️ Comidas', seguro: '🛡️ Seguro de viaje', otros: '📦 Otros'
  };
  const TRANSPORTE = { coche: 'Coche propio', alquiler: 'Coche de alquiler', tren: 'Tren', ave: 'Tren de alta velocidad', avion: 'Avión', publico: 'Transporte público' };
  const ALOJ = { hotel: 'Hotel', cabanas: 'Cabañas', camping: 'Camping', rural: 'Casa rural', apartamento: 'Apartamento', pension: 'Pensión', hostal: 'Hostal' };
  const SERV = { chimenea: 'Chimenea', piscina: 'Piscina', wifi: 'Wifi', spa: 'Spa', desayuno: 'Desayuno incluido', bano: 'Baño en la habitación', parking: 'Parking privado' };
  const MODOS = { total: 'Precio total', persona: 'Por persona', noche: 'Por noche', personaNoche: 'Por persona y noche' };
  const ESTADOS = { opcion: 'Opción', elegida: 'Elegida', reservada: 'Reservada' };
  const COMB = { gasolina95: 'Gasolina 95', gasolina98: 'Gasolina 98', diesel: 'Diésel', glp: 'GLP' };

  const tiposAloj = v => (Array.isArray(v.alojamientos) && v.alojamientos.length) ? v.alojamientos : (v.alojamiento ? [v.alojamiento] : ['hotel']);
  const eur = n => (isFinite(n) ? n : 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const fecha = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  // Paradas de una ruta con varios destinos: noches en cada una (0 = sin pernoctar) y sus fechas
  const masDias = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  function paradas(v) {
    const ds = (v.destinos || []).filter(Boolean), total = noches(v);
    if (ds.length <= 1) return ds.map(d => ({ destino: d, noches: total, ida: v.ida, vuelta: v.vuelta, i: 0 }));
    let ns = (v.nochesParada || []).slice(0, ds.length).map(x => Math.max(0, +x || 0));
    if (!v.nochesParada || ns.length < ds.length) { const base = Math.floor(total / ds.length); ns = ds.map((_, i) => base + (i === ds.length - 1 ? total - base * ds.length : 0)); }
    let d = v.ida; return ds.map((dest, i) => { const p = { destino: dest, noches: ns[i], ida: d, vuelta: d && masDias(d, ns[i]), i }; if (d) d = masDias(d, ns[i]); return p; });
  }
  // Copia del viaje con las fechas de una parada (para buscar alojamiento solo para esas noches)
  function vParada(v, i) { const ps = paradas(v); if (ps.length <= 1) return v; const p = ps[i || 0] || ps[0]; return Object.assign({}, v, { ida: p.ida, vuelta: p.vuelta, _parada: p }); }
  // Grupo de viajeros: adultos y niños con sus edades (para rellenar Booking, Airbnb, Google Hoteles, vuelos…)
  function grupo(v) {
    const total = Math.max(1, +v.personas || 1);
    const ninos = Math.max(0, Math.min(total - 1, +v.ninos || 0));
    const edades = Array.from({ length: ninos }, (_, i) => { const e = parseInt((v.edadesNinos || [])[i], 10); return isFinite(e) ? Math.max(0, Math.min(17, e)) : 8; });
    const habs = Math.max(1, +v.habitaciones || Math.ceil(total / Math.max(1, +v.personasHab || 2)));
    return { total, adultos: total - ninos, ninos, edades, habs };
  }
  const txtGrupo = v => { const g = grupo(v); return g.adultos + (g.adultos === 1 ? ' adulto' : ' adultos') + (g.ninos ? ', ' + g.ninos + (g.ninos === 1 ? ' niño' : ' niños') + ' (' + g.edades.join(', ') + ' años)' : ''); };
  // Búsqueda de Booking con destino, fechas, adultos, niños y edades, habitaciones, moneda e idioma
  function urlBooking(v, ss, extra) {
    const g = grupo(v), e = encodeURIComponent;
    return 'https://www.booking.com/searchresults.es.html?ss=' + e(ss || (v.destinos || [])[0] || '') + (v.ida ? '&checkin=' + v.ida : '') + (v.vuelta ? '&checkout=' + v.vuelta : '') +
      '&group_adults=' + g.adultos + '&group_children=' + g.ninos + g.edades.map(a => '&age=' + a).join('') + '&no_rooms=' + g.habs + '&selected_currency=EUR&lang=es' + (extra || '');
  }
  // Añade fechas y viajeros a un enlace de Booking o Airbnb que venga sin ellos (p. ej. ofertas de Google Hoteles)
  function completarEnlace(v, url) {
    const g = grupo(v);
    try {
      const u = new URL(url);
      if (/(^|\.)booking\.com$/.test(u.hostname)) {
        const set = (k, x) => { if (x !== '' && x != null) u.searchParams.set(k, x); };
        set('checkin', v.ida); set('checkout', v.vuelta); set('group_adults', g.adultos); set('group_children', g.ninos); set('no_rooms', g.habs); set('selected_currency', 'EUR'); set('lang', 'es');
        u.searchParams.delete('age'); g.edades.forEach(a => u.searchParams.append('age', a));
        return u.toString();
      }
      if (/(^|\.)airbnb\.[a-z.]+$/.test(u.hostname)) {
        if (v.ida) u.searchParams.set('check_in', v.ida); if (v.vuelta) u.searchParams.set('check_out', v.vuelta);
        u.searchParams.set('adults', g.adultos); if (g.ninos) u.searchParams.set('children', g.ninos);
        return u.toString();
      }
    } catch { /* enlace no válido */ }
    return url;
  }
  // Parámetros de viajeros para SerpApi
  const serpGrupo = v => { const g = grupo(v); return Object.assign({ adults: String(g.adultos) }, g.ninos ? { children: String(g.ninos), children_ages: g.edades.join(',') } : {}); };
  const noches = v => { if (!v.ida || !v.vuelta) return 0; return Math.max(0, Math.round((new Date(v.vuelta) - new Date(v.ida)) / 86400000)); };
  // Varios medios de transporte (combinaciones): v.transportes es la lista; v.transporte queda como el "principal" (compatibilidad)
  const PRIORIDAD_TR = ['avion', 'ave', 'tren', 'alquiler', 'coche', 'publico'];
  const enTramos = v => !!(window.Tramos && window.Tramos.enTramos(v));
  const trs = v => { const l = Array.isArray(v.transportes) && v.transportes.length ? v.transportes : (v.transporte ? [v.transporte] : []); return l.filter(k => TRANSPORTE[k]); };
  const principalTr = l => PRIORIDAD_TR.find(k => l.includes(k)) || l[0] || 'coche';
  const usa = (v, ...ks) => { const l = trs(v); return ks.some(k => l.includes(k)); };
  const usaCoche = v => usa(v, 'coche', 'alquiler');
  const txtTransportes = v => trs(v).map(k => TRANSPORTE[k]).join(' + ');

  function itemTotal(it, v) {
    const p = +it.precio || 0, per = Math.max(1, +v.personas || 1), n = Math.max(1, it.cat === 'alojamiento' && it.nochesParada != null ? +it.nochesParada : noches(v));
    return base(it, p, per, n) + extrasTotal(it);
  }
  function base(it, p, per, n) {
    switch (it.modo) {
      case 'persona': return p * per;
      case 'noche': return p * n;
      case 'personaNoche': return p * per * n;
      default: return p;
    }
  }
  // Costes aparte de un concepto (p. ej. el parking de Europa-Park, que no va en la entrada): importes fijos que se suman a su precio
  const extrasDe = it => (Array.isArray(it.extras) ? it.extras : []).filter(x => x && +x.importe > 0);
  const extrasTotal = it => extrasDe(it).reduce((s, x) => s + (+x.importe || 0), 0);
  const extrasTxt = it => extrasDe(it).map(x => x.concepto + ' ' + eur(+x.importe)).join(' · ');
  const extrasAtexto = it => extrasDe(it).map(x => x.concepto + ': ' + String(+x.importe).replace('.', ',')).join('\n');
  function extrasDeTexto(t) {
    return String(t || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(.*?)[\s:=\-–]*([\d]+(?:[.,]\d+)?)\s*(?:€|eur\w*)?\s*$/i);
      return m && m[1].trim() ? { concepto: m[1].trim().replace(/[:=\-–\s]+$/, ''), importe: +m[2].replace(',', '.') } : null;
    }).filter(Boolean);
  }

  const nrm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // Quita duplicados (el mismo alojamiento elegido dos veces, la misma actividad el mismo día…). Gana el reservado.
  function unicos(lst) {
    const m = new Map();
    for (const i of lst) { const k = i.cat + '|' + nrm(i.concepto) + (i.cat === 'alojamiento' ? '' : '|' + (i.fecha || '')); const p = m.get(k); if (!p || (i.estado === 'reservada' && p.estado !== 'reservada')) m.set(k, i); }
    return [...m.values()];
  }
  const CATS_TRANSPORTE = ['vuelo', 'tren', 'coche', 'traslado'];
  // Opción sin precio todavía (p. ej. agencia de alquiler encontrada sin tarifa): se muestra "Pendiente" en lugar de 0 €
  const pendiente = i => !(+i.precio) && (i.precioPendiente || /precio pendiente/i.test(i.notas || ''));
  const elegido = i => i.estado === 'elegida' || i.estado === 'reservada';
  const catVisible = (v, cat) => !CATS_TRANSPORTE.includes(cat) || (cat === 'vuelo' ? usa(v, 'avion') : cat === 'tren' ? usa(v, 'tren', 'ave') : cat === 'traslado' ? usa(v, 'avion', 'tren', 'ave') : usa(v, 'alquiler', 'avion', 'tren', 'ave'));
  // Km de ida y de vuelta (la vuelta es el último tramo cuando se vuelve al origen)
  function kmIdaVuelta(v) {
    const r = v.ruta; if (!r || !r.totalKm) return null;
    const t = r.tramos || [];
    const vuelve = usaCoche(v) && v.idaYVuelta !== 'no' && v.idaYVuelta !== false && t.length > 1 && nrm(t[t.length - 1].a) === nrm(v.origen);
    const vuelta = vuelve ? t[t.length - 1].km : 0;
    return { ida: r.totalKm - vuelta, vuelta, total: r.totalKm, vuelve, minIda: t.slice(0, vuelve ? -1 : undefined).reduce((s, x) => s + (x.min || 0), 0), minVuelta: vuelve ? t[t.length - 1].min : 0 };
  }
  const txtKm = v => { const k = kmIdaVuelta(v); if (!k) return ''; const ex = +v.kmExtra > 0 ? ' · + ' + Math.round(+v.kmExtra) + ' km intermedios' : ''; return (k.vuelve ? `Ida ${Math.round(k.ida)} km · Vuelta ${Math.round(k.vuelta)} km · Total estimado ${Math.round(k.total)} km` : `Ida ${Math.round(k.ida)} km (sin vuelta al origen)`) + ex; };
  function combustible(v) {
    const r = v.ruta, c = v.combustible || {};
    const extra = Math.max(0, +v.kmExtra || 0);
    if (!usaCoche(v) || !r || !r.totalKm) return null;
    const km = r.totalKm + extra, litros = km * (+c.consumo || 0) / 100;
    return { km, kmExtra: extra, litros, precio: +c.precio || 0, tipo: COMB[c.tipo] || 'Combustible', coste: litros * (+c.precio || 0), fuente: c.fuente || '', fecha: c.fecha || '' };
  }

  function presupuesto(v) {
    const items = v.items || [];
    const filas = [];
    const plan = window.Plan && window.Plan.planActivo(v);
    for (const [cat, label] of Object.entries(CATS)) {
      if (cat === 'comida' && plan && v.comidasCero) { filas.push({ cat, label: '🍽️ Comidas: no calculado, ten previsión', importe: 0, estimado: true, sinCalcular: true, n: 0 }); continue; }
      if (cat === 'comida' && plan) { const c = window.Plan.costeComidas(v); if (c.total) filas.push({ cat, label, importe: c.total, estimado: c.nLibre > 0, n: c.nAsig }); continue; }
      if (!catVisible(v, cat)) continue;
      const de = items.filter(i => i.cat === cat);
      if (!de.length) continue;
      const elegidos = unicos(de.filter(i => i.estado === 'elegida' || i.estado === 'reservada'));
      if (elegidos.length) filas.push({ cat, label, importe: elegidos.reduce((s, i) => s + itemTotal(i, v), 0), estimado: false, n: elegidos.length, pendiente: elegidos.some(pendiente) });
      else filas.push({ cat, label, importe: Math.min(...de.map(i => itemTotal(i, v))), estimado: true, n: 1 });
    }
    const comb = combustible(v);
    if (comb) filas.push({ cat: 'combustible', label: '⛽ Combustible (' + (kmIdaVuelta(v) && kmIdaVuelta(v).vuelve ? 'ida ' + Math.round(kmIdaVuelta(v).ida) + ' + vuelta ' + Math.round(kmIdaVuelta(v).vuelta) + ' km' : Math.round(comb.km - comb.kmExtra) + ' km') + (comb.kmExtra ? ' + ' + Math.round(comb.kmExtra) + ' km intermedios' : '') + ')', importe: comb.coste, estimado: true, n: 1 });
    if (enTramos(v) && window.Tramos.costePublico(v)) filas.push({ cat: 'publico', label: '🚇 Transporte público (metro, tren, autobús)', importe: window.Tramos.costePublico(v), estimado: true, n: 1 });
    if (!enTramos(v) && usa(v, 'avion', 'tren', 'ave') && v.combAlquiler && v.combAlquiler.coste) filas.push({ cat: 'combAlquiler', label: '⛽ Gasolina coche de alquiler (' + Math.round(v.combAlquiler.km) + ' km)', importe: v.combAlquiler.coste, estimado: true, n: 1 });
    if (usaCoche(v) && +v.peajes) filas.push({ cat: 'peajes', label: '🛣️ Peajes y aparcamientos', importe: +v.peajes, estimado: true, n: 1 });
    const total = filas.reduce((s, f) => s + f.importe, 0);
    return { filas, total, porPersona: total / Math.max(1, +v.personas || 1), noches: noches(v), comb };
  }

  // Fechas de recogida y entrega del coche de alquiler (informe para la agencia: solo interesan estas)
  function textoAlquiler(v) {
    const al = enTramos(v) && window.Tramos.alquilerInfo ? window.Tramos.alquilerInfo(v) : null;
    const a = al ? al.ida : (v.alquilerIda || v.ida), b = al ? al.vuelta : (v.alquilerVuelta || v.vuelta);
    return 'recogida ' + fecha(a) + ' · entrega ' + fecha(b);
  }

  // ---------- Informes ----------
  function datosViaje(v, ag) {
    const p = [
      'Nombre del viaje::' + (v.nombre || '—'),
      'Fechas::' + fecha(v.ida) + ' → ' + fecha(v.vuelta) + ' (' + noches(v) + ' noches)',
      'Viajeros::' + (v.personas || 1) + ' personas' + (+v.ninos ? ' (' + txtGrupo(v) + ')' : ''),
      'Origen::' + (v.origen || '—'),
      'Destino(s)::' + ((v.destinos || []).filter(Boolean).join(' → ') || '—') + ' (' + (v.ambito === 'internacional' ? 'internacional' : 'nacional') + ', ' + (v.rutaTipo === 'varios' ? 'ruta con varios destinos' : 'un destino') + ')',
      ...(enTramos(v) ? window.Tramos.texto(v).filter((_, i) => !ag || !['publico', 'alquiler'].includes(v.tramos[i].modo)) : []),
      ...(ag && usa(v, 'alquiler') ? ['Coche de alquiler::' + textoAlquiler(v)] : []),
      'Transporte::' + ((ag ? trs(v).filter(k => k !== 'publico').map(k => TRANSPORTE[k]).join(' + ') : txtTransportes(v)) || '—') + (usa(v, 'avion') && (v.iataOrigen || v.iataDestino) ? ' (' + (v.iataOrigen || '?') + ' → ' + (v.iataDestino || '?') + ')' : ''),
      ...(usa(v, 'avion') && window.Vuelo && window.Vuelo.textoVuelo(v) ? ['Tiempo de vuelo::' + window.Vuelo.textoVuelo(v).replace(/^✈️ Tiempo de vuelo /, '')] : [])
    ];
    const t = window.Temas && window.Temas.tema(v);
    if (t) p.push('Viaje temático::' + t.emoji + ' ' + t.nombre);
    if (v.detalles) p.push('Detalles del destino::' + v.detalles);
    return p;
  }
  function preferencias(v) {
    const p = [
      'Tipo de alojamiento::' + (tiposAloj(v).map(t => ALOJ[t]).filter(Boolean).join(', ') || '—'),
      'Servicios deseados::' + ((v.servicios || []).map(s => SERV[s]).join(', ') || 'Sin preferencias'),
      'Precio por noche::' + (v.precioModo === 'calidad' ? 'Buena calidad/precio' : v.precioModo === 'rango' ? 'de ' + eur(+v.precioMin || 0) + ' a ' + eur(+v.precioMax || 0) : 'Indiferente'),
      'Estancia mínima::' + (v.estancia === 'varias' ? (v.nochesMin || 2) + ' noches' : '1 noche')
    ];
    if (tiposAloj(v).includes('hotel')) p.push('Habitaciones::' + (v.habitaciones || '—') + ' habitaciones, ' + (v.personasHab || 2) + ' personas por habitación');
    if (v.prefNaturaleza && v.quiereRutas !== false) { const n = v.prefNaturaleza; p.push('Rutas por la naturaleza::máx. ' + n.maxKm + ' km, ' + ({ pie: 'a pie', coche: 'en coche', ambos: 'a pie o en coche' }[n.modo] || '') + ', dificultad ' + ({ familiar: 'familiar', moderada: 'moderada', forma: 'exigente' }[n.dificultad] || '') + ', radio ' + n.radio + ' km'); }
    if (v.prefComida && v.quiereComida !== false) { const c = v.prefComida; const D = { vegan: 'vegano', vegetarian: 'vegetariano', gluten_free: 'sin gluten', lactose_free: 'sin lactosa' }; p.push('Restaurantes::precio ' + ({ barato: 'económico', medio: 'medio', caro: 'alto', indiferente: 'indiferente' }[c.precio] || '') + (c.dietas && c.dietas.length ? ', ' + c.dietas.map(d => D[d]).join(', ') : '') + (c.ninos ? ', apto para niños' : '') + ', a menos de ' + c.radio + ' km'); }
    if (usa(v, 'alquiler')) p.push('Alquiler de vehículo::recogida en ' + (v.alquilerLugar === 'origen' ? 'origen' : 'destino') + (v.vehiculoTipo ? ', tipo ' + v.vehiculoTipo : ''));
    return p;
  }
  function seccionVuelo(v) {
    const t = window.Vuelo && window.Vuelo.tiempoVuelo(v); if (!t) return null;
    const txt = window.Vuelo.textoVuelo(v);
    return { titulo: 'Distancia y tiempo de vuelo', parrafos: [
      'Trayecto::' + t.o.iata + ' (' + (t.o.ciudad || t.o.nombre) + ') → ' + t.d.iata + ' (' + (t.d.ciudad || t.d.nombre) + ')',
      'Distancia en avión::' + Math.round(t.km).toLocaleString('es-ES') + ' km en línea recta entre aeropuertos',
      'Tiempo de vuelo habitual::≈ ' + t.txt + ' (vuelo directo, incluye despegue y aterrizaje)',
      ...(txt && /elegido/.test(txt) ? ['Vuelo elegido::' + txt.replace(/^✈️ Tiempo de vuelo del vuelo elegido: /, '').replace(/ · estimado.*$/, '')] : [])] };
  }
  function seccionRuta(v) {
    if (usa(v, 'avion') && !usa(v, 'coche', 'alquiler')) return seccionVuelo(v);
    const r = v.ruta; if (!r || !r.tramos) return null;
    const filas = r.tramos.map(t => [t.de, t.a, Math.round(t.km) + ' km', Math.floor(t.min / 60) + ' h ' + Math.round(t.min % 60) + ' min']);
    const totMin = r.tramos.reduce((s, t) => s + t.min, 0);
    const sec = { titulo: 'Ruta y distancias', parrafos: [], tabla: { cabecera: ['Desde', 'Hasta', 'Distancia', 'Tiempo'], filas, total: ['Total estimado (ida y vuelta)', '', Math.round(r.totalKm) + ' km', Math.floor(totMin / 60) + ' h ' + Math.round(totMin % 60) + ' min'] } };
    const kv = kmIdaVuelta(v);
    if (kv) { sec.parrafos.push('Kilómetros de ida::' + Math.round(kv.ida) + ' km (' + Math.floor(kv.minIda / 60) + ' h ' + Math.round(kv.minIda % 60) + ' min)'); if (kv.vuelve) sec.parrafos.push('Kilómetros de vuelta::' + Math.round(kv.vuelta) + ' km (' + Math.floor(kv.minVuelta / 60) + ' h ' + Math.round(kv.minVuelta % 60) + ' min)'); sec.parrafos.push('Total estimado::' + Math.round(kv.total) + ' km'); }
    const c = combustible(v);
    if (c) sec.parrafos.push('Combustible estimado::' + c.litros.toFixed(1) + ' l de ' + c.tipo + ' a ' + c.precio.toFixed(3) + ' €/l = ' + eur(c.coste) + (c.fuente ? ' (precio medio: ' + c.fuente + (c.fecha ? ', ' + c.fecha : '') + ')' : ''));
    if (+v.peajes) sec.parrafos.push('Peajes y aparcamientos::' + eur(+v.peajes));
    return sec;
  }

  function informeResumen(v) {
    const b = presupuesto(v);
    const filas = b.filas.map(f => [f.label, (f.sinCalcular ? 'Sin calcular' : f.pendiente ? 'Elegido (falta algún precio)' : f.estimado ? 'Estimado' : 'Elegido'), eur(f.importe)]);
    return {
      titulo: 'Resumen de precios · ' + (v.nombre || 'Viaje'),
      subtitulo: fecha(v.ida) + ' → ' + fecha(v.vuelta) + ' · ' + (v.personas || 1) + ' personas · ' + ((v.destinos || []).filter(Boolean).join(', ') || ''),
      secciones: [
        { titulo: 'Datos del viaje', parrafos: datosViaje(v) },
        { titulo: 'Total del viaje', parrafos: ['Total estimado::' + eur(b.total), 'Por persona::' + eur(b.porPersona), b.noches ? 'Por noche::' + eur(b.total / b.noches) : ''].filter(Boolean),
          tabla: { cabecera: ['Concepto', 'Estado', 'Importe'], filas, total: ['TOTAL', '', eur(b.total)] } }
      ]
    };
  }

  function tablaItems(v, items) {
    return {
      cabecera: ['Categoría', 'Concepto', 'Proveedor', 'Estado', 'Precio', 'Cálculo', 'Importe'],
      filas: items.map(i => [CATS[i.cat] ? CATS[i.cat].replace(/^\S+\s/, '') : i.cat, i.concepto + (i.telefono ? ' · Tel. ' + i.telefono : '') + (i.direccion ? ' · ' + i.direccion : '') + (i.fecha ? ' (' + fecha(i.fecha) + (i.hora ? ' ' + i.hora : '') + ')' : ''), i.proveedor || '', ESTADOS[i.estado] || '', pendiente(i) ? 'Pendiente' : eur(+i.precio), (MODOS[i.modo] || '') + (extrasTxt(i) ? ' + ' + extrasTxt(i) : ''), pendiente(i) ? 'Precio pendiente' : eur(itemTotal(i, v))])
    };
  }

  function seccionContactos(v, todos) {
    const its = unicos(v.items || []).filter(i => catVisible(v, i.cat) && (todos || i.estado === 'elegida' || i.estado === 'reservada') && (i.telefono || i.direccion || i.url || ['alojamiento', 'comida', 'actividad', 'coche'].includes(i.cat)));
    if (!its.length) return null;
    return { titulo: todos ? 'Contactos de los establecimientos' : 'Contactos de lo elegido', parrafos: ['Nombre, teléfono y dirección de los establecimientos ' + (todos ? 'incluidos en el viaje.' : 'elegidos o reservados.')],
      tabla: { cabecera: ['Establecimiento', 'Tipo', 'Teléfono', 'Dirección', 'Web'], filas: its.map(i => [i.concepto, CATS[i.cat] ? CATS[i.cat].replace(/^\S+\s/, '') : i.cat, i.telefono || 'No indicado', i.direccion || 'No indicada', i.url || '']) } };
  }

  function informeDetallado(v) {
    const b = presupuesto(v);
    const secs = [{ titulo: 'Datos del viaje', parrafos: datosViaje(v).concat(preferencias(v)) }];
    const rs = seccionRuta(v); if (rs) secs.push(rs);
    if (window.Traslados && usa(v, 'avion', 'tren', 'ave')) secs.push(...window.Traslados.seccion(v, false));
    if (window.Plan) { const sc = window.Plan.seccionComidas(v); if (sc) secs.push(sc); secs.push(...window.Plan.seccionesExcursiones(v)); }
    for (const [cat, label] of Object.entries(CATS)) {
      if (cat === 'traslado' && window.Traslados) continue; // ya va en las secciones de traslado, solo con la opción elegida
      const todos = unicos((v.items || []).filter(i => i.cat === cat));
      if (!todos.length || !catVisible(v, cat)) continue;
      // Solo lo elegido o reservado; si en una categoría aún no has elegido nada, se muestran las opciones guardadas
      const eleg = todos.filter(elegido), de = eleg.length ? eleg : todos;
      const t = tablaItems(v, de);
      secs.push({ titulo: label.replace(/^\S+\s/, ''), parrafos: eleg.length ? [] : ['Aún no has elegido ninguna: estas son las opciones guardadas.'], tabla: { cabecera: t.cabecera.slice(1), filas: t.filas.map(f => f.slice(1)) } });
    }
    const cs = seccionContactos(v, false); if (cs) secs.push(cs);
    secs.push({ titulo: 'Desglose del presupuesto', parrafos: ['Las categorías “Estimado” usan la opción más barata guardada o el cálculo automático.'],
      tabla: { cabecera: ['Concepto', 'Estado', 'Importe', '% del total'], filas: b.filas.map(f => [f.label, (f.sinCalcular ? 'Sin calcular' : f.pendiente ? 'Elegido (falta algún precio)' : f.estimado ? 'Estimado' : 'Elegido'), eur(f.importe), b.total ? (f.importe / b.total * 100).toFixed(1) + ' %' : '']), total: ['TOTAL', '', eur(b.total), '100 %'] } });
    secs.push({ titulo: 'Reparto', parrafos: ['Por persona::' + eur(b.porPersona), b.noches ? 'Por noche::' + eur(b.total / b.noches) : '', b.noches ? 'Por persona y noche::' + eur(b.porPersona / b.noches) : ''].filter(Boolean) });
    return { titulo: 'Informe detallado · ' + (v.nombre || 'Viaje'), subtitulo: 'Desglose completo de precios y opciones', secciones: secs };
  }

  // Qué incluye el informe para la agencia (lo elige Sergio en la pestaña Informes)
  const SEC_AG = { datos: 'Datos del viaje', prefs: 'Preferencias (alojamiento y transporte)', presup: 'Presupuesto orientativo', sug: 'Sugerencias del cliente', obs: 'Observaciones' };
  const CATS_AG_DEF = ['alojamiento', 'vuelo', 'tren', 'coche'];
  function cfgAgente(v) {
    const c = v.agenteCfg || {};
    const sec = {}; for (const k of Object.keys(SEC_AG)) sec[k] = !c.sec || c.sec[k] !== false;
    return { sec, cats: Array.isArray(c.cats) ? c.cats : CATS_AG_DEF.slice(), items: Array.isArray(c.items) ? c.items : [] };
  }
  // Informe para agente de viajes: solo datos del viaje, preferencias de alojamiento y transporte, presupuesto de alojamiento + transporte y las sugerencias del cliente
  function informeAgente(v, ajustes) {
    const b = presupuesto(v);
    const a = ajustes || {};
    const secs = [];
    const contacto = [a.nombreContacto && 'Nombre::' + a.nombreContacto, a.telefono && 'Teléfono::' + a.telefono, a.email && 'Correo::' + a.email].filter(Boolean);
    secs.push({ titulo: 'Solicitud para agencia de viajes', parrafos: [
      'Solicitamos que organicen el viaje descrito a continuación, respetando en lo posible las preferencias y el presupuesto indicados.'
    ].concat(contacto) });
    const cfg = cfgAgente(v);
    if (cfg.sec.datos) secs.push({ titulo: 'Datos del viaje', parrafos: datosViaje(v, true) });
    // Preferencias: solo alojamiento y transporte (sin restaurantes, bares ni rutas)
    if (cfg.sec.prefs) secs.push({ titulo: 'Preferencias', parrafos: preferencias(v).filter(x => !/^(Restaurantes|Rutas por la naturaleza|Alquiler de vehículo)::/.test(x)) });
    const filas = b.filas.filter(f => cfg.cats.includes(f.cat)), total = filas.reduce((s, f) => s + f.importe, 0);
    if (cfg.sec.presup && filas.length) secs.push({ titulo: 'Presupuesto orientativo', parrafos: ['Total de los conceptos incluidos::' + eur(total)].concat(v.presupuestoMax ? ['Presupuesto máximo del cliente::' + eur(+v.presupuestoMax)] : []),
      tabla: { cabecera: ['Concepto', 'Estado', 'Importe'], filas: filas.map(f => [f.label, (f.sinCalcular ? 'Sin calcular' : f.pendiente ? 'Elegido (falta algún precio)' : f.estimado ? 'Estimado' : 'Elegido'), eur(f.importe)]), total: ['TOTAL', '', eur(total)] } });
    // Gestiones que se piden a la agencia (p. ej. comprar las entradas de un parque)
    const pedidos = unicos(v.items || []).filter(i => cfg.items.includes(i.id));
    if (pedidos.length) secs.push({ titulo: 'Gestiones que solicitamos a la agencia', parrafos: ['Rogamos que gestionen la reserva o compra de los siguientes conceptos:'],
      tabla: { cabecera: ['Concepto', 'Tipo', 'Fecha', 'Viajeros', 'Importe aprox.'], filas: pedidos.map(i => [i.concepto + (extrasTxt(i) ? ' (+ ' + extrasTxt(i) + ')' : ''), CATS[i.cat] ? CATS[i.cat].replace(/^\S+\s/, '') : i.cat, i.fecha ? fecha(i.fecha) + (i.hora ? ' ' + i.hora : '') : 'Según el viaje', String(v.personas || 1) + (+v.ninos ? ' (' + txtGrupo(v) + ')' : ''), pendiente(i) ? 'Pendiente' : eur(itemTotal(i, v))]) } });
    if (cfg.sec.sug && v.sugerenciaAgente && v.sugerenciaAgente.trim()) secs.push({ titulo: 'Sugerencias del cliente', parrafos: v.sugerenciaAgente.trim().split(/\n+/) });
    if (cfg.sec.obs && v.notas) secs.push({ titulo: 'Observaciones', parrafos: [v.notas] });
    return { titulo: 'Solicitud de viaje · ' + (v.nombre || 'Viaje'), subtitulo: 'Documento para agente de viajes · ' + new Date().toLocaleDateString('es-ES'), secciones: secs };
  }

  // Lista de equipaje para imprimir y tachar a mano
  function informeEquipaje(v) {
    const grupos = window.Equipaje ? window.Equipaje.grupos(v) : [];
    const secs = grupos.filter(g => g.items.length).map(g => ({ titulo: g.titulo, lista: g.items }));
    secs.push({ titulo: 'Otros (escríbelos a mano)', lista: ['', '', '', '', '', ''] });
    return { titulo: 'Lista de equipaje · ' + (v.nombre || 'Viaje'), subtitulo: fecha(v.ida) + ' → ' + fecha(v.vuelta) + ' · ' + (v.personas || 1) + ' personas · ' + ((v.destinos || []).filter(Boolean).join(', ') || '') + ' · Tacha cada cosa al meterla en la maleta', secciones: secs, checklist: true };
  }

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const linkify = s => esc(s).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>');

  function reportHtml(r) {
    const num = c => /^-?[\d.,\s]+(€|%| km)?$/.test(String(c).trim()) || /€$/.test(String(c).trim());
    const body = r.secciones.map(s => {
      const ps = (s.parrafos || []).map(p => { const [k, ...v] = String(p).split('::'); return v.length ? `<p><b>${esc(k)}:</b> ${linkify(v.join('::'))}</p>` : `<p>${linkify(k)}</p>`; }).join('');
      let tb = '';
      if (s.tabla && s.tabla.filas && s.tabla.filas.length) {
        tb = '<table><thead><tr>' + s.tabla.cabecera.map(h => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>' +
          s.tabla.filas.map(f => '<tr>' + f.map(c => `<td class="${num(c) ? 'n' : ''}">${esc(c)}</td>`).join('') + '</tr>').join('') +
          (s.tabla.total ? '<tr class="tot">' + s.tabla.total.map(c => `<td class="${num(c) ? 'n' : ''}">${esc(c)}</td>`).join('') + '</tr>' : '') + '</tbody></table>';
      }
      const li = s.lista ? '<ul class="check">' + s.lista.map(x => `<li><span class="caja"></span>${x ? esc(x) : '<span class="linea"></span>'}</li>`).join('') + '</ul>' : '';
      return `<section><h2>${esc(s.titulo)}</h2>${ps}${tb}${li}</section>`;
    }).join('');
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(r.titulo)}</title><style>
      body{font-family:'Segoe UI',Lato,Arial,sans-serif;color:#222;margin:0;padding:28px 34px;font-size:12.5px;line-height:1.45}
      .marca{color:#F54E24;font-weight:800;letter-spacing:2px;font-size:11px}
      header{border-bottom:4px solid #F54E24;padding-bottom:10px;margin-bottom:8px}
      h1{font-size:24px;margin:4px 0;color:#2B2F32} .sub{color:#777;font-style:italic}
      h2{color:#F54E24;font-size:15px;text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid #f3c2b4;padding-bottom:3px;margin:20px 0 8px}
      p{margin:3px 0} table{width:100%;border-collapse:collapse;margin-top:8px;font-size:11.5px}
      th{background:#2B2F32;color:#fff;text-align:left;padding:6px 7px} td{padding:5px 7px;border-bottom:1px solid #e3e3e3;vertical-align:top}
      td.n{text-align:right;white-space:nowrap} tr.tot td{background:#FDE3DA;font-weight:800;border-top:2px solid #F54E24}
      ul.check{list-style:none;padding:0;margin:6px 0;columns:2;column-gap:30px} ul.check li{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px dotted #ccc;font-size:14px;break-inside:avoid}
      .caja{display:inline-block;flex:0 0 auto;width:16px;height:16px;border:2px solid #2B2F32;border-radius:3px} .linea{display:inline-block;flex:1;border-bottom:1px solid #999;height:14px}
      a{color:#E86400;word-break:break-all} section{page-break-inside:avoid} footer{margin-top:26px;color:#999;font-size:10px;border-top:1px solid #eee;padding-top:6px}
    </style></head><body><header><div class="marca">BRÚJULA VIAJES</div><h1>${esc(r.titulo)}</h1>${r.subtitulo ? `<div class="sub">${esc(r.subtitulo)}</div>` : ''}</header>${body}
    <footer>Generado el ${new Date().toLocaleString('es-ES')} con Brújula Viajes. Precios orientativos: confírmalos al reservar.</footer></body></html>`;
  }

  window.Calc = { SEC_AG, cfgAgente, extrasDe, extrasTotal, extrasTxt, extrasAtexto, extrasDeTexto, enTramos, trs, principalTr, usa, txtTransportes, grupo, txtGrupo, urlBooking, completarEnlace, serpGrupo, pendiente, elegido, paradas, vParada, unicos, catVisible, kmIdaVuelta, txtKm, tiposAloj, CATS, TRANSPORTE, ALOJ, SERV, MODOS, ESTADOS, COMB, eur, fecha, noches, usaCoche, itemTotal, combustible, presupuesto };
  window.Informes = { resumen: informeResumen, detallado: informeDetallado, agente: informeAgente, equipaje: informeEquipaje, html: reportHtml };
})();
