// Genera un documento Word (.docx) a partir de la estructura de informe
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, ShadingType, BorderStyle } = require('docx');

const NARANJA = 'F54E24', GRIS = '33373B';

function cell(text, opts = {}) {
  return new TableCell({
    shading: opts.head ? { type: ShadingType.CLEAR, color: 'auto', fill: GRIS } : opts.total ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FDE3DA' } : undefined,
    children: [new Paragraph({ alignment: opts.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
      children: [new TextRun({ text: String(text ?? ''), bold: !!(opts.head || opts.total), color: opts.head ? 'FFFFFF' : '222222', size: 19, font: 'Calibri' })] })]
  });
}

function isNum(s) { return /^-?[\d.,]+\s?€?$/.test(String(s).trim()) && String(s).trim() !== ''; }

async function buildDocx(r) {
  const children = [];
  children.push(new Paragraph({ children: [new TextRun({ text: 'BRÚJULA VIAJES', bold: true, color: NARANJA, size: 20, font: 'Calibri' })] }));
  children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: r.titulo, bold: true, size: 44, color: GRIS, font: 'Calibri' })] }));
  if (r.subtitulo) children.push(new Paragraph({ children: [new TextRun({ text: r.subtitulo, italics: true, color: '777777', size: 22 })] }));
  for (const s of r.secciones || []) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: NARANJA, space: 2 } },
      children: [new TextRun({ text: s.titulo, bold: true, color: NARANJA, size: 28, font: 'Calibri' })] }));
    for (const p of s.parrafos || []) {
      const [k, ...v] = String(p).split('::');
      children.push(new Paragraph({ spacing: { after: 60 }, children: v.length
        ? [new TextRun({ text: k + ': ', bold: true, size: 21 }), new TextRun({ text: v.join('::'), size: 21 })]
        : [new TextRun({ text: k, size: 21 })] }));
    }
    for (const x of s.lista || []) {
      children.push(new Paragraph({ spacing: { before: 80, after: 80 }, border: { bottom: { style: BorderStyle.DOTTED, size: 4, color: 'BBBBBB', space: 4 } },
        children: [new TextRun({ text: '☐   ', size: 30, font: 'Segoe UI Symbol' }), new TextRun({ text: x || '______________________________________', size: 24, color: x ? '222222' : 'AAAAAA' })] }));
    }
    if (s.tabla && s.tabla.filas && s.tabla.filas.length) {
      const rows = [new TableRow({ tableHeader: true, children: s.tabla.cabecera.map(h => cell(h, { head: true })) })];
      for (const f of s.tabla.filas) rows.push(new TableRow({ children: f.map(c => cell(c, { right: isNum(c) })) }));
      if (s.tabla.total) rows.push(new TableRow({ children: s.tabla.total.map(c => cell(c, { total: true, right: isNum(c) })) }));
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }));
    }
  }
  children.push(new Paragraph({ spacing: { before: 400 }, children: [new TextRun({ text: 'Informe generado con Brújula Viajes el ' + new Date().toLocaleString('es-ES') + '. Los precios son orientativos y deben confirmarse en el momento de reservar.', italics: true, size: 16, color: '777777' })] }));
  const doc = new Document({ creator: 'Brújula Viajes', title: r.titulo, sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } }, children }] });
  return Packer.toBuffer(doc);
}
module.exports = { buildDocx };
