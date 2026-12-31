'use strict';
/* global bridge, ACT, S, viaje, guardar, render, esc, toast, confirmar */
// Pestaña «📁 Material»: el viaje puede tener una carpeta del PC con vídeos, capturas y documentos. La app la lee, saca el texto de lo legible,
// detecta de qué temas va, deja anotar qué cuenta cada vídeo, prepara hojas de fotogramas y lo añade a la petición para Claude.
window.Material = (() => {
  const ICO = { video: '🎬', imagen: '🖼️', documento: '📄', hoja: '📊', pdf: '📕', enlace: '🔗', otro: '📎' };
  const TEMAS = [
    ['Alojamiento', /hotel|aloj|pensi[oó]n|apartament|hostal|booking|airbnb|habitaci|quehoteles|amimir|camping|casa rural/i, 'alojamiento'],
    ['Vuelos', /vuelo|easyjet|ryanair|vueling|iberia|avi[oó]n|aeropuert|basilea|skyscanner/i, 'vuelos'],
    ['Coche de alquiler', /alquiler|coche|sixt|hertz|rentalcars|discovercars|gasolina/i, 'coche'],
    ['Entradas y actividades', /entrada|ticket|precio|tarifa|parque|park|atracci|excursi|visita|espect[aá]culo/i, 'actividades'],
    ['Rutas y naturaleza', /selva|ruta|sender|cascada|lago|monta[nñ]a|mirador|naturaleza|cueva/i, 'naturaleza'],
    ['Restaurantes', /restaurante|comer|cena|desayuno|men[uú]|bar |tapas|gastronom/i, 'comida'],
    ['Fechas y calendario', /fecha|calendario|temporada|d[ií]as/i, null],
    ['Presupuesto', /presupuesto|c[aá]lculo|total|€|eur\b/i, null]
  ];
  const R = v => v.material || null;
  const tam = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const incl = (v, a) => !(R(v).excluidos || {})[a.rel];

  function temas(v) {
    const m = R(v); if (!m) return [];
    return TEMAS.map(([n, re]) => { const arch = m.archivos.filter(a => incl(v, a) && (re.test(a.rel) || re.test(m.textos[a.rel] || '') || re.test((m.ocr || {})[a.rel] || '') || re.test((m.notas || {})[a.rel] || ''))); return { n, k: arch.length }; }).filter(t => t.k);
  }

  // Texto que se añade a la petición para Claude
  function txtPeticion(v) {
    const m = R(v); if (!m) return '';
    const act = m.archivos.filter(a => incl(v, a)); if (!act.length) return '';
    const por = {}; act.forEach(a => { (por[a.tipo] = por[a.tipo] || []).push(a); });
    const lin = act.slice(0, 80).map(a => `- ${ICO[a.tipo] || ''} ${a.rel}${(m.notas || {})[a.rel] ? ' → MIS NOTAS: ' + m.notas[a.rel] : ''}`).join('\n');
    const tx = Object.entries(m.textos || {}).filter(([r]) => act.some(a => a.rel === r)).map(([r, t]) => `### Contenido de «${r}»\n${t.slice(0, 2500)}`).join('\n\n');
    const oc = Object.entries(m.ocr || {}).filter(([r, t]) => t && act.some(a => a.rel === r)).map(([r, t]) => `### Texto que sale en pantalla en «${r}» (leído por OCR, puede tener fallos)\n${t.slice(0, 1800)}`).join('\n\n');
    const t = temas(v).map(x => x.n).join(', ');
    return `## MI MATERIAL YA RECOPILADO (carpeta del viaje)
Tengo guardados ${act.length} archivos: ${Object.entries(por).map(([k, l]) => l.length + ' ' + k).join(', ')}.${t ? ' Temas que aparecen: ' + t + '.' : ''}
${lin}
${tx ? '\n' + tx + '\n' : ''}${oc ? '\n' + oc + '\n' : ''}
Cómo usarlo: parte de lo que ya tengo (hoteles, precios, enlaces y fechas de los documentos y de mis notas), compáralo con lo que encuentres y dime si hay algo mejor. Los vídeos y capturas no los puedes ver desde aquí; si hace falta, los pegaré en el chat aparte. Si de mi material se deduce algo que NO te he pedido en las secciones (un sitio, una actividad, un alojamiento concreto), añádelo al final en «## EXTRAS DE MI MATERIAL» con una tabla (Opción | Por qué | Precio total (€) | Enlace).`;
  }

  async function escanear(v, ruta) {
    const r = await bridge.materialEscanear(ruta); if (r.error) { toast('⚠️ ' + r.error, 6000); return false; }
    const ant = R(v) || {};
    v.material = { ruta, fecha: r.fecha, archivos: r.archivos.map(a => ({ rel: a.rel, nombre: a.nombre, tipo: a.tipo, tam: a.tam })), textos: r.textos, cortado: r.cortado, notas: ant.notas || {}, excluidos: ant.excluidos || {}, ocr: ant.ocr || {} };
    await guardar(); return true;
  }

  function tab(v) {
    const m = R(v);
    if (!m) return `<div class="panel"><h3 style="margin-top:0">📁 Material del viaje</h3>
      <div class="sub">¿Tienes guardados vídeos de redes, capturas, hojas de cálculo o documentos sobre este viaje? Dale a la app la carpeta: la lee en tu PC (no sube nada), saca el texto de los documentos y hojas, detecta de qué temas va y lo añade a la petición para Claude, para que busque a partir de lo que ya has reunido.</div>
      <div class="acciones" style="margin-top:12px"><button class="btn" data-act="matElegir">📁 Elegir carpeta</button></div></div>`;
    const cnt = {}; m.archivos.forEach(a => { cnt[a.tipo] = (cnt[a.tipo] || 0) + 1; });
    const grupos = {}; m.archivos.forEach(a => { const d = a.rel.includes('/') ? a.rel.slice(0, a.rel.lastIndexOf('/')) : '(carpeta principal)'; (grupos[d] = grupos[d] || []).push(a); });
    const ts = temas(v);
    const fila = a => `<div class="fila" style="gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--borde,#444)">
      <label style="display:flex;gap:6px;align-items:center;flex:1 1 260px"><input type="checkbox" data-act="matIncl" data-rel="${esc(a.rel)}" ${incl(v, a) ? 'checked' : ''}> ${ICO[a.tipo] || '📎'} <b>${esc(a.nombre)}</b> <span class="sub" style="font-size:12px">${tam(a.tam)}</span></label>
      <input type="text" data-notamat="${esc(a.rel)}" value="${esc((m.notas || {})[a.rel] || '')}" placeholder="${a.tipo === 'video' ? 'Qué cuenta este vídeo (lugares, precios…)' : 'Nota opcional'}" style="flex:2 1 240px">
      <button class="btn sec peq" data-act="matAbrir" data-rel="${esc(a.rel)}">Abrir</button>${a.tipo === 'video' ? `<button class="btn borde peq" data-act="matFotos" data-rel="${esc(a.rel)}" title="Crea una imagen con 9 momentos del vídeo para pegarla en Claude">🎞️ Fotogramas</button>` : ''}
      ${['video', 'imagen'].includes(a.tipo) ? `<button class="btn borde peq" data-act="matOcr" data-rel="${esc(a.rel)}" title="Lee el texto escrito en la imagen o en 8 momentos del vídeo">🔎 Leer texto</button>` : ''}
      ${m.textos[a.rel] ? `<span class="etiqueta verde" title="La app ha leído su texto y lo incluirá en la petición">texto leído</span>` : ''}${(m.ocr || {})[a.rel] ? `<span class="etiqueta verde">texto en pantalla leído</span>` : ''}
      ${(m.ocr || {})[a.rel] ? `<details style="flex:1 1 100%"><summary class="sub" style="cursor:pointer">Ver el texto leído</summary><pre style="white-space:pre-wrap;font-size:12px;margin:6px 0">${esc(m.ocr[a.rel])}</pre></details>` : ''}</div>`;
    return `<div class="panel"><h3 style="margin-top:0">📁 Material del viaje</h3>
      <div class="sub" style="word-break:break-all">${esc(m.ruta)} · ${m.archivos.length} archivos${m.cortado ? ' (hay más; se muestran los primeros 400)' : ''} · leída el ${new Date(m.fecha).toLocaleString('es-ES')}</div>
      <div class="chips" style="margin:8px 0">${Object.entries(cnt).map(([k, n]) => `<span class="etiqueta">${ICO[k]} ${n} ${k}</span>`).join('')}</div>
      <div class="acciones" style="flex-wrap:wrap"><button class="btn sec peq" data-act="matCarpeta">📂 Abrir la carpeta</button><button class="btn sec peq" data-act="matReleer">🔄 Releer</button><button class="btn peq" data-act="matOcrTodos" title="Lee el texto en pantalla de todas las imágenes y vídeos marcados">🔎 Leer texto de imágenes y vídeos</button><button class="btn sec peq" data-act="matElegir">Cambiar carpeta</button><button class="btn sec peq" data-act="matQuitar">Quitar</button></div></div>
      <div class="panel"><h3 style="margin-top:0">💡 Temas detectados</h3>${ts.length ? `<div class="chips">${ts.map(t => `<span class="etiqueta naranja">${esc(t.n)} · ${t.k}</span>`).join('')}</div>` : '<div class="sub">No detecto temas por los nombres y textos. Añade notas a los archivos.</div>'}
      <div class="sub" style="font-size:12px;margin-top:8px">Se deducen de los nombres, de los textos de documentos y hojas y de tus notas. De imágenes y vídeos la app <b>lee el texto escrito en pantalla</b> (botón 🔎 Leer texto); no entiende las imágenes ni la voz: <b>anota</b> qué cuentan, o usa 🎞️ Fotogramas y pega esa imagen en Claude. Todo lo marcado se añade solo a la petición de «🤖 Pedir a Claude».</div>
      <div class="acciones" style="margin-top:10px"><button class="btn" data-act="ccIr">🤖 Ir a «Pedir a Claude»</button></div></div>
      <div class="panel"><h3 style="margin-top:0">Archivos</h3>${Object.entries(grupos).map(([d, l]) => `<div style="margin:10px 0 2px"><b>📁 ${esc(d)}</b></div>${l.map(fila).join('')}`).join('')}</div>`;
  }

  document.addEventListener('focusout', async e => {
    const t = e.target; if (!t || !t.matches || !t.matches('input[data-notamat]')) return;
    const v = viaje(), m = v && R(v); if (!m) return; m.notas = m.notas || {};
    if (t.value.trim()) m.notas[t.dataset.notamat] = t.value.trim(); else delete m.notas[t.dataset.notamat]; await guardar();
  });
  ACT.matElegir = async () => { const r = await bridge.materialElegir(); if (!r) return; const v = viaje(); if (await escanear(v, r)) { render(); toast('📁 Carpeta leída: ' + v.material.archivos.length + ' archivos', 5000); } };
  ACT.matReleer = async () => { const v = viaje(); if (await escanear(v, R(v).ruta)) { render(); toast('🔄 Carpeta releída'); } };
  ACT.matQuitar = async () => { if (!(await confirmar('¿Quitar la carpeta de este viaje? No se borra nada de tu PC.'))) return; delete viaje().material; await guardar(); render(); };
  ACT.matCarpeta = () => bridge.materialAbrir(R(viaje()).ruta, '');
  ACT.matAbrir = async el => { const e = await bridge.materialAbrir(R(viaje()).ruta, el.dataset.rel); if (e) toast('⚠️ ' + e); };
  ACT.matIncl = async el => { const m = R(viaje()); m.excluidos = m.excluidos || {}; if (el.checked) delete m.excluidos[el.dataset.rel]; else m.excluidos[el.dataset.rel] = true; await guardar(); };
  async function ocrUno(rel) {
    const v = viaje(), m = R(v); const r = await bridge.materialOcr(m.ruta, rel);
    if (r.error) { toast('⚠️ ' + r.error, 6000); return false; }
    m.ocr = m.ocr || {}; if (r.texto) m.ocr[rel] = r.texto; else delete m.ocr[rel]; await guardar(); return !!r.texto;
  }
  ACT.matOcr = async el => { toast('🔎 Leyendo el texto… unos segundos', 15000); const ok = await ocrUno(el.dataset.rel); render(); toast(ok ? '🔎 Texto leído y añadido a la petición' : 'No encontré texto legible en ese archivo', 6000); };
  ACT.matOcrTodos = async () => {
    const v = viaje(), m = R(v), l = m.archivos.filter(a => ['video', 'imagen'].includes(a.tipo) && incl(v, a));
    if (!l.length) return toast('No hay imágenes ni vídeos marcados');
    let n = 0; for (let i = 0; i < l.length; i++) { toast('🔎 Leyendo ' + (i + 1) + ' de ' + l.length + ': ' + l[i].nombre, 60000); if (await ocrUno(l[i].rel)) n++; }
    render(); toast('🔎 Hecho: texto leído en ' + n + ' de ' + l.length + ' archivos', 7000);
  };
  ACT.matFotos = async el => {
    toast('🎞️ Preparando fotogramas… puede tardar unos segundos', 8000);
    const r = await bridge.materialFotogramas(R(viaje()).ruta, el.dataset.rel);
    toast(r.error ? '⚠️ ' + r.error : '🎞️ Hecho: se ha abierto su carpeta. Arrastra esa imagen al chat de Claude.', 9000);
  };
  return { tab, txtPeticion, temas };
})();
