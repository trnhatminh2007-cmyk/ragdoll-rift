import sharp from 'sharp';
import { mkdirSync, existsSync } from 'node:fs';

const COVERS = 'marketing/covers';
const SHOTS = '.qa-shots/overhaul';

mkdirSync(COVERS, { recursive: true });

// Pull the baked logo out of the illustrated cover and turn its dark backdrop
// into alpha, so it can sit on any composition without a visible rectangle.
async function makeTransparentLogo() {
  const crop = await sharp(`${COVERS}/variant_a_1x1_final.png`)
    .extract({ left: 150, top: 0, width: 740, height: 252 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { data, info } = crop;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const alpha = Math.max(0, Math.min(255, Math.round((max - 46) * 3.2)));
    data[i + 3] = Math.min(data[i + 3], alpha);
  }
  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

const logo = await makeTransparentLogo();

function gradient(width, height, topAlpha = 0.92, midAlpha = 0.36) {
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#070b12" stop-opacity="${topAlpha}"/>
        <stop offset="0.26" stop-color="#070b12" stop-opacity="${midAlpha}"/>
        <stop offset="0.62" stop-color="#070b12" stop-opacity="0.04"/>
        <stop offset="1" stop-color="#070b12" stop-opacity="0.82"/>
      </linearGradient>
      <linearGradient id="side" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#070b12" stop-opacity="0.85"/>
        <stop offset="0.16" stop-color="#070b12" stop-opacity="0"/>
        <stop offset="0.84" stop-color="#070b12" stop-opacity="0"/>
        <stop offset="1" stop-color="#070b12" stop-opacity="0.85"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#g)"/>
    <rect width="${width}" height="${height}" fill="url(#side)"/>
  </svg>`);
}

function tagline(text, width, size) {
  return Buffer.from(`<svg width="${width}" height="${Math.round(size * 2.2)}" xmlns="http://www.w3.org/2000/svg">
    <text x="50%" y="${Math.round(size * 1.25)}" text-anchor="middle"
      font-family="Arial Black, Arial, sans-serif" font-weight="900"
      font-size="${size}" letter-spacing="${Math.round(size * 0.1)}"
      fill="#ffd54f" stroke="#0b0f17" stroke-width="${Math.round(size * 0.13)}" paint-order="stroke"
      >${text}</text>
  </svg>`);
}

/**
 * Variant A 16:9: keep the illustrated square art whole and extend it with a
 * blurred, darkened copy on the sides (classic store-cover treatment). This
 * keeps the logo and both fighters uncropped and stays in the illustrated
 * style of the 1:1 and 3:4 finals.
 */
async function makeWideFromSquare(out) {
  const art = `${COVERS}/variant_a_1x1_final.png`;
  const width = 1920;
  const height = 1080;
  const bg = await sharp(art)
    .resize(width, height, { fit: 'cover' })
    .blur(26)
    .modulate({ brightness: 0.45, saturation: 0.9 })
    .toBuffer();
  const fg = await sharp(art).resize({ height }).png().toBuffer();
  const shade = await sharp(gradient(width, height, 0.55, 0.08)).png().toBuffer();
  await sharp(bg)
    .composite([
      { input: fg, left: Math.round((width - height) / 2), top: 0 },
      { input: shade },
    ])
    .jpeg({ quality: 90 })
    .toFile(out);
  console.log(out);
}

/** Crop a capture above/below its letterbox bars and cover-fit it. */
async function composeFromShot({ shot, cropTop, cropHeight, width, height, out }) {
  const meta = await sharp(shot).metadata();
  const base = await sharp(shot)
    .extract({
      left: 0,
      top: cropTop,
      width: meta.width,
      height: Math.min(cropHeight, meta.height - cropTop),
    })
    .resize(width, height, { fit: 'cover', position: 'bottom' })
    .modulate({ brightness: 0.8, saturation: 1.05 })
    .toBuffer();
  const layer = await sharp(gradient(width, height)).png().toBuffer();
  const logoBuf = await sharp(logo).resize({ width: Math.round(width * 0.26) }).png().toBuffer();
  const tagBuf = tagline('2P VERSUS CHAOS', Math.round(width * 0.9), Math.round(width * 0.028));
  await sharp(base)
    .composite([
      { input: layer },
      {
        input: logoBuf,
        left: Math.round((width - Math.round(width * 0.26)) / 2),
        top: Math.round(height * 0.02),
      },
      { input: tagBuf, left: Math.round(width * 0.05), top: Math.round(height * 0.855) },
    ])
    .jpeg({ quality: 90 })
    .toFile(out);
  console.log(out);
}

/**
 * Square / portrait 2P covers: fit the whole 16:9 action strip to the width and
 * centre it, blurred copy behind, logo above and tagline below. Cropping a wide
 * shot to portrait would push both duelists out of frame, which is exactly the
 * mistake the first pass made.
 */
async function composeLetterbox({ shot, width, height, out }) {
  const meta = await sharp(shot).metadata();
  const cropHeight = Math.min(660, meta.height - 20);
  const strip = await sharp(shot)
    .extract({ left: 0, top: 20, width: meta.width, height: cropHeight })
    .toBuffer();
  const bg = await sharp(strip)
    .resize(width, height, { fit: 'cover', position: 'bottom' })
    .blur(28)
    .modulate({ brightness: 0.35, saturation: 0.9 })
    .toBuffer();
  const fgW = Math.round(width * 0.98);
  const fgH = Math.round((fgW * cropHeight) / meta.width);
  const fg = await sharp(strip).resize({ width: fgW }).png().toBuffer();
  const layer = await sharp(gradient(width, height, 0.85, 0.25)).png().toBuffer();
  const logoBuf = await sharp(logo).resize({ width: Math.round(width * 0.52) }).png().toBuffer();
  const tagBuf = tagline('2P VERSUS', Math.round(width * 0.86), Math.round(width * 0.058));
  await sharp(bg)
    .composite([
      { input: layer },
      { input: fg, left: Math.round((width - fgW) / 2), top: Math.round(height * 0.46 - fgH * 0.5) },
      { input: logoBuf, left: Math.round((width - Math.round(width * 0.52)) / 2), top: Math.round(height * 0.03) },
      { input: tagBuf, left: Math.round(width * 0.07), top: Math.round(height * 0.82) },
    ])
    .jpeg({ quality: 90 })
    .toFile(out);
  console.log(out);
}

const versusShot = `${SHOTS}/06-versus-2p-1280x720.png`;
if (!existsSync(versusShot)) {
  throw new Error(`missing ${versusShot}; run the in-app browser capture pass first`);
}

await makeWideFromSquare(`${COVERS}/variant_a_16x9_final.jpg`);
await composeFromShot({
  shot: versusShot,
  cropTop: 20,
  cropHeight: 660,
  width: 1920,
  height: 1080,
  out: `${COVERS}/variant_b_16x9_final.jpg`,
});
await composeLetterbox({
  shot: versusShot,
  width: 900,
  height: 1200,
  out: `${COVERS}/variant_b_3x4_final.jpg`,
});
await composeLetterbox({
  shot: versusShot,
  width: 1024,
  height: 1024,
  out: `${COVERS}/variant_b_1x1_final.jpg`,
});

console.log('covers done');
