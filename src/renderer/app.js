// Brújula Viajes - interfaz
/* global window, document, L, Proveedores, ProvUtil, Calc, Informes */
const bridge = window.api;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hoy = () => new Date().toISOString().slice(0, 10);
const errMsg = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '').replace(/^OSM_SATURADO: /, '').replace(/^fetch failed$/, 'sin conexión a internet o servicio no disponible');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let DB = { viajes: [], ajustes: {}, cache: {} };
const S = { vista: 'inicio', viajeId: null, tab: 'resumen', paso: 0, borrador: null, destSel: 0, map: null };

const AJ_DEF = {
  consumo: 8, precioComb: 1.29, combustible: 'gasolina95', nombreContacto: '', telefono: '', email: '',
};
const aj = () => Object.assign({}, AJ_DEF, DB.ajustes || {});
const viaje = () => DB.viajes.find(v => v.id === S.viajeId);
async function guardar() { await bridge.save(DB); }

function toast(msg, ms = 3200) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function modal(html, onMount) {
  const f = document.createElement('div'); f.className = 'modal-fondo';
  f.innerHTML = `<div class="modal">${html}</div>`;
  f.addEventListener('mousedown', e => { if (e.target === f) f.remove(); });
  document.body.appendChild(f); if (onMount) onMount(f);
  return f;
}
function confirmar(texto) {
  return new Promise(res => {
    const m = modal(`<h2>Confirmar</h2><p>${texto}</p><div class="acciones" style="justify-content:flex-end;margin-top:18px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn peligro" data-r="1">Sí, continuar</button></div>`);
    m.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { m.remove(); res(b.dataset.r === '1'); });
  });
}

// Al elegir/reservar algo que solo puede haber una vez (vuelo de la misma fecha, alojamiento de la misma parada, coche, seguro…)
// avisa de que ya hay otro elegido y deja quitarlo, mantener los dos o cancelar. Devuelve false si se cancela.
const ELEG = i => i.estado === 'elegida' || i.estado === 'reservada';
function conflictosEleccion(v, it) {
  const otros = (v.items || []).filter(x => x !== it && x.id !== it.id && x.cat === it.cat && ELEG(x));
  const fechas = x => [x.fecha, x.fechaFin].filter(Boolean);
  if (['coche', 'seguro'].includes(it.cat)) return otros;
  if (it.cat === 'alojamiento') return otros.filter(x => (x.parada ?? null) === (it.parada ?? null));
  if (['vuelo', 'tren'].includes(it.cat)) return otros.filter(x => { const a = fechas(x), b = fechas(it); return (!a.length && !b.length) || a.some(f => b.includes(f)); });
  return [];
}
async function resolverEleccion(v, it) {
  const otros = conflictosEleccion(v, it); if (!otros.length) return true;
  const nom = { vuelo: 'vuelo', tren: 'tren', alojamiento: 'alojamiento', coche: 'coche de alquiler', seguro: 'seguro' }[it.cat] || 'concepto';
  const lista = otros.map(x => `<li><b>${esc(x.concepto)}</b>${x.fecha ? ' · ' + esc(x.fecha) : ''} · ${Calc.eur(Calc.itemTotal(x, v))}${x.estado === 'reservada' ? ' <span class="etiqueta ambar">ya reservado</span>' : ''}</li>`).join('');
  return new Promise(res => {
    const m = modal(`<h2>Ya tienes un ${nom} elegido</h2><p>Si eliges también «<b>${esc(it.concepto || 'esta opción')}</b>», el presupuesto sumará los dos:</p><ul>${lista}</ul>
      <div class="acciones" style="justify-content:flex-end;margin-top:18px;flex-wrap:wrap"><button class="btn sec" data-r="c">Cancelar</button><button class="btn sec" data-r="2">Mantener los dos</button><button class="btn" data-r="1">Quitar el anterior y elegir este</button></div>`);
    m.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { m.remove(); if (b.dataset.r === '1') otros.forEach(x => { x.estado = 'opcion'; }); res(b.dataset.r !== 'c'); });
  });
}

// ------------------------------------------------------------------ Navegación
function ir(vista, extra = {}) { Object.assign(S, { vista }, extra); render(); }
document.getElementById('nav').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b) return;
  if (b.dataset.v === 'nuevo') return nuevoViaje();
  ir(b.dataset.v);
});

function render() {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('activo', b.dataset.v === S.vista || (S.vista === 'editar' && b.dataset.v === 'nuevo' && !S.borrador?.id) || (S.vista === 'viaje' && b.dataset.v === 'inicio')));
  if (S.map) { S.map.remove(); S.map = null; }
  const el = $('#vista');
  const V = { inicio: vInicio, editar: vEditar, viaje: vViaje, ajustes: vAjustes, acerca: vAcerca }[S.vista] || vInicio;
  el.innerHTML = V();
  el.scrollTop = 0;
  if (S.vista === 'viaje') montarViaje();
  if (S.vista === 'editar') montarEditar();
  if (S.vista === 'ajustes') bridge.dataPath().then(p => { const r = $('#rutaDatos'); if (r) r.textContent = 'Archivo de datos: ' + p; });
}

document.addEventListener('submit', e => e.preventDefault());
// Acciones con data-act (evita JavaScript en línea)
const ACT = {};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const f = ACT[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); }
});

ACT.abrir = el => (aj().navExterno ? bridge.openExternal(el.dataset.url) : bridge.openBrowser(el.dataset.url, el.dataset.titulo));
// Quehoteles.com: abre sus resultados con destino, fechas y viajeros ya puestos (para ver precios y reservar en su web)
async function abrirQuehoteles(v, dest) {
  const g = Calc.grupo(v);
  toast('🏨 Abriendo Quehoteles con tus datos…');
  let url = null; try { url = await bridge.urlQuehoteles({ destino: dest, ida: v.ida, vuelta: v.vuelta, adultos: g.adultos, ninos: g.ninos, edades: g.edades, habitaciones: +v.habitaciones || 1 }); } catch (e) { /* abrimos la portada */ }
  if (!url) toast('⚠️ No encontré ese destino en Quehoteles: se abre su portada, escribe allí el destino.', 6000);
  bridge.openBrowser(url || 'https://www.quehoteles.com', 'Quehoteles.com');
}
ACT.quehoteles = () => { const v = viaje(), ds = (v.destinos || []).filter(Boolean), i = S.destSel || 0; abrirQuehoteles(Calc.vParada(v, i), ds[i] || ds[0] || ''); };
ACT.externo = el => bridge.openExternal(el.dataset.url);
ACT.copiar = el => { bridge.copy(el.dataset.texto); toast('📋 Copiado al portapapeles'); };
ACT.verViaje = el => ir('viaje', { viajeId: el.dataset.id, tab: 'resumen', destSel: 0, itin: false });
ACT.tab = el => { S.tab = el.dataset.tab; S.itin = false; render(); };

// ------------------------------------------------------------------ Inicio
function vInicio() {
  const vs = DB.viajes.slice().sort((a, b) => (a.ida || '9').localeCompare(b.ida || '9'));
  const tarjetas = vs.map(v => {
    const b = Calc.presupuesto(v);
    const futuro = v.ida && v.ida >= hoy();
    const dias = v.ida ? Math.ceil((new Date(v.ida) - new Date(hoy())) / 86400000) : null;
    return `<div class="tarjeta clic" data-act="verViaje" data-id="${v.id}"><div class="franja"></div>
      <div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(v.nombre || 'Viaje sin nombre')}</h3>
      ${futuro ? `<span class="etiqueta naranja">${dias === 0 ? '¡Hoy!' : 'en ' + dias + ' días'}</span>` : v.ida ? '<span class="etiqueta">Pasado</span>' : ''}</div>
      <div class="meta">📍 ${esc((v.destinos || []).filter(Boolean).join(' → ') || 'Destino por decidir')}<br>
      📅 ${Calc.fecha(v.ida)} → ${Calc.fecha(v.vuelta)}<br>👥 ${v.personas || 1} personas · ${esc(Calc.txtTransportes(v))}<br>
      🧾 ${(v.items || []).length} opciones guardadas</div>
      <div style="margin-top:10px" class="precio">${Calc.eur(b.total)} <span class="sub" style="font-size:12px;font-weight:400">estimado</span></div></div>`;
  }).join('');
  return `<div class="cabecera"><div><h1>Mis viajes</h1><div class="sub">Organiza tus escapadas, compara precios y genera informes.</div></div>
    <div class="acciones"><button class="btn" data-act="nuevo">➕ Nuevo viaje</button></div></div>
    ${vs.length ? `<div class="tarjetas">${tarjetas}</div>` : `<div class="vacio">
      <svg width="90" height="90" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" fill="none" stroke="#F54E24" stroke-width="3"/><path d="M32 10 L39 32 L32 54 L25 32 Z" fill="#F54E24"/></svg>
      <h2>Aún no tienes viajes</h2><p>Crea tu primer viaje respondiendo al cuestionario, o pídele a Claude chollos e ideas si aún no sabes a dónde ir.</p>
      <div class="acciones" style="justify-content:center"><button class="btn" data-act="nuevo">➕ Crear mi primer viaje</button></div></div>`}`;
}
ACT.nuevo = () => nuevoViaje();

// ------------------------------------------------------------------ Cuestionario
function nuevoViaje() {
  const a = aj();
  S.borrador = { nombre: '', ida: '', vuelta: '', personas: 2, transporte: 'coche', transportes: ['coche'], rutaTipo: 'unico', ambito: 'nacional', origen: a.origenHabitual || '', destinos: [''],
    detalles: '', iataOrigen: '', iataDestino: '', alojamientos: ['hotel'], servicios: [], precioModo: 'indiferente', precioMin: '', precioMax: '', estancia: '1', nochesMin: 2,
    ninos: 0, edadesNinos: [], personasHab: 2, habitaciones: 1, serviciosModo: 'preferente', alquilerLugar: 'destino', vehiculoTipo: '', idaYVuelta: true, presupuestoMax: '', notas: '', tematica: '', tematicaTexto: '' };
  ir('editar', { paso: 0 });
}
ACT.editar = () => { S.borrador = JSON.parse(JSON.stringify(viaje())); S.borrador.transportes = Calc.trs(S.borrador); ir('editar', { paso: 0 }); };

const PASOS = ['El viaje', 'Destino y transporte', 'Alojamiento', 'Rutas y comida', 'Presupuesto y notas'];
function radios(name, opts, val) {
  return `<div class="chips">${Object.entries(opts).map(([k, l]) => `<label class="chip ${val === k ? 'on' : ''}"><input type="radio" name="${name}" value="${k}" ${val === k ? 'checked' : ''}>${l}</label>`).join('')}</div>`;
}
function vEditar() {
  const v = S.borrador, p = S.paso;
  const pasos = PASOS.map((t, i) => `<button type="button" class="paso ${i === p ? 'activo' : i < p ? 'hecho' : ''}" data-act="irPaso" data-p="${i}" title="Ir a “${t}”">${i + 1}. ${t}</button>`).join('');
  let f = '';
  if (p === 0) f = `
    <div class="campo completo"><label class="titulo">Nombre del viaje</label><input type="text" name="nombre" value="${esc(v.nombre)}" placeholder="Ej.: Escapada rural de invierno"></div>
    <div class="campo completo"><label class="titulo">📅 Fechas del viaje: pulsa primero el día de ida y después el de vuelta</label>${Calendario.html(v)}</div>
    <div class="campo"><label class="titulo">Número de personas (en total)</label><input type="number" name="personas" min="1" max="40" value="${v.personas}"></div>
    <div class="campo"><label class="titulo">De ellas, ¿cuántos niños? (menores de 18)</label><input type="number" name="ninos" min="0" max="${Math.max(0, (+v.personas || 1) - 1)}" value="${+v.ninos || 0}">
      ${+v.ninos ? `<div class="fila" style="margin-top:8px;flex-wrap:wrap;gap:6px">${Array.from({ length: Math.min(+v.ninos, Math.max(0, (+v.personas || 1) - 1)) }, (_, i) => `<label style="display:flex;align-items:center;gap:4px;font-size:13px">Niño ${i + 1}<select data-edad="${i}" style="width:auto">${Array.from({ length: 18 }, (_, e) => `<option value="${e}" ${String((v.edadesNinos || [])[i] ?? '') === String(e) ? 'selected' : ''}>${e} ${e === 1 ? 'año' : 'años'}</option>`).join('')}<option value="" ${(v.edadesNinos || [])[i] == null || (v.edadesNinos || [])[i] === '' ? 'selected' : ''}>Edad…</option></select></label>`).join('')}</div>
      <div class="ayuda">Las edades se usan para rellenar Booking, Airbnb, Google Hoteles y los vuelos (los precios y camas dependen de la edad).</div>` : '<div class="ayuda">Si viajáis con niños, indica cuántos y sus edades.</div>'}</div>
    <div class="campo"><label class="titulo">Ciudad de salida (origen)</label><input type="text" name="origen" data-ac="1" autocomplete="off" value="${esc(v.origen)}" placeholder="Empieza a escribir: Madrid, Valencia…"><div class="ayuda">Aparecerán sugerencias mientras escribes.</div></div>
    <div class="campo completo"><label class="titulo">¿Viaje temático?</label>${radios('tematica', Object.assign({ '': 'Sin temática' }, Object.fromEntries(Object.entries(Temas.TEMAS).map(([k, t]) => [k, t.emoji + ' ' + t.nombre])), { personalizada: '✨ Otra temática…' }), v.tematica || '')}
      ${v.tematica === 'personalizada' ? `<input style="margin-top:8px" type="text" name="tematicaTexto" value="${esc(v.tematicaTexto)}" placeholder="Ej.: Harry Potter, Egipto antiguo, jazz, vikingos…">` : ''}
      <div class="ayuda">La app buscará lugares, rutas con guía, sitios para comer y sugerencias de esa temática.</div></div>`;
  if (p === 1) f = `
    <div class="campo completo"><label class="titulo">¿Cómo es tu viaje?</label>${radios('modoViaje', { simple: '🧭 Sencillo: un destino (o varios) y uno o varios medios de transporte', tramos: '🧩 Por tramos: combino varios transportes en orden (metro → avión → coche de alquiler → …)' }, v.modoViaje || 'simple')}</div>
    ${v.modoViaje === 'tramos' ? Tramos.form(v) + `<div class="campo completo"><label class="titulo">Detalles del destino</label><textarea name="detalles" placeholder="Lugares exactos, zonas, barrios, qué queréis ver…">${esc(v.detalles)}</textarea></div>` : `
    <div class="campo completo"><label class="titulo">Medios de transporte (puedes elegir varios y combinarlos)</label><div class="chips">${Object.entries(Calc.TRANSPORTE).map(([k, l]) => `<label class="chip"><input type="checkbox" name="transportes" value="${k}" ${Calc.trs(v).includes(k) ? 'checked' : ''}>✔ ${l}</label>`).join('')}</div>
      <div class="ayuda">Por ejemplo, «Avión + Coche de alquiler» o «Tren + Coche propio». Según lo que marques, aparecen debajo sus opciones y, al guardar, sus pestañas de búsqueda.</div></div>
    <div class="campo"><label class="titulo">Ruta</label>${radios('rutaTipo', { unico: 'Un destino', varios: 'Varios destinos' }, v.rutaTipo)}</div>
    <div class="campo"><label class="titulo">Destino</label>${radios('ambito', { nacional: 'Nacional', internacional: 'Internacional' }, v.ambito)}</div>
    <div class="campo completo lista-destinos"><label class="titulo">${v.rutaTipo === 'varios' ? 'Destinos en orden de visita' : 'Destino'}</label>
      ${v.destinos.map((d, i) => `<div class="fila"><input type="text" data-dest="${i}" value="${esc(d)}" data-ac="1" autocomplete="off" placeholder="Empieza a escribir: Jarandilla de la Vera, Albarracín…">${v.rutaTipo === 'varios' && v.destinos.length > 1 ? `<span style="flex:0 0 auto;display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px">🛏️ Noches<input type="number" min="0" max="60" data-noches="${i}" value="${(Calc.paradas(Object.assign({}, v, { destinos: v.destinos.map(x => x || '?') }))[i] || {}).noches ?? 0}" style="width:70px" title="0 = sin pernoctar"></span>` : ''}${v.rutaTipo === 'varios' && v.destinos.length > 1 ? `<button class="btn sec peq" style="flex:0" data-act="quitarDest" data-i="${i}">✕</button>` : ''}</div>`).join('')}
      ${v.rutaTipo === 'varios' ? '<button class="btn borde peq" data-act="addDest">➕ Añadir parada</button>' : ''}
      ${v.rutaTipo === 'varios' && v.destinos.length > 1 ? `<div class="ayuda" style="margin-top:6px">Indica cuántas noches duermes en cada parada (0 = solo de paso, sin pernoctar). El viaje tiene ${Calc.noches(v)} noches${v.nochesParada ? '; ahora suman ' + v.nochesParada.reduce((s, x) => s + (+x || 0), 0) : ''}. La búsqueda de alojamiento se hará parada por parada, con sus fechas.</div>` : ''}
      ${Temas.tema(v) && Temas.tema(v).destinos.length ? `<div class="ayuda" style="margin-top:8px">Destinos recomendados para “${esc(Temas.tema(v).nombre)}”:</div><div class="chips" style="margin-top:6px">${Temas.tema(v).destinos.map(d => `<span class="chip" data-act="usarDest" data-d="${esc(d)}">${esc(d)}</span>`).join('')}</div>` : ''}</div>
    <div class="campo completo"><label class="titulo">Detalles del destino</label><textarea name="detalles" placeholder="Lugares exactos, zonas, barrios, qué queréis ver…">${esc(v.detalles)}</textarea></div>
    ${Calc.usa(v, 'avion') ? `<div class="campo completo"><h3 style="margin:6px 0 0">✈️ Opciones del avión</h3></div><div class="campo completo"><label class="titulo">Aeropuertos</label><button class="btn sec peq" data-act="buscarAeropuertos">📍 Buscar aeropuertos cerca del origen y del destino</button>
      ${v.aeropuertos ? `<div class="ayuda" style="margin-top:8px">Salida:</div>${chipsAeropuertos(v.aeropuertos.origen, v.iataOrigen, 'origen')}<div class="ayuda" style="margin-top:8px">Llegada:</div>${chipsAeropuertos(v.aeropuertos.destino, v.iataDestino, 'destino')}` : '<div class="ayuda">Si no eliges, la app pondrá automáticamente el aeropuerto más adecuado.</div>'}</div>
      <div class="campo"><label class="titulo">Aeropuerto de salida (código)</label><input type="text" name="iataOrigen" list="dlAero" maxlength="40" style="text-transform:uppercase" value="${esc(v.iataOrigen)}" placeholder="${ProvUtil.iata('', v.origen) || 'MAD'}"><div class="ayuda">Opcional. Escribe el código (MAD) o la ciudad (Madrid) y elige de la lista; si lo dejas vacío se deduce de la ciudad.</div><datalist id="dlAero">${(window.AEROPUERTOS || []).filter(a => a[6] === 'L').map(a => `<option value="${a[0]}" label="${esc((a[2] || '') + ' · ' + a[1] + ' (' + a[3] + ')')}"></option>`).join('')}</datalist></div>
      <div class="campo"><label class="titulo">Aeropuerto de llegada (código)</label><input type="text" name="iataDestino" list="dlAero" maxlength="40" style="text-transform:uppercase" value="${esc(v.iataDestino)}" placeholder="${ProvUtil.iata('', v.destinos[0]) || 'BCN'}"></div>` : ''}
    ${Calc.usa(v, 'alquiler') ? `<div class="campo completo"><h3 style="margin:6px 0 0">🚗 Opciones del coche de alquiler</h3></div><div class="campo"><label class="titulo">Recoger el coche en</label>${radios('alquilerLugar', { origen: 'Origen', destino: 'Destino' }, v.alquilerLugar)}</div>
      <div class="campo"><label class="titulo">Tipo de vehículo</label><select name="vehiculoTipo">${['', 'Pequeño', 'Compacto', 'Familiar', 'SUV', 'Monovolumen / 7 plazas', 'Furgoneta', 'Eléctrico'].map(o => `<option ${v.vehiculoTipo === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>` : ''}
    ${Calc.usaCoche(v) ? `<div class="campo"><label class="titulo">¿Volver al origen al final?</label>${radios('idaYVuelta', { si: 'Sí, ida y vuelta', no: 'No' }, v.idaYVuelta ? 'si' : 'no')}</div>` : ''}
    `}`;
  if (p === 2) f = `
    <div class="campo completo"><label class="titulo">Tipo de alojamiento (puedes elegir varios)</label><div class="chips">${Object.entries(Calc.ALOJ).map(([k, l]) => `<label class="chip"><input type="checkbox" name="alojamientos" value="${k}" ${Calc.tiposAloj(v).includes(k) ? 'checked' : ''}>✔ ${l}</label>`).join('')}</div></div>
    <div class="campo completo"><label class="titulo">Servicios del alojamiento</label><div class="chips">${Object.entries(Calc.SERV).map(([k, l]) => `<label class="chip"><input type="checkbox" name="servicios" value="${k}" ${v.servicios.includes(k) ? 'checked' : ''}>✔ ${l}</label>`).join('')}</div>
      <div style="margin-top:10px">${radios('serviciosModo', { preferente: '⭐ Preferentes: muestra primero los que los tienen', obligatorio: '🔒 Obligatorios: busca solo alojamientos con todos estos servicios' }, v.serviciosModo || 'preferente')}</div>
      <div class="ayuda">Con “Preferentes” verás todos los alojamientos, ordenados para que salgan antes los que cumplen más servicios. Con “Obligatorios” se descartan los que no tienen todos. Puedes cambiarlo también en la búsqueda.</div></div>
    <div class="campo"><label class="titulo">Precio por noche</label>${radios('precioModo', { indiferente: 'Indiferente', calidad: 'Buena calidad/precio', rango: 'Mínimo / máximo' }, v.precioModo)}
      ${v.precioModo === 'rango' ? `<div class="fila" style="margin-top:8px"><input type="number" name="precioMin" min="0" placeholder="Mín. €" value="${v.precioMin}"><input type="number" name="precioMax" min="0" placeholder="Máx. €" value="${v.precioMax}"></div>` : ''}</div>
    <div class="campo"><label class="titulo">Estancia mínima</label>${radios('estancia', { 1: '1 noche', varias: 'Más noches' }, String(v.estancia))}
      ${v.estancia === 'varias' ? `<input style="margin-top:8px" type="number" name="nochesMin" min="2" value="${v.nochesMin}">` : ''}</div>
    ${Calc.tiposAloj(v).includes('hotel') ? `<div class="campo"><label class="titulo">Personas por habitación, si buscas un hotel</label><input type="number" name="personasHab" min="1" max="6" value="${v.personasHab}"></div>
      <div class="campo"><label class="titulo">Número de habitaciones</label><input type="number" name="habitaciones" min="1" max="20" value="${v.habitaciones}"><div class="ayuda">Sugerido: ${Math.ceil((+v.personas || 1) / Math.max(1, +v.personasHab || 2))}</div></div>` : ''}`;
  if (p === 3) f = `
    <div class="campo completo"><h3 style="margin:0">🥾 Rutas por la naturaleza</h3></div>
    <div class="campo completo"><label class="titulo">¿Quieres que te proponga rutas y rincones naturales (cascadas, monumentos naturales, miradores…)?</label>${radios('quiereRutas', { si: 'Sí', no: 'No' }, v.quiereRutas === false ? 'no' : 'si')}</div>
    ${v.quiereRutas === false ? '' : FormsExtra.formNaturaleza(FormsExtra.prefN(v))}
    <div class="campo completo"><h3 style="margin:10px 0 0">🍽️ Restaurantes y bares</h3></div>
    <div class="campo completo"><label class="titulo">¿Quieres que te busque restaurantes y bares cerca del destino?</label>${radios('quiereComida', { si: 'Sí, quiero buscar sitios', no: 'No, obviar el tema comidas (solo estimar el gasto: 4 € desayuno, 14 € comida, 12 € cena por persona)' }, v.quiereComida === false ? 'no' : 'si')}</div>
    ${v.quiereComida === false ? '' : FormsExtra.formComida(FormsExtra.prefC(v), { tema: !!(window.Temas && Temas.tema(v)) })}`;
  if (p === 4) f = `
    <div class="campo"><label class="titulo">Presupuesto máximo total (opcional)</label><input type="number" name="presupuestoMax" min="0" value="${v.presupuestoMax}" placeholder="€"></div>
    <div class="campo"></div>
    <div class="campo completo"><label class="titulo">Notas y deseos</label><textarea name="notas" placeholder="Mascotas, accesibilidad, celebraciones, horarios…">${esc(v.notas)}</textarea></div>
    <div class="campo completo info">Al guardar podrás buscar alojamiento, trenes, vuelos, coches y actividades con estos datos ya rellenados, calcular la ruta y el combustible, y generar los informes.</div>`;
  return `<div class="cabecera"><div><h1>${v.id ? 'Editar viaje' : 'Nuevo viaje'}</h1><div class="sub">Responde al cuestionario; podrás cambiarlo después.</div></div></div>
    <div class="pasos">${pasos}</div>
    <div class="panel"><form class="form" id="formViaje">${f}</form></div>
    <div class="acciones" style="justify-content:space-between"><button class="btn sec" data-act="pasoAtras" ${p === 0 ? 'disabled' : ''}>◀ Anterior</button>
    <div class="acciones">${v.id ? '<button class="btn sec" data-act="cancelarEd">Cancelar</button>' : ''}${p < PASOS.length - 1 ? '<button class="btn" data-act="pasoSig">Siguiente ▶</button>' : ''}<button class="btn ${p < PASOS.length - 1 ? 'borde' : ''}" data-act="guardarViaje">💾 Guardar viaje</button></div></div>`;
}
function leerForm() {
  const v = S.borrador, f = $('#formViaje'); if (!f) return;
  f.querySelectorAll('input[name]:not([type=radio]):not([type=checkbox]), select[name], textarea[name]').forEach(i => { if (!/^[nc][A-Z]/.test(i.name)) v[i.name] = i.value; });
  f.querySelectorAll('input[type=radio]:checked').forEach(i => { if (/^[nc][A-Z]/.test(i.name)) return; v[i.name] = ['idaYVuelta', 'quiereRutas', 'quiereComida'].includes(i.name) ? i.value === 'si' : i.value; });
  if (f.querySelector('[name=nMaxKm]')) v.prefNaturaleza = FormsExtra.leerNaturaleza(f);
  if (f.querySelector('[name=cRadio]')) v.prefComida = FormsExtra.leerComida(f, v.prefComida);
  if (f.querySelector('input[name=alojamientos]')) { v.alojamientos = [...f.querySelectorAll('input[name=alojamientos]:checked')].map(i => i.value); delete v.alojamiento; }
  if (v.modoViaje === 'tramos' && f.querySelector('.tramo')) Tramos.leer(f, v);
  if (f.querySelector('input[name=transportes]')) { v.transportes = [...f.querySelectorAll('input[name=transportes]:checked')].map(i => i.value); v.transporte = Calc.principalTr(v.transportes); }
  if (f.querySelector('input[name=servicios]')) v.servicios = [...f.querySelectorAll('input[name=servicios]:checked')].map(i => i.value);
  f.querySelectorAll('[data-dest]').forEach(i => { v.destinos[+i.dataset.dest] = i.value; });
  if (f.querySelector('[name=ninos]')) { v.ninos = Math.max(0, Math.min((+v.personas || 1) - 1, +v.ninos || 0)); v.edadesNinos = (v.edadesNinos || []).slice(0, v.ninos); f.querySelectorAll('[data-edad]').forEach(i => { v.edadesNinos[+i.dataset.edad] = i.value === '' ? '' : +i.value; }); }
  if (f.querySelector('[data-noches]')) { v.nochesParada = []; f.querySelectorAll('[data-noches]').forEach(i => { v.nochesParada[+i.dataset.noches] = Math.max(0, +i.value || 0); }); }
}
function montarEditar() {
  const f = $('#formViaje');
  f.addEventListener('change', e => {
    if (e.target.type === 'radio' || (e.target.dataset && e.target.dataset.t === 'modo') || e.target.name === 'alojamientos' || e.target.name === 'transportes' || e.target.name === 'ida' || e.target.name === 'personasHab' || e.target.name === 'personas' || e.target.name === 'ninos') { leerForm(); const y = $('#vista').scrollTop; render(); $('#vista').scrollTop = y; }
  });
}
function validar(p) {
  const v = S.borrador;
  if (p === 0) {
    if (!v.nombre.trim()) return 'Ponle un nombre al viaje.';
    if (v.ida && v.vuelta && v.vuelta < v.ida) return 'La fecha de vuelta no puede ser anterior a la de ida.';
    if (+v.personas < 1) return 'Indica al menos 1 persona.';
    if (+v.ninos && +v.ninos >= +v.personas) return 'Tiene que viajar al menos un adulto: el número de niños debe ser menor que el de personas.';
    if (+v.ninos && Array.from({ length: +v.ninos }, (_, i) => (v.edadesNinos || [])[i]).some(e => e === '' || e == null)) return 'Indica la edad de cada niño.';
  }
  if (p === 1 && v.modoViaje === 'tramos') {
    if (!(v.tramos || []).length) return 'Añade al menos un tramo a tu recorrido.';
    const mal = v.tramos.findIndex(t => !String(t.de || '').trim() || !String(t.a || '').trim()); if (mal >= 0) return 'Al tramo ' + (mal + 1) + ' le falta el origen o el destino.';
    return '';
  }
  if (p === 1 && !Calc.trs(v).length) return 'Elige al menos un medio de transporte.';
  if (p === 1 && !v.destinos.some(d => d.trim())) return 'Indica al menos un destino.';
  if (p === 1 && v.rutaTipo === 'varios' && v.nochesParada && v.destinos.length > 1 && v.nochesParada.reduce((s, x) => s + (+x || 0), 0) > Calc.noches(v)) return 'Las noches de las paradas suman más que las noches del viaje (' + Calc.noches(v) + ').';
  if (p === 2 && !Calc.tiposAloj(v).length) return 'Elige al menos un tipo de alojamiento.';
  if (p === 2 && v.precioModo === 'rango' && +v.precioMax && +v.precioMin > +v.precioMax) return 'El precio mínimo es mayor que el máximo.';
  return '';
}
ACT.pasoSig = () => { leerForm(); const e = validar(S.paso); if (e) return toast('⚠️ ' + e); S.paso++; render(); };
// Saltar directamente a cualquier pestaña del cuestionario (los datos se validan al guardar)
ACT.irPaso = el => { leerForm(); const n = +el.dataset.p; if (n === S.paso) return; S.paso = Math.max(0, Math.min(PASOS.length - 1, n)); render(); };
ACT.pasoAtras = () => { leerForm(); S.paso = Math.max(0, S.paso - 1); render(); };
ACT.usarDest = el => { leerForm(); const ds = S.borrador.destinos; const i = ds.findIndex(d => !d.trim()); if (i >= 0) ds[i] = el.dataset.d; else if (S.borrador.rutaTipo === 'varios') ds.push(el.dataset.d); else ds[0] = el.dataset.d; render(); };
ACT.addDest = () => { leerForm(); S.borrador.destinos.push(''); render(); };
ACT.quitarDest = el => { leerForm(); S.borrador.destinos.splice(+el.dataset.i, 1); if (S.borrador.nochesParada) S.borrador.nochesParada.splice(+el.dataset.i, 1); render(); };
ACT.cancelarEd = () => ir('viaje');
ACT.guardarViaje = async () => {
  leerForm();
  for (let i = 0; i < PASOS.length; i++) { const e = validar(i); if (e) { S.paso = i; render(); return toast('⚠️ ' + e); } }
  if (!S.borrador.nombre.trim()) { S.paso = 0; render(); return toast('⚠️ Ponle un nombre al viaje.'); }
  const v = S.borrador;
  if (v.iataOrigen) v.iataOrigen = Tramos.resolverIata(v.iataOrigen) || String(v.iataOrigen).toUpperCase().slice(0, 3);
  if (v.iataDestino) v.iataDestino = Tramos.resolverIata(v.iataDestino) || String(v.iataDestino).toUpperCase().slice(0, 3);
  if (v.modoViaje === 'tramos' && (v.tramos || []).length) { toast('🧩 Ajustando aeropuertos y paradas del recorrido…'); await Tramos.completarAeropuertos(v); Tramos.aplicar(v); }
  else { v.modoViaje = 'simple'; v.transportes = Calc.trs(v); v.transporte = Calc.principalTr(v.transportes); }
  v.destinos = v.destinos.map(d => d.trim()).filter(Boolean);
  if (Calc.usa(v, 'avion')) { if (!v.iataOrigen || !v.iataDestino) toast('✈️ Buscando los aeropuertos más adecuados…'); await autoCodigos(v); } if (!v.destinos.length) v.destinos = [''];
  if (v.rutaTipo === 'unico') v.destinos = v.destinos.slice(0, 1);
  if (v.modoViaje === 'tramos') v.ruta = null;
  if (v.id) { const i = DB.viajes.findIndex(x => x.id === v.id); const prev = DB.viajes[i]; if (prev.ruta && JSON.stringify([prev.origen, prev.destinos, prev.idaYVuelta]) !== JSON.stringify([v.origen, v.destinos, v.idaYVuelta])) v.ruta = null; DB.viajes[i] = v; }
  else { v.id = uid(); v.creado = new Date().toISOString(); v.items = []; v.combustible = { tipo: aj().combustible, consumo: aj().consumo, precio: +aj().precioComb || 1.29, fuente: 'Precio aproximado por defecto (Ajustes)' }; DB.viajes.push(v); }
  await guardar(); S.borrador = null; toast('✅ Viaje guardado'); ir('viaje', { viajeId: v.id, tab: 'resumen', destSel: 0 });
};

// ------------------------------------------------------------------ Vista de viaje
const TABS = [['claude', '🤖 Pedir a Claude'], ['material', '📁 Material'], ['tematico', 'Viaje temático'], ['ruta', 'Ruta y gasolina'], ['alojamiento', 'Alojamiento'], ['trenes', 'Trenes'], ['vuelos', 'Vuelos'], ['traslados', 'Traslados'], ['coche', 'Alquiler coche'], ['actividades', 'Actividades'], ['naturaleza', 'Rutas y naturaleza'], ['comida', 'Restaurantes y bares'], ['seguro', '🛡️ Seguro de viaje'], ['cupones', '🎟️ Cupones y chollos'], ['reservas', '✅ Por reservar'], ['guia', '🧭 Guía y tiempo'], ['docs', '📎 Documentos'], ['equipaje', 'Equipaje'], ['resumen', '📋 Resumen'], ['informes', '📄 Informes']];
// Pestañas según lo elegido en el cuestionario: transporte(s), viaje temático, rutas de naturaleza
const tabsDe = v => TABS.filter(([k]) => !(k === 'vuelos' && !Calc.usa(v, 'avion')) && !(k === 'trenes' && !Calc.usa(v, 'tren', 'ave')) && !(k === 'traslados' && (Calc.enTramos(v) || !Calc.usa(v, 'avion', 'tren', 'ave'))) && !(k === 'coche' && !Calc.usa(v, 'alquiler', 'avion', 'tren', 'ave'))
  && !(k === 'tematico' && !(window.Temas && Temas.tema(v))) && !(k === 'naturaleza' && v.quiereRutas === false) && !(k === 'comida' && v.quiereComida === false));
function vViaje() {
  const v = viaje(); if (!v) return vInicio();
  if (!tabsDe(v).some(([k]) => k === S.tab)) S.tab = 'resumen';
  const tabs = tabsDe(v).map(([k, l]) => [k, k === 'ruta' && Calc.usa(v, 'avion') && !Calc.usaCoche(v) ? '✈️ Distancia y vuelo' : l]).map(([k, l]) => `<button class="tab ${S.tab === k ? 'activo' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('');
  const cuerpoBase = ({ claude: v => ClaudeCopia.tab(v), material: v => Material.tab(v), resumen: v => Mas.panelDocsPais('docsPaisR') + Plan.tResumenFinal(v) + tPresupuesto(v, true), tematico: tTematico, ruta: tRuta, alojamiento: () => tBusqueda('alojamiento'), trenes: () => tBusqueda('trenes'), vuelos: () => tBusqueda('vuelos'), traslados: tTraslados, coche: () => tBusqueda('coche'), actividades: () => tBusqueda('actividades'), naturaleza: tNaturaleza, comida: tComida, seguro: tSeguro, cupones: v => window.Cupones.tab(v), reservas: v => Mas.tReservas(v), guia: v => Mas.tGuia(v), docs: v => Mas.tDocs(v), presupuesto: tPresupuesto, informes: tInformes, equipaje: tEquipaje }[S.tab] || tResumen)(v);
  const cuerpo = (window.ClaudeCopia ? ClaudeCopia.panelTab(S.tab) : '') + cuerpoBase;
  return `<div class="cabecera"><div><div class="sub" style="font-size:12px"><a href="#" data-act="irInicio">◀ Mis viajes</a></div><h1>${esc(v.nombre)}</h1>
    <div class="sub">📍 ${esc((v.destinos || []).filter(Boolean).join(' → '))} · 📅 ${Calc.fecha(v.ida)} → ${Calc.fecha(v.vuelta)} · 👥 ${+v.ninos ? esc(Calc.txtGrupo(v)) : v.personas}${Temas.tema(v) ? ' · ' + Temas.tema(v).emoji + ' ' + esc(Temas.tema(v).nombre) : ''}</div></div>
    <div class="acciones"><button class="btn" data-act="cambiosRapidos" title="Añadir días, paradas, cambiar vuelos o coche de alquiler sin rehacer nada">✏️ Cambios rápidos</button><button class="btn sec" data-act="editar">Editar cuestionario</button><button class="btn sec" data-act="duplicar">⧉ Duplicar</button><button class="btn peligro" data-act="borrarViaje">🗑 Borrar</button></div></div>
    <div class="tabs">${tabs}</div>${cuerpo}`;
}
ACT.irInicio = () => ir('inicio');
ACT.duplicar = async () => { const c = JSON.parse(JSON.stringify(viaje())); c.id = uid(); c.nombre += ' (copia)'; DB.viajes.push(c); await guardar(); toast('Viaje duplicado'); ir('viaje', { viajeId: c.id }); };
ACT.borrarViaje = async () => { if (!(await confirmar('¿Borrar el viaje “' + esc(viaje().nombre) + '” y todas sus opciones? No se puede deshacer.'))) return; DB.viajes = DB.viajes.filter(v => v.id !== S.viajeId); await guardar(); ir('inicio'); };

function kpis(v) {
  const b = Calc.presupuesto(v);
  const sobre = +v.presupuestoMax && b.total > +v.presupuestoMax;
  return `<div class="kpis"><div class="kpi"><div class="l">Total estimado</div><div class="v" style="color:${sobre ? 'var(--error)' : 'var(--ambar)'}">${Calc.eur(b.total)}</div></div>
    <div class="kpi"><div class="l">Por persona</div><div class="v">${Calc.eur(b.porPersona)}</div></div>
    <div class="kpi"><div class="l">Noches</div><div class="v">${b.noches}</div></div>
    ${v.ruta && v.ruta.soloCoche ? `<div class="kpi"><div class="l">Km en coche</div><div class="v">${Math.round(v.ruta.totalKm).toLocaleString('es-ES')}</div></div>` : v.ruta ? (() => { const k = Calc.kmIdaVuelta(v); return k && k.vuelve ? `<div class="kpi"><div class="l">Km ida / vuelta</div><div class="v">${Math.round(k.ida).toLocaleString('es-ES')} / ${Math.round(k.vuelta).toLocaleString('es-ES')}</div><div class="sub" style="font-size:11px">Total estimado ${Math.round(k.total).toLocaleString('es-ES')} km</div></div>` : `<div class="kpi"><div class="l">Km de ida</div><div class="v">${Math.round(v.ruta.totalKm).toLocaleString('es-ES')}</div></div>`; })() : ''}
    ${+v.presupuestoMax ? `<div class="kpi"><div class="l">Presupuesto máx.</div><div class="v">${Calc.eur(+v.presupuestoMax)}</div></div>` : ''}</div>
    ${sobre ? '<div class="aviso">⚠️ El total estimado supera tu presupuesto máximo. Revisa las opciones más baratas en cada categoría.</div>' : ''}`;
}

function tResumen(v) {
  const b = Calc.presupuesto(v);
  const filas = b.filas.map(f => `<tr><td>${f.label}</td><td>${f.sinCalcular ? '<span class="etiqueta naranja">Sin calcular</span>' : f.estimado ? '<span class="etiqueta">Estimado</span>' : '<span class="etiqueta verde">Elegido</span>'}</td><td class="num">${Calc.eur(f.importe)}</td></tr>`).join('');
  const pend = [];
  if (!(v.items || []).some(i => i.cat === 'alojamiento')) pend.push(['alojamiento', '🏨 Buscar alojamiento']);
  if (Calc.usaCoche(v) && !v.ruta) pend.push(['ruta', '🗺️ Calcular la ruta y la gasolina']);
  if (Calc.usa(v, 'tren', 'ave') && !(v.items || []).some(i => i.cat === 'tren')) pend.push(['trenes', '🚆 Buscar billetes de tren']);
  if (Calc.usa(v, 'avion') && !(v.items || []).some(i => i.cat === 'vuelo')) pend.push(['vuelos', '✈️ Buscar vuelos']);
  if (Calc.usa(v, 'alquiler') && !(v.items || []).some(i => i.cat === 'coche')) pend.push(['coche', '🚗 Buscar coche de alquiler']);
  if (!(v.items || []).some(i => i.cat === 'actividad')) pend.push(['actividades', '🎟️ Buscar actividades y entradas']);
  if (Calc.usa(v, 'avion', 'tren', 'ave') && !(v.items || []).some(i => i.cat === 'traslado')) pend.push(['traslados', '🚕 Planificar traslados al alojamiento']);
  if (v.quiereRutas !== false) pend.push(['naturaleza', '🥾 Ver rutas y rincones naturales']);
  if (v.quiereComida !== false && !(v.items || []).some(i => i.cat === 'comida')) pend.push(['comida', '🍽️ Buscar restaurantes y bares']);
  return kpis(v) + `<div class="dos-col"><div class="panel"><h3>Presupuesto por categorías</h3>
    ${filas ? `<table class="tabla"><tbody>${filas}<tr class="total"><td>Total</td><td></td><td class="num">${Calc.eur(b.total)}</td></tr></tbody></table>` : '<p class="sub">Aún no hay precios. Guarda opciones desde los buscadores para ver el presupuesto.</p>'}</div>
    <div class="panel"><h3>Próximos pasos</h3>${pend.length ? pend.map(([t, l]) => `<p><button class="btn borde peq" data-act="tab" data-tab="${t}">${l}</button></p>`).join('') : '<p>✅ ¡Todo listo! Genera los informes en la pestaña <a href="#" data-act="tab" data-tab="informes">Informes</a>.</p>'}
    <h3>Tiempo en destino</h3><div id="tiempo"><span class="cargando"></span> Consultando previsión…</div></div></div>`;
}

// --------- Viaje temático
function tTematico(v) {
  const t = Temas.tema(v);
  if (!t) return `<div class="panel"><h3 style="margin-top:0">Convierte este viaje en un viaje temático</h3><p class="sub">Elige una temática y la app te propondrá lugares que visitar, rutas con guía, sitios temáticos para comer o cenar y otras ideas.</p>
    <div class="chips">${Object.entries(Temas.TEMAS).map(([k, x]) => `<span class="chip" data-act="ponerTema" data-k="${k}">${x.emoji} ${esc(x.nombre)}</span>`).join('')}<span class="chip" data-act="ponerTema" data-k="personalizada">✨ Otra temática…</span></div></div>`;
  const dests = (v.destinos || []).filter(Boolean);
  const dest = dests[S.destSel] || dests[0] || '';
  const sel = dests.length > 1 ? `<div class="chips" style="margin-bottom:12px">${dests.map((d, i) => `<label class="chip ${i === (S.destSel || 0) ? 'on' : ''}" data-act="destSel" data-i="${i}">📍 ${esc(d)}</label>`).join('')}</div>` : '';
  const dest_ = Temas.destacados(v, dest);
  const enPlan = new Set((v.items || []).map(i => i.concepto));
  const tarj = dest_.map(([n, d, tipo]) => `<div class="prov"><div class="nombre">${esc(n)} <span class="etiqueta ${tipo === 'ruta' ? 'ambar' : 'naranja'}">${tipo === 'ruta' ? 'Ruta con guía' : 'Lugar'}</span></div><div class="nota">${esc(d)}</div>
    <div class="acciones"><button class="btn peq" data-act="abrir" data-url="https://www.google.com/search?hl=es&q=${encodeURIComponent(n + ' entradas horario precio')}" data-titulo="${esc(n)}">🔍 Info y entradas</button>
    <button class="btn sec peq" data-act="abrir" data-url="https://www.getyourguide.es/s/?q=${encodeURIComponent(n)}" data-titulo="${esc(n)}">Tours</button>
    ${enPlan.has(n) ? '<span class="etiqueta verde">En tu plan</span>' : `<button class="btn borde peq" data-act="addPlan" data-n="${esc(n)}" data-d="${esc(d)}">➕ Al plan</button>`}</div></div>`).join('');
  const grupos = Temas.busquedas(v, dest).map(g => `<h3>${esc(g.grupo)}</h3><div class="proveedores">${g.items.map(p => `<div class="prov"><div class="nombre">${esc(p.nombre)} ${p.etiqueta ? `<span class="etiqueta naranja">${esc(p.etiqueta)}</span>` : ''}</div><div class="nota">${esc(p.nota)}</div><div class="acciones">${p.quehoteles ? '<button class="btn peq" data-act="quehoteles">🔍 Buscar y reservar</button>' : `<button class="btn peq" data-act="abrir" data-url="${esc(p.url)}" data-titulo="${esc(p.nombre)}">🔍 Buscar</button>`}<button class="btn sec peq" data-act="externo" data-url="${esc(p.url)}">↗</button></div></div>`).join('')}</div>`).join('');
  return `<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h3 style="margin-top:0">${t.emoji} Viaje temático: ${esc(t.nombre)}</h3><div class="sub">Búsquedas preparadas para ${esc(dest || 'tu destino')} y la temática elegida. Guarda lo que te guste con “➕ Al plan” o desde el navegador.</div></div>
    <button class="btn sec peq" data-act="editar">Cambiar temática</button></div><div style="margin-top:14px">${sel}
    ${dest_.length ? `<h3>⭐ Imprescindibles en ${esc(dest)}</h3><div class="proveedores">${tarj}</div>` : (dest ? `<div class="info">No tengo una selección propia para ${esc(dest)} en esta temática; usa las búsquedas de abajo, que se adaptan a cualquier destino.</div>` : '')}
    ${dest ? grupos : '<div class="aviso">Añade un destino en el cuestionario para afinar las búsquedas.</div>'}</div></div>
    ${dest ? ClaudeCopia.pista() : ''}
    <div class="dos-col"><div class="panel"><h3 style="margin-top:0">💡 Sugerencias</h3><ul style="line-height:1.7">${t.ideas.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>
    ${t.destinos.length ? `<div class="panel"><h3 style="margin-top:0">🧭 Otros destinos para esta temática</h3><div class="chips">${t.destinos.map(d => `<span class="chip" data-act="temaNuevo" data-k="${v.tematica}" data-d="${esc(d)}">${esc(d)}</span>`).join('')}</div><p class="sub" style="font-size:12px">Pulsa uno para crear un nuevo viaje temático con ese destino.</p></div>` : ''}</div>`;
}
ACT.ponerTema = async el => {
  const v = viaje();
  if (el.dataset.k === 'personalizada') { S.borrador = JSON.parse(JSON.stringify(v)); S.borrador.tematica = 'personalizada'; return ir('editar', { paso: 0 }); }
  v.tematica = el.dataset.k; await guardar(); render();
};
ACT.addPlan = async el => {
  const v = viaje(); v.items = v.items || [];
  v.items.push({ id: uid(), cat: 'actividad', estado: 'opcion', modo: 'persona', concepto: el.dataset.n, proveedor: 'Viaje temático', url: '', precio: 0, notas: el.dataset.d + ' (añade el precio de la entrada o del tour)' });
  await guardar(); render(); toast('➕ Añadido a tus actividades. Edita el precio en la pestaña Actividades.');
};
ACT.temaNuevo = el => { nuevoViaje(); S.borrador.tematica = el.dataset.k; S.borrador.destinos = [el.dataset.d]; S.borrador.ambito = /España|Madrid|Toledo|Navarra|Zaragoza|Ávila|Segovia|Sigüenza|Albarracín|Almería|Girona|Peñíscola|Bilbao|San Sebastián|Logroño|Sevilla|Rioja|Ribera|Priorat|Jerez|Picos|Pirineo|Gredos|Asturias|Vigo|Barcelona/.test(el.dataset.d) ? 'nacional' : 'internacional'; render(); };

// --------- Tiempo (Open-Meteo, sin clave)
async function cargarTiempo(v) {
  const el = $('#tiempo'); if (!el) return;
  const dest = (v.destinos || []).find(Boolean);
  if (!dest || !v.ida) { el.innerHTML = '<span class="sub">Indica destino y fechas para ver el tiempo.</span>'; return; }
  try {
    const g0 = await geocode(dest); const p = { latitude: g0.lat, longitude: g0.lon };
    const fin = v.vuelta || v.ida;
    const diasHasta = (new Date(v.ida) - new Date(hoy())) / 86400000;
    let url, nota;
    if (diasHasta <= 14 && diasHasta >= 0) { url = `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&start_date=${v.ida}&end_date=${fin < addDays(hoy(), 15) ? fin : addDays(hoy(), 15)}`; nota = 'Previsión para tus fechas'; }
    else { const y = s => (+s.slice(0, 4) - 1) + s.slice(4); const fin2 = addDays(v.ida, Math.min(10, Calc.noches(v))); url = `https://archive-api.open-meteo.com/v1/archive?latitude=${p.latitude}&longitude=${p.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=auto&start_date=${y(v.ida)}&end_date=${y(fin2)}`; nota = 'Aún falta para la previsión: así fue el tiempo en esas fechas el año pasado'; }
    const w = await bridge.getJson(url); const d = w.daily; if (!d || !d.time) throw new Error('sin datos de previsión');
    const ico = c => c === 0 ? '☀️' : c <= 3 ? '⛅' : c <= 48 ? '🌫️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌦️' : c <= 86 ? '🌨️' : '⛈️';
    el.innerHTML = `<div class="sub" style="margin-bottom:6px">${nota} · ${esc(p.name)}${p.admin1 ? ', ' + esc(p.admin1) : ''}</div><div class="tiempo">${d.time.map((t, i) => `<div class="dia"><div>${new Date(t + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })}</div><div style="font-size:22px">${ico(d.weather_code[i])}</div><div class="t">${Math.round(d.temperature_2m_max[i])}° / ${Math.round(d.temperature_2m_min[i])}°</div><div class="sub" style="font-size:11px">${d.precipitation_probability_max ? (d.precipitation_probability_max[i] ?? '-') + ' % lluvia' : (d.precipitation_sum[i] ?? 0) + ' mm'}</div></div>`).join('')}</div>`;
  } catch (e) { el.innerHTML = `<span class="sub">No se pudo obtener el tiempo (${esc(errMsg(e))}).</span>`; }
}
function addDays(d, n) { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }

// --------- Ruta y combustible
// En avión no hay ruta por carretera: solo la distancia y el tiempo de vuelo habitual
function tRutaAvion(v) {
  const t = Vuelo.tiempoVuelo(v), txt = Vuelo.textoVuelo(v);
  const usaAlquiler = (v.items || []).some(i => i.cat === 'coche') || Object.values(v.trasladosSel || {}).some(x => x.op === 'alquiler') || (v.combAlquiler && v.combAlquiler.coste);
  return kpis(v) + `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap"><div><h3 style="margin-top:0">✈️ ${esc(v.origen || 'Origen')} → ${esc((v.destinos || []).filter(Boolean).join(' → ') || 'Destino')}</h3>
    <div class="sub">Viajas en avión: no hace falta calcular la ruta por carretera ni la gasolina del viaje.</div></div>
    ${t ? '' : '<button class="btn sec" data-act="buscarAeropuertos">📍 Buscar aeropuertos</button>'}</div>
    ${t ? `<div class="kpis" style="margin-top:12px"><div class="kpi"><div class="l">Distancia en avión</div><div class="v">${Math.round(t.km).toLocaleString('es-ES')} km</div><div class="sub" style="font-size:11px">${esc(t.o.iata)} → ${esc(t.d.iata)} en línea recta</div></div>
      <div class="kpi"><div class="l">Tiempo de vuelo habitual</div><div class="v">≈ ${esc(t.txt)}</div><div class="sub" style="font-size:11px">vuelo directo</div></div></div>
      <p class="sub">Salida: <b>${esc(t.o.nombre)}</b> · Llegada: <b>${esc(t.d.nombre)}</b>. ${/elegido/.test(txt) ? esc(txt) : 'Cuando elijas un vuelo verás aquí su duración real.'}</p>
      <p class="sub" style="font-size:12px">El tiempo habitual se calcula a unos 750 km/h más unos 35 min de despegue y aterrizaje. Con escalas, el viaje dura más.</p>`
    : '<div class="aviso">Elige los aeropuertos (pestaña Vuelos o en el cuestionario) para ver la distancia y el tiempo de vuelo.</div>'}</div>
    ${usaAlquiler ? panelCombAlquiler(v) : ''}`;
}
function tRuta(v) {
  if (Calc.enTramos(v)) return tRutaTramos(v);
  if (Calc.usa(v, 'avion') && !Calc.usaCoche(v)) return tRutaAvion(v);
  const r = v.ruta, c = v.combustible || {};
  const puntos = [v.origen, ...(v.destinos || [])].filter(Boolean);
  const tabla = r ? `<table class="tabla"><thead><tr><th>Desde</th><th>Hasta</th><th class="num">Distancia</th><th class="num">Tiempo</th></tr></thead><tbody>
    ${r.tramos.map(t => `<tr><td>${esc(t.de)}</td><td>${esc(t.a)}</td><td class="num">${Math.round(t.km)} km</td><td class="num">${Math.floor(t.min / 60)} h ${Math.round(t.min % 60)} min</td></tr>`).join('')}
    ${(() => { const k = Calc.kmIdaVuelta(v); return k && k.vuelve ? `<tr><td colspan="2"><b>Ida</b></td><td class="num"><b>${Math.round(k.ida)} km</b></td><td class="num">${Math.floor(k.minIda / 60)} h ${Math.round(k.minIda % 60)} min</td></tr><tr><td colspan="2"><b>Vuelta</b></td><td class="num"><b>${Math.round(k.vuelta)} km</b></td><td class="num">${Math.floor(k.minVuelta / 60)} h ${Math.round(k.minVuelta % 60)} min</td></tr>` : ''; })()}
    <tr class="total"><td>Total estimado</td><td></td><td class="num">${Math.round(r.totalKm)} km</td><td class="num">${Math.floor(r.tramos.reduce((s, t) => s + t.min, 0) / 60)} h ${Math.round(r.tramos.reduce((s, t) => s + t.min, 0) % 60)} min</td></tr></tbody></table>` : '';
  const comb = Calc.combustible(v);
  const usa = Calc.usaCoche(v);
  return kpis(v) + `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
    <div><h3 style="margin:0">Ruta: ${esc(puntos.join(' → '))}${v.idaYVuelta && usa ? ' → ' + esc(v.origen) : ''}</h3><div class="sub">Distancias por carretera calculadas con OpenStreetMap.</div></div>
    <div class="acciones"><button class="btn" data-act="calcRuta">🗺️ ${r ? 'Recalcular' : 'Calcular'} ruta</button>
    <button class="btn sec" data-act="abrir" data-url="https://www.google.com/maps/dir/${puntos.concat(v.idaYVuelta && usa ? [v.origen] : []).map(encodeURIComponent).join('/')}" data-titulo="Ruta en Google Maps">Ver en Google Maps</button>
    <button class="btn sec" data-act="abrir" data-url="https://www.viamichelin.es/" data-titulo="ViaMichelin">Peajes (ViaMichelin)</button></div></div>
    <div id="rutaEstado"></div>${puntos.length < 2 ? '<div class="aviso">Indica la ciudad de salida y el destino en el cuestionario para calcular la ruta.</div>' : ''}
    ${puntos.length >= 2 ? mapaGoogle(v, puntos.concat(v.idaYVuelta && usa ? [v.origen] : [])) : ''}${tabla}</div>
    ${usa ? `<div class="panel"><h3>⛽ Gasto en combustible</h3>
    <div class="form" style="grid-template-columns:repeat(4,1fr)">
      <div class="campo"><label class="titulo">Combustible</label><select id="cTipo">${Object.entries(Calc.COMB).map(([k, l]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="campo"><label class="titulo">Consumo (l/100 km)</label><input type="number" id="cConsumo" step="0.1" min="1" value="${c.consumo ?? aj().consumo}"></div>
      <div class="campo"><label class="titulo">Precio (€/litro)</label><input type="number" id="cPrecio" step="0.001" min="0" value="${c.precio ?? ''}" placeholder="Pulsa “Precio real”"></div>
      <div class="campo"><label class="titulo">Peajes y parking (€)</label><input type="number" id="cPeajes" min="0" step="0.01" value="${v.peajes ?? ''}"></div><div class="campo"><label class="titulo">➕ Km intermedios estimados</label><input type="number" id="cKmExtra" min="0" step="1" value="${v.kmExtra ?? ''}" placeholder="Ej.: 150"><div class="ayuda">Excursiones y desplazamientos locales con el coche, además de los km de la ruta.</div></div></div>
    <div class="acciones" style="margin-top:12px"><button class="btn" data-act="precioReal">📡 Precio real medio de hoy</button><button class="btn sec" data-act="guardarComb">💾 Guardar</button></div>
    <div id="fuelInfo">${c.fuente ? `<div class="sub" style="margin-top:8px">Precio: ${esc(c.fuente)} ${c.fecha ? '· ' + esc(c.fecha) : ''}</div>` : ''}</div>
    ${comb ? `<div class="kpis" style="margin-top:14px"><div class="kpi"><div class="l">Km totales${+v.kmExtra ? ' (' + Math.round(comb.km - +v.kmExtra) + ' ruta + ' + Math.round(+v.kmExtra) + ' intermedios)' : ''}</div><div class="v">${Math.round(comb.km)}</div></div><div class="kpi"><div class="l">Litros</div><div class="v">${comb.litros.toFixed(1)}</div></div><div class="kpi"><div class="l">Coste combustible</div><div class="v" style="color:var(--ambar)">${Calc.eur(comb.coste)}</div></div><div class="kpi"><div class="l">Por persona</div><div class="v">${Calc.eur(comb.coste / Math.max(1, +v.personas))}</div></div></div>` : (r ? '' : '<p class="sub">Calcula la ruta para estimar el gasto.</p>')}
    ${v.ambito === 'internacional' ? '<div class="aviso">El precio real automático es la media de España. En el extranjero, introduce el precio del país de destino.</div>' : ''}</div>`
    : '<div class="info">Has elegido viajar en ' + esc(Calc.txtTransportes(v)) + '. Las distancias sirven de referencia; el gasto de combustible del viaje principal solo se calcula para coche propio o de alquiler.</div>' + panelCombAlquiler(v)}`;
}
// Ruta y gasolina cuando el viaje es por tramos: solo cuentan los tramos en coche (propio o de alquiler)
function tRutaTramos(v) {
  const r = v.ruta, c = v.combustible || {}, comb = Calc.combustible(v), hayCoche = v.tramos.some(t => Tramos.esCoche(t));
  const tabla = r ? `<table class="tabla"><thead><tr><th>Tramo en coche</th><th class="num">Distancia</th><th class="num">Tiempo</th></tr></thead><tbody>${r.tramos.map(t => `<tr><td>${esc(t.de)} → ${esc(t.a)}</td><td class="num">${Math.round(t.km)} km</td><td class="num">${Math.floor(t.min / 60)} h ${Math.round(t.min % 60)} min</td></tr>`).join('')}
    <tr class="total"><td>Total en coche</td><td class="num">${Math.round(r.totalKm)} km</td><td class="num">${Math.floor(r.tramos.reduce((s, t) => s + t.min, 0) / 60)} h ${Math.round(r.tramos.reduce((s, t) => s + t.min, 0) % 60)} min</td></tr></tbody></table>` : '';
  return kpis(v) + Tramos.panelRecorrido(v) + (hayCoche ? `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0">🗺️ Kilómetros en coche</h3><div class="sub">Solo los tramos en coche (no los vuelos ni el transporte público). Distancias por carretera con OpenStreetMap.</div></div>
    <button class="btn" data-act="calcRuta">🗺️ ${r ? 'Recalcular' : 'Calcular'} ruta en coche</button></div><div id="rutaEstado"></div>${tabla}</div>
    <div class="panel"><h3>⛽ Gasto en combustible (solo tramos en coche)</h3>
    <div class="form" style="grid-template-columns:repeat(4,1fr)">
      <div class="campo"><label class="titulo">Combustible</label><select id="cTipo">${Object.entries(Calc.COMB).map(([k, l]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="campo"><label class="titulo">Consumo (l/100 km)</label><input type="number" id="cConsumo" step="0.1" min="1" value="${c.consumo ?? aj().consumo}"></div>
      <div class="campo"><label class="titulo">Precio (€/litro) en el país del viaje</label><input type="number" id="cPrecio" step="0.001" min="0" value="${c.precio ?? ''}"></div>
      <div class="campo"><label class="titulo">Peajes, viñeta y parking (€)</label><input type="number" id="cPeajes" min="0" step="0.01" value="${v.peajes ?? ''}"></div><div class="campo"><label class="titulo">➕ Km intermedios estimados</label><input type="number" id="cKmExtra" min="0" step="1" value="${v.kmExtra ?? ''}" placeholder="Ej.: 150"><div class="ayuda">Excursiones y desplazamientos locales con el coche, además de los km de la ruta.</div></div></div>
    <div class="acciones" style="margin-top:12px"><button class="btn sec" data-act="guardarComb">💾 Guardar</button></div>
    ${comb ? `<div class="kpis" style="margin-top:14px"><div class="kpi"><div class="l">Km totales${+v.kmExtra ? ' (' + Math.round(comb.km - +v.kmExtra) + ' ruta + ' + Math.round(+v.kmExtra) + ' intermedios)' : ''}</div><div class="v">${Math.round(comb.km)}</div></div><div class="kpi"><div class="l">Litros</div><div class="v">${comb.litros.toFixed(1)}</div></div><div class="kpi"><div class="l">Coste combustible</div><div class="v" style="color:var(--ambar)">${Calc.eur(comb.coste)}</div></div><div class="kpi"><div class="l">Por persona</div><div class="v">${Calc.eur(comb.coste / Math.max(1, +v.personas))}</div></div></div>` : '<div class="info" style="margin-top:12px">Pulsa «Calcular ruta en coche» para ver los kilómetros y el gasto.</div>'}
    <div class="aviso" style="margin-top:10px">El precio automático de España no vale en Alemania o Suiza: escribe el precio por litro de allí. En Suiza y Austria, recuerda la viñeta de autopista.</div></div>` : '<div class="info">Este recorrido no incluye tramos en coche, así que no hay gasolina que calcular.</div>');
}
// Gasolina del coche de alquiler recogido en el aeropuerto/estación de destino
function panelCombAlquiler(v) {
  if (Calc.enTramos(v) || !Calc.usa(v, 'avion', 'tren', 'ave')) return '';
  const a = v.combAlquiler || {}, lugar = Calc.usa(v, 'avion') ? 'aeropuerto' : 'estación';
  return `<div class="panel"><h3 style="margin-top:0">🚗⛽ Gasolina del coche de alquiler</h3>
    <div class="sub">Si alquilas un coche al llegar, calcula la gasolina desde el ${lugar} de destino hasta el alojamiento y la vuelta${(v.destinos || []).filter(Boolean).length > 1 ? ', pasando por todas las paradas de la ruta' : ''}. Añade los km que pienses hacer allí (excursiones, visitas).</div>
    <div class="form" style="grid-template-columns:repeat(4,1fr);margin-top:10px">
      <div class="campo"><label class="titulo">Km extra en destino</label><input type="number" id="caExtra" min="0" step="1" value="${a.extraKm ?? (v.excursiones || []).reduce((s, x) => s + 2 * (+x.km || 0), 0) ?? 0}"></div>
      <div class="campo"><label class="titulo">Consumo (l/100 km)</label><input type="number" id="caConsumo" step="0.1" min="1" value="${a.consumo ?? aj().consumo ?? 8}"></div>
      <div class="campo"><label class="titulo">Precio (€/litro)</label><input type="number" id="caPrecio" step="0.001" min="0" value="${a.precio ?? aj().precioComb ?? 1.29}"></div>
      <div class="campo"><label class="titulo">&nbsp;</label><button class="btn" data-act="calcCombAlq">🧮 ${a.coste != null ? 'Recalcular' : 'Calcular'}</button></div></div>
    <div id="caEstado"></div>
    ${a.coste != null ? `<table class="tabla" style="margin-top:10px"><tbody>${(a.tramos || []).map(t => `<tr><td>${esc(t.de)} → ${esc(t.a)}</td><td class="num">${t.km.toFixed(1)} km</td></tr>`).join('')}
      ${a.extraKm ? `<tr><td>Km extra en destino</td><td class="num">${(+a.extraKm).toFixed(0)} km</td></tr>` : ''}
      <tr class="total"><td>Total: ${a.km.toFixed(0)} km · ${a.litros.toFixed(1)} litros</td><td class="num">${Calc.eur(a.coste)}</td></tr></tbody></table>
      <div class="sub" style="margin-top:6px">Sumado al presupuesto como “Gasolina coche de alquiler”. El precio del alquiler va en la pestaña Alquiler coche. <button class="btn borde peq" data-act="quitarCombAlq">Quitar del presupuesto</button></div>` : ''}
    ${v.ambito === 'internacional' ? '<div class="aviso">En el extranjero, pon el precio de la gasolina del país de destino.</div>' : ''}</div>`;
}
ACT.calcCombAlq = async el => {
  const v = viaje(), st = $('#caEstado'); el.disabled = true; st.innerHTML = '<p><span class="cargando"></span> Calculando la ruta del coche de alquiler…</p>';
  try {
    if (Calc.usa(v, 'avion') && (!v.iataOrigen || !v.iataDestino) && typeof autoCodigos === 'function') await autoCodigos(v); // eslint-disable-line no-undef
    const llegada = await puntoLlegada(v, 'destino'); // eslint-disable-line no-undef
    const alojs = Calc.unicos((v.items || []).filter(i => i.cat === 'alojamiento' && (i.estado === 'elegida' || i.estado === 'reservada'))).sort((a, b) => (a.parada ?? 0) - (b.parada ?? 0));
    const pts = [];
    if (alojs.length) { for (const al of alojs) { const p = al.lat != null ? { lat: +al.lat, lon: +al.lon } : await geocode(al.direccion || al.concepto + ', ' + (al.paradaNombre || destActual(v))).catch(() => null); if (p) pts.push({ ...p, etiqueta: al.concepto }); } }
    if (!pts.length) for (const d of (v.destinos || []).filter(Boolean)) pts.push({ ...(await geocode(d)), etiqueta: d });
    const ruta = [llegada, ...pts, llegada];
    const r = await bridge.getJson('https://router.project-osrm.org/route/v1/driving/' + ruta.map(c => c.lon + ',' + c.lat).join(';') + '?overview=false');
    const tramos = ruta.slice(1).map((p, i) => ({ de: ruta[i].etiqueta, a: p.etiqueta, km: r.routes && r.routes[0] && r.routes[0].legs ? r.routes[0].legs[i].distance / 1000 : distKm(ruta[i], p) * 1.25 }));
    const extraKm = Math.max(0, +$('#caExtra').value || 0), consumo = +$('#caConsumo').value || 8, precio = +$('#caPrecio').value || 1.29;
    const km = tramos.reduce((s, t) => s + t.km, 0) + extraKm, litros = km * consumo / 100;
    v.combAlquiler = { tramos, extraKm, consumo, precio, km, litros, coste: Math.round(litros * precio * 100) / 100, fecha: new Date().toISOString() };
    await guardar(); render(); toast('⛽ Gasolina del coche de alquiler: ' + Calc.eur(v.combAlquiler.coste));
  } catch (e) { el.disabled = false; st.innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
};
ACT.quitarCombAlq = async () => { const v = viaje(); delete v.combAlquiler; await guardar(); render(); };
ACT.calcRuta = async () => {
  const v = viaje(); const usa = Calc.usaCoche(v);
  if (Calc.enTramos(v)) {
    const st = $('#rutaEstado'); st.innerHTML = '<p><span class="cargando"></span> Calculando los tramos en coche…</p>';
    try { await Tramos.calcularRuta(v, t => { st.innerHTML = '<p><span class="cargando"></span> ' + esc(t) + '</p>'; }); await guardar(); render(); toast('🗺️ ' + Math.round(v.ruta.totalKm) + ' km en coche'); }
    catch (e) { st.innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
    return;
  }
  const puntos = [v.origen, ...(v.destinos || [])].filter(Boolean);
  if (puntos.length < 2) return toast('⚠️ Faltan origen o destino');
  if (usa && v.idaYVuelta) puntos.push(v.origen);
  const st = $('#rutaEstado'); st.innerHTML = '<p><span class="cargando"></span> Localizando lugares…</p>';
  try {
    const coords = [];
    for (const p of puntos) {
      coords.push(await geocode(p));
    }
    st.innerHTML = '<p><span class="cargando"></span> Calculando distancias por carretera…</p>';
    const r = await bridge.getJson('https://router.project-osrm.org/route/v1/driving/' + coords.map(c => c.lon + ',' + c.lat).join(';') + '?overview=full&geometries=geojson');
    if (r.code !== 'Ok') throw new Error('No hay ruta por carretera entre estos puntos.');
    const ruta = r.routes[0];
    v.ruta = { tramos: ruta.legs.map((l, i) => ({ de: puntos[i], a: puntos[i + 1], km: l.distance / 1000, min: l.duration / 60 })), totalKm: ruta.distance / 1000, geo: ruta.geometry.coordinates.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 800)) === 0), puntos: coords.map((c, i) => ({ ...c, etiqueta: puntos[i] })), fecha: new Date().toISOString() };
    await guardar(); render(); toast('🗺️ Ruta calculada: ' + Math.round(v.ruta.totalKm) + ' km');
  } catch (e) { st.innerHTML = `<div class="aviso">⚠️ ${esc(errMsg(e))}</div>`; }
};
function leerComb() {
  const v = viaje(); v.combustible = v.combustible || {};
  v.combustible.tipo = $('#cTipo').value; v.combustible.consumo = +$('#cConsumo').value || 0;
  const p = $('#cPrecio').value; if (p !== '' && +p !== v.combustible.precio) { v.combustible.precio = +p; v.combustible.fuente = v.combustible.fuente && v.combustible._auto === +p ? v.combustible.fuente : 'Introducido manualmente'; }
  v.peajes = $('#cPeajes').value;
  const ke = $('#cKmExtra'); if (ke) v.kmExtra = ke.value === '' ? '' : Math.max(0, +ke.value || 0);
}
ACT.guardarComb = async () => { leerComb(); await guardar(); render(); toast('💾 Guardado'); };
ACT.precioReal = async el => {
  leerComb(); el.disabled = true; $('#fuelInfo').innerHTML = '<p><span class="cargando"></span> Consultando precios oficiales de más de 11.000 gasolineras…</p>';
  const f = await bridge.fuel(true); el.disabled = false;
  const v = viaje();
  if (f.error) { $('#fuelInfo').innerHTML = `<div class="aviso">⚠️ ${esc(f.error)}</div>`; return; }
  const tipo = v.combustible.tipo;
  const precio = f.medias[tipo];
  if (!precio) { $('#fuelInfo').innerHTML = '<div class="aviso">No hay datos para ese combustible.</div>'; return; }
  Object.assign(v.combustible, { precio, _auto: precio, fuente: 'media nacional de ' + f.estaciones + ' gasolineras (Ministerio)', fecha: f.fecha });
  await guardar(); render(); toast('⛽ Precio medio actualizado: ' + precio.toFixed(3) + ' €/l' + (f.aviso ? ' (' + f.aviso + ')' : ''), 5000);
};
// Mapa de Google Maps incrustado con la ruta (sin clave). Respaldo: mapa abierto de OpenStreetMap
function urlMapaGoogle(puntos) {
  const q = p => encodeURIComponent(p).replace(/%20/g, '+');
  return 'https://maps.google.com/maps?hl=es&output=embed&saddr=' + q(puntos[0]) + '&daddr=' + puntos.slice(1).map(q).join('+to:');
}
function mapaGoogle(v, puntos) {
  const osm = S.mapaOSM && v.ruta;
  return `<div class="mapa-cab"><span class="sub">${osm ? 'Mapa abierto (OpenStreetMap)' : 'Mapa de Google Maps · puedes moverlo y hacer zoom'}</span>
    ${v.ruta ? `<button class="btn borde peq" data-act="mapaAlterno">${osm ? '🗺️ Volver a Google Maps' : 'Ver mapa alternativo'}</button>` : ''}</div>
    ${osm ? '<div id="mapa"></div>' : `<iframe class="mapa-google" src="${esc(urlMapaGoogle(puntos))}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen title="Ruta en Google Maps"></iframe>`}`;
}
ACT.mapaAlterno = () => { S.mapaOSM = !S.mapaOSM; render(); };
function pintarMapa(v) {
  const el = $('#mapa'); if (!el || !v.ruta || !window.L) return;
  try {
    S.map = L.map(el, { scrollWheelZoom: true });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { attribution: '© OpenStreetMap © CARTO', subdomains: 'abcd', maxZoom: 19 }).addTo(S.map);
    const linea = L.polyline(v.ruta.geo.map(([lo, la]) => [la, lo]), { color: '#F54E24', weight: 5, opacity: .9 }).addTo(S.map);
    (v.ruta.puntos || []).forEach((p, i) => L.circleMarker([p.lat, p.lon], { radius: 8, color: '#fff', weight: 2, fillColor: i === 0 ? '#FF9900' : '#F54E24', fillOpacity: 1 }).addTo(S.map).bindTooltip((i + 1) + '. ' + p.etiqueta));
    S.map.fitBounds(linea.getBounds(), { padding: [30, 30] });
  } catch (e) { el.innerHTML = '<p class="sub" style="padding:20px">No se pudo cargar el mapa.</p>'; }
}

// --------- Buscadores
const CAT_DE_TAB = { alojamiento: 'alojamiento', trenes: 'tren', vuelos: 'vuelo', coche: 'coche', actividades: 'actividad' };
const TXT_TAB = {
  alojamiento: 'Se abren los buscadores con tus fechas, personas y habitaciones. Reserva dentro de la app y pulsa “➕ Guardar en mi viaje” en la barra del navegador para añadir el precio al presupuesto.',
  trenes: 'Renfe, Iryo y Ouigo no permiten enlazar una búsqueda ya rellenada: usa “Copiar datos” y pégalos. En Trainline/Omio puedes filtrar trenes directos; los asientos juntos se eligen en el plano del tren al comprar.',
  vuelos: 'Busca la tarifa más económica: Google Flights y Skyscanner muestran calendario de precios. Los asientos juntos suelen pagarse aparte en las low cost: añádelo como coste extra.',
  coche: 'Compara el precio total con tasas y seguros. Revisa franquicia, política de combustible (lleno/lleno) y kilometraje.',
  actividades: 'Museos, eventos, visitas guiadas, parques temáticos y espectáculos. Muchas permiten cancelación gratuita hasta 24 h antes.'
};
function tBusqueda(tab) {
  const v = viaje(); const cat = CAT_DE_TAB[tab];
  const dests = (v.destinos || []).filter(Boolean);
  const dest = dests[S.destSel] || dests[0] || '';
  const vp = tab === 'alojamiento' ? Calc.vParada(v, S.destSel || 0) : v;
  const provs = Proveedores[tab](vp, dests.length > 1 ? dest : undefined);
  const datos = `${v.origen || ''} → ${dest} · ida ${Calc.fecha(v.ida)}${v.vuelta ? ' · vuelta ' + Calc.fecha(v.vuelta) : ''} · ${v.personas} personas`;
  const pars = Calc.paradas(v);
  const sel = dests.length > 1 ? `<div class="chips" style="margin-bottom:12px">${dests.map((d, i) => `<label class="chip ${i === (S.destSel || 0) ? 'on' : ''}" data-act="destSel" data-i="${i}">📍 ${esc(d)}${tab === 'alojamiento' && pars[i] ? ' · ' + (pars[i].noches ? pars[i].noches + ' noche' + (pars[i].noches > 1 ? 's' : '') : 'sin pernoctar') : ''}</label>`).join('')}</div>` : '';
  const pAct = pars[S.destSel || 0];
  const bannerParada = tab === 'alojamiento' && dests.length > 1 && pAct ? `<div class="panel" style="border-color:var(--ambar)"><h3 style="margin-top:0">🛏️ Alojamiento por paradas</h3><div class="chips" style="margin-bottom:8px">${pars.map((p, i) => `<label class="chip ${i === (S.destSel || 0) ? 'on' : ''}" data-act="destSel" data-i="${i}">${i + 1}. ${esc(p.destino)} · ${p.noches ? p.noches + ' noche' + (p.noches > 1 ? 's' : '') + (p.ida ? ' (' + Calc.fecha(p.ida) + ' → ' + Calc.fecha(p.vuelta) + ')' : '') : 'sin pernoctar'}${(v.items || []).some(x => x.cat === 'alojamiento' && x.parada === i && x.estado !== 'opcion') ? ' ✅' : ''}</label>`).join('')}</div>
    <div class="sub">${pAct.noches ? `Ahora buscas para <b>${esc(pAct.destino)}</b>: ${pAct.noches} noche${pAct.noches > 1 ? 's' : ''}${pAct.ida ? ', del ' + Calc.fecha(pAct.ida) + ' al ' + Calc.fecha(pAct.vuelta) : ''}. Los precios son de esas noches. Cuando elijas este, pasa a la siguiente parada.` : `En <b>${esc(pAct.destino)}</b> no pernoctas: no hace falta alojamiento. Elige otra parada.`}${pars.reduce((s, p) => s + p.noches, 0) < Calc.noches(v) ? `<div class="aviso" style="margin-top:8px">Las paradas suman ${pars.reduce((s, p) => s + p.noches, 0)} de ${Calc.noches(v)} noches. Ajusta las noches en “Editar cuestionario”.</div>` : ''}</div></div>` : '';
  const items = (v.items || []).filter(i => i.cat === cat);
  const auto = (tab === 'vuelos' ? (Calc.enTramos(v) ? Tramos.panelVuelos(v) : panelAeropuertos(v)) : '') + (['alojamiento', 'vuelos', 'actividades', 'coche'].includes(tab) && !(tab === 'alojamiento' && dests.length > 1 && pAct && !pAct.noches) ? panelAuto(tab) : '');
  const webs = `<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div class="sub">${TXT_TAB[tab]}</div>
    <button class="btn sec peq" data-act="copiar" data-texto="${esc(datos)}">📋 Copiar datos</button></div>
    <div style="margin-top:14px">${sel}<div class="proveedores">${provs.map(p => `<div class="prov"><div class="nombre">${esc(p.nombre)} ${p.etiqueta ? `<span class="etiqueta ${/cup|barat|chollo/i.test(p.etiqueta) ? 'ambar' : 'naranja'}">${esc(p.etiqueta)}</span>` : ''}</div><div class="nota">${esc(p.nota)}</div>
      <div class="acciones"><button class="btn peq" data-act="abrir" data-url="${esc(p.url)}" data-titulo="${esc(p.nombre)}">🔍 Buscar</button><button class="btn sec peq" data-act="externo" data-url="${esc(p.url)}" title="Abrir en tu navegador">↗</button></div></div>`).join('')}</div></div>`;
  return kpis(v) + bannerParada + auto + (auto ? desplegable('webs-' + tab, '🌐 O búscalo tú en las webs', webs, provs.length + ' webs con tus datos ya rellenados') : `<div class="panel"><h3 style="margin-top:0">Buscar ${esc(Calc.CATS[cat].replace(/^\S+\s/, '').toLowerCase())}</h3>${webs}</div>`) + `
    <div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Mis opciones de ${esc(Calc.CATS[cat].replace(/^\S+\s/, '').toLowerCase())} (${items.length})</h3>
    <button class="btn" data-act="nuevoItem" data-cat="${cat}">➕ Añadir opción</button></div>
    ${items.length ? tablaItems(v, items) : '<p class="sub">Cuando encuentres algo interesante, guárdalo aquí con su precio para compararlo y sumarlo al presupuesto.</p>'}</div>`;
}
ACT.destSel = el => { S.destSel = +el.dataset.i; render(); };
// Bloque desplegable (cerrado por defecto); recuerda si lo dejaste abierto
function desplegable(id, titulo, html, resumen) {
  const abierto = (aj().desplegables || {})[id];
  return `<details class="panel desplegable" data-desp="${esc(id)}" ${abierto ? 'open' : ''}><summary><span class="titulo-desp">${titulo}</span>${resumen ? `<span class="sub" style="font-size:12px;margin-left:8px">${esc(resumen)}</span>` : ''}<span class="flecha">▾</span></summary><div style="margin-top:12px">${html}</div></details>`;
}
document.addEventListener('toggle', e => {
  const d = e.target; if (!d.matches || !d.matches('details[data-desp]')) return;
  DB.ajustes.desplegables = Object.assign({}, DB.ajustes.desplegables, { [d.dataset.desp]: d.open }); guardar();
}, true);

function tablaItems(v, items) {
  const min = Math.min(...items.map(i => Calc.itemTotal(i, v)));
  return `<table class="tabla" style="margin-top:12px"><thead><tr><th>Concepto</th><th>Proveedor</th><th>Estado</th><th class="num">Precio</th><th class="num">Importe</th><th></th></tr></thead><tbody>
    ${items.map(i => { const t = Calc.itemTotal(i, v); return `<tr><td><b>${esc(i.concepto)}</b>${t === min && items.length > 1 ? ' <span class="etiqueta ambar">Más barato</span>' : ''}${i.fecha ? `<div class="sub" style="font-size:12px">${Calc.fecha(i.fecha)} ${esc(i.hora || '')}</div>` : ''}${i.telefono || i.direccion ? `<div class="sub" style="font-size:12px">${i.telefono ? '📞 ' + esc(i.telefono) : ''} ${i.direccion ? '📍 ' + esc(i.direccion) : ''}</div>` : ''}${Calc.extrasDe(i).length ? `<div class="sub" style="font-size:12px;color:var(--ambar)">➕ Aparte: ${esc(Calc.extrasTxt(i))}</div>` : ''}${i.notas ? `<div class="sub" style="font-size:12px">${esc(i.notas)}</div>` : ''}</td>
      <td>${esc(i.proveedor || '')}${i.url ? ` <a href="#" data-act="abrir" data-url="${esc(i.url)}">ver</a>` : ''}</td>
      <td><select data-estado="${i.id}" style="width:auto">${Object.entries(Calc.ESTADOS).map(([k, l]) => `<option value="${k}" ${i.estado === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      ${Calc.pendiente(i) ? `<td class="num" colspan="2"><span class="etiqueta ambar">Precio pendiente</span><div><button class="btn borde peq" style="margin-top:4px" data-act="editItem" data-id="${i.id}">💶 Poner precio</button></div></td>` : `<td class="num">${Calc.eur(+i.precio)}<div class="sub" style="font-size:11px">${Calc.MODOS[i.modo] || ''}</div></td><td class="num"><b>${Calc.eur(t)}</b></td>`}
      <td class="num">${i.cat === 'alojamiento' && i.estado !== 'reservada' ? `<button class="btn peq" data-act="reservarAloj" data-id="${i.id}" title="Reservar alojamiento ahora">🛎️ Reservar</button> ` : ''}${i.cat === 'actividad' && i.estado !== 'reservada' ? `<button class="btn peq" data-act="reservarAct" data-id="${i.id}" title="Comprar entradas">🎟️ Entradas</button> ` : ''}<button class="btn sec peq" data-act="editItem" data-id="${i.id}">✏️</button> <button class="btn peligro peq" data-act="borrarItem" data-id="${i.id}">🗑</button></td></tr>`; }).join('')}</tbody></table>`;
}
document.addEventListener('change', async e => {
  const s = e.target.closest('[data-estado]'); if (!s) return;
  const v = viaje(), it = v.items.find(i => i.id === s.dataset.estado);
  if (['elegida', 'reservada'].includes(s.value) && !ELEG(it) && !(await resolverEleccion(v, it))) return render();
  it.estado = s.value; await guardar(); render();
  if (it.cat === 'alojamiento' && it.estado !== 'opcion' && (v.excursiones || []).length) { await Plan.recalcularExcursiones(v); render(); }
});

// Monedas y cambio a euros (BCE vía Frankfurter; respaldo open.er-api.com). Caché de 12 horas.
const MONEDAS = { EUR: 'Euro', USD: 'Dólar EE. UU.', GBP: 'Libra esterlina', JPY: 'Yen japonés', CHF: 'Franco suizo', CNY: 'Yuan chino', KRW: 'Won surcoreano', THB: 'Baht tailandés', MXN: 'Peso mexicano', CAD: 'Dólar canadiense', AUD: 'Dólar australiano', NZD: 'Dólar neozelandés', SEK: 'Corona sueca', NOK: 'Corona noruega', DKK: 'Corona danesa', ISK: 'Corona islandesa', PLN: 'Esloti polaco', CZK: 'Corona checa', HUF: 'Forinto húngaro', RON: 'Leu rumano', BGN: 'Lev búlgaro', TRY: 'Lira turca', MAD: 'Dírham marroquí', EGP: 'Libra egipcia', AED: 'Dírham de EAU', INR: 'Rupia india', IDR: 'Rupia indonesia', VND: 'Dong vietnamita', SGD: 'Dólar de Singapur', HKD: 'Dólar de Hong Kong', BRL: 'Real brasileño', ARS: 'Peso argentino', CLP: 'Peso chileno', COP: 'Peso colombiano', PEN: 'Sol peruano', ZAR: 'Rand sudafricano' };
async function tasaEUR(mon) {
  if (mon === 'EUR') return 1;
  const c = DB.cache.fx;
  if (!c || !c.rates || Date.now() - c.ts > 12 * 3600 * 1000 || !c.rates[mon]) {
    let rates = null, fecha = '';
    try { const j = await bridge.getJson('https://api.frankfurter.app/latest?from=EUR'); rates = j.rates; fecha = j.date; } catch { /* respaldo */ }
    if (!rates || !rates[mon]) { try { const j = await bridge.getJson('https://open.er-api.com/v6/latest/EUR'); if (j.rates) { rates = Object.assign({}, j.rates, rates || {}); fecha = fecha || (j.time_last_update_utc || '').slice(5, 16); } } catch { /* sin cambio */ } }
    if (!rates) throw new Error('sin conexión con el servicio de cambio');
    DB.cache.fx = { rates, fecha, ts: Date.now() }; await guardar();
  }
  const r = DB.cache.fx.rates[mon]; if (!r) throw new Error('moneda no disponible');
  return 1 / r;
}
function formItem(it, titulo) {
  const m = modal(`<h2>${titulo}</h2><form class="form" id="fItem">
    <div class="campo"><label class="titulo">Categoría</label><select name="cat">${Object.entries(Calc.CATS).map(([k, l]) => `<option value="${k}" ${it.cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="campo"><label class="titulo">Estado</label><select name="estado">${Object.entries(Calc.ESTADOS).map(([k, l]) => `<option value="${k}" ${it.estado === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="campo completo"><label class="titulo">Concepto</label><input type="text" name="concepto" value="${esc(it.concepto)}" placeholder="Ej.: Hotel Las Rocas, hab. doble con desayuno"></div>
    <div class="campo"><label class="titulo">Proveedor / web</label><input type="text" name="proveedor" value="${esc(it.proveedor)}" placeholder="Booking, Renfe, web oficial…"></div>
    <div class="campo"><label class="titulo">Enlace</label><input type="url" name="url" value="${esc(it.url)}" placeholder="https://…"></div>
    <div class="campo"><label class="titulo">Teléfono de contacto</label><input type="text" name="telefono" value="${esc(it.telefono || '')}" placeholder="+34 …"></div>
    <div class="campo"><label class="titulo">Dirección</label><input type="text" name="direccion" value="${esc(it.direccion || '')}" placeholder="Calle, número, localidad"></div>
    <div class="campo"><label class="titulo">Precio</label><div class="fila" style="gap:6px"><input type="number" name="precioOrig" step="0.01" min="0" value="${it.moneda && it.moneda !== 'EUR' ? (it.precioOrig ?? '') : (it.precio ?? '')}" style="flex:2"><select name="moneda" style="flex:1">${Object.entries(MONEDAS).map(([k, l]) => `<option value="${k}" ${(it.moneda || 'EUR') === k ? 'selected' : ''}>${k} · ${l}</option>`).join('')}</select></div><div class="ayuda" id="cambioTxt">${it.moneda && it.moneda !== 'EUR' ? '≈ ' + Calc.eur(+it.precio) + ' (1 ' + it.moneda + ' = ' + (+it.tasa || 0).toFixed(4) + ' €)' : 'En euros. Si eliges otra moneda, la app lo pasa a euros con el cambio del día.'}</div></div>
    <div class="campo"><label class="titulo">El precio es…</label><select name="modo">${Object.entries(Calc.MODOS).map(([k, l]) => `<option value="${k}" ${it.modo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="campo"><label class="titulo">Fecha (opcional)</label><input type="date" name="fecha" value="${it.fecha || ''}"></div>
    <div class="campo"><label class="titulo">Hasta el día (si ocupa varios)</label><input type="date" name="fechaFin" value="${it.fechaFin || ''}"><div class="ayuda">Ej.: entradas de 2 días: pon aquí el último día.</div></div>
    <div class="campo"><label class="titulo">Hora o horario</label><input type="text" name="hora" value="${esc(it.hora || '')}" placeholder="Vuelo: 08:30 – 11:05 · Parque: 10:00 – 19:00"></div>
    <div class="campo completo"><label class="titulo">➕ Costes aparte (no incluidos en el precio)</label><textarea name="extrasTxt" rows="2" placeholder="Uno por línea: concepto: importe. Ej.: Parking Europa-Park: 10">${esc(Calc.extrasAtexto(it))}</textarea><div class="ayuda">Se suman al precio de este concepto y al total del viaje (parking, consigna, tasas, suplementos…).</div></div>
    <div class="campo completo"><label class="titulo">Notas</label><textarea name="notas" placeholder="Cancelación gratis, asientos juntos, seguro incluido, código de cupón…">${esc(it.notas || '')}</textarea></div>
  </form><div class="acciones" style="justify-content:flex-end;margin-top:16px"><button class="btn sec" data-r="0">Cancelar</button><button class="btn" data-r="1">💾 Guardar</button></div>`);
  m.querySelector('[data-r="0"]').onclick = () => m.remove();
  const fI = m.querySelector('#fItem'), ct = m.querySelector('#cambioTxt');
  const verCambio = async () => {
    const mon = fI.moneda.value, val = +fI.precioOrig.value;
    if (mon === 'EUR') { ct.textContent = 'En euros.'; return; }
    ct.innerHTML = '<span class="cargando"></span> Consultando el cambio…';
    try { const t = await tasaEUR(mon); ct.textContent = (val ? val.toLocaleString('es-ES') + ' ' + mon + ' ≈ ' + Calc.eur(val * t) : '') + ' (1 ' + mon + ' = ' + t.toFixed(4) + ' €, cambio del ' + (DB.cache.fx.fecha || 'día') + ')'; }
    catch (e) { ct.textContent = '⚠️ No se pudo obtener el cambio: ' + errMsg(e); }
  };
  fI.moneda.onchange = verCambio; fI.precioOrig.oninput = () => { if (fI.moneda.value !== 'EUR') verCambio(); };
  m.querySelector('[data-r="1"]').onclick = async () => {
    const f = m.querySelector('#fItem'); const d = Object.fromEntries(new FormData(f));
    if (!d.concepto.trim()) return toast('⚠️ Escribe un concepto');
    if (d.precioOrig === '' || +d.precioOrig < 0) return toast('⚠️ Indica el precio');
    if (d.moneda && d.moneda !== 'EUR') {
      let t; try { t = await tasaEUR(d.moneda); } catch (e) { return toast('⚠️ No se pudo obtener el cambio de ' + d.moneda + ': ' + errMsg(e)); }
      d.precio = Math.round(+d.precioOrig * t * 100) / 100; d.tasa = t; d.precioOrig = +d.precioOrig;
      const nota = `Precio original: ${(+d.precioOrig).toLocaleString('es-ES')} ${d.moneda} (1 ${d.moneda} = ${t.toFixed(4)} €)`;
      d.notas = [String(d.notas || '').replace(/\s*·?\s*Precio original:[^·]*/g, '').trim(), nota].filter(Boolean).join(' · ');
    } else { d.precio = +d.precioOrig; d.moneda = 'EUR'; delete d.precioOrig; delete it.precioOrig; delete it.tasa; d.notas = String(d.notas || '').replace(/\s*·?\s*Precio original:[^·]*/g, '').trim(); }
    it.extras = Calc.extrasDeTexto(d.extrasTxt); delete d.extrasTxt;
    const v0 = viaje(); if (['elegida', 'reservada'].includes(d.estado) && !(ELEG(it) && it.cat === d.cat) && !(await resolverEleccion(v0, Object.assign({}, it, d)))) return;
    Object.assign(it, d, { precio: +d.precio });
    if (+it.precio) { it.precioPendiente = false; it.notas = String(it.notas || '').replace(/\s*·?\s*Precio pendiente de consultar/i, '').trim(); }
    const v = viaje(); v.items = v.items || [];
    if (!v.items.includes(it)) v.items.push(it);
    await guardar(); m.remove(); render(); toast('✅ Opción guardada');
  };
}
ACT.nuevoItem = el => formItem({ id: uid(), cat: el.dataset.cat || 'otros', estado: 'opcion', modo: el.dataset.cat === 'alojamiento' ? 'noche' : el.dataset.cat === 'tren' || el.dataset.cat === 'vuelo' || el.dataset.cat === 'actividad' ? 'persona' : 'total', concepto: '', proveedor: '', url: '' }, 'Añadir opción');
ACT.editItem = el => formItem(viaje().items.find(i => i.id === el.dataset.id), 'Editar opción');
ACT.borrarItem = async el => { if (!(await confirmar('¿Borrar esta opción?'))) return; const v = viaje(); v.items = v.items.filter(i => i.id !== el.dataset.id); await guardar(); render(); };

// Página de resultados: elegir uno concreto
bridge.onPickLinks(lista => {
  if (!viaje()) return toast('Abre primero un viaje para guardar el enlace en él.');
  const m = modal(`<h2>¿Qué resultado quieres guardar?</h2><p class="sub">Elige la opción concreta de la búsqueda (también puedes hacer clic derecho sobre un enlace en el navegador).</p>
    <div>${lista.map((l, i) => `<div class="prov" style="margin-bottom:8px;cursor:pointer" data-i="${i}"><div class="nombre">${esc(l.title)}</div><div class="nota">${esc(l.snippet)}</div><div class="sub" style="font-size:11px">${esc(l.url.slice(0, 90))}</div></div>`).join('')}</div>
    <div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cancelar</button></div>`);
  m.querySelector('[data-r]').onclick = () => m.remove();
  m.querySelectorAll('[data-i]').forEach(el => el.onclick = () => { m.remove(); guardarEnlace(lista[+el.dataset.i]); });
});
// Enlace guardado desde el navegador interno
bridge.onSaveLink(d => guardarEnlace(d));
function guardarEnlace(d) {
  const v = viaje();
  if (!v) return toast('Abre primero un viaje para guardar el enlace en él.');
  let host = ''; try { host = new URL(d.url).hostname.replace(/^www\./, ''); } catch { /* sin host */ }
  const cat = CAT_DE_TAB[S.tab] || (/booking|airbnb|hotel|rural|camping/.test(host) ? 'alojamiento' : /renfe|iryo|ouigo|trainline|omio/.test(host) ? 'tren' : /flight|vuelo|skyscanner|ryanair|vueling|iberia|kayak|momondo/.test(host) ? 'vuelo' : /car|coche/.test(host) ? 'coche' : /getyourguide|civitatis|tiqets|ticket/.test(host) ? 'actividad' : 'otros');
  const ex = window.PaginaItem ? PaginaItem.desde(d, /detalles? de los vuelos|flight details/i.test(d.texto || '') ? 'vuelo' : cat, v) : {};
  const base = { id: uid(), cat, estado: 'opcion', modo: cat === 'alojamiento' ? 'total' : 'persona', concepto: (d.title || '').replace(/\s*[-|·–]\s*(Google|Booking\.com|Tripadvisor).*$/i, '').slice(0, 120), proveedor: host, url: d.url };
  const it = Object.assign(base, ex); if (ex.cat) it.cat = ex.cat;
  formItem(it, 'Guardar en “' + esc(v.nombre) + '”' + (ex.precio || ex.hora ? ' · datos rellenados desde la página, revísalos' : ''));
}

// --------- Seguro de viaje (no se busca: se apunta un presupuesto aproximado y se suma al total)
function tSeguro(v) {
  const its = (v.items || []).filter(i => i.cat === 'seguro');
  const g = Calc.grupo(v), dest = (v.destinos || []).filter(Boolean).join(', ');
  const webs = [['Google: comparar seguros de viaje', 'seguro de viaje familiar ' + (v.ambito === 'internacional' ? 'extranjero ' : '') + dest + ' ' + g.total + ' personas'], ['Google: seguro con cancelación', 'seguro de viaje con cancelación y asistencia médica ' + dest]];
  return kpis(v) + `<div class="panel"><h3 style="margin-top:0">🛡️ Seguro de viaje</h3>
    <div class="sub">La app no busca seguros: contrátalo donde prefieras y apunta aquí un <b>importe aproximado</b> (o el real). Se suma al presupuesto final, al resumen y al informe detallado.</div>
    <div class="form" id="fSeguro" style="margin-top:12px">
      <div class="campo"><label class="titulo">Aseguradora o tipo (opcional)</label><input type="text" id="segConcepto" placeholder="Ej.: Seguro familiar con cancelación"></div>
      <div class="campo"><label class="titulo">Importe total aproximado (€)</label><input type="number" id="segPrecio" min="0" step="1" placeholder="Ej.: 60"></div></div>
    <div class="acciones" style="margin-top:10px"><button class="btn" data-act="segAnadir">➕ Añadir al presupuesto</button>
      ${webs.map(([l, q]) => `<button class="btn sec peq" data-act="abrir" data-url="${esc('https://www.google.com/search?q=' + encodeURIComponent(q))}" data-titulo="Seguros">🔍 ${esc(l)}</button>`).join('')}</div></div>
    <div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Mi seguro (${its.length})</h3><button class="btn sec" data-act="nuevoItem" data-cat="seguro">➕ Con más datos</button></div>
      ${its.length ? tablaItems(v, its) : '<p class="sub">Todavía no has apuntado ningún seguro. Si no lo contratas, déjalo vacío: no suma nada.</p>'}</div>`;
}
ACT.segAnadir = async () => {
  const v = viaje(), pr = +$('#segPrecio').value;
  if (!(pr > 0)) return toast('⚠️ Escribe el importe aproximado del seguro');
  v.items = v.items || [];
  if (!(await resolverEleccion(v, { cat: 'seguro', concepto: ($('#segConcepto').value || '').trim() || 'Seguro de viaje' }))) return;
  v.items.push({ id: uid(), cat: 'seguro', estado: 'elegida', modo: 'total', concepto: ($('#segConcepto').value || '').trim() || 'Seguro de viaje', proveedor: '', url: '', precio: pr, moneda: 'EUR', notas: 'Importe aproximado' });
  await guardar(); render(); toast('✅ Seguro añadido al presupuesto: ' + Calc.eur(pr));
};

// --------- Presupuesto
function tPresupuesto(v, enResumen) {
  const items = v.items || [];
  return (enResumen ? '' : kpis(v)) + `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">🧾 Gestionar opciones y gastos (${items.length})</h3><button class="btn" data-act="nuevoItem" data-cat="otros">➕ Añadir gasto</button></div>
    ${items.length ? Object.keys(Calc.CATS).filter(c => items.some(i => i.cat === c)).map(c => `<h3>${Calc.CATS[c]}</h3>` + tablaItems(v, items.filter(i => i.cat === c))).join('') : '<p class="sub">Aún no hay gastos. Puedes añadir también comidas, seguro de viaje u otros extras.</p>'}
    <div class="info" style="margin-top:14px">💡 Marca como <b>Elegida</b> o <b>Reservada</b> la opción que prefieras de cada categoría. Si no eliges ninguna, el presupuesto usa la más barata. El combustible y los peajes se suman automáticamente.</div></div>`;
}

// --------- Informes
function tInformes(v) {
  if (S.itin && window.Itinerario) return Itinerario.panel(v);
  const tipos = [
    ['resumen', '📄 Informe resumido', 'Total del viaje, por persona y por noche, con los importes por categoría.'],
    ['detallado', '🧭 Informe detallado (itinerario)', 'Como el de Tragacete: portada, tu escapada de un vistazo, el tiempo, el plan hora a hora de cada día, dónde comer, qué ver, equipaje, presupuesto y comprobaciones.'],
    ['agente', '🤝 Informe para agente de viajes', 'Datos del viaje, preferencias, presupuesto de alojamiento y transporte, y tus sugerencias, para que una agencia organice el viaje.'],
    ['equipaje', '🧳 Lista de equipaje', 'Tu lista de la pestaña Equipaje con casillas vacías para imprimirla y tachar a mano lo que ya llevas.']
  ];
  return `<div class="tarjetas">${tipos.map(([k, t, d]) => `<div class="tarjeta"><div class="franja"></div><h3>${t}</h3><p class="meta">${d}</p>
    <div class="acciones">${k === 'detallado' ? `<button class="btn peq" data-act="itinAbrir">🧭 Preparar itinerario${v && v.itin && v.itin.revisado ? ' ✓' : ''}</button>` : ''}<button class="btn sec peq" data-act="verInf" data-k="${k}">👁 Ver</button><button class="btn peq" data-act="pdfInf" data-k="${k}">PDF</button><button class="btn peq" data-act="docInf" data-k="${k}">Word</button><button class="btn sec peq" data-act="printInf" data-k="${k}">🖨 Imprimir</button></div></div>`).join('')}</div>
    ${panelAgente(v)}
    <div class="panel" style="margin-top:16px"><h3 style="margin-top:0">✍️ Sugerencias para el agente de viajes</h3><div class="sub">Lo que escribas aquí aparecerá en el informe para el agente (al verlo, imprimirlo o guardarlo en PDF o Word) en el apartado «Sugerencias del cliente».</div>
      <textarea id="sugAgente" data-sug="1" style="width:100%;min-height:90px;margin-top:8px" placeholder="Ej.: preferimos alojamiento cerca del centro, con parking; si hay oferta de última hora, avisadnos…">${esc(v.sugerenciaAgente || '')}</textarea></div>
    ${!aj().nombreContacto ? '<div class="info" style="margin-top:16px">💡 Añade tu nombre y teléfono en <a href="#" data-act="irAjustes">Ajustes</a> para que aparezcan en el informe para el agente de viajes.</div>' : ''}`;
}
// Elegir qué incluye el informe para la agencia (secciones, categorías del presupuesto y conceptos que se les pide gestionar)
function panelAgente(v) {
  const c = Calc.cfgAgente(v), its = Calc.unicos(v.items || []).filter(i => Calc.catVisible(v, i.cat));
  const chk = (k, l, on) => `<label class="chip"><input type="checkbox" data-ag="${k}" ${on ? 'checked' : ''}>${esc(l)}</label>`;
  const cats = Object.entries(Calc.CATS).filter(([k]) => !['combustible', 'publico'].includes(k));
  return `<div class="panel" style="margin-top:16px"><h3 style="margin-top:0">⚙️ Qué incluir en el informe para el agente</h3>
    <div class="sub">Marca lo que quieres que aparezca. Se guarda solo y afecta a Ver, PDF, Word e Imprimir del informe para el agente.</div>
    <div class="sub" style="margin-top:10px"><b>Apartados</b></div><div class="chips">${Object.entries(Calc.SEC_AG).map(([k, l]) => chk('sec:' + k, l, c.sec[k])).join('')}</div>
    <div class="sub" style="margin-top:10px"><b>Conceptos en el presupuesto orientativo</b></div><div class="chips">${cats.map(([k, l]) => chk('cat:' + k, l, c.cats.includes(k))).join('')}</div>
    <div class="sub" style="margin-top:10px"><b>Gestiones que quieres que haga la agencia</b> (por ejemplo, comprar las entradas de Europa-Park: añádelas antes en la pestaña Actividades)</div>
    ${its.length ? `<div class="chips">${its.map(i => chk('item:' + i.id, (Calc.CATS[i.cat] || '').split(' ')[0] + ' ' + i.concepto, c.items.includes(i.id))).join('')}</div>` : '<div class="sub">Aún no hay conceptos guardados.</div>'}</div>`;
}
document.addEventListener('change', async e => {
  const t = e.target; if (!t.matches || !t.matches('input[data-ag]') || !viaje()) return;
  const v = viaje(), c = Calc.cfgAgente(v), [tipo, k] = t.dataset.ag.split(/:(.+)/);
  if (tipo === 'sec') c.sec[k] = t.checked;
  else { const lst = tipo === 'cat' ? c.cats : c.items; const i = lst.indexOf(k); if (t.checked && i < 0) lst.push(k); if (!t.checked && i >= 0) lst.splice(i, 1); }
  v.agenteCfg = c; await guardar();
});
const informe = k => Informes[k](viaje(), aj());
const nombreArchivo = k => ({ resumen: 'Resumen', detallado: 'Itinerario detallado', agente: 'Solicitud agencia', equipaje: 'Lista de equipaje' }[k] + ' - ' + (viaje().nombre || 'viaje')).replace(/[\\/:*?"<>|]/g, '');
// El informe detallado sigue el modelo del itinerario de Tragacete (itinerario.js)
const htmlInf = async k => k === 'detallado' && window.Itinerario ? (await Itinerario.generar(viaje())).html : Informes.html(informe(k));
// Antes de exportar el detallado por primera vez, la app te hace las preguntas del itinerario
const faltaItin = el => el.dataset.k === 'detallado' && !el.dataset.directo && window.Itinerario && !(viaje().itin && viaje().itin.revisado) && !S.itin;
const abrirItin = () => { document.querySelectorAll('.modal-fondo').forEach(m => m.remove()); S.itin = true; render(); toast('🧭 Antes de exportar, responde estas preguntas para que el itinerario quede completo. Lo que no sepas, déjalo en blanco.', 7000); };
ACT.verInf = async el => {
  const h = await htmlInf(el.dataset.k);
  const m = modal(`<h2>Vista previa</h2><iframe sandbox="" style="width:100%;height:65vh;border:0;background:#fff;border-radius:6px"></iframe><div class="acciones" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Cerrar</button><button class="btn" data-act="pdfInf" data-k="${el.dataset.k}">PDF</button><button class="btn" data-act="docInf" data-k="${el.dataset.k}">Word</button></div>`);
  m.querySelector('.modal').style.width = 'min(1000px,95vw)';
  m.querySelector('iframe').srcdoc = h; m.querySelector('[data-r]').onclick = () => m.remove();
};
ACT.pdfInf = async el => {
  if (faltaItin(el)) return abrirItin();
  const k = el.dataset.k, it = k === 'detallado' && window.Itinerario;
  if (it) toast('⏳ Preparando el itinerario (consultando el tiempo)…', 2500);
  const doc = it ? await Itinerario.generar(viaje()) : null;
  const r = await bridge.exportPdf(doc ? doc.html : Informes.html(informe(k)), nombreArchivo(k), doc ? { pie: doc.pie } : undefined);
  if (r.ok) toast('📄 PDF guardado en ' + esc(r.filePath), 5000);
};
ACT.docInf = async el => { if (faltaItin(el)) return abrirItin(); const k = el.dataset.k; const rep = k === 'detallado' && window.Itinerario ? await Itinerario.generarInforme(viaje()) : informe(k); const r = await bridge.exportDocx(rep, nombreArchivo(k)); if (r.ok) toast('📝 Word guardado en ' + esc(r.filePath), 5000); };
ACT.printInf = async el => { if (faltaItin(el)) return abrirItin(); bridge.print(await htmlInf(el.dataset.k)); };
ACT.irAjustes = () => ir('ajustes');

// --------- Equipaje (lista sugerida + lo que añadas; puedes quitar cualquier elemento)
function sugeridosEquipaje(v) {
  const G = { doc: ['🪪 Documentación', []], ropa: ['👕 Ropa y calzado', []], aseo: ['🧴 Aseo y salud', []], tec: ['🔌 Tecnología', []], trans: ['🚗 Transporte', []], otros: ['🎒 Otros', []] };
  const add = (g, ...x) => G[g][1].push(...x);
  add('doc', 'DNI', 'Tarjeta sanitaria', 'Reservas impresas o en el móvil');
  add('ropa', 'Ropa para ' + Math.max(1, Calc.noches(v)) + ' días', 'Pijama', 'Calzado cómodo');
  add('aseo', 'Neceser', 'Medicación habitual');
  add('tec', 'Cargadores del móvil', 'Batería externa');
  if (v.ambito === 'internacional') { add('doc', 'Pasaporte (comprobar validez)', 'Tarjeta Sanitaria Europea / seguro de viaje', 'Revisar requisitos de entrada y visado'); add('tec', 'Adaptador de enchufe'); }
  if (Calc.usaCoche(v)) { add('doc', 'Carné de conducir', 'Documentación del coche / contrato de alquiler'); add('trans', 'Chalecos y baliza V16', 'Revisar presión de ruedas y niveles'); }
  if (Calc.usa(v, 'avion')) { add('doc', 'Tarjetas de embarque'); add('aseo', 'Líquidos en bolsa (≤100 ml)'); add('trans', 'Comprobar medidas de equipaje de mano'); }
  if ((v.servicios || []).includes('piscina') || (v.servicios || []).includes('spa')) add('ropa', 'Bañador', 'Chanclas', 'Gorro de baño (para spa)');
  if ((v.servicios || []).includes('chimenea') || Calc.tiposAloj(v).some(t => t === 'rural' || t === 'cabanas')) { add('ropa', 'Ropa de abrigo'); add('otros', 'Linterna', 'Juegos de mesa'); }
  if (Calc.tiposAloj(v).includes('camping')) add('otros', 'Saco de dormir', 'Esterilla', 'Linterna frontal', 'Repelente de insectos');
  return G;
}
function gruposEquipaje(v) {
  const quit = new Set(v.equipajeQuitados || []), G = sugeridosEquipaje(v), vistos = new Set();
  const out = Object.values(G).map(([titulo, items]) => ({ titulo, items: items.filter(x => !quit.has(x) && !vistos.has(x) && vistos.add(x)) }));
  out.push({ titulo: '✍️ Añadidos por ti', items: (v.equipajeExtra || []).filter(x => !quit.has(x) && !vistos.has(x) && vistos.add(x)), propios: true });
  return out;
}
const listaEquipaje = v => gruposEquipaje(v).flatMap(g => g.items);
window.Equipaje = { grupos: gruposEquipaje, lista: listaEquipaje };
function tEquipaje(v) {
  const marcados = v.equipaje || {};
  const grupos = gruposEquipaje(v), l = grupos.flatMap(g => g.items);
  const hechos = l.filter(x => marcados[x]).length, nQuit = (v.equipajeQuitados || []).length;
  return `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="margin:0">🧳 Lista de equipaje y documentación (${hechos}/${l.length})</h3>
    <div class="fila" style="max-width:420px"><input type="text" id="nuevoEq" placeholder="Añadir otro elemento (p. ej. gafas de sol)…"><button class="btn peq" style="flex:0" data-act="addEq">➕ Añadir</button></div></div>
    ${grupos.filter(g => g.items.length).map(g => `<h3 style="margin:16px 0 6px">${esc(g.titulo)}</h3><div class="check-lista" style="columns:2">${g.items.map(x => `<div class="eq-item"><label><input type="checkbox" data-eq="${esc(x)}" ${marcados[x] ? 'checked' : ''}> ${esc(x)}</label><button class="quitar" data-act="quitarEq" data-x="${esc(x)}" title="Quitar de la lista">✕</button></div>`).join('')}</div>`).join('')}
    <div class="acciones" style="margin-top:16px;flex-wrap:wrap"><button class="btn sec peq" data-act="printInf" data-k="equipaje">🖨 Imprimir para tachar a mano</button><button class="btn sec peq" data-act="pdfInf" data-k="equipaje">PDF</button><button class="btn sec peq" data-act="docInf" data-k="equipaje">Word</button>
    ${nQuit ? `<button class="btn borde peq" data-act="restaurarEq">↺ Recuperar ${nQuit} elemento${nQuit > 1 ? 's' : ''} quitado${nQuit > 1 ? 's' : ''}</button>` : ''}</div>
    <p class="sub">La lista se sugiere según el tipo de viaje, transporte y alojamiento. Añade lo que quieras y quita con ✕ lo que no necesites. También puedes imprimirla desde la pestaña Informes.</p></div>`;
}
document.addEventListener('change', async e => {
  const c = e.target.closest('[data-eq]'); if (!c) return;
  const v = viaje(); v.equipaje = v.equipaje || {}; v.equipaje[c.dataset.eq] = c.checked; await guardar();
});
ACT.addEq = async () => {
  const t = $('#nuevoEq').value.trim(); if (!t) return;
  const v = viaje(); v.equipajeQuitados = (v.equipajeQuitados || []).filter(x => x !== t);
  if (!listaEquipaje(v).includes(t)) v.equipajeExtra = (v.equipajeExtra || []).concat(t);
  await guardar(); render(); setTimeout(() => { const i = $('#nuevoEq'); if (i) i.focus(); }, 30);
};
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'nuevoEq') { e.preventDefault(); ACT.addEq(); } });
ACT.quitarEq = async el => {
  const v = viaje(), x = el.dataset.x;
  if ((v.equipajeExtra || []).includes(x)) v.equipajeExtra = v.equipajeExtra.filter(y => y !== x);
  else v.equipajeQuitados = (v.equipajeQuitados || []).concat(x);
  if (v.equipaje) delete v.equipaje[x];
  await guardar(); render();
};
ACT.restaurarEq = async () => { const v = viaje(); v.equipajeQuitados = []; await guardar(); render(); };

function montarViaje() {
  const v = viaje(); if (!v) return;
  if (S.tab === 'resumen') { cargarTiempo(v); Mas.montarDocsPais(v, 'docsPaisR'); }
  if (S.tab === 'docs') Mas.montarDocsPais(v, 'docsPaisD');
  if (S.tab === 'guia') Mas.montarGuia(v);
  if (S.tab === 'reservas' && (v.items || []).some(i => i.cat === 'alojamiento' && i.estado === 'elegida') && v.controlPrecios !== hoy() && !S.ctrlAuto) { S.ctrlAuto = true; const b = document.querySelector('[data-act=comprobarPrecios]'); if (b && (!v.controlPrecios || (new Date(hoy()) - new Date(v.controlPrecios)) / 86400000 >= 2)) ACT.comprobarPrecios(b); }
  if (S.tab === 'ruta') setTimeout(() => pintarMapa(v), 30);
}

function vAjustes() {
  const a = aj();
  return `<div class="cabecera"><div><h1>Ajustes</h1><div class="sub">Preferencias por defecto y datos para los informes.</div></div></div>
    <div class="panel"><h3>Tu vehículo</h3><form class="form" id="fAj">
      <div class="campo"><label class="titulo">Consumo medio (l/100 km)</label><input type="number" step="0.1" name="consumo" value="${a.consumo}"></div>
      <div class="campo"><label class="titulo">Precio aproximado del combustible (€/litro)</label><input type="number" step="0.001" name="precioComb" value="${a.precioComb}"><div class="ayuda">Se usa por defecto en cada viaje. En la pestaña Ruta puedes cambiarlo o consultar el precio real del día.</div></div>
      <div class="campo"><label class="titulo">Combustible</label><select name="combustible">${Object.entries(Calc.COMB).map(([k, l]) => `<option value="${k}" ${a.combustible === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="campo"><label class="titulo">Ciudad de salida habitual</label><input type="text" name="origenHabitual" data-ac="1" autocomplete="off" value="${esc(a.origenHabitual || '')}"></div><div></div>
      <div class="campo completo"><h3>🌐 Navegador</h3><label class="chip"><input type="checkbox" name="navExterno" ${a.navExterno ? 'checked' : ''}>Abrir los buscadores y webs de reserva en mi navegador habitual (Chrome, Edge…) en lugar del navegador de la app</label><div class="ayuda">Útil si alguna web no funciona bien dentro de la app. En el navegador de la app también tienes el menú “🌐 Abrir en mi navegador”.</div></div>
      <div class="campo"><label class="titulo">Correo</label><input type="text" name="email" value="${esc(a.email)}"></div><div></div>
    </form><div class="acciones" style="margin-top:14px"><button class="btn" data-act="guardarAj">💾 Guardar ajustes</button></div></div>
    <div class="panel"><h3>Copia de seguridad</h3><p class="sub">Tus viajes se guardan solo en este PC. Haz copias para no perderlos o pasarlos a otro equipo.</p>
    <div class="acciones"><button class="btn sec" data-act="exportarDatos">⬇ Exportar copia</button><button class="btn sec" data-act="importarDatos">⬆ Restaurar copia</button></div><p class="sub" id="rutaDatos" style="font-size:12px"></p></div>`;
}
ACT.guardarAj = async () => {
  const d = Object.fromEntries(new FormData($('#fAj')));
  d.navExterno = !!d.navExterno; d.consumo = +d.consumo || 8; d.precioComb = +String(d.precioComb || '').replace(',', '.') || 1.29; d.taxiBajada = +d.taxiBajada || 4; ['precioMetro', 'precioTren', 'precioBus'].forEach(k => { d[k] = d[k] === '' || d[k] == null ? undefined : +String(d[k]).replace(',', '.'); }); ['precioDesayuno', 'precioComida', 'precioCena'].forEach(k => { d[k] = +d[k] || 0; }); d.taxiKm = +d.taxiKm || 1.2; d.serpapiKey = (d.serpapiKey || '').trim();
  delete d.feeds; delete d.serpapiKey;
  DB.ajustes = Object.assign({ desplegables: DB.ajustes.desplegables }, d); S.chollos = null; await guardar(); toast('💾 Ajustes guardados');
};
ACT.exportarDatos = async () => { if (await bridge.backupExport()) toast('Copia exportada'); };
ACT.importarDatos = async () => { if (!(await confirmar('Restaurar una copia reemplazará todos tus viajes actuales.'))) return; try { const d = await bridge.backupImport(); if (d) { DB = d; toast('Copia restaurada'); ir('inicio'); } } catch (e) { toast('⚠️ ' + esc(e.message)); } };

// ------------------------------------------------------------------ Ayuda
function vAcerca() {
  return `<div class="cabecera"><div><h1>Cómo funciona</h1><div class="sub">Brújula Viajes 2.4</div></div></div>
  <div class="panel"><ol style="line-height:1.9">
    <li><b>Crea un viaje</b> y responde al cuestionario: fechas, personas, transporte, destinos, alojamiento, servicios y precios.</li>
    <li><b>Busca</b> en cada pestaña (alojamiento, trenes, vuelos, alquiler, actividades). Los buscadores se abren con tus datos rellenados en el navegador interno, donde puedes reservar sin salir de la app.</li>
    <li>Cuando encuentres algo, pulsa <b>“➕ Guardar en mi viaje”</b> en la barra superior del navegador y apunta el precio.</li>
    <li>En <b>Ruta y gasolina</b> calcula kilómetros por tramo y el gasto con el precio medio real del día (datos oficiales del Ministerio).</li>
    <li>Marca las opciones elegidas y genera los <b>informes</b> en PDF o Word: resumen, detallado y para agente de viajes.</li>
    <li>¿Sin destino? Mira <b>Chollos e ideas</b>.</li></ol>
  <div class="info">Los precios los muestran las propias webs de reserva y pueden cambiar en cualquier momento. La app no cobra nada ni guarda datos de pago: las reservas se hacen directamente en la web de cada proveedor.</div>
  <p class="sub">Fuentes de datos: OpenStreetMap (Nominatim y OSRM) para rutas, Open-Meteo para el tiempo, Geoportal de Gasolineras del Ministerio para combustible, Google Maps para el mapa de la ruta, búsqueda de Google (SerpApi) para los cupones.</p></div>`;
}

// v1.7: la caché antigua de lugares podía tener ciudades de otro país (p. ej. Granada de Nicaragua);
// se descarta, se recalculan rutas hechas con ella y se ponen los valores de combustible por defecto (8 l/100 km, 1,29 €/l).
function migrar17() {
  if (DB.migrado17) return;
  delete DB.cache.geo;
  if (DB.ajustes.consumo === 6.5 || DB.ajustes.consumo == null) DB.ajustes.consumo = 8;
  if (DB.ajustes.precioComb == null) DB.ajustes.precioComb = 1.29;
  for (const v of DB.viajes) {
    const c = (v.combustible = v.combustible || {});
    if (c.consumo === 6.5 || !c.consumo) c.consumo = DB.ajustes.consumo;
    if (!c.precio || c._auto) { c.precio = DB.ajustes.precioComb; c.fuente = 'Precio aproximado por defecto (Ajustes)'; delete c._auto; }
    if (v.aeropuertos) { delete v.aeropuertos; const ap = (window.AEROPUERTOS || []).find(x => x[0] === String(v.iataDestino || '').toUpperCase()); if (v.ambito !== 'internacional' && ap && ap[3] !== 'ES') v.iataDestino = ''; }
    if (v.ambito !== 'internacional' && v.ruta && (v.ruta.puntos || []).some(p => !(p.lat >= 27.4 && p.lat <= 44.2 && p.lon >= -18.5 && p.lon <= 4.6))) v.ruta = null;
  }
  DB.migrado17 = true; guardar();
}

// v2.1: el traslado en coche de alquiler ya no se guarda como gasto de 0 € (el alquiler va en su partida)
function migrar21() {
  if (DB.migrado21) return;
  for (const v of DB.viajes) {
    for (const [id, sel] of Object.entries(v.trasladosSel || {})) {
      if (sel.op !== 'alquiler') continue;
      sel.alquiler = true;
      v.items = (v.items || []).filter(i => !(i.cat === 'traslado' && i.trasladoId === id && !(+i.precio)));
    }
    if (!v.serviciosModo) v.serviciosModo = 'preferente';
  }
  DB.migrado21 = true; guardar();
}

// v2.5: precios medios por defecto de desayuno / comida / cena = 4 / 14 / 12 € (solo se cambian los que aún tenían los valores antiguos)
function migrar25() {
  if (DB.migrado25) return;
  const a = DB.ajustes, ant = { precioDesayuno: 6, precioComida: 18, precioCena: 22 }, nuevo = { precioDesayuno: 4, precioComida: 16, precioCena: 12 };
  for (const k of Object.keys(ant)) if (a[k] == null || +a[k] === ant[k]) a[k] = nuevo[k];
  for (const v of DB.viajes) { if (!Array.isArray(v.transportes) || !v.transportes.length) v.transportes = v.transporte ? [v.transporte] : ['coche']; }
  DB.migrado25 = true; guardar();
}

// v2.9: comida por defecto 14 € (si seguía en 16) y sin clave de SerpApi ni fuentes RSS
function migrar29() {
  if (DB.migrado29) return;
  const a = DB.ajustes; if (+a.precioComida === 16) a.precioComida = 14; delete a.serpapiKey; delete a.feeds;
  DB.migrado29 = true; guardar();
}

// ------------------------------------------------------------------ Arranque
(async function init() {
  DB = await bridge.load();
  DB.viajes = DB.viajes || []; DB.ajustes = DB.ajustes || {}; DB.cache = DB.cache || {};
  migrar17(); migrar21(); migrar25(); migrar29();
  render();
})();
