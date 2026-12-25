/* Brújula Viajes · Cupones y descuentos del destino
   Busca en Google (SerpApi) foros, webs de cupones, blogs, webs oficiales y publicaciones de redes indexadas,
   lee las páginas, extrae códigos y promociones, y los clasifica por vigencia (vigente, probable, dudoso, caducado). */
/* global bridge, ACT, S, viaje, guardar, render, esc, toast, errMsg, $, Calc, tieneClave, avisoClave, conTiempo, Temas */
'use strict';

const Cupones = (() => {
  const MESES = { ene: 0, enero: 0, jan: 0, january: 0, feb: 1, febrero: 1, february: 1, mar: 2, marzo: 2, march: 2, abr: 3, abril: 3, apr: 3, april: 3, may: 4, mayo: 4, jun: 5, junio: 5, june: 5, jul: 6, julio: 6, july: 6, ago: 7, agosto: 7, aug: 7, august: 7, sep: 8, sept: 8, septiembre: 8, setiembre: 8, september: 8, oct: 9, octubre: 9, october: 9, nov: 10, noviembre: 10, november: 10, dic: 11, diciembre: 11, dec: 11, december: 11 };
  const CATS = { alojamiento: '🏨 Alojamiento', actividades: '🎟️ Actividades y entradas', restaurantes: '🍽️ Restaurantes y bares', transporte: '🚗 Transporte', general: '🧭 Descuentos del destino' };
  const ESTADOS = { vigente: ['verde', '✓ Vigente', 'Tiene fecha de caducidad y aún no ha pasado.'], probable: ['ambar', 'Probable', 'Publicado hace poco, sin fecha de caducidad: probablemente funcione.'], dudoso: ['', 'Dudoso', 'Publicación antigua o sin fecha: puede no funcionar.'], caducado: ['', '✗ Caducado', 'Su fecha de caducidad ya ha pasado.'] };
  const NO_CODIGO = new Set(['DESCUENTO', 'DESCUENTOS', 'PROMOCIONAL', 'PROMOCION', 'PROMOCIÓN', 'CUPON', 'CUPÓN', 'CUPONES', 'CODIGO', 'CÓDIGO', 'CODE', 'CODES', 'PROMO', 'HTTP', 'HTTPS', 'HTML', 'WWW', 'WIFI', 'PDF', 'GRATIS', 'FREE', 'OFERTA', 'OFERTAS', 'VALIDO', 'VÁLIDO', 'IVA', 'TOTAL', 'PARA', 'AQUI', 'AQUÍ', 'CLICK', 'COPIAR', 'COPY', 'VER', 'SHOW', 'REVEAL', 'NONE', 'NULL', 'COVID', 'ESPAÑA', 'SPAIN', 'EUROS', 'EUR', 'USD', 'GPS', 'APP', 'APPS', 'FAQ', 'RSS', 'URL', 'SEO', 'VIP', 'TOP', 'NEW', 'SALE', 'SOLD', 'UNESCO', 'BOOKING', 'AIRBNB', 'GOOGLE', 'RENFE', 'IRYO', 'OUIGO', 'RYANAIR', 'VUELING', 'IBERIA', 'EXPEDIA', 'TRIVAGO', 'KAYAK', 'GROUPON', 'AMAZON', 'PAYPAL', 'VISA', 'MASTERCARD', 'TRIPADVISOR', 'CIVITATIS', 'GETYOURGUIDE', 'HOTEL', 'HOTELES', 'HOSTAL', 'NOCHE', 'NOCHES']);
  const hoy = () => new Date().toISOString().slice(0, 10);
  const iso = d => (d && !isNaN(d)) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : null;
  const host = u => ((u || '').match(/\/\/(?:www\.|m\.)?([^/]+)/) || [])[1] || 'web';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function tipoFuente(u) {
    const h = host(u);
    if (/instagram|facebook|tiktok|twitter|x\.com|threads|youtube|pinterest|linkedin/.test(h)) return 'Red social';
    if (/reddit|forocoches|mediavida|losviajeros|tripadvisor|foro|forum|burbuja|enfemenino|quora|minube/.test(h) || /\/foro|\/forum|ShowTopic/i.test(u)) return 'Foro';
    if (/chollometro|groupon|cuponation|cupon|descuento|promocode|codigos|savings|picodi|ofertia|atrapalo|letsbonus|wowcher|retailmenot|voucher/.test(h)) return 'Web de cupones';
    if (/turismo|visit|tourism|ayuntamiento|aytode|\.gob\.|\.gov|diputacion|ajuntament|concello/.test(h)) return 'Web oficial';
    if (/blog|wordpress|medium|substack/.test(h)) return 'Blog';
    return 'Web';
  }

  // Fechas en español o inglés: "hace 3 días", "12 mar 2026", "12 de marzo de 2026", "12/03/2026", "2026-03-12", "marzo de 2026"
  function parseFecha(t, ref) {
    if (!t) return null; t = norm(t).trim(); const base = ref ? new Date(ref + 'T12:00') : new Date();
    let m = t.match(/hace\s+(\d+)\s+(minuto|hora|dia|semana|mes|ano)/) || t.match(/(\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/);
    if (m) { const n = +m[1], u = m[2], d = new Date(); const f = { minuto: 0, minute: 0, hora: 0, hour: 0, dia: 1, day: 1, semana: 7, week: 7, mes: 30, month: 30, ano: 365, year: 365 }[u]; d.setDate(d.getDate() - n * f); return iso(d); }
    m = t.match(/(20\d\d)-(\d\d)-(\d\d)/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return iso(new Date(y, +m[2] - 1, +m[1])); }
    m = t.match(/\b(\d{1,2})(?:\s+de)?\s+([a-z]{3,10})\.?(?:,?\s+(?:de\s+)?(\d{4}))?/);
    if (m && MESES[m[2]] != null) { let y = m[3] ? +m[3] : base.getFullYear(); const d = new Date(y, MESES[m[2]], +m[1]); if (!m[3] && d < new Date(base.getTime() - 200 * 86400000)) d.setFullYear(y + 1); return iso(d); }
    m = t.match(/\b([a-z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{4})/); if (m && MESES[m[1]] != null) return iso(new Date(+m[3], MESES[m[1]], +m[2]));
    m = t.match(/\b([a-z]{3,10})(?:\s+de)?\s+(\d{4})\b/); if (m && MESES[m[1]] != null) return iso(new Date(+m[2], MESES[m[1]] + 1, 0)); // fin de ese mes
    return null;
  }
  const RX_FECHA = '(\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|\\d{1,2}(?:\\s+de)?\\s+[a-záéíóú]{3,10}\\.?(?:,?\\s+(?:de\\s+)?\\d{4})?|[a-záéíóú]{3,10}(?:\\s+de)?\\s+\\d{4}|20\\d\\d-\\d\\d-\\d\\d)';
  const RX_CADUCA = new RegExp('(?:v[aá]lid[oa]s?|vigentes?|disponibles?|caduca|caducidad|expira|vence|finaliza|termina|hasta(?: el)?|valid until|expires?|ends?)\\s*(?:hasta|el|on|:)?\\s*(?:el\\s+)?' + RX_FECHA, 'i');
  const RX_PUBLI = new RegExp('(?:publicado|actualizado|fecha|posted|updated|escrito)(?:\\s+(?:el|on|en))?\\s*:?\\s*' + RX_FECHA, 'i');
  const RX_CLAVE = /(c[oó]digos?(?:\s+(?:promocional|promo|de descuento|descuento|cup[oó]n))?|cup[oó]n(?:es)?(?:\s+de descuento)?|promo\s?code|coupon(?:\s+code)?|discount code|voucher|(?:usa(?:ndo)?|aplica(?:ndo)?|introduce|introduciendo|mete|metiendo|pon(?:iendo)?|canjea(?:ndo)?)\s+(?:el|mi|nuestro|este)\s+c[oó]digo|con\s+(?:el|mi|nuestro)\s+c[oó]digo|mi\s+c[oó]digo|c[oó]digo\s+de\s+(?:descuento\s+)?(?:de\s+)?(?:@\w+|[A-Z]{4,}))/gi;
  const RX_CLAVE2 = new RegExp(RX_CLAVE.source, 'gi');
  const RX_DESC = /(\d{1,2}(?:[.,]\d)?\s?%(?:\s+de)?\s*(?:descuento|dto\.?|off|menos|rebaja)?|\d{1,4}\s?€\s+(?:de\s+)?(?:descuento|dto\.?|menos|gratis|de regalo)|\d{1,2}(?:[.,]\d)?\s?%\s+(?:extra|adicional|m[aá]s|de descuento extra)|2\s?x\s?1|3\s?x\s?2|entrada gratuita|gratis|noche gratis|desayuno (?:gratis|incluido|de regalo))/i;

  // Busca códigos y promociones en un texto
  function extraer(texto, ref) {
    const out = [], vistos = new Set(); if (!texto) return out;
    let m; RX_CLAVE.lastIndex = 0;
    while ((m = RX_CLAVE.exec(texto)) && out.length < 12) {
      const tras = texto.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const t = tras.match(/^\s*(?:de descuento|descuento|promocional|es|:|=|-|“|"|«|'|‘|\(|\s)*\s*([A-Z0-9][A-Z0-9_-]{3,19})\b/);
      if (!t) continue;
      const cod = t[1].replace(/[-_]+$/, '');
      if (cod.length < 4 || NO_CODIGO.has(cod) || !/[A-Z]/.test(cod) || /^\d+$/.test(cod) || /^20\d\d$/.test(cod) || vistos.has(cod)) continue;
      if (!/\d/.test(cod) && cod.length < 5) continue;
      vistos.add(cod);
      const fin = m.index + m[0].length + t[0].length;
      let despues = texto.slice(fin, fin + 200); RX_CLAVE2.lastIndex = 0; const sig = RX_CLAVE2.exec(despues); if (sig) despues = despues.slice(0, sig.index);
      let antes = texto.slice(Math.max(0, m.index - 140), m.index); const corte = Math.max(antes.lastIndexOf('. '), antes.lastIndexOf('\n')); if (corte >= 0) antes = antes.slice(corte + 1);
      const ctx = texto.slice(Math.max(0, m.index - 130), fin + 200).replace(/\s+/g, ' ').trim();
      const c = datos({ codigo: cod, contexto: ctx }, despues, ref);
      if (!c.descuento || !c.caduca) { const b = datos({}, antes, ref); c.descuento = c.descuento || b.descuento; c.caduca = c.caduca || b.caduca; }
      out.push(c);
    }
    if (!out.length) { // sin código: promociones (2x1, % de descuento…)
      const d = texto.match(RX_DESC);
      if (d) { const i = texto.indexOf(d[0]); const ctx = texto.slice(Math.max(0, i - 200), i + 220).replace(/\s+/g, ' ').trim(); out.push(datos({ codigo: null, contexto: ctx }, ctx, ref)); }
    }
    return out;
  }
  function datos(c, ctx, ref) {
    const d = ctx.match(RX_DESC); if (d) c.descuento = d[0].replace(/\s+/g, ' ').trim();
    const f = ctx.match(RX_CADUCA); if (f) c.caduca = parseFecha(f[1], ref);
    return c;
  }

  function estadoDe(c, v) {
    const h = hoy();
    if (c.caduca) {
      if (c.caduca < h) return { estado: 'caducado', motivo: 'Caducó el ' + Calc.fecha(c.caduca) };
      if (v.ida && c.caduca < v.ida) return { estado: 'dudoso', motivo: 'Vigente ahora, pero caduca el ' + Calc.fecha(c.caduca) + ', antes de tu viaje: úsalo al reservar' };
      return { estado: 'vigente', motivo: 'Válido hasta el ' + Calc.fecha(c.caduca) };
    }
    if (c.fechaPub) {
      const dias = (new Date(h) - new Date(c.fechaPub)) / 86400000;
      if (dias <= 90) return { estado: 'probable', motivo: 'Publicado hace ' + (dias < 1 ? 'menos de un día' : Math.round(dias) + ' días') + ', sin fecha de caducidad' };
      return { estado: 'dudoso', motivo: 'Publicado el ' + Calc.fecha(c.fechaPub) + ' (hace más de 3 meses), sin fecha de caducidad' };
    }
    return { estado: 'dudoso', motivo: 'Sin fecha de publicación ni de caducidad' };
  }

  function catDe(texto, catBusqueda) {
    const t = norm(texto);
    if (/hotel|alojamiento|apartamento|hostal|booking|airbnb|casa rural|camping|noche|habitacion|pension|glamping|cabana/.test(t)) return 'alojamiento';
    if (/restaurante|menu|cena|comida|bar |tapas|bodega|cerveceria|pizzeria|brunch/.test(t)) return 'restaurantes';
    if (/entrada|tour|excursion|museo|escape|visita|parque|espectaculo|actividad|ticket|kayak|spa|termas|teatro|pasaje/.test(t)) return 'actividades';
    if (/alquiler de coche|rent a car|vuelo|tren|renfe|bus|taxi|cabify|uber|parking/.test(t)) return 'transporte';
    return catBusqueda || 'general';
  }

  function consultas(v) {
    const dests = (v.destinos || []).filter(Boolean);
    const d0 = dests[0] || '';
    const q = [];
    for (const d of dests.slice(0, 3)) {
      const n = `"${d.split(',')[0].trim()}"`;
      q.push({ cat: 'alojamiento', q: `${n} (código descuento OR cupón OR "código promocional") (hotel OR alojamiento OR apartamento OR "casa rural" OR camping)` });
      q.push({ cat: 'actividades', q: `${n} (código descuento OR cupón OR "código promocional" OR 2x1) (entradas OR tour OR excursión OR actividades OR museo)` });
      if (d === d0) {
        q.push({ cat: 'restaurantes', q: `${n} (cupón OR descuento OR 2x1 OR "código") (restaurante OR bar OR menú)` });
        q.push({ cat: null, foro: true, q: `${n} (cupón OR "código descuento" OR 2x1 OR descuento) (site:reddit.com OR site:forocoches.com OR site:losviajeros.com OR site:tripadvisor.es OR site:mediavida.com OR site:minube.com)` });
        q.push({ cat: null, q: `${n} (site:chollometro.com OR site:groupon.es OR site:atrapalo.com OR site:cuponation.es OR site:picodi.com)` });
        q.push({ cat: null, redes: true, q: `${n} ("código descuento" OR "código promocional" OR cupón OR sorteo) (site:instagram.com OR site:facebook.com OR site:x.com OR site:tiktok.com)` });
        q.push({ cat: 'general', q: `${n} ("tarjeta turística" OR "city card" OR "bono turístico" OR "pase turístico" OR "bono descuento") ${new Date().getFullYear()}` });
      }
    }
    // Lo aprendido de creadores de viajes (p. ej. TikTok): códigos propios de cada creador en webs de reservas
    const n0 = d0 ? `"${d0.split(',')[0].trim()}"` : '';
    for (const c of ((window.Conocidos && Conocidos.codigos()) || [])) q.push({ cat: 'alojamiento', creadores: true, q: `"${c.sitio.replace(/\.com$/i, '')}" código descuento ${n0}`.trim() });
    q.push({ cat: 'alojamiento', creadores: true, q: `${n0} "con mi código" OR "usa el código" OR "código descuento" alojamiento reservado (site:tiktok.com OR site:instagram.com OR site:youtube.com)`.trim() });
    q.push({ cat: 'general', creadores: true, q: `viajeros tiktok "código" "% de descuento" extra reservar hoteles apartamentos ${n0} ${new Date().getFullYear()}`.replace(/\s+/g, ' ') });
    const tema = window.Temas && window.Temas.tema ? window.Temas.tema(v) : null;
    if (tema && d0) q.push({ cat: 'actividades', q: `${tema.nombre || ''} "${d0.split(',')[0]}" (código descuento OR cupón OR 2x1)`.replace(/\s+/g, ' ') });
    // Lo que ya has elegido en tu viaje: cupones del propio establecimiento
    const elegidos = Calc.unicos((v.items || []).filter(i => ['alojamiento', 'actividad', 'comida', 'coche'].includes(i.cat) && ['elegida', 'reservada'].includes(i.estado))).slice(0, 5);
    for (const it of elegidos) q.push({ cat: it.cat === 'alojamiento' ? 'alojamiento' : it.cat === 'actividad' ? 'actividades' : it.cat === 'comida' ? 'restaurantes' : 'transporte', item: it.concepto, q: `"${String(it.concepto).slice(0, 60)}" (código descuento OR cupón OR "código promocional" OR promoción)` });
    return q;
  }

  const usaSerp = v => !!v.cuponesSerp && tieneClave();
  async function buscar(v, avance) {
    const qs = consultas(v); if (!qs.length) throw new Error('Indica el destino del viaje en el cuestionario.');
    const res = new Map();
    let hechas = 0;
    for (let i = 0; i < qs.length; i += 3) {
      avance(`Buscando en Google, foros, webs de cupones y redes (${Math.min(i + 3, qs.length)}/${qs.length})…`);
      await Promise.all(qs.slice(i, i + 3).map(async c => {
        try {
          // Por defecto, búsqueda gratuita (Bing/DuckDuckGo) que NO gasta consultas de SerpApi; SerpApi solo si lo activas
          const j = usaSerp(v) ? await bridge.serp({ engine: 'google', q: c.q, hl: 'es', gl: 'es', num: '10', tbs: 'qdr:y' }) : { organic_results: (await bridge.buscarWeb(c.q, true)).map(o => ({ title: o.title, link: o.link, snippet: o.snippet })) }; hechas++;
          for (const o of (j.organic_results || [])) {
            if (!o.link || res.has(o.link)) continue;
            res.set(o.link, { titulo: o.title || '', url: o.link, snippet: o.snippet || '', fuente: o.source || host(o.link), tipo: tipoFuente(o.link), fechaPub: parseFecha(o.date), cat: c.cat, item: c.item || null });
          }
          // Algunos resultados traen fechas o fragmentos extra
          for (const o of (j.discussions_and_forums || [])) if (o.link && !res.has(o.link)) res.set(o.link, { titulo: o.title || '', url: o.link, snippet: o.snippet || '', fuente: o.source || host(o.link), tipo: 'Foro', fechaPub: parseFecha(o.date), cat: c.cat, item: c.item || null });
        } catch (e) { if (/clave|agotado/i.test(errMsg(e))) throw e; }
      }));
    }
    const fuentes = [...res.values()];
    // Leer las páginas (las redes sociales bloquean la lectura: se usa el fragmento indexado)
    const leer = fuentes.filter(f => f.tipo !== 'Red social' && !/\.pdf($|\?)/i.test(f.url)).slice(0, 24);
    for (let i = 0; i < leer.length; i += 6) {
      avance(`Leyendo las publicaciones con detalle (${Math.min(i + 6, leer.length)}/${leer.length})…`);
      await Promise.all(leer.slice(i, i + 6).map(async f => {
        try { const t = await conTiempo(bridge.webTexto(f.url), 14000); f.texto = (t && t.texto || '').slice(0, 60000); f.leida = true; } catch { f.leida = false; }
      }));
    }
    avance('Comprobando fechas y vigencia de cada cupón…');
    const dNorm = (v.destinos || []).filter(Boolean).map(d => norm(d.split(',')[0]).trim());
    const cupones = [], porCod = new Map();
    for (const f of fuentes) {
      if (!f.fechaPub && f.texto) { const p = f.texto.match(RX_PUBLI); if (p) f.fechaPub = parseFecha(p[1]); }
      const textoTodo = f.titulo + '. ' + f.snippet + '\n' + (f.texto || '');
      const delDestino = !dNorm.length || dNorm.some(d => norm(textoTodo).includes(d)) || !!f.item;
      const halls = extraer(f.snippet + ' ' + (f.texto || ''), f.fechaPub);
      for (const h of halls) {
        if (!h.codigo && !h.descuento) continue;
        const c = { ...h, fuente: f.fuente, tipo: f.tipo, url: f.url, titulo: f.titulo, fechaPub: f.fechaPub, item: f.item, delDestino, cat: catDe(h.contexto + ' ' + f.titulo, f.cat) };
        Object.assign(c, estadoDe(c, v));
        if (!delDestino) { c.estado = c.estado === 'caducado' ? 'caducado' : 'dudoso'; c.motivo += ' · la publicación no menciona tu destino'; }
        const k = c.codigo ? c.codigo + '|' + c.cat : null;
        if (k && porCod.has(k)) { const o = porCod.get(k); o.otras = (o.otras || []).concat({ fuente: c.fuente, url: c.url }); if (rango(c.estado) < rango(o.estado)) Object.assign(o, { estado: c.estado, motivo: c.motivo, caduca: c.caduca }); continue; }
        if (k) porCod.set(k, c);
        cupones.push(c);
      }
    }
    cupones.forEach(c => { if (c.otras && c.otras.length && c.estado === 'dudoso' && !c.caduca) { c.estado = 'probable'; c.motivo = 'Aparece en ' + (c.otras.length + 1) + ' fuentes distintas'; } });
    cupones.sort((a, b) => rango(a.estado) - rango(b.estado) || (b.codigo ? 1 : 0) - (a.codigo ? 1 : 0) || String(b.fechaPub || '').localeCompare(String(a.fechaPub || '')));
    return { fecha: new Date().toISOString(), destino: (v.destinos || []).filter(Boolean).join(', '), busquedas: hechas, leidas: leer.filter(f => f.leida).length,
      cupones: cupones.slice(0, 60), fuentes: fuentes.map(({ texto, ...f }) => f).slice(0, 80) };
  }
  const rango = e => ({ vigente: 0, probable: 1, dudoso: 2, caducado: 3 }[e] ?? 4);

  function resumen(r) {
    const n = e => r.cupones.filter(c => c.estado === e).length;
    const conCod = r.cupones.filter(c => c.codigo && (c.estado === 'vigente' || c.estado === 'probable'));
    const porCat = Object.keys(CATS).map(k => [k, r.cupones.filter(c => c.cat === k && c.estado !== 'caducado').length]).filter(x => x[1]);
    const tipos = {}; r.fuentes.forEach(f => { tipos[f.tipo] = (tipos[f.tipo] || 0) + 1; });
    let txt = `He revisado <b>${r.fuentes.length}</b> publicaciones (${Object.entries(tipos).map(([t, c]) => c + ' ' + t.toLowerCase() + (c > 1 && !/s$/.test(t) ? (/[aeiou]$/i.test(t) ? 's' : 'es') : '')).join(', ')}) y he leído a fondo <b>${r.leidas}</b>. `;
    if (!r.cupones.length) txt += 'No he encontrado cupones ni promociones concretas para este destino en el último año. Prueba de nuevo más cerca de las fechas o revisa los enlaces de abajo.';
    else {
      txt += `Encontré <b>${r.cupones.length}</b> cupones o promociones: <b>${n('vigente')}</b> vigentes, <b>${n('probable')}</b> probables, <b>${n('dudoso')}</b> dudosos y <b>${n('caducado')}</b> caducados. `;
      if (porCat.length) txt += 'Por tipo: ' + porCat.map(([k, c]) => CATS[k].replace(/^\S+\s/, '').toLowerCase() + ' (' + c + ')').join(', ') + '. ';
      if (conCod.length) txt += `Lo más prometedor: ${conCod.slice(0, 3).map(c => `<b>${esc(c.codigo)}</b>${c.descuento ? ' (' + esc(c.descuento) + ')' : ''} en ${esc(c.fuente)}`).join('; ')}.`;
      else txt += 'Ningún código tiene fecha reciente o vigente: tómalos como pistas y compruébalos al reservar.';
    }
    return txt;
  }

  function tarjeta(c, i, guardado) {
    const [color, etq, ayuda] = ESTADOS[c.estado] || ESTADOS.dudoso;
    return `<div class="tarjeta cupon ${c.estado}">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><span class="etiqueta ${color}" title="${esc(ayuda)}">${etq}</span><span class="sub" style="font-size:12px">${CATS[c.cat] || ''}</span></div>
      <div class="cupon-cod">${c.codigo ? `<code>${esc(c.codigo)}</code> <button class="btn sec peq" data-act="cupCopiar" data-cod="${esc(c.codigo)}">📋 Copiar</button>` : '<span style="font-weight:700">Promoción sin código</span>'}${c.descuento ? ` <span class="precio" style="font-size:16px">${esc(c.descuento)}</span>` : ''}</div>
      ${c.item ? `<div class="sub">Para: <b>${esc(c.item)}</b></div>` : ''}
      <div class="meta" style="margin:6px 0">“…${esc(c.contexto.slice(0, 300))}…”</div>
      <div class="sub" style="font-size:12px">📅 ${esc(c.motivo)}${c.fechaPub ? ' · publicado ' + Calc.fecha(c.fechaPub) : ''}</div>
      <div class="sub" style="font-size:12px">📰 ${esc(c.tipo)} · ${esc(c.fuente)}${c.otras && c.otras.length ? ' y ' + c.otras.length + ' fuente(s) más' : ''}</div>
      <div class="acciones" style="margin-top:8px"><button class="btn sec peq" data-act="abrir" data-url="${esc(c.url)}" data-titulo="${esc(c.fuente)}">🔗 Ver la fuente</button>
      ${guardado ? `<button class="btn borde peq" data-act="cupQuitar" data-i="${i}">Quitar</button>` : `<button class="btn peq" data-act="cupGuardar" data-i="${i}">📌 Guardar en mi viaje</button>`}</div></div>`;
  }

  function conocidosHtml(v) {
    const cods = Conocidos.codigos(), alo = Conocidos.alojamientos(v);
    return `<div class="panel"><h3 style="margin-top:0">🎬 Pistas de creadores de viajes</h3>
      <div class="sub" style="margin-bottom:8px">Ejemplos que han enseñado creadores en TikTok y similares. Son afirmaciones de terceros: no están comprobadas ni sé si siguen vigentes. La búsqueda de abajo usa estos ejemplos para encontrar más códigos parecidos.</div>
      <div class="tarjetas">${cods.map(c => `<div class="tarjeta cupon dudoso"><div class="cupon-cod"><code>${esc(c.codigo)}</code> <button class="btn sec peq" data-act="cupCopiar" data-cod="${esc(c.codigo)}">📋 Copiar</button> <span class="precio" style="font-size:16px">${esc(c.descuento)}</span></div>
        <div class="sub">En <b>${esc(c.sitio)}</b> · ${esc(c.creador)} · visto ${esc(c.visto)}</div><div class="meta" style="margin:6px 0">${esc(c.nota)}</div>
        <div class="acciones"><button class="btn sec peq" data-act="abrir" data-url="${esc(c.url)}" data-titulo="${esc(c.sitio)}">🔗 Abrir ${esc(c.sitio)}</button></div></div>`).join('')}
      ${alo.map(a => `<div class="tarjeta"><div class="sub" style="font-size:12px">🏨 Alojamiento de un creador · ${esc(a.zona)}</div><div style="font-weight:700;margin:4px 0">${esc(a.nombre)}</div>
        <div class="meta">${esc(a.detalle)}</div><div class="precio" style="font-size:16px;margin:6px 0">≈ ${a.precioNoche} €/noche <span class="sub" style="font-size:12px">(según el creador)</span></div>
        <div class="sub" style="font-size:12px">Reservado en ${esc(a.reservadoEn)} con el código <b>${esc(a.codigo)}</b> · ${esc(a.creador)}</div><div class="meta" style="margin-top:6px">${esc(a.nota)}</div></div>`).join('')}</div></div>`;
  }
  function tab(v) {
    const r = v.cupones, g = v.cuponesGuardados || [];
    const dest = (v.destinos || []).filter(Boolean).join(', ');
    const grupo = (titulo, lista, abierto) => lista.length ? `<details ${abierto ? 'open' : ''} style="margin-top:14px"><summary><h3 style="display:inline">${titulo} (${lista.length})</h3></summary><div class="tarjetas" style="margin-top:10px">${lista.map(c => tarjeta(c, r.cupones.indexOf(c))).join('')}</div></details>` : '';
    return `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div><h3 style="margin:0">🎟️ Cupones y descuentos en ${esc(dest || 'tu destino')}</h3><div class="sub">Busco en foros (Reddit, Forocoches, Los Viajeros, Tripadvisor…), webs de cupones (Chollometro, Groupon, Atrápalo…), blogs, webs oficiales de turismo y publicaciones abiertas de Instagram, Facebook, X y TikTok. Solo publicaciones del último año.</div></div>
      <div class="acciones"><button class="btn" data-act="cupBuscar" ${dest ? '' : 'disabled'}>🔍 ${r ? 'Buscar de nuevo' : 'Buscar cupones'}</button></div></div>
      ${tieneClave() ? `<div class="chips" style="margin-top:8px"><label class="chip"><input type="checkbox" data-act="cupSerp" ${v.cuponesSerp ? 'checked' : ''}>Usar también SerpApi (mejores resultados, pero gasta 8-14 consultas por búsqueda)</label></div>` : ''}
      <div class="sub" style="font-size:12px;margin-top:6px">${usaSerp(v) ? 'Con SerpApi: cada búsqueda gasta entre 8 y 14 consultas de tu cuota.' : 'Búsqueda gratuita con Bing y DuckDuckGo: no gasta consultas de SerpApi. Los resultados pueden ser algo menos completos que con Google.'} Incluye cupones del alojamiento, actividades y restaurantes que ya has elegido en el viaje.</div>
      <div id="cupEstado"></div></div>
      ${conocidosHtml(v)}
      ${g.length ? `<div class="panel"><h3 style="margin-top:0">📌 Cupones guardados en tu viaje (${g.length})</h3><div class="tarjetas">${g.map((c, i) => tarjeta(c, i, true)).join('')}</div></div>` : ''}
      ${r ? `<div class="panel"><h3 style="margin-top:0">Resumen</h3><p style="line-height:1.6">${resumen(r)}</p>
        <div class="sub" style="font-size:12px">Búsqueda del ${new Date(r.fecha).toLocaleString('es-ES')} · ${r.busquedas} consultas · ${esc(r.destino)}</div>
        <div class="aviso" style="margin-top:10px">Ningún buscador puede garantizar que un código siga activo: pruébalo en la web al pagar. Las redes sociales no dejan leer sus páginas, así que de ellas solo veo lo que Google tiene indexado.</div>
        ${grupo('✓ Vigentes', r.cupones.filter(c => c.estado === 'vigente'), true)}
        ${grupo('Probables', r.cupones.filter(c => c.estado === 'probable'), true)}
        ${grupo('Dudosos', r.cupones.filter(c => c.estado === 'dudoso'), !r.cupones.some(c => c.estado === 'vigente' || c.estado === 'probable'))}
        ${grupo('✗ Caducados', r.cupones.filter(c => c.estado === 'caducado'), false)}
        <details style="margin-top:14px"><summary><h3 style="display:inline">Todas las publicaciones revisadas (${r.fuentes.length})</h3></summary>
        <table class="tabla" style="margin-top:10px"><thead><tr><th>Publicación</th><th>Tipo</th><th>Fecha</th><th></th></tr></thead><tbody>${r.fuentes.map(f => `<tr><td><b>${esc(f.titulo)}</b><div class="sub" style="font-size:12px">${esc(f.snippet)}</div></td><td>${esc(f.tipo)}<div class="sub" style="font-size:12px">${esc(f.fuente)}</div></td><td>${f.fechaPub ? Calc.fecha(f.fechaPub) : '—'}</td><td><button class="btn sec peq" data-act="abrir" data-url="${esc(f.url)}" data-titulo="${esc(f.fuente)}">Ver</button></td></tr>`).join('')}</tbody></table></details></div>` : ''}`;
  }

  return { tab, buscar, extraer, parseFecha, estadoDe, consultas };
})();
window.Cupones = Cupones;

ACT.cupBuscar = async el => {
  const v = viaje(); el.disabled = true;
  const st = $('#cupEstado'); const avance = t => { st.innerHTML = `<p><span class="cargando"></span> ${esc(t)}</p>`; };
  try {
    v.cupones = await Cupones.buscar(v, avance); await guardar(); render();
    const n = v.cupones.cupones.filter(c => c.estado === 'vigente' || c.estado === 'probable').length;
    toast(`🎟️ ${v.cupones.cupones.length} cupones encontrados (${n} vigentes o probables)`, 5000);
  } catch (e) { el.disabled = false; st.innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
};
ACT.cupSerp = async el => { viaje().cuponesSerp = !!el.checked; await guardar(); render(); };
ACT.cupCopiar = async el => { await bridge.copy(el.dataset.cod); toast('📋 Código copiado: ' + el.dataset.cod); };
ACT.cupGuardar = async el => {
  const v = viaje(); const c = v.cupones && v.cupones.cupones[+el.dataset.i]; if (!c) return;
  v.cuponesGuardados = (v.cuponesGuardados || []).filter(x => !(x.codigo === c.codigo && x.url === c.url)).concat(c);
  await guardar(); render(); toast('📌 Cupón guardado en tu viaje');
};
ACT.cupQuitar = async el => { const v = viaje(); (v.cuponesGuardados || []).splice(+el.dataset.i, 1); await guardar(); render(); };
