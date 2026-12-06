import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const WEAPON_IDS = [
  'knight_sword',
  'war_hammer',
  'long_spear',
  'frying_pan',
  'laser_sword',
  'grenade_launcher',
];

const USER_UPLOAD_DIR =
  'C:/Users/TGDD/.gemini/antigravity/brain/4e27c7b0-70f7-43da-a998-4367434c7cc6/.user_uploaded';

const PROP_SPECS = [
  {
    id: 'platform',
    maxWidth: 512,
    maxHeight: 256,
    uploadedFile: null,
    clearInnerHoles: false,
  },
  {
    id: 'bounce_pad',
    maxWidth: 256,
    maxHeight: 128,
    uploadedFile: 'media_1796556305379_76757deb.jpg',
    clearInnerHoles: true,
  },
  {
    id: 'spike_pit',
    maxWidth: 512,
    maxHeight: 160,
    uploadedFile: 'media_1796556305361_c3e38b46.jpg',
    clearInnerHoles: true,
  },
  {
    id: 'explosive_barrel',
    maxWidth: 160,
    maxHeight: 200,
    uploadedFile: 'media_1796556305262_9df67556.jpg',
    clearInnerHoles: false,
  },
  {
    id: 'healing_apple',
    maxWidth: 128,
    maxHeight: 128,
    uploadedFile: 'media_1796556305258_3cb366b2.jpg',
    clearInnerHoles: false,
  },
  {
    id: 'shockwave_bomb',
    maxWidth: 128,
    maxHeight: 128,
    uploadedFile: 'media_1796556305246_611c54ad.jpg',
    clearInnerHoles: false,
  },
];

const UI_SPECS = [
  {
    id: 'panel_frame',
    width: 256,
    height: 256,
    uploadedFile: 'media_1796556305310_d2f68948.jpg',
  },
  {
    id: 'card_frame',
    width: 240,
    height: 320,
    uploadedFile: 'media_1796556305310_528816e0.jpg',
  },
  {
    id: 'btn_primary',
    width: 256,
    height: 84,
    uploadedFile: 'media_1796556305381_da8fe2c4.jpg',
  },
  {
    id: 'btn_secondary',
    width: 256,
    height: 84,
    uploadedFile: 'media_1796556305349_89f3fd69.jpg',
  },
];

const COVER_SPECS = [
  { id: 'variant_a_16x9', ratio: '16:9', width: 1600, height: 900 },
  { id: 'variant_a_3x4', ratio: '3:4', width: 900, height: 1200 },
  { id: 'variant_a_1x1', ratio: '1:1', width: 1024, height: 1024 },
  { id: 'variant_b_16x9', ratio: '16:9', width: 1600, height: 900 },
  { id: 'variant_b_3x4', ratio: '3:4', width: 900, height: 1200 },
  { id: 'variant_b_1x1', ratio: '1:1', width: 1024, height: 1024 },
  { id: 'variant_c_16x9', ratio: '16:9', width: 1600, height: 900 },
  { id: 'variant_c_3x4', ratio: '3:4', width: 900, height: 1200 },
  { id: 'variant_c_1x1', ratio: '1:1', width: 1024, height: 1024 },
];

function parseArgs(argv) {
  let rawDir = path.join(ROOT_DIR, 'marketing', 'raw');
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--raw-dir' && i + 1 < argv.length) {
      rawDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return { rawDir };
}

function findRawFile(rawDir, prefix, uploadedFile = null) {
  if (fs.existsSync(rawDir)) {
    const entries = fs.readdirSync(rawDir);
    const exact = entries.find((f) =>
      [`${prefix}.png`, `${prefix}.jpg`, `${prefix}.jpeg`, `${prefix}.webp`].includes(
        f.toLowerCase(),
      ),
    );
    if (exact) {
      return path.join(rawDir, exact);
    }
    const matched = entries
      .filter((f) => {
        const lower = f.toLowerCase();
        return lower.startsWith(`${prefix}_`) || lower.startsWith(`${prefix}.`);
      })
      .sort()
      .pop();
    if (matched) {
      return path.join(rawDir, matched);
    }
  }
  if (uploadedFile) {
    const uploadedPath = path.join(USER_UPLOAD_DIR, uploadedFile);
    if (fs.existsSync(uploadedPath)) {
      return uploadedPath;
    }
  }
  return null;
}

/**
 * Chroma-keys #00FF00 background to transparent RGBA, suppresses green spill
 * on edge pixels, and returns the cropped RGBA buffer + tight bounds.
 */
async function chromaKeyAndCrop(inputPath) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  const KEY_FULL_TRANS = 96;
  const KEY_START = 14;
  for (let i = 0; i < out.length; i += channels) {
    const r = out[i];
    const g = out[i + 1];
    const b = out[i + 2];
    const maxRB = Math.max(r, b);
    const greenExcess = g - maxRB;

    if (greenExcess >= KEY_FULL_TRANS) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
    } else if (greenExcess > KEY_START) {
      const t = (greenExcess - KEY_START) / (KEY_FULL_TRANS - KEY_START);
      const alpha = Math.max(0, Math.min(255, Math.round((1 - t) * 255)));
      out[i + 3] = alpha;
      out[i + 1] = Math.min(g, maxRB);
    } else if (greenExcess > 0) {
      out[i + 1] = Math.min(g, maxRB + 2);
    }
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      if (out[idx + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`No foreground pixels found in ${inputPath}`);
  }

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  const croppedBuf = await sharp(out, { raw: { width, height, channels } })
    .extract({
      left: minX,
      top: minY,
      width: cropWidth,
      height: cropHeight,
    })
    .png()
    .toBuffer();

  return { croppedBuf, cropWidth, cropHeight };
}

async function processWeaponSprite(inputPath, outputPath) {
  const { croppedBuf, cropWidth } = await chromaKeyAndCrop(inputPath);
  const MAX_WIDTH = 512;
  const PAD = 4;
  const maxInnerWidth = MAX_WIDTH - PAD * 2;

  let pipeline = sharp(croppedBuf);
  if (cropWidth > maxInnerWidth) {
    pipeline = pipeline.resize({
      width: maxInnerWidth,
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: true,
    });
  }

  const resizedBuf = await pipeline.png().toBuffer();
  const resizedMeta = await sharp(resizedBuf).metadata();

  await sharp(resizedBuf)
    .extend({
      top: PAD,
      bottom: PAD,
      left: PAD,
      right: PAD,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  const stats = fs.statSync(outputPath);
  return {
    width: (resizedMeta.width ?? 0) + PAD * 2,
    height: (resizedMeta.height ?? 0) + PAD * 2,
    bytes: stats.size,
  };
}

/**
 * Flood-fills background from all 4 image edges up to dark #0F141E outlines,
 * wipes the 64x64 bottom-right Gemini star watermark cleanly, optionally clears
 * strict enclosed #00FF00 holes (for bounce_pad / spike_pit), suppresses edge
 * green spill, and crops tightly to foreground pixels.
 */
async function floodFillKeyAndCrop(inputPath, options = {}) {
  const { clearInnerHoles = false } = options;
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

  const wmStartX = Math.max(0, width - 86);
  const wmStartY = Math.max(0, height - 86);

  const visited = new Uint8Array(width * height);
  const isBg = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const isEdgeBgColor = (x, y) => {
    const idx = (y * width + x) * channels;
    const r = out[idx];
    const g = out[idx + 1];
    const b = out[idx + 2];
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    if (dist < 78) {
      return true;
    }
    // Bottom-right 86x86 watermark zone: allow traversing the pale green-white star
    // while still stopping cleanly at dark #0F141E outlines
    if (x >= wmStartX && y >= wmStartY && g > 90 && g >= r - 12 && g >= b - 8) {
      return true;
    }
    return false;
  };

  const enqueue = (x, y) => {
    const p = y * width + x;
    if (visited[p] === 1) {
      return;
    }
    visited[p] = 1;
    if (isEdgeBgColor(x, y)) {
      isBg[p] = 1;
      queue[tail] = p;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head];
    head += 1;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  // Clear strict enclosed lime holes (e.g. gaps between springs on bounce_pad)
  if (clearInnerHoles) {
    for (let p = 0; p < width * height; p += 1) {
      if (isBg[p] === 1) {
        continue;
      }
      const idx = p * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      if (g > 200 && r < 90 && b < 90) {
        isBg[p] = 1;
      }
    }
  }

  // Zero out background pixels
  for (let p = 0; p < width * height; p += 1) {
    if (isBg[p] === 1) {
      const idx = p * channels;
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
    }
  }

  // Anti-aliased edge feather + green-spill suppression ONLY on 1px boundary touching bg
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const p = y * width + x;
      if (isBg[p] === 1) {
        continue;
      }
      const touchesBg =
        isBg[p - 1] === 1 ||
        isBg[p + 1] === 1 ||
        isBg[p - width] === 1 ||
        isBg[p + width] === 1;
      if (!touchesBg) {
        continue;
      }
      const idx = p * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      const maxRB = Math.max(r, b);
      if (dist < 118) {
        const t = Math.max(0, Math.min(1, (dist - 64) / (118 - 64)));
        out[idx + 3] = Math.round(t * 255);
      }
      if (g > maxRB + 2) {
        out[idx + 1] = maxRB + 2;
      }
    }
  }

  // Clear any residual greenish-white watermark star pixels in the bottom-right 86x86 zone
  for (let y = wmStartY; y < height; y += 1) {
    for (let x = wmStartX; x < width; x += 1) {
      const p = y * width + x;
      if (isBg[p] === 1) {
        continue;
      }
      const idx = p * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      if (g > 90 && g >= r - 12 && g >= b - 8) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        isBg[p] = 1;
      }
    }
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      if (out[idx + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`No foreground pixels found in ${inputPath}`);
  }

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  const croppedBuf = await sharp(out, { raw: { width, height, channels } })
    .extract({
      left: minX,
      top: minY,
      width: cropWidth,
      height: cropHeight,
    })
    .png()
    .toBuffer();

  return { croppedBuf, cropWidth, cropHeight };
}

async function processPropSprite(inputPath, outputPath, spec) {
  const { croppedBuf } = await floodFillKeyAndCrop(inputPath, {
    clearInnerHoles: spec.clearInnerHoles,
  });
  const PAD = 2;
  const maxW = Math.max(16, spec.maxWidth - PAD * 2);
  const maxH = Math.max(16, spec.maxHeight - PAD * 2);

  const resizedBuf = await sharp(croppedBuf)
    .resize({
      width: maxW,
      height: maxH,
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  const meta = await sharp(resizedBuf).metadata();
  await sharp(resizedBuf)
    .extend({
      top: PAD,
      bottom: PAD,
      left: PAD,
      right: PAD,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  return {
    width: (meta.width ?? 0) + PAD * 2,
    height: (meta.height ?? 0) + PAD * 2,
    bytes: fs.statSync(outputPath).size,
  };
}

async function processUiNineSlice(inputPath, outputPath, spec) {
  const { croppedBuf } = await floodFillKeyAndCrop(inputPath, {
    clearInnerHoles: false,
  });
  await sharp(croppedBuf)
    .resize(spec.width, spec.height, {
      fit: 'fill',
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  return {
    width: spec.width,
    height: spec.height,
    bytes: fs.statSync(outputPath).size,
  };
}

async function processArenaBackdrop(inputPath, outputPath) {
  await sharp(inputPath)
    .resize(1920, 1080, { fit: 'cover', position: 'center' })
    .webp({ quality: 85, effort: 6 })
    .toFile(outputPath);

  const stats = fs.statSync(outputPath);
  if (stats.size >= 250 * 1024) {
    await sharp(inputPath)
      .resize(1920, 1080, { fit: 'cover', position: 'center' })
      .webp({ quality: 78, effort: 6 })
      .toFile(outputPath);
  }
  const finalStats = fs.statSync(outputPath);
  return { width: 1920, height: 1080, bytes: finalStats.size };
}

function buildLogoSvg(width, height, ratio) {
  const isPortrait = ratio === '3:4';
  const isSquare = ratio === '1:1';
  const fontSizeMain = isPortrait
    ? Math.round(width * 0.135)
    : isSquare
      ? Math.round(width * 0.12)
      : Math.round(width * 0.088);
  const fontSizeSub = Math.round(fontSizeMain * 0.96);
  const centerX = Math.round(width * 0.5);
  const topY = isPortrait
    ? Math.round(height * 0.12)
    : isSquare
      ? Math.round(height * 0.13)
      : Math.round(height * 0.14);
  const lineGap = Math.round(fontSizeMain * 0.92);
  const strokeMain = Math.max(8, Math.round(fontSizeMain * 0.13));
  const shadowOffset = Math.max(5, Math.round(fontSizeMain * 0.075));

  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="ragdollGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="55%" stop-color="#E0F7FA"/>
      <stop offset="100%" stop-color="#00E5FF"/>
    </linearGradient>
    <linearGradient id="riftGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFF59D"/>
      <stop offset="55%" stop-color="#FFD54F"/>
      <stop offset="100%" stop-color="#FF9100"/>
    </linearGradient>
    <filter id="arcadeGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="${shadowOffset}" stdDeviation="${Math.round(shadowOffset * 0.55)}" flood-color="#080B12" flood-opacity="0.9"/>
    </filter>
  </defs>
  <g filter="url(#arcadeGlow)" transform="skewX(-7)" transform-origin="${centerX} ${topY}">
    <polygon points="${centerX - fontSizeMain * 2.55},${topY + lineGap * 0.45} ${centerX + fontSizeMain * 2.65},${topY + lineGap * 0.36} ${centerX + fontSizeMain * 2.45},${topY + lineGap * 0.52} ${centerX - fontSizeMain * 2.75},${topY + lineGap * 0.56}"
             fill="#00E5FF" opacity="0.28"/>
    <text x="${centerX + shadowOffset}" y="${topY + shadowOffset}"
          text-anchor="middle"
          font-family="Rubik, Impact, 'Arial Black', sans-serif"
          font-weight="900"
          font-size="${fontSizeMain}"
          letter-spacing="3"
          fill="#0F141E"
          stroke="#0F141E"
          stroke-width="${strokeMain}"
          stroke-linejoin="round">RAGDOLL</text>
    <text x="${centerX}" y="${topY}"
          text-anchor="middle"
          font-family="Rubik, Impact, 'Arial Black', sans-serif"
          font-weight="900"
          font-size="${fontSizeMain}"
          letter-spacing="3"
          fill="url(#ragdollGrad)"
          stroke="#0F141E"
          stroke-width="${strokeMain}"
          paint-order="stroke fill"
          stroke-linejoin="round">RAGDOLL</text>
    <text x="${centerX + shadowOffset}" y="${topY + lineGap + shadowOffset}"
          text-anchor="middle"
          font-family="Rubik, Impact, 'Arial Black', sans-serif"
          font-weight="900"
          font-size="${fontSizeSub}"
          letter-spacing="8"
          fill="#0F141E"
          stroke="#0F141E"
          stroke-width="${strokeMain}"
          stroke-linejoin="round">RIFT</text>
    <text x="${centerX}" y="${topY + lineGap}"
          text-anchor="middle"
          font-family="Rubik, Impact, 'Arial Black', sans-serif"
          font-weight="900"
          font-size="${fontSizeSub}"
          letter-spacing="8"
          fill="url(#riftGrad)"
          stroke="#0F141E"
          stroke-width="${strokeMain}"
          paint-order="stroke fill"
          stroke-linejoin="round">RIFT</text>
  </g>
</svg>`);
}

async function processCoverArt(inputPath, cleanOutPath, finalOutPath, spec) {
  const { width, height, ratio } = spec;
  await sharp(inputPath)
    .resize(width, height, { fit: 'cover', position: 'center' })
    .png({ compressionLevel: 9 })
    .toFile(cleanOutPath);

  const svgOverlay = buildLogoSvg(width, height, ratio);
  await sharp(cleanOutPath)
    .composite([{ input: svgOverlay, top: 0, left: 0 }])
    .png({ compressionLevel: 9 })
    .toFile(finalOutPath);

  return {
    cleanBytes: fs.statSync(cleanOutPath).size,
    finalBytes: fs.statSync(finalOutPath).size,
  };
}

async function buildContactSheet(coversDir, outPath) {
  const cellW = 480;
  const cellH = 360;
  const pad = 20;
  const cols = 3;
  const rows = 3;
  const sheetW = cols * cellW + (cols + 1) * pad;
  const sheetH = rows * cellH + (rows + 1) * pad + 60;

  const composites = [];
  const labelSvgParts = [];

  for (let i = 0; i < COVER_SPECS.length; i += 1) {
    const spec = COVER_SPECS[i];
    const finalFile = path.join(coversDir, `${spec.id}_final.png`);
    if (!fs.existsSync(finalFile)) {
      continue;
    }
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + pad);
    const y = 60 + pad + row * (cellH + pad);

    const thumb = await sharp(finalFile)
      .resize(cellW, cellH - 28, {
        fit: 'contain',
        background: { r: 15, g: 20, b: 30, alpha: 1 },
      })
      .png()
      .toBuffer();

    composites.push({ input: thumb, left: x, top: y });
    labelSvgParts.push(
      `<text x="${x + cellW / 2}" y="${y + cellH - 6}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="#E0F7FA">${spec.id}_final.png (${spec.ratio})</text>`,
    );
  }

  const headerSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}">
      <rect width="${sheetW}" height="${sheetH}" fill="#141923"/>
      <text x="${sheetW / 2}" y="40" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800" fill="#FFD54F">RAGDOLL RIFT — CrazyGames Cover Art Matrix (9 Finals)</text>
      ${labelSvgParts.join('\n')}
    </svg>`,
  );

  await sharp(headerSvg)
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

function writeAssetManifest(propsOutDir, uiOutDir) {
  const existingProps = PROP_SPECS.map((s) => s.id).filter((id) =>
    fs.existsSync(path.join(propsOutDir, `${id}.png`)),
  );
  const existingUi = UI_SPECS.map((s) => s.id).filter((id) =>
    fs.existsSync(path.join(uiOutDir, `${id}.png`)),
  );
  const manifestPath = path.join(ROOT_DIR, 'src', 'config', 'assetManifest.ts');
  const formatTuple = (items) =>
    items.length === 0 ? '[]' : `[\n  ${items.map((id) => `'${id}'`).join(',\n  ')},\n]`;
  const content = `// Auto-generated by scripts/process-assets.mjs. Lists present optional prop/UI assets
// so runtime preloading avoids 404 console errors for assets not yet generated.

export type PropAssetId =
  | 'platform'
  | 'bounce_pad'
  | 'spike_pit'
  | 'explosive_barrel'
  | 'healing_apple'
  | 'shockwave_bomb';

export type UiAssetId =
  | 'panel_frame'
  | 'card_frame'
  | 'btn_primary'
  | 'btn_secondary';

export const AVAILABLE_PROP_ASSETS: readonly PropAssetId[] = ${formatTuple(existingProps)} as const;

export const AVAILABLE_UI_ASSETS: readonly UiAssetId[] = ${formatTuple(existingUi)} as const;
`;
  fs.writeFileSync(manifestPath, content, 'utf8');
  console.log(
    `[manifest] src/config/assetManifest.ts -> props(${existingProps.length}), ui(${existingUi.length})`,
  );
}

async function main() {
  const { rawDir } = parseArgs(process.argv.slice(2));
  const weaponsOutDir = path.join(ROOT_DIR, 'public', 'assets', 'weapons');
  const propsOutDir = path.join(ROOT_DIR, 'public', 'assets', 'props');
  const uiOutDir = path.join(ROOT_DIR, 'public', 'assets', 'ui');
  const arenaOutDir = path.join(ROOT_DIR, 'public', 'assets', 'arena');
  const coversOutDir = path.join(ROOT_DIR, 'marketing', 'covers');
  const qaDir = path.join(ROOT_DIR, '.qa-shots');

  fs.mkdirSync(weaponsOutDir, { recursive: true });
  fs.mkdirSync(propsOutDir, { recursive: true });
  fs.mkdirSync(uiOutDir, { recursive: true });
  fs.mkdirSync(arenaOutDir, { recursive: true });
  fs.mkdirSync(coversOutDir, { recursive: true });
  fs.mkdirSync(qaDir, { recursive: true });

  console.log(`Processing raw assets from: ${rawDir}`);

  for (const id of WEAPON_IDS) {
    const rawFile = findRawFile(rawDir, id);
    if (!rawFile) {
      continue;
    }
    const outPath = path.join(weaponsOutDir, `${id}.png`);
    const res = await processWeaponSprite(rawFile, outPath);
    console.log(
      `[weapon] ${id}.png -> ${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(1)} KB`,
    );
  }

  for (const spec of PROP_SPECS) {
    const rawFile = findRawFile(rawDir, spec.id, spec.uploadedFile);
    if (!rawFile) {
      console.warn(`[WARN] Missing raw prop image for "${spec.id}"`);
      continue;
    }
    const outPath = path.join(propsOutDir, `${spec.id}.png`);
    const res = await processPropSprite(rawFile, outPath, spec);
    console.log(
      `[prop] ${spec.id}.png -> ${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(1)} KB`,
    );
  }

  for (const spec of UI_SPECS) {
    const rawFile = findRawFile(rawDir, spec.id, spec.uploadedFile);
    if (!rawFile) {
      console.warn(`[WARN] Missing raw UI image for "${spec.id}"`);
      continue;
    }
    const outPath = path.join(uiOutDir, `${spec.id}.png`);
    const res = await processUiNineSlice(rawFile, outPath, spec);
    console.log(
      `[ui] ${spec.id}.png -> ${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(1)} KB`,
    );
  }

  const rawArena = findRawFile(rawDir, 'arena_bg');
  if (rawArena) {
    const outPath = path.join(arenaOutDir, 'arena_bg.webp');
    const res = await processArenaBackdrop(rawArena, outPath);
    console.log(
      `[arena] arena_bg.webp -> ${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(1)} KB`,
    );
  }

  let coverCount = 0;
  for (const spec of COVER_SPECS) {
    const rawCover = findRawFile(rawDir, spec.id);
    if (!rawCover) {
      continue;
    }
    const cleanOut = path.join(coversOutDir, `${spec.id}_clean.png`);
    const finalOut = path.join(coversOutDir, `${spec.id}_final.png`);
    const res = await processCoverArt(rawCover, cleanOut, finalOut, spec);
    coverCount += 1;
    console.log(
      `[cover] ${spec.id} -> clean ${(res.cleanBytes / 1024).toFixed(1)} KB | final ${(res.finalBytes / 1024).toFixed(1)} KB`,
    );
  }

  if (coverCount > 0) {
    const sheetPath = path.join(qaDir, 'covers_contact_sheet.png');
    await buildContactSheet(coversOutDir, sheetPath);
    console.log(`[contact-sheet] ${sheetPath}`);
  }

  writeAssetManifest(propsOutDir, uiOutDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
