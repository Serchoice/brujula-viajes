// "Búscalo por mí": la app busca opciones reales y el usuario las aprueba
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, errMsg, $, Calc, ProvUtil, Temas, geocode, overpass, distKm, ptoDe, aj, destActual */

const AUTO = {}; // resultados en memoria por viaje/pestaña/destino
const tieneClave = () => false; // sin claves ni APIs de pago: se usa «Copiar para Claude» (claude.js)
const autoKey = tab => viaje().id + '|' + tab + '|' + (destActual(viaje()) || '');

const SERV_RE = { piscina: /piscina|pool/i, wifi: /wi-?fi|internet/i, spa: /spa|bienestar|sauna/i, desayuno: /desayuno|breakfast/i, parking: /aparcamiento|parking/i, chimenea: /chimenea|fireplace/i, bano: /baño privado|private bath/i };
const ACT_CATS = { atracciones: ['🏛️ Atracciones', 'atracciones turísticas'], museos: ['🖼️ Museos', 'museos'], guiadas: ['🧭 Visitas guiadas', 'visitas guiadas tours'], parques: ['🎢 Parques temáticos', 'parque temático parque de atracciones'], espectaculos: ['🎭 Espectáculos', 'teatro espectáculos'], escape: ['🔐 Escape rooms', 'escape room'], terror: ['🎃 Pasajes del terror', 'pasaje del terror casa del terror'], lugares: ['📍 Lugares de interés', 'lugares de interés monumentos miradores'] };

function avisoClave() { return ''; }

// ---------- Panel común
function panelAuto(tab) {
  if (tab === 'comida') return ClaudeCopia.pista();
  return ClaudeCopia.pista() + panelAutoGratis(tab);
}
function panelAutoGratis(tab) {
  const v = viaje(); const r = AUTO[autoKey(tab)];
  const txt = { coche: 'coches de alquiler', alojamiento: 'alojamientos', vuelos: 'vuelos', actividades: 'actividades y entradas', comida: 'restaurantes en Tripadvisor y Google Maps' }[tab];
  let extra = '';
  if (tab === 'alojamiento') {
    const f = filtroAloj(); const ida = v.ida ? new Date(v.ida + 'T12:00').getDay() : -1;
    const ref = v.refAloj || {};
    extra = `<div class="panel" style="background:var(--fondo);margin:12px 0 0">${refBloque(v)}<div class="form" id="fAlojFil" style="grid-template-columns:repeat(4,minmax(150px,1fr))">
      <div class="campo"><label class="titulo">💶 Precio máx. por noche (€)</label><input type="number" min="0" step="5" name="max" value="${f.max || ''}" placeholder="Sin límite"></div>
      <div class="campo"><label class="titulo">Ordenar por</label><select name="orden">${Object.entries({ precio: 'Precio: más barato primero', precioDesc: 'Precio: más caro primero', calidad: 'Buena calidad/precio', ...(v.refAloj && v.refAloj.lat ? { ref: '📍 Más cerca de ' + v.refAloj.nombre } : {}), valoracion: 'Mejor valorados', servicios: 'Más servicios que pido' }).map(([k, l]) => `<option value="${k}" ${f.orden === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${v.refAloj && v.refAloj.lat ? `<div class="campo"><label class="titulo">📍 A pie de ${esc(v.refAloj.nombre)}</label><select name="refmax">${[[0, 'Cualquier distancia'], [0.5, 'Hasta 500 m'], [1, 'Hasta 1 km'], [2, 'Hasta 2 km'], [3, 'Hasta 3 km'], [5, 'Hasta 5 km']].map(([k, l]) => `<option value="${k}" ${+f.refmax === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <div class="campo"><label class="titulo">Valoración mínima</label><select name="rating">${[['0', 'Cualquiera'], ['3.5', '3,5 o más'], ['4', '4 o más'], ['4.5', '4,5 o más']].map(([k, l]) => `<option value="${k}" ${String(f.rating) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="campo"><label class="titulo">Servicios ${(v.servicios || []).length ? '(' + (v.serviciosModo === 'obligatorio' ? 'obligatorios' : 'preferentes') + ')' : ''}</label><label class="chip" style="width:100%"><input type="checkbox" name="todos" ${f.todos ? 'checked' : ''}>Solo con todos mis servicios</label></div>
      <div class="campo"><label class="titulo">📍 Dónde</label><select name="zona">${Object.entries(ZONAS).map(([k, l]) => `<option value="${k}" ${String(f.zona) === k ? 'selected' : ''}>${k === 'localidad' ? 'Solo en ' + esc(destActual(v).split(',')[0] || 'la localidad') : l}</option>`).join('')}</select></div>
      <div class="campo" style="grid-column:span 3"><label class="titulo">Tipo de alojamiento (el que elegiste en el cuestionario)</label><div class="chips"><span class="etiqueta naranja">${Calc.tiposAloj(v).map(k => Calc.ALOJ[k] || k).join(' · ')}</span><label class="chip"><input type="checkbox" name="fotros" ${f.otros ? 'checked' : ''}>Mostrar también otros tipos</label></div></div></div></div>`;
  }
  if (tab === 'actividades') {
    const sel = v.autoActCats || (v.tematica === 'terror' ? ['atracciones', 'guiadas', 'escape', 'terror'] : v.tematica === 'misterio' ? ['guiadas', 'escape', 'lugares', 'espectaculos'] : ['atracciones', 'museos', 'guiadas']);
    extra = `<div class="fila" style="margin-top:12px;flex-wrap:wrap"><input type="text" id="actTexto" placeholder="🔎 Escribe lo que buscas: un nombre, un lugar o palabras (p. ej. «castillo», «museo del Prado», «tour nocturno»)" style="flex:3" value="${esc(v.autoActTexto || '')}">
      <button class="btn borde" style="flex:0 0 auto" data-act="autoBuscar" data-tab="actividades" data-texto="1">Buscar estas palabras</button></div>
      <div class="sub" style="font-size:12px;margin:10px 0 4px">O busca por tipo (filtros):</div>
      <div class="chips" id="autoCats" style="margin:0 0 10px">${Object.entries(ACT_CATS).map(([k, [l]]) => `<label class="chip"><input type="checkbox" value="${k}" ${sel.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div>`;
  }
  if (tab === 'vuelos') extra = VuelosWeb.panelOpciones(v);
  const nota = { coche: tieneClave() ? 'Busca en Google Maps agencias de alquiler en el punto de recogida (aeropuerto, estación o ciudad) con valoración, teléfono y dirección, y compara el precio total con tasas y seguros.' : 'Busca agencias de alquiler cercanas en OpenStreetMap y compara precios totales en un clic.', alojamiento: tieneClave() ? 'Busca en Google Hoteles con tus fechas, personas, tipos de alojamiento, precio y servicios.' : 'Busca alojamientos cercanos con teléfono y web en OpenStreetMap (sin precios).',
    vuelos: 'Busca en Google Flights los vuelos más baratos para tus fechas y tu grupo (también días cercanos y otros aeropuertos), marca los chollos y te deja compararlos en otras webs.',
    actividades: tieneClave() ? 'Busca en Google Maps lugares, tours y espectáculos con valoración, precio, teléfono y dirección.' : 'Busca museos, atracciones y escape rooms cercanos en OpenStreetMap.',
    comida: 'Busca primero en Tripadvisor (valoraciones de viajeros) y lo completa con Google Maps: rango de precios, teléfono, dirección y distancia.' }[tab];
  return `<div class="panel" style="border-color:var(--naranja)"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
    <div><h3 style="margin-top:0">🤖 Búsqueda automática gratuita</h3><div class="sub">${nota} Tú decides: aprueba las que te gusten y se añaden a tu viaje.</div></div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:stretch"><button class="btn" data-act="autoBuscar" data-tab="${tab}">🔍 Buscar ${txt}</button>${tab === 'alojamiento' ? '<button class="btn borde" data-act="quehoteles" title="Abre Quehoteles.com con tu destino, fechas y viajeros para reservar">🏨 Ver y reservar en Quehoteles.com</button>' : ''}</div></div>${extra}
    ${tab === 'comida' && !tieneClave() ? avisoClave('restaurantes con precios') : ''}
    <div id="autoRes">${r ? pintarAuto(tab, r) : ''}</div></div>`;
}

// "Solo con todos mis servicios" sale marcado si en el cuestionario elegiste servicios obligatorios
const filtroAloj = () => { const v = typeof viaje === 'function' && viaje(); return Object.assign({ orden: 'precio', max: '', rating: 0, todos: !!(v && v.serviciosModo === 'obligatorio'), zona: 25, otros: false, refmax: 0 }, S.fAloj && S.fAloj.viaje === (v && v.id) ? S.fAloj : {}); };
const TIPOS_RES = { rural: '🏡 Casas rurales', hotel: '🏨 Hoteles', cabana: '🛖 Cabañas', camping: '⛺ Campings', apartamento: '🏢 Apartamentos', pension: '🛏️ Pensiones', hostal: '🏠 Hostales' };
const TIPO_UNO = { rural: 'Casa rural', hotel: 'Hotel', cabana: 'Cabaña', camping: 'Camping', apartamento: 'Apartamento', pension: 'Pensión', hostal: 'Hostal' };
// Tipos que se consideran equivalentes al elegido en el cuestionario (OpenStreetMap y los buscadores clasifican de forma distinta)
const COMPAT_TIPO = { hotel: ['hotel', 'hostal', 'pension'], rural: ['rural', 'pension', 'cabana'], cabanas: ['cabana', 'rural'], camping: ['camping'], apartamento: ['apartamento', 'rural'], pension: ['pension', 'hostal', 'rural'], hostal: ['hostal', 'pension', 'hotel'] };
const ZONAS = { localidad: 'Solo en la localidad', 10: 'Con alrededores (10 km)', 25: 'Con alrededores (25 km)', 50: 'Con alrededores (50 km)' };
function tipoDe(i) {
  const t = normN([i.tipoTxt, i.nombre, i.desc].filter(Boolean).join(' '));
  if (/camping|campsite|camp site|glamping|caravan|camp_site/.test(t)) return 'camping';
  if (/cabana|cabin|bungalow|chalet|lodge|alpine_hut|refugio/.test(t)) return 'cabana';
  if (/hostal|hostel|albergue/.test(t)) return 'hostal';
  if (/pension|guest ?house|guest_house|b&b|bed and breakfast|bed & breakfast/.test(t)) return 'pension';
  if (/casa rural|rural|cottage|farm ?stay|agroturismo|masia|casona|finca|country house|casa de campo|posada/.test(t)) return 'rural';
  if (/apartament|apartment|piso|flat|vacation rental|condo|estudio|loft|villa|holiday home|vivienda|casa vacacional/.test(t)) return 'apartamento';
  return i.rental ? 'apartamento' : 'hotel';
}
const enLocalidad = (i, loc) => { const n = normN(loc.split(',')[0]); return (i.localidad && normN(i.localidad).includes(n)) || (i.direccion && normN(i.direccion).includes(n)) || (!i.localidad && (i.dist == null ? !i.direccion : i.dist <= 4)); };
document.addEventListener('change', e => {
  const f = e.target.closest('#fAlojFil'); if (!f) return;
  S.fAloj = { viaje: viaje().id, max: f.querySelector('[name=max]').value, orden: f.querySelector('[name=orden]').value, rating: +f.querySelector('[name=rating]').value, todos: f.querySelector('[name=todos]').checked,
    zona: f.querySelector('[name=zona]').value, otros: f.querySelector('[name=fotros]').checked, refmax: f.querySelector('[name=refmax]') ? +f.querySelector('[name=refmax]').value : 0 };
  repintar('alojamiento');
});
function aplicarFiltroAloj(lst) {
  const f = filtroAloj();
  const loc = destActual(viaje());
  const tiposOk = new Set(Calc.tiposAloj(viaje()).flatMap(t => COMPAT_TIPO[t] || [t]));
  let out = lst.filter(i => (!+f.max || i.noche == null || i.noche <= +f.max) && (!f.rating || (i.rating || 0) >= f.rating) && (!f.todos || !i.totalServ || i.cumple === i.totalServ)
    && (f.otros || !tiposOk.size || tiposOk.has(tipoDe(i)) || i.porNombre)
    && (!(+f.refmax > 0) || i.refKm == null || i.refKm <= +f.refmax)
    && (i.porNombre || (f.zona === 'localidad' ? enLocalidad(i, loc) : (i.dist == null || i.dist <= +f.zona))));
  const P = i => i.precio ?? 1e9;
  const orden = { ref: (a, b) => (a.refKm ?? 1e9) - (b.refKm ?? 1e9), precio: (a, b) => P(a) - P(b), precioDesc: (a, b) => (b.precio ?? -1) - (a.precio ?? -1), calidad: (a, b) => ((b.rating || 0) / Math.sqrt(P(b) === 1e9 ? 150 : P(b))) - ((a.rating || 0) / Math.sqrt(P(a) === 1e9 ? 150 : P(a))), valoracion: (a, b) => (b.rating || 0) - (a.rating || 0), servicios: (a, b) => (b.cumple || 0) - (a.cumple || 0) || P(a) - P(b) }[f.orden] || (() => 0);
  calcularRefLazy(lst);
  // Servicios preferentes: primero los que cumplen más servicios, y dentro de cada grupo el orden elegido
  const pref = (viaje().servicios || []).length && viaje().serviciosModo !== 'obligatorio' && !f.todos;
  out = out.sort(pref ? (a, b) => (b.totalServ ? b.cumple / b.totalServ : 0) - (a.totalServ ? a.cumple / a.totalServ : 0) || orden(a, b) : orden);
  return out;
}
function pintarAlternativas(r) {
  const a = r.alternativas; if (!a) return '';
  return `<div class="panel" style="margin-top:12px"><h3 style="margin-top:0">📅 Disponibilidad de “${esc(r.buscado)}”</h3>${r.dispTxt ? `<p>${esc(r.dispTxt)}</p>` : ''}
    ${a.length ? `<table class="tabla"><thead><tr><th>Fechas</th><th class="num">Precio total</th><th></th></tr></thead><tbody>${a.map((x, n) => `<tr><td>${Calc.fecha(x.ida)} → ${Calc.fecha(x.vuelta)}${x.exacta ? ' <span class="etiqueta naranja">tus fechas</span>' : ''}</td><td class="num">${x.precio != null ? '<b>' + Calc.eur(x.precio) + '</b>' : '<span class="sub">Sin disponibilidad</span>'}</td>
      <td class="num">${x.precio != null && !x.exacta ? `<button class="btn borde peq" data-act="usarFechas" data-n="${n}">Usar estas fechas</button>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
}
ACT.usarFechas = async el => {
  const v = viaje(), r = AUTO[autoKey('alojamiento')], x = r.alternativas[+el.dataset.n];
  if (!(await confirmar(`¿Cambiar las fechas del viaje a ${Calc.fecha(x.ida)} → ${Calc.fecha(x.vuelta)}? Las búsquedas se harán con las nuevas fechas.`))) return; // eslint-disable-line no-undef
  v.ida = x.ida; v.vuelta = x.vuelta; await guardar(); toast('📅 Fechas actualizadas'); render();
};
const normN = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
ACT.autoNombre = async el => {
  const v = Calc.vParada(viaje(), S.destSel || 0); const nombre = ($('#alojNombre').value || '').trim(); S.alojNombre = nombre; S.alojFinde = $('#alojFinde').checked;
  if (!nombre) return toast('Escribe el nombre o parte del nombre del alojamiento');
  if (!tieneClave()) return toast('🔑 La búsqueda por nombre necesita la clave de SerpApi (Ajustes)');
  if (!v.ida || !v.vuelta) return toast('Indica las fechas del viaje');
  const key = autoKey('alojamiento'); el.disabled = true; $('#autoRes').innerHTML = '<p><span class="cargando"></span> Buscando “' + esc(nombre) + '”…</p>';
  const dest = destActual(v), n = Math.max(1, Calc.noches(v)), palabras = normN(nombre).split(/\s+/).filter(w => w.length > 2);
  const buscar = async (ida, vuelta) => {
    const j = await bridge.serp({ engine: 'google_hotels', q: nombre + ' ' + dest, check_in_date: ida, check_out_date: vuelta, ...Calc.serpGrupo(v), currency: 'EUR' });
    const props = j.properties || (j.name ? [j] : []);
    const m = props.find(p => palabras.every(w => normN(p.name).includes(w))) || props.find(p => palabras.some(w => normN(p.name).includes(w)));
    return { m, props };
  };
  try {
    const base = await buscar(v.ida, v.vuelta);
    const res = await autoAloj(v).catch(() => ({ items: [] }));
    const prop = base.m;
    const precio = prop && ((prop.total_rate && prop.total_rate.extracted_lowest) || (prop.rate_per_night && prop.rate_per_night.extracted_lowest * n));
    const r = { items: [], fuente: 'Google Hoteles', buscado: prop ? prop.name : nombre };
    // tarjeta del alojamiento buscado primero
    if (prop) {
      const tmp = await (async () => { const vv = Object.assign({}, v); return autoAlojDesde([prop], vv); })();
      tmp.forEach(i => { i.porNombre = true; if (res.centro && i.lat != null) i.dist = distKm(res.centro, { lat: +i.lat, lon: +i.lon }); });
      r.items = tmp.concat(res.items.filter(i => normN(i.nombre) !== normN(prop.name)));
    } else r.items = res.items;
    r.centro = res.centro; completarUbicacion(r, v, dest);
    if (prop && precio) { r.dispTxt = `✅ “${prop.name}” tiene disponibilidad en tus fechas: ${Calc.eur(precio)} en total.`; r.alternativas = null; }
    else {
      r.dispTxt = prop ? `❌ “${prop.name}” no muestra disponibilidad del ${Calc.fecha(v.ida)} al ${Calc.fecha(v.vuelta)}. Estas son las fechas más próximas:` : `No encontré un alojamiento llamado “${nombre}” en ${dest}. Prueba con otra parte del nombre.`;
      r.alternativas = [];
      if (prop) {
        const add = (d, k) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
        let ventanas = [];
        if (S.alojFinde) {
          const base0 = new Date(v.ida + 'T12:00'); const viernes = new Date(base0); viernes.setDate(base0.getDate() - ((base0.getDay() + 2) % 7));
          for (let w = -2; w <= 5; w++) { const f = new Date(viernes); f.setDate(viernes.getDate() + w * 7); const ida = f.toISOString().slice(0, 10); if (ida !== v.ida && ida >= new Date().toISOString().slice(0, 10)) ventanas.push({ ida, vuelta: add(ida, Math.max(2, n)) }); }
          ventanas.sort((a, b) => Math.abs(new Date(a.ida) - new Date(v.ida)) - Math.abs(new Date(b.ida) - new Date(v.ida)));
        } else ventanas = [1, -1, 2, -2, 3, -3, 7, -7].map(k => ({ ida: add(v.ida, k), vuelta: add(v.vuelta, k) })).filter(x => x.ida >= new Date().toISOString().slice(0, 10));
        for (const w of ventanas.slice(0, 6)) {
          $('#autoRes').innerHTML = `<p><span class="cargando"></span> Comprobando ${Calc.fecha(w.ida)} → ${Calc.fecha(w.vuelta)}…</p>`;
          try { const b = await buscar(w.ida, w.vuelta); const p = b.m && normN(b.m.name) === normN(prop.name) ? b.m : null; const nn = Math.round((new Date(w.vuelta) - new Date(w.ida)) / 86400000);
            r.alternativas.push({ ...w, precio: p ? ((p.total_rate && p.total_rate.extracted_lowest) || (p.rate_per_night && p.rate_per_night.extracted_lowest * nn) || null) : null }); } catch { r.alternativas.push({ ...w, precio: null }); }
        }
        r.alternativas.sort((a, b) => (a.precio == null) - (b.precio == null) || Math.abs(new Date(a.ida) - new Date(v.ida)) - Math.abs(new Date(b.ida) - new Date(v.ida)));
        if (!r.alternativas.some(a => a.precio != null)) r.dispTxt += ' (ninguna de las fechas comprobadas tiene hueco; prueba otras fechas o llama al alojamiento).';
      }
    }
    AUTO[key] = r;
  } catch (e) { AUTO[key] = { error: errMsg(e) }; }
  el.disabled = false; repintar('alojamiento');
};
// Ficha de alojamiento al estilo Booking: foto, nombre y estrellas, nota y comentarios, localidad y distancia al centro,
// servicios, tipo de unidad y camas, precio (tachado si hay oferta) para tu grupo y noches, y "Ver disponibilidad"
const NOTA_TXT = n => n >= 9 ? 'Fantástico' : n >= 8.5 ? 'Fabuloso' : n >= 8 ? 'Muy bien' : n >= 7 ? 'Bien' : n >= 6 ? 'Aceptable' : 'Puntuación';
const TRAD = [[/entire (home|apartment|condo|villa|cabin|house)/i, m => ({ home: 'Casa entera', apartment: 'Apartamento entero', condo: 'Apartamento entero', villa: 'Villa entera', cabin: 'Cabaña entera', house: 'Casa entera' }[m[1].toLowerCase()])],
  [/sleeps (\d+)/i, m => 'Para ' + m[1] + ' personas'], [/(\d+) bedrooms?/i, m => m[1] + (m[1] === '1' ? ' dormitorio' : ' dormitorios')], [/(\d+) bathrooms?/i, m => m[1] + (m[1] === '1' ? ' baño' : ' baños')],
  [/^(apartment|apartments|condo)$/i, () => 'Apartamento'], [/^(house|home|holiday home|vacation home|chalet)$/i, () => 'Casa'], [/^(cabin|cottage)$/i, () => 'Cabaña'], [/^hotel$/i, () => 'Hotel'], [/^(hostel)$/i, () => 'Albergue'], [/^guest_house$/i, () => 'Casa de huéspedes / pensión'], [/^motel$/i, () => 'Motel'], [/^chalet$/i, () => 'Casa o cabaña de alquiler'], [/^alpine_hut$|^wilderness_hut$/i, () => 'Refugio'], [/^camp_site$/i, () => 'Camping'], [/^caravan_site$/i, () => 'Área de autocaravanas'], [/^(guest ?house|bed and breakfast|b&b)$/i, () => 'Casa de huéspedes'], [/^villa$/i, () => 'Villa'],
  [/(\d+) beds?/i, m => m[1] + (m[1] === '1' ? ' cama' : ' camas')], [/(\d+) ?(sq ?ft|ft²)/i, m => Math.round(+m[1] * 0.0929) + ' m²'], [/private room/i, () => 'Habitación privada']];
const trad = t => { for (const [re, f] of TRAD) { const m = String(t).match(re); if (m) return f(m); } return t; };
// Sin foto (resultados de OpenStreetMap): mientras se busca la de su web, Wikidata o Commons, se ve un mapa de su ubicación
function mapaFoto(i) {
  if (i.lat == null || i.lon == null) return '<div class="aloj-sinfoto">🏨<span>Sin foto</span></div>';
  const z = 16, n = 2 ** z, fx = (i.lon + 180) / 360 * n, r = i.lat * Math.PI / 180, fy = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), ox = (fx - tx) * 256, oy = (fy - ty) * 256; let t = '';
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) t += `<img class="aloj-tesela" src="https://${'abcd'[(tx + dx + ty + dy) & 3]}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${tx + dx}/${ty + dy}@2x.png" style="left:${Math.round(110 - ox + dx * 256)}px;top:${Math.round(110 - oy + dy * 256)}px" alt="">`;
  return `<div class="aloj-mapa">${t}<span class="aloj-pin">📍</span><span class="aloj-buscando">Buscando foto…</span></div>`;
}
// Busca fotos en segundo plano (4 a la vez) y las guarda 30 días para no repetir
const FOTO_COLA = new Set();
async function cargarFotosAloj() {
  const todos = Object.values(AUTO).flatMap(r => (r && r.items) || []);
  document.querySelectorAll('.aloj-foto[data-buscar]').forEach(el => { const it = todos.find(x => x.id === el.dataset.buscar); if (it && it.sinFoto) { const b = el.querySelector('.aloj-buscando'); if (b) b.textContent = 'Sin foto: ubicación en el mapa'; el.removeAttribute('data-buscar'); } });
  const pend = [...document.querySelectorAll('.aloj-foto[data-buscar]')].filter(el => !FOTO_COLA.has(el.dataset.buscar));
  if (!pend.length) return;
  DB.cache.fotos = DB.cache.fotos || {};
  const poner = (id, url) => { document.querySelectorAll(`.aloj-foto[data-buscar="${CSS.escape(id)}"]`).forEach(el => {
    if (!url) { const b = el.querySelector('.aloj-buscando'); if (b) b.textContent = 'Sin foto: ubicación en el mapa'; el.removeAttribute('data-buscar'); return; }
    const im = new Image(); im.alt = ''; im.onload = () => { el.innerHTML = ''; el.appendChild(im); el.removeAttribute('data-buscar'); }; im.onerror = () => { const it = todos.find(x => x.id === id); if (it) { it.img = ''; it.sinFoto = true; } if (DB.cache.fotos) for (const k in DB.cache.fotos) if (DB.cache.fotos[k].img === url) DB.cache.fotos[k].img = ''; poner(id, ''); }; im.src = url; }); };
  const tareas = pend.map(el => async () => {
    const id = el.dataset.buscar; FOTO_COLA.add(id);
    const it = todos.find(x => x.id === id); if (!it) return;
    const clave = it.fotoWeb || it.url || it.wikidata || it.commons || it.nombre;
    const c = DB.cache.fotos[clave];
    if (c && Date.now() - c.ts < 30 * 864e5) { if (c.img) it.img = c.img; else it.sinFoto = true; return poner(id, c.img); }
    if (!it.fotoWeb && !it.wikidata && !it.commons && !/^https?:/.test(it.url || '')) { it.sinFoto = true; return poner(id, ''); }
    let img = ''; try { img = await bridge.fotoAloj({ web: it.fotoWeb || it.url, wikidata: it.wikidata, commons: it.commons }); } catch { img = ''; }
    DB.cache.fotos[clave] = { img, ts: Date.now() }; if (img) it.img = img; else it.sinFoto = true;
    poner(id, img);
  });
  const trabajador = async () => { while (tareas.length) await tareas.shift()(); };
  await Promise.all([trabajador(), trabajador(), trabajador(), trabajador()]);
  guardar();
}
new MutationObserver(() => { if (document.querySelector('.aloj-foto[data-buscar]')) cargarFotosAloj(); }).observe(document.getElementById('vista'), { childList: true, subtree: true });

function tarjetaAloj(i, v) {
  const vp = Calc.vParada(v, S.destSel || 0), n = Math.max(1, Calc.noches(vp)), g = Calc.grupo(v);
  const nota = i.rating ? (i.proveedor === 'Tripadvisor' || i.rating <= 5 ? i.rating * 2 : i.rating) : 0;
  const loc = i.localidad || destActual(v).split(',')[0];
  const distTxt = i.dist != null ? (i.dist < 1 ? 'a ' + Math.round(i.dist * 1000 / 50) * 50 + ' m del centro' : 'a ' + i.dist.toFixed(1).replace('.', ',') + ' km del centro') : '';
  const refTxt = i.refKm != null && v.refAloj ? `🚶 ${i.refKm < 1 ? Math.round(i.refKm * 1000 / 10) * 10 + ' m' : i.refKm.toFixed(1).replace('.', ',') + ' km'}${i.refMin ? ' (≈ ' + i.refMin + ' min a pie)' : ''} de ${esc(v.refAloj.nombre)}${i.refExacta ? '' : ' · en línea recta ×1,3'}` : '';
  const serv = (i.servicios || []).slice(0, 5);
  const info = (i.info || []).map(trad);
  const ss = i.nombre + (loc ? ', ' + loc : '');
  const urlB = Calc.urlBooking(vp, ss);
  const acciones = i.aprobado ? '<span class="etiqueta verde">✓ Añadido a tu viaje</span>' + (i.itemId ? `<button class="btn peq" data-act="reservarAloj" data-id="${i.itemId}">🛎️ Reservar ahora</button>` : '')
    : `<button class="btn peq" data-act="autoAprobar" data-tab="alojamiento" data-id="${i.id}">✅ Aprobar para decidir luego</button><button class="btn borde peq" data-act="autoAprobar" data-tab="alojamiento" data-id="${i.id}" data-elegir="1">⭐ Elegir</button><button class="btn sec peq" data-act="autoDescartar" data-tab="alojamiento" data-id="${i.id}" title="Descartar">✕</button>`;
  return `<div class="aloj-card">
    <div class="aloj-foto"${i.img ? '' : ` data-buscar="${esc(i.id)}"`}>${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy" data-id="${esc(i.id)}">` : mapaFoto(i)}${i.fotos && i.fotos.length > 1 ? `<span class="aloj-nfotos">📷 ${i.fotos.length}</span>` : ''}</div>
    <div class="aloj-info">
      <div class="aloj-cab"><div><h3 class="aloj-nombre">${i.url ? `<a href="#" data-act="abrir" data-url="${esc(i.url)}" data-titulo="${esc(i.nombre)}">${esc(i.nombre)}</a>` : esc(i.nombre)} ${i.estrellas ? `<span class="aloj-estrellas" title="${i.estrellas} estrellas">${'★'.repeat(Math.min(5, i.estrellas))}</span>` : ''}</h3>
        ${i.dealTxt ? `<span class="aloj-oferta">${esc(i.dealTxt)}</span>` : ''}</div>
        ${nota ? `<div class="aloj-nota"><div><b>${NOTA_TXT(nota)}</b><div class="sub" style="font-size:12px">${(i.reviews || 0).toLocaleString('es-ES')} comentarios</div></div><span class="aloj-puntos">${nota.toFixed(1).replace('.', ',')}</span></div>` : ''}</div>
      <div class="aloj-ubic"><a href="#" data-act="abrir" data-url="${esc('https://www.google.com/maps/search/' + encodeURIComponent(i.nombre + ' ' + loc))}" data-titulo="Mapa">${esc(loc || 'Ver ubicación')}</a> · <a href="#" data-act="abrir" data-url="${esc('https://www.google.com/maps/search/' + encodeURIComponent(i.nombre + ' ' + loc))}" data-titulo="Mapa">Mostrar en el mapa</a>${distTxt ? ' · ' + distTxt : ''} · ${TIPO_UNO[tipoDe(i)]}</div>${refTxt ? `<div class="aloj-ubic" style="color:var(--ambar);font-weight:700">${refTxt}</div>` : ''}
      ${serv.length ? `<div class="aloj-servicios">${serv.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      <div class="aloj-cuerpo"><div class="aloj-unidad">
        ${i.tipoTxt || info.length ? `<div class="sub" style="font-size:12px">Recomendado para tu grupo</div><b>${esc(trad(i.tipoTxt ? i.tipoTxt.charAt(0).toUpperCase() + i.tipoTxt.slice(1) : TIPO_UNO[tipoDe(i)]))}</b>` : ''}
        ${info.length ? `<div>${info.map(esc).join(' • ')}</div>` : ''}
        ${(i.lineas || []).filter(l => l && /Tripadvisor|📞|📍/.test(l)).map(l => `<div class="sub" style="font-size:12px">${esc(l)}</div>`).join('')}
        ${i.etiquetas && i.etiquetas.length ? `<div style="margin-top:6px">${i.etiquetas.map(t => `<span class="etiqueta ${t[1] || ''}" style="margin:0 4px 4px 0">${esc(t[0])}</span>`).join('')}</div>` : ''}</div>
        <div class="aloj-precio"><div class="sub" style="font-size:12px">${n} noche${n > 1 ? 's' : ''}, ${g.adultos} adulto${g.adultos > 1 ? 's' : ''}${g.ninos ? ', ' + g.ninos + ' niño' + (g.ninos > 1 ? 's' : '') : ''}</div>
          ${i.precio != null ? `<div>${i.precioAntes && i.precioAntes > i.precio ? `<s class="aloj-tachado">${Calc.eur(i.precioAntes)}</s> ` : ''}<span class="aloj-importe">${Calc.eur(i.precio)}</span></div>${i.noche ? `<div class="sub" style="font-size:12px">${Calc.eur(i.noche)} / noche</div>` : ''}<div class="sub" style="font-size:12px">${i.sinTasas ? 'Sin impuestos ni cargos' : 'Incluye impuestos y cargos'}</div>` : `<div class="sub">${esc(i.precioTxt || 'Precio: consúltalo')}</div>`}
          ${(i.ofertasWeb || []).length ? i.ofertasWeb.slice().sort((a, b) => (a.total || 1e9) - (b.total || 1e9)).map((o, k) => `<button class="btn ${k ? 'sec peq' : 'aloj-ver'}" style="${k ? 'margin-top:4px' : ''}" data-act="abrir" data-url="${esc(o.url)}" data-titulo="${esc(i.nombre)} en ${esc(o.fuente)}">${k ? '' : 'Ver oferta · '}${esc(o.fuente)}${o.total ? ' ' + Calc.eur(o.total) : ''} ›</button>`).join('') : `<button class="btn aloj-ver" data-act="abrir" data-url="${esc(urlB)}" data-titulo="${esc(i.nombre)} en Booking">Ver disponibilidad ›</button>`}</div></div>
      ${lineaCodigoQH(i)}
      <div class="acciones" style="margin-top:8px;flex-wrap:wrap">${acciones}${i.ta ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(i.ta)}" data-titulo="Tripadvisor">🦉 Opiniones</button>` : ''}</div></div></div>`;
}
// Idea 12: precio de Quehoteles con el código de creador frente a la oferta más barata de las demás webs
function lineaCodigoQH(i) {
  const of = i.ofertasWeb || [], q = of.find(o => /^Quehoteles/.test(o.fuente) && o.total); if (!q || !window.Conocidos) return '';
  const c = Conocidos.codigos().find(x => /quehoteles/i.test(x.sitio)); if (!c) return '';
  const pc = +((/(\d+(?:[.,]\d+)?)\s*%/.exec(c.descuento) || [])[1] || 0).toString().replace(',', '.'), con = pc ? Math.round(q.total * (1 - pc / 100) * 100) / 100 : q.total;
  const otras = of.filter(o => !/^Quehoteles/.test(o.fuente) && o.total).sort((a, b) => a.total - b.total)[0];
  const cmp = otras ? (con < otras.total ? `<b style="color:var(--verde,#7bd88f)">${Calc.eur(otras.total - con)} más barato que ${esc(otras.fuente)}</b>` : `${Calc.eur(con - otras.total)} más caro que ${esc(otras.fuente)} (${Calc.eur(otras.total)})`) : 'sin otra web con precio para comparar';
  return `<div class="sub" style="font-size:12px;margin-top:6px">🏷️ Quehoteles con el código <b>${esc(c.codigo)}</b> (${esc(c.descuento)}, sin verificar): ≈ <b>${Calc.eur(con)}</b> · ${cmp} <a href="#" data-act="copiar" data-texto="${esc(c.codigo)}">📋 Copiar código</a></div>`;
}
function enlacesOtrasWebs(v) {
  const d = destActual(v), vp = Calc.vParada(v, S.destSel || 0), loc = d.split(',')[0];
  const b = (n, u) => `<button class="btn sec peq" data-act="abrir" data-url="${esc(u)}" data-titulo="${n}">${n}</button>`;
  return `<div class="acciones" style="margin:0 0 10px;flex-wrap:wrap"><span class="sub" style="align-self:center">Ver también en:</span>${b('🦉 Tripadvisor', 'https://www.tripadvisor.es/Search?q=' + encodeURIComponent('hoteles ' + loc) + '&ssrc=h')}${b('Booking', Calc.urlBooking(vp, loc))}${b('Airbnb', `https://www.airbnb.es/s/${encodeURIComponent(d.replace(/,\s*/g, '--').replace(/\s+/g, '-'))}/homes?checkin=${vp.ida}&checkout=${vp.vuelta}&adults=${Calc.grupo(vp).adultos}&children=${Calc.grupo(vp).ninos}`)}${b('Google Hoteles', 'https://www.google.com/travel/search?q=' + encodeURIComponent('hoteles ' + loc))}</div>`;
}
function pintarAuto(tab, r) {
  if (r.error) return `<div class="aviso">⚠️ ${esc(r.error)}</div>`;
  let vis = r.items.filter(i => !i.descartado);
  if (tab === 'alojamiento') vis = aplicarFiltroAloj(vis);
  const alt = tab === 'alojamiento' ? pintarAlternativas(r) : '';
  const extraH = r.extraHtml || '';
  if (!vis.length) return alt + `<p class="sub">No hay opciones${r.items.length ? ' con estos filtros' : ''}. Prueba a cambiar fechas, destino o filtros.</p>`;
  if (!vis.length) return `<p class="sub">No se han encontrado opciones${r.items.length ? ' (has descartado todas)' : ''}. Prueba a cambiar fechas, destino o filtros.</p>`;
  if (tab === 'alojamiento') return alt + `<p class="sub" style="margin:12px 0 8px">${vis.length} alojamientos · ${esc(r.fuente)}${r.nota ? ' · ' + esc(r.nota) : ''}</p>
    ${enlacesOtrasWebs(viaje())}
    <div class="aloj-lista">${vis.map(i => tarjetaAloj(i, viaje())).join('')}</div>
    <p class="sub" style="font-size:12px;margin-top:10px">Precios de Google Hoteles para tus fechas y tu grupo; la nota es sobre 10 (Google o Tripadvisor). “Aprobar para decidir luego” lo guarda como opción; “Elegir” lo marca como tu elección para el presupuesto.</p>`;
  return extraH + alt + `<p class="sub" style="margin:12px 0 8px">${vis.length} opciones · ${esc(r.fuente)}${r.nota ? ' · ' + esc(r.nota) : ''}</p>
    <div class="tarjetas">${vis.map(i => `<div class="tarjeta chollo">${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : ''}${i.cat === 'alojamiento' ? `<div class="ubic" style="font-size:13px;color:var(--ambar);margin:2px 0 6px">📍 ${i.localidad ? esc(i.localidad) : i.localidad === '' ? 'Localidad sin datos' : '<span class="cargando"></span> localizando…'}${i.dist != null ? ' · a ' + (i.dist < 1 ? Math.round(i.dist * 1000) + ' m' : i.dist.toFixed(1) + ' km') + ' de ' + esc(destActual(viaje()).split(',')[0]) : ''}${tab === 'alojamiento' ? ' · ' + TIPO_UNO[tipoDe(i)] : ''}</div>` : ''}
      <h3 style="font-size:15px;margin-bottom:4px">${esc(i.nombre)}</h3>
      ${i.precio != null ? `<div class="precio">${Calc.eur(i.precio)} <span class="sub" style="font-size:12px;font-weight:400">${esc(i.precioTxt || '')}</span></div>` : (i.precioTxt ? `<div class="precio" style="font-size:16px">${esc(i.precioTxt)}</div>` : (i.sinPrecio ? '' : '<div class="sub">Precio no disponible: consúltalo</div>'))}
      <div class="meta">${(i.lineas || []).filter(Boolean).map(esc).join('<br>')}</div>
      ${i.etiquetas && i.etiquetas.length ? `<div style="margin-top:6px">${i.etiquetas.map(t => `<span class="etiqueta ${t[1] || ''}" style="margin:0 4px 4px 0">${esc(t[0])}</span>`).join('')}</div>` : ''}
      <div class="acciones" style="margin-top:10px">${tab.startsWith('inv') ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(i.url)}" data-titulo="${esc(i.nombre)}">▶ Ver</button><button class="btn peq" data-act="autoExcursion" data-tab="${tab}" data-id="${i.id}">🥾 Elegir</button>` : i.aprobado ? '<span class="etiqueta verde">✓ Añadido a tu viaje</span>' + (i.cat === 'alojamiento' && i.itemId ? `<button class="btn peq" data-act="reservarAloj" data-id="${i.itemId}">🛎️ Reservar alojamiento ahora</button>` : '') + (i.cat === 'actividad' && i.itemId ? `<button class="btn peq" data-act="reservarAct" data-id="${i.itemId}">🎟️ Comprar entradas</button>` : '') : `<button class="btn peq" data-act="autoAprobar" data-tab="${tab}" data-id="${i.id}">✅ Aprobar</button><button class="btn borde peq" data-act="autoAprobar" data-tab="${tab}" data-id="${i.id}" data-elegir="1">⭐ Elegir</button>`}
      ${i.url && !tab.startsWith('inv') ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(i.url)}" data-titulo="${esc(i.nombre)}">Ver</button>` : ''}${i.comparar ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(i.comparar)}" data-titulo="Comparar precios">💶 Comparar precios</button>` : ''}
      ${i.aprobado || tab.startsWith('inv') ? '' : `<button class="btn sec peq" data-act="autoDescartar" data-tab="${tab}" data-id="${i.id}" title="Descartar">✕</button>`}</div></div>`).join('')}</div>
    ${tab.startsWith('inv') ? '<p class="sub" style="font-size:12px;margin-top:10px">“Ver” abre el vídeo o el artículo. “Elegir” crea una ficha de excursión (acceso, cómo llegar, duración, distancia, dificultad y si es familiar) que se añade al resumen y al informe detallado.</p>' : ''}
    <p class="sub" style="font-size:12px;margin-top:10px;${tab.startsWith('inv') ? 'display:none' : ''}">“Aprobar” lo guarda como opción; “Elegir” lo marca como tu elección para el presupuesto. Los precios pueden variar hasta el momento de reservar.</p>`;
}
function repintar(tab) { const el = $('#autoRes'); if (el) el.innerHTML = pintarAuto(tab, AUTO[autoKey(tab)]); }

ACT.autoBuscar = async el => {
  const tab = el.dataset.tab, v = viaje(), key = autoKey(tab);
  if (tab === 'actividades') {
    v.autoActCats = [...document.querySelectorAll('#autoCats input:checked')].map(i => i.value);
    const t = document.getElementById('actTexto'); v.autoActTexto = t ? t.value.trim() : '';
    S.actModo = el.dataset.texto ? 'texto' : 'cats';
    if (S.actModo === 'texto' && !v.autoActTexto) return toast('✍️ Escribe primero qué quieres buscar');
    await guardar();
  }
  if (tab === 'vuelos') { VuelosWeb.leerOpc(v); await guardar(); }
  if ((tab === 'comida' || tab.startsWith('inv')) && !tieneClave()) return toast('🔑 Añade la clave de SerpApi en Ajustes');
  if (tab === 'comida' && document.getElementById('fCom')) { v.prefComida = FormsExtra.leerComida(document.getElementById('fCom'), v.prefComida); await guardar(); }
  if (tab === 'invNat' && document.getElementById('fNat')) { v.prefNaturaleza = FormsExtra.leerNaturaleza(document.getElementById('fNat'), v.prefNaturaleza, true); await guardar(); }
  el.disabled = true; $('#autoRes').innerHTML = '<p><span class="cargando"></span> Buscando opciones para ti…' + (tab === 'alojamiento' ? '<br><span class="sub">Leyendo OpenStreetMap, Booking, Airbnb, Trivago y Quehoteles a la vez: puede tardar hasta un minuto.</span>' : '') + '</p>';
  try { AUTO[key] = await ({ coche: autoCoche, alojamiento: x => autoAloj(Calc.vParada(x, S.destSel || 0)), vuelos: autoVuelos, actividades: autoAct, comida: autoComida, invNat: x => autoInvestigar(x, 'invNat'), invTema: x => autoInvestigar(x, 'invTema') }[tab])(v); }
  catch (e) { AUTO[key] = { error: errMsg(e) === 'SIN_CLAVE' ? 'Falta la clave de SerpApi (Ajustes).' : errMsg(e) }; }
  el.disabled = false; if (autoKey(tab) === key) repintar(tab);
};
ACT.autoDescartar = el => { const r = AUTO[autoKey(el.dataset.tab)]; const i = r.items.find(x => x.id === el.dataset.id); i.descartado = true; repintar(el.dataset.tab); };
ACT.autoExcursion = el => { const r = AUTO[autoKey(el.dataset.tab)]; Plan.crearExcursion(r.items.find(x => x.id === el.dataset.id)); };
ACT.autoAprobar = async el => {
  const tab = el.dataset.tab, r = AUTO[autoKey(tab)], i = r.items.find(x => x.id === el.dataset.id), v = viaje();
  if (i.cat === 'comida') { Plan.asignarComida({ id: uid(), cat: 'comida', estado: 'opcion', modo: 'persona', concepto: i.nombre, proveedor: i.proveedor || r.fuente, url: i.url || '', precio: i.precioNum || 0, telefono: i.telefono || '', direccion: i.direccion || '', lat: i.lat, lon: i.lon, notas: i.notas || '' }, () => { i.aprobado = true; }); return; }
  el.disabled = true;
  if (i.detalle) { try { await i.detalle(i); } catch { /* seguimos sin detalle */ } }
  v.items = v.items || [];
  const previo = v.items.find(x => x.cat === i.cat && normN(x.concepto).trim() === normN(i.nombre).trim() && (i.cat === 'alojamiento' || (x.fecha || '') === (i.fecha || '')));
  if (previo) {
    // Ya estaba en el viaje: se actualiza en lugar de duplicarlo
    if (el.dataset.elegir && !ELEG(previo) && !(await resolverEleccion(v, previo))) { el.disabled = false; return; }
    Object.assign(previo, { estado: el.dataset.elegir ? (previo.estado === 'reservada' ? 'reservada' : 'elegida') : previo.estado, precio: i.precio ?? previo.precio, telefono: i.telefono || previo.telefono, direccion: i.direccion || previo.direccion, lat: i.lat ?? previo.lat, lon: i.lon ?? previo.lon, url: i.url || previo.url, ofertas: i.ofertas || previo.ofertas });
    if (el.dataset.elegir && i.cat === 'alojamiento') v.items.filter(x => x.cat === 'alojamiento' && x !== previo && x.estado === 'elegida' && (x.parada == null || x.parada === previo.parada)).forEach(x => { x.estado = 'opcion'; });
    i.itemId = previo.id; i.aprobado = true; await guardar(); toast(el.dataset.elegir ? '⭐ Ya estaba en tu viaje: marcado como elegido' : 'Ya estaba en tu viaje'); render();
    if (el.dataset.elegir && !(+previo.precio) && ['coche', 'alojamiento', 'actividad'].includes(i.cat)) pedirPrecio(previo, i.comparar);
    return;
  }
  const multi = (v.destinos || []).filter(Boolean).length > 1, par = multi && i.cat === 'alojamiento' ? Calc.paradas(v)[S.destSel || 0] : null;
  if (el.dataset.elegir && !(await resolverEleccion(v, { cat: i.cat, concepto: i.nombre, fecha: i.fecha || '', fechaFin: i.fechaFin || '', parada: par ? par.i : null }))) { el.disabled = false; return; }
  if (el.dataset.elegir && i.cat === 'alojamiento') v.items.filter(x => x.cat === 'alojamiento' && x.estado === 'elegida' && (!multi || x.parada === (S.destSel || 0))).forEach(x => { x.estado = 'opcion'; });
  const nuevoId = uid(); i.itemId = nuevoId;
  v.items.push({ id: nuevoId, ofertas: i.ofertas, duracionMin: i.duracionMin, vueloMin: i.vueloMin, cat: i.cat, estado: el.dataset.elegir ? 'elegida' : 'opcion', modo: i.modo || 'total', concepto: i.nombre, proveedor: i.proveedor || r.fuente, url: i.url || '', precio: i.precio || 0,
    telefono: i.telefono || '', direccion: i.direccion || '', lat: i.lat, lon: i.lon, fecha: i.fecha || '', hora: i.hora || '', notas: [i.notas, fragRef(i, v), i.precio == null && !i.sinPrecio ? 'Precio pendiente de consultar' : ''].filter(Boolean).join(' · '),
    ...(par ? { parada: par.i, paradaNombre: par.destino, nochesParada: par.noches, fecha: par.ida || '', fechaFin: par.vuelta || '' } : {}) });
  i.aprobado = true; await guardar();
  toast(el.dataset.elegir ? '⭐ Elegido y añadido al presupuesto' : '✅ Añadido a tus opciones');
  render();
  // Elegido sin precio (p. ej. agencias de alquiler): se pide el precio para que el presupuesto y los informes no digan 0 €
  if (el.dataset.elegir && i.precio == null && !i.sinPrecio && ['coche', 'alojamiento', 'actividad'].includes(i.cat)) pedirPrecio(v.items.find(x => x.id === nuevoId), i.comparar);
  if (i.cat === 'alojamiento' && el.dataset.elegir && (v.excursiones || []).length) { await Plan.recalcularExcursiones(v, true); render(); }
};

function pedirPrecio(it, comparar) {
  if (!it) return;
  const que = { coche: 'el alquiler (precio total con tasas y seguro)', alojamiento: 'la estancia', actividad: 'la entrada o el tour' }[it.cat] || 'esta opción';
  const m = modal(`<h2>💶 ¿Cuánto cuesta?</h2><p><b>${esc(it.concepto)}</b> no muestra precio. Escribe el precio de ${que} para que el presupuesto y los informes salgan bien.${comparar ? ' Si no lo sabes, pulsa “Comparar precios”.' : ''}</p>
    <form class="form" id="fPre"><div class="campo"><label class="titulo">Precio (€)</label><input type="number" name="precio" min="0" step="0.01" autofocus></div>
    <div class="campo"><label class="titulo">El precio es…</label><select name="modo">${Object.entries(Calc.MODOS).map(([k, l]) => `<option value="${k}" ${(it.cat === 'actividad' ? 'persona' : 'total') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></form>
    <div class="acciones" style="justify-content:flex-end;margin-top:14px">${comparar ? `<button class="btn sec" data-act="abrir" data-url="${esc(comparar)}" data-titulo="Comparar precios">💶 Comparar precios</button>` : ''}<button class="btn sec" data-r="0">Lo pondré luego</button><button class="btn" data-r="1">💾 Guardar precio</button></div>`);
  m.querySelector('[data-r="0"]').onclick = () => { it.precioPendiente = true; guardar(); m.remove(); };
  m.querySelector('[data-r="1"]').onclick = async () => {
    const f = m.querySelector('#fPre'), p = +f.precio.value;
    if (!(p > 0)) return toast('⚠️ Escribe el precio');
    Object.assign(it, { precio: p, modo: f.modo.value, precioPendiente: false, notas: String(it.notas || '').replace(/\s*·?\s*Precio pendiente de consultar/i, '').trim() });
    await guardar(); m.remove(); render(); toast('💶 Precio guardado: ' + Calc.eur(Calc.itemTotal(it, viaje())));
  };
}

// ---------- Alojamiento
async function autoAloj(v) {
  const dest = destActual(v); if (!dest) throw new Error('Indica un destino en el cuestionario.');
  const tipos = Calc.tiposAloj(v);
  if (!tieneClave()) { const r = await alojOSM(v, dest, tipos).catch(() => ({ items: [], fuente: 'OpenStreetMap', centro: null })); return fusionarWeb(r, v, dest); }
  if (!v.ida || !v.vuelta) throw new Error('Indica las fechas de ida y vuelta para buscar precios.');
  const noches = Math.max(1, Calc.noches(v));
  const TXT = { hotel: 'hoteles', cabanas: 'cabañas', camping: 'camping', rural: 'casas rurales', apartamento: 'apartamentos', pension: 'pensiones', hostal: 'hostales' };
  const buscar = async (q, rentals) => {
    const p = { engine: 'google_hotels', q, check_in_date: v.ida, check_out_date: v.vuelta, ...Calc.serpGrupo(v), currency: 'EUR', sort_by: '3' };
    if (rentals) p.vacation_rentals = 'true';
    if (v.precioModo === 'rango') { if (+v.precioMin) p.min_price = String(+v.precioMin); if (+v.precioMax) p.max_price = String(+v.precioMax); }
    if (+filtroAloj().max) p.max_price = String(+filtroAloj().max);
    const j = await bridge.serp(p); return (j.properties || []).map(x => ({ ...x, _q: q, _rental: !!rentals }));
  };
  const peticiones = [];
  const prep = filtroAloj().zona === 'localidad' ? ' en ' : ' cerca de ';
  const HOT = ['hotel', 'pension', 'hostal'];
  const hot = tipos.filter(t => HOT.includes(t));
  if (hot.length) peticiones.push(buscar(hot.map(t => TXT[t]).join(' o ') + prep + dest, false));
  const otros = tipos.filter(t => !HOT.includes(t));
  if (otros.length) peticiones.push(buscar(otros.map(t => TXT[t]).join(' o ') + prep + dest, true));
  const c = await geocode(dest).catch(() => null);
  const [props, ta] = await Promise.all([Promise.all(peticiones).then(x => x.flat()), alojTripadvisor(dest).catch(() => [])]);
  const items = autoAlojDesde(props, v).slice(0, 40);
  // Tripadvisor: une valoraciones con los de Google y añade los que no estén
  for (const t of ta) {
    const g = items.find(i => normN(i.nombre) === normN(t.nombre) || (normN(i.nombre).includes(normN(t.nombre)) && t.nombre.length > 6));
    if (g) { g.lineas.push(`🦉 Tripadvisor: ⭐ ${t.rating || '?'} (${t.reviews || 0} opiniones)`); g.ta = t.url; if (!g.localidad && t.localidad) g.localidad = t.localidad; }
    else items.push(t);
  }
  if (c) items.forEach(i => { if (i.lat != null) i.dist = distKm(c, { lat: +i.lat, lon: +i.lon }); });
  const r = { items, fuente: ta.length ? 'Google Hoteles y Tripadvisor' : 'Google Hoteles', nota: 'filtra y ordena con los controles de arriba', centro: c };
  return fusionarWeb(r, v, dest);
}
// "22% menos de lo habitual" → precio habitual (para mostrarlo tachado como en Booking)
function precioHabitual(precio, deal) {
  const m = String(deal || '').match(/(\d{1,2})\s?%/); if (!precio || !m) return null;
  const pct = +m[1] / 100; return pct > 0 && pct < 0.9 ? Math.round(precio / (1 - pct)) : null;
}
function autoAlojDesde(props, v) {
  const noches = Math.max(1, Calc.noches(v));
  const serv = v.servicios || [];
  return props.map(x => {
    const am = (x.amenities || []).join(' · ');
    const ok = serv.filter(s => SERV_RE[s] && SERV_RE[s].test(am + ' ' + (x.description || '')));
    const noche = x.rate_per_night && x.rate_per_night.extracted_lowest, total = x.total_rate && x.total_rate.extracted_lowest;
    return { id: uid(), cat: 'alojamiento', nombre: x.name, img: x.images && x.images[0] && (x.images[0].thumbnail || x.images[0].original_image),
      precio: total || (noche ? noche * noches : null), precioTxt: total || noche ? `total ${noches} noches${noche ? ' · ' + Calc.eur(noche) + '/noche' : ''}` : '', modo: 'total',
      lineas: [x.type ? x.type + (x.hotel_class ? ' · ' + x.hotel_class : '') : '', x.overall_rating ? `⭐ ${x.overall_rating} (${x.reviews || 0} opiniones)` : '', x.check_in_time ? 'Entrada ' + x.check_in_time : '', am.slice(0, 140)],
      etiquetas: serv.length ? [[`Cumple ${ok.length}/${serv.length} servicios`, ok.length === serv.length ? 'verde' : 'ambar']] : [],
      cumple: ok.length, totalServ: serv.length, noche: noche || (total ? total / noches : null), rating: x.overall_rating || 0, lat: x.gps_coordinates && x.gps_coordinates.latitude, lon: x.gps_coordinates && x.gps_coordinates.longitude, url: x.link || '', proveedor: 'Google Hoteles', notas: serv.length ? 'Servicios encontrados: ' + (ok.join(', ') || 'ninguno confirmado') : '',
      token: x.property_token, tipoTxt: x.type || '', desc: x.description || '', rental: !!x._rental,
      // Datos para la ficha al estilo Booking
      estrellas: x.extracted_hotel_class || (parseInt(x.hotel_class, 10) || 0), reviews: x.reviews || 0, servicios: (x.amenities || []).slice(0, 6), info: (x.essential_info || []).slice(0, 6),
      deal: x.deal || '', dealTxt: x.deal_description || '', precioAntes: precioHabitual(total || (noche ? noche * noches : null), x.deal),
      sinTasas: !!(x.total_rate && x.total_rate.extracted_before_taxes_fees && !x.total_rate.extracted_lowest), fotos: (x.images || []).slice(0, 5).map(im => im.thumbnail || im.original_image).filter(Boolean),
      detalle: async it => { if (!it.token) return; const d = await bridge.serp({ engine: 'google_hotels', q: x._q || x.name, property_token: it.token, check_in_date: v.ida, check_out_date: v.vuelta, ...Calc.serpGrupo(v), currency: 'EUR' }); it.telefono = d.phone || ''; it.direccion = d.address || ''; if (!it.url && d.link) it.url = d.link;
        it.ofertas = (d.prices || d.featured_prices || []).filter(o => o.link).slice(0, 8).map(o => ({ fuente: o.source || 'Oferta', url: o.link, noche: o.rate_per_night && o.rate_per_night.extracted_lowest, total: o.total_rate && o.total_rate.extracted_lowest, oficial: !!o.official })); } };
  }).filter(i => i.nombre);
}
async function alojOSM(v, dest, tipos) {
  const c = await geocode(dest);
  const MAP = { hotel: 'hotel|motel|hostel', rural: 'guest_house', cabanas: 'chalet|alpine_hut|wilderness_hut', camping: 'camp_site|caravan_site', apartamento: 'apartment', pension: 'guest_house', hostal: 'hostel|guest_house' };
  const re = tipos.map(t => MAP[t]).join('|');
  const z = filtroAloj().zona; const R = z === 'localidad' ? 6000 : +z * 1000;
  const els = await overpass(`nwr(around:${R},${c.lat},${c.lon})["tourism"~"^(${re}|guest_house|hostel)$"]["name"];out tags center 200;`);
  const items = els.map(e => { const t = e.tags, pt = ptoDe(e); const dir = [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ');
    return { id: uid(), cat: 'alojamiento', nombre: t.name, tipoTxt: t.tourism, localidad: t['addr:city'] || null, precio: null, modo: 'noche', lat: pt.lat, lon: pt.lon, dist: distKm(c, pt), telefono: (t.phone || t['contact:phone'] || '').split(';')[0], direccion: dir, url: t.website || t['contact:website'] || '',
      fotoWeb: t.website || t['contact:website'] || t.url || '', wikidata: t.wikidata || '', commons: t.wikimedia_commons || '', img: /^https:\/\//.test(t.image || '') ? t.image : '', estrellas: +t.stars || 0,
      lineas: [t.stars ? '⭐'.repeat(Math.min(5, +t.stars || 0)) : '', 'A ' + distKm(c, pt).toFixed(1) + ' km del centro', (t.phone || t['contact:phone']) ? '📞 ' + (t.phone || t['contact:phone']) : '', dir ? '📍 ' + dir : ''], proveedor: 'OpenStreetMap' }; })
    .sort((a, b) => (b.telefono || b.url ? 1 : 0) - (a.telefono || a.url ? 1 : 0) || a.dist - b.dist);
  return { items: items.slice(0, 60), fuente: 'OpenStreetMap', centro: c };
}

// ---------- Resultados de Booking, Airbnb y Trivago (se leen de sus webs con una ventana oculta; ver main.js)
const SITIO_WEB = { booking: 'Booking', airbnb: 'Airbnb', trivago: 'Trivago', quehoteles: 'Quehoteles' };
const claveNombre = n => normN(n).replace(/\b(hotel|apartamentos?|casa rural|casa|apartment|hostal|pension)\b/g, '').replace(/[^a-z0-9]/g, '');
function itemWeb(x, sitio, v) {
  const n = Math.max(1, Calc.noches(v)), total = x.total || (x.noche ? x.noche * n : null), noche = x.noche || (total ? total / n : null);
  return { id: uid(), cat: 'alojamiento', nombre: x.nombre, img: x.img || '', precio: total, modo: 'total', precioTxt: total ? 'total ' + n + ' noches' : '', noche, rating: x.nota || 0, reviews: x.reviews || 0, estrellas: x.estrellas || 0,
    localidad: x.localidad || null, dist: x.dist ?? null, tipoTxt: x.tipo || '', rental: sitio === 'airbnb', url: x.url, proveedor: SITIO_WEB[sitio], info: x.extra ? x.extra.split(' · ').filter(Boolean) : [],
    lineas: [x.tipo || '', x.nota ? `⭐ ${(x.nota).toFixed(1)} (${x.reviews || 0} opiniones) · ${SITIO_WEB[sitio]}` : ''], etiquetas: sitio === 'quehoteles' ? [['Quehoteles', 'ambar']] : [], ofertasWeb: [{ fuente: SITIO_WEB[sitio], url: x.url, total, noche }], cumple: 0, totalServ: 0 };
}
function unir(base, w) {
  if (w.etiquetas && w.etiquetas.length) base.etiquetas = (base.etiquetas || []).concat(w.etiquetas);
  const of = w.ofertasWeb[0]; base.ofertasWeb = (base.ofertasWeb || []).concat(w.ofertasWeb);
  const conPrecio = base.ofertasWeb.filter(o => o.total).sort((a, b) => a.total - b.total)[0];
  if (conPrecio) { base.precio = conPrecio.total; base.noche = conPrecio.noche || base.noche; base.url = conPrecio.url; base.proveedor = conPrecio.fuente; base.precioTxt = w.precioTxt || base.precioTxt; }
  else if (!base.url) base.url = of.url;
  if (!base.img && w.img) base.img = w.img; if (!base.rating && w.rating) { base.rating = w.rating; base.reviews = w.reviews; }
  if (!base.localidad && w.localidad) base.localidad = w.localidad; if (base.dist == null && w.dist != null) base.dist = w.dist;
  if (!base.estrellas && w.estrellas) base.estrellas = w.estrellas; if (!(base.info || []).length && w.info.length) base.info = w.info;
  base.lineas = (base.lineas || []).concat(w.lineas.filter(l => l && /⭐/.test(l)));
}
async function fusionarWeb(r, v, dest) {
  const avisos = [];
  if (!v.ida || !v.vuelta) avisos.push('indica las fechas de ida y vuelta para ver también Booking, Airbnb, Trivago y Quehoteles');
  else {
    const g = Calc.grupo(v);
    let res = []; try { res = await bridge.alojWeb({ destino: dest, ida: v.ida, vuelta: v.vuelta, adultos: g.adultos, ninos: g.ninos, edades: g.edades, habitaciones: +v.habitaciones || 1 }); } catch (e) { avisos.push('no se pudieron leer las webs de reservas (' + errMsg(e) + ')'); }
    const porClave = new Map(); r.items.forEach(i => porClave.set(claveNombre(i.nombre), i));
    for (const { sitio, items, error } of res) {
      if (error || !items.length) { avisos.push(SITIO_WEB[sitio] + (error ? ' no respondió (' + error + ')' : ' no devolvió resultados')); continue; }
      for (const x of items) {
        const w = itemWeb(x, sitio, v), k = claveNombre(w.nombre); if (!k) continue;
        let b = porClave.get(k); if (!b && k.length > 7) for (const [k2, i2] of porClave) if (k2.length > 7 && (k2.includes(k) || k.includes(k2))) { b = i2; break; }
        if (b) unir(b, w); else { r.items.push(w); porClave.set(k, w); }
      }
      r.fuentesWeb = (r.fuentesWeb || []).concat(SITIO_WEB[sitio] + ' (' + items.length + ')');
    }
  }
  r.fuente = [r.fuente, ...(r.fuentesWeb || [])].filter(Boolean).join(' · ');
  const cq = (window.Conocidos && r.fuentesWeb || []).some(f => /^Quehoteles/.test(f)) ? Conocidos.codigos().find(c => /quehoteles/i.test(c.sitio)) : null;
  r.nota = (cq ? `Código de creador para Quehoteles: ${cq.codigo} (${cq.descuento}, sin verificar; pruébalo al pagar). ` : '') + (avisos.length ? 'Aviso: ' + avisos.join('; ') + '. ' : '') + 'TripAdvisor no permite leer sus resultados desde la app: usa el botón «Ver también en Tripadvisor».';
  completarUbicacion(r, v, dest);
  return r;
}

// ---------- Tripadvisor y ubicación (localidad + km al destino)
async function alojTripadvisor(dest) {
  const j = await bridge.serp({ engine: 'tripadvisor', q: dest, ssrc: 'h', tripadvisor_domain: 'tripadvisor.es', limit: '20' });
  return (j.places || []).filter(p => p.title && (!p.place_type || p.place_type === 'ACCOMMODATION' || p.place_type === 'VACATION_RENTAL')).map(p => ({
    id: uid(), cat: 'alojamiento', nombre: p.title, img: p.thumbnail, precio: null, precioTxt: 'Precio: consúltalo en Tripadvisor', modo: 'total', proveedor: 'Tripadvisor', url: p.link || '', ta: p.link,
    rating: p.rating || 0, reviews: p.reviews || 0, localidad: (p.location || '').split(',')[0].trim() || null, ubicTxt: p.location || '', tipoTxt: p.place_type === 'VACATION_RENTAL' ? 'vacation rental' : '', desc: p.description || '',
    lineas: ['🦉 Tripadvisor', p.rating ? `⭐ ${p.rating} (${p.reviews || 0} opiniones)` : '', (p.description || '').slice(0, 140)], etiquetas: [['Tripadvisor', 'verde']] }));
}
async function localidadDe(lat, lon) {
  const cache = (DB.cache.loc = DB.cache.loc || {}); const k = (+lat).toFixed(3) + ',' + (+lon).toFixed(3);
  if (cache[k]) return cache[k];
  let n = '';
  try { const j = await bridge.getJson(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=es`); n = j.city || j.locality || ''; } catch { /* probamos Nominatim */ }
  if (!n) { try { const j = await bridge.getJson(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=12&accept-language=es&lat=${lat}&lon=${lon}`); const a = j.address || {}; n = a.village || a.town || a.city || a.municipality || ''; } catch { /* sin datos */ } }
  if (n) cache[k] = n; return n;
}
async function completarUbicacion(r, v, dest) {
  const c = r.centro || await geocode(dest).catch(() => null);
  const pend = r.items.filter(i => !i.localidad && i.lat != null);
  const sinPto = r.items.filter(i => i.lat == null && i.localidad);
  for (let k = 0; k < pend.length; k += 5) {
    await Promise.all(pend.slice(k, k + 5).map(async i => { i.localidad = (await localidadDe(i.lat, i.lon)) || ''; }));
    if (AUTO[autoKey('alojamiento')] === r) repintar('alojamiento');
  }
  for (const i of sinPto) { try { const g = await geocode(i.ubicTxt || i.localidad); i.lat = g.lat; i.lon = g.lon; if (c) i.dist = distKm(c, g); } catch { /* sin distancia */ } }
  await guardar();
  if (AUTO[autoKey('alojamiento')] === r) repintar('alojamiento');
}

// ---------- Vuelos
async function autoVuelos(v) {
  if (!tieneClave()) return VuelosWeb.autoVuelosWeb(v);
  if (!v.iataOrigen || !v.iataDestino) { await autoCodigos(v); await guardar(); }
  const o = ProvUtil.iata(v.iataOrigen, v.origen), d = ProvUtil.iata(v.iataDestino, destActual(v));
  if (!o || !d) throw new Error('No encontré aeropuertos cerca del origen o del destino. Elígelos en el panel “Aeropuertos” de esta pestaña.');
  if (!v.ida) throw new Error('Indica la fecha de ida.');
  const p = { engine: 'google_flights', departure_id: o, arrival_id: d, outbound_date: v.ida, adults: String(Calc.grupo(v).adultos), ...(Calc.grupo(v).ninos ? { children: String(Calc.grupo(v).ninos) } : {}), currency: 'EUR', sort_by: '2' };
  if (v.vuelta) { p.type = '1'; p.return_date = v.vuelta; } else p.type = '2';
  const j = await bridge.serp(p);
  const link = j.search_metadata && j.search_metadata.google_flights_url;
  const lista = [...(j.best_flights || []).map(x => ({ ...x, _best: true })), ...(j.other_flights || [])];
  const hm = m => Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  const items = lista.map(x => {
    const tramos = x.flights || [], f0 = tramos[0] || {}, fN = tramos[tramos.length - 1] || {};
    const sal = (f0.departure_airport || {}).time || '', lle = (fN.arrival_airport || {}).time || '';
    const aerolineas = [...new Set(tramos.map(t => t.airline))].join(' + ');
    const enAire = tramos.reduce((s2, t) => s2 + (+t.duration || 0), 0);
    return { id: uid(), cat: 'vuelo', nombre: `${aerolineas} · ${o} → ${d}`, precio: x.price ?? null, modo: 'total', precioTxt: v.vuelta ? 'ida y vuelta, todos los viajeros' : 'solo ida, todos los viajeros',
      lineas: [`🛫 ${sal.slice(11)} (${(f0.departure_airport || {}).id || o}) → 🛬 ${lle.slice(11)} (${(fN.arrival_airport || {}).id || d})`, `⏱️ Tiempo de vuelo ${hm(enAire || x.total_duration || 0)}${tramos.length > 1 ? ' · total con escalas ' + hm(x.total_duration || 0) : ''} · ${tramos.length === 1 ? 'Directo' : (tramos.length - 1) + ' escala(s)'}`, tramos.map(t => t.flight_number).join(', '), (x.layovers || []).map(l => 'Escala en ' + l.name + ' (' + hm(l.duration || 0) + ')').join(' · ')],
      etiquetas: [x._best ? ['Mejor opción', 'naranja'] : null, tramos.length === 1 ? ['Directo', 'verde'] : null].filter(Boolean), img: f0.airline_logo || x.airline_logo,
      url: link, fecha: v.ida, hora: `${sal.slice(11)} – ${lle.slice(11)}`, proveedor: 'Google Flights', duracionMin: x.total_duration || enAire || null, vueloMin: enAire || x.total_duration || null, notas: v.vuelta ? 'Precio de ida y vuelta; el vuelo de vuelta se elige al reservar.' : '' };
  });
  items.sort((a, b) => (a.precio ?? 1e9) - (b.precio ?? 1e9));
  return { items, fuente: 'Google Flights', nota: 'del más barato al más caro' };
}

// ---------- Actividades
async function autoAct(v) {
  const dest = destActual(v); if (!dest) throw new Error('Indica un destino en el cuestionario.');
  const cats = v.autoActCats && v.autoActCats.length ? v.autoActCats : ['atracciones', 'museos', 'guiadas'];
  const c = await geocode(dest);
  if (!tieneClave()) return actOSM(c, cats);
  if (S.actModo === 'texto' && v.autoActTexto) return actTexto(v, c, dest, v.autoActTexto);
  const t = Temas.tema(v);
  const res = await Promise.all(cats.map(k => bridge.serp({ engine: 'google_maps', type: 'search', q: ACT_CATS[k][1] + (t && !['escape', 'terror'].includes(k) ? ' ' + t.kw.split(' ')[0] : '') + ' en ' + dest, ll: `@${c.lat},${c.lon},13z` }).then(j => (j.local_results || []).map(x => ({ ...x, _cat: k })))));
  return { items: mapsItems(res.flat(), c, 'actividad', x => ACT_CATS[x._cat][0]), fuente: 'Google Maps', nota: 'ordenado por valoración' };
}
function mapsItems(lst, c, cat, etiquetaFn) {
  const vistos = new Set();
  return lst.filter(x => x.title && !vistos.has(x.title) && vistos.add(x.title)).map(x => {
    const g = x.gps_coordinates; const dist = g ? distKm(c, { lat: g.latitude, lon: g.longitude }) : null;
    const num = x.price && (String(x.price).match(/(\d+)\D+(\d+)/) || String(x.price).match(/(\d+)/));
    return { id: uid(), cat, nombre: x.title, img: x.thumbnail, precio: null, precioTxt: x.price ? 'Precio: ' + x.price : '', modo: 'persona',
      lineas: [x.type || '', x.rating ? `⭐ ${x.rating} (${x.reviews || 0} opiniones)` : '', dist != null ? '📏 A ' + (dist < 1 ? Math.round(dist * 1000) + ' m' : dist.toFixed(1) + ' km') + ' del centro' : '', x.phone ? '📞 ' + x.phone : '', x.address ? '📍 ' + x.address : '', x.description || ''],
      etiquetas: [etiquetaFn ? [etiquetaFn(x), 'naranja'] : null].filter(Boolean), url: x.website || (x.place_id ? 'https://www.google.com/maps/place/?q=place_id:' + x.place_id : 'https://www.google.com/maps/search/' + encodeURIComponent(x.title + ' ' + (x.address || ''))),
      telefono: x.phone || '', direccion: x.address || '', lat: g ? g.latitude : undefined, lon: g ? g.longitude : undefined, proveedor: 'Google Maps', rating: x.rating || 0, dist, precioNum: num ? +num[num.length > 2 ? 2 : 1] : null,
      notas: x.price ? 'Precio orientativo: ' + x.price : '' };
  }).sort((a, b) => (b.rating || 0) - (a.rating || 0));
}
async function actTexto(v, c, dest, q) {
  if (tieneClave()) {
    const j = await bridge.serp({ engine: 'google_maps', type: 'search', q: q + ' ' + dest, ll: `@${c.lat},${c.lon},12z` });
    let lst = j.local_results || (j.place_results ? [j.place_results] : []);
    return { items: mapsItems(lst, c, 'actividad', () => '🔎 ' + q), fuente: 'Google Maps', nota: 'resultados para «' + q + '»' };
  }
  const rx = q.replace(/[.*+?^${}()|[\]\\"]/g, ' ').trim().replace(/\s+/g, '.*');
  const els = await overpass(`nwr(around:25000,${c.lat},${c.lon})["name"~"${rx}",i];out tags center 80;`);
  const r = await actOSMItems(els, c);
  return { items: r, fuente: 'OpenStreetMap', nota: 'resultados para «' + q + '» (sin precios: con la clave de SerpApi busca en Google Maps)' };
}
function actOSMItems(els, c) {
  return els.filter(e => e.tags && e.tags.name).map(e => { const t = e.tags, pt = ptoDe(e), dist = distKm(c, pt); const dir = [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ');
    return { id: uid(), cat: 'actividad', nombre: t.name, precio: null, modo: 'persona', lat: pt.lat, lon: pt.lon, telefono: (t.phone || t['contact:phone'] || '').split(';')[0], direccion: dir, url: t.website || t['contact:website'] || '', dist, proveedor: 'OpenStreetMap',
      lineas: [t.tourism || t.historic || t.leisure || t.amenity || '', 'A ' + dist.toFixed(1) + ' km del centro', t.opening_hours ? 'Horario: ' + t.opening_hours : '', t.phone ? '📞 ' + t.phone : '', dir ? '📍 ' + dir : ''] }; }).sort((a, b) => a.dist - b.dist).slice(0, 40);
}
async function actOSM(c, cats) {
  const sel = { atracciones: ['nwr["tourism"="attraction"]["name"]'], museos: ['nwr["tourism"~"^(museum|gallery)$"]["name"]'], guiadas: [], parques: ['nwr["tourism"~"^(theme_park|zoo|aquarium)$"]["name"]', 'nwr["leisure"="water_park"]["name"]'],
    espectaculos: ['nwr["amenity"~"^(theatre|arts_centre)$"]["name"]'], escape: ['nwr["leisure"="escape_game"]["name"]'], terror: ['nwr["leisure"="escape_game"]["name"]', 'nwr["tourism"="attraction"]["attraction"~"haunted|ghost"]["name"]'],
    lugares: ['nwr["tourism"~"^(attraction|viewpoint|artwork)$"]["name"]', 'nwr["historic"~"^(castle|monument|ruins|church|archaeological_site|palace|fort|city_gate|tower)$"]["name"]', 'nwr["amenity"="place_of_worship"]["historic"]["name"]'] };
  const partes = [...new Set(cats.flatMap(k => sel[k] || []))].map(s => s.replace(/^nwr/, `nwr(around:12000,${c.lat},${c.lon})`));
  if (!partes.length) return { items: [], fuente: 'OpenStreetMap' };
  const els = await overpass('(' + partes.join(';') + ';);out tags center 200;');
  const items = actOSMItems(els, c);
  return { items, fuente: 'OpenStreetMap', nota: 'sin precios: añade una clave de SerpApi para ver precios y valoraciones' };
}

// ---------- Restaurantes con precios (Google Maps)
async function autoComida(v) {
  const dest = destActual(v); if (!dest) throw new Error('Indica un destino en el cuestionario.');
  const p = Object.assign({ tipos: ['restaurant'], precio: 'indiferente', dietas: [], ninos: false, radio: 2, punto: '' }, v.prefComida || {});
  const c = await geocode(p.punto || dest);
  const D = { vegan: 'vegano', vegetarian: 'vegetariano', gluten_free: 'sin gluten', lactose_free: 'sin lactosa' };
  const tem = p.tematicos ? FormsExtra.temaComidaTxt(p) : '';
  const q = p.tematicos ? ['restaurantes y bares temáticos', tem ? 'de ' + tem : '', p.dietas.map(d => D[d]).join(' '), p.ninos ? 'para niños' : ''].filter(Boolean).join(' ')
    : ['restaurantes', p.precio === 'barato' ? 'baratos' : p.precio === 'caro' ? 'de alta cocina' : '', p.dietas.map(d => D[d]).join(' '), p.ninos ? 'familiares con menú infantil' : '', p.tipos.includes('bar') ? 'y bares de tapas' : ''].filter(Boolean).join(' ');
  const alr = p.zona === 'alrededores', R = alr ? Math.max(+p.radio || 2, 10) : Math.max(+p.radio || 2, 0.5);
  const loc = normN((p.punto || dest).split(',')[0]);
  const taComida = bridge.serp({ engine: 'tripadvisor', q: [p.tematicos ? 'restaurante temático ' + tem : p.tipos.includes('bar') && !p.tipos.includes('restaurant') ? 'bares' : 'restaurantes', p.dietas.map(d => D[d]).join(' '), dest].filter(Boolean).join(' '), ssrc: 'r', tripadvisor_domain: 'tripadvisor.es', limit: '30' });
  taComida.catch(() => null);
  const j = await bridge.serp({ engine: 'google_maps', type: 'search', q: q + (alr ? ' cerca de ' : ' en ') + dest, ll: `@${c.lat},${c.lon},${alr ? 12 : 15}z` });
  let items = mapsItems(j.local_results || [], c, 'comida', null).filter(i => (i.dist == null || i.dist <= R * 1.5) && (alr || !i.direccion || normN(i.direccion).includes(loc) || (i.dist != null && i.dist <= R)));
  const nivel = { barato: 1, medio: 2, caro: 3 }[p.precio];
  if (nivel) items = items.filter(i => { const e = (i.precioTxt.match(/€/g) || []).length; return !e || (nivel === 1 ? e <= 1 : nivel === 2 ? e === 2 : e >= 3) || (i.precioNum && (nivel === 1 ? i.precioNum <= 20 : nivel === 2 ? i.precioNum <= 40 : i.precioNum > 35)); });
  items.forEach(i => { i.lineas.push(i.url ? '🧾 Carta y fotos en su ficha' : ''); });
  // Tripadvisor primero; se completa con teléfono, dirección y distancia de Google Maps cuando coincide el local
  let ta = [];
  try {
    const jt = await taComida;
    ta = (jt.places || []).filter(x => x.title && (!x.place_type || x.place_type === 'EATERY') && (alr || !x.location || normN(x.location).includes(loc))).map(x => {
      const g = items.find(i => normN(i.nombre) === normN(x.title) || (normN(x.title).length > 5 && (normN(i.nombre).includes(normN(x.title)) || normN(x.title).includes(normN(i.nombre)))));
      if (g) g.duplicado = true;
      return { id: uid(), cat: 'comida', nombre: x.title, img: x.thumbnail || (g && g.img), precio: null, precioTxt: g ? g.precioTxt : '', precioNum: g ? g.precioNum : null, modo: 'persona', proveedor: 'Tripadvisor',
        url: x.link || (g && g.url) || '', telefono: g ? g.telefono : '', direccion: g ? g.direccion : '', lat: g && g.lat, lon: g && g.lon, dist: g ? g.dist : null, rating: x.rating || 0,
        lineas: [`🦉 Tripadvisor: ⭐ ${x.rating || '?'} (${x.reviews || 0} opiniones)`, x.location ? '📍 ' + x.location : '', g && g.dist != null ? '📏 A ' + (g.dist < 1 ? Math.round(g.dist * 1000) + ' m' : g.dist.toFixed(1) + ' km') + ' del centro' : '', g && g.telefono ? '📞 ' + g.telefono : '', g && g.direccion ? '📍 ' + g.direccion : '', (x.description || (x.highlighted_review && x.highlighted_review.text) || '').slice(0, 140)],
        etiquetas: [['Tripadvisor', 'verde']], notas: x.link ? 'Tripadvisor: ' + x.link : '' };
    });
  } catch { /* Tripadvisor no disponible: seguimos con Google Maps */ }
  if (nivel && ta.length) ta = ta.filter(i => { const e = (i.precioTxt.match(/€/g) || []).length; return !e || (nivel === 1 ? e <= 1 : nivel === 2 ? e === 2 : e >= 3); });
  items = ta.concat(items.filter(i => !i.duplicado));
  // Locales temáticos: se marcan los que lo indican en su nombre o descripción y salen primero
  if (p.tematicos) { items.forEach(i => { i.tematico = FormsExtra.esTematico(p, [i.nombre, ...(i.lineas || [])].join(' ')); if (i.tematico) (i.etiquetas = i.etiquetas || []).unshift(['🎭 Temático', 'naranja']); }); items.sort((a, b) => (b.tematico ? 1 : 0) - (a.tematico ? 1 : 0)); }
  return { items, fuente: ta.length ? 'Tripadvisor y Google Maps' : 'Google Maps', nota: ta.length ? 'primero los de Tripadvisor' : q };
}

// ---------- Investigar en YouTube, blogs y artículos
function consultasInv(v, tipo) {
  const dest = destActual(v);
  if (tipo === 'invNat') {
    const p = Object.assign({ tipos: ['cascadas', 'miradores'], maxKm: 5, dificultad: 'familiar', modo: 'ambos' }, v.prefNaturaleza || {}, (v.prefNaturaleza || {}).maxKmTab != null ? { maxKm: v.prefNaturaleza.maxKmTab } : {});
    const que = p.tipos.map(t => ({ cascadas: 'cascadas', miradores: 'miradores', monumentos: 'monumentos naturales', espacios: 'parques naturales', lagos: 'lagos', cuevas: 'cuevas', cimas: 'picos', playas: 'calas', senderos: 'rutas de senderismo' }[t])).filter(Boolean).slice(0, 3).join(' ');
    const dif = { familiar: 'fáciles con niños', moderada: 'moderadas', forma: 'exigentes' }[p.dificultad] || '';
    return { web: `${p.modo === 'coche' ? 'ruta en coche' : 'rutas'} ${dif} ${que} cerca de ${dest}`, yt: `rutas ${que} ${dest} ${dif}` };
  }
  const t = Temas.tema(v);
  return t ? { web: `${t.kw.split(' ').slice(0, 2).join(' ')} ${dest} qué ver lugares imprescindibles`, yt: `${dest} ${t.kw.split(' ').slice(0, 2).join(' ')} lugares` } : { web: `qué ver en ${dest} lugares imprescindibles`, yt: `qué ver en ${dest}` };
}
async function autoInvestigar(v, tipo) {
  if (!tieneClave()) throw new Error('Para buscar en YouTube, blogs y artículos hace falta la clave de SerpApi (Ajustes). Mientras tanto usa los botones de búsqueda de abajo.');
  if (!destActual(v)) throw new Error('Indica un destino en el cuestionario.');
  const q = consultasInv(v, tipo);
  const [yt, blogs, art] = await Promise.all([
    bridge.serp({ engine: 'youtube', search_query: q.yt, gl: 'es', hl: 'es' }).catch(() => ({})),
    bridge.serp({ engine: 'google', q: q.web + ' blog', num: '10' }).catch(() => ({})),
    bridge.serp({ engine: 'google', q: q.web + ' -site:youtube.com', num: '10' }).catch(() => ({}))
  ]);
  const items = [];
  (yt.video_results || []).slice(0, 8).forEach((x, i) => items.push({ id: uid(), cat: 'actividad', orden: i * 2, nombre: x.title, img: x.thumbnail && (x.thumbnail.static || x.thumbnail), precio: null, precioTxt: '', modo: 'total', url: x.link,
    lineas: [x.channel && x.channel.name ? '📺 ' + x.channel.name : '', [x.views ? Number(x.views).toLocaleString('es-ES') + ' visualizaciones' : '', x.length, x.published_date].filter(Boolean).join(' · '), (x.description || '').slice(0, 140)],
    etiquetas: [['YouTube', 'naranja']], proveedor: 'YouTube', sinPrecio: true, notas: 'Vídeo: ' + x.link }));
  const vistos = new Set();
  [...(blogs.organic_results || []), ...(art.organic_results || [])].forEach((x, i) => { if (!x.link || vistos.has(x.link)) return; vistos.add(x.link);
    items.push({ id: uid(), cat: 'actividad', orden: i * 2 + 1, nombre: x.title, img: x.thumbnail, precio: null, precioTxt: '', modo: 'total', url: x.link,
      lineas: ['🌐 ' + (x.source || x.displayed_link || ''), x.date || '', (x.snippet || '').slice(0, 180)], etiquetas: [[/blog/i.test(x.link + (x.source || '')) ? 'Blog' : 'Artículo', 'ambar']], proveedor: x.source || 'Web', sinPrecio: true, notas: 'Fuente: ' + x.link }); });
  items.sort((a, b) => a.orden - b.orden);
  return { items: items.slice(0, 24), fuente: 'YouTube, blogs y artículos', nota: '“' + q.web + '”' };
}
function panelInvestigar(tipo) { return ClaudeCopia.pista(); }

// ---------- Distancia a un lugar de referencia (p. ej. Europa-Park): distancia REAL andando por calles, no en línea recta
function refBloque(v) {
  const ref = v.refAloj || {};
  return `<div style="margin-bottom:12px"><div class="titulo" style="font-weight:700">📍 Cerca de un lugar (ej.: Europa-Park)</div>
    <div class="fila" style="gap:8px;flex-wrap:wrap;margin-top:6px"><input type="text" id="refTexto" value="${esc(ref.texto || '')}" placeholder="Escribe el lugar al que quieres llegar andando desde el alojamiento" style="flex:3;min-width:260px"><button class="btn" data-act="refFijar">📍 Fijar lugar</button>${ref.lat ? '<button class="btn sec" data-act="refQuitar">✕ Quitar</button>' : ''}</div>
    <div class="sub" style="margin-top:4px">${ref.lat ? `Midiendo la distancia <b>a pie por calles</b> desde cada alojamiento hasta <b>${esc(ref.nombre)}</b>. Elige «Más cerca de…» en Ordenar por y la distancia máxima a pie en los filtros. También se lo pediré a Claude en «Pedir a Claude».` : 'Fija un lugar y cada alojamiento mostrará cuánto hay andando hasta él; podrás ordenar y filtrar por esa distancia.'}</div></div>`;
}
ACT.refFijar = async el => {
  const v = viaje(), t = ($('#refTexto').value || '').trim(); if (!t) return toast('⚠️ Escribe el lugar');
  el.disabled = true;
  try {
    const dest = destActual(v); let g = null;
    for (const q of [t + ', ' + dest, t]) { try { g = await geocode(q, ''); if (g) break; } catch { /* siguiente */ } }
    if (!g) throw new Error('No encuentro ese lugar. Prueba con nombre y localidad (p. ej. «Europa-Park, Rust»).');
    v.refAloj = { texto: t, nombre: t.split(',')[0].trim(), lat: g.lat, lon: g.lon };
    const r = AUTO[autoKey('alojamiento')]; if (r) (r.items || []).forEach(i => { delete i.refKm; delete i.refMin; delete i.refExacta; });
    S.fAloj = Object.assign(filtroAloj(), { viaje: v.id, orden: 'ref' }); await guardar(); render(); toast('📍 Lugar fijado: ' + v.refAloj.nombre);
  } catch (e) { el.disabled = false; toast('⚠️ ' + errMsg(e)); }
};
ACT.refQuitar = async () => { const v = viaje(); delete v.refAloj; const r = AUTO[autoKey('alojamiento')]; if (r) (r.items || []).forEach(i => { delete i.refKm; delete i.refMin; delete i.refExacta; }); S.fAloj = Object.assign(filtroAloj(), { viaje: v.id, orden: 'precio', refmax: 0 }); await guardar(); render(); };
let REF_EN_CURSO = false;
// Calcula en segundo plano la distancia a pie de cada resultado (ruta andando de OpenStreetMap/FOSSGIS; si falla, línea recta × 1,3)
async function calcularRefLazy(lst) {
  const v = viaje(), ref = v && v.refAloj; if (!ref || !ref.lat || REF_EN_CURSO) return;
  const pend = lst.filter(i => i.refKm == null && !i.refFallo);
  if (!pend.length) return;
  REF_EN_CURSO = true;
  try {
    for (const i of pend) if (i.lat == null) { try { const g = await geocode(i.ubicTxt || i.direccion || (i.nombre + ', ' + (i.localidad || destActual(v))), ''); if (g) { i.lat = g.lat; i.lon = g.lon; } } catch { /* sin coordenadas */ } }
    const rec = pend.filter(i => i.lat != null).map(i => ({ i, d: distKm(ref, { lat: +i.lat, lon: +i.lon }) })).sort((a, b) => a.d - b.d);
    for (const x of rec) { x.i.refKm = x.d * 1.3; x.i.refMin = Math.round(x.d * 1.3 / 5 * 60); x.i.refExacta = false; } // provisional
    const top = rec.slice(0, 30); let k = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (k < top.length) {
        const { i } = top[k++];
        try {
          const j = await bridge.getJson(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${ref.lon},${ref.lat};${i.lon},${i.lat}?overview=false`);
          const r0 = j && j.routes && j.routes[0]; if (r0) { i.refKm = r0.distance / 1000; i.refMin = Math.max(1, Math.round(r0.duration / 60)); i.refExacta = true; }
        } catch { /* se queda la estimación en línea recta */ }
      }
    }));
    pend.filter(i => i.refKm == null).forEach(i => { i.refFallo = true; });
  } finally { REF_EN_CURSO = false; }
  if (S.tab === 'alojamiento' && viaje() === v && $('#autoRes')) repintar('alojamiento');
}

const fragRef = (i, v) => i.refKm != null && v.refAloj ? `A ${i.refKm < 1 ? Math.round(i.refKm * 1000 / 10) * 10 + ' m' : i.refKm.toFixed(1).replace('.', ',') + ' km'} a pie de ${v.refAloj.nombre}${i.refExacta ? '' : ' (estimado, línea recta ×1,3)'}` : '';
