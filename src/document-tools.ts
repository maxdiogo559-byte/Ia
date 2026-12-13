import mammoth from 'mammoth/mammoth.browser';
import * as XLSX from 'xlsx';
import { createWorker } from 'tesseract.js';
import pptxgen from 'pptxgenjs';

export async function readDocx(file: File): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value.trim() || 'O documento Word não contém texto extraível.';
}

export async function readXlsx(file: File): Promise<string> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  return workbook.SheetNames.map(name => {
    const sheet = workbook.Sheets[name];
    return 'ABA: ' + name + '\n' + XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
  }).join('\n\n').slice(0, 100000);
}

export async function runOcr(source: File | Blob): Promise<string> {
  const worker = await createWorker('por+eng');
  try {
    const result = await worker.recognize(source);
    return result.data.text.trim();
  } finally {
    await worker.terminate();
  }
}

export async function exportPowerPoint(source: string, title: string, style = 'Moderno') {
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Veloce AI';
  pptx.subject = 'Apresentação gerada pelo Veloce AI';
  pptx.title = title;
  pptx.company = 'Veloce AI';
  const palette = style === 'Corporativo'
    ? { bg: '10243A', accent: '35B6A5', text: 'FFFFFF' }
    : style === 'Acadêmico'
    ? { bg: 'F4F1E8', accent: '315C8C', text: '172033' }
    : style === 'Minimalista'
    ? { bg: 'FFFFFF', accent: '555555', text: '202124' }
    : { bg: '131A2A', accent: '8B7CFF', text: 'F7F7FB' };
  const blocks = source.split(/(?=^#{1,3}\s|^Slide\s+\d+\s*[:.-]?)/gim).map(s => s.trim()).filter(Boolean);
  const sections = (blocks.length ? blocks : source.split(/\n\s*\n/g)).slice(0, 30);
  if (!sections.length) sections.push(source || 'Apresentação Veloce AI');
  sections.forEach((block, index) => {
    const lines = block.split('\n').map(s => s.trim()).filter(Boolean);
    const heading = (lines.shift() || (index === 0 ? title : 'Slide ' + (index + 1))).replace(/^#{1,3}\s*/, '').replace(/^Slide\s+\d+\s*[:.-]?\s*/i, '');
    const bullets = lines.map(line => line.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean);
    const slide = pptx.addSlide();
    slide.background = { color: palette.bg };
    slide.addText(heading.slice(0, 180), { x: 0.65, y: 0.55, w: 12, h: 0.85, fontFace: 'Aptos Display', fontSize: index === 0 ? 30 : 26, bold: true, color: palette.text, margin: 0.04, breakLine: false });
    slide.addShape(pptx.ShapeType.rect, { x: 0.68, y: 1.48, w: 1.05, h: 0.07, line: { color: palette.accent, transparency: 100 }, fill: { color: palette.accent } });
    if (bullets.length) {
      slide.addText(bullets.slice(0, 8).map(text => ({ text, options: { bullet: { indent: 16 }, hanging: 4, breakLine: true } })), {
        x: 0.85, y: 1.9, w: 11.3, h: 4.8, fontFace: 'Aptos', fontSize: 19, color: palette.text, paraSpaceAfterPt: 14, breakLine: false, valign: 'mid', margin: 0.08
      });
    } else {
      slide.addText(block.slice(0, 1800), { x: 0.85, y: 1.9, w: 11.3, h: 4.8, fontFace: 'Aptos', fontSize: 18, color: palette.text, valign: 'mid', breakLine: false, margin: 0.08 });
    }
    slide.addText('VELOCE AI  •  ' + String(index + 1).padStart(2, '0'), { x: 0.7, y: 7.08, w: 11.9, h: 0.2, fontFace: 'Aptos', fontSize: 9, color: palette.accent, align: 'right', margin: 0 });
  });
  await pptx.writeFile({ fileName: (title || 'apresentacao').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 48) + '.pptx' });
}
