'use strict';
// Búsqueda de vuelos en Google Flights SIN clave: ventana oculta de Chromium con la URL "tfs" (protobuf en base64) y lectura de los resultados.
// El precio que muestra Google es el TOTAL para todos los viajeros.
function varint(n) { const b = []; while (n > 127) { b.push((n & 127) | 128); n = Math.floor(n / 128); } b.push(n); return Buffer.from(b); }
const campoNum = (f, n) => Buffer.concat([varint(f << 3), varint(n)]);
const campoBytes = (f, buf) => Buffer.concat([varint((f << 3) | 2), varint(buf.length), buf]);
const campoStr = (f, s) => campoBytes(f, Buffer.from(String(s), 'utf8'));
function tfs({ tramos, adultos, ninos, ida }) {
  const parts = tramos.map(t => Buffer.concat([campoStr(2, t.fecha), campoBytes(13, campoStr(2, t.de)), campoBytes(14, campoStr(2, t.a))]));
  const pax = []; for (let i = 0; i < adultos; i++) pax.push(1); for (let i = 0; i < ninos; i++) pax.push(2);
  const info = Buffer.concat([...parts.map(p => campoBytes(3, p)), campoBytes(8, Buffer.from(pax)), campoNum(9, 1), campoNum(19, ida ? 1 : 2)]);
  return info.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function urlVuelos(q) { // q: {de, a, fecha, vuelta?, adultos, ninos}
  const tramos = [{ de: q.de, a: q.a, fecha: q.fecha }]; if (q.vuelta) tramos.push({ de: q.a, a: q.de, fecha: q.vuelta });
  return `https://www.google.com/travel/flights?tfs=${tfs({ tramos, adultos: q.adultos || 1, ninos: q.ninos || 0, ida: !!q.vuelta })}&hl=es&gl=ES&curr=EUR`;
}
// Se ejecuta dentro de la página
const EXTRAE = `(() => [...document.querySelectorAll('li')].map(li => {
  const lab = (li.querySelector('[aria-label*="euros"]') || li).getAttribute('aria-label') || '';
  const m = lab.match(/(\\d[\\d.]*)\\s*euros/); if (!m) return null;
  const lineas = li.innerText.split('\\n').map(s => s.trim()).filter(Boolean);
  const h = lineas.filter(s => /^\\d{1,2}:\\d{2}/.test(s));
  const dur = lineas.find(s => /^\\d+\\s*h(\\s*\\d+\\s*min)?$|^\\d+\\s*min$/.test(s)) || '';
  const dm = lab.match(/Duraci[oó]n total:\\s*([^.]+)/);
  const esc = /Vuelo directo|sin escalas|Directo/i.test(lab + ' ' + li.innerText) ? 0 : ((lab.match(/(\\d+)\\s+escalas?/i) || li.innerText.match(/(\\d+)\\s+escalas?/i) || [])[1] ? +(lab.match(/(\\d+)\\s+escalas?/i) || li.innerText.match(/(\\d+)\\s+escalas?/i))[1] : 1);
  const sale = (lab.match(/Sale d[^.]* a las (\\d{1,2}:\\d{2})/) || [])[1] || h[0] || '';
  const llega = (lab.match(/Llega [^.]* a las (\\d{1,2}:\\d{2})/) || [])[1] || h[1] || '';
  const aer = (lab.match(/(?:directo|escalas?)[^.]*? de ([^.]+?)\\. Sale/i) || [])[1] || (lineas.find(s => /^[A-ZÁÉÍÓÚ][\\wÁÉÍÓÚáéíóúñ .&+-]{2,40}$/.test(s) && !/directo|escala|ida y vuelta|€/i.test(s)) || '');
  const ruta = lineas.find(s => /^[A-Z]{3}\\s*[–-]\\s*[A-Z]{3}$/.test(s)) || '';
  return { precio: +m[1].replace(/\\./g, ''), aerolinea: aer, sale, llega, duracion: (dm && dm[1].trim()) || dur, ruta, escalas: esc, etiqueta: lab.slice(0, 300) };
}).filter(Boolean))()`;
const CLIC_CONSENT = `(() => { const b = [...document.querySelectorAll('button')].find(b => /rechazar todo|reject all/i.test(b.innerText || b.getAttribute('aria-label') || '')); if (b) { b.click(); return true; } return false; })()`;
const TENDENCIA = `(() => { const t = document.body.innerText; const m = t.match(/Los precios (?:son|est[aá]n)[^\\n.]*[.]/i) || t.match(/precios? (?:bajos|altos|habituales|t[ií]picos)[^\\n.]*/i); return m ? m[0].slice(0, 160) : ''; })()`;

module.exports = { urlVuelos, EXTRAE, CLIC_CONSENT, TENDENCIA, tfs };
