'use strict';
/* global Calc */
// Al guardar una página del navegador interno, rellena solo el formulario: vuelos (horarios, fechas, aeropuertos, precio total),
// alojamientos (precio total y fechas del enlace) y, si hay un «total», cualquier otra opción.
const PaginaItem = (() => {
  const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
  const pad = n => String(n).padStart(2, '0');
  const sinTilde = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fechaISO = t => {
    const m = /(\d{1,2})\s*(?:de\s+)?([a-zA-Záéíóú]{3,10})\.?,?\s*(?:de\s+)?(\d{4})/.exec(sinTilde(t)); if (!m) return '';
    const mes = MES[m[2].slice(0, 3)]; return mes ? m[3] + '-' + pad(mes) + '-' + pad(+m[1]) : '';
  };
  const num = s => { s = String(s).replace(/\s/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/[.,](?=\d{3}\b)/g, ''); return parseFloat(s); };
  const AEROLINEAS = /(Iberia Express|Iberia|Vueling|Ryanair|easyJet|Lufthansa|Swiss|Air Europa|Air France|KLM|TAP Air Portugal|TAP|Transavia|Eurowings|British Airways|Volotea|Binter|Wizz Air|Condor|ITA Airways|Brussels Airlines|Turkish Airlines|Emirates|Qatar Airways|Norwegian|SAS|Finnair|Aer Lingus|Austrian|LOT|Level|Jet2|Air Nostrum|Edelweiss|Aegean)/;
  const OTAS = /(Booking\.com|eDreams|Opodo|Kiwi\.com|Viajes El Corte Ingl[eé]s|Gotogate|Mytrip|Trip\.com|Rumbo|Skyscanner|Kayak|Momondo|Expedia|Logitravel|Travelgenio|Atrápalo|Atrapalo)/i;

  function vuelo(t, d, v) {
    const aero = new Set((window.AEROPUERTOS || []).map(a => a[0]));
    const pax = +((/(\d+)\s*viajeros?/i.exec(t) || /(\d+)\s*adultos?/i.exec(t) || [])[1]) || (v && Calc.grupo(v) ? Calc.grupo(v).adultos + Calc.grupo(v).ninos : 1);
    const mt = /(\d[\d.]*(?:,\d{1,2})?)\s*€\s*(?:en total|total)/i.exec(t) || /total[^\d€]{0,20}(\d[\d.]*(?:,\d{1,2})?)\s*€/i.exec(t);
    const mp = /(\d[\d.]*(?:,\d{1,2})?)\s*€/.exec(t);
    const i1 = t.search(/\bIda\b/), i2 = i1 >= 0 ? t.slice(i1 + 3).search(/\bVuelta\b/) : t.search(/\bVuelta\b/);
    const vIdx = i2 >= 0 ? (i1 >= 0 ? i1 + 3 + i2 : i2) : -1;
    const ida = i1 >= 0 ? t.slice(i1, vIdx > i1 ? vIdx : i1 + 2500) : t.slice(0, 2500), vue = vIdx >= 0 ? t.slice(vIdx, vIdx + 2500) : '';
    const horas = s => (s.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g) || []).slice(0, 2);
    const iatas = s => { const o = []; (s.match(/\b[A-Z]{3}\b/g) || []).forEach(c => { if (aero.has(c) && !o.includes(c)) o.push(c); }); return o.slice(0, 2); };
    const hi = horas(ida), hv = horas(vue), ai = iatas(ida);
    const aerolinea = (AEROLINEAS.exec(ida) || [])[1] || '', num_ = (/\b([A-Z0-9]{2}\s?\d{2,4})\b/.exec(ida) || [])[1] || '';
    const esc = /Directo/i.test(ida) ? 'directo' : ((/(\d)\s*escalas?/i.exec(ida) || [])[1] ? (/(\d)\s*escalas?/i.exec(ida))[1] + ' escala(s)' : '');
    const prov = (OTAS.exec(t) || [])[1] || '';
    const dur = (/(\d+\s*h\s*\d*\s*min?)/i.exec(ida) || [])[1] || '';
    const r = { cat: 'vuelo', proveedor: prov || undefined };
    if (mt) { r.precio = num(mt[1]); r.modo = 'total'; } else if (mp) { r.precio = num(mp[1]); r.modo = 'persona'; }
    r.concepto = [aerolinea || 'Vuelo', ai.length === 2 ? ai[0] + ' → ' + ai[1] : '', esc, hi.length === 2 ? hi[0] + '–' + hi[1] : ''].filter(Boolean).join(' · ');
    r.fecha = fechaISO(ida) || (v && v.ida) || ''; const fv = fechaISO(vue); if (fv) r.fechaFin = fv;
    r.hora = [hi.length === 2 ? 'Ida ' + hi[0] + ' – ' + hi[1] : '', hv.length === 2 ? 'Vuelta ' + hv[0] + ' – ' + hv[1] : '', esc].filter(Boolean).join(' · ');
    r.notas = [num_ ? 'Vuelo ' + num_ : '', dur ? 'Duración ida: ' + dur : '', mt ? 'Precio total de ' + pax + ' viajero(s)' + (prov ? ' en ' + prov : '') : '', r.fechaFin ? 'Vuelta: ' + r.fechaFin + (hv.length === 2 ? ' ' + hv[0] + '–' + hv[1] : '') : ''].filter(Boolean).join(' · ');
    return r;
  }

  function fechasUrl(u) {
    try { const x = new URL(u), g = k => x.searchParams.get(k) || '';
      let a = g('checkin') || g('check_in') || g('checkin_date'), b = g('checkout') || g('check_out') || g('checkout_date');
      const dmy = s => (/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s) ? s.split('/').reverse().join('-') : s);
      a = dmy(a || g('FECHA1')); b = dmy(b || g('FECHA2'));
      return /^\d{4}-\d{2}-\d{2}$/.test(a) ? { fecha: a, fechaFin: /^\d{4}-\d{2}-\d{2}$/.test(b) ? b : '' } : {}; } catch { return {}; }
  }

  function generico(t, d, cat) {
    const r = { cat }; Object.assign(r, cat === 'alojamiento' ? fechasUrl(d.url) : {});
    const m = /(?:precio total|total(?: de la estancia)?|importe total)[^\d€]{0,25}(\d[\d.]*(?:,\d{1,2})?)\s*€/i.exec(t) || /(\d[\d.]*(?:,\d{1,2})?)\s*€\s*(?:en total|total)/i.exec(t);
    if (m) { r.precio = num(m[1]); r.modo = 'total'; }
    return r;
  }

  function desde(d, cat, v) {
    const t = String(d.texto || ''); if (t.length < 50) return {};
    try { const r = cat === 'vuelo' ? vuelo(t, d, v) : generico(t, d, cat); Object.keys(r).forEach(k => { if (r[k] === undefined || r[k] === '' || (typeof r[k] === 'number' && !(r[k] > 0))) delete r[k]; }); return r; } catch { return {}; }
  }
  return { desde, fechaISO };
})();
window.PaginaItem = PaginaItem;
