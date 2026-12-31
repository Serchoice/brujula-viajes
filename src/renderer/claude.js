'use strict';
/* global bridge, ACT, S, DB, viaje, guardar, render, esc, toast, modal, confirmar, $, Calc, Temas, Conocidos, FormsExtra, destActual, aj */
// «Copiar para Claude»: en vez de buscadores de pago o claves, la app prepara una petición completa con los datos del viaje,
// el usuario la pega en Claude (que sí navega y comprueba), y pega aquí la respuesta para guardarla en el viaje.
const ClaudeCopia = (() => {
  const TITULOS = { alojamiento: 'alojamientos', vuelos: 'vuelos', coche: 'coches de alquiler', traslados: 'traslados', actividades: 'actividades y entradas', naturaleza: 'rutas y rincones naturales', comida: 'restaurantes y bares', ideas: 'ideas del viaje temático', cupones: 'cupones y chollos' };
  const fe = d => (d ? Calc.fecha(d) : '—');
  const hoyTxt = () => new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

  function resumenViaje(v, dest, vp) {
    const ps = Calc.paradas(v), g = Calc.grupo(v), dests = (v.destinos || []).filter(Boolean), tema = window.Temas && Temas.tema ? Temas.tema(v) : null;
    const elegidos = Calc.unicos((v.items || []).filter(i => i.estado === 'elegida' || i.estado === 'reservada'));
    return `## Mi viaje
- Nombre: ${v.nombre || '(sin nombre)'}
- Origen: ${v.origen || '—'} · Destino(s): ${dests.join(' → ') || '—'}
- Fechas del viaje: ${fe(v.ida)} → ${fe(v.vuelta)} (${Calc.noches(v)} noches)
${ps.length > 1 ? ps.map(p => `  · ${p.destino}: ${p.noches ? p.noches + ' noches (' + fe(p.ida) + ' → ' + fe(p.vuelta) + ')' : 'solo de paso'}`).join('\n') + '\n' : ''}- Viajamos: ${Calc.txtGrupo(v)}, ${g.habs} habitación(es)
- Transporte: ${Calc.txtTransportes(v)}${tema ? '\n- Temática del viaje: ' + tema.nombre : ''}${v.presupuestoMax ? '\n- Presupuesto máximo total: ' + v.presupuestoMax + ' €' : ''}${v.notas ? '\n- Notas: ' + v.notas : ''}
${elegidos.length ? '- Ya elegido/reservado: ' + elegidos.map(i => `${i.concepto}${i.paradaNombre ? ' (' + i.paradaNombre + ')' : ''}`).slice(0, 12).join('; ') : ''}`;
  }

  const FORMATO = 'Respóndeme con una tabla (Markdown) y, debajo, «Mi recomendación» con la mejor opción y por qué. Pon los precios TOTALES para mi grupo y mis fechas, y un enlace directo a cada opción. No inventes datos: si algo no lo has podido comprobar, dilo.';

  // Cada tipo devuelve el encargo concreto
  const ENCARGOS = {
    alojamiento(v, dest, vp) {
      const ps = Calc.paradas(v), p = ps.length > 1 ? ps[S.destSel || 0] : null;
      const ser = (v.servicios || []).map(k => Calc.SERV[k]).filter(Boolean);
      const cod = ((window.Conocidos && Conocidos.codigos()) || []).find(c => /quehoteles/i.test(c.sitio));
      return `Busca alojamiento en ${dest}${p ? ` para ${p.noches} noches (${fe(p.ida)} → ${fe(p.vuelta)})` : ` del ${fe(v.ida)} al ${fe(v.vuelta)}`}.
Tipo: ${Calc.tiposAloj(v).map(k => Calc.ALOJ[k] || k).join(', ') || 'cualquiera'}. ${ser.length ? (v.serviciosModo === 'obligatorio' ? 'Servicios OBLIGATORIOS: ' : 'Servicios preferentes: ') + ser.join(', ') + '.' : ''} ${v.precioModo === 'rango' ? `Precio: entre ${v.precioMin || 0} y ${v.precioMax || '∞'} € por noche.` : ''}
Compara Booking, Quehoteles.com, Airbnb, Trivago, Google Hoteles y la web oficial de cada alojamiento (a veces reservar directo sale más barato). Incluye también pueblos cercanos si salen mejor de precio.
Columnas: Alojamiento | Tipo | Localidad y km al centro | Valoración (nº de opiniones) | Servicios | Cancelación | Precio total | Dónde está más barato | Enlace.
${cod ? `Revisa si el código de creador ${cod.codigo} (${cod.descuento}, sin verificar) funciona en Quehoteles y calcula el precio con él.` : ''}`;
    },
    vuelos(v) {
      return `Busca los vuelos más baratos de ${v.origen || '—'} (${v.iataOrigen || 'aeropuerto de salida por determinar'}) a ${(v.destinos || [])[0] || '—'} (${v.iataDestino || 'aeropuerto de llegada por determinar'}), ida ${fe(v.ida)} y vuelta ${fe(v.vuelta)}, para ${Calc.txtGrupo(v)}.
Mira Google Flights, Skyscanner, Kayak y Momondo. Incluye también ±3 días de flexibilidad y aeropuertos cercanos si ahorran dinero, y dime si merece la pena.
Columnas: Aerolínea | Fechas y horarios | Escalas y duración | Equipaje incluido | Precio total para el grupo | Enlace. Marca los «chollos» (más de un 15 % por debajo de lo normal).`;
    },
    coche(v, dest) {
      const a = v.alquilerIda || v.ida, b = v.alquilerVuelta || v.vuelta;
      return `Busca coche de alquiler con recogida en ${v.alquilerLugar === 'origen' ? (v.origen || 'el origen') : (v.transporte === 'avion' && v.iataDestino ? 'el aeropuerto ' + v.iataDestino : dest)}, del ${fe(a)} al ${fe(b)}${v.vehiculoTipo ? ', tipo ' + v.vehiculoTipo : ''}, para ${Calc.txtGrupo(v)} con equipaje.
Compara Kayak, DiscoverCars, Rentalcars y agencias locales. Columnas: Agencia | Modelo/categoría | Precio total con tasas y seguro | Fianza | Kilometraje | Política de combustible | Cancelación | Enlace. Avísame de recargos (conductor joven, otro punto de devolución, frontera).`;
    },
    traslados(v, dest) {
      const al = Calc.elegido ? (Calc.unicos((v.items || []).filter(i => i.cat === 'alojamiento' && ['elegida', 'reservada'].includes(i.estado)))[0] || {}) : {};
      return `Explícame cómo llegar de ${v.origen || 'mi casa'} al ${v.transporte === 'avion' ? 'aeropuerto ' + (v.iataOrigen || '') : 'la estación'} de salida, y del ${v.transporte === 'avion' ? 'aeropuerto ' + (v.iataDestino || '') : 'la estación'} de llegada hasta ${al.concepto ? al.concepto + (al.direccion ? ' (' + al.direccion + ')' : '') : dest}.
Para cada tramo compara taxi/VTC, tren o metro, autobús y shuttle: tiempo, precio para ${Calc.txtGrupo(v)}, frecuencia/horarios a la hora de mi llegada y enlace para comprar. Recomiéndame una opción por tramo.`;
    },
    actividades(v, dest) {
      const t = window.Temas && Temas.tema ? Temas.tema(v) : null; const ya = (v.items || []).filter(i => i.cat === 'actividad').map(i => i.concepto).slice(0, 10);
      return `Propón actividades y entradas en ${dest} para ${fe(v.ida)} → ${fe(v.vuelta)}, para ${Calc.txtGrupo(v)}${t ? ', con temática ' + t.nombre : ''}. ${ya.length ? 'Ya tengo apuntado: ' + ya.join('; ') + ' (no lo repitas).' : ''}
Incluye atracciones, visitas guiadas, espectáculos, planes en familia y alternativas para días de lluvia. Mira si hay entradas combinadas, tarjetas turísticas o días gratis.
Columnas: Actividad | Qué es | Duración | Precio por persona y total para mi grupo | Horario/días (comprueba que abre en mis fechas) | Reserva recomendada | Enlace oficial de compra.`;
    },
    naturaleza(v, dest) {
      const p = window.FormsExtra && FormsExtra.prefN ? FormsExtra.prefN(v) : {};
      return `Propón rutas y rincones naturales cerca de ${dest}${p.maxKm ? ', de hasta ' + p.maxKm + ' km andando' : ''}, dificultad ${({ familiar: 'fácil para familia con niños', moderada: 'moderada', forma: 'exigente' })[p.dificultad] || 'familiar'}${p.tipos && p.tipos.length ? ', interesándome: ' + p.tipos.join(', ') : ''}. Radio máximo: ${p.radio || 25} km desde ${dest}.
Mira Wikiloc, AllTrails, webs de turismo y blogs, y vídeos de YouTube con la ruta. Columnas: Ruta/lugar | Distancia | Desnivel | Duración | Dificultad | Km en coche desde el alojamiento | Aparcamiento | Apta para niños (edades) | Mejor época | Enlace (y vídeo si lo hay).`;
    },
    comida(v, dest) {
      const p = window.FormsExtra && FormsExtra.prefC ? FormsExtra.prefC(v) : {};
      const dd = (p.dietas || []).join(', ');
      return `Recomiéndame sitios para comer en ${dest}: ${(p.tipos || []).includes('bar') ? 'restaurantes y bares' : 'restaurantes'}${p.precio && p.precio !== 'indiferente' ? ', precio ' + p.precio : ''}${dd ? ', con opciones ' + dd : ''}${p.ninos ? ', buenos para niños (menú infantil)' : ''}, a menos de ${p.radio || 2} km del ${p.desde === 'alojamiento' ? 'alojamiento' : 'centro'}.
Para mi grupo calcula un gasto medio por persona. Columnas: Local | Tipo de cocina | Precio medio por persona | Teléfono | Web o carta | Distancia | Horario/días que cierra | ¿Hace falta reservar? | Enlace. Dame 3 opciones de desayuno, 6 de comida y 6 de cena.`;
    },
    ideas(v, dest) {
      const t = window.Temas && Temas.tema ? Temas.tema(v) : null;
      return `Investiga ideas para un viaje temático${t ? ' de «' + t.nombre + '»' : ''} en ${dest}, en mis fechas (${fe(v.ida)} → ${fe(v.vuelta)}). Busca eventos puntuales de esas fechas, rutas y visitas guiadas, lugares imprescindibles, locales temáticos, y lo que cuentan viajeros en foros, redes y YouTube.
Columnas: Idea | Qué es | Fecha o disponibilidad | Precio (por persona) | Dónde comprar entradas | Enlace. Ordena por lo más original y accesible.`;
    },
    cupones(v, dest) {
      const dests = (v.destinos || []).filter(Boolean), cods = (window.Conocidos && Conocidos.codigos()) || [], alo = (window.Conocidos && Conocidos.alojamientos(v)) || [];
      const elegidos = Calc.unicos((v.items || []).filter(i => ['alojamiento', 'actividad', 'comida', 'coche', 'vuelo', 'tren'].includes(i.cat) && i.estado !== 'opcion'));
      return `PARTE 1 · CUPONES Y DESCUENTOS en ${dests.join(' / ') || dest}
Busca cupones, códigos de descuento y promociones REALES y VIGENTES (webs de cupones como Chollometro, foros como Reddit/Forocoches/Los Viajeros/Tripadvisor, blogs, webs oficiales de turismo y publicaciones públicas de TikTok/Instagram/YouTube de creadores) para: alojamiento (Booking, Quehoteles.com, Airbnb, Trivago, web oficial), actividades y entradas, restaurantes, coche de alquiler, trenes y vuelos, y tarjetas turísticas o bonos del destino.
${elegidos.length ? 'Mira primero esto que ya tengo elegido: ' + elegidos.map(i => i.concepto + (i.proveedor ? ' (en ' + i.proveedor + ')' : '')).slice(0, 10).join('; ') + '.' : ''}
Pistas que ya conozco (no verificadas): ${cods.map(c => `${c.codigo} en ${c.sitio}: ${c.descuento} (${c.creador}, ${c.visto})`).join('; ') || 'ninguna'}${alo.length ? '; ' + alo.map(a => a.nombre + ' ≈' + a.precioNoche + ' €/noche').join('; ') : ''}. Verifícalas si puedes.
Descarta lo caducado o de hace más de 12 meses. Tabla: Categoría | Para qué | Código o promoción | Descuento | Condiciones | Caduca | Fuente (enlace) | Fiabilidad. Pon cada código entre comillas invertidas: \`CODIGO\`.

PARTE 2 · CHOLLOS Y OFERTAS DE VIAJE
Busca (Viajeros Piratas, Chollometro viajes, Secret Flying, Skyscanner «a cualquier sitio», Kayak Explore, ofertas flash de aerolíneas y paquetes) chollos recientes y errores de tarifa ${v.origen ? 'desde ' + v.origen : 'desde mi zona'} que me sirvan para ${dests.join(' / ') || 'este viaje'} o para las mismas fechas a otros destinos parecidos. Dime si alguno mejora mi plan actual. Tabla: Chollo | Fechas | Precio | Cuánto ahorro frente a lo normal | Caduca | Enlace.

Termina con «Lo mejor para mi viaje»: los 5 más útiles ordenados por ahorro estimado en euros con mis fechas y mi grupo.`;
    }
  };

  function peticion(tipo, v) {
    v = v || viaje(); const dest = (destActual && destActual(v)) || (v.destinos || []).find(Boolean) || '';
    const vp = Calc.vParada ? Calc.vParada(v, S.destSel || 0) : v;
    return `Necesito tu ayuda para este viaje. Busca en internet información ACTUAL y compruébala (hoy es ${hoyTxt()}).

${resumenViaje(v, dest, vp)}

## Qué necesito
${ENCARGOS[tipo](v, dest, vp)}

## Cómo quiero la respuesta
${FORMATO}`;
  }

  // Petición general para cuando aún no hay viaje (sustituye a la antigua pestaña de chollos)
  function peticionChollos() {
    const a = aj ? aj() : {};
    return `Necesito ideas de destino y chollos de viaje. Busca en internet información ACTUAL y compruébala (hoy es ${hoyTxt()}).
Salgo desde ${a.origenHabitual || 'España'}. Busca en Viajeros Piratas, Chollometro (viajes), Secret Flying, Skyscanner «a cualquier sitio» y ofertas flash de aerolíneas y agencias: chollos, errores de tarifa y escapadas baratas de los próximos 3 meses (y fines de semana largos o puentes).
Tabla: Destino | Fechas | Precio por persona (vuelo/paquete) | Cuánto ahorro frente a lo normal | Caduca | Enlace | Por qué merece la pena. Dame también 3 ideas de viajes temáticos (terror, misterio, naturaleza…) con buen precio. Termina con tu top 5 para una familia de 4.`;
  }

  // Muestra la respuesta de Claude: tablas, negritas, enlaces y códigos entre comillas invertidas con botón de copiar
  function md(t) {
    const inline = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, (m, c) => `<code>${c}</code> <button class="btn sec peq" data-act="ccCodigo" data-cod="${c}">📋</button>`)
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, tx, u) => `<a href="#" data-act="abrir" data-url="${u}" data-titulo="Enlace">${tx}</a>`).replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, a, u) => `${a}<a href="#" data-act="abrir" data-url="${u}" data-titulo="Enlace">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}…</a>`);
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

  const clave = (tipo, v) => (['alojamiento', 'actividades', 'naturaleza', 'comida', 'ideas'].includes(tipo) ? tipo + '|' + ((destActual && destActual(v)) || '') : tipo);

  function panel(tipo, opts) {
    const v = viaje(); if (!v) return ''; opts = opts || {};
    const R = (v.claude || {})[clave(tipo, v)] || (tipo === 'cupones' ? v.cuponesClaude : null);
    const dest = (destActual && destActual(v)) || '';
    return `<div class="panel" style="border-color:var(--naranja)"><h3 style="margin-top:0">📋 Pedírselo a Claude: ${TITULOS[tipo]}${dest && tipo !== 'cupones' && tipo !== 'vuelos' && tipo !== 'coche' ? ' en ' + esc(dest) : ''}</h3>
      <div class="sub">Sin claves ni consultas de pago: la app prepara una petición completa con tus datos; pégala en Claude (que navega y comprueba) y pega aquí su respuesta para guardarla en el viaje.</div>
      <div class="acciones" style="margin-top:10px;flex-wrap:wrap"><button class="btn" data-act="ccCopiar" data-tipo="${tipo}" data-abrir="1">📋 Copiar y abrir Claude</button><button class="btn borde" data-act="ccCopiar" data-tipo="${tipo}">Solo copiar</button><button class="btn sec" data-act="ccVer" data-tipo="${tipo}">👁 Ver el texto</button></div>
      <details style="margin-top:12px" ${R ? '' : 'open'}><summary style="cursor:pointer"><b>Respuesta de Claude</b>${R ? ' · guardada el ' + new Date(R.fecha).toLocaleString('es-ES') : ''}</summary>
        <textarea id="ccResp-${tipo}" rows="5" style="width:100%;margin-top:8px" placeholder="Pega aquí la respuesta de Claude…"></textarea>
        <div class="acciones" style="margin-top:8px"><button class="btn" data-act="ccGuardar" data-tipo="${tipo}">💾 Guardar en mi viaje</button>${R ? `<button class="btn sec" data-act="ccBorrar" data-tipo="${tipo}">Quitar la guardada</button>` : ''}</div></details>
      ${R ? `<div style="margin-top:12px">${md(R.texto)}<div class="sub" style="font-size:12px;margin-top:8px">Comprueba precios y fechas al reservar: es información de internet en el momento de preguntar.</div></div>` : ''}</div>`;
  }

  ACT.ccCopiar = async el => {
    await bridge.copy(peticion(el.dataset.tipo));
    if (el.dataset.abrir) { bridge.openExternal('https://claude.ai/new'); toast('📋 Copiado. En Claude pulsa Ctrl+V y envía.', 6000); } else toast('📋 Copiado para Claude. Pégalo en una conversación nueva.', 5000);
  };
  ACT.ccVer = el => {
    const t = peticion(el.dataset.tipo); const m = modal(`<h2>Texto para Claude</h2><textarea readonly rows="22" style="width:100%;font-size:12px">${esc(t)}</textarea><div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-r="1">📋 Copiar</button></div>`);
    m.querySelector('[data-r="0"]').onclick = () => m.remove(); m.querySelector('[data-r="1"]').onclick = async () => { await bridge.copy(t); toast('📋 Copiado'); };
  };
  ACT.ccGuardar = async el => {
    const v = viaje(), tipo = el.dataset.tipo, t = ($('#ccResp-' + tipo) || {}).value || '';
    if (t.trim().length < 20) return toast('⚠️ Pega primero la respuesta de Claude.');
    v.claude = v.claude || {}; v.claude[clave(tipo, v)] = { texto: t, fecha: new Date().toISOString() }; await guardar(); render(); toast('💾 Respuesta guardada en el viaje');
  };
  ACT.ccBorrar = async el => { if (!(await confirmar('¿Quitar la respuesta de Claude guardada?'))) return; const v = viaje(); if (v.claude) delete v.claude[clave(el.dataset.tipo, v)]; if (el.dataset.tipo === 'cupones') delete v.cuponesClaude; await guardar(); render(); };
  ACT.ccCodigo = async el => { await bridge.copy(el.dataset.cod); toast('📋 Código copiado: ' + el.dataset.cod); };
  ACT.chollosClaude = async () => { await bridge.copy(peticionChollos()); bridge.openExternal('https://claude.ai/new'); toast('📋 Copiado. En Claude pulsa Ctrl+V y envía.', 6000); };

  return { panel, peticion, peticionChollos, md };
})();
window.ClaudeCopia = ClaudeCopia;
