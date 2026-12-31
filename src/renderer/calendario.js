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
  window.Calendario = { html, get sugerir() { return sugerir; } };
  // Sugerencias para el agente: se guardan al salir del cuadro
  document.addEventListener('focusout', async e => { const t = e.target; if (t && t.matches && t.matches('textarea[data-sug]') && typeof viaje === 'function' && viaje()) { viaje().sugerenciaAgente = t.value; await guardar(); } });

  // ---------- Autocompletado de localidades
  const cache = {}; let timer = null, n = 0;
  const sinTildes = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ł/g, 'l');
  async function buscarOM(q, cc) {
    try { const j = await bridge.getJson('https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&format=json' + (cc ? '&countryCode=' + cc : '') + '&name=' + encodeURIComponent(q)); return j.results || []; } catch { return []; }
  }
  // Parecido entre palabras sin tildes (distancia de edición); sirve para tolerar letras de más o de menos
  const dist = (a, b) => { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
  async function buscarNom(q) {
    try { const j = await bridge.getJson('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=es&featuretype=settlement&q=' + encodeURIComponent(q));
      return (Array.isArray(j) ? j : []).map(x => { const a = x.address || {}; return { name: a.city || a.town || a.village || a.municipality || a.hamlet || x.name, admin1: a.state, admin2: a.province || a.county || a.state, country: a.country, country_code: (a.country_code || '').toUpperCase(), population: 0, id: 'n' + x.place_id }; }).filter(r => r.name); } catch { return []; }
  }
  // Busca sin distinguir tildes, mayúsculas ni diéresis (Mostoles = Móstoles, Zurich = Zürich) y tolera letras de más o de menos; en viajes nacionales salen primero los de España
  async function sugerir(q, nacional) {
    const k = (nacional ? 'es|' : '*|') + q.toLowerCase();
    if (cache[k]) return cache[k];
    const q2 = sinTildes(q), n2 = q2.toLowerCase(), variantes = [q]; if (q2 !== q) variantes.push(q2);
    const cortas = []; if (n2.length >= 4) cortas.push(q2.slice(0, n2.length - 1)); if (n2.length >= 5) cortas.push(q2.slice(0, 4));
    const pet = [...variantes.flatMap(x => [buscarOM(x, ''), ...(nacional ? [buscarOM(x, 'ES')] : [])]), ...cortas.flatMap(x => nacional ? [buscarOM(x, 'ES'), buscarOM(x, '')] : [buscarOM(x, '')]), buscarNom(q2)];
    const todos = [], ids = new Set();
    (await Promise.all(pet)).flat().forEach(r => { const id = r.id || (r.name + r.latitude); if (!ids.has(id)) { ids.add(id); todos.push(r); } });
    // Parecido: empieza igual (mejor), contiene la palabra o se diferencia en pocas letras
    const sc = r => { const nm = sinTildes(r.name).toLowerCase(); if (nm.startsWith(n2)) return 3; if (nm.includes(n2)) return 2; const d = Math.min(dist(n2, nm), dist(n2, nm.slice(0, n2.length))); return d <= Math.max(1, Math.floor(n2.length / 4)) ? 1 : 0; };
    const punt = r => sc(r) * 1e10 + (nacional && r.country_code === 'ES' ? 1e9 : 0) + (r.population || 0);
    const vistos = new Set(), out = [];
    todos.filter(r => sc(r) > 0).sort((a, b) => punt(b) - punt(a)).forEach(r => {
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
