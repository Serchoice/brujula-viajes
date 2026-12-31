'use strict';
// Lectura de texto en imágenes y fotogramas con Tesseract (tesseract.js), todo en el PC y sin conexión.
const path = require('path');
const sinAsar = p => p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
const rutaMod = m => sinAsar(path.dirname(require.resolve(m + '/package.json')));

async function crearWorker() {
  const { createWorker } = require('tesseract.js');
  const datos = rutaMod('@tesseract.js-data/spa'), datosEn = rutaMod('@tesseract.js-data/eng');
  // spa y eng tienen carpetas distintas: se juntan en una caché propia al primer uso
  const fs = require('fs'), os = require('os'), cache = path.join(os.tmpdir(), 'brujula-ocr');
  fs.mkdirSync(cache, { recursive: true });
  for (const [d, f] of [[datos, 'spa'], [datosEn, 'eng']]) { const o = path.join(d, '4.0.0_best_int', f + '.traineddata.gz'), t = path.join(cache, f + '.traineddata.gz'); if (!fs.existsSync(t)) fs.copyFileSync(o, t); }
  return createWorker(['spa', 'eng'], 1, {
    workerPath: path.join(rutaMod('tesseract.js'), 'src', 'worker-script', 'node', 'index.js'),
    corePath: rutaMod('tesseract.js-core'),
    langPath: cache, gzip: true, cachePath: cache, workerBlobURL: false
  });
}

// Se queda con líneas que parecen texto de verdad (confianza alta, casi todo letras) y quita repetidas
function limpiar(lineas) {
  const vistas = new Set(), out = [];
  for (const l of lineas) {
    const t = String(l.text || '').replace(/\s+/g, ' ').trim(); if (t.length < 4 || (l.confidence || 0) < 60) continue;
    const letras = (t.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length; if (letras / t.length < 0.6 || !/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,}/.test(t)) continue;
    const k = t.toLowerCase().replace(/[^a-z0-9áéíóúüñ]/g, ''); if (vistas.has(k)) continue; vistas.add(k); out.push(t);
  }
  return out;
}
async function leer(imagenes, alProgreso) {
  const w = await crearWorker(); const lineas = [];
  try { let i = 0; for (const im of imagenes) { const r = await w.recognize(im); lineas.push(...(r.data.lines || [])); if (alProgreso) alProgreso(++i, imagenes.length); } }
  finally { await w.terminate(); }
  return limpiar(lineas).join('\n');
}
module.exports = { leer };
