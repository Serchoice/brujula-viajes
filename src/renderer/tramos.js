'use strict';
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, errMsg, $, Calc, geocode, distKm, aj, leerForm */
// Viaje por tramos: combina varios transportes en orden (p. ej. metro → avión → coche de alquiler → coche → avión → tren).
// De los tramos se deducen el origen, las paradas con sus noches, los transportes usados, los aeropuertos, la ruta en coche (solo los tramos
// en coche), la gasolina y el coste del transporte público (billetes de metro, tren y autobús con el precio de Ajustes o el que pongas).
(() => {
  const MODOS = { publico: ['🚇', 'Transporte público'], avion: ['✈️', 'Vuelo'], tren: ['🚆', 'Tren / AVE'], alquiler: ['🚗', 'Coche de alquiler'], coche: ['🚙', 'Coche propio'] };
  const BILL = { metro: ['Metro', 'precioMetro', 1.7], tren: ['Tren / cercanías', 'precioTren', 3.5], bus: ['Autobús', 'precioBus', 2] };
  const normN = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const enTramos = v => v && v.modoViaje === 'tramos' && Array.isArray(v.tramos) && v.tramos.length > 0;
  const precioBill = k => { const x = (aj() || {})[BILL[k][1]]; return x != null && x !== '' && isFinite(+x) ? +x : BILL[k][2]; };
  const aeropuerto = iata => { const a = (window.AEROPUERTOS || []).find(x => x[0] === String(iata || '').trim().toUpperCase()); return a ? { iata: a[0], nombre: a[1], ciudad: a[2], pais: a[3], lat: a[4], lon: a[5] } : null; };
  const nuevo = (modo, de) => ({ id: uid(), modo, de: de || '', a: '', noches: 0, iataDe: '', iataA: '', billetes: modo === 'publico' ? { metro: { on: true }, tren: { on: false }, bus: { on: false } } : null });
  const personas = v => Math.max(1, +v.personas || 1);

  // ---------- Coste del transporte público
  function costeTramo(t, v) {
    if (t.modo !== 'publico') return 0;
    return Object.keys(BILL).reduce((s, k) => { const b = (t.billetes || {})[k]; if (!b || !b.on) return s; const cant = b.cant !== '' && b.cant != null ? +b.cant : personas(v), pr = b.precio !== '' && b.precio != null ? +b.precio : precioBill(k); return s + cant * pr; }, 0);
  }
  const costePublico = v => enTramos(v) ? v.tramos.reduce((s, t) => s + costeTramo(t, v), 0) : 0;

  // ---------- Fechas de cada tramo (se avanza tantas noches como se duerma en cada llegada)
  function fechas(v) {
    const out = []; if (!v.ida) return v.tramos.map(() => ''); const d = new Date(v.ida + 'T12:00:00');
    for (const t of v.tramos) { out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + Math.max(0, +t.noches || 0)); }
    return out;
  }
  const sumaNoches = v => (v.tramos || []).reduce((s, t) => s + Math.max(0, +t.noches || 0), 0);

  // ---------- Deducciones a partir de los tramos
  function aplicar(v) {
    if (!enTramos(v)) return;
    const T = v.tramos;
    v.origen = T[0].de || v.origen;
    const modos = [...new Set(T.map(t => t.modo === 'tren' ? 'tren' : t.modo))];
    v.transportes = modos; v.transporte = Calc.principalTr(modos);
    const paradas = T.filter(t => (+t.noches || 0) > 0 && t.a);
    if (paradas.length) { v.destinos = paradas.map(t => t.a); v.nochesParada = paradas.map(t => +t.noches); }
    else { const u = [...T].reverse().find(t => t.a); v.destinos = [u ? u.a : '']; delete v.nochesParada; }
    v.rutaTipo = v.destinos.length > 1 ? 'varios' : 'unico';
    const vu = T.filter(t => t.modo === 'avion');
    if (vu.length) { v.iataOrigen = (vu[0].iataDe || '').toUpperCase(); v.iataDestino = (vu[0].iataA || '').toUpperCase(); }
    if (T.some(t => t.modo === 'alquiler')) v.alquilerLugar = 'destino';
    v.ruta = null; v.idaYVuelta = false;
  }

  // ---------- Aeropuertos: se rellenan los que falten buscando por nombre de ciudad o, si no, el grande más cercano
  async function completarAeropuertos(v) {
    const A = window.AEROPUERTOS || [];
    const buscar = async txt => {
      const n = normN(String(txt || '').replace(/aeropuerto( de| del)?/gi, '').replace(/\(.*?\)/g, '')); if (!n) return '';
      const mm = /\b([A-Za-z]{3})\b/.exec(String(txt)); if (mm && aeropuerto(mm[1].toUpperCase())) return mm[1].toUpperCase();
      const grandes = A.filter(a => a[6] === 'L');
      const exacto = grandes.filter(a => normN(a[2]) === n || normN(a[2]).startsWith(n + ' ') || normN(a[2]).split(' / ').some(x => x === n));
      if (exacto.length) return exacto.sort((a, b) => (b[1].length < a[1].length ? 1 : -1))[0][0];
      try { const g = await geocode(txt, ''); const c = grandes.map(a => ({ a, km: distKm(g, { lat: a[4], lon: a[5] }) })).filter(x => x.km <= 200).sort((x, y) => x.km - y.km)[0]; return c ? c.a[0] : ''; } catch { return ''; }
    };
    for (const t of v.tramos) {
      if (t.modo !== 'avion') continue;
      if (!aeropuerto(t.iataDe)) t.iataDe = await buscar(t.de);
      if (!aeropuerto(t.iataA)) t.iataA = await buscar(t.a);
    }
  }

  // ---------- Puntos para calcular la ruta en coche
  async function punto(v, i, lado) {
    const T = v.tramos, t = T[i], txt = lado === 'de' ? t.de : t.a;
    if (t.modo === 'avion') { const a = aeropuerto(lado === 'de' ? t.iataDe : t.iataA); if (a) return { lat: a.lat, lon: a.lon, etiqueta: a.nombre.replace(/ Airport$/, '') + ' (' + a.iata + ')' }; }
    const ady = lado === 'de' ? T[i - 1] : T[i + 1];
    if (ady && ady.modo === 'avion') { const a = aeropuerto(lado === 'de' ? ady.iataA : ady.iataDe); if (a) return { lat: a.lat, lon: a.lon, etiqueta: a.nombre.replace(/ Airport$/, '') + ' (' + a.iata + ')' }; }
    return { ...(await geocode(txt, '')), etiqueta: txt };
  }
  const esCoche = t => t.modo === 'coche' || t.modo === 'alquiler';
  async function calcularRuta(v, avance) {
    const tramos = [], geo = [], puntos = [];
    for (let i = 0; i < v.tramos.length; i++) {
      const t = v.tramos[i]; if (!esCoche(t)) continue;
      avance && avance(`Calculando ${t.de} → ${t.a}…`);
      const p0 = await punto(v, i, 'de'), p1 = await punto(v, i, 'a');
      let km, min; try { const r = await bridge.getJson(`https://router.project-osrm.org/route/v1/driving/${p0.lon},${p0.lat};${p1.lon},${p1.lat}?overview=full&geometries=geojson`); const rt = r.routes && r.routes[0]; if (!rt) throw new Error('sin ruta'); km = rt.distance / 1000; min = rt.duration / 60; geo.push(...rt.geometry.coordinates.filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 300)) === 0)); }
      catch { km = distKm(p0, p1) * 1.25; min = km * 1.15; }
      tramos.push({ de: p0.etiqueta, a: p1.etiqueta, km, min, modo: t.modo, tramo: i }); puntos.push({ ...p0 }, { ...p1 });
    }
    if (!tramos.length) throw new Error('No hay tramos en coche.');
    v.ruta = { tramos, totalKm: tramos.reduce((s, t) => s + t.km, 0), geo, puntos, fecha: new Date().toISOString(), soloCoche: true };
    return v.ruta;
  }

  // ---------- Alquiler (recogida y devolución) y vuelos del recorrido
  function alquilerInfo(v) {
    const T = v.tramos, F = fechas(v), i0 = T.findIndex(t => t.modo === 'alquiler'); if (i0 < 0) return null;
    let i1 = i0; while (i1 + 1 < T.length && T[i1 + 1].modo === 'alquiler') i1++;
    const prev = T[i0 - 1], lugar = prev && prev.modo === 'avion' ? aeropuerto(prev.iataA) : null;
    const fin = i1 + 1 < T.length ? F[i1 + 1] : v.vuelta;
    return { lugar: lugar ? 'aeropuerto ' + lugar.iata : T[i0].de, iata: lugar ? lugar.iata : '', pto: lugar, de: T[i0].de, ida: F[i0], vuelta: fin || F[i1], noches: Math.max(0, Math.round((new Date((fin || F[i1]) + 'T12:00') - new Date(F[i0] + 'T12:00')) / 86400000)) };
  }
  // Búsquedas de vuelo: ida y vuelta si el último vuelo es el inverso del primero; si no, cada vuelo suelto
  function busquedasVuelo(v) {
    if (!enTramos(v)) return [];
    const F = fechas(v), vs = v.tramos.map((t, i) => ({ ...t, fecha: F[i] })).filter(t => t.modo === 'avion' && aeropuerto(t.iataDe) && aeropuerto(t.iataA));
    if (!vs.length) return [];
    if (vs.length === 2 && vs[0].iataDe === vs[1].iataA && vs[0].iataA === vs[1].iataDe) return [{ o: vs[0].iataDe, d: vs[0].iataA, ida: vs[0].fecha, vuelta: vs[1].fecha }];
    return vs.map(t => ({ o: t.iataDe, d: t.iataA, ida: t.fecha, vuelta: '' }));
  }
  const texto = v => !enTramos(v) ? [] : v.tramos.map((t, i) => { const F = fechas(v); return `Tramo ${i + 1}::${MODOS[t.modo][1]}: ${t.de || '?'} → ${t.a || '?'}${t.modo === 'avion' && t.iataDe ? ' (' + t.iataDe + ' → ' + t.iataA + ')' : ''}${F[i] ? ' · ' + Calc.fecha(F[i]) : ''}${+t.noches ? ' · ' + t.noches + ' noche' + (+t.noches > 1 ? 's' : '') + ' en ' + t.a : ''}${t.modo === 'publico' ? ' · billetes ' + Calc.eur(costeTramo(t, v)) : ''}`; });

  // ---------- Editor en el cuestionario
  const opcionesAero = () => (window.AEROPUERTOS || []).filter(a => a[6] === 'L').map(a => `<option value="${a[0]}" label="${esc((a[2] || '') + ' · ' + a[1] + ' (' + a[3] + ')')}"></option>`).join('');
  function filaTramo(t, i, v, F) {
    const n = v.tramos.length;
    const info = t.modo === 'avion' ? ['iataDe', 'iataA'].map(k => { const a = aeropuerto(t[k]); return t[k] ? (a ? '✓ ' + esc(a.nombre) : '⚠️ Código no reconocido: escríbelo bien o elige uno de la lista') : 'Si lo dejas vacío, la app elegirá el más adecuado'; }) : [];
    let extra = '';
    if (t.modo === 'avion') extra = `<div class="campo"><label class="titulo">Aeropuerto de salida (código o ciudad)</label><input type="text" data-t="iataDe" list="dlAero" maxlength="40" value="${esc(t.iataDe)}" placeholder="MAD, Madrid…" style="text-transform:uppercase"><div class="ayuda">${info[0]}</div></div>
      <div class="campo"><label class="titulo">Aeropuerto de llegada (código o ciudad)</label><input type="text" data-t="iataA" list="dlAero" maxlength="40" value="${esc(t.iataA)}" placeholder="ZRH, Zúrich…" style="text-transform:uppercase"><div class="ayuda">${info[1]}</div></div>`;
    if (t.modo === 'publico') extra = `<div class="campo completo"><label class="titulo">Billetes (precio por persona; cambia el precio si es distinto en tu ciudad)</label>
      ${Object.entries(BILL).map(([k, [l]]) => { const b = (t.billetes || {})[k] || {}; return `<div class="fila" style="align-items:center;margin-bottom:4px"><label class="chip" style="flex:0 0 190px"><input type="checkbox" data-bill="${k}" data-b="on" ${b.on ? 'checked' : ''}>🎫 ${l}</label>
        <span class="sub" style="flex:0 0 auto">billetes</span><input type="number" min="0" step="1" data-bill="${k}" data-b="cant" value="${b.cant ?? ''}" placeholder="${personas(v)}" style="width:80px">
        <span class="sub" style="flex:0 0 auto">€ / billete</span><input type="number" min="0" step="0.05" data-bill="${k}" data-b="precio" value="${b.precio ?? ''}" placeholder="${precioBill(k)}" style="width:90px"></div>`; }).join('')}
      <div class="ayuda">Coste de este tramo: <b>${Calc.eur(costeTramo(t, v))}</b>. Los precios por defecto se cambian en Ajustes.</div></div>`;
    if (t.modo === 'alquiler') extra = '<div class="campo completo"><div class="ayuda">🚗 Los tramos seguidos en «Coche de alquiler» cuentan como un solo alquiler: se recoge al empezar el primero y se devuelve al acabar el último. Los kilómetros y la gasolina se calculan solo con estos tramos en coche.</div></div>';
    return `<div class="panel tramo" data-i="${i}" style="margin:10px 0;border-color:var(--ambar)">
      <div class="fila" style="align-items:center;gap:8px;flex-wrap:wrap"><b style="flex:0 0 auto">Tramo ${i + 1}</b>
        <select data-t="modo" style="flex:1 1 200px">${Object.entries(MODOS).map(([k, [e, l]]) => `<option value="${k}" ${t.modo === k ? 'selected' : ''}>${e} ${l}</option>`).join('')}</select>
        <span class="sub" style="flex:0 0 auto">${F[i] ? '📅 ' + Calc.fecha(F[i]) : ''}</span>
        <button type="button" class="btn sec peq" style="flex:0" data-act="tramoMover" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" class="btn sec peq" style="flex:0" data-act="tramoMover" data-i="${i}" data-d="1" ${i === n - 1 ? 'disabled' : ''}>▼</button><button type="button" class="btn sec peq" style="flex:0" data-act="tramoQuitar" data-i="${i}">✕</button></div>
      <div class="form" style="grid-template-columns:repeat(3,1fr);margin-top:8px">
        <div class="campo"><label class="titulo">Desde</label><input type="text" data-t="de" data-ac="1" autocomplete="off" value="${esc(t.de)}" placeholder="${t.modo === 'avion' ? 'Aeropuerto o ciudad' : 'Ciudad, estación o lugar'}"></div>
        <div class="campo"><label class="titulo">Hasta</label><input type="text" data-t="a" data-ac="1" autocomplete="off" value="${esc(t.a)}" placeholder="Ciudad, estación o lugar"></div>
        <div class="campo"><label class="titulo">Noches que duermes al llegar</label><input type="number" min="0" max="60" data-t="noches" value="${+t.noches || 0}"><div class="ayuda">0 = solo de paso, sin dormir</div></div>
        ${extra}</div></div>`;
  }
  function form(v) {
    v.tramos = v.tramos && v.tramos.length ? v.tramos : [];
    const F = fechas(v), noches = Calc.noches(v), suma = sumaNoches(v);
    const aviso = v.tramos.length && noches && suma !== noches ? `<div class="aviso">Las noches de los tramos suman <b>${suma}</b> y el viaje tiene <b>${noches}</b> (según el calendario). Ajusta las noches o las fechas.</div>` : '';
    return `<div class="campo completo"><h3 style="margin:0">🧩 Tu recorrido, tramo a tramo</h3><div class="ayuda">Añade cada tramo en orden: de dónde sales, a dónde llegas, con qué transporte y cuántas noches duermes allí. Tu ciudad de salida del paso 1 es el punto de partida.
      Ejemplo: 🚇 casa → aeropuerto · ✈️ vuelo · 🚗 alquiler a la primera parada (3 noches) · 🚗 a la segunda (3 noches) · 🚗 de vuelta al aeropuerto · ✈️ vuelo de regreso · 🚇 a casa.</div></div>
      <datalist id="dlAero">${opcionesAero()}</datalist>
      <div class="campo completo">${v.tramos.map((t, i) => filaTramo(t, i, v, F)).join('') || '<div class="info">Aún no hay tramos. Empieza añadiendo el primero.</div>'}${aviso}
      <div class="acciones" style="margin-top:8px;flex-wrap:wrap"><span class="sub" style="align-self:center">➕ Añadir tramo:</span>${Object.entries(MODOS).map(([k, [e, l]]) => `<button type="button" class="btn borde peq" data-act="tramoAdd" data-modo="${k}">${e} ${l}</button>`).join('')}
        ${v.tramos.length ? '' : '<button type="button" class="btn peq" data-act="tramoPlantilla">✨ Usar un ejemplo (metro, vuelo, alquiler y regreso)</button>'}</div></div>`;
  }
  function leer(root, v) {
    root.querySelectorAll('.tramo').forEach(el => {
      const t = v.tramos[+el.dataset.i]; if (!t) return;
      el.querySelectorAll('[data-t]').forEach(i => { t[i.dataset.t] = i.dataset.t === 'noches' ? Math.max(0, +i.value || 0) : (/^iata/.test(i.dataset.t) ? i.value.trim().toUpperCase() : i.value); });
      if (t.modo === 'publico') { t.billetes = t.billetes || {}; el.querySelectorAll('[data-bill]').forEach(i => { const b = (t.billetes[i.dataset.bill] = t.billetes[i.dataset.bill] || {}); b[i.dataset.b] = i.dataset.b === 'on' ? i.checked : i.value; }); }
    });
  }
  const edit = () => (S.vista === 'editar' ? S.borrador : viaje());
  const rep = () => { const y = document.getElementById('vista').scrollTop; render(); document.getElementById('vista').scrollTop = y; };
  ACT.tramoAdd = el => { leerForm(); const v = edit(); v.tramos = v.tramos || []; const ult = v.tramos[v.tramos.length - 1]; v.tramos.push(nuevo(el.dataset.modo, ult ? ult.a : v.origen)); if (el.dataset.modo === 'avion' && ult && ult.modo === 'avion') { /* vuelo de regreso: invierte el anterior */ } rep(); };
  ACT.tramoQuitar = el => { leerForm(); edit().tramos.splice(+el.dataset.i, 1); rep(); };
  ACT.tramoMover = el => { leerForm(); const T = edit().tramos, i = +el.dataset.i, j = i + (+el.dataset.d); if (j < 0 || j >= T.length) return; [T[i], T[j]] = [T[j], T[i]]; rep(); };
  ACT.tramoPlantilla = () => {
    leerForm(); const v = edit(), o = v.origen || 'Madrid';
    const mk = (modo, de, a, noches, extra) => Object.assign(nuevo(modo, de), { a, noches }, extra || {});
    v.tramos = [mk('publico', o, 'Aeropuerto de ' + o.split(',')[0], 0), mk('avion', 'Aeropuerto de ' + o.split(',')[0], 'Aeropuerto de Zúrich', 0), mk('alquiler', 'Aeropuerto de Zúrich', 'Rust', 3), mk('alquiler', 'Rust', 'Selva Negra', 3), mk('alquiler', 'Selva Negra', 'Aeropuerto de Zúrich', 0), mk('avion', 'Aeropuerto de Zúrich', 'Aeropuerto de ' + o.split(',')[0], 0), mk('publico', 'Aeropuerto de ' + o.split(',')[0], o, 0)];
    v.tramos[1].billetes = null; rep(); toast('✨ Ejemplo cargado: cámbialo a tu gusto');
  };

  // Convierte lo que escribas (código MAD, o «Madrid», «Zúrich», «Barajas»…) en un código de aeropuerto
  function resolverIata(txt) {
    const t = String(txt || '').trim(); if (!t) return '';
    if (/^[A-Za-z]{3}$/.test(t) && aeropuerto(t)) return t.toUpperCase();
    const n = normN(t.replace(/aeropuerto( internacional)?( de| del)?/gi, '')); if (!n) return '';
    const A = window.AEROPUERTOS || [];
    const por = f => { const l = A.filter(a => f(normN(a[2]), normN(a[1]))); return (l.find(a => a[6] === 'L') || l[0] || [])[0] || ''; };
    return por((c, nm) => c === n) || por((c, nm) => nm.includes(n)) || por((c, nm) => c.includes(n)) || '';
  }
  function panelVuelos(v) {
    const vs = v.tramos.map((t, i) => ({ t, i })).filter(x => x.t.modo === 'avion'); const F = fechas(v);
    return `<div class="panel"><h3 style="margin-top:0">🛫 Vuelos de tu recorrido</h3>${vs.length ? `<table class="tabla"><tbody>${vs.map(({ t, i }) => { const o = aeropuerto(t.iataDe), d = aeropuerto(t.iataA); return `<tr><td>${F[i] ? Calc.fecha(F[i]) : ''}</td><td><b>${esc(t.iataDe || '?')}</b> ${o ? esc(o.nombre) : '<span class="sub">sin aeropuerto</span>'}</td><td>→</td><td><b>${esc(t.iataA || '?')}</b> ${d ? esc(d.nombre) : '<span class="sub">sin aeropuerto</span>'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="sub">Tu recorrido no tiene vuelos.</p>'}
      <div class="acciones" style="margin-top:10px"><button class="btn sec peq" data-act="editar">✏️ Cambiar aeropuertos o fechas (en el recorrido)</button></div></div>`;
  }
  // ---------- Panel de la pestaña «Ruta y gasolina» en modo por tramos
  function panelRecorrido(v) {
    const F = fechas(v);
    return `<div class="panel"><h3 style="margin-top:0">🧩 Recorrido por tramos</h3><table class="tabla"><thead><tr><th>#</th><th>Fecha</th><th>Transporte</th><th>Desde → hasta</th><th class="num">Noches</th><th class="num">Coste</th></tr></thead><tbody>
      ${v.tramos.map((t, i) => { const k = (v.ruta && v.ruta.tramos || []).find(r => r.tramo === i); return `<tr><td>${i + 1}</td><td>${F[i] ? Calc.fecha(F[i]) : '—'}</td><td>${MODOS[t.modo][0]} ${MODOS[t.modo][1]}</td><td>${esc(t.de)} → ${esc(t.a)}${t.modo === 'avion' && t.iataDe ? ' <span class="sub">(' + esc(t.iataDe) + ' → ' + esc(t.iataA) + ')</span>' : ''}${k ? `<div class="sub" style="font-size:12px">${Math.round(k.km)} km · ${Math.floor(k.min / 60)} h ${Math.round(k.min % 60)} min</div>` : ''}</td><td class="num">${+t.noches || '—'}</td>
        <td class="num">${t.modo === 'publico' ? Calc.eur(costeTramo(t, v)) : esc(t.modo === 'avion' ? 'pestaña Vuelos' : t.modo === 'alquiler' ? 'pestaña Alquiler + gasolina' : t.modo === 'coche' ? 'gasolina' : '—')}</td></tr>`; }).join('')}
      </tbody></table><div class="acciones" style="margin-top:10px"><button class="btn sec peq" data-act="editar">✏️ Cambiar el recorrido</button></div></div>`;
  }
  window.Tramos = { resolverIata, panelVuelos, MODOS, BILL, enTramos, costePublico, costeTramo, precioBill, form, leer, aplicar, completarAeropuertos, calcularRuta, alquilerInfo, busquedasVuelo, fechas, texto, panelRecorrido, aeropuerto, esCoche };
})();
