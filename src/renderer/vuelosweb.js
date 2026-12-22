/* Búsqueda de vuelos baratos sin clave (Google Flights en ventana oculta): fechas flexibles, aeropuertos cercanos, chollos y comparación. */
/* global ProvUtil, S, ACT, bridge, Calc, Tramos, uid, esc, toast, guardar, viaje, repintar, autoKey */
(function () {
  const OPC0 = { flex: 1, cerca: true, directos: false, maxPrecio: '', orden: 'precio' };
  const opc = v => Object.assign({}, OPC0, v.vueloOpc || {});
  const sumaDias = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const mediana = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const minutos = t => { const m = String(t || '').match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/); return m ? (+m[1] || 0) * 60 + (+m[2] || 0) : null; };
  const hm = m => Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  const dia = f => new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

  function panelOpciones(v) {
    const o = opc(v), tr = Calc.enTramos(v);
    return `<div class="fila" style="margin-top:12px;flex-wrap:wrap;gap:10px" id="fVuelos">
      <label class="chip" style="flex:0 0 auto">📅 Fechas flexibles <select name="flex" style="margin-left:6px">${[0, 1, 2, 3].map(n => `<option value="${n}" ${+o.flex === n ? 'selected' : ''}>${n ? '± ' + n + ' día' + (n > 1 ? 's' : '') : 'solo mis fechas'}</option>`).join('')}</select></label>
      ${tr ? '' : `<label class="chip" style="flex:0 0 auto"><input type="checkbox" name="cerca" ${o.cerca ? 'checked' : ''}>Probar aeropuertos cercanos</label>`}
      <label class="chip" style="flex:0 0 auto"><input type="checkbox" name="directos" ${o.directos ? 'checked' : ''}>Solo vuelos directos</label>
      <label class="chip" style="flex:0 0 auto">Precio máximo total (€) <input type="number" name="maxPrecio" min="0" step="10" value="${esc(o.maxPrecio)}" style="width:90px;margin-left:6px"></label>
      <label class="chip" style="flex:0 0 auto">Ordenar <select name="orden" style="margin-left:6px"><option value="precio" ${o.orden === 'precio' ? 'selected' : ''}>Más barato primero</option><option value="rapido" ${o.orden === 'rapido' ? 'selected' : ''}>Más rápido primero</option><option value="salida" ${o.orden === 'salida' ? 'selected' : ''}>Por hora de salida</option></select></label></div>
      <div class="sub" style="font-size:12px;margin-top:6px">Se buscan los precios reales de Google Flights para ${Calc.grupo(v).adultos} adulto(s)${Calc.grupo(v).ninos ? ' y ' + Calc.grupo(v).ninos + ' niño(s)' : ''}; el precio mostrado es el total de todo el grupo. Cuantas más opciones, más tarda (hasta 14 búsquedas).</div>`;
  }
  function leerOpc(v) {
    const f = document.getElementById('fVuelos'); if (!f) return;
    const g = n => f.querySelector('[name=' + n + ']');
    v.vueloOpc = { flex: +g('flex').value || 0, cerca: g('cerca') ? g('cerca').checked : false, directos: g('directos').checked, maxPrecio: g('maxPrecio').value, orden: g('orden').value };
  }

  // Lista de búsquedas (ordenadas por importancia y recortadas a 14)
  function planBusquedas(v) {
    const o = opc(v), gr = Calc.grupo(v), base = [];
    if (Calc.enTramos(v)) Tramos.busquedasVuelo(v).forEach(b => base.push({ de: b.o, a: b.d, fecha: b.ida, vuelta: b.vuelta, tramo: true }));
    else {
      const ori = [ProvUtil.iata(v.iataOrigen, v.origen)], des = [ProvUtil.iata(v.iataDestino, (v.destinos || [])[0])];
      if (o.cerca && v.aeropuertos) { (v.aeropuertos.origen || []).slice(0, 3).forEach(a => !ori.includes(a.iata) && ori.push(a.iata)); (v.aeropuertos.destino || []).slice(0, 2).forEach(a => !des.includes(a.iata) && des.push(a.iata)); }
      ori.filter(Boolean).forEach(x => des.filter(Boolean).forEach(y => base.push({ de: x, a: y, fecha: v.ida, vuelta: v.vuelta || '' })));
    }
    const out = [];
    for (let k = 0; k <= (+o.flex || 0); k++) for (const s of (k ? [-k, k] : [0])) base.forEach(b => {
      const fecha = sumaDias(b.fecha, s); if (fecha < new Date().toISOString().slice(0, 10)) return;
      out.push({ ...b, fecha, vuelta: b.vuelta ? sumaDias(b.vuelta, s) : '', desp: s, adultos: gr.adultos, ninos: gr.ninos });
    });
    return out.slice(0, 14);
  }

  async function autoVuelosWeb(v) {
    if (!Calc.enTramos(v)) {
      if (!v.iataOrigen || !v.iataDestino) { await autoCodigos(v); await guardar(); } // eslint-disable-line no-undef
      if (!ProvUtil.iata(v.iataOrigen, v.origen) || !ProvUtil.iata(v.iataDestino, (v.destinos || [])[0])) throw new Error('No encontré aeropuertos. Escríbelos a mano en el panel «Aeropuertos» (código como MAD, o la ciudad).'); // eslint-disable-line no-undef
      if (!v.ida) throw new Error('Indica la fecha de ida.');
    } else if (!Tramos.busquedasVuelo(v).length) throw new Error('Tu recorrido no tiene vuelos con aeropuertos reconocidos. Revisa los códigos en el recorrido.');
    const o = opc(v); const bs = planBusquedas(v);
    if (!bs.length) throw new Error('Las fechas ya han pasado: elige fechas futuras.');
    const res = await bridge.vuelosWeb({ busquedas: bs });
    let items = [], tendencia = '', fallos = 0; const gr = Calc.grupo(v);
    res.forEach(r => {
      if (!r.lista.length) { fallos++; return; } if (r.tendencia && !tendencia) tendencia = r.tendencia;
      const b = r.b;
      r.lista.forEach(x => {
        const min = minutos(x.duracion);
        items.push({ id: uid(), cat: 'vuelo', nombre: `${x.aerolinea || 'Vuelo'} · ${b.de} → ${b.a}`, precio: x.precio, modo: 'total', precioTxt: (b.vuelta ? 'ida y vuelta, ' : 'solo ida, ') + 'todos los viajeros (' + (gr.adultos + gr.ninos) + ')',
          lineas: [`📅 ${dia(b.fecha)}${b.vuelta ? ' → ' + dia(b.vuelta) : ''}`, `🛫 ${x.sale} → 🛬 ${x.llega}`, `⏱️ ${x.duracion || '—'} · ${x.escalas === 0 ? 'Directo' : x.escalas + ' escala' + (x.escalas > 1 ? 's' : '')}`],
          etiquetas: [x.escalas === 0 ? ['Directo', 'verde'] : null, b.desp ? ['Otra fecha: ' + (b.desp > 0 ? '+' : '') + b.desp + ' d', ''] : null].filter(Boolean),
          url: r.url, fecha: b.fecha, hora: `${x.sale} – ${x.llega}`, proveedor: 'Google Flights', duracionMin: min, vueloMin: min, _desp: b.desp, _ruta: b.de + b.a, _esc: x.escalas, _vuelta: b.vuelta,
          notas: b.vuelta ? 'Vuelta: ' + b.vuelta : '' });
      });
    });
    if (!items.length) throw new Error('Google Flights no devolvió resultados' + (fallos ? ' (' + fallos + ' búsquedas sin respuesta)' : '') + '. Prueba otra vez en un momento, o usa los enlaces de comparación de abajo.');
    if (o.directos) items = items.filter(i => i._esc === 0);
    if (+o.maxPrecio) items = items.filter(i => i.precio <= +o.maxPrecio);
    // Chollos y ahorro frente a las fechas elegidas
    const porRuta = {}; items.forEach(i => (porRuta[i._ruta] = porRuta[i._ruta] || []).push(i));
    const baseMin = {}; items.filter(i => !i._desp).forEach(i => { baseMin[i._ruta] = Math.min(baseMin[i._ruta] ?? 1e9, i.precio); });
    Object.entries(porRuta).forEach(([r, l]) => {
      const med = mediana(l.map(i => i.precio)), min = Math.min(...l.map(i => i.precio));
      l.forEach(i => {
        if (l.length >= 4 && i.precio <= med * 0.85) i.etiquetas.unshift(['💰 Chollo: ' + Math.round((1 - i.precio / med) * 100) + ' % bajo la media', 'naranja']);
        if (i.precio === min) i.etiquetas.unshift(['🏆 El más barato', 'verde']);
        if (i._desp && baseMin[r] != null && i.precio < baseMin[r]) i.etiquetas.push(['Ahorras ' + Calc.eur(baseMin[r] - i.precio) + ' vs tus fechas', 'naranja']);
      });
    });
    const ord = { precio: (a, b) => a.precio - b.precio, rapido: (a, b) => (a.duracionMin ?? 1e9) - (b.duracionMin ?? 1e9), salida: (a, b) => String(a.hora).localeCompare(String(b.hora)) }[o.orden];
    items.sort(ord);
    const precios = items.map(i => i.precio), min = Math.min(...precios), med = mediana(precios);
    const comp = comparadores(v);
    return { items, fuente: 'Google Flights', nota: `${res.length} búsquedas · desde ${Calc.eur(min)} (media ${Calc.eur(med)})${tendencia ? ' · ' + tendencia : ''}`, extraHtml: comp };
  }
  function comparadores(v) {
    const bs = planBusquedas(Object.assign({}, v, { vueloOpc: { flex: 0, cerca: false } })).slice(0, 1); if (!bs.length) return '';
    const b = bs[0], f = x => x.replace(/-/g, ''), f2 = x => x.slice(2).replace(/-/g, ''), ad = b.adultos, ni = b.ninos;
    const sky = `https://www.skyscanner.es/transporte/vuelos/${b.de.toLowerCase()}/${b.a.toLowerCase()}/${f2(b.fecha)}/${b.vuelta ? f2(b.vuelta) + '/' : ''}?adultsv2=${ad}&childrenv2=${Array(ni).fill(8).join('|')}&currency=EUR`;
    const kay = `https://www.kayak.es/flights/${b.de}-${b.a}/${b.fecha}${b.vuelta ? '/' + b.vuelta : ''}/${ad}adults${ni ? '/children' + '-11'.repeat(ni) : ''}?sort=price_a`;
    const mom = `https://www.momondo.es/flight-search/${b.de}-${b.a}/${b.fecha}${b.vuelta ? '/' + b.vuelta : ''}/${ad}adults${ni ? '/children' + '-11'.repeat(ni) : ''}?sort=price_a`;
    return `<div class="panel" style="margin-top:12px"><b>🔎 Compara en otras webs (con tus fechas y viajeros)</b><div class="acciones" style="margin-top:8px">${[['Skyscanner', sky], ['Kayak', kay], ['Momondo', mom]].map(([n, u]) => `<button class="btn sec peq" data-act="abrir" data-url="${esc(u)}" data-titulo="${n}">${n}</button>`).join('')}</div>
      <div class="sub" style="font-size:12px;margin-top:6px">Consejo: las low cost (Ryanair, Vueling, easyJet…) cobran maleta y asientos juntos aparte; súmalo como coste extra si lo necesitas.</div></div>`;
  }
  ACT.vuelosOpc = async () => { const v = viaje(); leerOpc(v); await guardar(); };
  window.VuelosWeb = { panelOpciones, leerOpc, autoVuelosWeb, opc };
})();
