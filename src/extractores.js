'use strict';
// Extractores de resultados de alojamiento: se ejecutan DENTRO de la página (ventana oculta de Chromium) ya cargada.
// Cada uno devuelve una lista de { nombre, url, img, nota(0-10), reviews, total, noche, localidad, distTxt, dist, tipo, extra }.
const COMUN = `
const num = s => { s = String(s || '').replace(/[^\\d.,]/g, ''); if (!s) return null; if (/,\\d{1,2}$/.test(s)) s = s.replace(/\\./g, '').replace(',', '.'); else s = s.replace(/[.,](?=\\d{3}\\b)/g, ''); const n = parseFloat(s); return isNaN(n) ? null : n; };
const lineas = e => e.innerText.split('\\n').map(x => x.trim()).filter(Boolean);
const dist = t => { const m = /a\\s+([\\d.,]+)\\s*(m|km)\\b/i.exec(t || ''); if (!m) return null; const n = num(m[1]); return m[2].toLowerCase() === 'm' ? n / 1000 : n; };
`;
const AIRBNB = `(() => { ${COMUN}
  const vistos = new Set(), out = [];
  for (const e of document.querySelectorAll('[itemprop="itemListElement"]')) {
    const m = n => { const x = e.querySelector('meta[itemprop="' + n + '"]'); return x ? x.content : ''; };
    const url = m('url').split('?')[0]; if (!url || vistos.has(url)) continue; vistos.add(url);
    const L = lineas(e), txt = L.join(' | ');
    const tl = L.find(l => /^[^\\d].{2,40} en .{2,60}$/.test(l) && !/Foto|Valoraci|Recomendaci|total|noche|evaluaci/i.test(l)) || '';
    const r = /(\\d[,.]\\d+)\\s*\\((\\d[\\d.]*)\\)/.exec(txt) || /(\\d[,.]\\d+)\\s*sobre\\s*5/.exec(txt);
    const pt = /([\\d.,]+)\\s*€\\s*en total/.exec(txt), pn = /([\\d.,]+)\\s*€\\s*(?:por\\s+)?noche/.exec(txt);
    const img = e.querySelector('img'); const i = tl.indexOf(' en ');
    out.push({ nombre: m('name'), url: 'https://www.airbnb.es' + url, img: img ? img.src : '', nota: r ? num(r[1]) * 2 : 0, reviews: r && r[2] ? num(r[2]) : 0, total: pt ? num(pt[1]) : null, noche: pn ? num(pn[1]) : null,
      localidad: i > 0 ? tl.slice(i + 4) : '', tipo: i > 0 ? tl.slice(0, i) : tl, extra: L.filter(l => /dormitorio|cama|baño|apartamentos? disponibles|Cancelaci/i.test(l)).filter((x, k, a) => a.indexOf(x) === k).slice(0, 4).join(' · ') });
  }
  return out; })()`;
const BOOKING = `(() => { ${COMUN}
  return [...document.querySelectorAll('[data-testid="property-card"]')].map(e => {
    const q = t => e.querySelector('[data-testid="' + t + '"]'), tx = t => (q(t) ? q(t).innerText.replace(/\\s+/g, ' ').trim() : '');
    const a = q('title-link'), href = a ? a.href.split('?')[0] : '';
    const pr = (tx('price-and-discounted-price').match(/€\\s*([\\d.,]+)/g) || []).map(num2 => num(num2)), total = pr.length ? pr[pr.length - 1] : null;
    const rs = tx('review-score'), rm = /(\\d+[,.]\\d)/.exec(rs.replace(/Puntuación:?/i, '')), rc = /([\\d.]+)\\s*comentarios/.exec(rs);
    const img = q('image'), addr = tx('address-link').replace(/Mostrar en el mapa/i, '').trim(), est = e.querySelectorAll('[data-testid="rating-squares"] span, [data-testid="rating-stars"] span').length;
    return { nombre: tx('title'), url: href, img: img ? img.src : '', nota: rm ? num(rm[1]) : 0, reviews: rc ? num(rc[1]) : 0, total, noche: null, localidad: addr, distTxt: tx('distance'), dist: dist(tx('distance').replace(/^a\\s*/i, 'a ')),
      tipo: (e.innerText.match(/Recomendado para tu grupo\\n([^\\n]+)/) || [])[1] || '', estrellas: est > 0 && est <= 5 ? est : 0, extra: tx('property-card-unit-configuration').slice(0, 120) + (/Cancelación gratis/i.test(e.innerText) ? ' · Cancelación gratis' : '') };
  }).filter(x => x.nombre); })()`;
const TRIVAGO = `(() => { ${COMUN}
  return [...document.querySelectorAll('[data-testid="accommodation-list-element"]')].map(e => {
    const q = t => e.querySelector('[data-testid="' + t + '"]'), L = lineas(e), txt = L.join(' | ');
    const a = q('item-name-link'), nm = e.querySelector('[itemprop="name"]'), r = /(\\d+[.,]\\d)\\s*\\n?\\s*[A-Za-zÀ-ÿ ]+\\s*\\(([\\d.,]+k?)\\)/.exec(e.innerText);
    const total = q('price-per-stay') ? num(q('price-per-stay').innerText) : null, noche = q('recommended-price') ? num(q('recommended-price').innerText) : null;
    const img = e.querySelector('img[src^="http"]'), dl = q('distance-label-section'), prov = q('advertiser-name');
    let rev = r ? r[2] : '0'; rev = /k$/i.test(rev) ? parseFloat(rev) * 1000 : num(rev);
    return { nombre: nm ? nm.innerText.trim() || nm.content : (a ? a.innerText.trim() : ''), url: a ? a.href.split('#')[0] : '', img: img ? img.src : '', nota: r ? num(r[1]) : 0, reviews: rev || 0, total, noche,
      localidad: '', distTxt: dl ? dl.innerText.trim() : '', dist: dl ? dist(dl.innerText) : null, tipo: '', estrellas: (/(\\d) Estrellas?/.exec(txt) || [])[1] ? +(/(\\d) Estrellas?/.exec(txt) || [])[1] : 0,
      extra: [prov ? 'Mejor precio en ' + prov.innerText.trim() : '', /Desayuno incluido/i.test(txt) ? 'Desayuno incluido' : '', /Cancelación gratuita/i.test(txt) ? 'Cancelación gratuita' : ''].filter(Boolean).join(' · ') };
  }).filter(x => x.nombre); })()`;
const QUEHOTELES = `(() => { ${COMUN}
  return [...document.querySelectorAll('.result-box-hotel')].map(e => {
    const a = e.querySelector('.hotel-card__info a[href*="hotelesdetalles"]'), h = e.querySelector('.hotel-card__info h2');
    const precios = [...e.querySelectorAll('.precio-habitacion')].map(p => num((p.innerText || '').split('\\n')[0])).filter(x => x), total = precios.length ? Math.min(...precios) : null;
    if (!a || !total) return null;
    const dir = e.querySelector('.address-hotel .hidden-xs'), loc = e.querySelector('.address-hotel .visible-xs'), img = e.querySelector('.img-hotel img');
    const txt = e.innerText, desayuno = /Alojamiento y desayuno|Desayuno/i.test(txt), tags = [...e.querySelectorAll('.tags-hotel li')].map(x => x.innerText.trim()).filter(Boolean);
    return { nombre: h ? h.innerText.trim() : (a.title || ''), url: a.href, img: img ? img.src : '', nota: 0, reviews: 0, total, noche: null, localidad: loc ? loc.innerText.trim() : '', distTxt: '', dist: null, tipo: '',
      estrellas: e.querySelectorAll('.categoria-nodisp .fa-star').length, ubic: dir ? dir.innerText.trim() : '', extra: ['Desde ' + total.toLocaleString('es-ES') + ' € el total' , /Aparcamiento/i.test(txt) ? 'Aparcamiento' : '', /Cancelaci[oó]n gratu/i.test(txt) ? 'Cancelación gratuita' : '', ...tags.slice(0, 3)].filter(Boolean).join(' · ') };
  }).filter(Boolean); })()`;
module.exports = { AIRBNB, BOOKING, TRIVAGO, QUEHOTELES };
