/**
 * Debug helper: prints the extracted lines (and their items) of a PDF.
 * Usage: node scripts/dump-pdf.ts <file.pdf> [--items] [--images]
 */
import { extractPdf } from './lib/pdf-text.ts';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/dump-pdf.ts <file.pdf> [--items] [--images]');
  process.exit(1);
}
const showItems = process.argv.includes('--items');
const { lines, images } = await extractPdf(file, { withImages: process.argv.includes('--images') });
for (const l of lines) {
  const body = showItems ? l.items.map((i) => `[x${i.x} h${i.h}]${i.str}`).join(' ') : l.text;
  console.log(`p${l.page} y${l.y} x${l.x} h${l.height} | ${body}`);
}
for (const im of images) console.log(`IMAGE p${im.page} top${im.top} bottom${im.bottom} ${im.width}x${im.height} kind${im.kind}`);
