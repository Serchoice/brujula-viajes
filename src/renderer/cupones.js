/* Brújula Viajes · Cupones y descuentos del destino
   «Copiar para Claude»: la app prepara la petición completa, Claude busca y verifica, y tú pegas su respuesta en el viaje (sin APIs ni claves). */
/* global bridge, ACT, S, viaje, guardar, render, esc, toast, modal, confirmar, $, Calc, Temas, Conocidos */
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

  // ---------- «Copiar para Claude»: texto completo con tu viaje y lo que ya has elegido; Claude busca y tú pegas la respuesta
  const RES = { alojamiento: 'alojamiento', actividad: 'actividades', comida: 'restaurantes', coche: 'coche de alquiler', tren: 'tren', vuelo: 'vuelos', traslado: 'traslados' };
  function peticion(v) {
    const dests = (v.destinos || []).filter(Boolean), ps = Calc.paradas(v), g = Calc.grupo(v), tema = window.Temas && Temas.tema ? Temas.tema(v) : null;
    const elegidos = Calc.unicos((v.items || []).filter(i => RES[i.cat] && ['elegida', 'reservada', 'opcion'].includes(i.estado)));
    const linea = i => `- ${RES[i.cat]} · ${i.concepto}${i.paradaNombre ? ' (' + i.paradaNombre + ')' : ''} · ${i.estado === 'reservada' ? 'YA RESERVADO' : i.estado === 'elegida' ? 'elegido, por reservar' : 'opción'}${i.proveedor ? ' · en ' + i.proveedor : ''}${+i.precio ? ' · ' + Calc.eur(+i.precio) + ' (' + (Calc.MODOS[i.modo] || '').toLowerCase() + ')' : ''}${i.url ? ' · ' + i.url : ''}`;
    const cods = (window.Conocidos && Conocidos.codigos()) || [], alo = (window.Conocidos && Conocidos.alojamientos(v)) || [];
    return `Necesito que busques en internet cupones, códigos de descuento y promociones REALES y VIGENTES para este viaje, y que me digas cuáles usar y cuánto ahorro. Hoy es ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}.

## Mi viaje
- Nombre: ${v.nombre || '(sin nombre)'}
- Origen: ${v.origen || '—'}
- Destino(s): ${dests.join(' → ') || '—'}
- Fechas: ${v.ida ? Calc.fecha(v.ida) : '—'} → ${v.vuelta ? Calc.fecha(v.vuelta) : '—'} (${Calc.noches(v)} noches)
${ps.length > 1 ? ps.map(p => `  · ${p.destino}: ${p.noches ? p.noches + ' noches (' + Calc.fecha(p.ida) + ' → ' + Calc.fecha(p.vuelta) + ')' : 'solo de paso'}`).join('\n') + '\n' : ''}- Viajamos: ${Calc.txtGrupo(v)}, ${g.habs} habitación(es)
- Transporte: ${Calc.txtTransportes(v)}
- Alojamiento que busco: ${Calc.tiposAloj(v).map(k => Calc.ALOJ[k] || k).join(', ') || 'cualquiera'}${v.precioModo === 'rango' ? ` (${v.precioMin || 0}–${v.precioMax || '∞'} €/noche)` : ''}
${tema ? '- Temática del viaje: ' + tema.nombre + '\n' : ''}${v.presupuestoMax ? '- Presupuesto máximo: ' + v.presupuestoMax + ' €\n' : ''}
## Lo que ya tengo en la app
${elegidos.length ? elegidos.map(linea).join('\n') : '- Todavía nada elegido.'}

## Pistas que ya conozco (no verificadas)
${cods.map(c => `- Código ${c.codigo} en ${c.sitio}: ${c.descuento} (visto en ${c.creador}, ${c.visto})`).join('\n') || '- Ninguna'}
${alo.map(a => `- ${a.nombre}: ${a.zona}, ≈${a.precioNoche} €/noche según el creador`).join('\n')}

## Qué quiero que hagas
1. Busca en la web (webs de cupones como Chollometro, foros como Reddit/Forocoches/Los Viajeros/Tripadvisor, blogs, webs oficiales de turismo, y publicaciones públicas de TikTok, Instagram o YouTube de creadores de viajes) descuentos para: alojamiento (Booking, Quehoteles.com, Airbnb, Trivago, la web oficial de cada alojamiento que tengo elegido), actividades y entradas, restaurantes, coche de alquiler, trenes/vuelos, y tarjetas turísticas o bonos del destino.
2. Mira primero los alojamientos, actividades y servicios que ya tengo elegidos y busca ofertas específicas para ellos.
3. Comprueba la fecha de cada publicación y la caducidad. Descarta lo caducado o de hace más de 12 meses. No inventes códigos: si no encuentras nada fiable en una categoría, dilo.
4. Verifica, si puedes, las pistas que ya conozco.

## Cómo quiero la respuesta
Una tabla con estas columnas: Categoría | Para qué (concreto) | Código o promoción | Descuento | Condiciones | Caduca | Fuente (enlace) | Fiabilidad (alta/media/baja y por qué).
Pon cada código entre comillas invertidas, así: \`CODIGO\`.
Termina con «Lo mejor para mi viaje»: los 5 más útiles ordenados por ahorro estimado en euros con mis fechas y mi grupo, y una frase de cómo usar cada uno.`;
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
  // Muestra la respuesta de Claude: tablas, negritas, enlaces y códigos entre comillas invertidas con botón de copiar
  function md(t) {
    const inline = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, (m, c) => `<code>${c}</code> <button class="btn sec peq" data-act="cupCopiar" data-cod="${c}">📋</button>`)
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, tx, u) => `<a href="#" data-act="abrir" data-url="${u}" data-titulo="Cupón">${tx}</a>`).replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, a, u) => `${a}<a href="#" data-act="abrir" data-url="${u}" data-titulo="Cupón">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}…</a>`);
    const L = String(t || '').split(/\r?\n/), out = []; let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (/^\s*\|/.test(l) && i + 1 < L.length && /^\s*\|[\s:|-]+\|?\s*$/.test(L[i + 1])) {
        const fila = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()); const cab = fila(l); i += 2; const rows = [];
        while (i < L.length && /^\s*\|/.test(L[i])) rows.push(fila(L[i++]));
        out.push(`<div style="overflow:auto"><table class="tabla"><thead><tr>${cab.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td style="vertical-align:top">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
      }
      const h = l.match(/^#{1,4}\s+(.*)/);
      out.push(h ? `<h3 style="margin:14px 0 4px">${inline(h[1])}</h3>` : /^\s*[-*]\s+/.test(l) ? `<div style="margin:3px 0 3px 12px">• ${inline(l.replace(/^\s*[-*]\s+/, ''))}</div>` : l.trim() ? `<p style="margin:6px 0;line-height:1.5">${inline(l)}</p>` : ''); i++;
    }
    return out.join('');
  }

  function conocidosHtml(v) {
    const cods = Conocidos.codigos(), alo = Conocidos.alojamientos(v);
    return `<div class="panel"><h3 style="margin-top:0">🎬 Pistas de creadores de viajes</h3>
      <div class="sub" style="margin-bottom:8px">Ejemplos que han enseñado creadores en TikTok y similares. Son afirmaciones de terceros: no están comprobadas ni sé si siguen vigentes. Se incluyen en el texto que copias para Claude para que las verifique.</div>
      <div class="tarjetas">${cods.map(c => `<div class="tarjeta cupon dudoso"><div class="cupon-cod"><code>${esc(c.codigo)}</code> <button class="btn sec peq" data-act="cupCopiar" data-cod="${esc(c.codigo)}">📋 Copiar</button> <span class="precio" style="font-size:16px">${esc(c.descuento)}</span></div>
        <div class="sub">En <b>${esc(c.sitio)}</b> · ${esc(c.creador)} · visto ${esc(c.visto)}</div><div class="meta" style="margin:6px 0">${esc(c.nota)}</div>
        <div class="acciones"><button class="btn sec peq" data-act="abrir" data-url="${esc(c.url)}" data-titulo="${esc(c.sitio)}">🔗 Abrir ${esc(c.sitio)}</button></div></div>`).join('')}
      ${alo.map(a => `<div class="tarjeta"><div class="sub" style="font-size:12px">🏨 Alojamiento de un creador · ${esc(a.zona)}</div><div style="font-weight:700;margin:4px 0">${esc(a.nombre)}</div>
        <div class="meta">${esc(a.detalle)}</div><div class="precio" style="font-size:16px;margin:6px 0">≈ ${a.precioNoche} €/noche <span class="sub" style="font-size:12px">(según el creador)</span></div>
        <div class="sub" style="font-size:12px">Reservado en ${esc(a.reservadoEn)} con el código <b>${esc(a.codigo)}</b> · ${esc(a.creador)}</div><div class="meta" style="margin-top:6px">${esc(a.nota)}</div></div>`).join('')}</div></div>`;
  }
  function tab(v) {
    const g = v.cuponesGuardados || [], R = v.cuponesClaude, dest = (v.destinos || []).filter(Boolean).join(', ');
    return `<div class="panel"><h3 style="margin-top:0">🎟️ Cupones y descuentos en ${esc(dest || 'tu destino')}</h3>
      <div class="sub">Sin claves ni consultas de pago: la app prepara una petición completa (tu viaje, fechas, grupo, lo que ya has elegido y las pistas de creadores), tú la pegas en Claude, que sí puede navegar y comprobar fechas, y pegas aquí su respuesta para guardarla en el viaje.</div>
      <ol style="line-height:1.8;margin:10px 0 0 18px"><li>Pulsa <b>«Copiar y abrir Claude»</b>.</li><li>Pega (Ctrl+V) en Claude y envía.</li><li>Copia su respuesta y pégala abajo.</li></ol>
      <div class="acciones" style="margin-top:12px;flex-wrap:wrap"><button class="btn" data-act="cupCopiarClaude" data-abrir="1" ${dest ? '' : 'disabled'}>📋 Copiar y abrir Claude</button><button class="btn borde" data-act="cupCopiarClaude" ${dest ? '' : 'disabled'}>📋 Solo copiar para Claude</button><button class="btn sec" data-act="cupVerPeticion">👁 Ver el texto</button></div>
      <div style="margin-top:16px"><label class="titulo">Respuesta de Claude</label><textarea id="cupResp" rows="6" style="width:100%" placeholder="Pega aquí la respuesta de Claude (con su tabla de cupones)…"></textarea>
        <div class="acciones" style="margin-top:8px"><button class="btn" data-act="cupGuardarResp">💾 Guardar en mi viaje</button>${R ? '<button class="btn sec" data-act="cupBorrarResp">Quitar la respuesta guardada</button>' : ''}</div></div></div>
      ${R ? `<div class="panel"><h3 style="margin-top:0">✅ Respuesta de Claude guardada</h3><div class="sub" style="font-size:12px">Guardada el ${new Date(R.fecha).toLocaleString('es-ES')}. Pulsa 📋 junto a un código para copiarlo y pruébalo al pagar: ningún código está garantizado.</div>${md(R.texto)}</div>` : ''}
      ${conocidosHtml(v)}
      ${g.length ? `<div class="panel"><h3 style="margin-top:0">📌 Cupones guardados en tu viaje (${g.length})</h3><div class="tarjetas">${g.map((c, i) => tarjeta(c, i, true)).join('')}</div></div>` : ''}`;
  }

  return { tab, peticion };
})();
window.Cupones = Cupones;

ACT.cupCopiarClaude = async el => {
  await bridge.copy(Cupones.peticion(viaje()));
  if (el.dataset.abrir) { bridge.openExternal('https://claude.ai/new'); toast('📋 Copiado. En Claude pulsa Ctrl+V y envía.', 6000); } else toast('📋 Copiado para Claude. Pégalo en una conversación nueva.', 5000);
};
ACT.cupVerPeticion = () => { const m = modal(`<h2>Texto para Claude</h2><textarea readonly rows="22" style="width:100%;font-size:12px">${esc(Cupones.peticion(viaje()))}</textarea><div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">📋 Copiar</button></div>`);
  m.querySelector('[data-r="0"]').onclick = () => m.remove(); m.querySelector('[data-r="1"]').onclick = async () => { await bridge.copy(Cupones.peticion(viaje())); toast('📋 Copiado'); }; };
ACT.cupGuardarResp = async () => { const t = ($('#cupResp') || {}).value || ''; if (t.trim().length < 20) return toast('⚠️ Pega primero la respuesta de Claude.'); viaje().cuponesClaude = { texto: t, fecha: new Date().toISOString() }; await guardar(); render(); toast('💾 Respuesta guardada en el viaje'); };
ACT.cupBorrarResp = async () => { if (!(await confirmar('¿Quitar la respuesta de Claude guardada?'))) return; delete viaje().cuponesClaude; await guardar(); render(); };
ACT.cupCopiar = async el => { await bridge.copy(el.dataset.cod); toast('📋 Código copiado: ' + el.dataset.cod); };
ACT.cupGuardar = async el => {
  const v = viaje(); const c = v.cupones && v.cupones.cupones[+el.dataset.i]; if (!c) return;
  v.cuponesGuardados = (v.cuponesGuardados || []).filter(x => !(x.codigo === c.codigo && x.url === c.url)).concat(c);
  await guardar(); render(); toast('📌 Cupón guardado en tu viaje');
};
ACT.cupQuitar = async el => { const v = viaje(); (v.cuponesGuardados || []).splice(+el.dataset.i, 1); await guardar(); render(); };
