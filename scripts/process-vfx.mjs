import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const USER_UPLOAD_DIR =
  'C:/Users/TGDD/.gemini/antigravity/brain/4e27c7b0-70f7-43da-a998-4367434c7cc6/.user_uploaded';

export const VFX_SPECS = [
  {
    id: 'explosion_sheet',
    uploadedFile: 'media_1796551499850_fb01dcee.png',
    frameCount: 6,
    fps: 18,
    loop: false,
    preserveEmerald: false,
  },
  {
    id: 'hit_spark_sheet',
    uploadedFile: 'media_1796551499849_e7d07afe.png',
    frameCount: 5,
    fps: 20,
    loop: false,
    preserveEmerald: false,
  },
  {
    id: 'slash_arc_sheet',
    uploadedFile: 'media_1796551499842_3be8342b.png',
    frameCount: 4,
    fps: 18,
    loop: false,
    preserveEmerald: false,
  },
  {
    id: 'lightning_sheet',
    uploadedFile: 'media_1796551499847_33d03b8e.png',
    frameCount: 4,
    fps: 20,
    loop: false,
    preserveEmerald: false,
  },
  {
    id: 'fireball_sheet',
    uploadedFile: 'media_1796551499848_6f00be6f.png',
    frameCount: 4,
    fps: 14,
    loop: true,
    preserveEmerald: false,
  },
  {
    id: 'smoke_poof_sheet',
    uploadedFile: 'media_1796551499845_d4991b73.png',
    frameCount: 5,
    fps: 16,
    loop: false,
    preserveEmerald: false,
  },
  {
    id: 'heal_pickup_sheet',
    uploadedFile: 'media_1796551499851_b230b7a3.png',
    frameCount: 4,
    fps: 12,
    loop: false,
    preserveEmerald: true,
  },
];

function isStrictBgPixel(r, g, b, bgR, bgG, bgB, preserveEmerald) {
  const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
  if (preserveEmerald) {
    // Protect #69F0AE (105, 240, 174) and bright cyan-emerald stars while keying harsh lime green
    if (b >= 90 || r >= 90) {
      return dist < 42;
    }
    return (g > 200 && r < 90 && b < 90) || dist < 64;
  }
  if (dist < 62) {
    return true;
  }
  return g > 200 && r < 90 && b < 90;
}

/**
 * Splits active X columns into exact `expectedCount` clusters by greedily
 * merging the narrowest horizontal gaps first.
 */
function splitClustersX(colActive, width, expectedCount) {
  const runs = [];
  let start = -1;
  for (let x = 0; x < width; x += 1) {
    if (colActive[x] && start === -1) {
      start = x;
    } else if (!colActive[x] && start !== -1) {
      runs.push([start, x - 1]);
      start = -1;
    }
  }
  if (start !== -1) {
    runs.push([start, width - 1]);
  }

  // Drop 1px stray dust specks if we have excess runs
  const clusters = runs.map((r) => [r[0], r[1]]);
  while (clusters.length > expectedCount) {
    let minGap = Infinity;
    let minIdx = 0;
    for (let i = 0; i < clusters.length - 1; i += 1) {
      const gap = clusters[i + 1][0] - clusters[i][1];
      if (gap < minGap) {
        minGap = gap;
        minIdx = i;
      }
    }
    clusters[minIdx][1] = clusters[minIdx + 1][1];
    clusters.splice(minIdx + 1, 1);
  }

  if (clusters.length !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} frame clusters, got ${clusters.length}`,
    );
  }
  return clusters;
}

async function processVfxSheet(spec, rawDir, outDir) {
  const candidates = [
    path.join(rawDir, `${spec.id}.png`),
    path.join(rawDir, spec.uploadedFile),
    path.join(USER_UPLOAD_DIR, spec.uploadedFile),
  ];
  const inputPath = candidates.find((p) => fs.existsSync(p));
  if (!inputPath) {
    throw new Error(`Missing raw VFX sheet for ${spec.id}`);
  }

  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  // Sample background from top-left inset (4, 4)
  const sampleIdx = (4 * width + 4) * channels;
  const bgR = out[sampleIdx];
  const bgG = out[sampleIdx + 1];
  const bgB = out[sampleIdx + 2];

  // Step 1: Wipe 64x64 bottom-right corner star watermark BEFORE cluster scanning
  const wmStartX = Math.max(0, width - 64);
  const wmStartY = Math.max(0, height - 64);
  for (let y = wmStartY; y < height; y += 1) {
    for (let x = wmStartX; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
    }
  }

  // Step 2: Chroma-key background + edge feather + spill suppression
  const isBgMask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (x >= wmStartX && y >= wmStartY) {
        isBgMask[y * width + x] = 1;
        continue;
      }
      const idx = (y * width + x) * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      if (isStrictBgPixel(r, g, b, bgR, bgG, bgB, spec.preserveEmerald)) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        isBgMask[y * width + x] = 1;
      }
    }
  }

  // Edge feather + global green-spill suppression (safe for cyan/gold/orange/grey/white;
  // for heal_pickup_sheet we preserve emerald #69F0AE where b >= 95).
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pIdx = y * width + x;
      if (isBgMask[pIdx] === 1) {
        continue;
      }
      const idx = pIdx * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      const maxRB = Math.max(r, b);

      if (spec.preserveEmerald && b >= 95) {
        continue;
      }

      const touchesBg =
        x > 0 &&
        x < width - 1 &&
        y > 0 &&
        y < height - 1 &&
        (isBgMask[pIdx - 1] === 1 ||
          isBgMask[pIdx + 1] === 1 ||
          isBgMask[pIdx - width] === 1 ||
          isBgMask[pIdx + width] === 1);

      if (touchesBg) {
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        if (dist < 115) {
          const t = Math.max(0, Math.min(1, (dist - 58) / (115 - 58)));
          out[idx + 3] = Math.round(t * 255);
        }
      }

      if (g > maxRB + 2) {
        out[idx + 1] = maxRB + 2;
      }
    }
  }

  // Step 3: Cluster scan along X-axis + shared Y bounds across all frames
  const colActive = new Uint8Array(width);
  let globalMinY = height;
  let globalMaxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      if (out[idx + 3] > 10) {
        colActive[x] = 1;
        if (y < globalMinY) globalMinY = y;
        if (y > globalMaxY) globalMaxY = y;
      }
    }
  }

  if (globalMaxY < globalMinY) {
    throw new Error(`No foreground pixels left in ${spec.id}`);
  }

  const clusters = splitClustersX(colActive, width, spec.frameCount);
  const maxClusterW = Math.max(...clusters.map(([x0, x1]) => x1 - x0 + 1));
  const globalSpanH = globalMaxY - globalMinY + 1;

  const PAD = 6;
  const rawCellW = maxClusterW + PAD * 2;
  const rawCellH = globalSpanH + PAD * 2;
  const MAX_CELL_DIM = 192;
  const scaleDown = Math.min(1, MAX_CELL_DIM / Math.max(rawCellW, rawCellH));
  const cellW = Math.max(32, Math.round(rawCellW * scaleDown));
  const cellH = Math.max(32, Math.round(rawCellH * scaleDown));

  const cleanFullBuf = await sharp(out, {
    raw: { width, height, channels },
  })
    .png()
    .toBuffer();

  const composites = [];
  for (let i = 0; i < clusters.length; i += 1) {
    const [x0, x1] = clusters[i];
    const cw = x1 - x0 + 1;
    let frameBuf = await sharp(cleanFullBuf)
      .extract({
        left: x0,
        top: globalMinY,
        width: cw,
        height: globalSpanH,
      })
      .png()
      .toBuffer();

    let targetW = cw;
    let targetH = globalSpanH;
    if (scaleDown < 1) {
      targetW = Math.max(1, Math.round(cw * scaleDown));
      targetH = Math.max(1, Math.round(globalSpanH * scaleDown));
      frameBuf = await sharp(frameBuf)
        .resize(targetW, targetH, { kernel: sharp.kernel.lanczos3 })
        .png()
        .toBuffer();
    }

    const left = i * cellW + Math.floor((cellW - targetW) * 0.5);
    const top = Math.floor((cellH - targetH) * 0.5);
    composites.push({ input: frameBuf, left, top });
  }

  const outPath = path.join(outDir, `${spec.id}.png`);
  await sharp({
    create: {
      width: cellW * spec.frameCount,
      height: cellH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outPath);

  const bytes = fs.statSync(outPath).size;
  return {
    id: spec.id,
    frameCount: spec.frameCount,
    cellWidth: cellW,
    cellHeight: cellH,
    sheetWidth: cellW * spec.frameCount,
    sheetHeight: cellH,
    fps: spec.fps,
    loop: spec.loop,
    bytes,
  };
}

async function buildVfxPreviewSheet(results, outDir, previewPath) {
  const maxW = 960;
  const rowH = 128;
  const pad = 16;
  const totalH = results.length * (rowH + 34) + pad * 2 + 40;
  const composites = [];
  const texts = [];

  for (let i = 0; i < results.length; i += 1) {
    const r = results[i];
    const sheetPath = path.join(outDir, `${r.id}.png`);
    const y = 44 + pad + i * (rowH + 34);
    const thumb = await sharp(sheetPath)
      .resize({ width: maxW - pad * 2, height: rowH, fit: 'inside' })
      .png()
      .toBuffer();
    composites.push({ input: thumb, left: pad, top: y + 22 });
    texts.push(
      `<text x="${pad}" y="${y + 15}" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="#E0F7FA">${r.id}.png — ${r.frameCount} frames @ ${r.cellWidth}x${r.cellHeight}px (${(r.bytes / 1024).toFixed(1)} KB)</text>`,
    );
  }

  const bgSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${maxW}" height="${totalH}">
      <rect width="${maxW}" height="${totalH}" fill="#141923"/>
      <text x="${maxW / 2}" y="28" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" fill="#FFD54F">Processed VFX Sprite Sheets (Transparent RGBA, Grid-Aligned)</text>
      ${texts.join('\n')}
    </svg>`,
  );

  await sharp(bgSvg).composite(composites).png({ compressionLevel: 9 }).toFile(previewPath);
}

async function main() {
  const rawDir = path.join(ROOT_DIR, 'marketing', 'raw');
  const outDir = path.join(ROOT_DIR, 'public', 'assets', 'vfx');
  const qaDir = path.join(ROOT_DIR, '.qa-shots');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(qaDir, { recursive: true });

  const results = [];
  for (const spec of VFX_SPECS) {
    const res = await processVfxSheet(spec, rawDir, outDir);
    results.push(res);
    console.log(
      `[vfx] ${res.id}.png -> ${res.sheetWidth}x${res.sheetHeight} (${res.frameCount}x ${res.cellWidth}x${res.cellHeight}), ${(res.bytes / 1024).toFixed(1)} KB`,
    );
  }

  await buildVfxPreviewSheet(
    results,
    outDir,
    path.join(qaDir, 'vfx_sheets_preview.png'),
  );
  console.log('[vfx] wrote .qa-shots/vfx_sheets_preview.png');

  const manifestEntries = results
    .map(
      (r) =>
        `  ${r.id}: {\n    path: './assets/vfx/${r.id}.png',\n    frameCount: ${r.frameCount},\n    cellWidth: ${r.cellWidth},\n    cellHeight: ${r.cellHeight},\n    fps: ${r.fps},\n    loop: ${r.loop},\n  }`,
    )
    .join(',\n');

  const manifestTs = `// Auto-generated by scripts/process-vfx.mjs — uniform frame metadata for animated VFX sprite sheets.

export type VfxSheetId =
  | 'explosion_sheet'
  | 'hit_spark_sheet'
  | 'slash_arc_sheet'
  | 'lightning_sheet'
  | 'fireball_sheet'
  | 'smoke_poof_sheet'
  | 'heal_pickup_sheet';

export interface VfxSheetMeta {
  readonly path: string;
  readonly frameCount: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly fps: number;
  readonly loop: boolean;
}

export const VFX_SHEET_MANIFEST: Readonly<Record<VfxSheetId, VfxSheetMeta>> = {
${manifestEntries},
} as const;
`;
  fs.writeFileSync(
    path.join(ROOT_DIR, 'src', 'config', 'vfxManifest.ts'),
    manifestTs,
    'utf8',
  );
  console.log('[vfx] wrote src/config/vfxManifest.ts');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
