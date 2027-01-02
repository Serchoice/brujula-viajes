// Itinerario detallado (modelo "Escapada a Tragacete"): asistente de preguntas + documento A4 para PDF, Word e impresión
/* global window, document, Calc, Plan, Equipaje, bridge, geocode, guardar, render, toast, modal, confirmar, viaje, ACT, S, uid */
(function () {
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const aMin = t => { const m = /^(\d{1,2})[:.h](\d{2})/.exec(String(t || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const aHora = m => m == null ? '' : String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');
  const redondea = (m, p = 5) => Math.round(m / p) * p;
  const durTxt = m => { m = Math.round(m); const hh = Math.floor(m / 60), mm = m % 60; return hh ? hh + ' h' + (mm ? ' ' + mm + ' min' : '') : mm + ' min'; };
  const eur0 = n => { n = +n || 0; return (Math.abs(n - Math.round(n)) < 0.005 ? Math.round(n).toLocaleString('es-ES') : n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + ' €'; };
  const D = d => new Date(d + 'T12:00:00');
  const diaSem = d => D(d).toLocaleDateString('es-ES', { weekday: 'long' });
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const elegido = i => i.estado === 'elegida' || i.estado === 'reservada';
  const sinEmoji = s => String(s || '').replace(/^[^\p{L}\p{N}(]+/u, '').trim();
  const lineas = t => String(t || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function dias(v) {
    if (!v.ida) return [];
    const out = [], fin = v.vuelta || v.ida;
    for (let d = D(v.ida); d.toISOString().slice(0, 10) <= fin && out.length < 31; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
    return out;
  }
  // "Sábado 5 y domingo 6 de diciembre de 2026" / "Del lunes 28 de diciembre de 2026 al sábado 2 de enero de 2027"
  function fechasLargas(v) {
    const ds = dias(v); if (!ds.length) return '';
    const p = (d, mes, anio) => { const x = D(d); return diaSem(d) + ' ' + x.getDate() + (mes ? ' de ' + MESES[x.getMonth()] : '') + (anio ? ' de ' + x.getFullYear() : ''); };
    const a = D(ds[0]), b = D(ds[ds.length - 1]);
    if (ds.length === 1) return cap(p(ds[0], true, true));
    const mismoMes = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear(), mismoAnio = a.getFullYear() === b.getFullYear();
    if (ds.length === 2) return cap(p(ds[0], !mismoMes, !mismoAnio) + ' y ' + p(ds[1], true, true));
    return 'Del ' + p(ds[0], !mismoMes, !mismoAnio) + ' al ' + p(ds[ds.length - 1], true, true);
  }
  function fechasCortas(v) {
    const ds = dias(v); if (!ds.length) return '';
    const a = D(ds[0]), b = D(ds[ds.length - 1]);
    if (ds.length === 1) return a.getDate() + ' ' + MES3[a.getMonth()] + ' ' + a.getFullYear();
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return a.getDate() + '–' + b.getDate() + ' ' + MES3[a.getMonth()] + ' ' + a.getFullYear();
    return a.getDate() + ' ' + MES3[a.getMonth()] + (a.getFullYear() !== b.getFullYear() ? ' ' + a.getFullYear() : '') + ' – ' + b.getDate() + ' ' + MES3[b.getMonth()] + ' ' + b.getFullYear();
  }

  // ---------- Datos del asistente (con valores habituales para lo que no se responda)
  function nombresDef(v) {
    const g = Calc.grupo(v), out = [];
    for (let i = 0; i < g.adultos; i++) out.push({ nombre: '', nino: false });
    g.edades.forEach(e => out.push({ nombre: '', nino: true, edad: e }));
    return out;
  }
  function datos(v) {
    const it = v.itin || {};
    const viajeros = nombresDef(v).map((x, i) => Object.assign(x, { nombre: ((it.nombres || [])[i] || '').trim() }));
    return Object.assign({ salidaHora: '08:00', vueltaHora: '16:00', checkin: '16:00', checkout: '12:00', desayunoHora: '09:00', comidaHora: '14:00', cenaHora: '21:00', paradas: [], dias: {} }, it, {
      viajeros, salidaLugar: (it.salidaLugar || '').trim() || v.origen || '',
      titulo: (it.titulo || '').trim(), lema: (it.lema || '').trim()
    });
  }
  const destinos = v => (v.destinos || []).filter(Boolean);
  const destinoTxt = v => destinos(v).join(', ') || 'tu destino';
  const tituloDef = v => { const ds = destinos(v); return ['Escapada a', ds.length > 2 ? ds.slice(0, -1).join(', ') + ' y ' + ds[ds.length - 1] : ds.join(' y ') || 'tu destino']; };
  function titulo(v, d) {
    if (d.titulo) { const m = /^(.*?\b(?:a|al|a la|a las|a los|en|por)\b)\s+(.+)$/i.exec(d.titulo); return m ? [m[1], m[2]] : ['', d.titulo]; }
    return tituloDef(v);
  }
  function txtViajeros(v, d) {
    const nom = d.viajeros.map(x => x.nombre ? x.nombre + (x.nino ? ' (' + x.edad + ' años)' : '') : '').filter(Boolean);
    if (nom.length === d.viajeros.length && nom.length) return nom.length > 1 ? nom.slice(0, -1).join(', ') + ' y ' + nom[nom.length - 1] : nom[0];
    return Calc.txtGrupo(v);
  }
  const ninosTxt = d => { const n = d.viajeros.filter(x => x.nino); if (!n.length) return ''; const nm = n.map(x => x.nombre).filter(Boolean); return nm.length === n.length ? (nm.length > 1 ? nm.slice(0, -1).join(', ') + ' y ' + nm[nm.length - 1] : nm[0]) : (n.length > 1 ? 'los niños' : 'el niño o la niña'); };

  // ---------- Elementos del viaje
  const items = (v, cat) => Calc.unicos((v.items || []).filter(i => i.cat === cat));
  const aloj = v => items(v, 'alojamiento').filter(elegido);
  function alojDe(v, dia) {
    const ps = Calc.paradas(v), al = aloj(v);
    if (ps.length > 1) { const p = ps.find(p => p.noches && p.ida <= dia && dia < p.vuelta); if (p) return al.find(a => a.parada === p.i) || null; }
    return al[0] || null;
  }
  const comidaItems = v => items(v, 'comida');
  function parseDur(t, def) {
    if (!t) return def; const s = String(t).toLowerCase(); let m = 0;
    const hh = /(\d+(?:[.,]\d+)?)\s*h/.exec(s), mm = /(\d+)\s*min/.exec(s);
    if (hh) m += parseFloat(hh[1].replace(',', '.')) * 60; if (mm) m += +mm[1];
    return m ? Math.min(m, 8 * 60) : def;
  }
  const tel = i => i && i.telefono ? ' (' + i.telefono + ')' : '';

  // ---------- Propuesta automática de horario a partir de lo elegido
  const TIPOS = { trayecto: 'Trayecto', parada: 'Parada', llegada: 'Llegada', visita: 'Visita', excursion: 'Excursión', actividad: 'Actividad', desayuno: 'Desayuno', comida: 'Comida', cena: 'Cena', hotel: 'Hotel', margen: 'Margen', otro: 'Otro' };
  const COLOR = { trayecto: '#3d6fa3', llegada: '#3d6fa3', parada: '#8b9096', visita: '#2a7f78', excursion: '#4d8a46', actividad: '#2a7f78', desayuno: '#e0782f', comida: '#e0782f', cena: '#e0782f', hotel: '#7a5ca6', margen: '#b39a62', otro: '#8b9096' };
  function textoComida(v, d, dia, m, alt) {
    const sl = slotDe(v, dia, m);
    const nt = d.comidaNotas ? ' ' + (ninosTxt(d) ? 'Recuerda: ' : '') + d.comidaNotas.replace(/\.?$/, '.') : '';
    if (sl.tipo === 'incluido') return { titulo: cap(m) + ' en el alojamiento', texto: 'Incluido en el alojamiento.' };
    if (sl.tipo === 'item') {
      const it = (v.items || []).find(x => x.id === sl.item);
      if (it) {
        const otras = alt.filter(x => x.id !== it.id).slice(0, 2);
        return { titulo: cap(m) + ' en ' + it.concepto, lugar: it, texto: [it.concepto + tel(it) + (it.direccion ? ', ' + it.direccion : '') + '.', it.notas, otras.length ? 'Alternativas: ' + otras.map(x => x.concepto + tel(x)).join(' y ') + '.' : '', it.estado !== 'reservada' ? 'Reserva mesa con antelación.' : 'Mesa reservada.'].filter(Boolean).join(' ') + nt };
      }
    }
    const loc = (alojDe(v, dia) && alojDe(v, dia).localidad) || destinos(v)[0] || '';
    const ideas = alt.slice(0, 3);
    return { titulo: cap(m) + (loc ? ' en ' + loc : ''), texto: (ideas.length ? 'Ideas: ' + ideas.map(x => x.concepto + tel(x)).join(', ') + '.' : 'Aún no has elegido restaurante: mira la pestaña Restaurantes y bares.') + nt };
  }
  function slotDe(v, dia, m) {
    const ds = dias(v), i = ds.indexOf(dia), n = ds.length;
    const s = (v.comidas || {})[dia + '|' + m]; if (s) return s;
    if (n > 1 && i === 0 && m === 'desayuno') return { tipo: 'no' };
    if (n > 1 && i === n - 1 && m === 'cena') return { tipo: 'no' };
    if (m === 'desayuno' && (v.servicios || []).includes('desayuno') && i > 0) return { tipo: 'incluido' };
    return { tipo: m === 'desayuno' && i > 0 && alojDe(v, ds[i - 1]) ? 'libre' : m === 'desayuno' ? 'no' : 'libre' };
  }
  function textoExc(e) {
    return [e.distanciaRuta && e.distanciaRuta + ' km', e.duracion && '≈ ' + e.duracion, e.dificultad && 'dificultad ' + ({ facil: 'baja', baja: 'baja', media: 'media', moderada: 'media', alta: 'alta', dificil: 'alta' }[e.dificultad] || e.dificultad), e.desnivel && 'desnivel ' + e.desnivel].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) + '.'
      + (e.familiar && !/sin datos/.test(e.familiar) ? ' Apta para familias: ' + e.familiar + '.' : '') + (e.kmDesde ? ' A ' + e.kmDesde + ' km del alojamiento (unos ' + e.minDesde + ' min en coche).' : '')
      + (e.acceso && !/sin datos/.test(e.acceso) ? ' Acceso: ' + e.acceso + '.' : '') + (e.notas ? ' ' + e.notas : '');
  }
  function textoAct(i) {
    return [i.direccion, i.telefono && 'Tel. ' + i.telefono, +i.precio ? 'Precio: ' + eur0(Calc.itemTotal(i, viaje() || {})) : '', i.notas, i.estado === 'reservada' ? 'Entradas compradas.' : 'Compra las entradas o confirma horario.'].filter(Boolean).join('. ').replace(/\.\./g, '.');
  }
  // Horas de vuelo/tren elegidos: «08:30 – 11:05», «Ida 08:30 – 11:05 · Vuelta 18:00 – 20:40» o un vuelo suelto con la fecha de vuelta
  const parHora = t => { const m = /(\d{1,2})[:.h](\d{2})\s*[–-]\s*(\d{1,2})[:.h](\d{2})/.exec(String(t || '')); return m ? { sal: +m[1] * 60 + +m[2], lle: +m[3] * 60 + +m[4] } : null; };
  function tramosTr(v, lst) {
    const out = {};
    for (const it of lst) {
      const txt = String(it.hora || ''), i = txt.search(/vuelta/i), a = i >= 0 ? txt.slice(0, i) : txt, b = i >= 0 ? txt.slice(i) : '';
      if (it.fecha && it.fecha === v.vuelta && it.fecha !== v.ida) { const q = parHora(txt); if (q && !out.vuelta) { out.vuelta = q; out.vueltaIt = it; } continue; }
      const q = parHora(a); if (q && !out.ida) { out.ida = q; out.idaIt = it; }
      const w = parHora(b) || (() => { const n = /Vuelta[^\d]*\d{4}-\d{2}-\d{2}\s*(\d{1,2}[:.h]\d{2}\s*[–-]\s*\d{1,2}[:.h]\d{2})/i.exec(it.notas || ''); return n ? parHora(n[1]) : null; })();
      if (w && !out.vuelta) { out.vuelta = w; out.vueltaIt = it; }
    }
    return out;
  }
  function proponer(v) {
    const d = datos(v), ds = dias(v), out = {};
    const k = Calc.kmIdaVuelta(v), tramos = (v.ruta && v.ruta.tramos) || [], ps = Calc.paradas(v);
    const vuelos = items(v, 'vuelo').filter(elegido), trenes = items(v, 'tren').filter(elegido);
    const exc = (v.excursiones || []).slice(), acts = items(v, 'actividad').filter(elegido);
    const altCom = comidaItems(v).sort((a, b) => elegido(b) - elegido(a));
    const sel = v.trasladosSel || {}, tc = (v.trasladosCalc && v.trasladosCalc.tramos) || [];
    const trasl = id => { const t = tc.find(x => x.id === id), s = sel[id]; const o = t && s && t.ops.find(x => x.id === s.op); return o ? { t, o } : null; };
    const sinDia = [];
    const fijos = new Map(ds.map(x => [x, []])), flex = new Map(ds.map(x => [x, []]));
    const add = (dia, e) => { if (fijos.has(dia)) fijos.get(dia).push(Object.assign({ id: uid() }, e)); };
    // Actividades y excursiones: con fecha y hora van fijas; con fecha, flexibles; sin fecha, se reparten
    for (const e of exc) { const ev = { tipo: 'excursion', titulo: e.titulo, texto: textoExc(e), dur: parseDur(e.duracion, 120) + (e.minDesde ? 2 * e.minDesde : 0), ref: 'exc:' + e.id }; if (e.fecha && flex.has(e.fecha)) flex.get(e.fecha).push(ev); else sinDia.push(ev); }
    const diaLleno = new Set();
    for (const a of acts) {
      const fin = a.fechaFin && a.fecha && a.fechaFin > a.fecha ? a.fechaFin : a.fecha, dd = a.fecha ? ds.filter(x => x >= a.fecha && x <= fin) : [];
      const pr = parHora(a.hora), hi = pr ? pr.sal : aMin(a.hora), dur = pr && pr.lle > pr.sal ? pr.lle - pr.sal : dd.length > 1 ? 480 : parseDur(a.duracion, 90);
      if (!dd.length) { sinDia.push({ tipo: 'actividad', titulo: a.concepto, texto: textoAct(a), dur, ref: 'item:' + a.id }); continue; }
      dd.forEach((dia, n) => {
        const ev = { tipo: 'actividad', titulo: a.concepto + (dd.length > 1 ? ` (día ${n + 1} de ${dd.length})` : ''), texto: (pr ? 'Horario: ' + aHora(pr.sal) + ' – ' + aHora(pr.lle) + '. ' : '') + textoAct(a) + (dd.length > 1 ? ' Entrada válida para ' + dd.length + ' días.' : ''), dur, ref: 'item:' + a.id };
        if (dur >= 360) diaLleno.add(dia);
        if (hi != null) add(dia, Object.assign(ev, { ini: hi, fin: hi + dur })); else flex.get(dia).push(ev);
      });
    }
    const lstTr = v.transporte === 'avion' ? vuelos : ['tren', 'ave'].includes(v.transporte) ? trenes : [], tt = tramosTr(v, lstTr);
    const salida = aMin(d.salidaHora) ?? 480, vuelta = aMin(d.vueltaHora) ?? 960;
    const ci = aMin(d.checkin) ?? 960, co = aMin(d.checkout) ?? 720;
    const hDes = aMin(d.desayunoHora) ?? 540, hCom = aMin(d.comidaHora) ?? 840, hCen = aMin(d.cenaHora) ?? 1260;
    const inicioDia = {}, finDia = {}, checkins = {};
    ds.forEach((dia, i) => {
      const primero = i === 0, ultimo = i === ds.length - 1 && ds.length > 1;
      let t0 = hDes + 60, t1 = 20 * 60;
      if (primero) {
        if (v.transporte === 'avion' || ['tren', 'ave'].includes(v.transporte)) {
          const tr = tt.idaIt || lstTr[0], hs = tt.ida ? [null, aHora(tt.ida.sal), aHora(tt.ida.lle)] : null;
          const sal = hs ? aMin(hs[1]) : salida + 150, lle = hs ? aMin(hs[2]) : sal + (v.transporte === 'avion' && window.Vuelo && Vuelo.tiempoVuelo(v) ? Vuelo.tiempoVuelo(v).min : 150);
          const ts = trasl('salida'), antel = v.transporte === 'avion' ? 120 : 30, ida = ts ? Math.round(ts.o.min || 30) : 40;
          add(dia, { tipo: 'trayecto', ini: redondea(sal - antel - ida), titulo: 'Salida de ' + (d.salidaLugar || 'casa') + ' hacia ' + (v.transporte === 'avion' ? 'el aeropuerto' : 'la estación'), texto: (ts ? ts.o.nombre.replace(/^\S+\s(?=\p{L})/u, '') + ', unos ' + durTxt(ts.o.min || 30) + '. ' : '') + 'Conviene llegar ' + (v.transporte === 'avion' ? '2 horas antes del vuelo' : '30 minutos antes del tren') + '.' });
          add(dia, { tipo: 'trayecto', ini: sal, fin: lle, titulo: (tr ? tr.concepto : v.transporte === 'avion' ? 'Vuelo' : 'Tren') + (hs ? '' : ' (hora por confirmar)'), texto: [tr && tr.proveedor, window.Vuelo && v.transporte === 'avion' && Vuelo.textoVuelo(v).replace(/^✈️\s*/, ''), tr && tr.notas].filter(Boolean).join('. ') });
          const tl = trasl('llegada'), mt = tl ? Math.round(tl.o.min || 30) : 40;
          add(dia, { tipo: 'trayecto', ini: lle + 20, fin: lle + 20 + mt, titulo: 'Traslado al alojamiento', texto: 'Llegada aproximada al alojamiento sobre las ' + aHora(redondea(lle + 20 + mt)) + '. ' + (tl ? tl.o.nombre.replace(/^\S+\s(?=\p{L})/u, '') + ': unos ' + durTxt(tl.o.min || 30) + (tl.t.km ? ' (' + tl.t.km.toFixed(1) + ' km)' : '') + '.' : 'Calcula el traslado en la pestaña Traslados.') });
          t0 = lle + 30 + mt;
        } else {
          const minIda = (k && k.minIda) || (tramos[0] && tramos[0].min) || 0, kmIda = k ? Math.round(k.ida) : 0;
          const pars = (d.paradas || []).filter(p => p.que).sort((a, b) => (+a.tras || 0) - (+b.tras || 0)); let extra = 0;
          const via = tramos.length > 1 && ps.length > 1 ? '' : (v.ruta && v.ruta.via ? ' por ' + v.ruta.via : '');
          const lleg = salida + minIda + pars.reduce((q, p) => q + (+p.min || 15), 0);
          add(dia, { tipo: 'trayecto', ini: salida, hasta: lleg, titulo: 'Salida de ' + (d.salidaLugar || 'casa'), texto: (minIda ? `${d.salidaLugar || v.origen} → ${ps[0] ? ps[0].destino : destinoTxt(v)}: ${kmIda} km, unos ${durTxt(minIda)} de viaje${pars.length ? ' más ' + pars.length + ' parada' + (pars.length > 1 ? 's' : '') : ''}${via}.` : 'Calcula la ruta en la pestaña Ruta y gasolina para ver los kilómetros y el tiempo.') + (ninosTxt(d) ? ' Lleva el abrigo y lo de ' + ninosTxt(d) + ' a mano, no en el maletero.' : ' Lleva el abrigo a mano, no en el maletero.') });
          pars.forEach((p, n) => { const t = salida + (+p.tras || 90) + extra; add(dia, { tipo: 'parada', ini: redondea(t), fin: redondea(t) + (+p.min || 15), aprox: true, titulo: p.que + ' (' + (+p.min || 15) + ' min)', etiqueta: 'Parada ' + (n + 1), texto: p.donde ? p.donde : 'A ' + durTxt(+p.tras || 90) + ' de viaje.' }); extra += +p.min || 15; });
          if (minIda) add(dia, { tipo: 'llegada', ini: redondea(lleg), dur: 1, aprox: true, titulo: ps[0] ? ps[0].destino : destinoTxt(v), texto: 'Llegada estimada hacia las ' + aHora(redondea(lleg)) + '. Los horarios son aproximados: dependen del tráfico y de las paradas.' });
          t0 = lleg + 15;
        }
      }
      // Cambio de parada en rutas con varios destinos
      const pi = ps.findIndex(p => p.i > 0 && p.ida === dia);
      if (pi > 0 && !primero) {
        const tr = tramos[pi] || {}, ini = co + 15;
        add(dia, { tipo: 'trayecto', ini, fin: tr.min ? ini + tr.min : null, titulo: ps[pi - 1].destino + ' → ' + ps[pi].destino, texto: tr.km ? Math.round(tr.km) + ' km, unos ' + durTxt(tr.min) + '.' : 'Siguiente parada de la ruta.' });
        t0 = ini + (tr.min || 60) + 15;
      }
      // Desayuno y salida del alojamiento
      const al = alojDe(v, dia), alAnt = i > 0 ? alojDe(v, ds[i - 1]) : null;
      const sd = slotDe(v, dia, 'desayuno');
      if (!primero && sd.tipo !== 'no') { const c = textoComida(v, d, dia, 'desayuno', []); add(dia, { tipo: 'desayuno', ini: hDes, fin: hDes + 45, titulo: c.titulo, texto: c.texto }); }
      if (alAnt && (ultimo || (al && al.id !== alAnt.id) || !al)) {
        const t = Math.min(co, Math.max(hDes + 60, t0 - 15 > hDes ? hDes + 60 : hDes + 60));
        add(dia, { tipo: 'hotel', ini: t, titulo: 'Check-out y equipaje al coche', texto: 'Salida del alojamiento antes de las ' + aHora(co) + ' (confírmalo). Dejando todo cargado, el resto del día es solo disfrutar' + (ultimo ? ' y volver.' : '.') });
        if (!pi || pi <= 0) t0 = Math.max(t0, t + 15);
      }
      // Comida y cena
      for (const [m, hm, dur] of [['comida', hCom, 90], ['cena', hCen, 90]]) {
        const s = slotDe(v, dia, m); if (s.tipo === 'no') continue;
        const c = textoComida(v, d, dia, m, altCom); add(dia, { tipo: m, ini: hm, fin: hm + dur, titulo: c.titulo, texto: c.texto });
      }
      // Entrada al alojamiento
      if (al && (!alAnt || alAnt.id !== al.id) && !ultimo) {
        const c = [al.concepto + (al.localidad ? ' · ' + al.localidad : ''), al.direccion, al.telefono].filter(Boolean).join(' · ');
        checkins[dia] = ({ tipo: 'hotel', ini: ci, titulo: 'Check-in en ' + al.concepto, texto: c + '. Entrada desde las ' + aHora(ci) + ' (confírmalo).' + (ninosTxt(d) ? ' Confirma las camas para ' + ninosTxt(d) + '.' : '') + (al.estado !== 'reservada' ? ' Aún no está reservado.' : ''), dur: 30 });
      }
      // Regreso
      let finVuelta = null;
      if (ultimo) {
        if (v.transporte === 'avion' || ['tren', 'ave'].includes(v.transporte)) {
          if (tt.vuelta) {
            const av = v.transporte === 'avion', antel = av ? 120 : 30, tl = trasl('llegada'), ts = trasl('salida'), mt = tl ? Math.round(tl.o.min || 30) : 40, ini = redondea(tt.vuelta.sal - antel - mt);
            add(dia, { tipo: 'trayecto', corte: true, ini, titulo: 'Salida del alojamiento hacia ' + (av ? 'el aeropuerto' : 'la estación'), texto: (tl ? tl.o.nombre.replace(/^\S+\s(?=\p{L})/u, '') + ', unos ' + durTxt(mt) + '. ' : '') + 'Llegada recomendada ' + (av ? '2 horas antes del vuelo' : '30 minutos antes del tren') + ' (' + aHora(tt.vuelta.sal - antel) + ').' });
            add(dia, { tipo: 'trayecto', ini: tt.vuelta.sal, fin: tt.vuelta.lle, titulo: ((tt.vueltaIt && tt.vueltaIt.concepto) || (av ? 'Vuelo' : 'Tren')) + ' (vuelta)', texto: [tt.vueltaIt && tt.vueltaIt.proveedor, tt.vueltaIt && tt.vueltaIt.notas].filter(Boolean).join('. ') });
            add(dia, { tipo: 'llegada', ini: redondea(tt.vuelta.lle + 30), dur: 1, aprox: true, titulo: 'Llegada a ' + (d.salidaLugar || 'casa'), texto: 'Llegada aproximada' + (ts ? ' tras ' + durTxt(ts.o.min || 30) + ' de traslado' : '') + ' hacia las ' + aHora(redondea(tt.vuelta.lle + 30 + (ts ? Math.round(ts.o.min || 30) : 40))) + '.' });
            finVuelta = ini;
          } else add(dia, { tipo: 'trayecto', ini: vuelta, titulo: 'Hacia ' + (v.transporte === 'avion' ? 'el aeropuerto' : 'la estación') + ' y vuelta a casa', texto: 'Ajusta la hora con la de tu ' + (v.transporte === 'avion' ? 'vuelo' : 'tren') + ' de vuelta (elige el vuelo de vuelta en la pestaña Vuelos para que se rellene solo).' });
        } else {
          const mv = (k && k.minVuelta) || (tramos.length > 1 ? tramos[tramos.length - 1].min : (k && k.minIda) || 0);
          add(dia, { tipo: 'trayecto', ini: vuelta, fin: mv ? redondea(vuelta + mv) : null, titulo: 'Regreso a ' + (d.salidaLugar || v.origen || 'casa'), texto: (mv ? 'Unos ' + (k && k.vuelve ? Math.round(k.vuelta) + ' km, ' : '') + durTxt(mv) + ' de viaje. Llegada a casa hacia las ' + aHora(redondea(vuelta + mv)) + '.' : 'Vuelta a casa.') + ' Si el día se estropea, adelanta la salida y recorta las paradas.' });
        }
        t1 = (finVuelta != null ? finVuelta : vuelta) - 15;
      }
      inicioDia[dia] = t0; finDia[dia] = t1;
    });
    // Lo que no tiene día: a los días con menos planes (sin contar el de llegada si es tarde)
    for (const ev of sinDia) { const libres = ds.filter(x => !diaLleno.has(x)), cand = (libres.length ? libres : ds).slice().sort((a, b) => flex.get(a).length - flex.get(b).length || (finDia[b] - inicioDia[b]) - (finDia[a] - inicioDia[a])); if (cand[0]) flex.get(cand[0]).push(ev); }
    // Coloca lo flexible en los huecos libres del día
    for (const dia of ds) {
      const ocup = fijos.get(dia).map(e => [e.ini, e.fin || e.hasta || e.ini + (e.dur || 30)]).sort((a, b) => a[0] - b[0]);
      let cursor = Math.max(inicioDia[dia], 9 * 60);
      for (const ev of flex.get(dia)) {
        let t = redondea(cursor, 15), dur = ev.dur;
        for (let guard = 0; guard < 40; guard++) {
          const choque = ocup.find(([a, b]) => t < b && t + dur > a);
          if (!choque) break; t = redondea(choque[1] + 15, 15);
        }
        if (t + dur > finDia[dia] + 60) { ev.texto = (ev.texto || '') + ' (Hoy va justo de tiempo: muévelo de día si hace falta.)'; }
        ev.ini = t; ev.fin = redondea(t + dur); delete ev.dur; fijos.get(dia).push(Object.assign({ id: uid() }, ev)); ocup.push([t, t + dur]); ocup.sort((a, b) => a[0] - b[0]); cursor = t + dur + 15;
        const x = (v.itin && v.itin.tiempo && v.itin.tiempo.dias || {})[dia];
        if (x && x.pone && t + dur > x.pone && ['excursion', 'visita'].includes(ev.tipo)) ev.texto += ' Ojo: termina después del atardecer (' + aHora(x.pone) + '); mejor hacerla antes o llevar linterna.';
      }
      // La entrada al alojamiento, en el primer hueco libre a partir de la hora de check-in
      const c = checkins[dia];
      if (c) { let t = c.ini; for (let g = 0; g < 40; g++) { const ch = ocup.find(([a, b]) => t < b && t + 30 > a); if (!ch) break; t = redondea(ch[1] + 10, 15); } c.ini = t; c.dur = 30; fijos.get(dia).push(Object.assign({ id: uid() }, c)); }
    }
    // Huecos grandes = margen de tiempo libre
    for (const dia of ds) {
      const evs = fijos.get(dia).sort((a, b) => a.ini - b.ini);
      const marg = [];
      let ocupado = 0;
      for (let i = 0; i < evs.length - 1; i++) {
        if (evs[i].corte) break;
        ocupado = Math.max(ocupado, evs[i].fin || evs[i].hasta || evs[i].ini + (evs[i].tipo === 'hotel' ? 30 : 15));
        const fin = ocupado, sig = evs[i + 1].ini;
        if (sig - fin >= 90 && fin >= 9 * 60 && sig <= 21 * 60) marg.push({ id: uid(), tipo: 'margen', ini: redondea(fin + 10, 15), fin: redondea(sig - 10, 15), titulo: 'Tiempo libre', texto: 'Paseo por ' + ((alojDe(v, dia) && alojDe(v, dia).localidad) || destinos(v)[0] || 'la zona') + ', descanso o una visita de las ideas de “Qué ver”.' });
      }
      const fin = evs.concat(marg).sort((a, b) => a.ini - b.ini).map(e => { delete e.dur; delete e.hasta; return e; });
      const vis = fin.find(e => ['excursion', 'actividad', 'visita'].includes(e.tipo));
      const i = ds.indexOf(dia), n = ds.length;
      out[dia] = { titulo: n === 1 ? (vis ? vis.titulo : 'Día en ' + destinoTxt(v)) : i === 0 ? 'Llegada' + (vis ? ' y ' + vis.titulo : ' a ' + (Calc.paradas(v)[0] || {}).destino || destinoTxt(v)) : i === n - 1 ? (vis ? vis.titulo + ' y vuelta' : 'Vuelta a casa') : (vis ? vis.titulo : 'Día en ' + ((alojDe(v, dia) && alojDe(v, dia).localidad) || destinoTxt(v))), nota: i === 0 ? 'Los horarios son estimados' : '', eventos: fin.map(e => ({ id: e.id, tipo: e.tipo, ini: aHora(e.ini), fin: e.fin ? aHora(e.fin) : '', aprox: !!e.aprox, titulo: e.titulo, etiqueta: e.etiqueta || '', texto: e.texto || '' })) };
    }
    return out;
  }

  // ---------- El tiempo (Open-Meteo) y horas de sol
  const WMO = c => c === 0 ? 'despejado' : c === 1 ? 'poco nuboso' : c === 2 ? 'nubes y claros' : c === 3 ? 'muy nuboso' : c <= 48 ? 'niebla' : c <= 57 ? 'llovizna' : c <= 67 ? 'lluvia' : c <= 77 ? 'nieve' : c <= 82 ? 'chubascos' : c <= 86 ? 'chubascos de nieve' : 'tormenta';
  function solar(fecha, lat, lon) {
    // Algoritmo NOAA simplificado; devuelve minutos en hora local del equipo
    const d = D(fecha), n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
    const g = 2 * Math.PI / 365 * (n - 1), eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const r = Math.PI / 180, ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec)) - Math.tan(lat * r) * Math.tan(dec)) / r;
    const off = -new Date(fecha + 'T12:00:00').getTimezoneOffset();
    return { sale: 720 - 4 * (lon + ha) - eq + off, pone: 720 - 4 * (lon - ha) - eq + off };
  }
  async function tiempo(v, forzar) {
    const dest = destinos(v)[0]; if (!dest || !v.ida) return null;
    const c = v.itin && v.itin.tiempo;
    if (!forzar && c && c.clave === dest + v.ida + v.vuelta && Date.now() - c.ts < 3 * 3600e3) return c;
    let g; try { g = await geocode(dest, v.ambito === 'internacional' ? null : 'es'); } catch { return c || null; }
    const out = { clave: dest + v.ida + v.vuelta, ts: Date.now(), lugar: dest, lat: g.lat, lon: g.lon, dias: {} };
    const fin = v.vuelta || v.ida, hoyS = new Date().toISOString().slice(0, 10), hasta = (D(v.ida) - D(hoyS)) / 864e5;
    try {
      if (hasta >= -1 && hasta <= 14) {
        const w = await bridge.getJson(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code,sunrise,sunset,wind_speed_10m_max&timezone=auto&start_date=${v.ida}&end_date=${fin}`);
        out.tipo = 'prevision'; out.elev = w.elevation;
        (w.daily.time || []).forEach((t, i) => { out.dias[t] = { max: w.daily.temperature_2m_max[i], min: w.daily.temperature_2m_min[i], prob: w.daily.precipitation_probability_max[i], lluvia: w.daily.precipitation_sum[i], code: w.daily.weather_code[i], viento: w.daily.wind_speed_10m_max[i], sale: aMin((w.daily.sunrise[i] || '').slice(11)), pone: aMin((w.daily.sunset[i] || '').slice(11)), horas: [] }; });
        (w.hourly.time || []).forEach((t, i) => { const dd = out.dias[t.slice(0, 10)]; if (dd) dd.horas.push({ h: +t.slice(11, 13), t: w.hourly.temperature_2m[i], s: w.hourly.apparent_temperature[i], p: w.hourly.precipitation_probability[i], c: w.hourly.weather_code[i], v: w.hourly.wind_speed_10m[i] }); });
      } else if (hasta > 14) {
        const y = s => (+s.slice(0, 4) - 1) + s.slice(4);
        const w = await bridge.getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${g.lat}&longitude=${g.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,sunrise,sunset,wind_speed_10m_max&timezone=auto&start_date=${y(v.ida)}&end_date=${y(fin)}`);
        out.tipo = 'referencia'; out.elev = w.elevation;
        (w.daily.time || []).forEach((t, i) => { const real = (+t.slice(0, 4) + 1) + t.slice(4); out.dias[real] = { max: w.daily.temperature_2m_max[i], min: w.daily.temperature_2m_min[i], lluvia: w.daily.precipitation_sum[i], code: w.daily.weather_code[i], viento: w.daily.wind_speed_10m_max[i], sale: aMin((w.daily.sunrise[i] || '').slice(11)), pone: aMin((w.daily.sunset[i] || '').slice(11)), horas: [] }; });
      }
    } catch (e) { out.error = String(e && e.message || e); }
    for (const dia of dias(v)) if (!out.dias[dia]) { const s = solar(dia, g.lat, g.lon); out.dias[dia] = { sale: s.sale, pone: s.pone, horas: [], sinDatos: true }; }
    v.itin = v.itin || {}; v.itin.tiempo = out;
    return out;
  }
  const r0 = n => n == null || !isFinite(n) ? '—' : Math.round(n);
  function fraseTiempo(v, w) {
    if (!w || !w.tipo) return 'Aún no hay previsión para esas fechas (se publica unos 14 días antes). Vuelve a exportar el itinerario unos días antes de salir y aparecerá aquí.';
    const ds = dias(v).filter(d => w.dias[d] && w.dias[d].max != null);
    if (!ds.length) return 'No se pudo obtener el tiempo.';
    const nom = d => diaSem(d);
    if (w.tipo === 'referencia') {
      const mx = Math.max(...ds.map(d => w.dias[d].max)), mn = Math.min(...ds.map(d => w.dias[d].min)), ll = ds.filter(d => w.dias[d].lluvia > 1).length;
      return `Todavía no hay previsión. Como referencia, esos mismos días del año pasado hubo entre ${r0(mn)} y ${r0(mx)} °C${ll ? ' y llovió ' + ll + ' de ' + ds.length + ' días' : ' y no llovió'}. ${mn <= 0 ? 'Cuenta con heladas por la noche.' : ''}`.trim();
    }
    const score = d => (w.dias[d].prob || 0) - (w.dias[d].max || 0) * 0.5;
    const mejor = ds.slice().sort((a, b) => score(a) - score(b))[0];
    const txt = d => { const x = w.dias[d]; return `${WMO(x.code)}, máxima de ${r0(x.max)} °C y mínima de ${r0(x.min)} °C${x.prob != null ? ', ' + r0(x.prob) + ' % de probabilidad de lluvia' : ''}`; };
    let f = ds.length > 1 ? `El ${nom(mejor)} es el mejor día: ${txt(mejor)}.` : `${cap(nom(mejor))}: ${txt(mejor)}.`;
    const otros = ds.filter(d => d !== mejor).slice(0, 3);
    if (otros.length) f += ' ' + otros.map(d => `El ${nom(d)}: ${txt(d)}.`).join(' ');
    const helada = ds.some(d => w.dias[d].min <= 0);
    if (helada) f += ' Habrá helada de madrugada.';
    return f;
  }
  function consejosTiempo(v, w, plan) {
    const out = [];
    if (!w || !w.tipo) return ['Mira la previsión el día antes de salir (AEMET o Open-Meteo).'];
    for (const dia of dias(v)) {
      const x = w.dias[dia]; if (!x || x.max == null) continue;
      const fuera = ((plan[dia] || {}).eventos || []).filter(e => ['excursion', 'visita', 'actividad'].includes(e.tipo)).map(e => e.titulo);
      const n = cap(diaSem(dia));
      if (x.prob >= 40 && fuera.length) out.push(`${n}: ${r0(x.prob)} % de probabilidad de lluvia. Lleva impermeable y ten a mano el plan B por si hay que cambiar ${fuera.slice(0, 2).join(' o ')}.`);
      else if (x.lluvia > 2 && fuera.length) out.push(`${n}: el año pasado llovió esos días; ten pensado un plan B para ${fuera[0]}.`);
      if (x.min <= 0 && fuera.length) out.push(`${n}: con ${r0(x.min)} °C de madrugada puede haber hielo en zonas de sombra: calzado con buena suela y cuidado en senderos y pasarelas.`);
      if (x.max >= 30) out.push(`${n}: calor (${r0(x.max)} °C). Deja las caminatas para primera hora o la tarde y lleva agua de sobra.`);
      if (x.viento >= 40) out.push(`${n}: viento fuerte (${r0(x.viento)} km/h). Evita miradores expuestos y cornisas.`);
    }
    out.push(Calc.usaCoche(v) ? 'Antes de salir, vuelve a mirar la previsión y el estado de las carreteras (dgt.es).' : 'Antes de salir, vuelve a mirar la previsión.');
    return out;
  }
  function tablaTiempo(dia, x) {
    if (!x || !x.horas || !x.horas.length) return '';
    const P = [['Madrugada (0–7 h)', 0, 7], ['Mañana (7–12 h)', 7, 12], ['Mediodía (12–16 h)', 12, 16], ['Tarde (16–20 h)', 16, 20], ['Noche (20–24 h)', 20, 24]];
    const filas = P.map(([n, a, b]) => {
      const hs = x.horas.filter(o => o.h >= a && o.h < b); if (!hs.length) return '';
      const t = hs.map(o => o.t), s = Math.min(...hs.map(o => o.s)), p = Math.max(...hs.map(o => o.p || 0)), vv = Math.max(...hs.map(o => o.v || 0));
      const cods = hs.map(o => o.c), cod = cods.sort((q, w) => cods.filter(z => z === w).length - cods.filter(z => z === q).length)[0];
      const tr = Math.round(Math.min(...t)) === Math.round(Math.max(...t)) ? r0(t[0]) + ' °C' : r0(Math.min(...t)) + ' a ' + r0(Math.max(...t)) + ' °C';
      return `<tr><td class="b">${n}</td><td>${tr}${s < Math.min(...t) - 2 ? ' (sensación ' + r0(s) + ' °C)' : ''}</td><td>${cap(WMO(cod))}</td><td>${r0(p)} %</td><td>${r0(vv)} km/h</td></tr>`;
    }).join('');
    return `<table class="t"><thead><tr><th>Periodo</th><th>Temperatura</th><th>Cielo</th><th>Lluvia</th><th>Viento</th></tr></thead><tbody>${filas}<tr class="tot"><td>Resumen del día</td><td colspan="4">Mínima ${r0(x.min)} °C, máxima ${r0(x.max)} °C${x.prob != null ? ' · probabilidad de lluvia ' + r0(x.prob) + ' %' : ''}${x.lluvia ? ' · ' + (Math.round(x.lluvia * 10) / 10).toLocaleString('es-ES') + ' mm' : ''}</td></tr></tbody></table>`;
  }

  // ---------- Sugerencias
  function retosDef(v) {
    const ds = dias(v), mes = ds.length ? D(ds[0]).getMonth() : 0, nat = (v.excursiones || []).length > 0, out = [];
    if (['terror', 'misterio'].includes(v.tematica)) out.push('Una gárgola o una cara de piedra', 'Una puerta antigua con aldaba', 'Un símbolo misterioso en una pared', 'Una calle con nombre de leyenda', 'La foto con la cara más asustada');
    if (nat) out.push('Musgo en una roca', 'Una huella de animal', 'Una hoja o una piña del suelo', 'Una cascada pequeña y una grande', 'El mejor reflejo en el agua', 'Un pájaro (¿sabes cuál es?)');
    if (mes === 11 || mes <= 1) out.push('Hielo o escarcha', 'Una foto con tu propio vaho en el aire');
    if (mes >= 5 && mes <= 8) out.push('Una mariposa', 'Una lagartija tomando el sol');
    out.push('Una estatua o una fuente curiosa', 'Un escudo en una fachada', 'Un dulce típico del lugar', 'Una placa con una fecha muy antigua');
    return [...new Set(out)].slice(0, 8);
  }
  function planBDef(v) {
    const ideas = [];
    items(v, 'actividad').filter(i => !elegido(i)).slice(0, 2).forEach(i => ideas.push(i.concepto + (i.direccion ? ' (' + i.direccion + ')' : '')));
    Object.values(v.ideas || {}).flat().filter(x => x && x.titulo).slice(0, 2).forEach(x => ideas.push(x.titulo));
    ideas.push('Visita cubierta en ' + (destinos(v)[0] || 'el destino') + ': museo, iglesia o centro de interpretación');
    return ideas.join('\n');
  }
  function comprobaciones(v, d) {
    const out = [], ninos = ninosTxt(d);
    for (const a of aloj(v)) out.push(a.estado === 'reservada' ? `Confirmar con ${a.concepto}${tel(a)}: precio final (${eur0(Calc.itemTotal(a, v))}), hora de entrada y salida${ninos ? ' y camas para ' + ninos : ''}` : `Reservar ${a.concepto}${tel(a)}`);
    const vistos = new Set();
    for (const dia of dias(v)) for (const m of ['comida', 'cena']) { const s = slotDe(v, dia, m); if (s.tipo !== 'item') continue; const it = (v.items || []).find(x => x.id === s.item); if (it && it.estado !== 'reservada') out.push(`Reservar la ${m} del ${diaSem(dia)} en ${it.concepto}${tel(it)}`); if (it) vistos.add(it.id); }
    if (ninos && comidaItems(v).length) out.push('Pedir menú infantil para ' + ninos + ' al reservar');
    items(v, 'actividad').filter(i => elegido(i) && i.estado !== 'reservada').forEach(i => out.push('Comprar entradas o confirmar horario de ' + i.concepto));
    items(v, 'vuelo').filter(elegido).forEach(i => out.push((i.estado === 'reservada' ? 'Hacer el check-in online del vuelo ' : 'Reservar el vuelo ') + i.concepto));
    items(v, 'tren').filter(elegido).forEach(i => out.push((i.estado === 'reservada' ? 'Descargar los billetes de ' : 'Comprar los billetes de ') + i.concepto));
    items(v, 'coche').filter(elegido).forEach(i => out.push((i.estado === 'reservada' ? 'Recoger el coche de ' : 'Reservar el coche de ') + i.concepto + ': carné de conducir y tarjeta de crédito del conductor'));
    out.push(Calc.usaCoche(v) ? 'Mirar la previsión y el estado de carreteras (dgt.es) antes de salir' : 'Mirar la previsión antes de salir');
    return out.concat(lineas(d.comprobExtra));
  }
  function telefonos(v, d) {
    const out = [['Emergencias', '112']];
    if (v.ambito !== 'internacional') out.push(['Guardia Civil', '062'], ['Información de tráfico (DGT)', '011']);
    const its = Calc.unicos((v.items || []).filter(i => i.telefono && (elegido(i) || i.cat === 'comida'))).sort((a, b) => elegido(b) - elegido(a)).slice(0, 12);
    its.forEach(i => out.push([i.concepto + (i.localidad ? ' · ' + i.localidad : ''), i.telefono]));
    lineas(d.telefonosExtra).forEach(l => { const m = /^(.*?)[:\-–]\s*([+\d][\d\s]{5,})$/.exec(l); out.push(m ? [m[1].trim(), m[2].trim()] : [l, '']); });
    return out;
  }
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

  // ---------- Documento
  const CSS = `@page{size:A4;margin:0 0 13mm 0}
*{box-sizing:border-box}html,body{margin:0;background:#faf6ef;color:#2d3436;font-family:"Segoe UI",Lato,Calibri,Arial,sans-serif;font-size:10.2pt;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pag{padding:15mm 15mm 6mm;break-before:page;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.pag:first-of-type{break-before:auto}
.serif,h1,h2,h3{font-family:Georgia,"Times New Roman",serif;color:#1f3d3f;font-weight:normal}
.etq{font-size:8pt;letter-spacing:.22em;text-transform:uppercase;color:#e0782f;font-weight:700;margin:0 0 4px}
h2{font-size:23pt;margin:0 0 6px}h3{font-size:13.5pt;margin:16px 0 6px}
.intro{color:#59605f;margin:0 0 14px}
.portada{height:283mm;background:#1d3b3e;color:#f5efe4;position:relative;overflow:hidden;padding:30mm 18mm 0;break-after:page}
.portada svg{position:absolute;left:0;bottom:0;width:100%}
.portada .etq{color:#f2a05a;font-size:9pt}
.portada h1{color:#f5efe4;font-size:38pt;line-height:1.08;margin:18px 0 12px}.portada h1 em{color:#f2884a;font-style:italic;display:block}
.portada .sub{font-size:12pt;color:#d9d0c1;max-width:150mm}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px;max-width:175mm}.pill{border:1px solid rgba(245,239,228,.45);border-radius:20px;padding:5px 13px;font-size:9.5pt;color:#f5efe4;background:rgba(255,255,255,.06)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.dato{background:#fff;border:1px solid #e8dfcf;border-radius:8px;padding:10px 13px;break-inside:avoid}.dato .etq{color:#8a8f87;letter-spacing:.16em}.dato .g{font-family:Georgia,serif;font-size:15pt;color:#1f3d3f;margin:2px 0 3px}.dato p{margin:0;font-size:9.2pt;color:#59605f}
.nota{border-left:4px solid #e0782f;background:#fff4ea;border-radius:0 8px 8px 0;padding:9px 14px;margin:12px 0;break-inside:avoid}.nota.verde{border-color:#4d8a46;background:#eef5ea}.nota.azul{border-color:#3d6fa3;background:#ecf2f8}
.nota b.t{display:block;font-family:Georgia,serif;font-weight:normal;font-size:12pt;color:#1f3d3f;margin-bottom:3px}.nota ul{margin:3px 0 0 16px;padding:0}.nota p{margin:2px 0}
.agenda{display:grid;grid-template-columns:repeat(auto-fill,minmax(80mm,1fr));gap:4px 18px;margin-top:12px}.agenda .dia{break-inside:avoid}.agenda h4{font-family:Georgia,serif;font-weight:normal;font-size:12pt;color:#1f3d3f;border-bottom:1px solid #e0d6c4;margin:6px 0 4px;padding-bottom:2px}
.agenda .l{display:flex;gap:8px;font-size:9.2pt;padding:1px 0}.agenda .l .h{min-width:46px;color:#e0782f;font-weight:600}
table.t{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:9.2pt;background:#fff}table.t th{text-align:left;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:#8a8f87;border-bottom:1.5px solid #d9cdb8;padding:6px 8px}
table.t td{border-bottom:1px solid #eee5d6;padding:6px 8px;vertical-align:top}table.t td.b{font-weight:600;color:#1f3d3f}table.t tr{break-inside:avoid}table.t tr.tot td{font-weight:700;background:#f3ecdf}table.t td.num{text-align:right;white-space:nowrap}
.cab{display:flex;align-items:center;gap:16px;background:#1f3d3f;color:#f5efe4;border-radius:10px;padding:12px 18px;margin-bottom:12px;break-inside:avoid}.cab .n{font-family:Georgia,serif;font-size:34pt;line-height:1;color:#f2884a}.cab .tt{font-family:Georgia,serif;font-size:16pt}.cab .s{font-size:9pt;color:#d9d0c1;margin-top:2px}
.ev{display:grid;grid-template-columns:30mm 1fr;gap:0 12px;padding:7px 0;border-bottom:1px solid #ece3d3;break-inside:avoid}.ev .hr{text-align:right;font-weight:600;color:#1f3d3f;font-size:9.6pt;padding-top:1px}
.ev .cu{border-left:4px solid #999;padding-left:12px}.ev .tp{font-size:7.3pt;letter-spacing:.18em;text-transform:uppercase;font-weight:700}.ev .ti{font-family:Georgia,serif;font-size:12pt;color:#1f3d3f;margin:1px 0 2px}.ev .tx{font-size:9.2pt;color:#4a504f}
.lugares{display:grid;grid-template-columns:1fr 1fr;gap:10px}.lugar{background:#fff;border-radius:8px;border:1px solid #e8dfcf;border-top:5px solid #2a7f78;padding:10px 13px;break-inside:avoid}.lugar h4{margin:0;font-family:Georgia,serif;font-weight:normal;font-size:12.5pt;color:#1f3d3f}.lugar .m{font-size:8.3pt;color:#e0782f;font-weight:600;margin:2px 0 6px}.lugar p{margin:0;font-size:9.1pt;color:#4a504f}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.check{list-style:none;padding:0;margin:4px 0}.check li{padding:2.5px 0 2.5px 24px;position:relative;font-size:9.6pt;break-inside:avoid}.check li:before{content:"";position:absolute;left:0;top:4px;width:12px;height:12px;border:1.5px solid #1f3d3f;border-radius:3px;background:#fff}
.peq{font-size:8.4pt;color:#7b817f}a{color:#2a6f8f;text-decoration:none}
@media screen{body{background:#e9e3d8}.pag,.portada{background:#faf6ef;width:210mm;margin:0 auto 8mm;box-shadow:0 2px 10px rgba(0,0,0,.15)}.portada{background:#1d3b3e}}`;
  function portadaSvg() {
    let st = ''; let s = 7;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    for (let i = 0; i < 70; i++) st += `<circle cx="${(rnd() * 210).toFixed(1)}" cy="${(rnd() * 150).toFixed(1)}" r="${(rnd() * 0.5 + 0.15).toFixed(2)}" fill="#f5efe4" opacity="${(rnd() * 0.6 + 0.3).toFixed(2)}"/>`;
    return `<svg viewBox="0 0 210 297" preserveAspectRatio="xMidYMax slice" style="height:100%;top:0">${st}<circle cx="168" cy="62" r="11" fill="#f2e6cf" opacity=".9"/><circle cx="172" cy="59" r="10" fill="#1d3b3e"/>
      <path d="M0 230 L28 196 L45 210 L74 168 L98 200 L120 182 L150 214 L178 176 L210 206 L210 297 L0 297Z" fill="#284b4d"/>
      <path d="M0 250 L35 222 L60 238 L92 206 L118 236 L146 218 L172 240 L198 222 L210 230 L210 297 L0 297Z" fill="#31595a"/>
      <path d="M0 268 L40 248 L80 262 L118 244 L160 264 L210 250 L210 297 L0 297Z" fill="#e0782f" opacity=".85"/></svg>`;
  }
  function documento(v, w) {
    const d = datos(v), ds = dias(v), plan = Object.keys(d.dias || {}).length ? d.dias : proponer(v), b = Calc.presupuesto(v), al = aloj(v), [t1, t2] = titulo(v, d);
    const titCorto = (t1 + ' ' + t2).trim(), ninos = ninosTxt(d);
    const k = Calc.kmIdaVuelta(v), nn = Calc.noches(v);
    // Portada
    const pills = [txtViajeros(v, d), al[0] && al[0].concepto + (al[0].localidad ? ' · ' + al[0].localidad : ''), (v.transporte === 'avion' ? 'Vuelo ' : 'Salida ') + (d.salidaHora || '') + (d.salidaLugar ? ' desde ' + d.salidaLugar : ''), al[0] && +al[0].precio ? 'Alojamiento ' + eur0(Calc.itemTotal(al[0], v)) : '', 'Total estimado ' + eur0(b.total)].filter(Boolean);
    let html = `<div class="portada">${portadaSvg()}<div style="position:relative"><p class="etq">Itinerario del viaje</p><h1>${h(t1)}<em>${h(t2)}</em></h1><div class="sub">${h(destinos(v).join(' · '))}${ds.length ? ' · ' + h(fechasLargas(v)) : ''}</div>${d.lema ? `<div class="sub" style="margin-top:8px;font-style:italic">${h(d.lema)}</div>` : ''}<div class="pills">${pills.map(p => `<span class="pill">${h(p)}</span>`).join('')}</div></div></div>`;
    // Resumen
    const agendaDia = dia => ((plan[dia] || {}).eventos || []).filter(e => e.tipo !== 'margen' || true).map(e => `<div class="l"><span class="h">${e.aprox ? '≈ ' : ''}${h(e.ini)}</span><span>${h(e.titulo)}</span></div>`).join('');
    const viajeTxt = v.transporte === 'avion' ? (window.Vuelo && Vuelo.tiempoVuelo(v) ? Math.round(Vuelo.tiempoVuelo(v).km) + ' km en avión' : 'En avión') : k ? (k.vuelve ? Math.round(k.total) + ' km ida y vuelta' : Math.round(k.ida) + ' km') : (Calc.TRANSPORTE[v.transporte] || 'Viaje');
    const viajeSub = v.transporte === 'avion' ? (window.Vuelo ? Vuelo.textoVuelo(v).replace(/^✈️\s*/, '') : '') : k ? `Salida ${d.salidaHora}. ${d.salidaLugar || v.origen} → ${destinos(v).join(' → ')}. Unos ${durTxt(k.minIda)} de ida${(d.paradas || []).filter(p => p.que).length ? ' + ' + d.paradas.filter(p => p.que).length + ' parada' + (d.paradas.filter(p => p.que).length > 1 ? 's' : '') : ''}.` : 'Calcula la ruta en la pestaña Ruta y gasolina.';
    const alSub = al.length ? al.map(a => [a.direccion || a.localidad, a.telefono].filter(Boolean).join(' · ')).filter(Boolean).join(' / ') + `. Entrada ${d.checkin} y salida ${d.checkout} (a confirmar).` : 'Aún no has elegido alojamiento.';
    const pend = comprobaciones(v, d).length - 1;
    html += `<div class="pag"><p class="etq">Resumen</p><h2>Tu escapada de un vistazo</h2>${d.lema ? `<p class="intro">${h(d.lema)}</p>` : `<p class="intro">${h(txtViajeros(v, d))} · ${nn} noche${nn !== 1 ? 's' : ''} en ${h(destinoTxt(v))}.</p>`}
      <div class="grid2"><div class="dato"><p class="etq">Fechas</p><div class="g">${h(fechasCortas(v))}</div><p>${h(fechasLargas(v))}. ${nn} noche${nn !== 1 ? 's' : ''}.</p></div>
      <div class="dato"><p class="etq">Alojamiento</p><div class="g">${h(al.map(a => a.concepto).join(' + ') || 'Por decidir')}</div><p>${h(alSub)}${al.length ? ' ' + al.map(a => eur0(Calc.itemTotal(a, v)) + (a.estado === 'reservada' ? ' (reservado)' : ' (sin reservar)')).join(' + ') + '.' : ''}</p></div>
      <div class="dato"><p class="etq">Viaje</p><div class="g">${h(viajeTxt)}</div><p>${h(viajeSub)}</p></div>
      <div class="dato"><p class="etq">Presupuesto</p><div class="g">${eur0(b.total)}</div><p>${eur0(b.porPersona)} por persona. Incluye ${h(b.filas.map(f => sinEmoji(f.label).replace(/\s*\(.*\)$/, '').toLowerCase()).join(', '))}.</p></div></div>
      <div class="nota"><b class="t">El tiempo, en una frase</b><p>${h(fraseTiempo(v, w))} Detalle en «El tiempo».</p></div>
      ${d.comidaNotas || pend > 0 ? `<div class="nota verde"><b class="t">Para no olvidar</b><ul>${d.comidaNotas ? `<li>${h(d.comidaNotas)}</li>` : ''}${pend > 0 ? `<li>Quedan ${pend} cosa${pend > 1 ? 's' : ''} por reservar o confirmar: están en «Antes de salir».</li>` : ''}${(d.paradas || []).filter(p => p.que).length ? `<li>Paradas del viaje de ida: ${h(d.paradas.filter(p => p.que).map(p => p.que.toLowerCase() + ' (' + (+p.min || 15) + ' min)').join(' y '))}.</li>` : ''}</ul></div>` : ''}
      <div class="agenda">${ds.map(dia => `<div class="dia"><h4>${h(cap(diaSem(dia)) + ' ' + D(dia).getDate())}</h4>${agendaDia(dia) || '<div class="l peq">Día libre</div>'}</div>`).join('')}</div></div>`;
    // El tiempo
    if (w) {
      const lugar = h(w.lugar) + (w.elev ? ' (' + Math.round(w.elev).toLocaleString('es-ES') + ' m)' : '');
      const cuerpo = ds.map(dia => { const x = w.dias[dia]; if (!x || x.max == null) return ''; return `<h3>${h(cap(diaSem(dia)) + ' ' + D(dia).getDate())}: ${h(WMO(x.code))}, ${r0(x.min)} a ${r0(x.max)} °C</h3>${w.tipo === 'prevision' ? tablaTiempo(dia, x) : `<p class="peq">Referencia del año pasado: ${r0(x.min)} a ${r0(x.max)} °C, ${x.lluvia ? (Math.round(x.lluvia * 10) / 10).toLocaleString('es-ES') + ' mm de lluvia' : 'sin lluvia'}.</p>`}<p class="peq">Amanecer ${aHora(x.sale)} · Atardecer ${aHora(x.pone)}</p>`; }).join('');
      html += `<div class="pag"><p class="etq">El tiempo</p><h2>${w.tipo === 'prevision' ? 'Previsión' : w.tipo === 'referencia' ? 'Qué tiempo suele hacer' : 'El tiempo'}</h2><p class="intro">${w.tipo === 'prevision' ? `Previsión de Open-Meteo para ${lugar}, consultada el ${new Date(w.ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} a las ${new Date(w.ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. Vuelve a mirarla antes de salir.` : w.tipo === 'referencia' ? `Todavía no hay previsión para esas fechas. Estos son los datos reales de los mismos días del año pasado en ${lugar}, como referencia.` : 'No se pudo consultar el tiempo (sin conexión). Vuelve a exportar el itinerario con internet.'}</p>
        ${cuerpo || ''}<div class="nota"><b class="t">Qué significa para el plan</b><ul>${consejosTiempo(v, w, plan).map(c => `<li>${h(c)}</li>`).join('')}</ul></div><p class="peq">Fuente: Open-Meteo (open-meteo.com). Predicciones automáticas; pueden variar de un lugar a otro.</p></div>`;
    }
    // Días
    ds.forEach((dia, i) => {
      const p = plan[dia] || { eventos: [] }, x = w && w.dias[dia];
      const sol = x && x.sale != null ? `Amanecer ${aHora(x.sale)} · Atardecer ${aHora(x.pone)}` : '';
      const tt = x && x.max != null ? `${r0(x.min)}–${r0(x.max)} °C${x.prob != null ? ', ' + r0(x.prob) + ' % lluvia' : ''}` : '';
      html += `<div class="pag"><div class="cab"><div class="n">${String(D(dia).getDate()).padStart(2, '0')}</div><div><div class="tt">${h(cap(diaSem(dia)))} · ${h(p.titulo || 'Día ' + (i + 1))}</div><div class="s">${h([sol, tt, p.nota].filter(Boolean).join(' · '))}</div></div></div>
        ${(p.eventos || []).map(e => { const c = COLOR[e.tipo] || '#8b9096'; return `<div class="ev"><div class="hr">${e.aprox ? '≈ ' : ''}${h(e.ini)}${e.fin ? '–' + h(e.fin) : ''}</div><div class="cu" style="border-color:${c}"><div class="tp" style="color:${c}">${h(e.etiqueta || TIPOS[e.tipo] || '')}</div><div class="ti">${h(e.titulo)}</div>${e.texto ? `<div class="tx">${h(e.texto)}</div>` : ''}</div></div>`; }).join('') || '<p class="peq">Sin planes para este día todavía. Añádelos en “Preparar itinerario”.</p>'}
        ${i === ds.length - 1 && d.planB ? `<div class="nota azul"><b class="t">¿Y si el tiempo se pone feo?</b><p>El plan B está en «Qué ver».</p></div>` : ''}</div>`;
    });
    // Dónde comer
    const com = comidaItems(v).sort((a, b) => elegido(b) - elegido(a)).slice(0, 10);
    if (com.length || d.comidaNotas) {
      const usoDe = it => dias(v).flatMap(dia => ['desayuno', 'comida', 'cena'].filter(m => { const s = slotDe(v, dia, m); return s.tipo === 'item' && s.item === it.id; }).map(m => 'para la ' + m + ' del ' + diaSem(dia)));
      html += `<div class="pag"><p class="etq">Dónde comer</p><h2>${ninos ? 'Restaurantes pensados para ' + h(ninos) : 'Restaurantes y bares'}</h2><p class="intro">${d.comidaNotas ? h(d.comidaNotas) + ' ' : ''}Horarios habituales según directorios; en festivos y puentes pueden cambiar: llama antes.</p>
        ${com.length ? `<table class="t"><thead><tr><th style="width:32%">Lugar</th><th>Qué hay${ninos ? ' para ' + h(ninos) : ''}</th><th style="width:24%">Teléfono · notas</th></tr></thead><tbody>${com.map(c => { const u = usoDe(c); return `<tr><td><span class="b" style="font-weight:600;color:#1f3d3f">${h(c.concepto)}</span><div class="peq">${h([c.localidad, c.direccion].filter(Boolean).join(', '))}</div>${u.length ? `<div class="peq" style="color:#e0782f">Elegido ${h(u.join(' y '))}</div>` : elegido(c) ? '<div class="peq" style="color:#e0782f">Elegido</div>' : ''}</td><td>${h([c.notas, +c.precio ? 'Precio orientativo ' + eur0(c.precio) + (c.modo === 'persona' ? ' por persona' : '') : ''].filter(Boolean).join('. ') || 'Sin datos de la carta: pregunta al reservar.')}</td><td>${h(c.telefono || 'Teléfono no verificado')}${c.url ? `<div class="peq">${h(host(c.url))}</div>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="peq">Aún no has guardado restaurantes. Búscalos en la pestaña Restaurantes y bares.</p>'}
        ${d.truco || ninos ? `<div class="nota"><b class="t">Truco práctico</b><p>${h(d.truco || 'Lleva siempre un plan B en la mochila (galletas, bocadillo o fruta): si algún restaurante no tiene nada que le guste a ' + ninos + ', no pasará hambre. Pedir pasta con tomate o tortilla francesa suele ser posible aunque no esté en la carta.')}</p></div>` : ''}</div>`;
    }
    // Qué ver
    const lug = [];
    (v.excursiones || []).forEach(e => lug.push({ n: e.titulo, m: [e.lugar, e.fecha && cap(diaSem(e.fecha)), e.dificultad && 'dificultad ' + e.dificultad].filter(Boolean).join(' · '), t: textoExc(e), c: '#4d8a46' }));
    items(v, 'actividad').filter(elegido).forEach(a => lug.push({ n: a.concepto, m: [a.localidad, a.fecha && cap(diaSem(a.fecha)) + (a.hora ? ' ' + a.hora : ''), +a.precio ? eur0(Calc.itemTotal(a, v)) : ''].filter(Boolean).join(' · '), t: [a.direccion, a.telefono && 'Tel. ' + a.telefono, a.notas].filter(Boolean).join('. '), c: '#2a7f78' }));
    if (lug.length || d.planB) {
      html += `<div class="pag"><p class="etq">Qué ver</p><h2>Lugares recomendados</h2><p class="intro">Lo que has elegido para el viaje. Confirma horarios y el estado de los senderos antes de ir.</p>
        <div class="lugares">${lug.map((l, i) => `<div class="lugar" style="border-top-color:${['#2a7f78', '#e0782f', '#4d8a46', '#7a5ca6', '#3d6fa3'][i % 5]}"><h4>${h(l.n)}</h4>${l.m ? `<div class="m">${h(l.m)}</div>` : ''}<p>${h(l.t || '')}</p></div>`).join('')}</div>
        ${d.planB ? `<div class="nota azul"><b class="t">Plan B si llueve o hace mal tiempo</b><ul>${lineas(d.planB).map(x => `<li>${h(x)}</li>`).join('')}</ul></div>` : ''}${d.ideasExtra ? `<div class="nota verde"><b class="t">Y de paso</b><ul>${lineas(d.ideasExtra).map(x => `<li>${h(x)}</li>`).join('')}</ul></div>` : ''}</div>`;
    }
    // Antes de salir
    const eq = window.Equipaje ? Equipaje.lista(v) : [], retos = ninos ? lineas(d.retos != null ? d.retos : retosDef(v).join('\n')) : [];
    const x0 = w && ds[0] && w.dias[ds[0]], frio = w && ds.some(dd => w.dias[dd] && w.dias[dd].min != null && w.dias[dd].min <= 2);
    html += `<div class="pag"><p class="etq">Antes de salir</p><h2>Equipaje, presupuesto y comprobaciones</h2><p class="intro">${frio ? 'Hará frío por la noche: abrigo, gorro y guantes para todos.' : x0 && x0.max >= 28 ? 'Hará calor: agua, gorra y crema solar.' : 'Repasa la lista el día antes y marca lo que ya está en la maleta.'}</p>
      <div class="cols"><div><h3 style="margin-top:0">Qué llevar</h3><ul class="check">${eq.map(x => `<li>${h(x)}</li>`).join('')}</ul></div>
      ${retos.length ? `<div><h3 style="margin-top:0">Mini-retos para ${h(ninos)}</h3><p class="peq">Para hacer el camino más entretenido. Cada uno que encuentre, una foto.</p><ul class="check">${retos.map(x => `<li>${h(x)}</li>`).join('')}</ul></div>` : '<div></div>'}</div>
      <h3>Presupuesto estimado</h3><table class="t"><thead><tr><th>Concepto</th><th style="text-align:right">Coste</th></tr></thead><tbody>${b.filas.map(f => `<tr><td>${h(sinEmoji(f.label))}${f.estimado ? ' <span class="peq">(estimado)</span>' : ''}${f.pendiente ? ' <span class="peq">(falta algún precio)</span>' : ''}</td><td class="num">${eur0(f.importe)}</td></tr>`).join('')}<tr class="tot"><td>Total estimado</td><td class="num">${eur0(b.total)}</td></tr><tr><td>Por persona</td><td class="num">${eur0(b.porPersona)}</td></tr></tbody></table>
      <h3>Antes de salir: comprobaciones</h3><ul class="check">${comprobaciones(v, d).map(x => `<li>${h(x)}</li>`).join('')}</ul>
      <h3>Teléfonos útiles</h3><table class="t"><tbody>${telefonos(v, d).map(([n, t]) => `<tr><td>${h(n)}</td><td class="num"><b>${h(t)}</b></td></tr>`).join('')}</tbody></table>
      ${(() => { const en = Calc.unicos((v.items || []).filter(i => elegido(i) && i.url)).slice(0, 12); return en.length ? `<h3>Enlaces</h3><table class="t"><tbody>${en.map(i => `<tr><td>${h(i.concepto)}</td><td><a href="${h(i.url)}">${h(host(i.url))}</a></td></tr>`).join('')}</tbody></table>` : ''; })()}</div>`;
    const pie = `${titCorto} · ${fechasCortas(v)}`;
    return { html: `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${h(pie)}</title><style>${CSS}</style></head><body>${html}</body></html>`, pie };
  }
  // Versión estructurada (para Word)
  function informe(v, w) {
    const d = datos(v), ds = dias(v), plan = Object.keys(d.dias || {}).length ? d.dias : proponer(v), b = Calc.presupuesto(v), al = aloj(v), [t1, t2] = titulo(v, d), ninos = ninosTxt(d);
    const secs = [{ titulo: 'Tu escapada de un vistazo', parrafos: [d.lema, 'Viajeros::' + txtViajeros(v, d), 'Fechas::' + fechasLargas(v) + ' (' + Calc.noches(v) + (Calc.noches(v) === 1 ? ' noche)' : ' noches)'), 'Alojamiento::' + (al.map(a => [a.concepto, a.direccion, a.telefono].filter(Boolean).join(' · ')).join(' / ') || 'Por decidir'), 'Salida::' + d.salidaHora + ' desde ' + (d.salidaLugar || v.origen || ''), 'Presupuesto::' + eur0(b.total) + ' (' + eur0(b.porPersona) + ' por persona)', 'El tiempo::' + fraseTiempo(v, w)].filter(Boolean) }];
    if (w && w.tipo) secs.push({ titulo: 'El tiempo', parrafos: consejosTiempo(v, w, plan), tabla: { cabecera: ['Día', 'Cielo', 'Mín.', 'Máx.', 'Lluvia', 'Amanecer', 'Atardecer'], filas: ds.map(dia => { const x = w.dias[dia] || {}; return [cap(diaSem(dia)) + ' ' + D(dia).getDate(), x.code != null ? WMO(x.code) : '—', r0(x.min) + ' °C', r0(x.max) + ' °C', x.prob != null ? x.prob + ' %' : x.lluvia != null ? x.lluvia + ' mm' : '—', aHora(x.sale), aHora(x.pone)]; }) } });
    ds.forEach(dia => { const p = plan[dia] || { eventos: [] }; secs.push({ titulo: cap(diaSem(dia)) + ' ' + D(dia).getDate() + ' · ' + (p.titulo || ''), parrafos: p.nota ? [p.nota] : [], tabla: { cabecera: ['Hora', 'Tipo', 'Qué', 'Detalles'], filas: (p.eventos || []).map(e => [(e.aprox ? '≈ ' : '') + e.ini + (e.fin ? '–' + e.fin : ''), e.etiqueta || TIPOS[e.tipo] || '', e.titulo, e.texto || '']) } }); });
    const com = comidaItems(v).sort((a, b) => elegido(b) - elegido(a)).slice(0, 10);
    if (com.length) secs.push({ titulo: 'Dónde comer', parrafos: d.comidaNotas ? [d.comidaNotas] : [], tabla: { cabecera: ['Lugar', 'Qué hay', 'Teléfono'], filas: com.map(c => [c.concepto + (c.localidad ? ' (' + c.localidad + ')' : ''), c.notas || '', c.telefono || 'No verificado']) } });
    if ((v.excursiones || []).length || d.planB) secs.push({ titulo: 'Qué ver', parrafos: (v.excursiones || []).map(e => e.titulo + '::' + textoExc(e)).concat(items(v, 'actividad').filter(elegido).map(a => a.concepto + '::' + [a.direccion, a.notas].filter(Boolean).join('. ')), lineas(d.planB).map(x => 'Plan B::' + x)) });
    secs.push({ titulo: 'Qué llevar', lista: window.Equipaje ? Equipaje.lista(v) : [] });
    if (ninos) secs.push({ titulo: 'Mini-retos para ' + ninos, lista: lineas(d.retos != null ? d.retos : retosDef(v).join('\n')) });
    secs.push({ titulo: 'Presupuesto estimado', tabla: { cabecera: ['Concepto', 'Coste'], filas: b.filas.map(f => [sinEmoji(f.label), eur0(f.importe)]), total: ['Total estimado', eur0(b.total)] } });
    secs.push({ titulo: 'Antes de salir: comprobaciones', lista: comprobaciones(v, d) });
    secs.push({ titulo: 'Teléfonos útiles', tabla: { cabecera: ['Quién', 'Teléfono'], filas: telefonos(v, d) } });
    return { titulo: (t1 + ' ' + t2).trim(), subtitulo: fechasLargas(v) + ' · ' + txtViajeros(v, d), secciones: secs };
  }

  // ---------- Asistente: preguntas para que el itinerario quede completo
  const campo = (lab, html, ayuda) => `<div class="campo"><label class="titulo">${lab}</label>${html}${ayuda ? `<div class="ayuda">${ayuda}</div>` : ''}</div>`;
  const inp = (n, val, ph, tipo = 'text', extra = '') => `<input type="${tipo}" name="${n}" value="${h(val ?? '')}" placeholder="${h(ph || '')}" ${extra}>`;
  const ta = (n, val, ph, filas = 3) => `<textarea name="${n}" rows="${filas}" placeholder="${h(ph || '')}">${h(val ?? '')}</textarea>`;
  function panel(v) {
    const d = datos(v), ds = dias(v), it = v.itin || {}, plan = it.dias && Object.keys(it.dias).length ? it.dias : null, ninos = ninosTxt(d) || (Calc.grupo(v).ninos ? 'los niños' : '');
    const bloque = (n, t, sub, cuerpo) => `<div class="panel"><h3 style="margin-top:0">${n}. ${t}</h3>${sub ? `<div class="sub" style="margin-bottom:10px">${sub}</div>` : ''}${cuerpo}</div>`;
    const ev = (dia, e, i) => `<div class="itin-ev" data-dia="${dia}" data-i="${i}" style="border-left:4px solid ${COLOR[e.tipo] || '#999'}">
      <input type="time" name="ini" value="${h(e.ini)}" title="Empieza"><input type="time" name="fin" value="${h(e.fin)}" title="Termina (opcional)">
      <select name="tipo">${Object.entries(TIPOS).map(([k, l]) => `<option value="${k}" ${k === e.tipo ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input type="text" name="titulo" value="${h(e.titulo)}" placeholder="Qué" class="itin-tit">
      <label class="sub" title="Hora aproximada"><input type="checkbox" name="aprox" ${e.aprox ? 'checked' : ''}> ≈</label>
      <button class="btn peligro peq" data-act="itinQuitar" data-dia="${dia}" data-i="${i}" title="Quitar">🗑</button>
      <textarea name="texto" rows="2" placeholder="Detalles: cómo llegar, teléfono, consejos…">${h(e.texto)}</textarea></div>`;
    return `<div id="itinForm">
      <div class="panel" style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><div><h3 style="margin:0">🧭 Preparar el itinerario detallado</h3><div class="sub">Responde lo que sepas: con esto el informe queda como el de Tragacete. Lo que dejes en blanco se rellena con valores habituales. Se guarda solo.</div></div>
        <div class="acciones"><button class="btn sec" data-act="itinVolver">← Volver a informes</button><button class="btn sec" data-act="verInf" data-k="detallado">👁 Ver</button><button class="btn" data-act="pdfInf" data-k="detallado" data-directo="1">📄 Exportar PDF</button></div></div>
      ${bloque(1, 'Portada y viajeros', 'Cómo se llama el viaje y quién va.', `<div class="grid2">${campo('Título del viaje', inp('titulo', it.titulo, tituloDef(v).join(' ')), 'Por ejemplo: “Escapada a la Serranía de Cuenca”.')}${campo('El viaje en una frase (opcional)', inp('lema', it.lema, 'Cascadas, musgo y bosque en dos días tranquilos'))}</div>
        <div class="grid2">${d.viajeros.map((x, i) => campo(x.nino ? `Nombre del niño o niña ${d.viajeros.slice(0, i + 1).filter(y => y.nino).length} (${x.edad} años)` : `Nombre del adulto ${i + 1}`, inp('nombre' + i, (it.nombres || [])[i] || '', x.nino ? 'Daniela' : i ? 'Inma' : 'Sergio'))).join('')}</div>`)}
      ${bloque(2, 'Salida y regreso', v.transporte === 'avion' ? 'Las horas del vuelo se toman del vuelo elegido (campo “Hora”).' : 'Para calcular a qué hora llegáis a cada sitio.', `<div class="grid2">${campo('¿Desde dónde salís?', inp('salidaLugar', it.salidaLugar, v.origen || 'Móstoles'))}${campo('Hora de salida el primer día', inp('salidaHora', d.salidaHora, '', 'time'))}${campo('Hora de salida para volver el último día', inp('vueltaHora', d.vueltaHora, '', 'time'))}</div>
        ${v.transporte === 'avion' || ['tren', 'ave'].includes(v.transporte) ? '' : campo('Paradas en el viaje de ida', `<div id="itinParadas">${(d.paradas.length ? d.paradas : []).map((p, i) => `<div class="itin-par" data-i="${i}"><input type="text" name="pQue" value="${h(p.que)}" placeholder="Desayuno"><input type="number" name="pMin" value="${h(p.min)}" min="5" step="5" title="Minutos de parada"> min, a las <input type="number" name="pTras" value="${h(p.tras)}" min="15" step="15" title="Minutos de viaje"> min de viaje <input type="text" name="pDonde" value="${h(p.donde || '')}" placeholder="Dónde (opcional)"><button class="btn peligro peq" data-act="itinQuitarParada" data-i="${i}">🗑</button></div>`).join('')}</div><button class="btn sec peq" data-act="itinAddParada">➕ Añadir parada</button>`, 'Por ejemplo: desayuno 15 min a la hora y media; pausa para fumar 10 min.')}`)}
      ${bloque(3, 'Alojamiento y comidas', 'Horas habituales; el horario de cada día se calcula con ellas.', `<div class="grid2">${campo('Entrada (check-in)', inp('checkin', d.checkin, '', 'time'))}${campo('Salida (check-out)', inp('checkout', d.checkout, '', 'time'))}${campo('Desayuno', inp('desayunoHora', d.desayunoHora, '', 'time'))}${campo('Comida', inp('comidaHora', d.comidaHora, '', 'time'))}${campo('Cena', inp('cenaHora', d.cenaHora, '', 'time'))}</div>
        ${campo(ninos ? `¿Qué come ${h(ninos)}? ¿Alguien tiene alergias o dieta?` : '¿Alguien tiene alergias, dieta o come solo cosas concretas?', ta('comidaNotas', it.comidaNotas, ninos ? 'Daniela solo come nuggets de pollo, tortilla, pasta o pizza.' : 'Sin gluten, vegetariano…', 2), 'Sale en “Dónde comer” y en cada comida del plan.')}
        ${campo('Truco o consejo práctico (opcional)', ta('truco', it.truco, 'Lleva un plan B de comida en la mochila…', 2))}`)}
      ${bloque(4, 'Plan día a día', 'La app propone un horario con lo que has elegido (excursiones, actividades, comidas, alojamiento y trayectos). Cambia horas, textos o añade lo que quieras.', `<div class="acciones" style="margin-bottom:10px"><button class="btn" data-act="itinProponer">✨ ${plan ? 'Volver a proponer el horario' : 'Proponer horario con lo elegido'}</button></div>
        ${plan ? ds.map(dia => { const p = plan[dia] || { eventos: [] }; return `<div class="itin-dia" data-dia="${dia}"><h4>${h(cap(diaSem(dia)) + ' ' + D(dia).getDate())}</h4><div class="grid2">${campo('Título del día', `<input type="text" name="dTitulo" data-dia="${dia}" value="${h(p.titulo)}" placeholder="Directos al Río Cuervo">`)}${campo('Nota del día', `<input type="text" name="dNota" data-dia="${dia}" value="${h(p.nota)}" placeholder="Plan tranquilo, pensado para tiempo frío">`)}</div>
          ${(p.eventos || []).map((e, i) => ev(dia, e, i)).join('')}<button class="btn sec peq" data-act="itinAdd" data-dia="${dia}">➕ Añadir al ${h(diaSem(dia))}</button></div>`; }).join('') : '<div class="info">Pulsa “Proponer horario” para empezar. Si no lo haces, el informe usará la propuesta automática tal cual.</div>'}`)}
      ${bloque(5, 'Si cambia el tiempo', 'Ideas para un día de lluvia o mucho frío (una por línea).', campo('Plan B', ta('planB', it.planB, 'Cuenca ciudad: Casas Colgadas, paseo llano', 3)) + `<button class="btn sec peq" data-act="itinSugerir" data-q="planB">💡 Sugerir con lo guardado</button>` + campo('Y de paso: otras ideas cerca (opcional)', ta('ideasExtra', it.ideasExtra, 'Huélamo: pueblo con encanto para una parada rápida', 2)))}
      ${ninos ? bloque(6, 'Mini-retos para ' + h(ninos), 'Cosas que buscar por el camino (una por línea). Salen con casillas para marcarlas.', campo('Mini-retos', ta('retos', it.retos != null ? it.retos : retosDef(v).join('\n'), '', 6)) + `<button class="btn sec peq" data-act="itinSugerir" data-q="retos">💡 Sugerir otros</button>`) : ''}
      ${bloque(ninos ? 7 : 6, 'Antes de salir', 'La app ya añade lo que falta por reservar o confirmar. Añade lo que quieras (una por línea).', `<ul class="sub" style="margin:0 0 8px 18px">${comprobaciones(v, Object.assign({}, d, { comprobExtra: '' })).map(c => `<li>${h(c)}</li>`).join('')}</ul>${campo('Otras comprobaciones', ta('comprobExtra', it.comprobExtra, 'Llamar al hotel para la cuna…', 2))}${campo('Otros teléfonos útiles', ta('telefonosExtra', it.telefonosExtra, 'Oficina de turismo: 969 00 00 00', 2), 'Formato “Nombre: teléfono”. Ya se incluyen el 112 y los de lo que has elegido.')}`)}
      <div class="acciones" style="justify-content:flex-end"><button class="btn sec" data-act="verInf" data-k="detallado">👁 Ver</button><button class="btn sec" data-act="docInf" data-k="detallado">Word</button><button class="btn" data-act="pdfInf" data-k="detallado" data-directo="1">📄 Exportar PDF</button></div></div>`;
  }
  function leer(v) {
    const f = document.getElementById('itinForm'); if (!f) return;
    const it = v.itin = v.itin || {}, g = n => { const e = f.querySelector(`[name="${n}"]`); return e ? e.value : undefined; };
    for (const k of ['titulo', 'lema', 'salidaLugar', 'salidaHora', 'vueltaHora', 'checkin', 'checkout', 'desayunoHora', 'comidaHora', 'cenaHora', 'comidaNotas', 'truco', 'planB', 'ideasExtra', 'retos', 'comprobExtra', 'telefonosExtra']) { const x = g(k); if (x !== undefined) it[k] = x; }
    it.nombres = nombresDef(v).map((_, i) => g('nombre' + i) || '');
    if (f.querySelector('#itinParadas')) it.paradas = [...f.querySelectorAll('.itin-par')].map(r => ({ que: r.querySelector('[name=pQue]').value.trim(), min: +r.querySelector('[name=pMin]').value || 15, tras: +r.querySelector('[name=pTras]').value || 90, donde: r.querySelector('[name=pDonde]').value.trim() }));
    if (it.dias) {
      f.querySelectorAll('[name=dTitulo]').forEach(e => { if (it.dias[e.dataset.dia]) it.dias[e.dataset.dia].titulo = e.value; });
      f.querySelectorAll('[name=dNota]').forEach(e => { if (it.dias[e.dataset.dia]) it.dias[e.dataset.dia].nota = e.value; });
      f.querySelectorAll('.itin-ev').forEach(r => { const e = ((it.dias[r.dataset.dia] || {}).eventos || [])[+r.dataset.i]; if (!e) return; const q = n => r.querySelector(`[name=${n}]`); Object.assign(e, { ini: q('ini').value, fin: q('fin').value, tipo: q('tipo').value, titulo: q('titulo').value, aprox: q('aprox').checked, texto: q('texto').value }); });
      for (const dd of Object.values(it.dias)) (dd.eventos || []).sort((a, b) => (aMin(a.ini) ?? 9999) - (aMin(b.ini) ?? 9999));
    }
    it.revisado = true;
  }
  let tGuardar = null;
  document.addEventListener('change', e => {
    if (!e.target.closest('#itinForm')) return; const v = viaje(); if (!v) return;
    leer(v); clearTimeout(tGuardar); tGuardar = setTimeout(() => guardar(), 300);
    if (e.target.name === 'tipo' || e.target.name === 'ini') { const y = document.getElementById('vista').scrollTop; render(); document.getElementById('vista').scrollTop = y; }
  });
  const repintar = async () => { const el = document.getElementById('vista'), y = el.scrollTop; await guardar(); render(); el.scrollTop = y; };
  ACT.itinAbrir = () => { S.itin = true; render(); };
  ACT.itinVolver = () => { const v = viaje(); if (v) leer(v); guardar(); S.itin = false; render(); };
  ACT.itinProponer = async () => {
    const v = viaje(); leer(v);
    if (v.itin.dias && Object.keys(v.itin.dias).length && !(await confirmar('Se volverá a calcular el horario de todos los días y se perderán los cambios que hayas hecho a mano en el plan. ¿Seguir?'))) return;
    v.itin.dias = proponer(v); toast('✨ Horario propuesto. Revísalo y cambia lo que quieras.'); repintar();
  };
  ACT.itinAdd = el => { const v = viaje(); leer(v); const p = v.itin.dias[el.dataset.dia]; const ult = (p.eventos || []).slice(-1)[0]; p.eventos.push({ id: uid(), tipo: 'visita', ini: ult ? aHora((aMin(ult.fin || ult.ini) || 600) + 30) : '10:00', fin: '', titulo: '', texto: '', aprox: false }); repintar(); };
  ACT.itinQuitar = el => { const v = viaje(); leer(v); v.itin.dias[el.dataset.dia].eventos.splice(+el.dataset.i, 1); repintar(); };
  ACT.itinAddParada = () => { const v = viaje(); leer(v); v.itin.paradas = (v.itin.paradas || []).concat({ que: (v.itin.paradas || []).length ? 'Pausa' : 'Desayuno', min: 15, tras: 90 * ((v.itin.paradas || []).length + 1), donde: '' }); repintar(); };
  ACT.itinQuitarParada = el => { const v = viaje(); leer(v); v.itin.paradas.splice(+el.dataset.i, 1); repintar(); };
  ACT.itinSugerir = el => {
    const v = viaje(); leer(v);
    if (el.dataset.q === 'planB') v.itin.planB = [v.itin.planB, planBDef(v)].filter(Boolean).join('\n');
    if (el.dataset.q === 'retos') { const ya = new Set(lineas(v.itin.retos)); const extra = ['Un animal de granja', 'Una nube con forma de animal', 'Un cartel con el nombre del pueblo', 'Una flor del color de tu camiseta', 'Una piedra con forma de corazón', 'Un puente de piedra', 'Algo de color rojo en la naturaleza', 'Un sonido de agua (¡grábalo!)'].concat(retosDef(v)).filter(x => !ya.has(x)); v.itin.retos = lineas(v.itin.retos).concat(extra.slice(0, 4)).join('\n'); }
    repintar();
  };

  // Genera el HTML final (con el tiempo actualizado si hay internet)
  async function generar(v) { const w = await tiempo(v).catch(() => null); const r = documento(v, w); await guardar(); return r; }
  async function generarInforme(v) { const w = await tiempo(v).catch(() => null); return informe(v, w); }
  window.Itinerario = { panel, generar, generarInforme, proponer, documento, informe, datos, _prueba: { fechasLargas, fechasCortas, solar, fraseTiempo, retosDef, comprobaciones, telefonos, aMin, aHora } };
})();
