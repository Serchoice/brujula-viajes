'use strict';
/* global bridge, ACT, S, viaje, guardar, render, esc, uid, toast, confirmar, Calc, ClaudeCopia */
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
  // Apuntes pegados (transcripciones de vídeos, notas de webs…): si Claude ya los resumió, va el resumen; si no, el texto recortado
  function txtApuntes(v) {
    const ap = (v.apuntes || []).filter(a => a.incl !== false); if (!ap.length) return '';
    const res = v.apuntesResumen && v.apuntesResumen.texto;
    const cuerpo = res ? `Resumen que ya hizo Claude de mis apuntes:\n${res.slice(0, 5000).replace(/^#{1,3} /gm, '#### ')}` : ap.map(a => `### ${a.titulo}${a.url ? ' (' + a.url + ')' : ''}\n${a.texto.slice(0, Math.max(800, Math.floor(8000 / ap.length)))}`).join('\n\n');
    return `## MIS APUNTES Y TRANSCRIPCIONES (vídeos y webs que he visto sobre este viaje)
Fuentes: ${ap.map(a => a.titulo).join('; ')}.
${cuerpo}
Cómo usarlo: tómalo como ideas, experiencias y consejos de otros viajeros: lugares que recomiendan, trucos, precios y advertencias. Compruébalo en internet antes de darlo por bueno y, si algún lugar o plan de estos apuntes encaja con mi viaje y no te lo he pedido, añádelo en «## EXTRAS DE MI MATERIAL».`;
  }
  function txtPeticion(v) {
    const ap = txtApuntes(v), car = txtCarpeta(v);
    return [car, ap].filter(Boolean).join('\n\n');
  }
  function txtCarpeta(v) {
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

  // Documento único con todas las transcripciones (con el título de cada vídeo)
  function docTexto(v) {
    const ap = (v.apuntes || []).filter(a => a.incl !== false);
    return `# Transcripciones de vídeos y apuntes — ${v.nombre || 'viaje'}\nViaje a ${(v.destinos || []).filter(Boolean).join(' y ') || 'mi destino'}. ${ap.length} fuentes.\n\n` + ap.map((a, i) => `## ${i + 1}. ${a.titulo}\n${a.url ? 'Enlace: ' + a.url + '\n' : ''}\n${a.texto}`).join('\n\n---\n\n') + '\n';
  }
  function peticionResumen(v) {
    const ap = (v.apuntes || []).filter(a => a.incl !== false);
    return `Te pego apuntes y transcripciones de vídeos y webs que he visto para preparar mi viaje a ${(v.destinos || []).filter(Boolean).join(' y ') || 'mi destino'} (${v.ida ? Calc.fecha(v.ida) + ' → ' + Calc.fecha(v.vuelta) : 'fechas por decidir'}, ${Calc.txtGrupo(v)}).
Resúmelos para planificar el viaje. NO busques en internet: usa solo lo que dicen. Si algo no está claro, dilo. Usa este formato:
## LUGARES A VISITAR
Tabla: Lugar | Qué cuentan | Zona o cerca de | Precio o entrada si lo dicen | Apunte de donde sale
## CONSEJOS Y TRUCOS
Lista corta (aparcamiento, horarios, mejores épocas, qué evitar…)
## DÓNDE COMER Y DORMIR
Tabla: Sitio | Qué cuentan | Zona | Precio | Apunte
## PRECIOS Y DATOS CONCRETOS
Lista con cada dato y su apunte
## ADVERTENCIAS Y DUDAS A COMPROBAR
Lista

DOCUMENTO CON MIS TRANSCRIPCIONES (${ap.length} fuentes, cada una con su título):
${docTexto(v)}`;
  }
  function panelApuntes(v) {
    const ap = v.apuntes || [], rs = v.apuntesResumen;
    return `<div class="panel" style="border-color:var(--naranja)"><h3 style="margin-top:0">📝 Apuntes y transcripciones</h3>
      <div class="sub">Pega aquí lo que saques de vídeos (la transcripción o los subtítulos copiados), webs, foros o mensajes. La app lo guarda en este viaje, <b>le pide a Claude un resumen</b> (lugares, consejos, precios, advertencias) y lo añade a «🤖 Pedir a Claude».</div>
      <div class="form" id="fApunte" style="margin-top:10px"><div class="campo"><label class="titulo">Título (por ejemplo «Vídeo Selva Negra de Fulanita»)</label><input type="text" name="titulo" placeholder="De dónde viene"></div>
      <div class="campo"><label class="titulo">Enlace (opcional)</label><input type="text" name="url" placeholder="https://…"></div>
      <div class="campo" style="grid-column:1/-1"><label class="titulo">Texto pegado</label><textarea name="texto" rows="6" placeholder="Pega aquí la transcripción o el texto…"></textarea></div></div>
      <div class="acciones" style="margin-top:8px"><button class="btn" data-act="apAsistente">➕ Pegar transcripciones una a una</button><button class="btn borde" data-act="apGuardar">💾 Guardar este apunte</button></div>
      ${ap.length ? `<div style="margin-top:14px"><b>Guardados (${ap.length})</b>${ap.map(a => `<div class="fila" style="gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--borde,#444)"><label style="flex:1;display:flex;gap:6px;align-items:center"><input type="checkbox" data-act="apIncl" data-id="${a.id}" ${a.incl !== false ? 'checked' : ''}> <b>${esc(a.titulo)}</b> <span class="sub" style="font-size:12px">${a.texto.length.toLocaleString('es-ES')} caracteres</span></label>${a.url ? `<button class="btn sec peq" data-act="abrir" data-url="${esc(a.url)}" data-titulo="${esc(a.titulo)}">🔗</button>` : ''}<button class="btn sec peq" data-act="apQuitar" data-id="${a.id}">✕</button></div>`).join('')}</div>
      ${v.apuntesDoc ? `<div class="sub" style="margin-top:10px">📄 Documento de transcripciones (${v.apuntesDoc.n} fuentes, ${new Date(v.apuntesDoc.fecha).toLocaleString('es-ES')}) <button class="btn sec peq" data-act="apAbrirDoc">Abrir documento</button></div>` : ''}<div class="acciones" style="margin-top:12px;flex-wrap:wrap"><button class="btn" data-act="apResumen" data-abrir="1">🤖 Pedir resumen a Claude</button><button class="btn borde" data-act="apResumen">Solo copiar la petición</button></div>
      <details style="margin-top:10px" ${rs ? '' : 'open'}><summary style="cursor:pointer"><b>Resumen de Claude</b>${rs ? ' · guardado el ' + new Date(rs.fecha).toLocaleString('es-ES') : ''}</summary>
        <textarea id="apResp" rows="4" style="width:100%;margin-top:8px" placeholder="Pega aquí la respuesta de Claude…"></textarea>
        <div class="acciones" style="margin-top:8px"><button class="btn" data-act="apGuardarResumen">💾 Guardar resumen</button>${rs ? '<button class="btn sec" data-act="apBorrarResumen">Quitar el resumen</button>' : ''}</div></details>
      ${rs ? `<div style="margin-top:10px">${ClaudeCopia.md(rs.texto)}</div>` : ''}` : ''}</div>`;
  }

  function tab(v) {
    const m = R(v);
    if (!m) return panelApuntes(v) +  `<div class="panel"><h3 style="margin-top:0">📁 Material del viaje</h3>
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
    return panelApuntes(v) + `<div class="panel"><h3 style="margin-top:0">📁 Material del viaje</h3>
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
  ACT.apGuardar = async () => {
    const f = document.querySelector('#fApunte'); const g = n => (f.querySelector('[name=' + n + ']').value || '').trim();
    if (g('texto').length < 20) return toast('⚠️ Pega primero el texto del apunte.');
    const v = viaje(); v.apuntes = v.apuntes || []; v.apuntes.push({ id: uid(), titulo: g('titulo') || 'Apunte ' + (v.apuntes.length + 1), url: /^https?:/i.test(g('url')) ? g('url') : '', texto: g('texto'), fecha: new Date().toISOString() });
    await guardar(); render(); toast('📝 Apunte guardado. Ahora puedes pedirle a Claude el resumen.', 6000);
  };
  // Asistente: una transcripción tras otra; «No hay más» monta el documento y lo manda a Claude
  ACT.apAsistente = () => {
    let n = 0; const v0 = viaje();
    const m = modal(`<h2>📝 Transcripciones de vídeos</h2><div class="sub" id="asEstado"></div>
      <div class="campo" style="margin-top:10px"><label class="titulo">Nombre del vídeo</label><input type="text" id="asTitulo" placeholder="Por ejemplo: Vídeo Selva Negra de Fulanita"></div>
      <div class="campo" style="margin-top:8px"><label class="titulo">Transcripción (pega el texto)</label><textarea id="asTexto" rows="10" style="width:100%" placeholder="Pega aquí la transcripción…"></textarea></div>
      <div class="acciones" style="justify-content:space-between;margin-top:14px;flex-wrap:wrap"><button class="btn sec" id="asCerrar">Cerrar sin terminar</button><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn borde" id="asSig">➡️ Guardar y pegar la siguiente</button><button class="btn" id="asFin">✅ No hay más transcripciones</button></span></div>`);
    m.addEventListener('mousedown', e => { if (e.target === m) e.stopImmediatePropagation(); }, true);
    const est = () => { m.querySelector('#asEstado').textContent = 'Guardadas ahora: ' + n + ' · En el viaje: ' + (viaje().apuntes || []).length + '. Pega una transcripción y pulsa «Guardar y pegar la siguiente».'; };
    const guardarUna = async () => {
      const t = m.querySelector('#asTexto').value.trim(), ti = m.querySelector('#asTitulo').value.trim();
      if (!t && !ti) return 'vacio';
      if (t.length < 20) { toast('⚠️ Pega el texto de la transcripción.'); return 'mal'; }
      const v = viaje(); v.apuntes = v.apuntes || []; v.apuntes.push({ id: uid(), titulo: ti || 'Vídeo ' + (v.apuntes.length + 1), url: '', texto: t, fecha: new Date().toISOString() });
      await guardar(); n++; m.querySelector('#asTexto').value = ''; m.querySelector('#asTitulo').value = ''; m.querySelector('#asTitulo').focus(); est(); return 'ok';
    };
    m.querySelector('#asSig').onclick = async () => { const r = await guardarUna(); if (r === 'ok') toast('✅ Guardada. Pega la siguiente.', 3000); else if (r === 'vacio') toast('Pega primero una transcripción.'); };
    m.querySelector('#asCerrar').onclick = () => { m.remove(); render(); };
    m.querySelector('#asFin').onclick = async () => {
      const r = await guardarUna(); if (r === 'mal') return;
      const v = viaje(); if (!(v.apuntes || []).length) return toast('No hay ninguna transcripción guardada.');
      m.remove(); await finalizarApuntes(v);
    };
    est(); setTimeout(() => m.querySelector('#asTitulo').focus(), 50);
  };
  async function finalizarApuntes(v) {
    const ap = (v.apuntes || []).filter(a => a.incl !== false);
    try { const ruta = await bridge.materialGuardarDoc('Transcripciones - ' + (v.nombre || 'viaje'), docTexto(v)); v.apuntesDoc = { ruta, fecha: new Date().toISOString(), n: ap.length }; await guardar(); } catch (e) { /* el documento es opcional */ }
    delete v.apuntesResumen; await guardar(); render();
    toast('📄 Documento hecho con ' + ap.length + ' transcripciones. Abriendo Claude…', 6000);
    await ACT.apResumen({ dataset: { abrir: '1' } });
  }
  ACT.apAbrirDoc = async () => { const e = await bridge.materialAbrirDoc((viaje().apuntesDoc || {}).ruta); if (e) toast('⚠️ ' + e); };
  ACT.apQuitar = async el => { const v = viaje(); v.apuntes = (v.apuntes || []).filter(a => a.id !== el.dataset.id); await guardar(); render(); };
  ACT.apIncl = async el => { const a = (viaje().apuntes || []).find(x => x.id === el.dataset.id); if (a) { a.incl = !!el.checked; await guardar(); } };
  ACT.apResumen = async el => {
    const t = peticionResumen(viaje());
    if (!el.dataset.abrir) { await bridge.copy(t); return toast('📋 Copiado. Pégalo en Claude con Ctrl+V.', 5000); }
    try { const r = await bridge.abrirClaude(t); toast(r.app ? (r.rellena ? '🤖 Claude abierto con la petición: solo pulsa Enviar.' : '🤖 Claude abierto. Petición copiada: pulsa Ctrl+V y envía.') : '🌐 Se abrió la web de Claude. Petición copiada: pulsa Ctrl+V.', 8000); } catch (e) { await bridge.copy(t); toast('📋 Copiado. Abre Claude y pulsa Ctrl+V.', 6000); }
  };
  ACT.apGuardarResumen = async () => {
    const t = ((document.querySelector('#apResp') || {}).value || '').trim(); if (t.length < 30) return toast('⚠️ Pega primero la respuesta de Claude.');
    const v = viaje(); v.apuntesResumen = { texto: t, fecha: new Date().toISOString() }; await guardar(); render(); toast('✅ Resumen guardado: irá en tu petición a Claude', 6000);
  };
  ACT.apBorrarResumen = async () => { delete viaje().apuntesResumen; await guardar(); render(); };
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
  return { tab, txtPeticion, temas, peticionResumen };
})();
