'use strict';
/* global document, S, ACT, leerForm, render, bridge, viaje, guardar */
// Calendario único de ida y vuelta + autocompletado de localidades (Open-Meteo Geocoding, sin clave)
(() => {
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
  const hoyStr = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth(), d.getDate()); };
  const fechaLarga = s => { if (!s) return '—'; const d = new Date(s + 'T12:00'); return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
  const nochesEntre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);

  function mes(y, m, v) {
    const primero = new Date(y, m, 1), vacios = (primero.getDay() + 6) % 7, dias = new Date(y, m + 1, 0).getDate(), hoy = hoyStr();
    let h = `<div class="cal-mes"><div class="cal-titulo">${MESES[m]} ${y}</div><div class="cal-grid">${DIAS.map(d => `<span class="cal-dn">${d}</span>`).join('')}`;
    for (let i = 0; i < vacios; i++) h += '<span></span>';
    for (let d = 1; d <= dias; d++) {
      const f = ymd(y, m, d), pasado = f < hoy;
      const cl = ['cal-dia', pasado ? 'pasado' : '', f === v.ida ? 'ida' : '', f === v.vuelta ? 'vuelta' : '', v.ida && v.vuelta && f > v.ida && f < v.vuelta ? 'rango' : '', f === hoy ? 'hoy' : ''].filter(Boolean).join(' ');
      h += `<button type="button" class="${cl}" ${pasado ? 'disabled' : `data-act="calDia" data-f="${f}"`} ${f === v.ida ? 'title="Día de ida"' : f === v.vuelta ? 'title="Día de vuelta"' : ''}>${d}</button>`;
    }
    return h + '</div></div>';
  }
  function html(v) {
    const base = S.calMes || (v.ida || hoyStr()).slice(0, 7);
    const y = +base.slice(0, 4), m = +base.slice(5, 7) - 1, y2 = m === 11 ? y + 1 : y, m2 = (m + 1) % 12;
    const n = v.ida && v.vuelta ? nochesEntre(v.ida, v.vuelta) : null;
    return `<div class="cal">
      <div class="cal-resumen"><span class="cal-pill ida">🛫 Ida: <b>${fechaLarga(v.ida)}</b></span><span class="cal-pill vuelta">🛬 Vuelta: <b>${fechaLarga(v.vuelta)}</b></span>${n != null ? `<span class="cal-pill">🌙 ${n} noche${n === 1 ? '' : 's'}</span>` : ''}
        <button type="button" class="btn sec peq" data-act="calBorrar">Borrar fechas</button></div>
      <div class="cal-nav"><button type="button" class="btn sec peq" data-act="calMes" data-d="-1">◀</button><span class="sub">${!v.ida ? 'Elige el día de ida' : !v.vuelta ? 'Ahora elige el día de vuelta' : 'Pulsa otro día para cambiar las fechas'}</span><button type="button" class="btn sec peq" data-act="calMes" data-d="1">▶</button></div>
      <div class="cal-meses">${mes(y, m, v)}${mes(y2, m2, v)}</div>
      <input type="hidden" name="ida" value="${v.ida || ''}"><input type="hidden" name="vuelta" value="${v.vuelta || ''}"></div>`;
  }
  const repintar = () => { const y = document.getElementById('vista').scrollTop; render(); document.getElementById('vista').scrollTop = y; };
  ACT.calMes = el => { leerForm(); const v = S.borrador, base = S.calMes || (v.ida || hoyStr()).slice(0, 7); const d = new Date(+base.slice(0, 4), +base.slice(5, 7) - 1 + (+el.dataset.d), 1); S.calMes = d.getFullYear() + '-' + pad(d.getMonth() + 1); repintar(); };
  ACT.calBorrar = () => { leerForm(); S.borrador.ida = ''; S.borrador.vuelta = ''; repintar(); };
  ACT.calDia = el => {
    leerForm(); const v = S.borrador, f = el.dataset.f;
    if (!v.ida || (v.ida && v.vuelta) || f < v.ida) { v.ida = f; v.vuelta = ''; }
    else if (f === v.ida) { v.vuelta = ''; }
    else v.vuelta = f;
    repintar();
  };
  window.Calendario = { html };
  // Sugerencias para el agente: se guardan al salir del cuadro
  document.addEventListener('focusout', async e => { const t = e.target; if (t && t.matches && t.matches('textarea[data-sug]') && typeof viaje === 'function' && viaje()) { viaje().sugerenciaAgente = t.value; await guardar(); } });

  // ---------- Autocompletado de localidades
  const cache = {}; let timer = null, n = 0;
  const sinTildes = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ł/g, 'l');
  async function buscarOM(q, cc) {
    try { const j = await bridge.getJson('https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&format=json' + (cc ? '&countryCode=' + cc : '') + '&name=' + encodeURIComponent(q)); return j.results || []; } catch { return []; }
  }
  // Busca por el nombre tal cual y también sin tildes ni diéresis (Zurich = Zürich = Zúrich), en todo el mundo; en viajes nacionales salen primero los de España
  async function sugerir(q, nacional) {
    const k = (nacional ? 'es|' : '*|') + q.toLowerCase();
    if (cache[k]) return cache[k];
    const q2 = sinTildes(q), variantes = [q]; if (q2 !== q) variantes.push(q2);
    const tandas = await Promise.all(variantes.flatMap(x => [buscarOM(x, ''), ...(nacional ? [buscarOM(x, 'ES')] : [])]));
    const todos = [], ids = new Set();
    tandas.flat().forEach(r => { const id = r.id || (r.name + r.latitude); if (!ids.has(id)) { ids.add(id); todos.push(r); } });
    // Si aun así no sale nada, se prueba con el principio de la palabra (por si falta o sobra alguna letra)
    if (!todos.length && q2.length > 4) (await buscarOM(q2.slice(0, Math.max(3, q2.length - 2)), '')).forEach(r => todos.push(r));
    const n2 = sinTildes(q).toLowerCase();
    const punt = r => (nacional && r.country_code === 'ES' ? 1e9 : 0) + (sinTildes(r.name).toLowerCase().startsWith(n2) ? 5e8 : 0) + (r.population || 0);
    const vistos = new Set(), out = [];
    todos.sort((a, b) => punt(b) - punt(a)).forEach(r => {
      const etq = r.country_code === 'ES' ? [r.name, r.admin2 || r.admin1].filter(Boolean).join(', ') : [r.name, r.admin1, r.country].filter(Boolean).join(', ');
      if (!vistos.has(etq)) { vistos.add(etq); out.push(etq); }
    });
    return (cache[k] = out.slice(0, 12));
  }
  document.addEventListener('input', e => {
    const i = e.target; if (!i || !i.matches || !i.matches('input[data-ac]')) return;
    if (e.inputType === 'insertReplacementText' || !e.inputType) return; // se ha elegido una sugerencia
    const q = i.value.split(',')[0].trim(); clearTimeout(timer);
    if (q.length < 2) return;
    timer = setTimeout(async () => {
      try {
        const nacional = !(S.borrador && S.borrador.ambito === 'internacional');
        const lst = await sugerir(q, nacional);
        let dl = i.list; if (!dl) { dl = document.createElement('datalist'); dl.id = 'ac' + (++n); i.parentNode.appendChild(dl); i.setAttribute('list', dl.id); }
        dl.innerHTML = lst.map(x => `<option value="${x.replace(/"/g, '&quot;')}"></option>`).join('');
      } catch { /* sin conexión: se escribe a mano */ }
    }, 250);
  });
})();
