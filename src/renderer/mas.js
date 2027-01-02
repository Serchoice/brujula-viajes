'use strict';
/* global S, ACT, DB, Calc, bridge, viaje, guardar, render, esc, uid, toast, errMsg, modal, confirmar, tasaEUR, claveNombre, Conocidos, hoy, ir */
// Brújula Viajes 2.8 · Por reservar + avisos de precio, documentos, guía (tiempo por día con plan B, moneda y consejos), calendario .ics
const Mas = (() => {
  const dmas = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const dif = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
  const fmt = d => (d ? Calc.fecha(d) : '—');
  const CATS_RES = ['alojamiento', 'vuelo', 'tren', 'coche', 'traslado', 'actividad', 'seguro', 'otros'];

  // ------------------------------------------------------------------ Por reservar (+ avisos de precio)
  const totalDe = (v, it) => {
    const p = +it.precio || 0; if (!p) return 0;
    const n = it.cat === 'alojamiento' ? Math.max(1, it.nochesParada != null ? +it.nochesParada : Calc.noches(v)) : 1;
    const per = Math.max(1, +v.personas || 1); return it.modo === 'noche' ? p * n : it.modo === 'total' ? p : it.modo === 'persona' ? p * per : it.modo === 'personaNoche' ? p * per * n : 0;
  };
  const aviso = (d, txt, ya) => { if (!d) return ''; const n = dif(hoy(), d); const cl = n < 0 ? 'ambar' : n <= 7 ? 'naranja' : ''; return `<div class="sub" style="font-size:12px"><span class="etiqueta ${cl}">${ya} ${fmt(d)} · ${n < 0 ? 'pasada' : n === 0 ? 'hoy' : 'faltan ' + n + ' día' + (n > 1 ? 's' : '')}</span></div>`; };

  function filaRes(v, it) {
    const reservada = it.estado === 'reservada';
    return `<tr><td><b>${esc(it.concepto)}</b><div class="sub" style="font-size:12px">${Calc.CATS[it.cat] || ''}${it.paradaNombre ? ' · 📍 ' + esc(it.paradaNombre) : ''}${it.fecha ? ' · ' + fmt(it.fecha) : ''}</div>
      ${it.avisoPrecio ? `<div style="margin-top:4px"><span class="etiqueta ${it.avisoPrecio.dif < 0 ? 'verde' : 'ambar'}">${it.avisoPrecio.dif < 0 ? '🔔 Ha bajado ' + Calc.eur(-it.avisoPrecio.dif) : '📈 Ha subido ' + Calc.eur(it.avisoPrecio.dif)} (${esc(it.avisoPrecio.fuente)}, ${fmt(it.avisoPrecio.fecha)})</span>${it.avisoPrecio.url ? ` <a href="#" data-act="abrir" data-url="${esc(it.avisoPrecio.url)}" data-titulo="${esc(it.concepto)}">Ver oferta</a>` : ''}</div>` : ''}</td>
      <td class="num">${totalDe(v, it) ? Calc.eur(totalDe(v, it)) : it.precio ? Calc.eur(it.precio) : '—'}</td>
      <td>${reservada ? `<input type="text" data-res="confirmacion" data-id="${it.id}" value="${esc(it.confirmacion || '')}" placeholder="Nº de reserva" style="width:130px">`
        : `<label class="sub" style="font-size:12px">Reservar antes de<input type="date" data-res="limite" data-id="${it.id}" value="${it.limite || ''}"></label>${aviso(it.limite, '', '⏰')}`}
        <label class="sub" style="font-size:12px;display:block;margin-top:4px">Cancelación gratis hasta<input type="date" data-res="cancelaHasta" data-id="${it.id}" value="${it.cancelaHasta || ''}"></label>${aviso(it.cancelaHasta, '', '↩️')}</td>
      <td class="num">${reservada ? `<button class="btn sec peq" data-act="resEstado" data-id="${it.id}" data-e="elegida">↩ Volver a «por reservar»</button>`
        : `<button class="btn peq" data-act="${it.cat === 'alojamiento' ? 'reservarAloj' : 'resAbrir'}" data-id="${it.id}">🛎️ Reservar</button> <button class="btn borde peq" data-act="resEstado" data-id="${it.id}" data-e="reservada">✅ Ya reservado</button>`}</td></tr>`;
  }

  function tReservas(v) {
    const todos = (v.items || []).filter(i => CATS_RES.includes(i.cat));
    const por = todos.filter(i => i.estado === 'elegida'), hechas = todos.filter(i => i.estado === 'reservada'), opc = todos.filter(i => i.estado === 'opcion').length;
    const urg = por.filter(i => i.limite && dif(hoy(), i.limite) <= 7).length;
    const importePor = por.reduce((s, i) => s + totalDe(v, i), 0), importeHecho = hechas.reduce((s, i) => s + totalDe(v, i), 0);
    const ult = v.controlPrecios, hay = por.some(i => i.cat === 'alojamiento');
    const tabla = (l, h) => l.length ? `<table class="tabla"><thead><tr><th>${h}</th><th class="num">Importe</th><th>Fechas clave</th><th></th></tr></thead><tbody>${l.map(i => filaRes(v, i)).join('')}</tbody></table>` : '';
    return `<div class="panel"><h3 style="margin-top:0">✅ Por reservar</h3>
      <div class="sub">Lo que has marcado como «Elegida» y aún no has reservado, con fecha límite y hasta cuándo puedes cancelar gratis. Las opciones sin elegir (${opc}) no salen aquí.</div>
      <div class="chips" style="margin:10px 0"><span class="etiqueta naranja">Por reservar: ${por.length} · ${Calc.eur(importePor)}</span><span class="etiqueta verde">Reservado: ${hechas.length} · ${Calc.eur(importeHecho)}</span>${urg ? `<span class="etiqueta ambar">⚠️ ${urg} con fecha límite en menos de 7 días</span>` : ''}</div>
      ${por.length ? tabla(por, 'Por reservar') : '<p class="sub">No tienes nada pendiente: elige opciones en las pestañas de búsqueda («⭐ Elegir») y aparecerán aquí.</p>'}
      <div class="acciones" style="margin-top:12px;flex-wrap:wrap"><button class="btn borde" data-act="comprobarPrecios" ${hay ? '' : 'disabled title="Elige antes algún alojamiento"'}>🔔 Comprobar si han bajado los precios</button><button class="btn sec" data-act="exportarIcs">📅 Exportar al calendario (.ics)</button></div>
      <div class="sub" style="font-size:12px;margin-top:6px" id="ctrlPrecios">${ult ? 'Último control de precios: ' + fmt(ult) + (dif(ult, hoy()) >= 1 ? ' (hace ' + dif(ult, hoy()) + ' días)' : ' (hoy)') : 'Aún no has comprobado los precios. Se comparan los alojamientos que has elegido con Booking, Airbnb, Trivago y Quehoteles.'}</div></div>
      ${hechas.length ? `<div class="panel"><h3 style="margin-top:0">🎉 Ya reservado</h3>${tabla(hechas, 'Reservado')}</div>` : ''}`;
  }
  ACT.resAbrir = el => { const it = (viaje().items || []).find(i => i.id === el.dataset.id); if (it && it.url) ACT.abrir({ dataset: { url: it.url, titulo: it.concepto } }); else toast('Esta opción no tiene enlace: edítala y añade la web de reserva.'); };
  ACT.resEstado = async el => { const it = viaje().items.find(i => i.id === el.dataset.id); if (!it) return; if (['elegida', 'reservada'].includes(el.dataset.e) && !ELEG(it) && !(await resolverEleccion(viaje(), it))) return render(); it.estado = el.dataset.e; await guardar(); render(); };
  document.addEventListener('change', async e => {
    const c = e.target.dataset && e.target.dataset.res; if (!c) return;
    const it = (viaje().items || []).find(i => i.id === e.target.dataset.id); if (!it) return;
    it[c] = e.target.value; await guardar(); if (c !== 'confirmacion') render();
  });

  // Avisos de precio: vuelve a leer las webs de reserva y compara con el precio guardado
  ACT.comprobarPrecios = async el => {
    const v = viaje(); const its = (v.items || []).filter(i => i.cat === 'alojamiento' && i.estado === 'elegida');
    if (!its.length) return toast('Elige primero algún alojamiento.');
    const info = document.getElementById('ctrlPrecios'); if (el) el.disabled = true;
    let bajadas = 0, n = 0;
    const g = Calc.grupo(v); const cache = new Map();
    for (const it of its) {
      const vp = it.parada != null ? Calc.vParada(v, it.parada) : v, dest = it.paradaNombre || (v.destinos || []).filter(Boolean)[0] || '';
      if (!vp.ida || !vp.vuelta || !dest) continue;
      if (info) info.innerHTML = '<span class="cargando"></span> Mirando precios de «' + esc(it.concepto) + '»… (puede tardar un minuto)';
      const clv = dest + vp.ida + vp.vuelta; let res = cache.get(clv);
      if (!res) { try { res = await bridge.alojWeb({ destino: dest, ida: vp.ida, vuelta: vp.vuelta, adultos: g.adultos, ninos: g.ninos, edades: g.edades, habitaciones: +v.habitaciones || 1 }); } catch (e) { res = []; } cache.set(clv, res); }
      const k = claveNombre(it.concepto); let mejor = null;
      for (const r of res || []) for (const x of r.items || []) { const k2 = claveNombre(x.nombre); const total = x.total || (x.noche ? x.noche * Math.max(1, Calc.noches(vp)) : 0); if (!k2 || !total) continue; if (k2 === k || (k.length > 7 && k2.length > 7 && (k2.includes(k) || k.includes(k2)))) { if (!mejor || total < mejor.total) mejor = { total, fuente: r.sitio, url: x.url }; } }
      const actual = totalDe(v, it); n++;
      if (!mejor) { it.avisoPrecio = null; continue; }
      (it.historial = it.historial || []).push({ fecha: hoy(), total: mejor.total, fuente: mejor.fuente }); it.historial = it.historial.slice(-12);
      const dif2 = Math.round((mejor.total - actual) * 100) / 100;
      if (actual && Math.abs(dif2) >= 1) { it.avisoPrecio = { dif: dif2, fecha: hoy(), fuente: ({ booking: 'Booking', airbnb: 'Airbnb', trivago: 'Trivago', quehoteles: 'Quehoteles' })[mejor.fuente] || mejor.fuente, url: mejor.url }; if (dif2 < 0) bajadas++; } else it.avisoPrecio = null;
    }
    v.controlPrecios = hoy(); await guardar(); render();
    toast(n ? (bajadas ? '🔔 ' + bajadas + ' alojamiento(s) han bajado de precio' : '✅ Precios comprobados: ninguno ha bajado') : '⚠️ No pude leer precios (¿sin conexión o sin fechas?)', 5000);
  };

  // ------------------------------------------------------------------ Documentos
  const tam = b => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const icono = n => (/\.pdf$/i.test(n) ? '📕' : /\.(png|jpe?g|gif|webp|heic)$/i.test(n) ? '🖼️' : /\.(docx?|odt|txt)$/i.test(n) ? '📄' : /\.(xlsx?|csv)$/i.test(n) ? '📊' : '📎');
  // Geocodifica un destino SIN confundir homónimos. Antes se cogía el primer resultado mundial de Open-Meteo para «Rust»: salía Rust (Sudáfrica)
  // en lugar de Rust (Alemania), y con él el país, la moneda, el enchufe y el tiempo. Ahora se piden 10 candidatos y se elige:
  // 1) el que coincide con el resto del texto del destino (región o país, p. ej. «Rust, Baden-Wurtemberg, Alemania»); 2) el más cercano al punto
  // que ya conoce la app (ruta calculada o geocodificador con país preferente); 3) el más poblado de Europa; 4) el primero.
  const nrmG = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  async function geoDestino(v, dest) {
    const partes = String(dest || '').split(',').map(x => x.trim()).filter(Boolean), nombre = partes[0] || '';
    let lst = [];
    try { const j = await bridge.getJson('https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&name=' + encodeURIComponent(nombre)); lst = j.results || []; } catch (e) { /* sin red */ }
    const conv = x => ({ latitude: x.latitude, longitude: x.longitude, country_code: x.country_code || '', country: x.country || '', name: x.name, admin1: x.admin1 });
    if (lst.length) {
      const resto = partes.slice(1).map(nrmG).filter(Boolean);
      if (resto.length) { const m = lst.filter(x => resto.some(r => [x.admin1, x.admin2, x.admin3, x.country, x.country_code].filter(Boolean).some(a => { const n = nrmG(a); return n === r || n.includes(r) || r.includes(n); }))); if (m.length) return conv(m.sort((a, b) => (b.population || 0) - (a.population || 0))[0]); }
      let ref = null;
      const pr = v.ruta && (v.ruta.puntos || []).find(q => nrmG(q.etiqueta).startsWith(nrmG(nombre)));
      if (pr && pr.lat != null) ref = { lat: +pr.lat, lon: +pr.lon };
      if (!ref) { try { const g = await geocode(dest); ref = { lat: g.lat, lon: g.lon }; } catch (e) { /* sin punto de referencia */ } }
      if (ref) { const c = lst.map(x => ({ x, d: distKm(ref, { lat: x.latitude, lon: x.longitude }) })).sort((a, b) => a.d - b.d)[0]; if (c && c.d < 150) return conv(c.x); }
      const eur = lst.filter(x => x.longitude > -25 && x.longitude < 45 && x.latitude > 34 && x.latitude < 72);
      return conv((eur.length ? eur : lst).sort((a, b) => (b.population || 0) - (a.population || 0))[0]);
    }
    try { const g = await geocode(dest); return { latitude: g.lat, longitude: g.lon, country_code: '', country: '', name: dest }; } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ ¿Necesito pasaporte? (ciudadano español; orientativo)
  const DNI_OK = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IS IT LV LI LT LU MT NL NO PL PT RO SK SI SE CH ES AD MC SM VA'.split(' ');
  const CONFIRMAR = 'AL ME RS BA MK XK MD UA GE'.split(' ');
  const NOMBRES = { GB: 'Reino Unido', US: 'Estados Unidos', CA: 'Canadá' };
  // devuelve { nivel: 'dni' | 'pasaporte' | 'confirmar', txt }
  function docPais(cc) {
    cc = String(cc || '').toUpperCase();
    if (cc === 'ES') return { nivel: 'dni', txt: 'Viaje dentro de España: basta el DNI (los menores, su DNI o pasaporte).' };
    if (DNI_OK.includes(cc)) return { nivel: 'dni', txt: 'No necesitas pasaporte: vale el DNI en vigor (o el pasaporte). Los niños también necesitan su propio DNI o pasaporte, no valen en el del padre o la madre. Lleva la Tarjeta Sanitaria Europea.' };
    if (cc === 'GB') return { nivel: 'pasaporte', txt: 'SÍ necesitas pasaporte (el DNI ya no vale para entrar en Reino Unido) y una autorización electrónica ETA (de pago) antes de viajar, también para los niños. Pide la GHIC o un seguro médico.' };
    if (cc === 'US') return { nivel: 'pasaporte', txt: 'SÍ necesitas pasaporte electrónico y autorización ESTA (de pago, con antelación) para cada viajero, niños incluidos. Conviene seguro médico.' };
    if (cc === 'CA') return { nivel: 'pasaporte', txt: 'SÍ necesitas pasaporte y autorización electrónica eTA para cada viajero.' };
    if (CONFIRMAR.includes(cc)) return { nivel: 'confirmar', txt: 'Pasaporte recomendado: algunos de estos países admiten DNI, otros no, y piden vigencia mínima. Confírmalo en la web del Ministerio de Exteriores antes de reservar.' };
    if (!cc) return { nivel: 'confirmar', txt: 'No he podido identificar el país. Fuera de la UE, Schengen y el Espacio Económico Europeo normalmente hace falta pasaporte (y a veces visado).' };
    return { nivel: 'pasaporte', txt: 'SÍ necesitas pasaporte (con vigencia de 3 a 6 meses más allá de la salida, según el país) y comprueba si hace falta visado o autorización electrónica. Todos los viajeros, niños incluidos.' };
  }
  const colorNivel = { dni: '#3fae6a', pasaporte: 'var(--naranja, #F54E24)', confirmar: 'var(--ambar, #FF9900)' };
  async function montarDocsPais(v, id) {
    const el = document.getElementById(id); if (!el) return;
    const dests = (v.destinos || []).filter(Boolean); if (!dests.length) { el.innerHTML = '<span class="sub">Indica un destino.</span>'; return; }
    const filas = [];
    for (const d of dests) {
      let cc = '', nombre = '';
      const txt = d.split(',')[0].trim();
      try { const g = await geoDestino(v, d); if (g) { cc = g.country_code || ''; nombre = g.country || ''; } } catch (e) { /* sin red */ }
      if (!cc && v.ambito !== 'internacional') { cc = 'ES'; nombre = 'España'; }
      const r = docPais(cc); filas.push({ d, nombre: nombre || NOMBRES[cc] || cc, r });
    }
    el.innerHTML = filas.map(f => `<div style="border-left:5px solid ${colorNivel[f.r.nivel]};padding:8px 12px;margin-bottom:8px;background:rgba(255,255,255,.04);border-radius:6px"><b>${f.r.nivel === 'dni' ? '🪪' : '🛂'} ${esc(f.d.split(',')[0])}${f.nombre ? ' (' + esc(f.nombre) + ')' : ''}: ${f.r.nivel === 'dni' ? 'DNI suficiente' : f.r.nivel === 'pasaporte' ? 'PASAPORTE' : 'confirma el pasaporte'}</b><div class="sub" style="margin-top:4px">${esc(f.r.txt)}</div></div>`).join('') + '<div class="sub" style="font-size:12px">Orientativo para ciudadanos españoles. Confirma requisitos de entrada, vigencia y visados en la web del Ministerio de Exteriores (Recomendaciones de viaje).</div>';
  }
  const panelDocsPais = id => `<div class="panel"><h3 style="margin-top:0">🛂 ¿Necesito pasaporte?</h3><div id="${id}"><span class="cargando"></span> Comprobando el destino…</div></div>`;

  function tDocs(v) {
    const d = v.docs || [];
    return panelDocsPais('docsPaisD') + `<div class="panel"><h3 style="margin-top:0">📎 Documentos del viaje</h3>
      <div class="sub">Guarda aquí billetes, confirmaciones de reserva, seguros o pasaportes (PDF, fotos…). Se copian a tu PC dentro de los datos de la app y se abren con un clic, también sin internet. <b>No entran en la copia de seguridad de Ajustes</b>: guárdalos aparte si son importantes.</div>
      <div class="acciones" style="margin:12px 0"><button class="btn" data-act="docAdd">➕ Añadir documentos</button></div>
      ${d.length ? `<table class="tabla"><tbody>${d.map(x => `<tr><td>${icono(x.nombre)} <b>${esc(x.nombre)}</b><div class="sub" style="font-size:12px">${tam(x.tam || 0)} · añadido el ${fmt(x.fecha)}</div></td>
        <td><input type="text" data-doc="${x.id}" value="${esc(x.nota || '')}" placeholder="Nota (ej.: billete ida, reserva hotel…)" style="width:100%"></td>
        <td class="num"><button class="btn peq" data-act="docAbrir" data-id="${x.id}">Abrir</button> <button class="btn sec peq" data-act="docBorrar" data-id="${x.id}">🗑</button></td></tr>`).join('')}</tbody></table>` : '<p class="sub">Todavía no hay documentos.</p>'}</div>`;
  }
  ACT.docAdd = async () => { const v = viaje(); try { const n = await bridge.docsAdd(v.id); if (!n.length) return; v.docs = (v.docs || []).concat(n); await guardar(); render(); toast('📎 ' + n.length + ' documento(s) añadido(s)'); } catch (e) { toast('⚠️ ' + errMsg(e)); } };
  ACT.docAbrir = async el => { const x = (viaje().docs || []).find(d => d.id === el.dataset.id); if (!x) return; const r = await bridge.docsOpen(x.ruta); if (r) toast('⚠️ No se pudo abrir: ' + esc(String(r))); };
  ACT.docBorrar = async el => { const v = viaje(), x = (v.docs || []).find(d => d.id === el.dataset.id); if (!x || !(await confirmar('¿Quitar «' + esc(x.nombre) + '» del viaje? Se borra la copia guardada en la app (tu original no se toca).'))) return; await bridge.docsDel(x.ruta); v.docs = v.docs.filter(d => d.id !== x.id); await guardar(); render(); };
  document.addEventListener('change', async e => { const id = e.target.dataset && e.target.dataset.doc; if (!id) return; const x = (viaje().docs || []).find(d => d.id === id); if (x) { x.nota = e.target.value; await guardar(); } });

  // ------------------------------------------------------------------ Guía: tiempo por día con plan B, moneda y consejos
  const PAISES = { // c = moneda, e = enchufe/voltaje, p = propina, t = emergencias, i = idioma, x = consejo
    ES: ['EUR', 'Tipo C/F · 230 V', 'Opcional (redondear o 5-10 %)', '112', 'Español', 'Agua del grifo potable.'], FR: ['EUR', 'Tipo C/E · 230 V', 'Incluida; se deja algo de cambio', '112', 'Francés', 'Saluda con «Bonjour» al entrar en tiendas.'], DE: ['EUR', 'Tipo C/F · 230 V', 'Redondea o 5-10 %', '112 / policía 110', 'Alemán', 'Muchos sitios solo aceptan tarjeta o efectivo: ten ambos. Domingo casi todo cerrado.'],
    IT: ['EUR', 'Tipo C/F/L · 230 V', 'Cubierto («coperto») ya suele cobrarse', '112', 'Italiano', 'Valida el billete de tren antes de subir. Ojo con las zonas ZTL en coche.'], PT: ['EUR', 'Tipo C/F · 230 V', '5-10 % opcional', '112', 'Portugués', 'Las autopistas con peaje electrónico requieren dispositivo o registro.'], NL: ['EUR', 'Tipo C/F · 230 V', 'Redondea o 5-10 %', '112', 'Neerlandés', 'Se paga casi todo con tarjeta; cuidado con las bicis en carriles bici.'],
    BE: ['EUR', 'Tipo C/E · 230 V', 'Incluida', '112', 'Francés/neerlandés', ''], AT: ['EUR', 'Tipo C/F · 230 V', '5-10 %', '112', 'Alemán', 'Para autopistas necesitas viñeta («Vignette»).'], CH: ['CHF', 'Tipo J · 230 V (distinto al de España)', 'Incluida; redondea', '112 / policía 117', 'Alemán/francés/italiano', 'Todo es caro; lleva adaptador tipo J y viñeta para autopistas.'],
    GB: ['GBP', 'Tipo G · 230 V (necesitas adaptador)', '10-12 % si no está incluido', '999 / 112', 'Inglés', 'Se conduce por la izquierda. Pide la EHIC/GHIC o seguro médico.'], IE: ['EUR', 'Tipo G · 230 V (adaptador)', '10 % opcional', '112 / 999', 'Inglés/irlandés', 'Se conduce por la izquierda.'], US: ['USD', 'Tipo A/B · 120 V (adaptador y a veces transformador)', '15-20 % casi obligatoria', '911', 'Inglés', 'Los precios no incluyen impuestos. Necesitas ESTA y seguro médico.'],
    CA: ['CAD', 'Tipo A/B · 120 V', '15-20 %', '911', 'Inglés/francés', 'Necesitas eTA.'], MX: ['MXN', 'Tipo A/B · 127 V', '10-15 %', '911', 'Español', 'Bebe agua embotellada.'], JP: ['JPY', 'Tipo A/B · 100 V', 'No se da propina', '110 policía / 119 ambulancia', 'Japonés', 'Lleva efectivo y una tarjeta IC (Suica/Pasmo). No se come caminando.'],
    TH: ['THB', 'Tipo A/B/C/O · 230 V', 'Opcional 20-50 THB', '191 / turistas 1155', 'Tailandés', 'Respeta templos (hombros y rodillas cubiertos) y a la familia real.'], MA: ['MAD', 'Tipo C/E · 220 V', '10 % habitual', '19 policía / 15 ambulancia', 'Árabe/francés', 'Regatear es normal. Cambia dirhams dentro del país (no se pueden sacar).'], EG: ['EGP', 'Tipo C/F · 220 V', 'Baksheesh habitual', '122 / 123', 'Árabe', 'Bebe agua embotellada.'],
    TR: ['TRY', 'Tipo C/F · 230 V', '5-10 %', '112', 'Turco', ''], GR: ['EUR', 'Tipo C/F · 230 V', 'Redondea o 5-10 %', '112', 'Griego', ''], HR: ['EUR', 'Tipo C/F · 230 V', 'Redondea o 10 %', '112', 'Croata', 'Desde 2023 usa el euro.'], CZ: ['CZK', 'Tipo C/E · 230 V', '10 %', '112', 'Checo', 'Cambia en casas de cambio oficiales, no en la calle.'], PL: ['PLN', 'Tipo C/E · 230 V', '10 %', '112', 'Polaco', ''], HU: ['HUF', 'Tipo C/F · 230 V', '10-12 %', '112', 'Húngaro', ''], DK: ['DKK', 'Tipo C/K · 230 V', 'Incluida', '112', 'Danés', ''], SE: ['SEK', 'Tipo C/F · 230 V', 'Redondea', '112', 'Sueco', 'Casi todo se paga con tarjeta.'], NO: ['NOK', 'Tipo C/F · 230 V', 'Redondea', '112', 'Noruego', ''], FI: ['EUR', 'Tipo C/F · 230 V', 'No se espera', '112', 'Finés', ''], IS: ['ISK', 'Tipo C/F · 230 V', 'No se da', '112', 'Islandés', 'Tarjeta en todas partes.'], AD: ['EUR', 'Tipo C/F · 230 V', 'Opcional', '112', 'Catalán', ''], LU: ['EUR', 'Tipo C/F · 230 V', 'Incluida', '112', 'Luxemburgués/francés', ''], AR: ['ARS', 'Tipo C/I · 220 V', '10 %', '911', 'Español', 'Consulta el cambio vigente: puede diferir mucho del oficial.'], BR: ['BRL', 'Tipo C/N · 127/220 V', '10 % (suele estar incluido)', '190 / 192', 'Portugués', ''], CL: ['CLP', 'Tipo C/L · 220 V', '10 % sugerido', '133 / 131', 'Español', ''], CO: ['COP', 'Tipo A/B · 110 V', '10 %', '123', 'Español', ''], PE: ['PEN', 'Tipo A/B/C · 220 V', '10 %', '105 / 116', 'Español', 'Cuidado con la altura en Cusco.'], DO: ['DOP', 'Tipo A/B · 110 V', '10 % (+10 % de ley)', '911', 'Español', ''], CU: ['CUP', 'Tipo A/B/C · 110/220 V', 'Apreciada', '106 / 104', 'Español', 'Lleva efectivo en euros; las tarjetas españolas suelen no funcionar.'], AE: ['AED', 'Tipo G · 230 V', '10-15 %', '999', 'Árabe/inglés', 'Respeta las normas locales sobre vestimenta y alcohol.'], IN: ['INR', 'Tipo C/D/M · 230 V', '5-10 %', '112', 'Hindi/inglés', 'Bebe agua embotellada.'], CN: ['CNY', 'Tipo A/C/I · 220 V', 'No se da', '110 / 120', 'Chino', 'Necesitas Alipay/WeChat Pay y VPN para muchas apps.'], AU: ['AUD', 'Tipo I · 230 V (adaptador)', 'No obligatoria', '000', 'Inglés', 'Conducen por la izquierda. Necesitas eVisitor/ETA.'], NZ: ['NZD', 'Tipo I · 230 V', 'No se da', '111', 'Inglés', ''], ZA: ['ZAR', 'Tipo M/N · 230 V', '10-15 %', '10111 / 112', 'Inglés', ''], SG: ['SGD', 'Tipo G · 230 V', 'No (10 % de servicio incluido)', '999 / 995', 'Inglés', ''], KR: ['KRW', 'Tipo C/F · 220 V', 'No se da', '112 / 119', 'Coreano', ''], VN: ['VND', 'Tipo A/C · 220 V', 'Apreciada', '113 / 115', 'Vietnamita', ''], ID: ['IDR', 'Tipo C/F · 230 V', '5-10 %', '110 / 118', 'Indonesio', ''], RO: ['RON', 'Tipo C/F · 230 V', '10 %', '112', 'Rumano', ''], BG: ['BGN', 'Tipo C/F · 230 V', '10 %', '112', 'Búlgaro', ''], MT: ['EUR', 'Tipo G · 230 V', '10 %', '112', 'Maltés/inglés', 'Se conduce por la izquierda.'], CY: ['EUR', 'Tipo G · 230 V', '10 %', '112', 'Griego/turco', 'Se conduce por la izquierda.'], TN: ['TND', 'Tipo C/E · 230 V', '10 %', '197 / 190', 'Árabe/francés', '']
  };
  const MONEDAS = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'MXN', 'MAD', 'TRY', 'CZK', 'PLN', 'HUF', 'DKK', 'SEK', 'NOK', 'THB', 'ARS', 'BRL', 'CLP', 'COP', 'PEN', 'DOP', 'AED', 'INR', 'CNY', 'KRW', 'VND', 'IDR', 'RON', 'BGN', 'ZAR', 'SGD', 'NZD', 'EGP', 'ISK', 'TND'];
  const ico = c => c === 0 ? '☀️' : c <= 3 ? '⛅' : c <= 48 ? '🌫️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️';
  const llueve = (c, mm, pr) => (c >= 51 && c <= 67) || (c >= 80 && c <= 99) || (mm || 0) >= 2 || (pr || 0) >= 50;
  const INDOOR = /museo|escape|spa|termas|cine|teatro|acuario|galer|centro comercial|bodega|catedral|castillo|cueva|mazmorra|taller|cata|aquapark|parque acu|planetario|exposici/i;

  function tGuia(v) {
    return panelDocsPais('docsPaisG') + `<div class="panel"><h3 style="margin-top:0">🌦️ Tiempo por día y plan B</h3><div id="guiaTiempo"><span class="cargando"></span> Cargando el tiempo…</div></div>
      <div class="panel"><h3 style="margin-top:0">💱 Moneda y consejos del país</h3><div id="guiaPais"><span class="cargando"></span> Buscando datos del destino…</div></div>
      <div class="panel"><h3 style="margin-top:0">📅 Calendario</h3><div class="sub">Lleva el viaje a Google Calendar, Outlook o el calendario del móvil: estancias, check-in y check-out, vuelos, trenes, actividades con hora, coche de alquiler y fechas límite de reserva.</div>
        <div class="acciones" style="margin-top:10px"><button class="btn" data-act="exportarIcs">📅 Exportar al calendario (.ics)</button></div></div>`;
  }

  async function montarGuia(v) {
    montarDocsPais(v, 'docsPaisG');
    const dest = (v.destinos || []).find(Boolean), t = document.getElementById('guiaTiempo'), p = document.getElementById('guiaPais'); if (!dest) { if (t) t.innerHTML = '<span class="sub">Indica un destino.</span>'; if (p) p.innerHTML = ''; return; }
    const geo = await geoDestino(v, dest);
    // --- Tiempo
    if (t) {
      try {
        if (!geo || !v.ida) throw new Error('indica destino y fechas');
        const fin = v.vuelta || v.ida, dh = dif(hoy(), v.ida), prev = dh <= 14 && dh >= -1;
        const y = s => (+s.slice(0, 4) - 1) + s.slice(4);
        const url = prev ? `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code&timezone=auto&start_date=${v.ida < hoy() ? hoy() : v.ida}&end_date=${fin}`
          : `https://archive-api.open-meteo.com/v1/archive?latitude=${geo.latitude}&longitude=${geo.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=auto&start_date=${y(v.ida)}&end_date=${y(fin)}`;
        const w = await bridge.getJson(url), d = w.daily; if (!d || !d.time) throw new Error('sin datos');
        const dias = d.time.map((f, i) => ({ f: prev ? f : dmas(v.ida, i), c: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], mm: d.precipitation_sum[i], pr: d.precipitation_probability_max ? d.precipitation_probability_max[i] : null }));
        const lluvia = dias.filter(x => llueve(x.c, x.mm, x.pr));
        const indoor = (v.items || []).filter(i => i.cat === 'actividad' && INDOOR.test(i.concepto));
        const q = encodeURIComponent('qué hacer en ' + dest.split(',')[0] + ' si llueve planes en interior');
        t.innerHTML = `<div class="sub" style="margin-bottom:8px">${prev ? 'Previsión para tus fechas' : 'Aún falta para tener previsión (se publica 14 días antes). Esto es el tiempo que hizo en esas mismas fechas el año pasado'} · ${esc(geo.name || dest)}</div>
          <div class="tiempo">${dias.map(x => `<div class="dia"><div>${new Date(x.f + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}</div><div style="font-size:26px">${ico(x.c)}</div><div><b>${Math.round(x.max)}°</b> / ${Math.round(x.min)}°</div>${x.mm != null ? `<div class="sub" style="font-size:12px">💧 ${x.mm} mm${x.pr != null ? ' · ' + x.pr + ' %' : ''}</div>` : ''}${llueve(x.c, x.mm, x.pr) ? '<div><span class="etiqueta ambar">☔ plan B</span></div>' : ''}</div>`).join('')}</div>
          ${lluvia.length ? `<div style="margin-top:12px"><b>☔ ${lluvia.length} día${lluvia.length > 1 ? 's' : ''} con lluvia probable (${lluvia.map(x => new Date(x.f + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })).join(', ')})</b>
            <div class="sub" style="margin-top:4px">Plan B en interior: ${indoor.length ? 'de lo que ya tienes guardado → ' + indoor.map(i => '<b>' + esc(i.concepto) + '</b>').join(', ') + '. ' : 'aún no tienes actividades de interior guardadas. '}Busca museos, escape rooms, spas, bodegas o centros de visitantes.</div>
            <div class="acciones" style="margin-top:8px;flex-wrap:wrap"><button class="btn borde peq" data-act="abrir" data-url="https://www.google.com/search?q=${q}" data-titulo="Plan B con lluvia">🔍 Ideas para días de lluvia</button><button class="btn borde peq" data-act="guiaPlanB">🎟️ Buscar actividades</button></div></div>` : '<div class="sub" style="margin-top:10px">No se espera lluvia importante: ¡plan al aire libre!</div>'}`;
      } catch (e) { t.innerHTML = `<span class="sub">No se pudo obtener el tiempo (${esc(errMsg(e))}).</span>`; }
    }
    // --- País y moneda
    if (p) {
      const cc = (geo && geo.country_code || '').toUpperCase(), P = PAISES[cc], pais = geo && geo.country ? geo.country : cc;
      const mon = P ? P[0] : 'EUR', sel = k => MONEDAS.map(m => `<option ${m === k ? 'selected' : ''}>${m}</option>`).join('');
      p.innerHTML = `<div class="sub" style="margin-bottom:8px">${pais ? '📍 ' + esc(pais) + ' · ' : ''}moneda: <b>${mon}</b></div>
        <div class="fila" style="gap:8px;align-items:center;flex-wrap:wrap" id="conv"><input type="number" step="any" min="0" id="cvImp" value="100" style="width:110px"><select id="cvDe">${sel(mon)}</select> <b>=</b> <b id="cvRes">…</b> <select id="cvA">${sel('EUR')}</select><button class="btn sec peq" id="cvInv">⇄</button></div>
        <div id="cvTabla" class="sub" style="font-size:12px;margin-top:6px"></div>
        ${P ? `<table class="tabla" style="margin-top:12px"><tbody>
          <tr><td>🔌 Enchufe y voltaje</td><td>${esc(P[1])}</td></tr><tr><td>💶 Propinas</td><td>${esc(P[2])}</td></tr><tr><td>🚨 Emergencias</td><td>${esc(P[3])}</td></tr><tr><td>🗣️ Idioma</td><td>${esc(P[4])}</td></tr>${P[5] ? `<tr><td>💡 Consejo</td><td>${esc(P[5])}</td></tr>` : ''}</tbody></table><div class="sub" style="font-size:12px;margin-top:6px">Datos orientativos: confirma visados, vacunas y requisitos de entrada en la web del Ministerio de Exteriores.</div>`
          : '<div class="sub" style="margin-top:10px">No tengo ficha de este país. Consulta enchufes, propinas y emergencias en la web del Ministerio de Exteriores (Recomendaciones de viaje).</div>'}`;
      const rate = async (a, b) => { if (a === b) return 1; const ra = a === 'EUR' ? 1 : await tasaEUR(a), rb = b === 'EUR' ? 1 : await tasaEUR(b); return ra / rb; };
      const calc = async () => {
        const de = p.querySelector('#cvDe').value, a = p.querySelector('#cvA').value, imp = +p.querySelector('#cvImp').value || 0;
        try { const r = await rate(de, a); p.querySelector('#cvRes').textContent = (imp * r).toLocaleString('es-ES', { maximumFractionDigits: 2 });
          p.querySelector('#cvTabla').textContent = [1, 5, 10, 20, 50].map(n => n + ' ' + de + ' ≈ ' + (n * r).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' ' + a).join('  ·  ') + '  (cambio del día, referencia del BCE)'; }
        catch (e) { p.querySelector('#cvRes').textContent = '—'; p.querySelector('#cvTabla').textContent = 'No se pudo obtener el cambio: ' + errMsg(e); }
      };
      ['#cvImp', '#cvDe', '#cvA'].forEach(s => p.querySelector(s).addEventListener('change', calc));
      p.querySelector('#cvImp').addEventListener('input', calc);
      p.querySelector('#cvInv').onclick = () => { const a = p.querySelector('#cvDe'), b = p.querySelector('#cvA'); const x = a.value; a.value = b.value; b.value = x; calc(); };
      calc();
    }
  }
  ACT.guiaPlanB = () => { ir('viaje', { viajeId: viaje().id, tab: 'actividades', destSel: 0 }); };

  // ------------------------------------------------------------------ Calendario (.ics)
  const esc2 = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = l => { const out = []; while (l.length > 72) { out.push(l.slice(0, 72)); l = ' ' + l.slice(72); } out.push(l); return out.join('\r\n'); };
  const D = d => d.replace(/-/g, ''), DT = (d, h) => D(d) + 'T' + h.replace(':', '') + '00';
  function construirIcs(v) {
    const ev = [], now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const add = (o) => { const L = ['BEGIN:VEVENT', 'UID:' + uid() + '@brujula-viajes', 'DTSTAMP:' + now];
      if (o.h1) { L.push('DTSTART:' + DT(o.d1, o.h1), 'DTEND:' + DT(o.d2 || o.d1, o.h2 || o.h1)); } else { L.push('DTSTART;VALUE=DATE:' + D(o.d1), 'DTEND;VALUE=DATE:' + D(o.d2 || dmas(o.d1, 1))); }
      L.push('SUMMARY:' + esc2(o.t)); if (o.loc) L.push('LOCATION:' + esc2(o.loc)); if (o.desc) L.push('DESCRIPTION:' + esc2(o.desc));
      if (o.alarma != null) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2(o.t), 'TRIGGER:' + (o.alarma < 0 ? 'PT' + (-o.alarma) : '-PT' + o.alarma) + 'M', 'END:VALARM');
      L.push('END:VEVENT'); ev.push(L.map(fold).join('\r\n')); };
    const ps = Calc.paradas(v); const nombre = v.nombre || 'Viaje';
    if (v.ida && v.vuelta) add({ t: '🧭 ' + nombre, d1: v.ida, d2: dmas(v.vuelta, 1), desc: 'Viaje de ' + (v.origen || '') + ' a ' + (v.destinos || []).filter(Boolean).join(' → ') + '. ' + Calc.txtGrupo(v) });
    if (ps.length > 1) ps.filter(p => p.noches && p.ida).forEach(p => add({ t: '📍 ' + p.destino, d1: p.ida, d2: p.vuelta, desc: p.noches + ' noches' }));
    const hora = h => { const m = String(h || '').match(/(\d{1,2})[:.h](\d{2})\D+(\d{1,2})[:.h](\d{2})/) || String(h || '').match(/(\d{1,2})[:.h](\d{2})()()/); return m ? [m[1].padStart(2, '0') + ':' + m[2], m[3] ? m[3].padStart(2, '0') + ':' + m[4] : null] : null; };
    const sumHora = (h) => { const [a, b] = h.split(':').map(Number); const t = a * 60 + b + 60; return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
    (v.items || []).forEach(it => {
      if (it.estado === 'opcion') return; const marca = it.estado === 'reservada' ? '✅ ' : '⏳ ';
      const base = [it.direccion, it.telefono ? 'Tel. ' + it.telefono : '', it.confirmacion ? 'Reserva: ' + it.confirmacion : '', it.url || '', it.notas].filter(Boolean).join('\n');
      if (it.cat === 'alojamiento') {
        const par = it.parada != null ? ps[it.parada] : ps[0]; const i1 = (par && par.ida) || it.fecha || v.ida, i2 = (par && par.vuelta) || it.fechaFin || v.vuelta; if (!i1) return;
        add({ t: marca + 'Check-in ' + it.concepto, d1: i1, h1: '16:00', h2: '17:00', loc: it.direccion || it.concepto, desc: base, alarma: 120 });
        if (i2) add({ t: marca + 'Check-out ' + it.concepto, d1: i2, h1: '11:00', h2: '12:00', loc: it.direccion || it.concepto, desc: base });
      } else if (it.cat === 'coche') {
        const a = v.alquilerIda || it.fecha || v.ida, b = v.alquilerVuelta || it.fechaFin || v.vuelta;
        if (a) add({ t: marca + '🚗 Recoger coche: ' + it.concepto, d1: a, h1: '10:00', h2: '10:30', loc: it.direccion, desc: base, alarma: 60 }); if (b) add({ t: marca + '🚗 Devolver coche: ' + it.concepto, d1: b, h1: '10:00', h2: '10:30', loc: it.direccion, desc: base, alarma: 120 });
      } else if (it.fecha) {
        const h = hora(it.hora); const ic = { vuelo: '✈️', tren: '🚆', traslado: '🚕', actividad: '🎟️' }[it.cat] || '📌';
        if (h) add({ t: marca + ic + ' ' + it.concepto, d1: it.fecha, h1: h[0], h2: h[1] || sumHora(h[0]), loc: it.direccion, desc: base + (it.hora ? '\nHorario: ' + it.hora : ''), alarma: it.cat === 'vuelo' ? 180 : 60 }); else add({ t: marca + ic + ' ' + it.concepto, d1: it.fecha, loc: it.direccion, desc: base });
      }
      if (it.estado === 'elegida' && it.limite) add({ t: '⏰ Reservar antes de hoy: ' + it.concepto, d1: it.limite, desc: 'Fecha límite que anotaste para reservar.', alarma: -540 });
      if (it.cancelaHasta) add({ t: '↩️ Último día de cancelación gratis: ' + it.concepto, d1: it.cancelaHasta, desc: 'Si no vas a ir, cancela hoy.', alarma: -540 });
    });
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Brujula Viajes//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + esc2(nombre), ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }
  ACT.exportarIcs = async () => {
    const v = viaje(); if (!v.ida) return toast('⚠️ Indica las fechas del viaje primero.');
    try { const f = await bridge.icsSave(construirIcs(v), v.nombre || 'viaje'); if (f) toast('📅 Calendario guardado. Ábrelo o impórtalo en Google Calendar/Outlook.', 6000); } catch (e) { toast('⚠️ ' + errMsg(e)); }
  };

  return { tReservas, tDocs, tGuia, montarGuia, montarDocsPais, panelDocsPais, geoDestino, docPais, construirIcs, totalDe };
})();
window.Mas = Mas;
