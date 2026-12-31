'use strict';
// Material del viaje: recorre una carpeta del PC (vídeos, capturas, documentos) y saca un inventario con el texto de lo que se puede leer sin internet.
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const TIPOS = {
  video: ['.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.wmv'],
  imagen: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.heic'],
  documento: ['.docx', '.txt', '.md', '.rtf', '.odt'],
  hoja: ['.xlsx', '.csv', '.ods'],
  pdf: ['.pdf'],
  enlace: ['.url', '.html', '.htm']
};
const tipoDe = ext => { for (const [t, l] of Object.entries(TIPOS)) if (l.includes(ext)) return t; return 'otro'; };

// Lector mínimo de .zip (docx/xlsx son zips) con zlib, sin dependencias
function leerZip(buf) {
  const out = {}; let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const met = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + el + cl;
    if (!/^(word\/document\.xml|xl\/sharedStrings\.xml|xl\/worksheets\/sheet\d+\.xml|content\.xml)$/.test(nombre)) continue;
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), datos = buf.subarray(lh, lh + csz);
    try { out[nombre] = (met === 0 ? datos : zlib.inflateRawSync(datos)).toString('utf8'); } catch (e) { /* entrada dañada */ }
  }
  return out;
}
const ent = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function textoDocx(buf) {
  const x = (leerZip(buf)['word/document.xml'] || '');
  return ent(x.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}
function textoXlsx(buf) {
  const z = leerZip(buf), ss = z['xl/sharedStrings.xml'] || '';
  const cad = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => ent(m[1].replace(/<[^>]+>/g, '')));
  const lineas = [];
  Object.keys(z).filter(k => /worksheets\/sheet/.test(k)).sort().forEach(k => {
    [...z[k].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].forEach(r => {
      const cel = [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || ''); if (!v) { const is = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || ''); return is ? ent(is[1]) : ''; }
        return /t="s"/.test(c[1]) ? (cad[+v[1]] || '') : v[1];
      }).filter(Boolean);
      if (cel.length) lineas.push(cel.join(' | '));
    });
  });
  return lineas.join('\n');
}
function textoDe(abs, ext) {
  try {
    if (ext === '.docx') return textoDocx(fs.readFileSync(abs));
    if (ext === '.xlsx') return textoXlsx(fs.readFileSync(abs));
    if (['.txt', '.md', '.csv', '.url'].includes(ext)) return fs.readFileSync(abs, 'utf8');
    if (['.html', '.htm'].includes(ext)) return fs.readFileSync(abs, 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  } catch (e) { /* ilegible */ }
  return '';
}

// Texto de un PDF con texto (no escaneado) con pdf.js; solo las primeras páginas
async function textoPdf(abs, maxPag = 12) {
  try {
    if (fs.statSync(abs).size > 20e6) return '';
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(abs)), useSystemFonts: true, verbosity: 0 }).promise;
    let t = '';
    for (let i = 1; i <= Math.min(doc.numPages, maxPag) && t.length < 6000; i++) {
      const c = await (await doc.getPage(i)).getTextContent(); let y = null;
      t += c.items.map(it => { const salto = y !== null && Math.abs(it.transform[5] - y) > 2; y = it.transform[5]; return (salto ? '\n' : '') + it.str; }).join('') + '\n';
    }
    return t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  } catch (e) { return ''; }
}
async function escanear(base, { maxArchivos = 400, maxProf = 5, maxTexto = 3500, maxTotal = 14000 } = {}) {
  const archivos = [], textos = {}; let total = 0, cortado = false;
  const pdfs = [];
  const rec = (dir, prof) => {
    let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    es.sort((a, b) => (a.isDirectory() - b.isDirectory()) || a.name.localeCompare(b.name, 'es'));
    for (const d of es) {
      if (d.name.startsWith('.') || d.name.startsWith('~$')) continue;
      const abs = path.join(dir, d.name);
      if (d.isDirectory()) { if (prof < maxProf) rec(abs, prof + 1); continue; }
      if (archivos.length >= maxArchivos) { cortado = true; return; }
      const ext = path.extname(d.name).toLowerCase(), rel = path.relative(base, abs).split(path.sep).join('/'); let st; try { st = fs.statSync(abs); } catch (e) { continue; }
      const f = { rel, nombre: d.name, tipo: tipoDe(ext), ext, tam: st.size, fecha: st.mtimeMs };
      archivos.push(f);
      if (f.tipo === 'pdf') pdfs.push(f);
      if (['documento', 'hoja', 'enlace'].includes(f.tipo) && total < maxTotal) {
        const t = textoDe(abs, ext).replace(/[ \t]+/g, ' ').trim().slice(0, maxTexto);
        if (t) { textos[rel] = t; total += t.length; }
      }
    }
  };
  rec(base, 0);
  for (const f of pdfs.slice(0, 15)) { if (total >= maxTotal) break; const t = (await textoPdf(path.join(base, f.rel))).slice(0, maxTexto); if (t) { textos[f.rel] = t; total += t.length; } }
  return { ruta: base, fecha: Date.now(), archivos, textos, cortado };
}
// Solo se abre lo que está dentro de la carpeta elegida
const dentro = (base, rel) => { const abs = path.resolve(base, rel); return abs.startsWith(path.resolve(base) + path.sep) ? abs : null; };
module.exports = { escanear, textoPdf, dentro, tipoDe, textoDocx, textoXlsx };
