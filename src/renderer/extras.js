// Rutas por la naturaleza y restaurantes/bares (datos abiertos de OpenStreetMap vía Overpass)
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, errMsg, sleep, $, Calc */

const NAT_TIPOS = {
  cascadas: ['💧 Cascadas', ['node["waterway"="waterfall"]["name"]']],
  miradores: ['🔭 Miradores', ['node["tourism"="viewpoint"]["name"]']],
  monumentos: ['🌳 Monumentos naturales y árboles singulares', ['nwr["natural"="tree"]["name"]', 'nwr["denotation"="natural_monument"]["name"]', 'nwr["protection_title"~"[Mm]onumento [Nn]atural"]["name"]']],
  espacios: ['🏞️ Parques y reservas naturales', ['nwr["leisure"="nature_reserve"]["name"]', 'nwr["boundary"="national_park"]["name"]']],
  lagos: ['🏔️ Lagos, lagunas y embalses', ['nwr["natural"="water"]["water"~"lake|reservoir|lagoon"]["name"]']],
  cuevas: ['🕳️ Cuevas y gargantas', ['node["natural"="cave_entrance"]["name"]', 'nwr["natural"="gorge"]["name"]']],
  cimas: ['⛰️ Cimas y picos', ['node["natural"="peak"]["name"]']],
  playas: ['🏖️ Playas y calas', ['nwr["natural"="beach"]["name"]']],
  senderos: ['🥾 Rutas de senderismo señalizadas', ['relation["route"="hiking"]["name"]']]
};
const DIFICULTAD = { familiar: 'Familiar (fácil, con niños)', moderada: 'Moderada', forma: 'Hay que estar en forma' };
const COMIDA_TIPOS = { restaurant: '🍽️ Restaurantes', bar: '🍺 Bares', pub: '🍻 Pubs', cafe: '☕ Cafeterías', fast_food: '🍔 Comida rápida' };
const DIETAS = { vegan: '🌱 Vegano', vegetarian: '🥗 Vegetariano', gluten_free: '🌾 Sin gluten', lactose_free: '🥛 Sin lactosa' };
// Locales temáticos: palabras para buscarlos y para reconocerlos por su nombre o descripción
const COMIDA_TEMAS = {
  terror: ['🎃 Terror', 'terror', /terror|horror|miedo|zombi|zombie|vampir|halloween|gotic|gothic|dracula|fantasma|ghost|haunted|calavera|muert|crypt|cripta|asylum|manicomio/],
  fantasia: ['🧙 Fantasía', 'fantasía', /fantas|magia|magic|mago|wizard|dragon|drag[oó]n|hobbit|elf|elfo|medieval|taberna|tavern|harry|potter|hechic|bruj|witch|unicorn|cuento|fairy|tolkien|juego de tronos|thrones/],
  cine: ['🎬 Cine', 'cine películas', /cine|cinema|movie|pelicula|película|film|hollywood|star ?wars|marvel|superh[eé]roe|series|friends|simpson|rodaje/],
  misterio: ['🕵️ Misterio', 'misterio detectives', /misterio|mystery|detective|sherlock|enigma|crimen|crime|secret|secreto|speakeasy|clandestin|escape|cluedo|agatha/],
  otros: ['✨ Otras temáticas', 'temático', /tem[aá]tic|themed|ambientad|inmersiv|immersive/]
};
const PRECIOS = { barato: '€ Económico', medio: '€€ Medio', caro: '€€€ Alto', indiferente: 'Indiferente' };

const prefN = v => Object.assign({ tipos: ['cascadas', 'miradores', 'monumentos', 'senderos'], maxKm: 4, modo: 'ambos', dificultad: 'familiar', radio: 25, punto: '' }, v.prefNaturaleza || {});
// En la pestaña “Rutas y naturaleza” la longitud máxima a pie es 5 km por defecto (en el cuestionario, 4 km)
const prefNT = v => { const p = prefN(v); return Object.assign(p, { maxKm: (v.prefNaturaleza || {}).maxKmTab ?? 5 }); };
const prefC = v => Object.assign({ tipos: ['restaurant', 'bar'], precio: 'indiferente', dietas: [], ninos: false, radio: 2, punto: '', desde: 'centro', soloConfirmado: false, zona: 'localidad', tematicos: false, temasLocal: ['terror', 'fantasia', 'cine', 'misterio'], temaTexto: '' }, v.prefComida || {});
// Texto de búsqueda y comprobación de "Locales temáticos"
const temaComidaTxt = p => [...(p.temasLocal || []).map(k => (COMIDA_TEMAS[k] || [])[1]).filter(Boolean), p.temaTexto || ''].filter(Boolean).join(' o ');
const esTematico = (p, txt) => { const t = String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return (p.temasLocal || []).concat('otros').some(k => COMIDA_TEMAS[k] && COMIDA_TEMAS[k][2].test(t)) || (p.temaTexto && t.includes(String(p.temaTexto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))); };
const radioCom = p => p.zona === 'alrededores' ? Math.max(+p.radio || 2, 10) : (+p.radio || 2);

function distKm(a, b) {
  const R = 6371, r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Geocodificación con país preferente: en viajes nacionales solo España; en internacionales, el resultado más relevante.
// (Antes se cogía el primer resultado sin país, y si Nominatim fallaba, Open-Meteo devolvía p. ej. Granada de Nicaragua o Colombia.)
const enEspana = g => g.lat >= 27.4 && g.lat <= 44.2 && g.lon >= -18.5 && g.lon <= 4.6;
function regionGeo() { const c = (S.vista === 'editar' && S.borrador) || (typeof viaje === 'function' ? viaje() : null); return c && c.ambito === 'internacional' ? '' : 'es'; }
function geoCacheado(texto, region) { const c = DB.cache.geo2 || {}; return c[String(texto || '').toLowerCase().trim() + '|' + (region ?? regionGeo())]; }
async function geocode(texto, region) {
  region = region ?? regionGeo();
  const cache = (DB.cache.geo2 = DB.cache.geo2 || {});
  const k = String(texto || '').toLowerCase().trim() + '|' + region;
  if (cache[k]) return cache[k];
  const nom = async cc => { try { return await bridge.getJson('https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=es' + (cc ? '&countrycodes=' + cc : '') + '&q=' + encodeURIComponent(texto)); } catch { return null; } };
  let r = await nom(region);
  const sinT = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if ((!r || !r.length) && sinT !== texto) { const t0 = texto; texto = sinT; r = await nom(region); texto = t0; }
  let g = null;
  if (r && r.length) g = { lat: +r[0].lat, lon: +r[0].lon, nombre: r[0].display_name };
  if (!g) {
    // Respaldo: Open-Meteo, filtrando por país y quedándonos con el más poblado
    try {
      const j = await bridge.getJson('https://geocoding-api.open-meteo.com/v1/search?count=10&language=es' + (region ? '&countryCode=' + region.toUpperCase() : '') + '&name=' + encodeURIComponent(sinT.split(',')[0].trim()));
      let lst = (j.results || []).filter(x => !region || x.country_code === region.toUpperCase());
      const pref = texto.split(',').slice(1).map(x => x.trim().toLowerCase()).filter(Boolean);
      if (pref.length) { const m = lst.filter(x => pref.some(p => [x.admin1, x.admin2, x.country].filter(Boolean).some(a => a.toLowerCase().includes(p)))); if (m.length) lst = m; }
      lst.sort((a, b) => (b.population || 0) - (a.population || 0));
      if (lst[0]) g = { lat: lst[0].latitude, lon: lst[0].longitude, nombre: [lst[0].name, lst[0].admin1, lst[0].country].filter(Boolean).join(', ') };
    } catch { /* nada */ }
  }
  if (!g && region) { r = await nom(''); if (r && r.length) g = { lat: +r[0].lat, lon: +r[0].lon, nombre: r[0].display_name }; }
  if (!g) throw new Error('No se encontró “' + texto + '”. Escríbelo con más detalle (p. ej. “Granada, España”).');
  if (region === 'es' && !enEspana(g)) throw new Error('“' + texto + '” no parece estar en España. Si el viaje es al extranjero, marca “Internacional” en el cuestionario.');
  cache[k] = g; await guardar(); await sleep(1000);
  return g;
}
async function overpass(q) {
  const r = await bridge.overpass('[out:json][timeout:40];' + q);
  return r.elements || [];
}
const ptoDe = e => e.center ? { lat: e.center.lat, lon: e.center.lon } : { lat: e.lat, lon: e.lon };
const gdir = (from, to, modo) => `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lon}&destination=${to.lat},${to.lon}&travelmode=${modo}`;
const gq = q => 'https://www.google.com/search?hl=es&q=' + encodeURIComponent(q);
const checks = (name, opts, sel) => `<div class="chips">${Object.entries(opts).map(([k, l]) => `<label class="chip"><input type="checkbox" name="${name}" value="${k}" ${sel.includes(k) ? 'checked' : ''}>${Array.isArray(l) ? l[0] : l}</label>`).join('')}</div>`;
const radiosX = (name, opts, val) => `<div class="chips">${Object.entries(opts).map(([k, l]) => `<label class="chip"><input type="radio" name="${name}" value="${k}" ${val === k ? 'checked' : ''}>${l}</label>`).join('')}</div>`;
function destActual(v) { const ds = (v.destinos || []).filter(Boolean); return ds[S.destSel] || ds[0] || ''; }

// ---------------- Formularios de preferencias (también usados en el cuestionario)
function formNaturaleza(p, enTab) {
  return `<div class="campo completo"><label class="titulo">Qué quieres ver</label>${checks('nTipos', NAT_TIPOS, p.tipos)}</div>
    <div class="campo"><label class="titulo">Longitud máxima de la ruta a pie (km)</label><input type="number" name="nMaxKm" min="0.5" step="0.5" value="${p.maxKm}"><div class="ayuda">${(p.maxKm * 1000).toLocaleString('es-ES')} metros</div></div>
    <div class="campo"><label class="titulo">Buscar en un radio de (km)</label><input type="number" name="nRadio" min="1" max="60" value="${p.radio}"><div class="ayuda">Distancia máxima desde el destino.</div></div>
    <div class="campo"><label class="titulo">¿Cómo llegar / recorrer?</label>${radiosX('nModo', { pie: '🚶 Caminando', coche: '🚗 En coche', ambos: 'Ambas' }, p.modo)}</div>
    <div class="campo"><label class="titulo">Dificultad</label>${radiosX('nDif', DIFICULTAD, p.dificultad)}</div>`;
}
function leerNaturaleza(root, prev, enTab) {
  const g = n => root.querySelector(`[name=${n}]`);
  const o = leerNat0(root);
  // Desde la pestaña, la longitud se guarda aparte (maxKmTab) para no pisar los 4 km del cuestionario
  return enTab ? Object.assign({}, prev || {}, o, { maxKm: (prev || {}).maxKm ?? 4, maxKmTab: o.maxKm }) : Object.assign({}, prev && prev.maxKmTab != null ? { maxKmTab: prev.maxKmTab } : {}, o);
}
function leerNat0(root) {
  const g = n => root.querySelector(`[name=${n}]`);
  return { tipos: [...root.querySelectorAll('[name=nTipos]:checked')].map(i => i.value), maxKm: +g('nMaxKm').value || 4, radio: Math.min(60, +g('nRadio').value || 25),
    modo: (root.querySelector('[name=nModo]:checked') || {}).value || 'ambos', dificultad: (root.querySelector('[name=nDif]:checked') || {}).value || 'familiar', punto: g('nPunto') ? g('nPunto').value.trim() : '' };
}
function formComida(p, o = {}) {
  return `<div class="campo completo"><label class="titulo">Tipo de local</label>${checks('cTipos', COMIDA_TIPOS, p.tipos)}</div>
    <div class="campo"><label class="titulo">Rango de precios</label>${radiosX('cPrecio', PRECIOS, p.precio)}</div>
    <div class="campo"><label class="titulo">Distancia máxima a pie (km)</label><input type="number" name="cRadio" min="0.2" max="30" step="0.1" value="${p.radio}"><div class="ayuda">${Math.round(p.radio * 12)} min andando aprox.</div></div>
    ${o.desde ? `<div class="campo"><label class="titulo">📏 Medir la distancia máxima…</label>${radiosX('cDesde', { centro: 'Desde el centro de la localidad', alojamiento: 'Desde el alojamiento' }, p.desde || 'centro')}${o.desde === 'sinAloj' ? '<div class="ayuda" style="color:var(--ambar)">⚠️ Aún no has elegido alojamiento: para medir desde él, elígelo primero en la pestaña Alojamiento (pulsa «Elegir»).</div>' : '<div class="ayuda">Con «Desde el alojamiento» se usa el que hayas elegido.</div>'}</div>` : ''}
    <div class="campo"><label class="titulo">📍 Dónde</label>${radiosX('cZona', { localidad: 'Solo en la localidad', alrededores: 'Incluir alrededores (hasta 10 km o tu distancia máxima)' }, p.zona || 'localidad')}</div>
    <div class="campo"><label class="titulo">Dietas e intolerancias</label>${checks('cDietas', DIETAS, p.dietas)}</div>
    <div class="campo"><label class="titulo">Familias</label><div class="chips"><label class="chip"><input type="checkbox" name="cNinos" ${p.ninos ? 'checked' : ''}>👨‍👩‍👧 Apto para niños (menú infantil, tronas, platos combinados)</label></div></div>
    ${o.tema ? `<div class="campo completo"><label class="titulo">🎭 Locales temáticos</label><div class="chips"><label class="chip"><input type="checkbox" name="cTematicos" ${p.tematicos ? 'checked' : ''}>Buscar solo locales temáticos</label></div>
      <div style="margin-top:8px">${checks('cTemas', Object.fromEntries(Object.entries(COMIDA_TEMAS).filter(([k]) => k !== 'otros').map(([k, x]) => [k, x[0]])), p.temasLocal || [])}</div>
      <input type="text" name="cTemaTexto" value="${esc(p.temaTexto || '')}" placeholder="Otra temática (opcional): piratas, Harry Potter, años 80, egipcia…" style="margin-top:8px">
      <div class="ayuda">Restaurantes, bares y cafés ambientados (terror, fantasía, cine, misterio…). Si no marcas ninguna temática, busca locales temáticos de cualquier tipo.</div></div>` : ''}`;
}
function leerComida(root, prev) {
  prev = prev || {};
  const g = n => root.querySelector(`[name=${n}]`);
  return { tipos: [...root.querySelectorAll('[name=cTipos]:checked')].map(i => i.value), precio: (root.querySelector('[name=cPrecio]:checked') || {}).value || 'indiferente',
    dietas: [...root.querySelectorAll('[name=cDietas]:checked')].map(i => i.value), ninos: !!(g('cNinos') && g('cNinos').checked), radio: +g('cRadio').value || 2,
    zona: (root.querySelector('[name=cZona]:checked') || {}).value || 'localidad', punto: '', soloConfirmado: g('cSolo') ? g('cSolo').checked : !!prev.soloConfirmado,
    desde: (root.querySelector('[name=cDesde]:checked') || {}).value || prev.desde || 'centro',
    tematicos: g('cTematicos') ? g('cTematicos').checked : !!prev.tematicos, temasLocal: g('cTemas') ? [...root.querySelectorAll('[name=cTemas]:checked')].map(i => i.value) : (prev.temasLocal || []), temaTexto: g('cTemaTexto') ? g('cTemaTexto').value.trim() : (prev.temaTexto || '') };
}
window.FormsExtra = { formNaturaleza, leerNaturaleza, formComida, leerComida, prefN, prefC, temaComidaTxt, esTematico, COMIDA_TEMAS };

// ---------------- Pestaña: Rutas y naturaleza
const RES = { nat: {}, com: {} };
function selDest(v) {
  const ds = (v.destinos || []).filter(Boolean);
  return ds.length > 1 ? `<div class="chips" style="margin-bottom:12px">${ds.map((d, i) => `<label class="chip ${i === (S.destSel || 0) ? 'on' : ''}" data-act="destSel" data-i="${i}">📍 ${esc(d)}</label>`).join('')}</div>` : '';
}
function tNaturaleza(v) {
  const p = prefNT(v); const dest = destActual(v);
  const r = RES.nat[v.id + '|' + dest];
  const q = `${dest} ${p.dificultad === 'familiar' ? 'fácil familiar' : p.dificultad === 'forma' ? 'difícil' : 'moderada'} menos de ${p.maxKm} km`;
  const enlaces = [
    ['YouTube', 'Vídeos de rutas y rincones grabados por viajeros.', 'https://www.youtube.com/results?search_query=' + encodeURIComponent('rutas ' + dest + ' ' + p.tipos.map(t => NAT_TIPOS[t][0].replace(/^\S+\s/, '')).slice(0, 2).join(' '))],
    ['Blogs de viajes', 'Experiencias y consejos de blogueros.', gq(`blog rutas ${q} ${p.tipos.includes('cascadas') ? 'cascadas' : ''}`)],
    ['Wikiloc', 'Rutas con track GPS, desnivel y dificultad.', gq(`site:wikiloc.com ruta senderismo ${q} ${p.tipos.includes('cascadas') ? 'cascada' : ''}`)],
    ['AllTrails', 'Rutas valoradas con fotos y longitud.', gq(`site:alltrails.com ${dest} ${p.dificultad === 'familiar' ? 'easy' : p.dificultad === 'forma' ? 'hard' : 'moderate'} trail`)],
    ['Rutas en coche', 'Carreteras panorámicas y miradores accesibles en coche.', gq(`ruta en coche paisajes miradores cerca de ${dest}`)],
    ['Cascadas y rincones', 'Artículos con los rincones naturales más bonitos.', gq(`${p.tipos.map(t => NAT_TIPOS[t][0].replace(/^\S+\s/, '')).join(' ')} cerca de ${dest} cómo llegar`)]
  ];
  return `<div class="panel"><h3 style="margin-top:0">🥾 Rutas y naturaleza cerca de ${esc(dest || 'tu destino')}</h3><div class="sub">Cascadas, monumentos naturales, miradores y senderos con su distancia desde el destino. Datos abiertos de OpenStreetMap.</div>
    <div style="margin-top:14px">${selDest(v)}<form class="form" id="fNat">${formNaturaleza(p, true)}<div class="campo completo"><label class="titulo">Punto de partida (opcional)</label><input type="text" name="nPunto" value="${esc(p.punto)}" placeholder="Por defecto, el centro de ${esc(dest)}. Puedes poner la dirección del alojamiento."></div></form>
    <div class="acciones" style="margin-top:12px"><button class="btn" data-act="buscarNat">🔍 Buscar rutas y lugares</button></div></div></div>
    ${Plan.listaExcursiones(v)}
    <div id="resNat">${r ? pintarNat(v, r) : ''}</div>
    ${panelInvestigar('invNat')}
    <div class="panel"><h3 style="margin-top:0">Más rutas en webs especializadas</h3><div class="proveedores">${enlaces.map(([n, d, u]) => `<div class="prov"><div class="nombre">${n}</div><div class="nota">${d}</div><div class="acciones"><button class="btn peq" data-act="abrir" data-url="${esc(u)}" data-titulo="${n}">🔍 Buscar</button></div></div>`).join('')}</div></div>`;
}
function difEstimada(km) { return km == null ? null : km <= 6 ? 'familiar' : km <= 12 ? 'moderada' : 'forma'; }
const ORDEN_DIF = { familiar: 0, moderada: 1, forma: 2 };
function pintarNat(v, r) {
  if (r.error) return `<div class="aviso">⚠️ ${esc(r.error)}</div>`;
  const p = prefNT(v);
  const lst = r.items.filter(i => {
    if (i.tipo === 'senderos') {
      if (i.km != null && i.km > p.maxKm) return false;
      if (i.dif && ORDEN_DIF[i.dif] > ORDEN_DIF[p.dificultad]) return false;
    }
    if (p.modo === 'pie' && i.dist > Math.max(3, p.maxKm / 2) && i.tipo !== 'senderos') return false;
    return true;
  });
  const ocultas = r.items.length - lst.length;
  const notaOcultas = ocultas ? `<p class="sub" style="font-size:12px">${ocultas} resultado(s) ocultos por la longitud máxima, la dificultad o el modo “a pie”. Cambia los filtros y vuelve a buscar para verlos.</p>` : '';
  if (!lst.length) return '<div class="panel"><p class="sub">No se encontraron lugares con estos filtros. Prueba a ampliar el radio o la longitud máxima.</p>' + notaOcultas + '</div>';
  const plan = new Set((v.items || []).map(i => i.concepto));
  return `${r.aviso ? `<div class="info">${esc(r.aviso)}</div>` : ''}<div class="panel"><h3 style="margin-top:0">${lst.length} resultados <span class="sub" style="font-weight:400;font-size:13px">desde ${esc(r.centro.etiqueta)}</span></h3>
    <table class="tabla"><thead><tr><th>Lugar</th><th>Tipo</th><th class="num">Distancia</th><th>Ruta / dificultad</th><th>Cómo llegar</th><th></th></tr></thead><tbody>
    ${lst.slice(0, 120).map(i => `<tr><td><b>${esc(i.nombre)}</b>${i.extra ? `<div class="sub" style="font-size:12px">${esc(i.extra)}</div>` : ''}</td>
      <td>${NAT_TIPOS[i.tipo] ? NAT_TIPOS[i.tipo][0] : ''}</td><td class="num">${i.dist.toFixed(1)} km<div class="sub" style="font-size:11px">${i.dist < 4 ? Math.round(i.dist * 13) + ' min a pie' : Math.round(i.dist * 1.3 + 5) + ' min en coche aprox.'}</div></td>
      <td>${i.km != null ? i.km.toFixed(1) + ' km de ruta' : '—'}${i.dif ? `<div><span class="etiqueta ${i.dif === 'familiar' ? 'verde' : i.dif === 'moderada' ? 'ambar' : 'naranja'}">${DIFICULTAD[i.dif]}${i.difEst ? ' (estimada)' : ''}</span></div>` : ''}</td>
      <td><button class="btn sec peq" data-act="abrir" data-url="${esc(gdir(r.centro, i, 'walking'))}" data-titulo="A pie">🚶</button> <button class="btn sec peq" data-act="abrir" data-url="${esc(gdir(r.centro, i, 'driving'))}" data-titulo="En coche">🚗</button></td>
      <td class="num"><button class="btn sec peq" data-act="abrir" data-url="${esc(gq(i.nombre + ' ' + (destActual(v) || '') + ' ruta cómo llegar'))}" data-titulo="${esc(i.nombre)}">Info</button>
      ${plan.has(i.nombre) ? '<span class="etiqueta verde">En plan</span>' : `<button class="btn borde peq" data-act="planNat" data-n="${esc(i.nombre)}" data-d="${esc((NAT_TIPOS[i.tipo] || [''])[0] + ' · a ' + i.dist.toFixed(1) + ' km' + (i.km != null ? ' · ruta de ' + i.km.toFixed(1) + ' km' : ''))}">➕</button>`}</td></tr>`).join('')}</tbody></table>
    <p class="sub" style="font-size:12px">La dificultad marcada como “estimada” se calcula por la longitud de la ruta. Comprueba siempre el desnivel y el estado del sendero antes de salir.</p>${notaOcultas}</div>`;
}
ACT.buscarNat = async el => {
  const v = viaje(); v.prefNaturaleza = leerNaturaleza($('#fNat'), v.prefNaturaleza, true); await guardar();
  const p = prefNT(v), dest = destActual(v);
  if (!dest && !p.punto) return toast('⚠️ Indica un destino en el cuestionario');
  if (!p.tipos.length) return toast('⚠️ Elige al menos un tipo de lugar');
  el.disabled = true; $('#resNat').innerHTML = '<div class="panel"><span class="cargando"></span> Buscando en OpenStreetMap… (puede tardar unos segundos)</div>';
  const key = v.id + '|' + dest;
  try {
    let c, etq = p.punto || dest;
    if (!p.punto) { try { const a = await Plan.refAlojamiento(v); if (a.aloj) { c = a; etq = 'tu alojamiento (' + a.etiqueta + ')'; } } catch { /* usamos el destino */ } }
    if (!c) c = await geocode(p.punto || dest);
    const R = Math.round(p.radio * 1000);
    const partes = p.tipos.flatMap(t => NAT_TIPOS[t][1].map(sel => sel.replace(/^(node|nwr|relation)/, `$1(around:${R},${c.lat},${c.lon})`)));
    const els = await overpass('(' + partes.join(';') + ';);out tags center 400;');
    const vistos = new Set();
    const items = [];
    for (const e of els) {
      const t = e.tags || {}; const pt = ptoDe(e); if (!pt.lat || !t.name || vistos.has(t.name)) continue; vistos.add(t.name);
      const tipo = p.tipos.find(k => NAT_TIPOS[k][1].some(sel => { const m = [...sel.matchAll(/\["([^"]+)"(?:(=|~)"([^"]+)")?\]/g)]; return m.every(([, kk, op, vv]) => kk === 'name' ? true : op === '~' ? new RegExp(vv).test(t[kk] || '') : t[kk] === vv); })) || p.tipos[0];
      let km = t.distance ? parseFloat(String(t.distance).replace(',', '.')) : null; if (isNaN(km)) km = null;
      let dif = null, difEst = false;
      if (tipo === 'senderos') {
        const sac = t.sac_scale || '';
        if (/demanding|alpine/.test(sac)) dif = 'forma'; else if (/mountain_hiking/.test(sac)) dif = 'moderada'; else if (sac === 'hiking') dif = 'familiar';
        else { dif = difEstimada(km); difEst = !!dif; }
      }
      const extra = [t.description, t.ele ? t.ele + ' m de altitud' : '', t.height ? t.height + ' m de caída' : '', t.from && t.to ? t.from + ' → ' + t.to : '', t.roundtrip === 'yes' ? 'Circular' : ''].filter(Boolean).join(' · ');
      items.push({ nombre: t.name, tipo, lat: pt.lat, lon: pt.lon, dist: distKm(c, pt), km, dif, difEst, extra: extra.slice(0, 160) });
    }
    items.sort((a, b) => a.dist - b.dist);
    RES.nat[key] = { centro: { ...c, etiqueta: etq }, items };
  } catch (e) {
    if (tieneClave()) {
      try { const c = await geocode(p.punto || dest); const res = await Promise.all(p.tipos.slice(0, 4).map(t => bridge.serp({ engine: 'google_maps', type: 'search', q: NAT_TIPOS[t][0].replace(/^\S+\s/, ''), ll: `@${c.lat},${c.lon},11z` }).then(j => (j.local_results || []).map(x => ({ x, t })))));
        RES.nat[key] = { centro: { ...c, etiqueta: p.punto || dest }, items: res.flat().filter(o => o.x.gps_coordinates).map(({ x, t }) => ({ nombre: x.title, tipo: t, lat: x.gps_coordinates.latitude, lon: x.gps_coordinates.longitude, dist: distKm(c, { lat: x.gps_coordinates.latitude, lon: x.gps_coordinates.longitude }), km: null, extra: [x.rating ? '⭐ ' + x.rating : '', x.address].filter(Boolean).join(' · ') })).filter(i => i.dist <= p.radio).sort((a, b) => a.dist - b.dist), aviso: 'OpenStreetMap estaba saturado: resultados de Google Maps.' };
      } catch (e2) { RES.nat[key] = { error: 'No se pudo completar la búsqueda: ' + errMsg(e) }; }
    } else RES.nat[key] = { error: 'No se pudo completar la búsqueda: ' + errMsg(e) + (/saturad/.test(errMsg(e)) ? '. Inténtalo de nuevo en un minuto o usa «Pedírselo a Claude».' : '') };
  }
  el.disabled = false; const box = $('#resNat'); if (box) box.innerHTML = pintarNat(v, RES.nat[key]);
};
ACT.planNat = async el => {
  const v = viaje(); v.items = v.items || [];
  v.items.push({ id: uid(), cat: 'actividad', estado: 'opcion', modo: 'total', concepto: el.dataset.n, proveedor: 'Ruta / naturaleza', url: '', precio: 0, notas: el.dataset.d });
  await guardar(); el.outerHTML = '<span class="etiqueta verde">En plan</span>'; toast('➕ Añadido a tus actividades');
};

// ---------------- Pestaña: Restaurantes y bares
// Alojamiento elegido (con coordenadas) para medir distancias desde él
function alojElegido(v, dest) {
  const l = Calc.unicos((v.items || []).filter(i => i.cat === 'alojamiento' && (i.estado === 'elegida' || i.estado === 'reservada')));
  const multi = (v.destinos || []).filter(Boolean).length > 1;
  return (multi ? l.filter(i => i.parada == null || i.parada === (S.destSel || 0)) : l)[0] || null;
}
function tComida(v) {
  const p = prefC(v); const dest = destActual(v);
  const r = RES.com[v.id + '|' + dest];
  const dietTxt = p.dietas.map(d => DIETAS[d].replace(/^\S+\s/, '').toLowerCase()).join(' ');
  const precioTxt = { barato: 'baratos', medio: 'precio medio', caro: 'alta cocina', indiferente: '' }[p.precio];
  const base = `${p.tipos.includes('bar') ? 'bares y ' : ''}restaurantes ${precioTxt} ${dietTxt} ${p.ninos ? 'para niños menú infantil' : ''}`.replace(/\s+/g, ' ');
  const enlaces = [
    ['Google Maps', 'Valoraciones, fotos, horarios, teléfono y carta.', 'https://www.google.com/maps/search/' + encodeURIComponent(base + ' ' + dest)],
    ['TheFork', 'Reserva online con descuentos de hasta el 50 %.', gq(`site:thefork.es ${dest} ${dietTxt}`)],
    ['Tripadvisor', 'Opiniones y rango de precios (€ - €€€€). Se abre en tu navegador habitual.', 'https://www.tripadvisor.es/Search?q=' + encodeURIComponent('restaurantes ' + dest) + '&ssrc=e'],
    ['HappyCow (veganos)', 'Especialistas en locales veganos y vegetarianos.', gq(`site:happycow.net ${dest}`)],
    ['Sin gluten (FACE)', 'Restaurantes con acuerdo de la Federación de Celíacos.', gq(`restaurantes sin gluten ${dest} FACE celíacos`)],
    ['Con niños', 'Locales con menú infantil, zona de juegos y platos combinados.', gq(`restaurante familiar menú infantil platos combinados ${dest}`)],
    ...(window.Temas && Temas.tema(v) ? [['🎭 Locales temáticos (mapa)', 'Restaurantes y bares temáticos' + (temaComidaTxt(p) ? ' de ' + temaComidaTxt(p) : '') + ' en Google Maps.', 'https://www.google.com/maps/search/' + encodeURIComponent('restaurante bar temático ' + (temaComidaTxt(p) || '') + ' ' + dest)],
    ['🎭 Locales temáticos (recomendaciones)', 'Artículos, blogs y foros con los locales temáticos más originales.', gq(`restaurantes bares temáticos ${temaComidaTxt(p) || ''} ${dest} originales recomendaciones`)]] : [])
  ];
  return `<div class="acciones" style="justify-content:flex-end;margin-bottom:10px"><button class="btn sec peq" data-act="obviarComidas" title="Oculta esta pestaña y solo suma una estimación de comidas al presupuesto">🙈 Obviar tema comidas (solo estimar el gasto)</button></div>` + Plan.panelComidas(v) + `<div class="panel"><h3 style="margin-top:0">🍽️ Restaurantes y bares en ${esc(dest || 'tu destino')}</h3><div class="sub">Locales cercanos con distancia, teléfono, web o carta y opciones de dieta. Datos abiertos de OpenStreetMap (no todos los locales tienen todos los datos).</div>
    <div style="margin-top:14px">${selDest(v)}<form class="form" id="fCom">${formComida(p, { tema: !!(window.Temas && Temas.tema(v)), desde: alojElegido(v, dest) ? 'ok' : 'sinAloj' })}
    <div class="campo"><label class="titulo">Filtro estricto</label><div class="chips"><label class="chip"><input type="checkbox" name="cSolo" ${p.soloConfirmado ? 'checked' : ''}>Mostrar solo locales con la dieta/niños confirmados</label></div></div></form>
    <div class="acciones" style="margin-top:12px"><button class="btn" data-act="buscarCom">🔍 Buscar restaurantes y bares</button><span class="sub" style="font-size:12px;align-self:center">Mapa abierto (OpenStreetMap). Para precios y opiniones usa «Pedírselo a Claude».</span></div></div></div>
    ${ClaudeCopia.panel('comida')}
    <div class="panel"><h3 style="margin-top:0">Locales cercanos en el mapa abierto</h3><p class="sub">Pulsa “Buscar restaurantes y bares” arriba para ver teléfonos, cartas y dietas de OpenStreetMap.</p><div id="resCom">${r ? pintarCom(v, r) : ''}</div></div>
    <div class="panel"><h3 style="margin-top:0">Precios, opiniones y reservas</h3><div class="proveedores">${enlaces.map(([n, d, u]) => `<div class="prov"><div class="nombre">${n}</div><div class="nota">${d}</div><div class="acciones"><button class="btn peq" data-act="abrir" data-url="${esc(u)}" data-titulo="${n}">🔍 Buscar</button></div></div>`).join('')}</div>
    <p class="sub" style="font-size:12px">OpenStreetMap no recoge el rango de precios: para filtrar por precio usa Google Maps, TheFork o Tripadvisor (ya incluyen tu filtro en la búsqueda).</p></div>`;
}
function dietaOk(t, d) { const x = t['diet:' + d]; return x === 'yes' || x === 'only' ? 'si' : x === 'no' ? 'no' : '?'; }
function ninosOk(t) { return t.kids_area === 'yes' || t.highchair === 'yes' || t.changing_table === 'yes' || /yes/.test(t['menu:children'] || t.childrens_menu || '') ? 'si' : '?'; }
// Carta / menú: se investiga en la web del local (o en un buscador si no la tiene) y se muestra como enlace
let cidN = 0;
function celdaCarta(i, v) {
  const t = i.t, web = t['website:menu'] || t.menu || t.website || t['contact:website'] || '';
  const u = x => /^https?:/.test(x) ? x : 'https://' + x;
  const gb = `<a href="#" data-act="abrir" data-url="${esc(gq(t.name + ' ' + destActual(v) + ' carta menú precios'))}">Buscar carta</a>`;
  const c = i.carta;
  if (t['website:menu'] || t.menu) return `<a href="#" data-act="abrir" data-url="${esc(u(t['website:menu'] || t.menu))}" data-titulo="Carta de ${esc(t.name)}">📖 Carta</a>`;
  if (c === undefined) return '<span class="sub" style="font-size:12px"><span class="cargando"></span> buscando carta…</span>';
  if (c && c.url && c.tipo !== 'web') return `<a href="#" data-act="abrir" data-url="${esc(c.url)}" data-titulo="${c.tipo === 'menu' ? 'Menú' : 'Carta'} de ${esc(t.name)}">📖 ${c.tipo === 'menu' ? 'Menú' : 'Carta'}</a>${c.probable ? '<div class="sub" style="font-size:11px">encontrada en el buscador: comprueba que es el local</div>' : ''}`;
  if (c && c.url) return `<a href="#" data-act="abrir" data-url="${esc(c.url)}" data-titulo="${esc(t.name)}">🌐 Web</a><div class="sub" style="font-size:11px">sin carta visible</div>${gb}`;
  return web ? `<a href="#" data-act="abrir" data-url="${esc(u(web))}">🌐 Web</a> · ${gb}` : gb;
}
async function cargarCartas(v, lst) {
  const cache = (DB.cache.cartas = DB.cache.cartas || {}), loc = (destActual(v) || '').split(',')[0];
  const cola = lst.filter(i => i.carta === undefined && !(i.t['website:menu'] || i.t.menu));
  const pintar = i => { const td = document.querySelector(`[data-carta="${i.cid}"]`); if (td) td.innerHTML = celdaCarta(i, v); };
  let n = 0;
  const worker = async () => {
    while (n < cola.length) {
      const i = cola[n++], k = (i.t.name + '|' + loc).toLowerCase(), c = cache[k];
      if (c && Date.now() - c.ts < 30 * 86400000) i.carta = c.r;
      else { try { i.carta = await bridge.carta({ nombre: i.t.name, localidad: loc, web: i.t.website || i.t['contact:website'] || '' }); } catch { i.carta = null; } cache[k] = { ts: Date.now(), r: i.carta }; }
      pintar(i);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]); await guardar();
}
function pintarCom(v, r) {
  if (r.error) return `<div class="aviso">⚠️ ${esc(r.error)}</div>`;
  const p = prefC(v);
  let lst = r.items.filter(i => p.tipos.includes(i.tipo) && i.dist <= radioCom(p) && (p.zona === 'alrededores' || !i.t['addr:city'] || normN(i.t['addr:city']).includes(normN(destActual(v).split(',')[0])) || i.dist <= p.radio));
  lst.forEach(i => { i.score = p.dietas.reduce((s, d) => s + (dietaOk(i.t, d) === 'si' ? 2 : dietaOk(i.t, d) === 'no' ? -5 : 0), 0) + (p.ninos && ninosOk(i.t) === 'si' ? 2 : 0); });
  if (p.tematicos && window.Temas && Temas.tema(v)) lst = lst.filter(i => esTematico(p, [i.t.name, i.t.description, i.t.theme, i.t['description:es'], i.t.cuisine].filter(Boolean).join(' ')));
  if (p.soloConfirmado) lst = lst.filter(i => p.dietas.every(d => dietaOk(i.t, d) === 'si') && (!p.ninos || ninosOk(i.t) === 'si'));
  else lst = lst.filter(i => p.dietas.every(d => dietaOk(i.t, d) !== 'no'));
  lst.sort((a, b) => b.score - a.score || a.dist - b.dist);
  lst.slice(0, 150).forEach(i => { if (i.cid == null) i.cid = ++cidN; });
  r.visibles = lst.slice(0, 150);
  if (!lst.length) return '<div class="panel"><p class="sub">No hay locales con esos filtros en OpenStreetMap.' + (p.tematicos ? ' El mapa abierto casi nunca indica si un local es temático: usa «Pedírselo a Claude» o los enlaces “Locales temáticos” de abajo.' : ' Amplía la distancia, quita el filtro estricto o usa los buscadores de abajo.') + '</p></div>';
  const plan = new Set((v.items || []).map(i => i.concepto));
  const badge = (ok, txt) => ok === 'si' ? `<span class="etiqueta verde">${txt}</span> ` : '';
  return `<div class="panel"><h3 style="margin-top:0">${lst.length} locales <span class="sub" style="font-weight:400;font-size:13px">a menos de ${radioCom(p)} km de ${esc(r.centro.etiqueta)}${p.zona === 'alrededores' ? ' (con alrededores)' : ''}</span></h3>
  <table class="tabla"><thead><tr><th>Local</th><th class="num">Distancia</th><th>Teléfono</th><th>Carta / web</th><th>Cómo llegar</th><th></th></tr></thead><tbody>
  ${lst.slice(0, 150).map(i => { const t = i.t; const tel = t.phone || t['contact:phone'] || ''; const web = t['website:menu'] || t.menu || t.website || t['contact:website'] || '';
    return `<tr><td><b>${esc(t.name)}</b> <span class="sub" style="font-size:12px">${COMIDA_TIPOS[i.tipo] || ''}</span>
      <div style="margin-top:3px">${badge(dietaOk(t, 'vegan'), 'Vegano')}${badge(dietaOk(t, 'vegetarian'), 'Vegetariano')}${badge(dietaOk(t, 'gluten_free'), 'Sin gluten')}${badge(dietaOk(t, 'lactose_free'), 'Sin lactosa')}${badge(ninosOk(t), 'Niños')}</div>
      <div class="sub" style="font-size:12px">${esc([t.cuisine ? 'Cocina: ' + t.cuisine.replace(/;/g, ', ') : '', [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t.opening_hours ? 'Horario: ' + t.opening_hours : ''].filter(Boolean).join(' · '))}</div></td>
      <td class="num">${i.dist < 1 ? Math.round(i.dist * 1000) + ' m' : i.dist.toFixed(1) + ' km'}<div class="sub" style="font-size:11px">${Math.max(1, Math.round(i.dist * 13))} min a pie</div></td>
      <td>${tel ? `<a href="#" data-act="externo" data-url="tel:${esc(tel.split(';')[0].replace(/\s/g, ''))}">📞 ${esc(tel.split(';')[0])}</a> <a href="#" data-act="copiar" data-texto="${esc(tel.split(';')[0])}" title="Copiar">📋</a>` : `<a href="#" data-act="abrir" data-url="${esc(gq(t.name + ' ' + destActual(v) + ' teléfono reservas'))}">Buscar teléfono</a>`}</td>
      <td data-carta="${i.cid}">${celdaCarta(i, v)}</td>
      <td><button class="btn sec peq" data-act="abrir" data-url="${esc(gdir(r.centro, i, 'walking'))}" data-titulo="A pie">🚶</button></td>
      <td class="num">${plan.has(t.name) ? '<span class="etiqueta verde">En plan</span>' : `<button class="btn borde peq" data-act="planCom" data-lat="${i.lat}" data-lon="${i.lon}" data-n="${esc(t.name)}" data-u="${esc(web)}" data-tel="${esc(tel.split(';')[0])}" data-dir="${esc([[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city'] || destActual(v)].filter(Boolean).join(', '))}" data-d="${esc((tel ? 'Tel. ' + tel.split(';')[0] + ' · ' : '') + 'a ' + i.dist.toFixed(1) + ' km')}">➕</button>`}</td></tr>`; }).join('')}</tbody></table>
  <p class="sub" style="font-size:12px">Las etiquetas verdes indican datos confirmados en OpenStreetMap. Si un local no las tiene, no significa que no ofrezca esas opciones: llama para confirmar.</p></div>`;
}
ACT.buscarCom = async el => {
  const v = viaje(); v.prefComida = leerComida($('#fCom')); await guardar();
  const p = prefC(v), dest = destActual(v);
  if (!dest && !p.punto) return toast('⚠️ Indica un destino en el cuestionario');
  const bAuto = document.querySelector('[data-act=autoBuscar][data-tab=comida]');
  if (tieneClave() && bAuto) ACT.autoBuscar(bAuto);
  if (!p.tipos.length) return toast('⚠️ Elige al menos un tipo de local');
  el.disabled = true; $('#resCom').innerHTML = '<div class="panel"><span class="cargando"></span> Buscando locales…</div>';
  const key = v.id + '|' + dest;
  try {
    let c, etq = dest + ' (centro)';
    if (p.desde === 'alojamiento') {
      const a = alojElegido(v, dest);
      if (!a) { el.disabled = false; $('#resCom').innerHTML = '<div class="aviso">🏨 Aún no has elegido alojamiento. Elige uno en la pestaña <b>Alojamiento</b> (botón «Elegir») para medir las distancias desde él, o cambia a «Desde el centro de la localidad».</div>'; return; }
      c = a.lat != null && a.lon != null ? { lat: +a.lat, lon: +a.lon } : await geocode((a.direccion || a.concepto) + ', ' + dest);
      etq = 'tu alojamiento (' + a.concepto + ')';
    } else c = await geocode(dest);
    const R = Math.round(Math.max(0.2, radioCom(p)) * 1000);
    const els = await overpass(`nwr(around:${R},${c.lat},${c.lon})["amenity"~"^(${Object.keys(COMIDA_TIPOS).join('|')})$"]["name"];out tags center 600;`);
    RES.com[key] = { centro: { ...c, etiqueta: etq }, items: els.map(e => { const pt = ptoDe(e); return { t: e.tags, tipo: e.tags.amenity, lat: pt.lat, lon: pt.lon, dist: distKm(c, pt) }; }).filter(i => i.lat) };
  } catch (e) { RES.com[key] = { error: 'No se pudo completar la búsqueda en OpenStreetMap: ' + errMsg(e) + (tieneClave() ? '. Usa el botón “Buscar restaurantes con precios” de arriba (Google Maps), que no depende de OpenStreetMap.' : '') }; }
  el.disabled = false; const box = $('#resCom'); if (box) { box.innerHTML = pintarCom(v, RES.com[key]); if (RES.com[key].visibles) cargarCartas(v, RES.com[key].visibles); }
};
ACT.planCom = el => {
  Plan.asignarComida({ id: uid(), cat: 'comida', estado: 'opcion', modo: 'persona', concepto: el.dataset.n, proveedor: 'Restaurante / bar', telefono: el.dataset.tel || '', direccion: el.dataset.dir || '', lat: +el.dataset.lat || undefined, lon: +el.dataset.lon || undefined, url: el.dataset.u ? (/^https?:/.test(el.dataset.u) ? el.dataset.u : 'https://' + el.dataset.u) : '', precio: 0, notas: el.dataset.d });
};
