'use strict';
/* global S, ACT, DB, Calc, Tramos, bridge, viaje, guardar, modal, toast, esc, render, ir, autoCodigos, confirmar */
// «Cambios rápidos»: modificar un viaje ya creado sin rehacer el cuestionario.
// Fechas (añadir/quitar días), paradas intermedias con sus noches, vuelos y coche de alquiler.
(() => {
  const masDias = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
  const fmt = d => (d ? Calc.fecha(d) : '—');

  let E = null; // estado del formulario abierto

  function abrir() {
    const v = viaje(); if (!v) return;
    if (Calc.enTramos(v)) return modalTramos(v);
    const ps = Calc.paradas(v);
    const stops = (ps.length ? ps : [{ destino: '', noches: Calc.noches(v) }]).map((p, i) => ({ t: p.destino, n: +p.noches || 0, o: i }));
    E = { id: v.id, ida: v.ida || '', vuelta: v.vuelta || '', stops, nuevoCoche: false, alqIda: v.alquilerIda || '', alqVuelta: v.alquilerVuelta || '', lugar: v.alquilerLugar || 'destino', vehiculo: v.vehiculoTipo || '', iataO: v.iataOrigen || '', iataD: v.iataDestino || '', repartir: stops.length - 1 };
    pintar();
  }

  function modalTramos(v) {
    const m = modal(`<h2>✏️ Cambios rápidos</h2><p>Este viaje está montado <b>por tramos</b> (${(v.tramos || []).map(t => esc(t.de) + ' → ' + esc(t.a)).join(', ')}).</p>
      <p class="sub">Para añadir días, paradas o cambiar vuelos y coche de alquiler, edita los tramos: se abre directamente la pantalla de tramos.</p>
      <div class="acciones" style="justify-content:flex-end;margin-top:16px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">🧩 Editar los tramos</button></div>`);
    m.querySelector('[data-r="0"]').onclick = () => m.remove();
    m.querySelector('[data-r="1"]').onclick = () => { m.remove(); S.borrador = JSON.parse(JSON.stringify(v)); S.borrador.transportes = Calc.trs(S.borrador); ir('editar', { paso: 1 }); };
  }

  // Total de noches según el modelo actual: con varias paradas es la suma; con una sola, la diferencia de fechas
  const total = () => (E.stops.length > 1 ? E.stops.reduce((s, x) => s + (+x.n || 0), 0) : (E.ida && E.vuelta ? Math.max(0, entre(E.ida, E.vuelta)) : (+E.stops[0].n || 0)));
  const vueltaCalc = () => (E.ida ? masDias(E.ida, total()) : E.vuelta);

  function pintar() {
    const v = viaje(); const ant = document.getElementById('erModal'); const sy = ant && ant.querySelector('.modal') ? ant.querySelector('.modal').scrollTop : 0; if (ant) ant.remove();
    const multi = E.stops.length > 1, tot = total(), vuelta = vueltaCalc();
    const usaAv = Calc.usa(v, 'avion'), usaAlq = Calc.usa(v, 'alquiler') || E.nuevoCoche;
    let ini = E.ida; const filas = E.stops.map((s, i) => {
      const a = ini, b = ini && masDias(ini, +s.n || 0); if (ini) ini = b;
      return `<div class="er-fila" style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
        <span style="width:22px;text-align:center;color:var(--ambar)">${i + 1}</span>
        <input type="text" data-er="t" data-i="${i}" data-ac="1" autocomplete="off" value="${esc(s.t)}" placeholder="Ciudad o pueblo" style="flex:3;min-width:170px">
        <span style="display:flex;align-items:center;gap:4px;white-space:nowrap"><button class="btn sec peq" data-er-act="menos" data-i="${i}" title="Quitar una noche">−</button>
          <input type="number" min="0" max="60" data-er="n" data-i="${i}" value="${+s.n || 0}" style="width:64px" title="Noches"><button class="btn sec peq" data-er-act="mas" data-i="${i}" title="Añadir una noche">+</button> noches</span>
        <span class="sub" style="font-size:12px;flex:1;min-width:130px">${a && (+s.n) ? fmt(a) + ' → ' + fmt(b) : a ? 'solo de paso, ' + fmt(a) : ''}</span>
        ${multi ? `<button class="btn sec peq" data-er-act="quitar" data-i="${i}" title="Quitar esta parada">✕</button>` : ''}
        <button class="btn borde peq" data-er-act="despues" data-i="${i}" title="Añadir una parada justo después de esta">➕ parada después</button></div>`;
    }).join('');
    const dist = (v.items || []).filter(i => ['vuelo', 'coche'].includes(i.cat));
    const fuera = i => i.fecha && E.ida && vuelta && (i.fecha < E.ida || i.fecha > vuelta);
    const lista = dist.length ? `<div class="sub" style="margin:10px 0 4px">Lo que ya tienes guardado de vuelos y coche (revisa que cuadre con las fechas nuevas):</div>
      <table class="tabla"><tbody>${dist.map(i => `<tr><td>${Calc.CATS[i.cat] || ''} <b>${esc(i.concepto)}</b> <span class="etiqueta">${esc(Calc.ESTADOS[i.estado] || '')}</span>${i.fecha ? ` <span class="sub">${fmt(i.fecha)}</span>` : ''}${fuera(i) ? ' <span class="etiqueta ambar">⚠️ fuera de las fechas</span>' : ''}</td><td class="num"><button class="btn sec peq" data-er-act="item" data-id="${i.id}">✏️ Editar</button></td></tr>`).join('')}</tbody></table>` : '';
    const html = `<div><h2>✏️ Cambios rápidos del viaje</h2>
      <p class="sub">Cambia solo lo que necesites. Todo lo que ya has elegido y guardado (alojamientos, actividades…) se conserva.</p>
      <h3 style="margin:14px 0 6px">📅 Fechas y días</h3>
      <div class="fila" style="flex-wrap:wrap;gap:10px;align-items:center">
        <label>Ida <input type="date" data-er="ida" value="${E.ida}"></label>
        ${multi ? `<span>Vuelta: <b>${fmt(vuelta)}</b> <span class="sub">(suma de las noches de las paradas)</span></span>` : `<label>Vuelta <input type="date" data-er="vuelta" value="${E.vuelta}"></label>`}
        <b>${tot} noche${tot === 1 ? '' : 's'} (${tot + 1} día${tot === 0 ? '' : 's'})</b></div>
      <div class="acciones" style="margin-top:8px"><button class="btn borde peq" data-er-act="diaMas">➕ Añadir 1 día${multi ? ' a la última parada' : ' al final'}</button><button class="btn borde peq" data-er-act="diaMenos">➖ Quitar 1 día</button></div>
      <h3 style="margin:16px 0 6px">📍 Paradas y destinos intermedios</h3>
      ${filas}
      <div class="ayuda">Usa «− / +» para cambiar las noches de cada parada. Si añades una parada, el viaje se alarga con sus noches; ajusta las de las otras si no quieres alargarlo.</div>
      ${usaAv ? `<h3 style="margin:16px 0 6px">✈️ Vuelos</h3><div class="fila" style="gap:10px;flex-wrap:wrap"><label>Aeropuerto de salida <input type="text" data-er="iataO" value="${esc(E.iataO)}" maxlength="40" placeholder="MAD o Madrid" style="width:150px"></label><label>Aeropuerto de llegada <input type="text" data-er="iataD" value="${esc(E.iataD)}" maxlength="40" placeholder="BCN o Barcelona" style="width:150px"></label></div>
        <div class="ayuda">Si cambias fechas o destino, vuelve a buscar vuelos: se abre la pestaña Vuelos con los datos nuevos al guardar.</div>` : ''}
      <h3 style="margin:16px 0 6px">🚗 Coche de alquiler</h3>
      ${usaAlq ? `<div class="fila" style="gap:10px;flex-wrap:wrap;align-items:center"><label>Recoger en <select data-er="lugar"><option value="origen" ${E.lugar === 'origen' ? 'selected' : ''}>Origen</option><option value="destino" ${E.lugar !== 'origen' ? 'selected' : ''}>Destino</option></select></label>
        <label>Vehículo <select data-er="vehiculo">${['', 'Pequeño', 'Compacto', 'Familiar', 'SUV', 'Monovolumen / 7 plazas', 'Furgoneta', 'Eléctrico'].map(o => `<option ${E.vehiculo === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
        <div class="fila" style="gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px"><label>Lo quiero desde <input type="date" data-er="alqIda" value="${E.alqIda}"></label><label>hasta <input type="date" data-er="alqVuelta" value="${E.alqVuelta}"></label>
          ${E.alqIda && E.alqVuelta ? `<b>${Math.max(1, entre(E.alqIda, E.alqVuelta))} día${entre(E.alqIda, E.alqVuelta) === 1 ? '' : 's'} de alquiler</b>` : '<span class="sub">vacío = todo el viaje</span>'}
          <button class="btn sec peq" data-er-act="alqTodo">Todo el viaje</button></div>
        <div class="ayuda">Así puedes alquilar el coche solo unos días del viaje. La búsqueda y el precio usarán estas fechas.</div>`
      : `<label class="chip"><input type="checkbox" data-er="nuevoCoche"> ➕ Añadir coche de alquiler a este viaje</label>`}
      ${lista}
      <div class="acciones" style="justify-content:space-between;margin-top:20px;flex-wrap:wrap"><button class="btn sec peq" data-er-act="completo">Abrir el cuestionario completo</button>
        <div class="acciones"><button class="btn sec" data-er-act="cerrar">Cancelar</button><button class="btn" data-er-act="guardar">💾 Guardar cambios</button></div></div></div>`;
    const m = modal(html); m.id = 'erModal'; if (sy) m.querySelector('.modal').scrollTop = sy;
    const leer = () => m.querySelectorAll('[data-er]').forEach(e => {
      const k = e.dataset.er, i = +e.dataset.i;
      if (k === 't') E.stops[i].t = e.value; else if (k === 'n') E.stops[i].n = Math.max(0, Math.min(60, +e.value || 0));
      else if (k === 'nuevoCoche') E.nuevoCoche = e.checked; else E[k] = e.value;
    });
    m.addEventListener('change', e => {
      if (!e.target.dataset.er) return; leer();
      if (['ida', 'vuelta', 'n', 'nuevoCoche', 'alqIda', 'alqVuelta'].includes(e.target.dataset.er)) {
        if (e.target.dataset.er === 'vuelta' && E.stops.length === 1) E.stops[0].n = Math.max(0, entre(E.ida, E.vuelta));
        if (e.target.dataset.er === 'ida' && E.stops.length === 1 && E.vuelta) E.stops[0].n = Math.max(0, entre(E.ida, E.vuelta));
        pintar();
      }
    });
    m.addEventListener('click', async e => {
      const b = e.target.closest('[data-er-act]'); if (!b) return; leer();
      const i = +b.dataset.i, a = b.dataset.erAct, one = E.stops.length === 1;
      const cambiaN = d => { const s = E.stops[i]; s.n = Math.max(0, (+s.n || 0) + d); if (one && E.ida) E.vuelta = masDias(E.ida, s.n); pintar(); };
      if (a === 'mas') return cambiaN(1);
      if (a === 'menos') return cambiaN(-1);
      if (a === 'diaMas' || a === 'diaMenos') { const s = E.stops[E.stops.length - 1], d = a === 'diaMas' ? 1 : -1; if ((+s.n || 0) + d < 0) return toast('⚠️ No se pueden quitar más días'); s.n = (+s.n || 0) + d; if (one && E.ida) E.vuelta = masDias(E.ida, s.n); return pintar(); }
      if (a === 'despues') { E.stops.splice(i + 1, 0, { t: '', n: 1, o: null }); if (one) { E.stops[0].n = Math.max(0, entre(E.ida, E.vuelta || E.ida)); } return pintar(); }
      if (a === 'quitar') { const s = E.stops[i]; if (s.o != null && (viaje().items || []).some(x => x.parada === s.o)) { const n = viaje().items.filter(x => x.parada === s.o).length; if (!(await confirmar('Esta parada tiene ' + n + ' opción(es) guardada(s) (alojamiento, actividades…). Si la quitas se borran. ¿Seguro?'))) return; } E.stops.splice(i, 1); if (E.stops.length === 1) E.vuelta = vueltaCalc(); return pintar(); }
      if (a === 'alqTodo') { E.alqIda = ''; E.alqVuelta = ''; return pintar(); }
      if (a === 'item') { m.remove(); return ACT.editItem({ dataset: { id: b.dataset.id } }); }
      if (a === 'completo') { m.remove(); return ACT.editar(); }
      if (a === 'cerrar') return m.remove();
      if (a === 'guardar') return guardarCambios(m);
    });
  }

  async function guardarCambios(m) {
    const v = viaje(); if (!v || E.id !== v.id) return;
    const stops = E.stops.map(s => ({ ...s, t: String(s.t || '').trim() }));
    if (stops.some(s => !s.t)) return toast('⚠️ Hay una parada sin nombre: escribe la ciudad o quítala.');
    if (!E.ida) return toast('⚠️ Indica el día de ida.');
    const multi = stops.length > 1; const tot = multi ? stops.reduce((s, x) => s + (+x.n || 0), 0) : Math.max(0, entre(E.ida, E.vuelta || E.ida));
    if (!multi && E.vuelta && E.vuelta < E.ida) return toast('⚠️ La vuelta no puede ser anterior a la ida.');
    if (E.alqIda && E.alqVuelta && E.alqVuelta < E.alqIda) return toast('⚠️ El coche de alquiler termina antes de empezar.');
    const antes = Calc.paradas(v), antesDest = (v.destinos || []).join('|'), antesVuelta = v.vuelta;
    // Paradas e ítems asociados
    const mapa = new Map(); stops.forEach((s, i) => { if (s.o != null) mapa.set(s.o, i); });
    v.items = (v.items || []).filter(x => x.parada == null || mapa.has(x.parada));
    if (multi && antes.length <= 1) v.items.forEach(x => { if (x.parada == null && x.cat === 'alojamiento') { x.parada = 0; } });
    v.items.forEach(x => { if (x.parada != null) { x.parada = mapa.get(x.parada); x.paradaNombre = stops[x.parada].t; } });
    v.ida = E.ida; v.vuelta = masDias(E.ida, tot);
    v.destinos = stops.map(s => s.t);
    if (multi) { v.rutaTipo = 'varios'; v.nochesParada = stops.map(s => +s.n || 0); } else { v.rutaTipo = 'unico'; delete v.nochesParada; }
    const ps = Calc.paradas(v);
    v.items.forEach(x => { if (x.cat === 'alojamiento' && x.parada != null && ps[x.parada]) { x.nochesParada = ps[x.parada].noches; x.fecha = ps[x.parada].ida || ''; x.fechaFin = ps[x.parada].vuelta || ''; } });
    // Coche de alquiler
    if (E.nuevoCoche) { v.transportes = [...new Set([...Calc.trs(v), 'alquiler'])]; v.transporte = Calc.principalTr(v.transportes); }
    if (Calc.usa(v, 'alquiler')) { v.alquilerLugar = E.lugar; v.vehiculoTipo = E.vehiculo; if (E.alqIda && E.alqVuelta) { v.alquilerIda = E.alqIda; v.alquilerVuelta = E.alqVuelta; } else { delete v.alquilerIda; delete v.alquilerVuelta; } }
    // Vuelos
    if (Calc.usa(v, 'avion')) {
      const primeroCambio = (antes[0] || {}).destino !== stops[0].t;
      v.iataOrigen = E.iataO ? (Tramos.resolverIata(E.iataO) || String(E.iataO).toUpperCase().slice(0, 3)) : '';
      v.iataDestino = E.iataD ? (Tramos.resolverIata(E.iataD) || String(E.iataD).toUpperCase().slice(0, 3)) : '';
      if (primeroCambio && E.iataD === (viaje().iataDestino || '') && E.iataD) v.iataDestino = '';
      if (!v.iataOrigen || !v.iataDestino) { try { toast('✈️ Buscando los aeropuertos más adecuados…'); await autoCodigos(v); } catch (e) { /* se pueden poner a mano */ } }
    }
    if (antesDest !== v.destinos.join('|')) { v.ruta = null; delete v.aeropuertos; }
    await guardar();
    // Resumen de lo que hay de nuevo y atajos para buscar alojamiento y actividades
    const nuevos = ps.map((p, i) => ({ ...p, i, nuevo: !stops[i].o && stops[i].o !== 0, mas: stops[i].o != null && (antes[stops[i].o] || {}).noches < p.noches, antesN: stops[i].o != null ? (antes[stops[i].o] || {}).noches : 0 })).filter(p => p.nuevo || p.mas || (ps.length === 1 && v.vuelta > antesVuelta));
    m.remove(); S.borrador = null; E = null; render();
    if (!nuevos.length) return toast('✅ Cambios guardados');
    const m2 = modal(`<h2>✅ Cambios guardados</h2><p>Estos son los días y paradas nuevos. Pulsa para buscar lo que falta:</p>
      <table class="tabla"><tbody>${nuevos.map(p => `<tr><td><b>${esc(p.destino)}</b>${p.nuevo ? ' <span class="etiqueta naranja">nueva parada</span>' : ' <span class="etiqueta ambar">más días</span>'}<div class="sub" style="font-size:12px">${p.noches ? p.noches + ' noche' + (p.noches > 1 ? 's' : '') + ' · ' + fmt(p.ida) + ' → ' + fmt(p.vuelta) : 'sin pernoctar'}</div></td>
        <td class="num">${p.noches ? `<button class="btn peq" data-go="alojamiento" data-i="${p.i}">🏨 Alojamiento</button>` : ''} <button class="btn borde peq" data-go="actividades" data-i="${p.i}">🎟️ Actividades</button></td></tr>`).join('')}</tbody></table>
      ${Calc.usa(v, 'avion') ? '<p class="sub">✈️ Si cambió algo del viaje, revisa también la pestaña Vuelos.</p>' : ''}
      <div class="acciones" style="justify-content:flex-end;margin-top:14px"><button class="btn sec" data-go="">Cerrar</button></div>`);
    m2.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (!b) return; m2.remove(); if (b.dataset.go) ir('viaje', { viajeId: v.id, tab: b.dataset.go, destSel: +b.dataset.i || 0 }); });
  }

  ACT.cambiosRapidos = abrir;
  window.EditarRapido = { abrir };
})();
