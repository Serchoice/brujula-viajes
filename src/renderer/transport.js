// Aeropuertos automáticos, alquiler de coche automático y traslados (aeropuerto/estación ↔ alojamiento)
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, errMsg, $, Calc, geocode, overpass, distKm, ptoDe, aj, destActual, tieneClave, panelAuto, AUTO, autoKey, mapsItems, sleep */

// ---------------- Aeropuertos
function aeropuertosCerca(p, n = 5, maxKm = 300, pais = '') {
  return (window.AEROPUERTOS || []).filter(a => !pais || a[3] === pais).map(a => ({ iata: a[0], nombre: a[1], ciudad: a[2], pais: a[3], lat: a[4], lon: a[5], grande: a[6] === 'L', km: distKm(p, { lat: a[4], lon: a[5] }) }))
    .filter(a => a.km <= maxKm).sort((a, b) => a.km * (a.grande ? 1 : 2.5) - b.km * (b.grande ? 1 : 2.5)).slice(0, n);
}
// Tiempo de vuelo aproximado entre dos aeropuertos: distancia en línea recta a ~750 km/h + 35 min de despegue y aterrizaje
function tiempoVuelo(v) {
  const o = aeropuerto(v.iataOrigen), d = aeropuerto(v.iataDestino); if (!o || !d) return null;
  const km = distKm(o, d), min = Math.round(km / 750 * 60 + 35);
  return { o, d, km, min, txt: fmtMin(Math.round(min / 5) * 5) };
}
function textoVuelo(v) {
  if (v.transporte !== 'avion') return '';
  const t = tiempoVuelo(v); const vu = (v.items || []).filter(i => i.cat === 'vuelo' && (i.estado === 'elegida' || i.estado === 'reservada') && (i.vueloMin || i.duracionMin))[0];
  if (!t && !vu) return '';
  return '✈️ Tiempo de vuelo ' + (vu ? 'del vuelo elegido: ' + fmtMin(vu.vueloMin || vu.duracionMin) + (vu.duracionMin && vu.vueloMin && vu.duracionMin > vu.vueloMin ? ' (total con escalas ' + fmtMin(vu.duracionMin) + ')' : '') : 'aproximado') + (t ? (vu ? ' · estimado ' : ' ') + (t.o.iata + ' → ' + t.d.iata) + ': ' + (vu ? '' : '') + '≈ ' + t.txt + ' (' + Math.round(t.km) + ' km en línea recta)' : '');
}
window.Vuelo = { tiempoVuelo, textoVuelo };
const aeropuerto = iata => { const a = (window.AEROPUERTOS || []).find(x => x[0] === (iata || '').toUpperCase()); return a ? { iata: a[0], nombre: a[1], ciudad: a[2], lat: a[4], lon: a[5] } : null; };

async function calcularAeropuertos(v) {
  const out = { origen: [], destino: [] };
  const reg = v.ambito === 'internacional' ? '' : 'es';
  if (v.origen) {
    // El origen suele ser la ciudad de casa: se busca primero en España (si no, «Madrid» salía en Chile) y solo si no existe se busca en todo el mundo
    let po = null; try { po = await geocode(v.origen, 'es'); } catch { po = null; }
    if (!po) po = await geocode(v.origen, reg);
    out.origen = aeropuertosCerca(po, 5, 300, po && po.pais && po.pais !== 'es' && !reg ? '' : (reg || (po && po.cc === 'es') ? 'ES' : ''));
    // Si la ciudad tiene aeropuerto grande con su mismo nombre (Madrid → MAD), va el primero
    const n = normN(String(v.origen).split(',')[0]); const A = (window.AEROPUERTOS || []).find(x => x[6] === 'L' && normN(x[2]) === n && distKm(po, { lat: x[4], lon: x[5] }) < 150);
    if (A) { const e = out.origen.find(x => x.iata === A[0]) || { iata: A[0], nombre: A[1], ciudad: A[2], pais: A[3], lat: A[4], lon: A[5], grande: true, km: distKm(po, { lat: A[4], lon: A[5] }) }; out.origen = [e, ...out.origen.filter(x => x.iata !== A[0])].slice(0, 5); }
  }
  const d = (v.destinos || []).filter(Boolean);
  if (d.length) out.destino = aeropuertosCerca(await geocode(d[0], reg), 5, 300, reg ? 'ES' : '');
  return out;
}
// Rellena los códigos vacíos con el aeropuerto más adecuado
async function autoCodigos(v) {
  if (v.transporte !== 'avion' || Calc.enTramos(v)) return;
  try {
    const ap = await calcularAeropuertos(v); v.aeropuertos = ap;
    // Si el código elegido no está entre los aeropuertos cercanos (p. ej. se cambió el destino), se sustituye por el más adecuado
    if (ap.origen[0] && (!v.iataOrigen || !ap.origen.some(a => a.iata === v.iataOrigen.toUpperCase()))) v.iataOrigen = ap.origen[0].iata;
    if (ap.destino[0] && (!v.iataDestino || !ap.destino.some(a => a.iata === v.iataDestino.toUpperCase()))) v.iataDestino = ap.destino[0].iata;
  } catch { /* sin conexión: se podrá hacer luego */ }
}
function chipsAeropuertos(lista, actual, lado) {
  if (!lista || !lista.length) return '<span class="sub">Sin aeropuertos con vuelos regulares a menos de 300 km.</span>';
  return `<div class="chips">${lista.map((a, i) => `<label class="chip ${a.iata === (actual || '').toUpperCase() ? 'on' : ''}" data-act="elegirAeropuerto" data-lado="${lado}" data-iata="${a.iata}" title="${esc(a.nombre)}">✈️ <b>${a.iata}</b>&nbsp;${esc(a.ciudad || a.nombre)} · ${Math.round(a.km)} km${i === 0 ? ' · recomendado' : ''}</label>`).join('')}</div>`;
}
function panelAeropuertos(v) {
  const ap = v.aeropuertos;
  const o = aeropuerto(v.iataOrigen), d = aeropuerto(v.iataDestino);
  return `<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><h3 style="margin-top:0">🛫 Aeropuertos</h3>
    <div class="sub">Salida: <b>${o ? o.iata + ' · ' + esc(o.nombre) : 'sin elegir'}</b> · Llegada: <b>${d ? d.iata + ' · ' + esc(d.nombre) : 'sin elegir'}</b></div>${textoVuelo(v) ? `<div style="margin-top:6px;color:var(--ambar)">${esc(textoVuelo(v))}</div>` : ''}</div>
    <button class="btn sec" data-act="buscarAeropuertos">📍 ${ap ? 'Recalcular' : 'Buscar'} aeropuertos cercanos</button></div>
    <div class="form" style="grid-template-columns:1fr 1fr auto;margin-top:12px" id="fAeroManual"><div class="campo"><label class="titulo">¿Otro aeropuerto de salida? Código o ciudad</label><input type="text" name="mO" list="dlAeroM" placeholder="MAD, Madrid…" value="${esc(v.iataOrigen || '')}" style="text-transform:uppercase"></div><div class="campo"><label class="titulo">¿Otro aeropuerto de llegada? Código o ciudad</label><input type="text" name="mD" list="dlAeroM" placeholder="ZRH, Zúrich…" value="${esc(v.iataDestino || '')}" style="text-transform:uppercase"></div><div class="campo"><label class="titulo">&nbsp;</label><button class="btn" data-act="aeroManual">✔ Usar estos</button></div></div>
    <datalist id="dlAeroM">${(window.AEROPUERTOS || []).filter(a => a[6] === 'L').map(a => `<option value="${a[0]}" label="${esc((a[2] || '') + ' · ' + a[1] + ' (' + a[3] + ')')}"></option>`).join('')}</datalist>
    ${ap ? `<h3>Cerca de ${esc(v.origen || 'tu origen')}</h3>${chipsAeropuertos(ap.origen, v.iataOrigen, 'origen')}<h3>Cerca de ${esc((v.destinos || [])[0] || 'tu destino')}</h3>${chipsAeropuertos(ap.destino, v.iataDestino, 'destino')}
    <p class="sub" style="font-size:12px">Elige otro aeropuerto si te conviene: a veces uno más lejano tiene vuelos más baratos. Las búsquedas usarán los que marques.</p>` : ''}</div>`;
}
ACT.buscarAeropuertos = async el => {
  const v = S.vista === 'editar' ? S.borrador : viaje();
  if (S.vista === 'editar' && typeof leerForm === 'function') leerForm(); // eslint-disable-line no-undef
  el.disabled = true; el.innerHTML = '<span class="cargando"></span> Buscando…';
  try { await autoCodigos(Object.assign(v, { iataOrigen: v.iataOrigen || '', iataDestino: v.iataDestino || '' })); if (!v.aeropuertos) v.aeropuertos = await calcularAeropuertos(v); if (S.vista !== 'editar') await guardar(); }
  catch (e) { toast('⚠️ ' + esc(errMsg(e))); }
  render();
};
ACT.aeroManual = async () => {
  const v = viaje(), f = $('#fAeroManual'), o = f.querySelector('[name=mO]').value, d = f.querySelector('[name=mD]').value;
  const co = o.trim() ? Tramos.resolverIata(o) : v.iataOrigen, cd = d.trim() ? Tramos.resolverIata(d) : v.iataDestino;
  if (o.trim() && !co) return toast('⚠️ No reconozco el aeropuerto de salida «' + o + '». Prueba con el código de 3 letras (p. ej. MAD).');
  if (d.trim() && !cd) return toast('⚠️ No reconozco el aeropuerto de llegada «' + d + '». Prueba con el código de 3 letras (p. ej. ZRH).');
  v.iataOrigen = co || ''; v.iataDestino = cd || ''; v.trasladosCalc = null; await guardar(); render(); toast('✈️ Aeropuertos: ' + v.iataOrigen + ' → ' + v.iataDestino);
};
ACT.elegirAeropuerto = async el => {
  const v = S.vista === 'editar' ? S.borrador : viaje();
  if (S.vista === 'editar' && typeof leerForm === 'function') leerForm(); // eslint-disable-line no-undef
  if (el.dataset.lado === 'origen') v.iataOrigen = el.dataset.iata; else v.iataDestino = el.dataset.iata;
  if (S.vista !== 'editar') { v.trasladosCalc = null; await guardar(); }
  render(); toast('✈️ Aeropuerto ' + el.dataset.iata + ' seleccionado');
};

// ---------------- Coche de alquiler automático
async function puntoRecogida(v) {
  if (Calc.enTramos(v)) { const a = Tramos.alquilerInfo(v); if (a) { if (a.pto) return { ...a.pto, etiqueta: 'aeropuerto ' + a.pto.iata }; return { ...(await geocode(a.de, '')), etiqueta: a.de }; } }
  if (v.transporte === 'avion' && v.alquilerLugar !== 'origen') { const a = aeropuerto(v.iataDestino); if (a) return { ...a, etiqueta: 'aeropuerto ' + a.iata }; }
  const lugar = v.alquilerLugar === 'origen' ? v.origen : destActual(v);
  if (!lugar) throw new Error('Indica origen y destino en el cuestionario.');
  return { ...(await geocode(lugar)), etiqueta: lugar };
}
async function autoCoche(v) {
  const c = await puntoRecogida(v);
  const al = Calc.enTramos(v) ? Tramos.alquilerInfo(v) : null, fIda = al ? al.ida : (v.alquilerIda || v.ida), fVuelta = al ? al.vuelta : (v.alquilerVuelta || v.vuelta);
  const kayak = `https://www.kayak.es/cars/${encodeURIComponent(c.etiqueta.startsWith('aeropuerto') ? c.iata : c.etiqueta)}/${fIda || ''}/${fVuelta || ''}?sort=price_a`;
  let items;
  if (tieneClave()) {
    const j = await bridge.serp({ engine: 'google_maps', type: 'search', q: 'alquiler de coches' + (v.vehiculoTipo ? ' ' + v.vehiculoTipo : ''), ll: `@${c.lat},${c.lon},13z` });
    items = mapsItems(j.local_results || [], c, 'coche', () => 'Agencia de alquiler');
  } else {
    const els = await overpass(`nwr(around:15000,${c.lat},${c.lon})["amenity"="car_rental"]["name"];out tags center 100;`);
    items = els.map(e => { const t = e.tags, pt = ptoDe(e), dist = distKm(c, pt); const dir = [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ');
      return { id: uid(), cat: 'coche', nombre: t.name || t.brand, precio: null, modo: 'total', telefono: (t.phone || t['contact:phone'] || '').split(';')[0], direccion: dir, url: t.website || t['contact:website'] || '', dist, proveedor: 'OpenStreetMap',
        lineas: ['A ' + dist.toFixed(1) + ' km de ' + c.etiqueta, t.opening_hours ? 'Horario: ' + t.opening_hours : '', t.phone ? '📞 ' + t.phone : '', dir ? '📍 ' + dir : ''] }; }).filter(i => i.nombre).sort((a, b) => a.dist - b.dist);
  }
  items.forEach(i => { i.precioTxt = 'Precio total con tasas: pulsa “Comparar precios”'; i.comparar = kayak; i.notas = [i.notas, 'Recogida cerca de ' + c.etiqueta, v.vehiculoTipo ? 'Tipo: ' + v.vehiculoTipo : ''].filter(Boolean).join(' · '); });
  return { items: items.slice(0, 30), fuente: tieneClave() ? 'Google Maps' : 'OpenStreetMap', nota: 'agencias cerca de ' + c.etiqueta + (fIda ? ' · fechas ' + Calc.fecha(fIda) + ' – ' + Calc.fecha(fVuelta) : ''), comparar: kayak };
}

// ---------------- Traslados
const TARIFA_TAXI = () => ({ bajada: +(aj().taxiBajada ?? 4), km: +(aj().taxiKm ?? 1.2) });
function fmtMin(m) { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; }

async function puntoAlojamiento(v) {
  const elegido = (v.items || []).filter(i => i.cat === 'alojamiento' && (i.estado === 'elegida' || i.estado === 'reservada')).sort((a, b) => (a.parada ?? 0) - (b.parada ?? 0))[0];
  const dest = (v.destinos || []).filter(Boolean)[0] || '';
  if (elegido) {
    for (const q of [elegido.direccion, elegido.concepto + ', ' + dest]) {
      if (!q) continue;
      try { return { ...(await geocode(q)), etiqueta: elegido.concepto, exacto: true }; } catch { /* probamos la siguiente */ }
    }
  }
  return { ...(await geocode(dest)), etiqueta: 'centro de ' + dest, exacto: false };
}
async function puntoLlegada(v, lado) {
  if (v.transporte === 'avion') { const a = aeropuerto(lado === 'origen' ? v.iataOrigen : v.iataDestino); if (!a) throw new Error('Elige primero los aeropuertos en la pestaña Vuelos.'); return { ...a, etiqueta: a.nombre.replace(/ Airport$/, '') + ' (' + a.iata + ')', tipo: 'aeropuerto' }; }
  const ciudad = lado === 'origen' ? v.origen : (v.destinos || []).filter(Boolean)[0];
  for (const q of ['estación de tren ' + ciudad, 'estación ' + ciudad, ciudad]) { try { return { ...(await geocode(q)), etiqueta: q === ciudad ? ciudad : 'estación de ' + ciudad, tipo: 'estacion' }; } catch { /* siguiente */ } }
  throw new Error('No se encontró la estación de ' + ciudad);
}
async function opcionesTramo(v, desde, hasta, tramoId) {
  const per = Math.max(1, +v.personas || 1);
  const r = await bridge.getJson(`https://router.project-osrm.org/route/v1/driving/${desde.lon},${desde.lat};${hasta.lon},${hasta.lat}?overview=false`);
  const km = r.routes && r.routes[0] ? r.routes[0].distance / 1000 : distKm(desde, hasta) * 1.25;
  const minCoche = r.routes && r.routes[0] ? r.routes[0].duration / 60 : km * 1.2;
  const t = TARIFA_TAXI(); const taxis = Math.ceil(per / 4);
  const ops = [{ id: 'taxi', nombre: 'Taxi o VTC (Uber, Cabify)', min: minCoche + 5, precio: Math.round((t.bajada + t.km * km) * taxis), precioTxt: `aprox. ${taxis > 1 ? taxis + ' taxis' : 'por vehículo'} (${t.bajada} € + ${t.km} €/km)`, detalle: 'Puerta a puerta. Pregunta si hay tarifa fija desde el aeropuerto.' }];
  const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${desde.lat},${desde.lon}&destination=${hasta.lat},${hasta.lon}&travelmode=transit`;
  if (tieneClave()) {
    try {
      const j = await bridge.serp({ engine: 'google_maps_directions', start_coords: `${desde.lat},${desde.lon}`, end_coords: `${hasta.lat},${hasta.lon}`, travel_mode: '3', distance_unit: '0' });
      (j.directions || []).slice(0, 4).forEach((d, i) => {
        const tramos = (d.trips || []).filter(x => x.travel_mode && !/walk|pie/i.test(x.travel_mode));
        const medios = tramos.map(x => x.title || x.travel_mode).join(' + ') || d.via || 'Transporte público';
        const coste = typeof d.cost === 'number' ? d.cost : parseFloat(String(d.cost || '').replace(',', '.'));
        ops.push({ id: 'tp' + i, nombre: medios, min: (d.duration || 0) / 60, precio: isFinite(coste) ? Math.round(coste * per * 100) / 100 : null, precioTxt: isFinite(coste) ? `${Calc.eur(coste)} por persona` : 'precio no disponible',
          detalle: [d.via ? 'Vía ' + d.via : '', tramos.map(x => (x.title || '') + (x.start_stop && x.end_stop ? ` (${x.start_stop.name} → ${x.end_stop.name})` : '')).join(' · ')].filter(Boolean).join(' · '), url: gmaps });
      });
    } catch { /* seguimos con lo que hay */ }
  }
  if (!ops.some(o => o.id.startsWith('tp'))) ops.push({ id: 'tp', nombre: 'Transporte público (tren, metro o autobús)', min: null, precio: null, precioTxt: tieneClave() ? 'no se encontraron horarios' : 'pídele los horarios y precios a Claude con el botón de abajo', detalle: 'Consulta líneas y horarios en Google Maps.', url: gmaps });
  const comb = km => Math.round(km * (+(v.combustible || {}).consumo || +aj().consumo || 8) / 100 * (+(v.combustible || {}).precio || +aj().precioComb || 1.29) * 100) / 100;
  if (tramoId === 'llegada') {
    ops.push({ id: 'alquiler', nombre: '🚗 Coche de alquiler (recogida en ' + (v.transporte === 'avion' ? 'el aeropuerto' : 'la estación') + ')', min: minCoche + 20, precio: comb(km), gasolina: comb(km), precioTxt: 'gasolina del trayecto; el alquiler se suma aparte',
      detalle: 'Recoges el coche al llegar y vas directo al alojamiento. Suma unos 20 min de trámites en el mostrador. Aparcamiento del alojamiento aparte.' });
  }
  if (tramoId === 'salida') ops.push({ id: 'propio', nombre: '🚙 Tu coche + aparcamiento', min: minCoche + 10, precio: comb(km), precioTxt: 'solo gasolina; añade el parking del ' + (v.transporte === 'avion' ? 'aeropuerto' : 'tren'), detalle: 'Útil si el parking de larga estancia sale más barato que los taxis de ida y vuelta.' });
  if (!tramoId && (v.transporte === 'alquiler' || v.transporte === 'coche')) ops.push({ id: 'coche', nombre: v.transporte === 'alquiler' ? 'Tu coche de alquiler' : 'Tu coche', min: minCoche, precio: Math.round(km * (+(v.combustible || {}).consumo || aj().consumo) / 100 * (+(v.combustible || {}).precio || 1.55) * 100) / 100, precioTxt: 'solo combustible', detalle: 'Añade el aparcamiento si lo hay.' });
  return { km, ops };
}
// Coche de alquiler elegido (pestaña Alquiler coche) y su importe total
function alquilerElegido(v) {
  const cs = (v.items || []).filter(i => i.cat === 'coche');
  return cs.find(i => i.estado === 'reservada') || cs.find(i => i.estado === 'elegida') || null;
}
const costeAlquiler = v => { const a = alquilerElegido(v); return a && +a.precio ? Calc.itemTotal(a, v) : 0; };
// Precio que se muestra para una opción: en la del coche de alquiler, el alquiler + la gasolina
function precioOpcion(v, o) {
  if (o.id !== 'alquiler') return { precio: o.precio, txt: o.precioTxt };
  const alq = costeAlquiler(v), a = alquilerElegido(v);
  const gas = o.gasolina ?? o.precio ?? 0;
  return alq ? { precio: alq + gas, txt: `alquiler ${Calc.eur(alq)}${a ? ' (' + a.concepto + ')' : ''} + gasolina ${Calc.eur(gas)}` } : { precio: gas, txt: 'gasolina; falta el precio del alquiler' };
}
function recomendar(ops) {
  const conPrecio = ops.filter(o => o.precio != null && o.min != null);
  if (!conPrecio.length) return ops[0] && ops[0].id;
  const rapido = Math.min(...conPrecio.map(o => o.min));
  const ordenados = conPrecio.slice().sort((a, b) => a.precio - b.precio);
  const barato = ordenados.find(o => !(o.min > rapido * 2 && o.min - rapido > 40)) || ordenados[0];
  return barato.id;
}
async function calcularTraslados(v) {
  if (!['avion', 'tren', 'ave'].includes(v.transporte)) return { tramos: [], nota: 'Viajas en coche: no hace falta traslado adicional.' };
  const aloj = await puntoAlojamiento(v);
  const tramos = [];
  const llegada = await puntoLlegada(v, 'destino');
  const t1 = await opcionesTramo(v, llegada, aloj, 'llegada');
  tramos.push({ id: 'llegada', titulo: `Del ${llegada.etiqueta} al alojamiento`, de: llegada.etiqueta, a: aloj.etiqueta, ...t1, rec: recomendar(t1.ops), idaYVuelta: true });
  if (v.origen) {
    try {
      const salida = await puntoLlegada(v, 'origen'); const casa = { ...(await geocode(v.origen)), etiqueta: v.origen };
      if (distKm(casa, salida) > 1) { const t0 = await opcionesTramo(v, casa, salida, 'salida'); tramos.unshift({ id: 'salida', titulo: `De ${v.origen} al ${salida.etiqueta}`, de: v.origen, a: salida.etiqueta, ...t0, rec: recomendar(t0.ops), idaYVuelta: true }); }
    } catch { /* sin tramo de salida */ }
  }
  return { tramos, alojExacto: aloj.exacto, fecha: new Date().toISOString() };
}

function textoTramo(t, v) {
  const op = t.ops.map((o, i) => `${String(i + 1).padStart(2, '0')}. ${o.nombre}: ${o.min != null ? fmtMin(o.min) : 'tiempo variable'}, ${o.precio != null ? Calc.eur(o.precio) + ' (' + o.precioTxt + ')' : o.precioTxt}`);
  return `${t.titulo.replace(/^De(l)? /, 'Desde e$1 ').replace('Desde el ', 'Desde el ')}: hay una distancia de ${t.km.toFixed(1)} km. Tienes varias opciones para llegar:\n` + op.join('\n');
}
function tTraslados(v) {
  const c = v.trasladosCalc;
  const intro = `<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><h3 style="margin-top:0">🚕 Traslados</h3>
    <div class="sub">Cómo ir de casa al ${v.transporte === 'avion' ? 'aeropuerto' : 'tren'} y del ${v.transporte === 'avion' ? 'aeropuerto' : 'tren'} de destino a tu alojamiento: distancia, opciones, tiempo y precio aproximado. Te recomiendo la mejor y tú das el visto bueno.</div></div>
    <button class="btn" data-act="calcTraslados">🧭 ${c ? 'Recalcular' : 'Calcular'} traslados</button></div>
    ${!['avion', 'tren', 'ave'].includes(v.transporte) ? '<div class="info">Este viaje es en coche: no necesitas traslados entre medios de transporte.</div>' : ''}
    <div id="trasEstado"></div></div>${ClaudeCopia.pista()}`;
  if (!c || !c.tramos) return kpisSafe(v) + intro;
  const per = Math.max(1, +v.personas || 1);
  const bloques = c.tramos.map(t => {
    const sel = (v.trasladosSel || {})[t.id];
    return `<div class="panel"><h3 style="margin-top:0">${esc(t.titulo)}</h3>
      <p>Desde ${esc(t.de)} hasta ${esc(t.a)} hay una distancia de <b>${t.km.toFixed(1)} km</b>. Tienes varias opciones para llegar:</p>
      <table class="tabla"><thead><tr><th>#</th><th>Opción</th><th class="num">Tiempo</th><th class="num">Precio aprox.</th><th></th></tr></thead><tbody>
      ${t.ops.map((o, i) => `<tr><td>${String(i + 1).padStart(2, '0')}</td><td><b>${esc(o.nombre)}</b> ${o.id === t.rec ? '<span class="etiqueta naranja">Recomendada</span>' : ''} ${sel && sel.op === o.id ? '<span class="etiqueta verde">Aprobada</span>' : ''}<div class="sub" style="font-size:12px">${esc(o.detalle || '')}</div></td>
        <td class="num">${o.min != null ? fmtMin(o.min) : '—'}</td><td class="num">${(() => { const pp = precioOpcion(v, o); return (pp.precio != null ? '<b>' + Calc.eur(pp.precio) + '</b>' : '—') + `<div class="sub" style="font-size:11px">${esc(pp.txt || '')}</div>`; })()}</td>
        <td class="num">${o.url ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(o.url)}" data-titulo="Ruta">Ver</button> ` : ''}<button class="btn ${o.id === t.rec ? '' : 'borde'} peq" data-act="aprobarTraslado" data-t="${t.id}" data-o="${o.id}">${sel && sel.op === o.id ? '✓' : '👍 Me parece bien'}</button></td></tr>`).join('')}</tbody></table>
      <label class="check-lista" style="display:block;margin-top:8px"><label><input type="checkbox" data-vuelta="${t.id}" ${(!sel || sel.vuelta !== false) ? 'checked' : ''}> Incluir también el trayecto de vuelta (el importe se multiplica por 2)</label></label>
      ${t.ops.find(o => o.id === t.rec) ? `<div class="info">💡 Te recomiendo <b>${esc(t.ops.find(o => o.id === t.rec).nombre)}</b>: es la opción más económica sin perder demasiado tiempo. ¿Te parece bien? Pulsa “Me parece bien” en la opción que prefieras y la añado al presupuesto.</div>` : ''}</div>`;
  }).join('');
  const aviso = c.alojExacto ? '' : '<div class="aviso">Aún no has elegido alojamiento: he calculado hasta el centro del destino. Cuando elijas uno (⭐ Elegir) pulsa “Recalcular traslados”.</div>';
  const total = c.tramos.reduce((s, t) => { const x = importeTraslado(v, t, (v.trasladosSel || {})[t.id]); return s + (x ? x.total : 0); }, 0);
  return kpisSafe(v) + intro + aviso + bloques + (total ? `<div class="panel"><h3 style="margin-top:0">Presupuesto del desplazamiento</h3><p>Traslados aprobados: <b>${Calc.eur(total)}</b> (${Calc.eur(total / per)} por persona). Ya están sumados al presupuesto del viaje (el coche de alquiler, en su propia partida) y aparecen en el informe detallado.</p></div>` : '');
}
const kpisSafe = v => (typeof kpis === 'function' ? kpis(v) : ''); // eslint-disable-line no-undef
ACT.calcTraslados = async el => {
  const v = viaje(); el.disabled = true; $('#trasEstado').innerHTML = '<p><span class="cargando"></span> Calculando distancias y opciones de transporte…</p>';
  try { if (v.transporte === 'avion' && (!v.iataOrigen || !v.iataDestino)) await autoCodigos(v); v.trasladosCalc = await calcularTraslados(v); await guardar(); render(); }
  catch (e) { el.disabled = false; $('#trasEstado').innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
};
// Pide el precio total del alquiler cuando el coche elegido aún no lo tiene (para que no salga 0 € en los informes)
function pedirPrecioAlquiler(v) {
  const a = alquilerElegido(v);
  return new Promise(res => {
    const m = modal(`<h2>🚗 Precio del coche de alquiler</h2><p>${a ? `Has elegido <b>${esc(a.concepto)}</b>, pero aún no tiene precio.` : 'Aún no has elegido un coche de alquiler en la pestaña “Alquiler coche”.'} Escribe el precio <b>total</b> del alquiler (con tasas y seguro) para sumarlo bien al presupuesto y a los informes.</p>
      <form class="form" id="fAlq">${a ? '' : '<div class="campo completo"><label class="titulo">Agencia o coche</label><input type="text" name="concepto" placeholder="Ej.: Sixt aeropuerto, Fiat 500 o similar"></div>'}
      <div class="campo"><label class="titulo">Precio total (€)</label><input type="number" name="precio" min="0" step="0.01" placeholder="Ej.: 378"></div></form>
      <div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-r="0">Ahora no</button><button class="btn" data-r="1">💾 Guardar precio</button></div>`);
    m.querySelector('[data-r="0"]').onclick = () => { m.remove(); res(false); };
    m.querySelector('[data-r="1"]').onclick = async () => {
      const f = m.querySelector('#fAlq'), p = +f.precio.value;
      if (!(p > 0)) return toast('⚠️ Escribe el precio total');
      if (a) Object.assign(a, { precio: p, modo: 'total', precioPendiente: false, notas: String(a.notas || '').replace(/\s*·?\s*Precio pendiente de consultar/i, '').trim() });
      else { if (!(await resolverEleccion(v, { cat: 'coche', concepto: (f.concepto.value || '').trim() || 'Coche de alquiler' }))) return; v.items.push({ id: uid(), cat: 'coche', estado: 'elegida', modo: 'total', concepto: (f.concepto.value || '').trim() || 'Coche de alquiler', proveedor: '', url: '', precio: p, notas: '' }); }
      m.remove(); res(true);
    };
  });
}
ACT.aprobarTraslado = async el => {
  const v = viaje(); const t = v.trasladosCalc.tramos.find(x => x.id === el.dataset.t); const o = t.ops.find(x => x.id === el.dataset.o);
  const chk = document.querySelector(`[data-vuelta="${t.id}"]`); const vuelta = chk ? chk.checked : true;
  v.trasladosSel = v.trasladosSel || {};
  v.items = (v.items || []).filter(i => i.trasladoId !== t.id);
  if (o.id === 'alquiler') {
    // El alquiler va en su partida (Coche de alquiler); aquí solo se suma la gasolina del trayecto si no está ya calculada en "Gasolina del coche de alquiler"
    if (!costeAlquiler(v) && !el.dataset.sinPreguntar) await pedirPrecioAlquiler(v);
    const yaGasolina = !!(v.combAlquiler && v.combAlquiler.coste);
    const gas = yaGasolina ? 0 : Math.round((o.gasolina ?? o.precio ?? 0) * (vuelta ? 2 : 1) * 100) / 100;
    v.trasladosSel[t.id] = { op: o.id, vuelta, importe: gas, alquiler: true };
    if (gas) v.items.push({ id: uid(), cat: 'traslado', trasladoId: t.id, estado: 'elegida', modo: 'total', concepto: t.titulo + ': gasolina en coche de alquiler' + (vuelta ? ' (ida y vuelta)' : ''), proveedor: 'Coche de alquiler', url: '', precio: gas,
      notas: `${t.km.toFixed(1)} km · ${o.min != null ? fmtMin(o.min) : ''} · el precio del alquiler está en “Coche de alquiler”` });
    await guardar(); render(); toast('👍 Traslado en coche de alquiler aprobado' + (costeAlquiler(v) ? ': ' + Calc.eur(costeAlquiler(v) + gas) + ' (alquiler + gasolina)' : ''));
    return;
  }
  const importe = (o.precio || 0) * (vuelta ? 2 : 1);
  v.trasladosSel[t.id] = { op: o.id, vuelta, importe };
  v.items.push({ id: uid(), cat: 'traslado', trasladoId: t.id, estado: 'elegida', modo: 'total', concepto: t.titulo + ': ' + o.nombre + (vuelta ? ' (ida y vuelta)' : ''), proveedor: o.nombre, url: o.url || '', precio: importe,
    notas: `${t.km.toFixed(1)} km · ${o.min != null ? fmtMin(o.min) : 'tiempo variable'} · ${o.precioTxt || ''}${o.precio == null ? ' · precio pendiente' : ''}` });
  await guardar(); render(); toast('👍 Traslado aprobado y añadido al presupuesto');
};
// Importe real de un traslado elegido (en el coche de alquiler: alquiler + gasolina, aunque se sumen en otras partidas)
function importeTraslado(v, t, sel) {
  if (!sel) return null;
  if (sel.op !== 'alquiler') return { total: sel.importe || 0, txt: Calc.eur(sel.importe || 0) };
  const o = t.ops.find(x => x.id === 'alquiler') || {}, alq = costeAlquiler(v), a = alquilerElegido(v);
  const gas = v.combAlquiler && v.combAlquiler.coste ? v.combAlquiler.coste : (o.gasolina ?? o.precio ?? 0) * (sel.vuelta ? 2 : 1);
  const enComb = !!(v.combAlquiler && v.combAlquiler.coste);
  return { total: alq + gas, txt: (alq ? Calc.eur(alq + gas) + ' = alquiler ' + Calc.eur(alq) + (a ? ' (' + a.concepto + ')' : '') : 'alquiler: precio pendiente') + ' + gasolina ' + Calc.eur(gas) + (enComb ? ' (toda la gasolina del coche en destino)' : '') + '. Sumado en las partidas “Coche de alquiler” y “Gasolina”.' };
}
document.addEventListener('change', async e => {
  const c = e.target.closest('[data-vuelta]'); if (!c) return;
  const v = viaje(); const sel = (v.trasladosSel || {})[c.dataset.vuelta]; if (!sel) return;
  const b = document.querySelector(`[data-act=aprobarTraslado][data-t="${c.dataset.vuelta}"][data-o="${sel.op}"]`); if (b) ACT.aprobarTraslado(b);
});

// Informe: sección de traslados
// todas = true (informe para la agencia): todas las opciones; false (detallado): solo la elegida
function seccionTraslados(v, todas) {
  const c = v.trasladosCalc; if (!c || !c.tramos || !c.tramos.length) return [];
  return c.tramos.map(t => {
    const sel = (v.trasladosSel || {})[t.id], imp = importeTraslado(v, t, sel);
    const elegida = sel && t.ops.find(o => o.id === sel.op), rec = t.ops.find(o => o.id === t.rec);
    const ops = todas ? t.ops : elegida ? [elegida] : [];
    const fila = (o, i) => { const pp = precioOpcion(v, o); const p = sel && sel.op === o.id && imp ? imp.total : pp.precio != null ? pp.precio * (sel && sel.op === o.id && sel.vuelta && o.id !== 'alquiler' ? 2 : 1) : null;
      return [String(i + 1).padStart(2, '0'), o.nombre + (o.detalle ? ' · ' + o.detalle : ''), o.min != null ? fmtMin(o.min) : '—', p != null ? Calc.eur(p) : '—', (sel && sel.op === o.id ? 'Elegida' + (sel.vuelta ? ' (ida y vuelta)' : '') : '') + (todas && o.id === t.rec ? (sel && sel.op === o.id ? ' · ' : '') + 'Recomendada' : '')]; };
    return { titulo: 'Traslado: ' + t.titulo, parrafos: [`Distancia::${t.km.toFixed(1)} km desde ${t.de} hasta ${t.a}`,
      elegida ? `Opción elegida::${elegida.nombre}${sel.vuelta ? ' (ida y vuelta)' : ''} · ${imp.txt}` : 'Opción elegida::pendiente de aprobar' + (rec && !todas ? ` (recomendada: ${rec.nombre})` : '')],
      tabla: ops.length ? { cabecera: ['#', 'Opción', 'Tiempo', 'Importe', ''], filas: ops.map(fila) } : null };
  });
}
window.Traslados = { seccion: seccionTraslados, texto: textoTramo };
