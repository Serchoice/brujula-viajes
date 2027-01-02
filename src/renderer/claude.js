'use strict';
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, uid, toast, modal, confirmar, $, Calc, Temas, Conocidos, FormsExtra, ProvUtil, aj */
// Pestaña «🤖 Pedir a Claude»: UNA sola petición con todo lo que necesita el viaje (alojamiento por paradas, vuelos desde el aeropuerto,
// coche, traslados, actividades, rutas, restaurantes, cupones y chollos). Se abre Claude de escritorio con la petición, se pega su respuesta
// y la app la convierte en opciones que se pueden ELEGIR para sumarlas al presupuesto.
const ClaudeCopia = (() => {
  const fe = d => (d ? Calc.fecha(d) : '—');
  const hoyTxt = () => new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const destAct = v => ((v.destinos || []).filter(Boolean)[0]) || '';

  const SECC = [
    { k: 'alojamiento', h: 'ALOJAMIENTO', cat: 'alojamiento', modo: 'total', aplica: () => true },
    { k: 'vuelos', h: 'VUELOS', cat: 'vuelo', modo: 'total', aplica: v => Calc.usa(v, 'avion') },
    { k: 'coche', h: 'COCHE DE ALQUILER', cat: 'coche', modo: 'total', aplica: v => Calc.usa(v, 'alquiler') },
    { k: 'traslados', h: 'TRASLADOS', cat: 'traslado', modo: 'total', aplica: v => !Calc.enTramos(v) && Calc.usa(v, 'avion', 'tren', 'ave') },
    { k: 'actividades', h: 'ACTIVIDADES Y ENTRADAS', cat: 'actividad', modo: 'total', aplica: () => true },
    { k: 'naturaleza', h: 'RUTAS Y NATURALEZA', cat: 'actividad', modo: 'total', aplica: v => v.quiereRutas !== false },
    { k: 'comida', h: 'RESTAURANTES Y BARES', cat: 'comida', modo: 'persona', aplica: v => v.quiereComida !== false },
    { k: 'ideas', h: 'IDEAS DEL VIAJE TEMÁTICO', cat: 'actividad', modo: 'persona', aplica: v => !!(window.Temas && Temas.tema && Temas.tema(v)) },
    { k: 'cupones', h: 'CUPONES Y CHOLLOS', cat: null, aplica: () => true },
    { k: 'seguro', h: 'SEGURO DE VIAJE', cat: 'seguro', modo: 'total', aplica: () => true, defOff: true },
    { k: 'docs', h: 'DOCUMENTACIÓN Y REQUISITOS DE ENTRADA', cat: null, aplica: () => true, defOff: true },
    { k: 'extras', h: 'EXTRAS DE MI MATERIAL', cat: 'actividad', modo: 'total', aplica: () => false }
  ];
  // Secciones normales: activas salvo que se desmarquen. «Seguro» y «Documentación»: apagadas salvo que se marquen (o se pidan en el cuestionario)
  const activa = (v, x) => { const s = v.claudeSel || {}; return x.defOff ? s[x.k] === true : s[x.k] !== false; };
  const seleccion = v => SECC.filter(x => x.aplica(v) && activa(v, x));

  // ---------- Texto de la petición
  const aeroTxt = (iata, ciudad) => {
    const c = String(iata || '').toUpperCase(); const a = (window.AEROPUERTOS || []).find(x => x[0] === c);
    return a ? `${a[1].replace(/ (International )?Airport$/i, '')} (${c})${a[2] ? ', ' + a[2] : ''}` : (c ? c : `el aeropuerto internacional mejor conectado cerca de ${ciudad || 'allí'}`);
  };
  function iatas(v) {
    let o = v.iataOrigen, d = v.iataDestino;
    try { if (!o && window.ProvUtil) o = ProvUtil.iata('', v.origen); if (!d && window.ProvUtil) d = ProvUtil.iata('', destAct(v)); } catch (e) { /* sin tabla */ }
    return [o, d];
  }

  function resumenViaje(v) {
    const ps = Calc.paradas(v), g = Calc.grupo(v), dests = (v.destinos || []).filter(Boolean), tema = window.Temas && Temas.tema ? Temas.tema(v) : null;
    const elegidos = Calc.unicos((v.items || []).filter(i => i.estado === 'elegida' || i.estado === 'reservada'));
    return `## MI VIAJE
- Nombre: ${v.nombre || '(sin nombre)'}
- Vivo en: ${v.origen || '—'} (es mi ciudad de residencia, NO el punto de partida de los vuelos)
- Destino(s): ${dests.join(' → ') || '—'}
- Fechas: ${fe(v.ida)} → ${fe(v.vuelta)} (${Calc.noches(v)} noches)
${ps.length > 1 ? ps.map(p => `  · ${p.destino}: ${p.noches ? p.noches + ' noches (' + fe(p.ida) + ' → ' + fe(p.vuelta) + ')' : 'solo de paso'}`).join('\n') + '\n' : ''}- Viajamos: ${Calc.txtGrupo(v)}, ${g.habs} habitación(es)
- Transporte: ${Calc.txtTransportes(v)}${tema ? '\n- Temática: ' + tema.nombre : ''}${v.presupuestoMax ? '\n- Presupuesto máximo total: ' + v.presupuestoMax + ' €' : ''}${v.notas ? '\n- Notas: ' + v.notas : ''}${elegidos.length ? '\n- Ya elegido o reservado: ' + elegidos.map(i => i.concepto + (i.paradaNombre ? ' (' + i.paradaNombre + ')' : '')).slice(0, 12).join('; ') : ''}`;
  }


  // ---------- Cuestionario detallado para ajustar la petición (se guarda en v.claudeQ y se añade a la petición como «MIS PREFERENCIAS»)
  const SINO = { '': 'Indiferente', si: 'Sí', no: 'No' };
  const Q = [
    { t: '🎯 Prioridades', c: [
      { k: 'prioridad', l: 'Qué pesa más al elegir', tipo: 'sel', o: { '': 'Equilibrado', precio: 'El precio más bajo', calidad: 'Buena calidad/precio', comodidad: 'Comodidad y cercanía', experiencia: 'Vivir la experiencia (lo mejor aunque cueste más)' } },
      { k: 'ritmo', l: 'Ritmo del viaje', tipo: 'sel', o: { '': 'Indiferente', tranquilo: 'Tranquilo, pocas cosas al día', medio: 'Medio', intenso: 'Intenso, aprovechar cada día' } },
      { k: 'imprescindibles', l: 'Lugares o actividades IMPRESCINDIBLES', tipo: 'txt', ph: 'Ej.: Europa-Park, Selva Negra, Triberg…' },
      { k: 'evitar', l: 'Cosas que NO quiero', tipo: 'txt', ph: 'Ej.: madrugar mucho, multitudes, conducir de noche…' } ] },
    { t: '🏨 Alojamiento', c: [
      { k: 'presNoche', l: 'Precio máximo por noche (€)', tipo: 'num' },
      { k: 'lugarPie', l: 'Quiero poder ir ANDANDO a…', tipo: 'inp', ph: 'Ej.: Europa-Park, Rust' },
      { k: 'pieMax', l: 'Distancia máxima a pie', tipo: 'sel', o: { '': 'La menor posible', 500: 'Hasta 500 m', 1000: 'Hasta 1 km', 2000: 'Hasta 2 km', 3000: 'Hasta 3 km' } },
      { k: 'cancel', l: 'Cancelación gratuita', tipo: 'sel', o: { '': 'Indiferente', si: 'Obligatoria', pref: 'Preferible' } },
      { k: 'aloj', l: 'Debe tener', tipo: 'chk', o: { desayuno: 'Desayuno incluido', parking: 'Parking', cocina: 'Cocina', cuna: 'Cuna', aire: 'Aire acondicionado', comunicadas: 'Habitaciones comunicadas / familiar', lavadora: 'Lavadora' } } ] },
    { t: '🎟️ Actividades y entradas', c: [
      { k: 'entradas', l: 'Sobre las entradas', tipo: 'chk', o: { combinadas: 'Entradas combinadas o tarjeta turística', antelacion: 'Comprar con antelación (más baratas)', fast: 'Acceso rápido / sin colas', familiar: 'Tarifa familiar o infantil', parking: 'Incluir el parking o aparcamiento y su precio' } },
      { k: 'horario', l: 'Horario preferido', tipo: 'sel', o: { '': 'Indiferente', madrugador: 'Madrugador (abrir y llegar pronto)', tranquilo: 'Tranquilo (salir tarde)' } } ] },
    { t: '🚗 Transporte', c: [
      { k: 'vuelos', l: 'Vuelos', tipo: 'chk', o: { directo: 'Solo directos', equipaje: 'Con maleta facturada', horario: 'Evitar horarios de madrugada', flex: 'Mirar ±3 días' } },
      { k: 'cambio', l: 'Coche de alquiler: cambio', tipo: 'sel', o: { '': 'Indiferente', manual: 'Manual', auto: 'Automático' } },
      { k: 'coche', l: 'Coche de alquiler', tipo: 'chk', o: { segundo: 'Segundo conductor', sillas: 'Sillas infantiles', fianza: 'Fianza baja o sin fianza', km: 'Kilometraje ilimitado' } },
      { k: 'kmExtra', l: 'Km intermedios que estimo con el coche', tipo: 'num' } ] },
    { t: '🍽️ Comidas y familia', c: [
      { k: 'presComida', l: 'Presupuesto por persona en comida y cena (€)', tipo: 'num' },
      { k: 'dietas', l: 'Alergias, dietas o gustos de la familia', tipo: 'txt', ph: 'Ej.: un niño no come picante; preferimos comida local…' },
      { k: 'familia', l: 'Niños, movilidad o salud a tener en cuenta', tipo: 'txt', ph: 'Ej.: carrito, edades, altura mínima en atracciones…' } ] },
    { t: '➕ Otras peticiones', c: [
      { k: 'pideSeguro', l: 'Comparar seguros de viaje', tipo: 'chk1' },
      { k: 'pideDocs', l: 'Decirme qué documentación y autorizaciones necesito (pasaporte, ETA…)', tipo: 'chk1' },
      { k: 'notas', l: 'Cualquier otra cosa que deba saber', tipo: 'txt', ph: 'Lo que quieras añadir…' } ] }
  ];
  const valQ = (q, c) => {
    const x = q[c.k];
    if (c.tipo === 'chk') return (Array.isArray(x) ? x : []).map(k => c.o[k]).filter(Boolean).join(', ');
    if (c.tipo === 'chk1') return x ? 'sí' : '';
    if (c.tipo === 'sel') return x ? (c.o[x] || '') : '';
    return String(x ?? '').trim();
  };
  function txtPreferencias(v) {
    const q = v.claudeQ; if (!q) return '';
    const lin = [];
    for (const g of Q) for (const c of g.c) {
      const x = valQ(q, c); if (!x || c.tipo === 'chk1' || (c.k === 'pieMax' && !q.lugarPie)) continue;
      const sfx = c.k === 'presNoche' || c.k === 'presComida' ? ' €' : c.k === 'kmExtra' ? ' km' : '';
      lin.push(`- ${c.l}: ${x}${sfx}`);
    }
    if (q.pideSeguro) lin.push('- Incluye la sección de SEGURO DE VIAJE.');
    if (q.pideDocs) lin.push('- Incluye la sección de DOCUMENTACIÓN Y REQUISITOS DE ENTRADA.');
    return lin.length ? `\n## MIS PREFERENCIAS PARA ESTA BÚSQUEDA (tenlas en cuenta en TODAS las secciones y prioriza según ellas)\n${lin.join('\n')}\n` : '';
  }
  ACT.ccCuestionario = () => {
    const v = viaje(), q = Object.assign({ lugarPie: (v.refAloj && v.refAloj.texto) || '', kmExtra: v.kmExtra || '', presNoche: v.precioModo === 'rango' ? v.precioMax : '', prioridad: v.precioModo === 'calidad' ? 'calidad' : '' }, v.claudeQ || {});
    const campo = c => {
      const x = q[c.k], n = 'q_' + c.k;
      if (c.tipo === 'sel') return `<div class="campo"><label class="titulo">${esc(c.l)}</label><select name="${n}">${Object.entries(c.o).map(([k, l]) => `<option value="${esc(k)}" ${String(x ?? '') === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
      if (c.tipo === 'chk') return `<div class="campo completo"><label class="titulo">${esc(c.l)}</label><div class="chips">${Object.entries(c.o).map(([k, l]) => `<label class="chip"><input type="checkbox" name="${n}" value="${esc(k)}" ${(x || []).includes(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div></div>`;
      if (c.tipo === 'chk1') return `<div class="campo completo"><label class="chip"><input type="checkbox" name="${n}" ${x ? 'checked' : ''}>${esc(c.l)}</label></div>`;
      if (c.tipo === 'txt') return `<div class="campo completo"><label class="titulo">${esc(c.l)}</label><textarea name="${n}" rows="2" placeholder="${esc(c.ph || '')}">${esc(x || '')}</textarea></div>`;
      return `<div class="campo"><label class="titulo">${esc(c.l)}</label><input type="${c.tipo === 'num' ? 'number' : 'text'}" ${c.tipo === 'num' ? 'min="0" step="1"' : ''} name="${n}" value="${esc(x ?? '')}" placeholder="${esc(c.ph || '')}"></div>`;
    };
    const m = modal(`<h2>🧭 Cuestionario para ajustar la petición a Claude</h2><div class="sub">Responde solo lo que te importe; lo que dejes en blanco no se pide. Lo que marques se añade al texto que se envía a Claude y orienta TODAS las secciones.</div>
      <form id="fCcQ" style="max-height:62vh;overflow:auto;margin-top:10px">${Q.map(g => `<h3 style="margin:14px 0 6px">${g.t}</h3><div class="form">${g.c.map(campo).join('')}</div>`).join('')}</form>
      <div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn" data-r="1">💾 Guardar cuestionario</button></div>`);
    m.querySelector('.modal').style.width = 'min(900px,95vw)';
    m.querySelector('[data-r="0"]').onclick = () => m.remove();
    m.querySelector('[data-r="1"]').onclick = async () => {
      const f = m.querySelector('#fCcQ'), out = {};
      for (const g of Q) for (const c of g.c) {
        const els = [...f.querySelectorAll(`[name="q_${c.k}"]`)];
        if (c.tipo === 'chk') out[c.k] = els.filter(e => e.checked).map(e => e.value);
        else if (c.tipo === 'chk1') out[c.k] = !!(els[0] && els[0].checked);
        else out[c.k] = els[0] ? els[0].value : '';
      }
      v.claudeQ = out; v.claudeSel = v.claudeSel || {};
      v.claudeSel.seguro = !!out.pideSeguro; v.claudeSel.docs = !!out.pideDocs;
      if (+out.kmExtra > 0) v.kmExtra = +out.kmExtra;
      await guardar(); m.remove(); render(); toast('✅ Cuestionario guardado: se añadirá a la petición', 5000);
    };
  };

  const ENCARGO = {
    alojamiento(v) {
      const ps = Calc.paradas(v), ser = (v.servicios || []).map(k => Calc.SERV[k]).filter(Boolean);
      const cod = ((window.Conocidos && Conocidos.codigos()) || []).find(c => /quehoteles/i.test(c.sitio));
      const paradas = (ps.length ? ps : [{ destino: destAct(v), noches: Calc.noches(v), ida: v.ida, vuelta: v.vuelta }]).filter(p => p.noches);
      return `Busca alojamiento para ${paradas.length > 1 ? 'CADA parada (una tabla por parada, cada una con su encabezado «### Alojamiento en NOMBRE»)' : 'el destino'}:
${paradas.map(p => `- ${p.destino}: ${p.noches} noches (${fe(p.ida)} → ${fe(p.vuelta)})`).join('\n')}
Tipo: ${Calc.tiposAloj(v).map(k => Calc.ALOJ[k] || k).join(', ') || 'cualquiera'}. ${ser.length ? (v.serviciosModo === 'obligatorio' ? 'Servicios OBLIGATORIOS: ' : 'Servicios preferentes: ') + ser.join(', ') + '.' : ''} ${v.refAloj && v.refAloj.lat ? `IMPORTANTE, distancia: prioriza los alojamientos más cercanos a «${v.refAloj.texto}» (idealmente llegar ANDANDO). Incluye una columna «Distancia a pie a ${v.refAloj.nombre}» con la distancia REAL por calles y minutos andando según Google Maps (no en línea recta), ordena de menor a mayor distancia y descarta los que estén a más de 5 km.` : ''} ${v.precioModo === 'calidad' ? 'Precio: busco buena relación calidad/precio (ni el más barato ni de lujo; valoración de 8 o más y buen precio para lo que ofrece).' : ''} ${v.precioModo === 'rango' ? `Precio: entre ${v.precioMin || 0} y ${v.precioMax || '∞'} € por noche.` : ''}
Compara Booking, Quehoteles.com, Airbnb, Trivago, Google Hoteles y la web oficial de cada alojamiento; incluye pueblos cercanos si salen mejor de precio. Columnas: Opción | Tipo | Localidad y km al centro | Valoración | Servicios | Cancelación | Precio total (€) | Dónde está más barato | Enlace.
${cod ? `Revisa si el código ${cod.codigo} (${cod.descuento}, sin verificar) funciona en Quehoteles y, si sí, da el precio con él.` : ''}`;
    },
    vuelos(v) {
      const [o, d] = iatas(v);
      return `Busca los vuelos más baratos desde el AEROPUERTO ${aeroTxt(o, v.origen)} (NO busques desde la ciudad de ${v.origen || 'residencia'}: sale desde ese aeropuerto) hasta el aeropuerto ${aeroTxt(d, destAct(v))}, ida ${fe(v.ida)} y vuelta ${fe(v.vuelta)}, para ${Calc.txtGrupo(v)}.
Mira Google Flights, Skyscanner, Kayak y Momondo. Incluye ±3 días y aeropuertos cercanos solo si ahorran de verdad. Columnas: Opción (aerolínea y ruta) | Ida (horario) | Vuelta (horario) | Escalas y duración | Equipaje incluido | Precio total (€) para todo el grupo | Dónde se compra más barato | Enlace. Marca los chollos.`;
    },
    coche(v) {
      const a = v.alquilerIda || v.ida, b = v.alquilerVuelta || v.vuelta, [, d] = iatas(v);
      return `Busca coche de alquiler con recogida en ${v.alquilerLugar === 'origen' ? (v.origen || 'el origen') : (v.transporte === 'avion' && d ? 'el aeropuerto ' + aeroTxt(d, destAct(v)) : destAct(v))}, del ${fe(a)} al ${fe(b)}${v.vehiculoTipo ? ', tipo ' + v.vehiculoTipo : ''}, para ${Calc.txtGrupo(v)} con equipaje.
Compara Kayak, DiscoverCars, Rentalcars y agencias locales. Columnas: Opción (agencia y modelo) | Fianza | Kilometraje | Combustible | Cancelación | Precio total (€) con tasas y seguro | Enlace. Avísame de recargos.`;
    },
    traslados(v) {
      const al = Calc.unicos((v.items || []).filter(i => i.cat === 'alojamiento' && ['elegida', 'reservada'].includes(i.estado)))[0] || {}, [o, d] = iatas(v);
      return `Cómo llegar del aeropuerto/estación de salida (${aeroTxt(o, v.origen)}) y del de llegada (${aeroTxt(d, destAct(v))}) a ${al.concepto ? al.concepto : destAct(v)}. Compara taxi/VTC, tren/metro, autobús y shuttle para ${Calc.txtGrupo(v)}. Columnas: Opción | Tramo | Tiempo | Horarios o frecuencia | Precio total (€) para el grupo | Enlace.`;
    },
    actividades(v) {
      const t = window.Temas && Temas.tema ? Temas.tema(v) : null, ya = (v.items || []).filter(i => i.cat === 'actividad').map(i => i.concepto).slice(0, 10);
      return `Propón actividades y entradas en ${(v.destinos || []).filter(Boolean).join(' y ')} para ${fe(v.ida)} → ${fe(v.vuelta)}, para ${Calc.txtGrupo(v)}${t ? ', temática ' + t.nombre : ''}. ${ya.length ? 'Ya tengo: ' + ya.join('; ') + '.' : ''} Incluye atracciones, visitas guiadas, espectáculos, planes en familia y alternativas de lluvia; mira entradas combinadas y tarjetas turísticas. Columnas: Opción | Qué es | Duración | Horario (comprueba que abre en mis fechas) | Precio total (€) para mi grupo | Enlace oficial de compra.`;
    },
    naturaleza(v) {
      const p = window.FormsExtra && FormsExtra.prefN ? FormsExtra.prefN(v) : {};
      return `Rutas y rincones naturales cerca de ${(v.destinos || []).filter(Boolean).join(' y ')}${p.maxKm ? ', de hasta ' + p.maxKm + ' km andando' : ''}, dificultad ${({ familiar: 'fácil para familia con niños', moderada: 'moderada', forma: 'exigente' })[p.dificultad] || 'familiar'}${p.tipos && p.tipos.length ? ', me interesan: ' + p.tipos.join(', ') : ''}, radio ${p.radio || 25} km. Mira Wikiloc, AllTrails, turismo y YouTube. Columnas: Opción | Distancia | Desnivel | Duración | Dificultad | Km en coche desde el alojamiento | Aparcamiento | Apta para niños | Precio total (€) (0 si es gratis) | Enlace (y vídeo si hay).`;
    },
    comida(v) {
      const p = window.FormsExtra && FormsExtra.prefC ? FormsExtra.prefC(v) : {}, dd = (p.dietas || []).join(', ');
      return `Sitios para comer en ${(v.destinos || []).filter(Boolean).join(' y ')}: ${(p.tipos || []).includes('bar') ? 'restaurantes y bares' : 'restaurantes'}${p.precio && p.precio !== 'indiferente' ? ', precio ' + p.precio : ''}${dd ? ', con opciones ' + dd : ''}${p.ninos ? ', buenos para niños' : ''}, a menos de ${p.radio || 2} km del ${p.desde === 'alojamiento' ? 'alojamiento' : 'centro'}. Dame 3 de desayuno, 5 de comida y 5 de cena. Columnas: Opción | Tipo de cocina | Teléfono | Web o carta | Distancia | Horario y día de cierre | ¿Reservar? | Precio medio por persona (€) | Enlace.`;
    },
    ideas(v) {
      const t = window.Temas && Temas.tema ? Temas.tema(v) : null;
      return `Ideas para un viaje temático${t ? ' de «' + t.nombre + '»' : ''} en ${(v.destinos || []).filter(Boolean).join(' y ')}, en mis fechas: eventos puntuales, rutas y visitas guiadas, lugares imprescindibles, locales temáticos y lo que cuentan viajeros en foros, redes y YouTube. Columnas: Opción | Qué es | Fecha o disponibilidad | Precio por persona (€) | Enlace de entradas.`;
    },
    seguro(v) {
      const g = Calc.grupo(v), dests = (v.destinos || []).filter(Boolean).join(' y ');
      return `Compara seguros de viaje para ${Calc.txtGrupo(v)} a ${dests || 'mi destino'}, del ${fe(v.ida)} al ${fe(v.vuelta)} (${Calc.noches(v)} noches), saliendo de España como residente español${v.ambito === 'internacional' ? ' (viaje al extranjero)' : ''}. Mira aseguradoras y comparadores (IATI, Intermundial, Allianz, Mondial, Chapka, OCU, seguros de tarjeta o de banco que ya pueda tener). Cubre asistencia médica, cancelación, equipaje y repatriación${(v.items || []).some(i => i.cat === 'coche') ? ', y el alquiler de coche' : ''}. Columnas: Opción (aseguradora y plan) | Coberturas clave | Asistencia médica (€) | Cancelación | Franquicia o exclusiones | Precio total (€) para el grupo | Enlace.`;
    },
    docs(v) {
      const dests = (v.destinos || []).filter(Boolean).join(' y ');
      return `Dime qué documentación necesito para viajar a ${dests || 'mi destino'} siendo ciudadano ESPAÑOL con ${Calc.txtGrupo(v)} (menores incluidos): ¿basta el DNI o hace falta pasaporte? vigencia mínima, visado o autorización electrónica (ETIAS, ETA, ESTA, eTA…), su precio y dónde solicitarla, permiso de conducir internacional o requisitos de coche de alquiler, tarjeta sanitaria europea, vacunas y requisitos para menores. Fuentes oficiales (Ministerio de Exteriores, web del país). Columnas: Requisito | ¿Obligatorio? | Detalle | Coste (€) | Dónde tramitarlo | Enlace. Si un requisito es de pago y lo puedo añadir al presupuesto, di el importe total para todo el grupo.`;
    },
    cupones(v) {
      const dests = (v.destinos || []).filter(Boolean), cods = (window.Conocidos && Conocidos.codigos()) || [], alo = (window.Conocidos && Conocidos.alojamientos(v)) || [];
      const elegidos = Calc.unicos((v.items || []).filter(i => ['alojamiento', 'actividad', 'comida', 'coche', 'vuelo', 'tren'].includes(i.cat) && i.estado !== 'opcion'));
      return `CUPONES: busca códigos de descuento y promociones REALES y VIGENTES (webs de cupones, foros, blogs, turismo oficial y publicaciones públicas de creadores) para alojamiento, actividades, restaurantes, coche, trenes/vuelos y tarjetas turísticas en ${dests.join(' / ') || 'mi destino'}. ${elegidos.length ? 'Mira primero lo ya elegido: ' + elegidos.map(i => i.concepto).slice(0, 10).join('; ') + '.' : ''}
Pistas que ya conozco (verifícalas): ${cods.map(c => `${c.codigo} en ${c.sitio} (${c.descuento}, ${c.creador})`).join('; ') || 'ninguna'}${alo.length ? '; ' + alo.map(a => a.nombre + ' ≈' + a.precioNoche + ' €/noche').join('; ') : ''}. Descarta lo caducado o de hace más de 12 meses. Columnas: Opción (categoría y para qué) | Código o promoción (el código entre comillas invertidas \`CODIGO\`) | Descuento | Condiciones | Caduca | Fiabilidad | Enlace.
CHOLLOS: busca (Viajeros Piratas, Chollometro viajes, Secret Flying, Skyscanner «a cualquier sitio», ofertas flash) chollos y errores de tarifa ${v.origen ? 'desde ' + v.origen : ''} que mejoren mi plan o sirvan para las mismas fechas a destinos parecidos. Columnas: Opción | Fechas | Precio (€) | Ahorro frente a lo normal | Caduca | Enlace.`;
    }
  };

  function peticion(v) {
    v = v || viaje(); const sel = seleccion(v);
    return `Necesito tu ayuda para organizar este viaje. Busca en internet información ACTUAL y compruébala (hoy es ${hoyTxt()}). Es una sola petición con varias secciones; contéstalas todas.

${resumenViaje(v)}
${txtPreferencias(v)}${(v.claudeSel || {}).material === false ? '' : (window.Material ? '\n' + Material.txtPeticion(v) + '\n' : '')}
## LO QUE NECESITO
${sel.map((s, i) => `### Sección ${i + 1}: ${s.h}\n${ENCARGO[s.k](v)}`).join('\n\n')}

## FORMATO OBLIGATORIO DE LA RESPUESTA
- Para cada sección usa EXACTAMENTE un encabezado «## SECCIÓN N: NOMBRE» (el mismo número y nombre que te he dado) y debajo UNA tabla Markdown por bloque (nunca listas).
- La primera columna se llama «Opción» y lleva el nombre concreto. Incluye una columna «Precio total (€)» con solo el número y el símbolo € (total del grupo y de mis fechas; en restaurantes, el precio medio por persona) y una columna «Enlace» con la URL directa y completa.
- Máximo 6 filas por tabla, ordenadas de mejor a peor relación calidad-precio. No inventes datos: si no has podido comprobar algo, escribe «no comprobado».
- Termina con «## RECOMENDACIÓN»: la combinación más barata y la de mejor calidad-precio, con el coste total estimado.`;
  }

  function peticionChollos() {
    const a = aj ? aj() : {};
    return `Necesito ideas de destino y chollos de viaje. Busca en internet información ACTUAL y compruébala (hoy es ${hoyTxt()}). Salgo desde ${a.origenHabitual || 'España'}. Busca en Viajeros Piratas, Chollometro (viajes), Secret Flying, Skyscanner «a cualquier sitio» y ofertas flash: chollos, errores de tarifa y escapadas baratas de los próximos 3 meses (y fines de semana largos o puentes). Tabla: Destino | Fechas | Precio por persona | Ahorro frente a lo normal | Caduca | Enlace | Por qué merece la pena. Añade 3 ideas de viajes temáticos con buen precio y termina con tu top 5 para una familia de 4.`;
  }

  // ---------- Lectura de la respuesta de Claude
  const TIPO_DE = [[/recomend/i, 'reco'], [/seguro/i, 'seguro'], [/document|requisit|pasaporte|visado/i, 'docs'], [/aloj/i, 'alojamiento'], [/vuelo/i, 'vuelos'], [/traslad/i, 'traslados'], [/coche|alquiler/i, 'coche'], [/actividad|entrada/i, 'actividades'], [/ruta|natur/i, 'naturaleza'], [/restaur|comida|bar/i, 'comida'], [/ideas|tem[aá]tic/i, 'ideas'], [/cup[oó]n|chollo|descuent/i, 'cupones'], [/extra|mi material/i, 'extras']];
  const tipoDe = t => { for (const [re, k] of TIPO_DE) if (re.test(t)) return k; return null; };
  function parse(texto) {
    const L = String(texto || '').split(/\r?\n/), bloques = []; let tipo = null, titulo = '', sub = '', buf = [], i = 0;
    const flush = () => { if (buf.join('').trim()) bloques.push({ kind: 'texto', tipo, titulo, sub, md: buf.join('\n') }); buf = []; };
    const fila = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    while (i < L.length) {
      const l = L[i];
      const h2 = /^\s*##\s+(.*)/.exec(l), h3 = /^\s*###\s+(.*)/.exec(l);
      if (h3 && !/^\s*####/.test(l)) { flush(); sub = h3[1].trim(); i++; continue; }
      if (h2) { flush(); titulo = h2[1].replace(/\*+/g, '').trim(); tipo = tipoDe(titulo) || tipo; sub = ''; bloques.push({ kind: 'titulo', tipo, titulo }); i++; continue; }
      if (/^\s*\|/.test(l) && i + 1 < L.length && /^\s*\|[\s:|-]+\|?\s*$/.test(L[i + 1])) {
        flush(); const cab = fila(l); i += 2; const filas = [];
        while (i < L.length && /^\s*\|/.test(L[i])) filas.push(fila(L[i++]));
        bloques.push({ kind: 'tabla', tipo, titulo, sub, cab, filas }); continue;
      }
      buf.push(l); i++;
    }
    flush(); return bloques;
  }

  // ---------- Markdown ligero
  function inline(x) {
    return esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, (m, c) => `<code>${c}</code> <button class="btn sec peq" data-act="ccCodigo" data-cod="${c}">📋</button>`)
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, tx, u) => `<a href="#" data-act="abrir" data-url="${u}" data-titulo="Enlace">${tx}</a>`).replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, a, u) => `${a}<a href="#" data-act="abrir" data-url="${u}" data-titulo="Enlace">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 36)}…</a>`);
  }
  const mdTexto = t => String(t || '').split(/\r?\n/).map(l => (/^\s*[-*]\s+/.test(l) ? `<div style="margin:3px 0 3px 12px">• ${inline(l.replace(/^\s*[-*]\s+/, ''))}</div>` : l.trim() ? `<p style="margin:6px 0;line-height:1.5">${inline(l)}</p>` : '')).join('');

  // ---------- De una fila de la tabla a una opción del presupuesto
  const URL_RE = /https?:\/\/[^\s)|>\]]+/;
  const parseEur = s => {
    const out = []; const re = /(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€|€\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g; let m;
    while ((m = re.exec(String(s)))) { let n = m[1] || m[2]; n = /,\d{1,2}$/.test(n) ? n.replace(/[.\s]/g, '').replace(',', '.') : n.replace(/\s/g, '').replace(/\.(?=\d{3}\b)/g, ''); n = parseFloat(n); if (n > 0) out.push(n); }
    if (!out.length) { const m2 = /^\s*(\d+(?:[.,]\d{1,2})?)\s*$/.exec(String(s)); if (m2) out.push(parseFloat(m2[1].replace(',', '.'))); }
    return out.length ? Math.min(...out) : 0;
  };
  function itemDeFila(sec, b, fila, v) {
    const cab = b.cab.map(norm), cel = i => (fila[i] || '').replace(/\*\*/g, '').trim();
    const idx = re => cab.findIndex(c => re.test(c));
    const iPrecio = idx(/total/) >= 0 && /precio|€|coste|importe/.test(cab[idx(/total/)]) ? idx(/total/) : (idx(/precio|coste|importe/) >= 0 ? idx(/precio|coste|importe/) : -1);
    const iEnl = idx(/enlace|link|url|web oficial|compra/);
    const filaTxt = fila.join(' | '); const m = URL_RE.exec(iEnl >= 0 ? cel(iEnl) : '') || /\]\((https?:[^)\s]+)\)/.exec(filaTxt) || URL_RE.exec(filaTxt);
    const url = m ? (m[1] || m[0]).replace(/[.,;]+$/, '') : '';
    const precio = iPrecio >= 0 ? parseEur(cel(iPrecio)) : 0;
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { /* sin enlace */ }
    const modo = iPrecio >= 0 && /persona/.test(cab[iPrecio]) ? 'persona' : sec.modo;
    const hoyF = new Date().toISOString().slice(0, 10);
    const otras = b.cab.map((c, i) => (i === 0 || i === iPrecio || i === iEnl || !cel(i) ? '' : c + ': ' + cel(i))).filter(Boolean);
    const it = { id: uid(), cat: sec.cat, estado: 'opcion', modo, concepto: cel(0).slice(0, 140) || 'Opción de Claude', proveedor: host, url, precio, precioPendiente: !precio, sinPrecio: !precio && sec.k === 'naturaleza',
      notas: ['Según Claude (' + hoyF + ')', ...otras].join(' · ').slice(0, 900), origenClaude: true };
    const tel = idx(/tel/); if (tel >= 0 && cel(tel)) it.telefono = cel(tel);
    const dir = idx(/direcci/); if (dir >= 0 && cel(dir)) it.direccion = cel(dir);
    const hor = idx(/horari|hora|ida \(/); if (hor >= 0 && cel(hor) && sec.cat !== 'alojamiento') it.hora = [cel(hor), idx(/vuelta/) >= 0 ? 'Vuelta ' + cel(idx(/vuelta/)) : ''].filter(Boolean).join(' · ').slice(0, 120);
    if (sec.cat === 'vuelo') { it.fecha = v.ida || ''; if (v.vuelta) it.fechaFin = v.vuelta; }
    if (sec.cat === 'coche') { it.fecha = v.alquilerIda || v.ida || ''; it.fechaFin = v.alquilerVuelta || v.vuelta || ''; }
    if (sec.cat === 'alojamiento') {
      const ps = Calc.paradas(v);
      if (ps.length > 1) { const sn = norm(b.sub); const p = ps.find(x => sn && sn.includes(norm(String(x.destino).split(',')[0]))) || ps[S.destSel || 0] || ps[0]; Object.assign(it, { parada: p.i, paradaNombre: p.destino, nochesParada: p.noches, fecha: p.ida || '', fechaFin: p.vuelta || '' }); }
      else { it.fecha = v.ida || ''; it.fechaFin = v.vuelta || ''; }
    }
    return it;
  }

  // ---------- Pantalla
  const R = v => (v.claude && v.claude.todo) || null;
  function tabla(b, bi, v, sec) {
    const add = ((R(v) || {}).anadidos) || {};
    const conAcc = sec && sec.cat;
    const cab = `<tr>${b.cab.map(c => `<th>${inline(c)}</th>`).join('')}${conAcc ? '<th>Elegir</th>' : ''}</tr>`;
    const filas = b.filas.map((f, ri) => {
      const key = bi + '|' + ri, it = add[key] && (v.items || []).find(x => x.id === add[key]);
      const url = (URL_RE.exec(f.join(' ')) || [])[0];
      const acc = conAcc ? `<td style="white-space:nowrap">${it ? `<span class="etiqueta ${it.estado === 'elegida' ? 'verde' : ''}">✓ ${it.estado === 'elegida' ? 'Elegido' : 'Añadido'}</span> ${it.estado !== 'elegida' ? `<button class="btn peq" data-act="ccElegir" data-b="${bi}" data-r="${ri}" data-e="elegida">⭐ Elegir</button>` : ''} <button class="btn sec peq" data-act="ccQuitar" data-b="${bi}" data-r="${ri}">✕</button>`
        : `<button class="btn peq" data-act="ccElegir" data-b="${bi}" data-r="${ri}" data-e="elegida" title="Lo añade al presupuesto como elegido">⭐ Elegir</button> <button class="btn borde peq" data-act="ccElegir" data-b="${bi}" data-r="${ri}" data-e="opcion" title="Lo guarda como opción para comparar">➕ Opción</button>`}${url ? ` <button class="btn sec peq" data-act="abrir" data-url="${esc(url.replace(/[.,;]+$/, ''))}" data-titulo="${esc(f[0] || 'Enlace')}">🔗 Web</button>` : ''}</td>` : '';
      return `<tr>${f.map(c => `<td style="vertical-align:top">${inline(c)}</td>`).join('')}${acc}</tr>`;
    }).join('');
    return `<div style="overflow:auto"><table class="tabla"><thead>${cab}</thead><tbody>${filas}</tbody></table></div>`;
  }

  function tab(v) {
    const sel = seleccion(v), r = R(v), dest = (v.destinos || []).filter(Boolean).join(', ');
    const casillas = SECC.filter(s => s.aplica(v)).map(s => `<label class="chip ${activa(v, s) ? 'on' : ''}"><input type="checkbox" data-act="ccSel" data-k="${s.k}" ${activa(v, s) ? 'checked' : ''}>${s.h.charAt(0) + s.h.slice(1).toLowerCase()}</label>`).join('');
    let res = '';
    if (r) {
      const bl = parse(r.texto); let ult = '';
      res = bl.map((b, bi) => {
        const sec = SECC.find(s => s.k === b.tipo);
        if (b.kind === 'titulo') { ult = b.titulo; return `<h3 style="margin:18px 0 4px">${inline(b.titulo)}</h3>`; }
        if (b.kind === 'texto') return mdTexto(b.md);
        return (b.sub ? `<div style="margin:10px 0 4px"><b>${inline(b.sub)}</b></div>` : '') + tabla(b, bi, v, sec);
      }).join('');
    }
    return `<div class="panel" style="border-color:var(--naranja)"><h3 style="margin-top:0">🤖 Pedir todo a Claude en una sola petición</h3>
      <div class="sub">La app junta lo que necesita tu viaje (${esc(dest || 'destino')}) en un solo texto. Se abre Claude de escritorio con la petición, tú envías, copias su respuesta y la pegas aquí: la app la convierte en opciones que puedes <b>elegir para el presupuesto</b>, con el enlace ya preparado para reservar.</div>
      <div style="margin:10px 0 4px"><b>Qué incluir</b></div><div class="chips">${casillas}${v.material || (v.apuntes || []).length ? `<label class="chip ${(v.claudeSel || {}).material === false ? '' : 'on'}"><input type="checkbox" data-act="ccSel" data-k="material" ${(v.claudeSel || {}).material === false ? '' : 'checked'}>📁 Mi material y apuntes (${(v.material ? v.material.archivos.length + ' archivos' : '') + (v.material && (v.apuntes || []).length ? ', ' : '') + ((v.apuntes || []).length ? v.apuntes.length + ' apuntes' : '')})</label>` : ''}</div>
      <div class="acciones" style="margin-top:12px;flex-wrap:wrap"><button class="btn sec" data-act="ccCuestionario">🧭 ${v.claudeQ ? 'Editar' : 'Rellenar'} cuestionario detallado${v.claudeQ ? ' ✓' : ''}</button><button class="btn" data-act="ccCopiar" data-abrir="1" ${sel.length ? '' : 'disabled'}>🤖 Copiar y abrir Claude</button><button class="btn borde" data-act="ccCopiar" ${sel.length ? '' : 'disabled'}>Solo copiar</button><button class="btn sec" data-act="ccVer">👁 Ver el texto</button></div>
      <div class="sub" style="font-size:12px;margin-top:6px">Si la petición cabe, se abre ya escrita; si es muy larga queda copiada y solo pulsas Ctrl+V en Claude. ¿Sin Claude? Usa las pestañas Alojamiento, Vuelos, Actividades… que buscan por tu cuenta con enlaces ya preparados.</div>
      <details style="margin-top:12px" ${r ? '' : 'open'}><summary style="cursor:pointer"><b>Respuesta de Claude</b>${r ? ' · guardada el ' + new Date(r.fecha).toLocaleString('es-ES') : ''}</summary>
        <textarea id="ccResp" rows="5" style="width:100%;margin-top:8px" placeholder="Pega aquí la respuesta completa de Claude…"></textarea>
        <div class="acciones" style="margin-top:8px"><button class="btn" data-act="ccGuardar">💾 Guardar y analizar</button>${r ? '<button class="btn sec" data-act="ccBorrar">Quitar la respuesta guardada</button>' : ''}</div></details></div>
      ${r ? `<div class="panel">${res}<div class="sub" style="font-size:12px;margin-top:10px">⭐ Elegir lo suma al presupuesto (y a «Por reservar»); ➕ Opción lo guarda para comparar. Es información de internet del momento de preguntar: confirma precios y fechas al reservar.</div></div>` : ''}`;
  }

  // Para otras pestañas (p. ej. Cupones): muestra solo las tablas guardadas de un tipo
  function seccionGuardada(tipo) {
    const v = viaje(), r = R(v); if (!r) return `<div class="panel"><div class="sub">Aún no has pedido nada a Claude. <a href="#" data-act="ccIr">Ir a «🤖 Pedir a Claude»</a> (incluye cupones y chollos).</div></div>`;
    const bl = parse(r.texto); let out = '';
    bl.forEach((b, bi) => { if (b.tipo !== tipo) return; if (b.kind === 'titulo') out += `<h3 style="margin:10px 0 4px">${inline(b.titulo)}</h3>`; else if (b.kind === 'texto') out += mdTexto(b.md); else out += tabla(b, bi, v, null); });
    return `<div class="panel"><h3 style="margin-top:0">🎟️ Respuesta de Claude</h3>${out || '<div class="sub">La respuesta guardada no tiene esta sección.</div>'}<div class="acciones" style="margin-top:10px"><button class="btn sec peq" data-act="ccIr">Ir a «🤖 Pedir a Claude»</button></div></div>`;
  }

  // Respuesta de Claude dentro de cada pestaña (Alojamiento, Vuelos, Actividades…): muestra las tablas de SU sección con Elegir/Opción
  const TAB_SEC = { alojamiento: 'alojamiento', vuelos: 'vuelos', coche: 'coche', traslados: 'traslados', actividades: 'actividades', naturaleza: 'naturaleza', comida: 'comida', tematico: 'ideas', seguro: 'seguro', docs: 'docs' };
  function panelTab(tabK) {
    const k = TAB_SEC[tabK]; if (!k) return '';
    const v = viaje(), r = R(v), sec = SECC.find(x => x.k === k);
    if (!r) return `<div class="panel" style="border-color:var(--naranja)"><div class="sub">🤖 Aquí aparecerán las opciones de Claude para esta pestaña cuando pegues su respuesta en <a href="#" data-act="ccIr">«Pedir a Claude»</a>.</div></div>`;
    const bl = parse(r.texto); let out = '';
    bl.forEach((b, bi) => { if (b.tipo !== k) return; if (b.kind === 'titulo') out += `<h3 style="margin:10px 0 4px">${inline(b.titulo)}</h3>`; else if (b.kind === 'texto') out += mdTexto(b.md); else out += (b.sub ? `<div style="margin:10px 0 4px"><b>${inline(b.sub)}</b></div>` : '') + tabla(b, bi, v, sec); });
    return `<div class="panel" style="border-color:var(--naranja)"><h3 style="margin-top:0">🤖 Última respuesta de Claude · ${new Date(r.fecha).toLocaleString('es-ES')}</h3>${out || '<div class="sub">La respuesta guardada no trae esta sección. Márcala en «Pedir a Claude» y vuelve a pedirla.</div>'}<div class="acciones" style="margin-top:10px"><button class="btn sec peq" data-act="ccIr">Ir a «Pedir a Claude»</button></div></div>`;
  }

  // ---------- Acciones
  ACT.ccIr = () => { S.tab = 'claude'; render(); };
  ACT.ccSel = async el => { const v = viaje(); v.claudeSel = v.claudeSel || {}; v.claudeSel[el.dataset.k] = !!el.checked; await guardar(); render(); };
  ACT.ccCopiar = async el => {
    const t = peticion(viaje());
    if (!el.dataset.abrir) { await bridge.copy(t); return toast('📋 Copiado. Pégalo en Claude con Ctrl+V.', 5000); }
    try { const r = await bridge.abrirClaude(t); toast(r.app ? (r.rellena ? '🤖 Claude de escritorio abierto con la petición escrita: solo pulsa Enviar.' : '🤖 Claude de escritorio abierto. La petición está copiada: pulsa Ctrl+V y envía.') : '🌐 No encuentro Claude de escritorio: se abrió la web. Petición copiada: pulsa Ctrl+V.', 8000); }
    catch (e) { await bridge.copy(t); toast('📋 Copiado. Abre Claude y pulsa Ctrl+V.', 6000); }
  };
  ACT.ccVer = () => {
    const t = peticion(viaje()); const m = modal(`<h2>Texto para Claude</h2><textarea readonly rows="22" style="width:100%;font-size:12px">${esc(t)}</textarea><div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">📋 Copiar</button></div>`);
    m.querySelector('[data-r="0"]').onclick = () => m.remove(); m.querySelector('[data-r="1"]').onclick = async () => { await bridge.copy(t); toast('📋 Copiado'); };
  };
  ACT.ccGuardar = async () => {
    const v = viaje(), t = ($('#ccResp') || {}).value || '';
    if (t.trim().length < 30) return toast('⚠️ Pega primero la respuesta completa de Claude.');
    v.claude = v.claude || {}; v.claude.todo = { texto: t, fecha: new Date().toISOString(), anadidos: {} }; await guardar(); render();
    const n = parse(t).filter(b => b.kind === 'tabla').length; toast(n ? '✅ Respuesta guardada: ' + n + ' tabla(s) lista(s) para elegir' : '⚠️ Guardada, pero no veo tablas: pídele a Claude que use el formato de tablas.', 6000);
  };
  ACT.ccBorrar = async () => { if (!(await confirmar('¿Quitar la respuesta de Claude guardada? Lo que ya añadiste al presupuesto se queda.'))) return; delete viaje().claude.todo; await guardar(); render(); };
  ACT.ccCodigo = async el => { await bridge.copy(el.dataset.cod); toast('📋 Código copiado: ' + el.dataset.cod); };
  ACT.chollosClaude = async () => { try { await bridge.abrirClaude(peticionChollos()); toast('🤖 Claude abierto con la petición (si no se rellena sola, pulsa Ctrl+V).', 7000); } catch (e) { await bridge.copy(peticionChollos()); toast('📋 Copiado. Abre Claude y pulsa Ctrl+V.'); } };
  ACT.ccElegir = async el => {
    const v = viaje(), r = R(v); if (!r) return;
    const b = parse(r.texto)[+el.dataset.b], sec = b && SECC.find(s => s.k === b.tipo), f = b && b.filas[+el.dataset.r]; if (!sec || !f) return;
    const key = el.dataset.b + '|' + el.dataset.r; v.items = v.items || [];
    let it = r.anadidos[key] && v.items.find(x => x.id === r.anadidos[key]);
    const nuevo = !it; if (nuevo) it = itemDeFila(sec, b, f, v);
    if (el.dataset.e === 'elegida' && !(it.estado === 'elegida' || it.estado === 'reservada') && !(await resolverEleccion(v, it))) return;
    if (nuevo) { v.items.push(it); r.anadidos[key] = it.id; }
    it.estado = el.dataset.e;
    if (it.estado === 'elegida' && it.cat === 'alojamiento') v.items.filter(x => x.cat === 'alojamiento' && x !== it && x.estado === 'elegida' && (x.parada == null || x.parada === it.parada)).forEach(x => { x.estado = 'opcion'; });
    await guardar(); render();
    toast(it.estado === 'elegida' ? (it.precio ? '⭐ Elegido y sumado al presupuesto (' + Calc.eur(it.precio) + ')' : '⭐ Elegido. No vi el precio: ponlo en «Resumen» o editando la opción.') : '➕ Guardado como opción', 5000);
  };
  ACT.ccQuitar = async el => {
    const v = viaje(), r = R(v); if (!r) return; const key = el.dataset.b + '|' + el.dataset.r, id = r.anadidos[key];
    v.items = (v.items || []).filter(x => x.id !== id); delete r.anadidos[key]; await guardar(); render();
  };

  // Un solo sitio para pedir cosas a Claude (pestaña «Pedir a Claude»): ya no hay avisos ni botones sueltos en las demás pestañas
  const pista = () => '';
  return { tab, pista, md: mdTexto, peticion, peticionChollos, seccionGuardada, panelTab, parse, itemDeFila, parseEur, SECC };
})();
window.ClaudeCopia = ClaudeCopia;
