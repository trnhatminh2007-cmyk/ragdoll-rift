import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'assets', 'audio');

const SAMPLE_RATE = 16000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function softClip(v) {
  return Math.tanh(v);
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function writeWavFile(filePath, floatSamples) {
  const numSamples = floatSamples.length;
  const dataByteLength = numSamples * CHANNELS * (BITS_PER_SAMPLE / 8);
  const buffer = Buffer.alloc(44 + dataByteLength);

  buffer.write('RIFF', 0, 4, 'ascii');
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8, 4, 'ascii');
  buffer.write('fmt ', 12, 4, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM audio format
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8), 28);
  buffer.writeUInt16LE(CHANNELS * (BITS_PER_SAMPLE / 8), 32);
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buffer.write('data', 36, 4, 'ascii');
  buffer.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const sample = clamp(floatSamples[i], -1, 1);
    const int16 = sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767);
    buffer.writeInt16LE(clamp(int16, -32768, 32767), 44 + i * 2);
  }

  fs.writeFileSync(filePath, buffer);
  return buffer.byteLength;
}

function applyEdgeFade(samples, fadeInSamples, fadeOutSamples) {
  const len = samples.length;
  for (let i = 0; i < fadeInSamples && i < len; i += 1) {
    const t = i / fadeInSamples;
    samples[i] *= 0.5 - 0.5 * Math.cos(Math.PI * t);
  }
  for (let i = 0; i < fadeOutSamples && i < len; i += 1) {
    const t = i / fadeOutSamples;
    samples[len - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * t);
  }
}

function normalizePeak(samples, targetPeak = 0.88) {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs > 1e-6) {
    const gain = targetPeak / maxAbs;
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] *= gain;
    }
  }
}

function generateSwingSfx() {
  const durationSec = 0.14;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(101);

  let lp = 0;
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  let phase = 0;

  for (let i = 0; i < len; i += 1) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * Math.pow(u, 0.72));
    const white = rng() * 2 - 1;

    // Band-swept air whoosh
    const cutoff = 0.42 - 0.30 * u;
    lp += cutoff * (white - lp);
    const hp = 0.84 * (hpPrevOut + lp - hpPrevIn);
    hpPrevIn = lp;
    hpPrevOut = hp;

    // Subtle tonal pitch drop
    const freq = 520 * Math.pow(0.32, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const tone = Math.sin(phase) * 0.25;

    samples[i] = softClip((hp * 1.45 + tone) * env);
  }

  applyEdgeFade(samples, 32, 96);
  normalizePeak(samples, 0.85);
  return samples;
}

function generateHitSfx() {
  const durationSec = 0.16;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(202);

  let bodyPhase = 0;
  let sparkPhase = 0;
  let lp = 0;

  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Punchy low-mid thud
    const bodyFreq = 210 * Math.exp(-t * 24) + 52;
    bodyPhase += (2 * Math.PI * bodyFreq) / SAMPLE_RATE;
    const bodyEnv = Math.exp(-t * 22);
    const body = Math.sin(bodyPhase) * bodyEnv * 0.95;

    // Bright spark click + transient
    const sparkFreq = 1650 - 950 * u;
    sparkPhase += (2 * Math.PI * sparkFreq) / SAMPLE_RATE;
    const sparkEnv = Math.exp(-t * 58);
    const sparkTone = Math.sin(sparkPhase) * sparkEnv * 0.42;

    const noise = (rng() * 2 - 1) * Math.exp(-t * 42);
    lp += 0.48 * (noise - lp);

    samples[i] = softClip(body + sparkTone + lp * 0.75);
  }

  applyEdgeFade(samples, 16, 128);
  normalizePeak(samples, 0.9);
  return samples;
}

function generateDeathSfx() {
  const durationSec = 0.35;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(303);

  let phase = 0;
  let subPhase = 0;
  let lpNoise = 0;

  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);

    // Descending arcade poof tone
    const freq = 460 * Math.pow(0.18, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    subPhase += (2 * Math.PI * freq * 0.5) / SAMPLE_RATE;
    const tri = (2 / Math.PI) * Math.asin(Math.sin(phase));
    const sub = Math.sin(subPhase);
    const toneEnv = Math.exp(-t * 9.5) * (1 - u * 0.35);

    // Airy smoke burst
    const white = rng() * 2 - 1;
    const noiseCutoff = 0.38 * (1 - 0.65 * u);
    lpNoise += noiseCutoff * (white - lpNoise);
    const noiseEnv = Math.sin(Math.PI * Math.pow(u, 0.55)) * Math.exp(-t * 5.2);

    samples[i] = softClip((tri * 0.55 + sub * 0.35) * toneEnv + lpNoise * noiseEnv * 1.15);
  }

  applyEdgeFade(samples, 24, 192);
  normalizePeak(samples, 0.88);
  return samples;
}

function generatePickupSfx() {
  const durationSec = 0.26;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);

  // Rising C5 - E5 - G5 - C6 chime
  const notes = [
    { startSec: 0.0, durSec: 0.11, freq: midiToHz(72) },
    { startSec: 0.055, durSec: 0.11, freq: midiToHz(76) },
    { startSec: 0.11, durSec: 0.12, freq: midiToHz(79) },
    { startSec: 0.165, durSec: 0.095, freq: midiToHz(84) },
  ];

  for (const note of notes) {
    const startIdx = Math.floor(note.startSec * SAMPLE_RATE);
    const noteLen = Math.floor(note.durSec * SAMPLE_RATE);
    for (let k = 0; k < noteLen && startIdx + k < len; k += 1) {
      const localT = k / SAMPLE_RATE;
      const u = k / Math.max(1, noteLen - 1);
      const env = Math.min(1, k / 48) * Math.exp(-localT * 18) * (1 - Math.pow(u, 4));
      const p1 = 2 * Math.PI * note.freq * localT;
      const p2 = 2 * Math.PI * note.freq * 2 * localT;
      const tone = Math.sin(p1) * 0.78 + Math.sin(p2) * 0.22;
      samples[startIdx + k] += tone * env * 0.65;
    }
  }

  applyEdgeFade(samples, 16, 128);
  normalizePeak(samples, 0.86);
  return samples;
}

function generateUiClickSfx() {
  const durationSec = 0.07;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  let phase = 0;

  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const freq = 940 + 420 * u;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * 54) * (1 - u);
    const tone = Math.sin(phase) * 0.8 + Math.sin(phase * 2) * 0.2;
    samples[i] = softClip(tone * env);
  }

  applyEdgeFade(samples, 12, 64);
  normalizePeak(samples, 0.82);
  return samples;
}

function generateBgmLoop() {
  // 128 BPM, 8 bars of 4/4 => 32 beats => exact 15.0 seconds.
  // 128 sixteenth-note steps * 1875 samples/step = 240,000 samples exact.
  const totalSteps = 128;
  const samplesPerStep = 1875;
  const len = totalSteps * samplesPerStep;
  const samples = new Float64Array(len);
  const rng = createRng(707);

  // 8-bar progression (16 steps per bar): Am - F - C - G - Am - F - Dm - E7/G
  const barRoots = [45, 41, 48, 43, 45, 41, 50, 43]; // A2, F2, C3, G2, A2, F2, D3, G2
  const chordThirds = [3, 4, 4, 4, 3, 4, 3, 4];
  const chordFifths = [7, 7, 7, 7, 7, 7, 7, 7];

  // 16-step melody motif (MIDI offsets from A4 = 69, null = rest)
  const melodyBarA = [0, null, 3, 5, 7, null, 5, 3, 0, null, -2, 0, 3, null, 5, null];
  const melodyBarB = [7, null, 10, 12, 10, null, 7, 5, 3, null, 5, 3, 0, null, -2, null];

  for (let step = 0; step < totalSteps; barCheck(step), step += 1) {
    const bar = Math.floor(step / 16);
    const stepInBar = step % 16;
    const rootMidi = barRoots[bar];
    const stepStart = step * samplesPerStep;

    // 1) Driving arcade bass on 8th-note groove
    if (stepInBar % 2 === 0) {
      const bassMidi = stepInBar % 4 === 2 ? rootMidi + 12 : rootMidi;
      const bassFreq = midiToHz(bassMidi);
      const bassLen = Math.floor(samplesPerStep * 1.75);
      for (let k = 0; k < bassLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / (bassLen - 1);
        const env = Math.min(1, k / 36) * Math.exp(-localT * 7.5) * (1 - Math.pow(u, 5));
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * bassFreq * localT)) * 0.72 +
          Math.sin(2 * Math.PI * bassFreq * 0.5 * localT) * 0.28;
        samples[stepStart + k] += osc * env * 0.34;
      }
    }

    // 2) Chiptune arpeggio shimmer on 16th steps
    const arpOffsets = [0, chordThirds[bar], chordFifths[bar], 12];
    const arpMidi = rootMidi + 12 + arpOffsets[stepInBar % 4];
    const arpFreq = midiToHz(arpMidi);
    const arpLen = Math.floor(samplesPerStep * 0.85);
    for (let k = 0; k < arpLen && stepStart + k < len; k += 1) {
      const localT = k / SAMPLE_RATE;
      const u = k / (arpLen - 1);
      const env = Math.min(1, k / 24) * Math.exp(-localT * 14) * (1 - u);
      const p = (arpFreq * localT) % 1;
      const pulse = p < 0.25 ? 0.8 : -0.8;
      const smooth = Math.sin(2 * Math.PI * arpFreq * localT) * 0.55 + pulse * 0.2;
      samples[stepStart + k] += smooth * env * 0.16;
    }

    // 3) Lead melody
    const motif = bar % 2 === 0 ? melodyBarA : melodyBarB;
    const offset = motif[stepInBar];
    if (offset !== null) {
      const leadMidi = 69 + offset;
      const leadFreq = midiToHz(leadMidi);
      const leadLen = Math.floor(samplesPerStep * 1.65);
      for (let k = 0; k < leadLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / (leadLen - 1);
        const env = Math.min(1, k / 48) * Math.exp(-localT * 6.0) * (1 - Math.pow(u, 4));
        const phase = 2 * Math.PI * leadFreq * localT;
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(phase)) * 0.65 +
          Math.sin(phase) * 0.25 +
          Math.sin(phase * 2) * 0.1;
        samples[stepStart + k] += osc * env * 0.28;
      }
    }

    // 4) Light arcade drums (kick on 0, 8; snare on 4, 12; closed hat on off-8ths)
    if (stepInBar === 0 || stepInBar === 8 || (bar % 2 === 1 && stepInBar === 10)) {
      const kickLen = Math.floor(samplesPerStep * 1.1);
      let kPhase = 0;
      for (let k = 0; k < kickLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / (kickLen - 1);
        const f = 145 * Math.exp(-localT * 32) + 46;
        kPhase += (2 * Math.PI * f) / SAMPLE_RATE;
        const env = Math.min(1, k / 16) * Math.exp(-localT * 20) * (1 - u);
        samples[stepStart + k] += Math.sin(kPhase) * env * 0.36;
      }
    }

    if (stepInBar === 4 || stepInBar === 12) {
      const snareLen = Math.floor(samplesPerStep * 0.85);
      let lp = 0;
      for (let k = 0; k < snareLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / (snareLen - 1);
        const n = rng() * 2 - 1;
        lp += 0.55 * (n - lp);
        const env = Math.min(1, k / 12) * Math.exp(-localT * 28) * (1 - u);
        const body = Math.sin(2 * Math.PI * 190 * localT) * Math.exp(-localT * 35);
        samples[stepStart + k] += (lp * 0.65 + body * 0.35) * env * 0.22;
      }
    } else if (stepInBar % 2 === 1) {
      const hatLen = Math.floor(samplesPerStep * 0.35);
      let prev = 0;
      for (let k = 0; k < hatLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / (hatLen - 1);
        const n = rng() * 2 - 1;
        const hp = n - prev;
        prev = n;
        const env = Math.exp(-localT * 72) * (1 - u);
        samples[stepStart + k] += hp * env * 0.08;
      }
    }
  }

  for (let i = 0; i < len; i += 1) {
    samples[i] = softClip(samples[i]);
  }

  // Smooth zero-crossing seam at loop start/end so looping has zero click
  applyEdgeFade(samples, 128, 128);
  normalizePeak(samples, 0.72);
  return samples;
}

function barCheck() {
  // No-op helper kept out of hot inner loops
}

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const specs = [
    { filename: 'swing.wav', generator: generateSwingSfx },
    { filename: 'hit.wav', generator: generateHitSfx },
    { filename: 'death.wav', generator: generateDeathSfx },
    { filename: 'pickup.wav', generator: generatePickupSfx },
    { filename: 'ui_click.wav', generator: generateUiClickSfx },
    { filename: 'bgm.wav', generator: generateBgmLoop },
  ];

  let totalBytes = 0;
  for (const spec of specs) {
    const samples = spec.generator();
    const outPath = path.join(OUTPUT_DIR, spec.filename);
    const bytes = writeWavFile(outPath, samples);
    totalBytes += bytes;
    const durationSec = (samples.length / SAMPLE_RATE).toFixed(3);
    console.log(
      `${spec.filename}: ${bytes} bytes (${(bytes / 1024).toFixed(2)} KB), ${durationSec}s @ ${SAMPLE_RATE}Hz 16-bit mono`,
    );
  }

  console.log(
    `Total audio size: ${totalBytes} bytes (${(totalBytes / 1024).toFixed(2)} KB / ${(totalBytes / (1024 * 1024)).toFixed(3)} MB)`,
  );
}

main();
