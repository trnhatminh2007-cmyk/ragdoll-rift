import sharp from 'sharp';
import { readFileSync, existsSync } from 'node:fs';

const COVERS = 'marketing/covers';

/** First existing file among the given extensions. */
function pick(base) {
  for (const ext of ['.png', '.jpg']) {
    if (existsSync(`${COVERS}/${base}${ext}`)) {
      return `${COVERS}/${base}${ext}`;
    }
  }
  throw new Error(`missing cover ${base}`);
}

const variants = ['variant_a', 'variant_b', 'variant_c'];
const ratios = ['16x9', '3x4', '1x1'];

const CELL_W = 480;
const CELL_H = 300;
const PAD = 12;
const LABEL_H = 26;

const labels = { '16x9': '16:9', '3x4': '3:4', '1x1': '1:1' };
const rows = ['A', 'B', 'C'];

const width = PAD + ratios.length * (CELL_W + PAD);
const height = PAD + variants.length * (CELL_H + LABEL_H + PAD);

const composites = [];
for (let r = 0; r < variants.length; r++) {
  for (let c = 0; c < ratios.length; c++) {
    const file = pick(`${variants[r]}_${ratios[c]}_final`);
    const cell = await sharp(file)
      .resize(CELL_W, CELL_H, { fit: 'cover' })
      .toBuffer();
    composites.push({
      input: cell,
      left: PAD + c * (CELL_W + PAD),
      top: PAD + r * (CELL_H + LABEL_H + PAD) + LABEL_H,
    });
  }
}

const svgLabels = rows
  .map((row, r) => {
    const y = PAD + r * (CELL_H + LABEL_H + PAD) + 19;
    return `<text x="${PAD}" y="${y}" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#ffd54f">Variant ${row}</text>`;
  })
  .join('');
const svgCols = ratios
  .map((ratio, c) => {
    const x = PAD + c * (CELL_W + PAD) + CELL_W - 4;
    return `<text x="${x}" y="${PAD + 18}" text-anchor="end" font-family="Arial, sans-serif" font-size="14" fill="#90a4ae">${labels[ratio]}</text>`;
  })
  .join('');

const overlay = Buffer.from(
  `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#0f141e"/>${svgLabels}${svgCols}</svg>`,
);

await sharp(overlay)
  .composite(composites)
  .png()
  .toFile(`${COVERS}/contact_sheet_3x3.png`);

const meta = readFileSync(`${COVERS}/contact_sheet_3x3.png`);
console.log(`contact_sheet_3x3.png ${width}x${height} ${meta.length} B`);
