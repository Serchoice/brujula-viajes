// Plan de comidas por día, fichas de excursión y resumen detallado
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, errMsg, $, Calc, geocode, distKm, aj, modal, kpis, cargarTiempo */

// ================= PLAN DE COMIDAS =================
const MEALS = { desayuno: '☕ Desayuno', comida: '🍽️ Comida', cena: '🌙 Cena' };
const precioDef = m => +({ desayuno: aj().precioDesayuno ?? 4, comida: aj().precioComida ?? 14, cena: aj().precioCena ?? 12 }[m]);
function diasViaje(v) {
  if (!v.ida) return [];
  const out = []; const fin = v.vuelta || v.ida;
  for (let d = new Date(v.ida + 'T12:00:00'); d.toISOString().slice(0, 10) <= fin && out.length < 60; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
function slotDefecto(v, dia, m, i, n) {
  if (n > 1 && i === 0 && m === 'desayuno') return { tipo: 'no' };
  if (n > 1 && i === n - 1 && m === 'cena') return { tipo: 'no' };
  if (m === 'desayuno' && (v.servicios || []).includes('desayuno') && i > 0) return { tipo: 'incluido' };
  return { tipo: 'libre' };
}
function slot(v, dia, m) {
  const ds = diasViaje(v); const i = ds.indexOf(dia);
  return (v.comidas || {})[dia + '|' + m] || slotDefecto(v, dia, m, i, ds.length);
}
function costeSlot(v, s, m) {
  const per = Math.max(1, +v.personas || 1);
  if (s.tipo === 'item') { const it = (v.items || []).find(x => x.id === s.item); const pp = s.precio != null && s.precio !== '' ? +s.precio : (it && +it.precio) || precioDef(m); return pp * per; }
  if (s.tipo === 'libre') return precioDef(m) * per;
  return 0;
}
// «Obviar tema comidas»: no se buscan restaurantes; solo una estimación por persona (desayuno / comida / cena de Ajustes)
const obviar = v => v.quiereComida === false;
function estimacion(v) {
  const per = Math.max(1, +v.personas || 1), ds = diasViaje(v), r = { desayuno: 0, comida: 0, cena: 0 }, ds2 = ds.length;
  ds.forEach((d, i) => Object.keys(MEALS).forEach(m => { const s = (v.comidas || {})[d + '|' + m] || slotDefecto(v, d, m, i, ds2); if (s.tipo === 'no' || s.tipo === 'incluido') return; r[m]++; }));
  const coste = Object.fromEntries(Object.keys(r).map(m => [m, r[m] * precioDef(m) * per]));
  return { n: r, coste, per, total: coste.desayuno + coste.comida + coste.cena, nTotal: r.desayuno + r.comida + r.cena };
}
function panelObviar(v) {
  const e = estimacion(v);
  return `<div class="panel" style="border-color:var(--ambar)"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><h3 style="margin-top:0">🍽️ Comidas: estimación aproximada</h3>
    <div class="sub">Has elegido no mirar restaurantes: solo se suma al presupuesto una estimación por persona (${Calc.eur(precioDef('desayuno'))} desayuno · ${Calc.eur(precioDef('comida'))} comida · ${Calc.eur(precioDef('cena'))} cena; cámbialo en <a href="#" data-act="irAjustes">Ajustes</a>).</div></div>
    <button class="btn borde peq" data-act="comidasVolver">🔎 Volver a buscar restaurantes</button></div>
    <table class="tabla" style="margin-top:10px"><tbody>${Object.entries(MEALS).map(([m, l]) => `<tr><td>${l}</td><td class="sub">${e.n[m]} × ${Calc.eur(precioDef(m))} × ${e.per} persona${e.per > 1 ? 's' : ''}</td><td class="num">${Calc.eur(e.coste[m])}</td></tr>`).join('')}
    <tr><td><b>Total comidas</b></td><td class="sub">ya incluido en el presupuesto</td><td class="num"><b>${Calc.eur(e.total)}</b></td></tr></tbody></table>
    <div class="sub" style="font-size:12px;margin-top:6px">No cuenta el desayuno del primer día, la cena del último ni los desayunos incluidos en el alojamiento.</div></div>`;
}
function costeComidas(v) {
  if (v.comidasCero) return { asignado: 0, estimado: 0, extra: 0, total: 0, nAsig: 0, nLibre: 0, sinCalcular: true };
  if (obviar(v)) { const e = estimacion(v); return { asignado: 0, estimado: e.total, extra: 0, total: e.total, nAsig: 0, nLibre: e.nTotal, obviado: true }; }
  let asignado = 0, estimado = 0, nAsig = 0, nLibre = 0;
  for (const d of diasViaje(v)) for (const m of Object.keys(MEALS)) {
    const s = slot(v, d, m); const c = costeSlot(v, s, m);
    if (s.tipo === 'item') { asignado += c; nAsig++; } else if (s.tipo === 'libre') { estimado += c; nLibre++; }
  }
  const usados = new Set(Object.values(v.comidas || {}).filter(s => s.tipo === 'item').map(s => s.item));
  const sueltos = (v.items || []).filter(i => i.cat === 'comida' && !usados.has(i.id) && (i.estado === 'elegida' || i.estado === 'reservada'));
  const extra = sueltos.reduce((s, i) => s + Calc.itemTotal(i, v), 0);
  return { asignado, estimado, extra, total: asignado + estimado + extra, nAsig, nLibre };
}
const planActivo = v => diasViaje(v).length > 0 && v.planComidas !== false;

function panelComidas(v) {
  if (obviar(v) && diasViaje(v).length) return panelObviar(v);
  const ds = diasViaje(v);
  if (!ds.length) return '<div class="panel"><h3 style="margin-top:0">🗓️ Plan de comidas</h3><p class="sub">Indica las fechas del viaje para organizar desayunos, comidas y cenas.</p></div>';
  const rest = (v.items || []).filter(i => i.cat === 'comida');
  const c = costeComidas(v);
  const celda = (d, m) => {
    const s = slot(v, d, m); const it = s.tipo === 'item' ? rest.find(x => x.id === s.item) : null;
    const opts = `<option value="libre" ${s.tipo === 'libre' ? 'selected' : ''}>Sin decidir · estimado ${Calc.eur(precioDef(m))}/pers.</option><option value="incluido" ${s.tipo === 'incluido' ? 'selected' : ''}>Incluido en el alojamiento</option><option value="no" ${s.tipo === 'no' ? 'selected' : ''}>No contar (viaje, picnic…)</option>
      ${rest.map(r => `<option value="item:${r.id}" ${it && it.id === r.id ? 'selected' : ''}>🍴 ${esc(r.concepto)}</option>`).join('')}`;
    return `<td><select data-slot="${d}|${m}" style="font-size:13px">${opts}</select>${it ? `<div class="sub" style="font-size:11px;margin-top:3px">${it.telefono ? '📞 ' + esc(it.telefono) + ' ' : ''}${it.direccion ? '📍 ' + esc(it.direccion) : ''}</div>
      <div class="fila" style="margin-top:4px;gap:4px"><span class="sub" style="font-size:11px;flex:0 0 auto">€/pers.</span><input type="number" min="0" step="0.5" data-slotprecio="${d}|${m}" value="${s.precio != null && s.precio !== '' ? s.precio : (+it.precio || '')}" placeholder="${precioDef(m)}" style="padding:4px 6px;font-size:12px"></div>` : ''}</td>`;
  };
  return `<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><h3 style="margin-top:0">🗓️ Plan de desayunos, comidas y cenas</h3>
    <div class="sub">Asigna un restaurante a cada comida del viaje. Lo que quede sin decidir se estima con el precio medio (cámbialo en Ajustes).</div></div>
    <div><div class="kpi" style="min-width:220px"><div class="l">Comidas del viaje</div><div class="v" style="color:var(--ambar)">${Calc.eur(c.total)}</div><div class="sub" style="font-size:12px">${c.nAsig} asignadas (${Calc.eur(c.asignado)}) · ${c.nLibre} estimadas (${Calc.eur(c.estimado)})</div></div><div style="margin-top:6px;text-align:right">${v.comidasCero ? '<button class="btn borde peq" data-act="comidasCalcular">↩️ Volver a calcular las comidas</button>' : '<button class="btn sec peq" data-act="comidasCero" title="No cuenta las comidas en el presupuesto; en el resumen saldrá «no calculado, ten previsión»">🧹 Dejar todas las comidas a cero</button>'}</div></div></div>
    ${v.comidasCero ? '<div class="aviso" style="margin-top:10px">Comidas a cero: <b>no calculado, ten previsión</b>. No se suman al presupuesto. Pulsa «Volver a calcular» para estimarlas otra vez.</div>' : ''}<table class="tabla" style="margin-top:12px;${v.comidasCero ? 'opacity:.45' : ''}"><thead><tr><th>Día</th>${Object.values(MEALS).map(m => `<th>${m}</th>`).join('')}<th class="num">Total día</th></tr></thead><tbody>
    ${ds.map(d => `<tr><td><b>${new Date(d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}</b></td>${Object.keys(MEALS).map(m => celda(d, m)).join('')}<td class="num">${Calc.eur(Object.keys(MEALS).reduce((s, m) => s + costeSlot(v, slot(v, d, m), m), 0))}</td></tr>`).join('')}
    </tbody></table>${rest.length ? '' : '<p class="sub" style="margin-top:8px">Añade restaurantes con “➕” o “Elegir” en las búsquedas y aparecerán aquí para asignarlos.</p>'}</div>`;
}
document.addEventListener('change', async e => {
  const sel = e.target.closest('[data-slot]'); const pr = e.target.closest('[data-slotprecio]');
  if (!sel && !pr) return;
  const v = viaje(); v.comidas = v.comidas || {};
  if (sel) { const val = sel.value; v.comidas[sel.dataset.slot] = val.startsWith('item:') ? { tipo: 'item', item: val.slice(5) } : { tipo: val }; }
  if (pr) { const k = pr.dataset.slotprecio; v.comidas[k] = Object.assign({}, v.comidas[k], { precio: pr.value }); }
  await guardar(); const y = $('#vista').scrollTop; render(); $('#vista').scrollTop = y;
});
// Al añadir un restaurante: ¿para qué día y comida?
function asignarComida(item, alTerminar) {
  const v = viaje(); const ds = diasViaje(v);
  const m = modal(`<h2>¿Para cuándo es “${esc(item.concepto)}”?</h2>
    <form class="form" id="fAsig"><div class="campo"><label class="titulo">Día</label><select name="dia"><option value="">Solo guardar, sin asignar</option>${ds.map(d => `<option value="${d}">${new Date(d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</option>`).join('')}</select></div>
    <div class="campo"><label class="titulo">Comida</label><select name="comida">${Object.entries(MEALS).map(([k, l]) => `<option value="${k}" ${k === 'cena' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="campo"><label class="titulo">Precio medio por persona (€)</label><input type="number" name="precio" min="0" step="0.5" value="${+item.precio || ''}" placeholder="Si no lo sabes, se usa el estimado"></div></form>
    <div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn" data-r="1">💾 Guardar</button></div>`);
  m.querySelector('[data-r="0"]').onclick = () => m.remove();
  m.querySelector('[data-r="1"]').onclick = async () => {
    const d = Object.fromEntries(new FormData(m.querySelector('#fAsig')));
    item.precio = +d.precio || 0; item.modo = 'persona'; item.estado = d.dia ? 'elegida' : 'opcion';
    v.items = v.items || []; if (!v.items.includes(item)) v.items.push(item);
    if (d.dia) { v.comidas = v.comidas || {}; v.comidas[d.dia + '|' + d.comida] = { tipo: 'item', item: item.id }; }
    await guardar(); m.remove(); toast(d.dia ? '🍽️ Asignado: ' + MEALS[d.comida].replace(/^\S+\s/, '').toLowerCase() + ' del ' + new Date(d.dia + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }) : 'Restaurante guardado');
    if (alTerminar) alTerminar(); render();
  };
}
function seccionComidas(v) {
  if (!planActivo(v)) return null;
  const filas = [];
  for (const d of diasViaje(v)) for (const m of Object.keys(MEALS)) {
    const s = slot(v, d, m); if (s.tipo === 'no') continue;
    const it = s.tipo === 'item' ? (v.items || []).find(x => x.id === s.item) : null;
    filas.push([new Date(d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }), MEALS[m].replace(/^\S+\s/, ''), it ? it.concepto : s.tipo === 'incluido' ? 'Incluido en el alojamiento' : 'Sin decidir (estimado)', it ? (it.telefono || '') : '', it ? (it.direccion || '') : '', Calc.eur(costeSlot(v, s, m))]);
  }
  const c = costeComidas(v);
  return { titulo: 'Plan de comidas', parrafos: [`Total comidas::${Calc.eur(c.total)} (${Calc.eur(c.asignado)} en restaurantes elegidos + ${Calc.eur(c.estimado)} estimado${c.extra ? ' + ' + Calc.eur(c.extra) + ' otros' : ''})`],
    tabla: { cabecera: ['Día', 'Comida', 'Restaurante', 'Teléfono', 'Dirección', 'Importe'], filas, total: ['Total', '', '', '', '', Calc.eur(c.total)] } };
}

// ================= FICHAS DE EXCURSIÓN =================
function extraer(texto) {
  const t = ' ' + (texto || '').replace(/\s+/g, ' ') + ' ';
  const num = s => parseFloat(String(s).replace(',', '.'));
  const km = [...t.matchAll(/(\d{1,2}(?:[.,]\d{1,2})?)\s?(?:km|kilómetros|kilometros)\b/gi)].map(m => num(m[1])).filter(x => x > 0.3 && x < 60);
  const dur = t.match(/(\d{1,2}(?:[.,]\d)?)\s?(?:h|horas?)\b(?:\s?y?\s?(\d{1,2})\s?(?:min|minutos))?/i) || t.match(/(\d{2,3})\s?(?:min|minutos)\b/i);
  const desn = t.match(/desnivel[^0-9]{0,25}(\d{2,4})\s?m/i) || t.match(/(\d{2,4})\s?m(?:etros)?\s+de\s+desnivel/i);
  const exp = (t.match(/dificultad[:\s]+(?:es\s+)?(baja|f[aá]cil|sencilla|media|moderada|alta|dif[ií]cil|exigente)/i) || [])[1] || '';
  const dif = exp ? (/baja|f[aá]cil|sencill/i.test(exp) ? 'familiar' : /media|moderad/i.test(exp) ? 'moderada' : 'forma')
    : /muy dif[ií]cil|\bexigente\b|\bdura\b|\bexpertos?\b/i.test(t) ? 'forma' : /\bmoderad[ao]\b/i.test(t) ? 'moderada' : /f[aá]cil|sencill|familiar|ni[nñ]os|para todos/i.test(t) ? 'familiar' : '';
  return {
    distanciaRuta: km.length ? Math.max(...km.slice(0, 6)) : '',
    duracion: dur ? (dur[0].match(/min/i) && !dur[0].match(/h/i) ? dur[1] + ' min' : dur[1] + ' h' + (dur[2] ? ' ' + dur[2] + ' min' : '')) : '',
    desnivel: desn ? desn[1] + ' m' : '',
    dificultad: dif,
    circular: /\bcircular\b/i.test(t) ? 'Sí' : /lineal|ida y vuelta por el mismo/i.test(t) ? 'No (lineal)' : '',
    familiar: /ni[nñ]os|familia|carrito|para todos/i.test(t) ? 'Sí' : dif === 'forma' ? 'No recomendable' : '',
    parking: /aparcamiento|parking|aparcar/i.test(t) ? 'Sí, se menciona aparcamiento' : '',
    acceso: /pista (de tierra|forestal)|camino sin asfaltar/i.test(t) ? 'Por pista de tierra' : /carretera|asfalt/i.test(t) ? 'Por carretera asfaltada' : '',
    lugar: (t.match(/(?:[Cc]ascada|[Ss]alto|[Nn]acimiento|[Mm]irador|[Rr]uta|[Ss]endero|[Gg]arganta|[Hh]oz|[Hh]oces|[Ll]agunas?|[Cc]ueva|[Cc]astillo|[Bb]osque|[Pp]ozo|[Pp]uente)\s+(?:de\s+|del\s+|de la\s+|de los\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s(?:de|del|la|los)?\s?[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+){0,3}/) || [])[0] || ''
  };
}
const conTiempo = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('tiempo')), ms))]);
const aMin = s => { s = String(s || ''); const h = s.match(/(\d+(?:[.,]\d)?)\s*h/i), mi = s.match(/(\d+)\s*min/i); if (!h && !mi) return null; return Math.round((h ? parseFloat(h[1].replace(',', '.')) * 60 : 0) + (mi ? +mi[1] : 0)); };
const fmtDur = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min';
const mediana = a => { a = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
const moda = a => { const c = {}; a.filter(Boolean).forEach(x => { c[x] = (c[x] || 0) + 1; }); return (Object.entries(c).sort((x, y) => y[1] - x[1])[0] || [''])[0]; };
// Busca la excursión fuera del vídeo/blog (Google + OpenStreetMap), contrasta los datos y devuelve la respuesta más probable
async function investigarExcursion(lugar, v, urlOrig, ex, avance) {
  const dest = (v.destinos || []).filter(Boolean)[0] || '';
  const lecturas = [];
  let punto = null;
  try { punto = await geocode(lugar + (dest ? ', ' + dest : '')); } catch { try { punto = await geocode(lugar); } catch { /* sin punto */ } }
  if (tieneClave()) {
    try {
      avance('Buscando “' + lugar + '” en otras webs…');
      const j = await bridge.serp({ engine: 'google', q: lugar + ' ruta senderismo distancia desnivel duración dificultad aparcamiento', hl: 'es', gl: 'es', num: '8' });
      const org = (j.organic_results || []).filter(o => o.link && o.link !== urlOrig && !/youtube\.com|facebook\.|instagram\.|tiktok\./.test(o.link)).slice(0, 5);
      org.forEach(o => lecturas.push({ fuente: o.source || (o.link.match(/\/\/(?:www\.)?([^/]+)/) || [])[1] || 'web', url: o.link, texto: (o.title || '') + '. ' + (o.snippet || '') }));
      avance('Leyendo y contrastando ' + org.length + ' webs…');
      const textos = await Promise.all(org.map(o => conTiempo(bridge.webTexto(o.link), 15000).catch(() => null)));
      textos.forEach((t, k) => { if (t && t.texto) lecturas[k].texto += ' ' + t.texto.slice(0, 25000); });
    } catch { /* seguimos con OpenStreetMap */ }
  }
  let osm = null, parking = null;
  if (punto) {
    avance('Buscando la ruta y el aparcamiento más próximo en el mapa…');
    try {
      const els = await overpass(`(relation(around:3000,${punto.lat},${punto.lon})["route"="hiking"];nwr(around:3000,${punto.lat},${punto.lon})["amenity"="parking"];);out tags center 80;`);
      const rutas = els.filter(e => e.tags && e.tags.route === 'hiking');
      const clave = normN(lugar).split(/\s+/).filter(w => w.length > 3);
      const r = rutas.find(e => clave.some(w => normN(e.tags.name).includes(w))) || rutas.find(e => e.tags.distance);
      if (r) { const t = r.tags; osm = { fuente: 'OpenStreetMap', distanciaRuta: t.distance ? parseFloat(String(t.distance).replace(',', '.')) : '', desnivel: t.ascent ? parseInt(t.ascent, 10) + ' m' : '', circular: t.roundtrip === 'yes' ? 'Sí' : t.roundtrip === 'no' ? 'No (lineal)' : '', nombre: t.name }; }
      const pk = els.filter(e => e.tags && e.tags.amenity === 'parking').map(e => ({ e, pt: ptoDe(e) })).filter(o => o.pt.lat).map(o => ({ ...o, d: distKm(punto, o.pt) })).sort((a, b) => a.d - b.d)[0];
      if (pk) parking = { nombre: pk.e.tags.name || 'Aparcamiento', d: pk.d, lat: pk.pt.lat, lon: pk.pt.lon, gratis: pk.e.tags.fee === 'no' ? 'gratuito' : pk.e.tags.fee === 'yes' ? 'de pago' : '' };
    } catch { /* mapa saturado */ }
  }
  const ext = lecturas.map(l => ({ ...extraer(l.texto), fuente: l.fuente }));
  const todas = [ex, ...ext, ...(osm ? [osm] : [])];
  const nums = k => todas.map(e => parseFloat(String(e[k] || '').replace(',', '.'))).filter(x => x > 0);
  const res = {}, detalle = [];
  const d = mediana(nums('distanciaRuta')); if (d) res.distanciaRuta = String(+(+d).toFixed(1));
  const dn = mediana(nums('desnivel')); if (dn) res.desnivel = Math.round(dn) + ' m';
  const du = mediana(todas.map(e => aMin(e.duracion))); if (du) res.duracion = fmtDur(du);
  res.dificultad = moda(todas.map(e => e.dificultad));
  res.circular = moda(todas.map(e => e.circular));
  res.familiar = moda(todas.map(e => e.familiar));
  res.acceso = moda(todas.map(e => e.acceso));
  if (!res.distanciaRuta && parking && parking.d > 0.05) res.distanciaRuta = String(+(parking.d * 2 * 1.3).toFixed(1));
  if (!res.duracion && res.distanciaRuta) res.duracion = fmtDur(Math.round(+res.distanciaRuta / 3.5 * 60 + (dn || 0) / 400 * 60));
  if (!res.dificultad && res.distanciaRuta) { const km = +res.distanciaRuta, de = dn || 0; res.dificultad = km <= 8 && de < 300 ? 'familiar' : km <= 15 && de < 700 ? 'moderada' : 'forma'; }
  if (!res.familiar && res.dificultad) res.familiar = res.dificultad === 'familiar' ? 'Sí' : res.dificultad === 'moderada' ? 'Con niños mayores' : 'No recomendable';
  if (parking) res.parking = `Aparcamiento más próximo: ${parking.nombre}${parking.gratis ? ' (' + parking.gratis + ')' : ''}, a ${parking.d < 1 ? Math.round(parking.d * 1000) + ' m' : parking.d.toFixed(1) + ' km'} del inicio`;
  ['distanciaRuta', 'duracion', 'desnivel', 'dificultad'].forEach(k => { const vals = todas.map(e => e[k] && (e.fuente || 'vídeo/blog elegido') + ': ' + (k === 'dificultad' ? DIF_TXT[e[k]] || e[k] : e[k] + (k === 'distanciaRuta' ? ' km' : ''))).filter(Boolean); if (vals.length > 1) detalle.push({ distanciaRuta: 'Distancia', duracion: 'Duración', desnivel: 'Desnivel', dificultad: 'Dificultad' }[k] + ' → ' + vals.join(' · ')); });
  return { res, fuentes: [...new Set([...ext.filter(e => Object.values(e).some(Boolean)).map(e => e.fuente), ...(osm ? ['OpenStreetMap'] : [])])], detalle, parking, punto };
}
const DIF_TXT = { familiar: 'Fácil / familiar', moderada: 'Moderada', forma: 'Exigente (hay que estar en forma)' };
async function crearExcursion(item) {
  const v = viaje();
  const m = modal(`<h2>🥾 Preparando la excursión…</h2><p><span class="cargando"></span> Leyendo ${item.proveedor === 'YouTube' ? 'la descripción del vídeo' : 'el artículo'} y calculando cómo llegar…</p>`);
  let info = { texto: '' };
  try { info = await bridge.webTexto(item.url); } catch { /* seguimos con el título */ }
  const ex = extraer((item.nombre || '') + '. ' + (info.texto || '') + ' ' + (item.lineas || []).join(' '));
  const lugar = ex.lugar || (item.nombre || '').replace(/\s*[|–-].*$/, '').slice(0, 80);
  const CAMPOS = ['distanciaRuta', 'duracion', 'desnivel', 'dificultad', 'familiar', 'circular', 'acceso'];
  const faltan = CAMPOS.filter(k => !ex[k]);
  let inv = null;
  if (faltan.length) { try { inv = await investigarExcursion(lugar, v, item.url, ex, t => { const p = m.querySelector('p'); if (p) p.innerHTML = '<span class="cargando"></span> ' + esc(t); }); } catch { /* sin contraste */ } }
  m.remove();
  const aprox = new Set();
  if (inv) CAMPOS.forEach(k => { if (!ex[k] && inv.res[k]) { ex[k] = inv.res[k]; aprox.add(k); } });
  if (inv && inv.res.parking) ex.acceso = [ex.acceso, inv.res.parking].filter(Boolean).join(' · ');
  else if (ex.parking) ex.acceso = [ex.acceso, ex.parking].filter(Boolean).join(' · ');
  const L = (k, txt) => txt + (aprox.has(k) ? ' <span class="etiqueta ambar" title="Dato completado o aproximado con otras fuentes">≈ contrastado</span>' : '');
  const notaInv = inv ? (inv.fuentes.length ? `Completado y contrastado con ${inv.fuentes.length} fuente${inv.fuentes.length > 1 ? 's' : ''} más: ${inv.fuentes.slice(0, 6).join(', ')}.` : 'No encontré más información fuera de esta fuente; los datos marcados son estimaciones.') : '';
  const f = modal(`<h2>🥾 Ficha de excursión</h2><p class="sub">He rellenado lo que he encontrado en ${esc(item.proveedor || 'la fuente')}${notaInv ? '. ' + esc(notaInv) : ''} Revisa y corrige lo que haga falta.</p>
    <form class="form" id="fExc">
      <div class="campo completo"><label class="titulo">Nombre de la excursión</label><input type="text" name="titulo" value="${esc(lugar)}"></div>
      <div class="campo completo"><label class="titulo">Lugar de inicio (para calcular cómo llegar)</label><input type="text" name="lugar" value="${esc(lugar + ', ' + ((v.destinos || [])[0] || ''))}"></div>
      <div class="campo"><label class="titulo">${L('distanciaRuta', 'Distancia de la ruta desde el aparcamiento más próximo (km)')}</label><input type="text" name="distanciaRuta" value="${esc(ex.distanciaRuta)}"></div>
      <div class="campo"><label class="titulo">${L('duracion', 'Duración aproximada')}</label><input type="text" name="duracion" value="${esc(ex.duracion)}" placeholder="p. ej. 2 h 30 min"></div>
      <div class="campo"><label class="titulo">${L('desnivel', 'Desnivel')}</label><input type="text" name="desnivel" value="${esc(ex.desnivel)}"></div>
      <div class="campo"><label class="titulo">${L('dificultad', 'Dificultad')}</label><select name="dificultad"><option value="">Sin datos</option>${Object.entries(DIF_TXT).map(([k, l]) => `<option value="${k}" ${ex.dificultad === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="campo"><label class="titulo">${L('familiar', '¿Apta para familias?')}</label><input type="text" name="familiar" value="${esc(ex.familiar)}"></div>
      <div class="campo"><label class="titulo">${L('circular', '¿Circular?')}</label><input type="text" name="circular" value="${esc(ex.circular)}"></div>
      <div class="campo"><label class="titulo">${L('acceso', 'Acceso')}</label><input type="text" name="acceso" value="${esc(ex.acceso)}" placeholder="Carretera, pista, aparcamiento…"></div>
      <div class="campo"><label class="titulo">Día previsto</label><select name="fecha"><option value="">Sin fecha</option>${diasViaje(v).map(d => `<option value="${d}">${new Date(d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}</option>`).join('')}</select></div>
      <div class="campo completo"><label class="titulo">Notas</label><textarea name="notas">${esc((inv && inv.detalle.length ? 'Datos contrastados: ' + inv.detalle.join(' | ') + '\n' : '') + (info.texto || '').split('\n').filter(l => /km|hora|ruta|aparc|acceso|dificult|cascad|mirador|sender/i.test(l)).slice(0, 6).join('\n').slice(0, 700))}</textarea></div>
    </form><div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn" data-r="1">💾 Guardar excursión</button></div>`);
  f.querySelector('[data-r="0"]').onclick = () => f.remove();
  f.querySelector('[data-r="1"]').onclick = async () => {
    const d = Object.fromEntries(new FormData(f.querySelector('#fExc')));
    const exc = { id: uid(), ...d, url: item.url, fuente: item.proveedor, fuentesExtra: inv ? inv.fuentes : [], creado: new Date().toISOString() };
    f.querySelector('[data-r="1"]').disabled = true;
    try {
      const destino = inv && inv.punto && d.lugar === lugar + ', ' + ((v.destinos || [])[0] || '') ? inv.punto : await geocode(d.lugar);
      exc.lat = destino.lat; exc.lon = destino.lon;
      await distanciaExc(v, exc, await refAlojamiento(v));
    } catch { exc.comoLlegar = 'No se pudo calcular automáticamente. Busca “' + d.lugar + '” en Google Maps.'; }
    v.excursiones = (v.excursiones || []).concat(exc); await guardar(); f.remove(); toast('🥾 Excursión guardada. Aparecerá en el resumen y en el informe detallado.'); render();
  };
}
function listaExcursiones(v) {
  const ex = v.excursiones || []; if (!ex.length) return '';
  return `<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3 style="margin-top:0">🥾 Mis excursiones (${ex.length})</h3><button class="btn sec peq" data-act="recalcExc">🔄 Recalcular km desde mi alojamiento</button></div><div class="tarjetas">${ex.map(e => `<div class="tarjeta"><div class="franja"></div><h3>${esc(e.titulo)}</h3>
    <div class="meta">${e.fecha ? '📅 ' + Calc.fecha(e.fecha) + '<br>' : ''}📏 Ruta: ${esc(e.distanciaRuta || '?')} km · ⏱️ ${esc(e.duracion || '?')}${e.desnivel ? ' · ⛰️ ' + esc(e.desnivel) : ''}<br>
    🎚️ ${esc(DIF_TXT[e.dificultad] || 'Dificultad sin datos')} · 👨‍👩‍👧 Familias: ${esc(e.familiar || '?')}${e.circular ? ' · 🔁 Circular: ' + esc(e.circular) : ''}<br>🚗 ${e.kmDesde ? e.kmDesde + ' km / ' + e.minDesde + ' min en coche desde ' + (e.desdeAloj === false ? esc(e.desde || 'el centro') + ' <span class="etiqueta ambar">sin alojamiento elegido</span>' : 'tu alojamiento' + (e.desde ? ' (' + esc(e.desde) + ')' : '')) : 'Cómo llegar: sin calcular'}${e.acceso ? '<br>🛣️ ' + esc(e.acceso) : ''}</div>
    <div class="acciones" style="margin-top:8px"><button class="btn sec peq" data-act="abrir" data-url="${esc(e.url)}" data-titulo="Fuente">Ver fuente</button>${e.lat ? `<button class="btn sec peq" data-act="abrir" data-url="https://www.google.com/maps/dir/?api=1&destination=${e.lat},${e.lon}" data-titulo="Cómo llegar">Cómo llegar</button>` : ''}<button class="btn peligro peq" data-act="borrarExc" data-id="${e.id}">🗑</button></div></div>`).join('')}</div></div>`;
}
ACT.borrarExc = async el => { const v = viaje(); v.excursiones = (v.excursiones || []).filter(e => e.id !== el.dataset.id); await guardar(); render(); };
function seccionesExcursiones(v) {
  return (v.excursiones || []).map(e => ({ titulo: 'Excursión: ' + e.titulo, parrafos: [
    e.fecha && 'Día::' + Calc.fecha(e.fecha), 'Distancia de la ruta::' + (e.distanciaRuta ? e.distanciaRuta + ' km' : 'sin datos'), 'Duración::' + (e.duracion || 'sin datos'), e.desnivel && 'Desnivel::' + e.desnivel,
    'Dificultad::' + (DIF_TXT[e.dificultad] || 'sin datos'), 'Apta para familias::' + (e.familiar || 'sin datos'), e.circular && 'Circular::' + e.circular, 'Acceso::' + (e.acceso || 'sin datos'),
    e.kmDesde && ('Distancia desde el alojamiento::' + e.kmDesde + ' km en coche (unos ' + e.minDesde + ' min)' + (e.desdeAloj === false ? ' · calculada desde ' + e.desde + ' porque aún no hay alojamiento elegido' : '')), 'Cómo llegar::' + (e.comoLlegar || 'sin calcular'), e.notas && 'Notas::' + e.notas.replace(/\n/g, ' · '), 'Fuente::' + e.url, e.fuentesExtra && e.fuentesExtra.length && 'Contrastado con::' + e.fuentesExtra.join(', ')].filter(Boolean) }));
}

// ================= RESUMEN DETALLADO =================
function distDestino(v, it) {
  // Distancia al destino más cercano del viaje (en viajes con varias paradas, la del lugar donde está)
  const ds = (v.destinos || []).filter(Boolean); let min = null;
  for (const d of ds) {
    const g = geoCacheado(d);
    if (!g) { if (!DIST_PEND[d]) { DIST_PEND[d] = 1; geocode(d).then(() => { if (S.tab === 'resumen') render(); }).catch(() => {}); } continue; }
    if (it.lat) { const x = distKm(g, { lat: +it.lat, lon: +it.lon }); if (min == null || x < min) min = x; }
  }
  return min;
}
const DIST_PEND = {};
// Punto del alojamiento elegido (sin esperar): coordenadas guardadas o su dirección ya localizada
function alojSync(v) {
  const el = (v.items || []).filter(i => i.cat === 'alojamiento' && (i.estado === 'reservada' || i.estado === 'elegida')).sort((a, b) => (b.estado === 'reservada') - (a.estado === 'reservada'))[0];
  if (!el) return null;
  if (el.lat && el.lon) return { lat: +el.lat, lon: +el.lon, nombre: el.concepto };
  const g = el.direccion && geoCacheado(el.direccion); if (g) return { ...g, nombre: el.concepto };
  if (el.direccion && !DIST_PEND[el.direccion]) { DIST_PEND[el.direccion] = 1; geocode(el.direccion).then(() => { if (S.tab === 'resumen') render(); }).catch(() => {}); }
  return null;
}
function distAloj(v, it) {
  const a = alojSync(v); if (!a) return null;
  let p = it.lat && it.lon ? { lat: +it.lat, lon: +it.lon } : (it.direccion ? geoCacheado(it.direccion) : null);
  if (!p && it.direccion && !DIST_PEND[it.direccion]) { DIST_PEND[it.direccion] = 1; geocode(it.direccion).then(() => { if (S.tab === 'resumen') render(); }).catch(() => {}); }
  return p ? distKm(a, p) : null;
}
// ================= GASOLINA EN EL RESUMEN =================
const COMB_AUTO = {};
async function asegurarCombustible(v) {
  if (!Calc.usaCoche(v) || COMB_AUTO[v.id]) return; COMB_AUTO[v.id] = 'calculando';
  let cambio = false;
  try {
    v.combustible = v.combustible || {};
    if (!+v.combustible.consumo) { v.combustible.consumo = +(DB.ajustes || {}).consumo || 8; cambio = true; }
    if (!v.combustible.tipo) { v.combustible.tipo = (DB.ajustes || {}).combustible || 'gasolina95'; cambio = true; }
    if (Calc.enTramos(v)) { if (!v.ruta || !v.ruta.totalKm || !v.ruta.soloCoche) { await Tramos.calcularRuta(v); cambio = true; } }
    else if (!v.ruta || !v.ruta.totalKm) {
      const puntos = [v.origen, ...(v.destinos || [])].filter(Boolean);
      if (puntos.length >= 2) {
        if (v.idaYVuelta) puntos.push(v.origen);
        const coords = []; for (const p of puntos) coords.push(await geocode(p));
        const r = await bridge.getJson('https://router.project-osrm.org/route/v1/driving/' + coords.map(c => c.lon + ',' + c.lat).join(';') + '?overview=full&geometries=geojson');
        if (r.code === 'Ok') { const ru = r.routes[0]; v.ruta = { tramos: (ru.legs || []).map((l, i) => ({ de: puntos[i], a: puntos[i + 1], km: l.distance / 1000, min: l.duration / 60 })), totalKm: ru.distance / 1000, geo: ((ru.geometry || {}).coordinates || []).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 800)) === 0), puntos: coords.map((c, i) => ({ ...c, etiqueta: puntos[i] })), fecha: new Date().toISOString() }; cambio = true; }
      }
    }
    if (!+v.combustible.precio) { Object.assign(v.combustible, { precio: +(DB.ajustes || {}).precioComb || 1.29, fuente: 'Precio aproximado por defecto (Ajustes)' }); cambio = true; }
  } catch { /* se queda pendiente */ }
  COMB_AUTO[v.id] = 'hecho';
  if (cambio) await guardar();
  if (S.tab === 'resumen' && viaje() === v) render();
}
function lineaCombustible(v) {
  if (!Calc.usaCoche(v)) return '';
  const c = Calc.combustible(v);
  if (!c || !c.precio) { asegurarCombustible(v); return `<p class="sub" style="font-size:12px">⛽ ${COMB_AUTO[v.id] === 'hecho' ? 'No se pudo calcular la gasolina automáticamente: revisa origen y destino en la pestaña <a href="#" data-act="tab" data-tab="ruta">Ruta y gasolina</a>.' : '<span class="cargando"></span> Calculando la ruta y el precio de la gasolina…'}</p>`; }
  return `<p class="sub" style="font-size:12px">⛽ Gasolina: ${esc(Calc.txtKm(v))} → ${Math.round(c.km)} km × ${(+v.combustible.consumo).toFixed(1)} l/100 km = ${c.litros.toFixed(1)} l de ${esc(c.tipo)} a ${c.precio.toFixed(3)} €/l → <b>${Calc.eur(c.coste)}</b> (aproximado${c.fuente ? ', ' + esc(c.fuente) : ''}). Incluido en el total.</p>`;
}
function tResumenFinal(v) {
  const b = Calc.presupuesto(v);
  const its = v.items || [];
  const elegidos = cat => Calc.unicos(its.filter(i => i.cat === cat && (i.estado === 'elegida' || i.estado === 'reservada')));
  const fila = (i, modoDist) => { const d = modoDist === 'aloj' ? distAloj(v, i) : distDestino(v, i); return `<tr><td><b>${esc(i.concepto)}</b>${i.paradaNombre ? ` <span class="etiqueta">📍 ${esc(i.paradaNombre)}${i.fechaFin ? ' · ' + Calc.fecha(i.fecha) + ' → ' + Calc.fecha(i.fechaFin) : ''}</span>` : ''}${i.estado === 'reservada' ? ' <span class="etiqueta verde">Reservado</span>' : i.cat === 'alojamiento' ? ` <button class="btn peq" data-act="reservarAloj" data-id="${i.id}" title="Se abre Booking con tus fechas y viajeros">🛎️ Reservar ahora</button>` : ''}${i.fecha && !i.fechaFin ? `<div class="sub" style="font-size:12px">${Calc.fecha(i.fecha)} ${esc(i.hora || '')}</div>` : ''}</td><td>${i.telefono ? '📞 ' + esc(i.telefono) : '<span class="sub">—</span>'}</td><td>${i.direccion ? esc(i.direccion) : '<span class="sub">—</span>'}</td><td class="num">${d != null ? d.toFixed(1) + ' km' : '—'}</td><td class="num">${Calc.eur(Calc.itemTotal(i, v))}<div class="sub" style="font-size:11px">${i.cat === 'alojamiento' ? (() => { const n = Math.max(1, i.nochesParada != null ? +i.nochesParada : Calc.noches(v)); return Calc.eur(Calc.itemTotal(i, v) / n) + '/noche × ' + n + ' noche' + (n > 1 ? 's' : '') + ' · '; })() : ''}${i.estado === 'reservada' ? 'fijo' : 'aproximado'}</div></td></tr>`; };
  const tabla = (titulo, lst, vacio, modoDist) => `<div class="panel"><h3 style="margin-top:0">${titulo}</h3>${lst.length ? `<table class="tabla"><thead><tr><th>Nombre</th><th>Teléfono</th><th>Dirección</th><th class="num">${modoDist === 'aloj' ? 'Distancia desde el alojamiento' : ((v.destinos || []).filter(Boolean).length > 1 ? 'Distancia al destino más cercano' : 'Distancia al centro de ' + esc(((v.destinos || []).filter(Boolean)[0] || 'destino').split(',')[0]))}</th><th class="num">Importe</th></tr></thead><tbody>${lst.map(i => fila(i, modoDist)).join('')}</tbody></table>` : `<p class="sub">${vacio}</p>`}</div>`;
  const fijo = its.filter(i => i.estado === 'reservada').reduce((s, i) => s + Calc.itemTotal(i, v), 0);
  const comidasTxt = planActivo(v) && obviar(v) ? panelObviar(v) : planActivo(v) && v.comidasCero ? `<div class="panel" style="border-color:var(--naranja)"><h3 style="margin-top:0">🍽️ Comidas</h3><p><b>No calculado: ten previsión</b> para desayunos, comidas y cenas (no están incluidas en el total).</p><button class="btn borde peq" data-act="comidasCalcular">Volver a calcular las comidas</button></div>` : planActivo(v) ? (() => { const s = seccionComidas(v); return `<div class="panel"><h3 style="margin-top:0">🍽️ Comidas por día</h3><table class="tabla"><thead><tr>${s.tabla.cabecera.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${s.tabla.filas.map(f => `<tr>${f.map((c, i) => `<td class="${i === 5 ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}<tr class="total"><td colspan="5">Total comidas</td><td class="num">${s.tabla.total[5]}</td></tr></tbody></table></div>`; })() : '';
  return kpis(v) + `<div class="dos-col"><div class="panel"><h3 style="margin-top:0">💶 Gastos del viaje</h3><table class="tabla"><tbody>${b.filas.map(f => `<tr><td>${f.label}</td><td>${f.sinCalcular ? '<span class="etiqueta naranja">Sin calcular</span>' : f.estimado ? '<span class="etiqueta">Aproximado</span>' : '<span class="etiqueta verde">Elegido</span>'}</td><td class="num">${Calc.eur(f.importe)}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td></td><td class="num">${Calc.eur(b.total)}</td></tr></tbody></table>
    ${lineaCombustible(v)}
    <p class="sub" style="font-size:12px">Gastos fijos (reservados): <b>${Calc.eur(fijo)}</b> · Aproximados: <b>${Calc.eur(b.total - fijo)}</b> · Por persona: <b>${Calc.eur(b.porPersona)}</b></p></div>
    <div class="panel"><h3 style="margin-top:0">🌤️ Tiempo en destino</h3><div id="tiempo"><span class="cargando"></span> Consultando previsión…</div></div></div>
    ${tabla('🏨 Alojamiento', elegidos('alojamiento'), 'Aún no has elegido alojamiento.')}
    ${Calc.usa(v, 'avion') && window.Vuelo && Vuelo.textoVuelo(v) ? `<div class="info">${esc(Vuelo.textoVuelo(v))}</div>` : ''}
    ${!Calc.usa(v, 'avion', 'tren', 'ave', 'alquiler') ? '' : tabla('✈️🚆 Transporte y traslados', [...elegidos('vuelo'), ...elegidos('tren'), ...elegidos('coche'), ...elegidos('traslado')], 'Aún no has elegido transporte.')}
    ${comidasTxt}
    ${tabla('🎟️ Actividades', elegidos('actividad'), 'Aún no has elegido actividades.', 'aloj')}
    ${listaExcursiones(v)}`;
}

// ================= RESERVAR ALOJAMIENTO =================
function enlacesReserva(v, it) {
  // Fechas de su parada (en rutas con varios destinos) y localidad del alojamiento
  const vp = it.parada != null ? Calc.vParada(v, it.parada) : v;
  const dest = it.paradaNombre || (v.destinos || []).filter(Boolean)[0] || '';
  const loc = it.localidad || dest.split(',')[0];
  const ss = it.concepto + (loc && !new RegExp(loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(it.concepto) ? ', ' + loc : '');
  const q = encodeURIComponent(it.concepto + (dest ? ' ' + dest : ''));
  const g = Calc.grupo(v), f = vp.ida && vp.vuelta;
  const out = [{ nombre: 'Booking.com', url: Calc.urlBooking(vp, ss), nota: 'Se abre ya rellenado: ' + (f ? Calc.fecha(vp.ida) + ' → ' + Calc.fecha(vp.vuelta) + ', ' : '') + Calc.txtGrupo(v) + ', ' + g.habs + (g.habs > 1 ? ' habitaciones' : ' habitación') }];
  out.push({ nombre: 'Quehoteles.com', quehoteles: dest.split(',')[0] || dest, vp, nota: 'Muchos alojamientos: se abre con tu destino, fechas y viajeros para buscar y reservar' });
  const cq = window.Conocidos && Conocidos.codigos().find(x => /quehoteles/i.test(x.sitio)); if (cq) out.push({ nombre: 'Código de creador para Quehoteles: ' + cq.codigo, tel: cq.codigo, copiaTxt: '📋 Copiar código', nota: cq.descuento + ' (sin verificar): pégalo al pagar en Quehoteles y comprueba que baja el precio' });
  (it.ofertas || []).forEach(o => {
    const url = Calc.completarEnlace(vp, o.url), directo = url !== o.url || /booking\.com|airbnb\./.test(url);
    out.push({ nombre: o.fuente + (o.oficial ? ' (web oficial)' : ''), url, precio: o.total || (o.noche ? o.noche * Math.max(1, Calc.noches(vp)) : null),
      nota: [o.noche ? Calc.eur(o.noche) + '/noche' : '', directo ? 'con tus fechas y viajeros' : 'enlace de la oferta de Google: comprueba fechas y personas al abrirlo'].filter(Boolean).join(' · ') });
  });
  if (it.url && !out.some(o => o.url === it.url)) { const u = Calc.completarEnlace(vp, it.url); out.push({ nombre: 'Web del alojamiento', url: u, nota: 'Reservar directo a veces sale más barato' + (u === it.url ? ' (en su web tendrás que poner las fechas y personas)' : '') }); }
  out.push({ nombre: 'Google Hoteles', url: `https://www.google.com/travel/search?q=${q}${f ? `&checkin=${vp.ida}&checkout=${vp.vuelta}` : ''}&adults=${g.adultos}${g.ninos ? '&children=' + g.ninos : ''}&hl=es&curr=EUR`, nota: 'Compara precios de varias webs' });
  if (it.telefono) out.push({ nombre: 'Llamar: ' + it.telefono, tel: it.telefono, nota: 'Reserva por teléfono' });
  return out;
}
ACT.reservarAloj = el => {
  const v = viaje(), it = (v.items || []).find(i => i.id === el.dataset.id); if (!it) return toast('No encuentro ese alojamiento en tu viaje');
  const ops = enlacesReserva(v, it);
  const m = modal(`<h2>🛎️ Reservar ${esc(it.concepto)}</h2><p class="sub">${v.ida ? 'Del ' + Calc.fecha(v.ida) + ' al ' + Calc.fecha(v.vuelta) + ' · ' : ''}${esc(Calc.txtGrupo(v))}. Elige dónde reservar: se abre en el navegador de la app para que completes la reserva y el pago tú mismo.</p>
    <table class="tabla"><tbody>${ops.map((o, k) => `<tr><td><b>${esc(o.nombre)}</b><div class="sub" style="font-size:12px">${esc(o.nota || '')}</div></td><td class="num">${o.precio ? Calc.eur(o.precio) : ''}</td><td class="num">${o.tel ? `<button class="btn sec peq" data-k="${k}">${o.copiaTxt || '📋 Copiar teléfono'}</button>` : `<button class="btn peq" data-k="${k}">Reservar aquí</button>`}</td></tr>`).join('')}</tbody></table>
    <div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">✅ Ya lo he reservado</button></div>`);
  m.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const o = ops[+b.dataset.k]; if (o.tel) { bridge.copy(o.tel); toast(o.copiaTxt ? '📋 Código copiado' : '📋 Teléfono copiado'); } else if (o.quehoteles != null) abrirQuehoteles(o.vp, o.quehoteles); else bridge.openBrowser(o.url, 'Reservar ' + it.concepto); });
  m.querySelector('[data-r="0"]').onclick = () => m.remove();
  m.querySelector('[data-r="1"]').onclick = async () => {
    v.items.filter(i => i.cat === 'alojamiento' && i.id !== it.id && i.estado === 'elegida').forEach(i => { i.estado = 'opcion'; });
    it.estado = 'reservada'; await guardar(); m.remove(); toast('✅ Marcado como reservado: cuenta como gasto fijo');
    await recalcularExcursiones(v, true); render();
  };
};

// ================= ENTRADAS DE ACTIVIDADES =================
ACT.reservarAct = el => {
  const v = viaje(), it = (v.items || []).find(i => i.id === el.dataset.id); if (!it) return toast('No encuentro esa actividad en tu viaje');
  const dest = (v.destinos || []).filter(Boolean)[0] || '', q = encodeURIComponent(it.concepto + ' ' + dest);
  const ops = [];
  if (it.url && !/google\.[a-z.]+\/maps/.test(it.url)) ops.push({ nombre: 'Web oficial', url: it.url, nota: 'Comprar directamente suele evitar comisiones' });
  ops.push({ nombre: 'Buscar entradas oficiales', url: 'https://www.google.com/search?hl=es&q=' + encodeURIComponent('entradas ' + it.concepto + ' ' + dest + ' web oficial'), nota: 'Google: taquilla oficial y revendedores autorizados' });
  ops.push({ nombre: 'GetYourGuide', url: 'https://www.getyourguide.es/s/?q=' + q, nota: 'Entradas y visitas, cancelación gratis en muchas' });
  ops.push({ nombre: 'Tiqets', url: 'https://www.tiqets.com/es/search?q=' + q, nota: 'Entradas sin colas para museos y atracciones' });
  ops.push({ nombre: 'Civitatis', url: 'https://www.google.com/search?hl=es&q=' + encodeURIComponent('site:civitatis.com ' + it.concepto + ' ' + dest), nota: 'Visitas guiadas en español' });
  ops.push({ nombre: 'Tripadvisor', url: 'https://www.tripadvisor.es/Search?q=' + q + '&ssrc=A', nota: 'Opiniones y reserva de experiencias (se abre en tu navegador habitual)' });
  if (it.telefono) ops.push({ nombre: 'Llamar: ' + it.telefono, tel: it.telefono, nota: 'Reserva por teléfono' });
  const m = modal(`<h2>🎟️ Entradas: ${esc(it.concepto)}</h2><p class="sub">${Math.max(1, +v.personas || 1)} personas${it.fecha ? ' · ' + Calc.fecha(it.fecha) : ''}. Elige dónde comprarlas: se abre en el navegador de la app y el pago lo haces tú.</p>
    <table class="tabla"><tbody>${ops.map((o, k) => `<tr><td><b>${esc(o.nombre)}</b><div class="sub" style="font-size:12px">${esc(o.nota)}</div></td><td class="num">${o.tel ? `<button class="btn sec peq" data-k="${k}">📋 Copiar teléfono</button>` : `<button class="btn peq" data-k="${k}">Comprar aquí</button>`}</td></tr>`).join('')}</tbody></table>
    <div class="form" style="margin-top:12px"><div class="campo"><label class="titulo">Precio por persona pagado (€)</label><input type="number" min="0" step="0.5" id="precioEnt" value="${+it.precio || ''}"></div><div class="campo"><label class="titulo">Día</label><input type="date" id="fechaEnt" value="${esc(it.fecha || '')}" min="${esc(v.ida || '')}" max="${esc(v.vuelta || '')}"></div></div>
    <div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">✅ Ya tengo las entradas</button></div>`);
  m.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const o = ops[+b.dataset.k]; if (o.tel) { bridge.copy(o.tel); toast('📋 Teléfono copiado'); } else bridge.openBrowser(o.url, 'Entradas ' + it.concepto); });
  m.querySelector('[data-r="0"]').onclick = () => m.remove();
  m.querySelector('[data-r="1"]').onclick = async () => {
    const pr = m.querySelector('#precioEnt').value, fe = m.querySelector('#fechaEnt').value;
    if (pr !== '') { it.precio = +pr; it.modo = 'persona'; it.notas = (it.notas || '').replace(/\s*·?\s*Precio pendiente de consultar/, ''); }
    if (fe) it.fecha = fe;
    it.estado = 'reservada'; await guardar(); m.remove(); toast('✅ Entradas compradas: cuenta como gasto fijo'); render();
  };
};

// ================= DISTANCIAS DESDE EL ALOJAMIENTO =================
async function refAlojamiento(v) {
  const el = (v.items || []).filter(i => i.cat === 'alojamiento' && (i.estado === 'reservada' || i.estado === 'elegida')).sort((a, b) => (b.estado === 'reservada') - (a.estado === 'reservada'))[0];
  if (el && el.lat && el.lon) return { lat: +el.lat, lon: +el.lon, etiqueta: el.concepto, aloj: true };
  const p = await puntoAlojamiento(v);
  return { lat: p.lat, lon: p.lon, etiqueta: p.etiqueta, aloj: !!p.exacto };
}
async function distanciaExc(v, exc, desde) {
  const r = await bridge.getJson(`https://router.project-osrm.org/route/v1/driving/${desde.lon},${desde.lat};${exc.lon},${exc.lat}?overview=false`);
  if (r.routes && r.routes[0]) { exc.kmDesde = (r.routes[0].distance / 1000).toFixed(1); exc.minDesde = Math.round(r.routes[0].duration / 60); }
  else { exc.kmDesde = (distKm(desde, exc) * 1.3).toFixed(1); exc.minDesde = Math.round(exc.kmDesde * 1.2); }
  exc.desde = desde.etiqueta; exc.desdeAloj = desde.aloj;
  exc.comoLlegar = `En coche desde ${desde.aloj ? 'tu alojamiento (' + desde.etiqueta + ')' : desde.etiqueta + ' (aún no has elegido alojamiento)'}: ${exc.kmDesde} km, unos ${exc.minDesde} min. Cómo llegar: https://www.google.com/maps/dir/?api=1&origin=${desde.lat},${desde.lon}&destination=${exc.lat},${exc.lon}`;
}
async function recalcularExcursiones(v, silencioso) {
  const ex = (v.excursiones || []).filter(e => e.lat); if (!ex.length) return;
  try { const desde = await refAlojamiento(v); for (const e of ex) { try { await distanciaExc(v, e, desde); } catch { /* sigue */ } } await guardar(); if (!silencioso) toast(desde.aloj ? '🔄 Distancias recalculadas desde ' + desde.etiqueta : '⚠️ Aún no has elegido alojamiento: distancias desde ' + desde.etiqueta); }
  catch (e) { if (!silencioso) toast('No se pudieron recalcular: ' + errMsg(e)); }
}
ACT.recalcExc = async el => { el.disabled = true; await recalcularExcursiones(viaje()); render(); };

ACT.obviarComidas = async () => { const v = viaje(); v.quiereComida = false; await guardar(); if (S.tab === 'comida') S.tab = 'resumen'; render(); toast('🙈 Comidas obviadas: solo se estima el gasto en el presupuesto'); };
ACT.comidasVolver = async () => { const v = viaje(); v.quiereComida = true; await guardar(); S.tab = 'comida'; render(); };
ACT.comidasCero = async () => { const v = viaje(); v.comidasCero = true; await guardar(); render(); toast('🍽️ Comidas a cero: se mostrará «no calculado, ten previsión»'); };
ACT.comidasCalcular = async () => { const v = viaje(); v.comidasCero = false; await guardar(); render(); };
window.Plan = { obviar, estimacion, refAlojamiento, recalcularExcursiones, enlacesReserva, costeComidas, planActivo, panelComidas, asignarComida, seccionComidas, crearExcursion, listaExcursiones, seccionesExcursiones, tResumenFinal };
