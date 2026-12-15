/**
 * Extracts text from a PDF as lines, in reading order, using pdf.js.
 * Each line keeps its page, position, font height and its separate text items,
 * which the import heuristics use to spot headings, question numbers and columns.
 */
import { readFile } from 'node:fs/promises';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PdfItem {
  x: number;
  h: number;
  str: string;
}

export interface PdfLine {
  page: number;
  y: number;
  x: number;
  height: number;
  text: string;
  items: PdfItem[];
}

export interface PdfImage {
  page: number;
  /** Top edge in PDF units (origin bottom-left), comparable with PdfLine.y. */
  top: number;
  bottom: number;
  width: number;
  height: number;
  /** Raw pixels: 1 = grayscale 1 bit, 2 = RGB, 3 = RGBA (pdf.js ImageKind). */
  kind: number;
  data: Uint8Array | Uint8ClampedArray;
}

interface TextItemLike {
  str: string;
  transform: number[];
  height: number;
}

export interface PdfContent {
  lines: PdfLine[];
  images: PdfImage[];
}

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: number[]): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export async function extractPdf(path: string, { withImages = false } = {}): Promise<PdfContent> {
  const data = new Uint8Array(await readFile(path));
  const task = getDocument({ data, useSystemFonts: false, verbosity: 0, isOffscreenCanvasSupported: false, isImageDecoderSupported: false });
  const doc = await task.promise;
  const lines: PdfLine[] = [];
  const images: PdfImage[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as TextItemLike[]).filter((i) => typeof i.str === 'string');
    // Group items by baseline (y), tolerating small differences.
    const rows: { y: number; parts: PdfItem[] }[] = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4];
      const y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) < 2.5);
      if (!row) rows.push((row = { y, parts: [] }));
      row.parts.push({ x: Math.round(x), str: it.str, h: Math.round(it.height * 10) / 10 });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.parts.sort((a, b) => a.x - b.x);
      const text = r.parts
        .map((q) => q.str.trim())
        .join(' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:?!)])/g, '$1')
        .trim();
      if (!text) continue;
      lines.push({
        page: p,
        y: Math.round(r.y),
        x: r.parts[0].x,
        height: Math.max(...r.parts.map((q) => q.h)),
        text,
        items: r.parts,
      });
    }

    if (withImages) images.push(...(await pageImages(page, p)));
  }
  await task.destroy();
  return { lines, images };
}

/** Backwards-compatible helper for callers that only need text. */
export async function extractLines(path: string): Promise<PdfLine[]> {
  return (await extractPdf(path)).lines;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pageImages(page: any, pageNo: number): Promise<PdfImage[]> {
  const ops = await page.getOperatorList();
  const found: PdfImage[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintImageXObject) {
      const name = args[0];
      const img = await new Promise<any>((resolve) => {
        const store = name.startsWith('g_') ? page.commonObjs : page.objs;
        store.get(name, resolve);
      });
      if (!img?.data || img.width < 80 || img.height < 80) continue; // skip icons
      const bottom = ctm[5];
      const top = ctm[5] + ctm[3];
      found.push({ page: pageNo, top: Math.round(top), bottom: Math.round(bottom), width: img.width, height: img.height, kind: img.kind, data: img.data });
    }
  }
  return found;
}
