/* Brújula Viajes · Ideas de actividades para viajes temáticos
   Investiga en Google (SerpApi) eventos, noticias, foros, redes sociales, webs de entradas, blogs de todo el mundo y YouTube,
   lee las páginas más prometedoras para sacar precios, y propone ideas con precio (o aproximado), entradas, imágenes y vídeos. */
/* global bridge, ACT, S, viaje, guardar, render, esc, uid, toast, errMsg, Calc, tieneClave, avisoClave, conTiempo, Temas, destActual, tasaEUR */
'use strict';

const Ideas = (() => {
  const FUENTES = { evento: ['📅', 'Evento', 'verde'], entradas: ['🎟️', 'Entradas', 'naranja'], foro: ['💬', 'Foro', 'ambar'], red: ['📱', 'Red social', 'ambar'], noticia: ['📰', 'Noticia', ''], blog: ['✍️', 'Blog o guía', ''], mundo: ['🌍', 'Internacional', ''], video: ['▶️', 'Vídeo', 'naranja'] };
  const host = u => ((u || '').match(/\/\/(?:www\.|m\.)?([^/]+)/) || [])[1] || '';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const enc = encodeURIComponent;
  const TICKETS = /getyourguide|civitatis|tiqets|feverup|atrapalo|ticketmaster|eventbrite|viator|klook|musement|entradas|ticketea|taquilla|dice\.fm|headout|tripadvisor\.[a-z.]+\/Attraction/i;
  const clave = (v, dest) => (v.tematica === 'personalizada' ? 'p:' + norm(v.tematicaTexto) : v.tematica) + '|' + norm(dest);

  function tipoDe(u, def) {
    const h = host(u);
    if (/youtube|youtu\.be|vimeo/.test(h)) return 'video';
    if (/instagram|facebook|tiktok|twitter|x\.com|threads|pinterest/.test(h)) return 'red';
    if (/reddit|forocoches|mediavida|losviajeros|foro|forum|quora|minube/.test(h) || /ShowTopic|\/foro|\/forum/i.test(u)) return 'foro';
    if (TICKETS.test(u)) return 'entradas';
    return def || 'blog';
  }

  // Precios en el texto: "25 €", "€25", "desde 19,90 euros", "$40", "£15" → importe en euros (aprox.)
  const RX_PRECIO = /(?:desde|from|por|precio[s]?:?|entrada[s]?:?|tickets?:?|adultos?:?)?\s*(?:(€|\$|£|EUR|USD|GBP)\s?(\d{1,4}(?:[.,]\d{1,2})?)|(\d{1,4}(?:[.,]\d{1,2})?)\s?(€|euros?|EUR|\$|USD|£|GBP|libras?|d[oó]lares?))/gi;
  async function precioDe(texto) {
    if (!texto) return null;
    RX_PRECIO.lastIndex = 0; let m; const out = [];
    while ((m = RX_PRECIO.exec(texto)) && out.length < 8) {
      const sim = (m[1] || m[4] || '').toLowerCase(), num = +(m[2] || m[3]).replace(',', '.');
      if (!(num > 0) || num > 2000) continue;
      const mon = /€|eur/.test(sim) ? 'EUR' : /\$|usd|dolar|dólar/.test(sim) ? 'USD' : 'GBP';
      const ctx = texto.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10).toLowerCase();
      if (/descuento|ahorra|save|off\b|%|gastos|envío/.test(ctx) && !/entrada|ticket|precio|desde|from/.test(ctx)) continue;
      out.push({ num, mon, txt: m[0].trim() });
    }
    if (!out.length) return null;
    const p = out.sort((a, b) => a.num - b.num)[0];
    let eur = p.num;
    if (p.mon !== 'EUR') { try { eur = Math.round(p.num * (await tasaEUR(p.mon)) * 100) / 100; } catch { eur = null; } }
    return { eur, txt: p.txt.replace(/^(desde|from|por|precio[s]?:?|entrada[s]?:?|tickets?:?|adultos?:?)\s*/i, ''), mon: p.mon, original: p.num };
  }

  function consultas(v, dest) {
    const t = Temas.tema(v);
    const kw = t.kw.split(' ').slice(0, 2).join(' '), kw3 = t.kw.split(' ').slice(0, 3).join(' ');
    const mes = v.ida ? new Date(v.ida + 'T12:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : '';
    return [
      { tipo: 'evento', p: { engine: 'google_events', q: `${t.eventos.split(' ').slice(0, 4).join(' ')} ${dest}`, hl: 'es' } },
      { tipo: 'entradas', p: { engine: 'google', q: `${kw3} ${dest} entradas precio (site:getyourguide.es OR site:civitatis.com OR site:tiqets.com OR site:feverup.com OR site:atrapalo.com OR site:viator.com)`, hl: 'es', num: '10' } },
      { tipo: 'foro', p: { engine: 'google', q: `${kw} ${dest} recomendaciones (site:reddit.com OR site:tripadvisor.es OR site:tripadvisor.com OR site:losviajeros.com OR site:minube.com)`, num: '10' } },
      { tipo: 'red', p: { engine: 'google', q: `${kw} ${dest} experiencia (site:instagram.com OR site:tiktok.com OR site:facebook.com)`, num: '10' } },
      { tipo: 'noticia', p: { engine: 'google', tbm: 'nws', q: `${kw} ${dest}`, hl: 'es', num: '10' } },
      { tipo: 'blog', p: { engine: 'google', q: `planes ${kw3} en ${dest} qué hacer actividades originales ${mes}`, hl: 'es', num: '10' } },
      { tipo: 'mundo', p: { engine: 'google', q: `best ${t.en} ${dest} things to do tickets price`, hl: 'en', gl: 'us', num: '10' } },
      { tipo: 'video', p: { engine: 'youtube', search_query: `${dest} ${kw} experiencia`, hl: 'es', gl: 'es' } }
    ];
  }

  function aIdeas(tipo, j, dest) {
    const out = [];
    if (tipo === 'evento') for (const e of j.events_results || []) {
      const tk = (e.ticket_info || []).find(x => /ticket|entrada/i.test(x.link_type || '') ) || (e.ticket_info || [])[0];
      out.push({ titulo: e.title, tipo: 'evento', url: e.link || (tk && tk.link) || '', img: e.thumbnail || e.image || '', texto: [e.description, (e.date && (e.date.when || e.date.start_date)) || '', (e.address || []).join(', ')].filter(Boolean).join(' · '),
        fechaTxt: e.date && (e.date.when || e.date.start_date) || '', lugar: (e.venue && e.venue.name) || (e.address || [])[0] || '', entradas: tk ? tk.link : '', fuente: tk ? tk.source : host(e.link) });
    }
    else if (tipo === 'video') for (const x of (j.video_results || []).slice(0, 8)) {
      out.push({ titulo: x.title, tipo: 'video', url: x.link, video: x.link, img: x.thumbnail && (x.thumbnail.static || x.thumbnail), texto: (x.description || '').slice(0, 220), fuente: x.channel && x.channel.name ? 'YouTube · ' + x.channel.name : 'YouTube', fechaTxt: x.published_date || '' });
    }
    else for (const x of [...(j.news_results || []), ...(j.organic_results || [])].slice(0, 10)) {
      const u = x.link; if (!u) continue;
      const tp = tipo === 'noticia' ? 'noticia' : tipo === 'mundo' ? (tipoDe(u, 'mundo') === 'blog' ? 'mundo' : tipoDe(u, 'mundo')) : tipoDe(u, tipo);
      out.push({ titulo: x.title, tipo: tp, url: u, img: x.thumbnail || '', texto: [x.snippet, (x.rich_snippet && JSON.stringify(x.rich_snippet).replace(/[{}"[\]]/g, ' ').slice(0, 200)) || ''].filter(Boolean).join(' '), fuente: x.source || host(u), fechaTxt: x.date || '', entradas: TICKETS.test(u) ? u : '' });
    }
    return out.filter(i => i.titulo && !/^(cookies|iniciar sesión|log in)/i.test(i.titulo)).map(i => ({ ...i, id: uid(), dest }));
  }

  async function investigar(v, dest, aviso) {
    const qs = consultas(v, dest);
    aviso(`Buscando en eventos, webs de entradas, foros, redes sociales, noticias, blogs de todo el mundo y YouTube (${qs.length} búsquedas)…`);
    const res = await Promise.all(qs.map(q => conTiempo(bridge.serp(q.p), 30000).then(j => aIdeas(q.tipo, j, dest)).catch(() => [])));
    let ideas = res.flat();
    // Quita duplicados (mismo enlace o mismo título)
    const vistos = new Set(); ideas = ideas.filter(i => { const k = i.url || norm(i.titulo); const k2 = norm(i.titulo).slice(0, 60); if (vistos.has(k) || vistos.has(k2)) return false; vistos.add(k); vistos.add(k2); return true; });
    // Precio a partir del fragmento; si no aparece, se leen las páginas más prometedoras (entradas, eventos, foros, blogs)
    for (const i of ideas) i.precio = await precioDe(i.titulo + ' · ' + i.texto);
    const leer = ideas.filter(i => !i.precio && i.url && !['video', 'red'].includes(i.tipo)).sort((a, b) => ['entradas', 'evento', 'blog', 'foro', 'mundo', 'noticia'].indexOf(a.tipo) - ['entradas', 'evento', 'blog', 'foro', 'mundo', 'noticia'].indexOf(b.tipo)).slice(0, 10);
    if (leer.length) aviso(`Leyendo ${leer.length} páginas para encontrar precios y entradas…`);
    await Promise.all(leer.map(async i => {
      try {
        const t = await conTiempo(bridge.webTexto(i.url), 14000); const txt = (t && t.texto) || '';
        const idx = txt.search(/precio|entrada|ticket|tarifa|desde|from|€|admission|price/i);
        i.precio = await precioDe(idx >= 0 ? txt.slice(Math.max(0, idx - 200), idx + 1500) : txt.slice(0, 4000));
        if (i.precio) i.precio.leido = true;
        if (!i.img && t && t.imagen) i.img = t.imagen;
      } catch { /* página no disponible */ }
    }));
    const orden = { entradas: 0, evento: 1, foro: 2, red: 3, blog: 4, mundo: 5, noticia: 6, video: 7 };
    ideas.sort((a, b) => (b.precio ? 1 : 0) - (a.precio ? 1 : 0) || (orden[a.tipo] ?? 9) - (orden[b.tipo] ?? 9));
    return { ideas: ideas.slice(0, 60), fecha: new Date().toISOString(), busquedas: qs.length };
  }

  // Enlaces de cada idea: entradas, imágenes y vídeos
  const urlEntradas = (i, dest) => i.entradas || `https://www.getyourguide.es/s/?q=${enc(limpio(i.titulo) + ' ' + dest)}`;
  const urlImagenes = (i, dest) => `https://www.google.com/search?tbm=isch&hl=es&q=${enc(limpio(i.titulo) + ' ' + dest)}`;
  const urlVideos = (i, dest) => i.video || `https://www.youtube.com/results?search_query=${enc(limpio(i.titulo) + ' ' + dest)}`;
  const limpio = t => String(t || '').replace(/\s*[|·–-]\s*[^|·–-]{2,40}$/, '').replace(/\s*\(.*?\)\s*/g, ' ').slice(0, 80).trim();

  function tarjeta(v, i, dest, enPlan) {
    const f = FUENTES[i.tipo] || FUENTES.blog;
    const pr = i.precio;
    return `<div class="tarjeta chollo">${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : ''}
      <div style="margin-bottom:4px"><span class="etiqueta ${f[2]}">${f[0]} ${f[1]}</span> <span class="idea-fuente">${esc(i.fuente || '')}${i.fechaTxt ? ' · ' + esc(i.fechaTxt) : ''}</span></div>
      <h3 style="font-size:15px;margin-bottom:4px">${esc(i.titulo)}</h3>
      ${pr ? `<div class="precio">${pr.eur != null ? (pr.mon === 'EUR' ? '' : '≈ ') + Calc.eur(pr.eur) : esc(pr.txt)} <span class="sub" style="font-size:12px;font-weight:400">${pr.mon !== 'EUR' && pr.eur != null ? esc(pr.txt) + ' · ' : ''}${pr.leido ? 'precio leído en la web' : 'precio aproximado'}</span></div>` : '<div class="sub" style="font-size:12px">Precio sin publicar: consúltalo en entradas</div>'}
      <div class="meta">${esc((i.texto || '').slice(0, 220))}${i.lugar ? '<br>📍 ' + esc(i.lugar) : ''}</div>
      <div class="acciones" style="margin-top:10px;flex-wrap:wrap">
        <button class="btn peq" data-act="abrir" data-url="${esc(urlEntradas(i, dest))}" data-titulo="Entradas">🎟️ Entradas</button>
        <button class="btn sec peq" data-act="abrir" data-url="${esc(urlImagenes(i, dest))}" data-titulo="Imágenes">🖼️ Imágenes</button>
        <button class="btn sec peq" data-act="abrir" data-url="${esc(urlVideos(i, dest))}" data-titulo="Vídeos">▶ Vídeos</button>
        ${i.url ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(i.url)}" data-titulo="${esc(i.fuente || 'Fuente')}">Ver fuente</button>` : ''}
        ${enPlan ? '<span class="etiqueta verde">✓ En tu viaje</span>' : `<button class="btn borde peq" data-act="ideaPlan" data-id="${i.id}">➕ Añadir al viaje</button>`}</div></div>`;
  }

  function panel(v) {
    const t = Temas.tema(v); if (!t) return '';
    const dests = (v.destinos || []).filter(Boolean), dest = dests[S.destSel] || dests[0] || '';
    if (!dest) return '';
    const r = (v.ideas || {})[clave(v, dest)];
    const filtro = S.ideasFiltro || 'todas';
    const lst = r ? r.ideas.filter(i => filtro === 'todas' || (filtro === 'precio' ? i.precio : i.tipo === filtro)) : [];
    const enPlan = new Set((v.items || []).map(i => norm(i.concepto)));
    const cuenta = k => r ? r.ideas.filter(i => k === 'precio' ? i.precio : i.tipo === k).length : 0;
    return `<div class="panel" style="border-color:var(--naranja)"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
      <div><h3 style="margin-top:0">🔎 Ideas de actividades investigadas: ${esc(t.emoji + ' ' + t.nombre)} en ${esc(dest)}</h3>
      <div class="sub">La app investiga a fondo en eventos, foros de viajeros, redes sociales, noticias, webs de entradas, blogs de todo el mundo y YouTube, lee las páginas para sacar precios y te propone ideas con precio (o aproximado), entradas, imágenes y vídeos.</div></div>
      <button class="btn" data-act="ideasBuscar">${r ? '⟳ Volver a investigar' : '🔎 Investigar ideas'}</button></div>
      ${tieneClave() ? `<div class="sub" style="font-size:12px;margin-top:6px">Usa unas 8 búsquedas de tu cuota de SerpApi${r ? ' · última investigación: ' + new Date(r.fecha).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}. Los resultados se guardan en el viaje.</div>` : avisoClave('ideas en foros, redes y noticias') + '<div class="sub">Mientras tanto, usa los enlaces de “Lo que cuentan en foros, redes y noticias” de arriba.</div>'}
      <div id="ideasEstado"></div>
      ${r ? `<div class="chips" style="margin:12px 0">${[['todas', 'Todas (' + r.ideas.length + ')'], ['precio', '💶 Con precio (' + cuenta('precio') + ')'], ...Object.entries(FUENTES).map(([k, f]) => [k, f[0] + ' ' + f[1] + ' (' + cuenta(k) + ')'])].filter(([k]) => k === 'todas' || cuenta(k)).map(([k, l]) => `<label class="chip ${filtro === k ? 'on' : ''}" data-act="ideasFiltro" data-k="${k}">${l}</label>`).join('')}</div>
        ${lst.length ? `<div class="tarjetas">${lst.map(i => tarjeta(v, i, dest, enPlan.has(norm(limpio(i.titulo))))).join('')}</div>` : '<p class="sub">No hay ideas con este filtro.</p>'}
        <p class="sub" style="font-size:12px;margin-top:10px">Los precios marcados como “aproximado” salen del texto de la publicación; confírmalos antes de comprar. “➕ Añadir al viaje” la guarda en Actividades con su precio por persona, enlaces de entradas, imágenes y vídeo.</p>` : ''}</div>`;
  }

  ACT.ideasBuscar = async el => {
    const v = viaje(); if (!tieneClave()) return toast('🔑 Añade la clave de SerpApi en Ajustes');
    const dests = (v.destinos || []).filter(Boolean), dest = dests[S.destSel] || dests[0] || '';
    const st = document.getElementById('ideasEstado'); const aviso = t => { if (st) st.innerHTML = `<p><span class="cargando"></span> ${esc(t)}</p>`; };
    el.disabled = true;
    try {
      const r = await investigar(v, dest, aviso);
      if (!r.ideas.length) throw new Error('No se encontraron ideas. Prueba con otro destino o temática.');
      v.ideas = v.ideas || {}; v.ideas[clave(v, dest)] = r; await guardar(); S.ideasFiltro = 'todas'; render();
      toast(`🔎 ${r.ideas.length} ideas encontradas (${r.ideas.filter(i => i.precio).length} con precio)`);
    } catch (e) { el.disabled = false; if (st) st.innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
  };
  ACT.ideasFiltro = el => { S.ideasFiltro = el.dataset.k; render(); };
  ACT.ideaPlan = async el => {
    const v = viaje(); const dests = (v.destinos || []).filter(Boolean), dest = dests[S.destSel] || dests[0] || '';
    const r = (v.ideas || {})[clave(v, dest)]; const i = r && r.ideas.find(x => x.id === el.dataset.id); if (!i) return;
    v.items = v.items || [];
    const p = i.precio && i.precio.eur;
    v.items.push({ id: uid(), cat: 'actividad', estado: 'opcion', modo: 'persona', concepto: limpio(i.titulo), proveedor: i.fuente || 'Viaje temático', url: urlEntradas(i, dest), precio: p || 0, precioPendiente: !p,
      notas: [i.precio ? 'Precio ' + (i.precio.leido ? 'leído en la web' : 'aproximado') + ': ' + i.precio.txt : 'Precio pendiente de consultar', i.fechaTxt ? 'Fecha: ' + i.fechaTxt : '', i.url ? 'Fuente: ' + i.url : '', 'Imágenes: ' + urlImagenes(i, dest), 'Vídeos: ' + urlVideos(i, dest)].filter(Boolean).join(' · ') });
    await guardar(); render(); toast('➕ Añadida a tus actividades' + (p ? ' (' + Calc.eur(p) + ' por persona)' : '. Pon el precio en la pestaña Actividades.'));
  };

  return { panel, _prueba: { precioDe, aIdeas, tipoDe } };
})();
window.Ideas = Ideas;
