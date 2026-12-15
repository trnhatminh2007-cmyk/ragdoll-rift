import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'assets', 'audio');
const TEMP_DIR = path.join(OUTPUT_DIR, '.tmp');

// Week 8 Phase 3: 44.1 kHz mono source, encoded to MP3 so the whole audio
// bundle stays far below the 4 MB dist budget while every browser can decode it.
const SAMPLE_RATE = 44100;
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

function msToSamples(ms) {
  return Math.max(1, Math.round((ms / 1000) * SAMPLE_RATE));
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

function addNote(samples, startSec, durSec, freq, gain, opts = {}) {
  const {
    attackMs = 8,
    decay = 12,
    release = 4,
    harmonics = 0.2,
    waveform = 'sine',
  } = opts;
  const start = Math.round(startSec * SAMPLE_RATE);
  const noteLen = Math.round(durSec * SAMPLE_RATE);
  const attackSamples = Math.max(1, msToSamples(attackMs));

  for (let k = 0; k < noteLen && start + k < samples.length; k += 1) {
    const localT = k / SAMPLE_RATE;
    const u = k / Math.max(1, noteLen - 1);
    const env =
      Math.min(1, k / attackSamples) *
      Math.exp(-localT * decay) *
      (1 - Math.pow(u, release));
    const phase = 2 * Math.PI * freq * localT;

    let osc = Math.sin(phase) + Math.sin(phase * 2) * harmonics;
    if (waveform === 'square') {
      osc = Math.sign(Math.sin(phase)) * 0.72 + Math.sin(phase * 2) * 0.18;
    } else if (waveform === 'saw') {
      const ph = (freq * localT) % 1;
      osc = (2 * ph - 1) * 0.7 + Math.sin(phase) * 0.3;
    } else if (waveform === 'triangle') {
      osc = (2 / Math.PI) * Math.asin(Math.sin(phase));
    }

    samples[start + k] += osc * env * gain;
  }
}

function addNoiseSwell(samples, startSec, durSec, gain, seed) {
  const rng = createRng(seed);
  const start = Math.round(startSec * SAMPLE_RATE);
  const len = Math.round(durSec * SAMPLE_RATE);
  let lp = 0;
  for (let k = 0; k < len && start + k < samples.length; k += 1) {
    const u = k / Math.max(1, len - 1);
    const env = Math.sin(Math.PI * Math.pow(u, 1.4));
    lp += 0.25 * (rng() * 2 - 1 - lp);
    samples[start + k] += lp * env * gain;
  }
}

/**
 * Weapon whoosh. Each weapon passes its own pitch sweep / brightness so the
 * six starter weapons read differently with the audio off.
 */
function generateSwingSfx(opts) {
  const {
    seed,
    durationSec,
    startFreq,
    endFreq,
    brightness,
    toneGain,
    thumpGain = 0,
    metallic = 0,
    saw = false,
  } = opts;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(seed);

  let lp = 0;
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  let phase = 0;
  let sawPhase = 0;
  let thumpPhase = 0;

  for (let i = 0; i < len; i += 1) {
    const u = i / (len - 1);
    const env = Math.sin(Math.PI * Math.pow(u, 0.72));
    const white = rng() * 2 - 1;

    // Band-swept air whoosh
    const cutoff = brightness * (1 - 0.62 * u) + 0.05;
    lp += cutoff * (white - lp);
    const hp = 0.86 * (hpPrevOut + lp - hpPrevIn);
    hpPrevIn = lp;
    hpPrevOut = hp;

    const freq = startFreq * Math.pow(endFreq / startFreq, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    let tone = Math.sin(phase) * toneGain;
    if (saw) {
      sawPhase += freq / SAMPLE_RATE;
      tone += (2 * (sawPhase % 1) - 1) * toneGain * 0.85;
    } else {
      tone += Math.sin(phase * 2) * toneGain * 0.18;
    }

    let metal = 0;
    if (metallic > 0) {
      metal =
        (Math.sin(phase * 2.76) * 0.6 + Math.sin(phase * 5.4) * 0.4) *
        metallic *
        Math.exp(-u * 7);
    }

    let thump = 0;
    if (thumpGain > 0) {
      const f = 95 * Math.exp(-u * 9) + 38;
      thumpPhase += (2 * Math.PI * f) / SAMPLE_RATE;
      thump = Math.sin(thumpPhase) * thumpGain * Math.exp(-u * 7);
    }

    samples[i] = softClip(hp * 1.5 * env + (tone + metal) * env + thump);
  }

  applyEdgeFade(samples, msToSamples(2), msToSamples(10));
  normalizePeak(samples, 0.88);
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

  applyEdgeFade(samples, msToSamples(1), msToSamples(8));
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

  applyEdgeFade(samples, msToSamples(2), msToSamples(12));
  normalizePeak(samples, 0.88);
  return samples;
}

function generatePickupSfx() {
  const durationSec = 0.26;
  const samples = new Float64Array(Math.round(durationSec * SAMPLE_RATE));

  // Rising C5 - E5 - G5 - C6 coin chime
  addNote(samples, 0.0, 0.11, midiToHz(72), 0.46, { decay: 18 });
  addNote(samples, 0.055, 0.11, midiToHz(76), 0.46, { decay: 18 });
  addNote(samples, 0.11, 0.12, midiToHz(79), 0.46, { decay: 18 });
  addNote(samples, 0.165, 0.095, midiToHz(84), 0.5, { decay: 20 });
  addNoiseSwell(samples, 0, 0.08, 0.05, 404);

  applyEdgeFade(samples, msToSamples(1), msToSamples(8));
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

  applyEdgeFade(samples, msToSamples(1), msToSamples(4));
  normalizePeak(samples, 0.82);
  return samples;
}

function generatePlayerHurtSfx() {
  const durationSec = 0.24;
  const samples = new Float64Array(Math.round(durationSec * SAMPLE_RATE));
  const rng = createRng(505);
  let phase = 0;
  let lp = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (samples.length - 1);
    const freq = 230 * Math.pow(0.38, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * 11) * (1 - u * 0.2);
    const square = Math.sign(Math.sin(phase)) * 0.45 + Math.sin(phase) * 0.35;
    lp += 0.35 * (rng() * 2 - 1 - lp);
    samples[i] = softClip(square * env + lp * Math.exp(-t * 18) * 0.7);
  }

  applyEdgeFade(samples, msToSamples(1), msToSamples(10));
  normalizePeak(samples, 0.9);
  return samples;
}

function generateWaveStartSfx() {
  const samples = new Float64Array(Math.round(0.9 * SAMPLE_RATE));
  const notes = [69, 72, 76, 81];
  for (let i = 0; i < notes.length; i += 1) {
    addNote(samples, i * 0.085, 0.42, midiToHz(notes[i]), 0.22, {
      decay: 5.5,
      harmonics: 0.32,
      attackMs: 6,
    });
  }
  addNote(samples, 0.34, 0.5, midiToHz(88), 0.14, { decay: 8, harmonics: 0.4 });
  addNoiseSwell(samples, 0.0, 0.36, 0.12, 606);

  applyEdgeFade(samples, msToSamples(2), msToSamples(30));
  normalizePeak(samples, 0.82);
  return samples;
}

function generateBossSpawnSfx() {
  const durationSec = 0.95;
  const samples = new Float64Array(Math.round(durationSec * SAMPLE_RATE));
  const rng = createRng(707);
  let phase = 0;
  let subPhase = 0;
  let lp = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (samples.length - 1);
    const freq = 58 * Math.pow(0.72, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    subPhase += (2 * Math.PI * freq * 0.5) / SAMPLE_RATE;
    const env = Math.min(1, t * 9) * (1 - Math.pow(u, 2.4));
    const saw = (2 * ((freq * t) % 1) - 1) * 0.45;
    const growl = Math.sin(phase) * 0.4 + saw + Math.sin(subPhase) * 0.5;
    lp += 0.18 * (rng() * 2 - 1 - lp);
    samples[i] = softClip(growl * env + lp * env * 0.5);
  }

  // Opening impact
  addNote(samples, 0.0, 0.28, midiToHz(33), 0.5, { decay: 9, waveform: 'triangle' });

  applyEdgeFade(samples, msToSamples(2), msToSamples(60));
  normalizePeak(samples, 0.9);
  return samples;
}

function generateDraftOpenSfx() {
  const samples = new Float64Array(Math.round(0.55 * SAMPLE_RATE));
  addNote(samples, 0.0, 0.3, midiToHz(72), 0.24, { decay: 7, harmonics: 0.3 });
  addNote(samples, 0.09, 0.3, midiToHz(76), 0.24, { decay: 7, harmonics: 0.3 });
  addNote(samples, 0.18, 0.34, midiToHz(79), 0.26, { decay: 7, harmonics: 0.3 });
  addNoiseSwell(samples, 0.0, 0.2, 0.06, 808);
  applyEdgeFade(samples, msToSamples(2), msToSamples(20));
  normalizePeak(samples, 0.78);
  return samples;
}

function generateDraftPickSfx() {
  const samples = new Float64Array(Math.round(0.34 * SAMPLE_RATE));
  addNote(samples, 0.0, 0.16, midiToHz(79), 0.3, { decay: 11, harmonics: 0.35 });
  addNote(samples, 0.075, 0.22, midiToHz(84), 0.3, { decay: 11, harmonics: 0.35 });
  applyEdgeFade(samples, msToSamples(1), msToSamples(12));
  normalizePeak(samples, 0.84);
  return samples;
}

function generateVictorySfx() {
  const samples = new Float64Array(Math.round(1.6 * SAMPLE_RATE));
  const notes = [69, 72, 76, 81, 84, 88];
  for (let i = 0; i < notes.length; i += 1) {
    addNote(samples, i * 0.12, 0.7, midiToHz(notes[i]), 0.2, {
      decay: 3.8,
      harmonics: 0.35,
    });
  }
  addNoiseSwell(samples, 0.1, 0.5, 0.08, 909);
  applyEdgeFade(samples, msToSamples(2), msToSamples(40));
  normalizePeak(samples, 0.84);
  return samples;
}

function generateGameOverSfx() {
  const samples = new Float64Array(Math.round(1.25 * SAMPLE_RATE));
  const notes = [64, 60, 57, 52];
  for (let i = 0; i < notes.length; i += 1) {
    addNote(samples, i * 0.2, 0.65, midiToHz(notes[i]), 0.26, {
      decay: 3.4,
      harmonics: 0.25,
      waveform: 'triangle',
    });
  }
  applyEdgeFade(samples, msToSamples(2), msToSamples(40));
  normalizePeak(samples, 0.86);
  return samples;
}

function generateUltimateReadySfx() {
  const samples = new Float64Array(Math.round(0.42 * SAMPLE_RATE));
  const notes = [72, 79, 84, 91];
  for (let i = 0; i < notes.length; i += 1) {
    addNote(samples, i * 0.06, 0.24, midiToHz(notes[i]), 0.26, {
      attackMs: 4,
      decay: 10,
      harmonics: 0.35,
      waveform: 'triangle',
    });
  }
  applyEdgeFade(samples, msToSamples(2), msToSamples(24));
  normalizePeak(samples, 0.82);
  return samples;
}

function generateUltimateCastSfx() {
  const durationSec = 0.52;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(1111);
  let phase = 0;
  let subPhase = 0;
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const freq = 95 + 480 * Math.pow(u, 1.35);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    subPhase += (2 * Math.PI * 58 * (1 + u * 0.35)) / SAMPLE_RATE;
    const env = Math.sin(Math.PI * Math.pow(u, 0.45)) * Math.exp(-t * 2.1);
    const n = rng() * 2 - 1;
    lp += (0.15 + 0.45 * u) * (n - lp);
    samples[i] = softClip(
      (Math.sin(phase) * 0.45 + Math.sin(subPhase) * 0.55 + lp * 0.55) * env,
    );
  }
  addNote(samples, 0.14, 0.28, midiToHz(76), 0.22, { decay: 9, harmonics: 0.4 });
  applyEdgeFade(samples, msToSamples(2), msToSamples(28));
  normalizePeak(samples, 0.88);
  return samples;
}

function generateRoundStartSfx() {
  const samples = new Float64Array(Math.round(0.48 * SAMPLE_RATE));
  addNote(samples, 0.0, 0.36, midiToHz(69), 0.32, {
    attackMs: 3,
    decay: 6.5,
    harmonics: 0.4,
    waveform: 'triangle',
  });
  addNote(samples, 0.05, 0.38, midiToHz(81), 0.3, {
    attackMs: 3,
    decay: 7.5,
    harmonics: 0.35,
  });
  addNoiseSwell(samples, 0.0, 0.12, 0.14, 1212);
  applyEdgeFade(samples, msToSamples(2), msToSamples(24));
  normalizePeak(samples, 0.86);
  return samples;
}

function generateKoSfx() {
  const durationSec = 0.75;
  const len = Math.round(durationSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(1313);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const u = i / (len - 1);
    const freq = 155 * Math.pow(0.24, u);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, t * 80) * Math.exp(-t * 4.2);
    const n = rng() * 2 - 1;
    lp += 0.26 * (n - lp);
    samples[i] = softClip(
      (Math.sin(phase) * 0.75 + Math.sin(phase * 2) * 0.22 + lp * 0.85) * env,
    );
  }
  addNote(samples, 0.02, 0.4, midiToHz(45), 0.38, {
    attackMs: 2,
    decay: 5.5,
    waveform: 'triangle',
  });
  applyEdgeFade(samples, msToSamples(2), msToSamples(40));
  normalizePeak(samples, 0.9);
  return samples;
}

function generateThemedBgm(cfg) {
  const {
    seed,
    bpm,
    bars = 16,
    barRoots,
    chordThirds,
    chordFifths,
    melodyA,
    melodyB,
    melodyC,
    leadBaseMidi = 69,
    bassGain = 0.32,
    arpGain = 0.14,
    leadGain = 0.25,
    drumGain = 0.3,
    padGain = 0.05,
    arpWave = 'pulse',
  } = cfg;
  const stepsPerBar = 16;
  const stepSec = 60 / bpm / 4;
  const totalSteps = bars * stepsPerBar;
  const len = Math.round(totalSteps * stepSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(seed);

  const stepStartSample = (step) => Math.round(step * stepSec * SAMPLE_RATE);

  for (let step = 0; step < totalSteps; step += 1) {
    const bar = Math.floor(step / stepsPerBar);
    const stepInBar = step % stepsPerBar;
    const rootMidi = barRoots[bar % barRoots.length];
    const third = chordThirds[bar % chordThirds.length];
    const fifth = chordFifths[bar % chordFifths.length];
    const stepStart = stepStartSample(step);
    const stepSamples = stepStartSample(step + 1) - stepStart;

    if (stepInBar % 2 === 0 && bassGain > 0) {
      const bassMidi = stepInBar % 4 === 2 ? rootMidi + 12 : rootMidi;
      const bassFreq = midiToHz(bassMidi);
      const bassLen = Math.floor(stepSamples * 1.7);
      for (let k = 0; k < bassLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, bassLen - 1);
        const env =
          Math.min(1, k / msToSamples(2)) *
          Math.exp(-localT * 7.2) *
          (1 - Math.pow(u, 4));
        const phase = 2 * Math.PI * bassFreq * localT;
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(phase)) * 0.7 +
          Math.sin(phase * 0.5) * 0.3;
        samples[stepStart + k] += osc * env * bassGain;
      }
    }

    if (arpGain > 0) {
      const arpOffsets = [0, third, fifth, 12];
      const arpMidi = rootMidi + 12 + arpOffsets[stepInBar % 4];
      const arpFreq = midiToHz(arpMidi);
      const arpLen = Math.floor(stepSamples * 0.85);
      for (let k = 0; k < arpLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, arpLen - 1);
        const env =
          Math.min(1, k / msToSamples(1.5)) *
          Math.exp(-localT * 13) *
          (1 - u);
        const phase = 2 * Math.PI * arpFreq * localT;
        let osc = Math.sin(phase);
        if (arpWave === 'saw') {
          const ph = (arpFreq * localT) % 1;
          osc = (2 * ph - 1) * 0.5 + osc * 0.5;
        } else if (arpWave === 'pulse') {
          const p = (arpFreq * localT) % 1;
          osc = osc * 0.55 + (p < 0.25 ? 0.65 : -0.65) * 0.22;
        }
        samples[stepStart + k] += osc * env * arpGain;
      }
    }

    const motif = bar % 3 === 0 ? melodyA : bar % 3 === 1 ? melodyB : melodyC;
    const offset = motif[stepInBar];
    if (offset !== null && leadGain > 0) {
      const leadMidi = leadBaseMidi + offset;
      const leadFreq = midiToHz(leadMidi);
      const leadLen = Math.floor(stepSamples * 1.6);
      for (let k = 0; k < leadLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, leadLen - 1);
        const env =
          Math.min(1, k / msToSamples(2.5)) *
          Math.exp(-localT * 5.8) *
          (1 - Math.pow(u, 4));
        const phase = 2 * Math.PI * leadFreq * localT;
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(phase)) * 0.62 +
          Math.sin(phase) * 0.28 +
          Math.sin(phase * 2) * 0.1;
        samples[stepStart + k] += osc * env * leadGain;
      }
    }

    if (
      drumGain > 0 &&
      (stepInBar === 0 || stepInBar === 8 || (bar % 2 === 1 && stepInBar === 10))
    ) {
      const kickLen = Math.floor(stepSamples * 1.1);
      let kPhase = 0;
      for (let k = 0; k < kickLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, kickLen - 1);
        const f = 140 * Math.exp(-localT * 30) + 46;
        kPhase += (2 * Math.PI * f) / SAMPLE_RATE;
        const env =
          Math.min(1, k / msToSamples(1)) *
          Math.exp(-localT * 20) *
          (1 - u);
        samples[stepStart + k] += Math.sin(kPhase) * env * drumGain;
      }
    }

    if (drumGain > 0 && (stepInBar === 4 || stepInBar === 12)) {
      const snareLen = Math.floor(stepSamples * 0.8);
      let lp = 0;
      for (let k = 0; k < snareLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, snareLen - 1);
        const n = rng() * 2 - 1;
        lp += 0.55 * (n - lp);
        const env =
          Math.min(1, k / msToSamples(1)) *
          Math.exp(-localT * 26) *
          (1 - u);
        samples[stepStart + k] += lp * env * drumGain * 0.55;
      }
    }

    if (stepInBar === 0 && padGain > 0) {
      const padLen = Math.floor(stepSamples * stepsPerBar * 0.96);
      const padNotes = [rootMidi + 12, rootMidi + 12 + third, rootMidi + 12 + fifth];
      for (const midi of padNotes) {
        const freq = midiToHz(midi);
        for (let k = 0; k < padLen && stepStart + k < len; k += 1) {
          const localT = k / SAMPLE_RATE;
          const u = k / Math.max(1, padLen - 1);
          const env =
            Math.min(1, k / msToSamples(110)) *
            Math.exp(-localT * 0.6) *
            (1 - Math.pow(u, 2));
          const phase = 2 * Math.PI * freq * localT;
          samples[stepStart + k] += Math.sin(phase) * env * padGain;
        }
      }
    }
  }

  for (let i = 0; i < len; i += 1) {
    samples[i] = softClip(samples[i]);
  }
  applyEdgeFade(samples, msToSamples(4), msToSamples(4));
  normalizePeak(samples, 0.7);
  return samples;
}

/**
 * 24-bar / 45-second loop at 128 BPM. The 8-bar progression runs three times
 * with a different melody on each pass so a long run does not repeat a 15s
 * hook. The first and last 128 samples fade to zero for a click-free seam.
 */
function generateBgmLoop() {
  const bpm = 128;
  const bars = 24;
  const stepsPerBar = 16;
  const stepSec = 60 / bpm / 4;
  const totalSteps = bars * stepsPerBar;
  const len = Math.round(totalSteps * stepSec * SAMPLE_RATE);
  const samples = new Float64Array(len);
  const rng = createRng(1010);

  // 24-bar chord map: Am - F - C - G | Am - F - Dm - E7 | ...
  const barRoots = [
    45, 41, 48, 43, 45, 41, 50, 43,
    45, 41, 48, 43, 53, 48, 50, 43,
    45, 41, 48, 43, 45, 41, 50, 43,
  ];
  const chordThirds = [3, 4, 4, 4, 3, 4, 3, 4];
  const chordFifths = [7, 7, 7, 7, 7, 7, 7, 7];

  // 16-step melodies (MIDI offsets from A4 = 69, null = rest)
  const melodyA = [0, null, 3, 5, 7, null, 5, 3, 0, null, -2, 0, 3, null, 5, null];
  const melodyB = [7, null, 10, 12, 10, null, 7, 5, 3, null, 5, 3, 0, null, -2, null];
  const melodyC = [12, null, 10, 7, 5, null, 7, 10, 12, null, 15, 12, 10, null, 7, null];

  const stepStartSample = (step) =>
    Math.round(step * stepSec * SAMPLE_RATE);

  for (let step = 0; step < totalSteps; step += 1) {
    const bar = Math.floor(step / stepsPerBar);
    const stepInBar = step % stepsPerBar;
    const rootMidi = barRoots[bar];
    const third = chordThirds[bar % chordThirds.length];
    const fifth = chordFifths[bar % chordFifths.length];
    const stepStart = stepStartSample(step);
    const stepSamples = stepStartSample(step + 1) - stepStart;

    // 1) Driving arcade bass on 8th-note groove
    if (stepInBar % 2 === 0) {
      const bassMidi = stepInBar % 4 === 2 ? rootMidi + 12 : rootMidi;
      const bassFreq = midiToHz(bassMidi);
      const bassLen = Math.floor(stepSamples * 1.75);
      for (let k = 0; k < bassLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, bassLen - 1);
        const env =
          Math.min(1, k / msToSamples(1.6)) *
          Math.exp(-localT * 7.5) *
          (1 - Math.pow(u, 5));
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * bassFreq * localT)) * 0.72 +
          Math.sin(2 * Math.PI * bassFreq * 0.5 * localT) * 0.28;
        samples[stepStart + k] += osc * env * 0.34;
      }
    }

    // 2) Chiptune arpeggio shimmer on 16th steps
    const arpOffsets = [0, third, fifth, 12];
    const arpMidi = rootMidi + 12 + arpOffsets[stepInBar % 4];
    const arpFreq = midiToHz(arpMidi);
    const arpLen = Math.floor(stepSamples * 0.85);
    for (let k = 0; k < arpLen && stepStart + k < len; k += 1) {
      const localT = k / SAMPLE_RATE;
      const u = k / Math.max(1, arpLen - 1);
      const env =
        Math.min(1, k / msToSamples(1.1)) *
        Math.exp(-localT * 14) *
        (1 - u);
      const p = (arpFreq * localT) % 1;
      const pulse = p < 0.25 ? 0.8 : -0.8;
      const smooth =
        Math.sin(2 * Math.PI * arpFreq * localT) * 0.55 + pulse * 0.2;
      samples[stepStart + k] += smooth * env * 0.16;
    }

    // 3) Lead melody, rotating A / B / C every bar
    const motif = bar % 3 === 0 ? melodyA : bar % 3 === 1 ? melodyB : melodyC;
    const offset = motif[stepInBar];
    if (offset !== null) {
      const leadMidi = 69 + offset;
      const leadFreq = midiToHz(leadMidi);
      const leadLen = Math.floor(stepSamples * 1.65);
      for (let k = 0; k < leadLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, leadLen - 1);
        const env =
          Math.min(1, k / msToSamples(2.2)) *
          Math.exp(-localT * 6.0) *
          (1 - Math.pow(u, 4));
        const phase = 2 * Math.PI * leadFreq * localT;
        const osc =
          (2 / Math.PI) * Math.asin(Math.sin(phase)) * 0.65 +
          Math.sin(phase) * 0.25 +
          Math.sin(phase * 2) * 0.1;
        samples[stepStart + k] += osc * env * 0.28;
      }
    }

    // 4) Light arcade drums
    if (
      stepInBar === 0 ||
      stepInBar === 8 ||
      (bar % 2 === 1 && stepInBar === 10)
    ) {
      const kickLen = Math.floor(stepSamples * 1.1);
      let kPhase = 0;
      for (let k = 0; k < kickLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, kickLen - 1);
        const f = 145 * Math.exp(-localT * 32) + 46;
        kPhase += (2 * Math.PI * f) / SAMPLE_RATE;
        const env =
          Math.min(1, k / msToSamples(0.8)) *
          Math.exp(-localT * 20) *
          (1 - u);
        samples[stepStart + k] += Math.sin(kPhase) * env * 0.36;
      }
    }

    if (stepInBar === 4 || stepInBar === 12) {
      const snareLen = Math.floor(stepSamples * 0.85);
      let lp = 0;
      for (let k = 0; k < snareLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, snareLen - 1);
        const n = rng() * 2 - 1;
        lp += 0.55 * (n - lp);
        const env =
          Math.min(1, k / msToSamples(0.7)) *
          Math.exp(-localT * 28) *
          (1 - u);
        const body =
          Math.sin(2 * Math.PI * 190 * localT) * Math.exp(-localT * 35);
        samples[stepStart + k] += (lp * 0.65 + body * 0.35) * env * 0.22;
      }
    } else if (stepInBar % 2 === 1) {
      const hatLen = Math.max(1, Math.floor(stepSamples * 0.35));
      let prev = 0;
      for (let k = 0; k < hatLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, hatLen - 1);
        const n = rng() * 2 - 1;
        const hp = n - prev;
        prev = n;
        const env = Math.exp(-localT * 72) * (1 - u);
        samples[stepStart + k] += hp * env * 0.08;
      }
    }

    // 5) Sustained pad at the top of each bar, quiet but wide.
    if (stepInBar === 0) {
      const padLen = Math.floor(stepSamples * stepsPerBar * 0.96);
      const padNotes = [rootMidi + 12, rootMidi + 12 + third, rootMidi + 12 + fifth];
      for (const midi of padNotes) {
        const freq = midiToHz(midi);
        for (let k = 0; k < padLen && stepStart + k < len; k += 1) {
          const localT = k / SAMPLE_RATE;
          const u = k / Math.max(1, padLen - 1);
          const env =
            Math.min(1, k / msToSamples(120)) *
            Math.exp(-localT * 0.55) *
            (1 - Math.pow(u, 2));
          const phase = 2 * Math.PI * freq * localT;
          samples[stepStart + k] +=
            (Math.sin(phase) * 0.6 + Math.sin(phase * 2) * 0.18) * env * 0.045;
        }
      }
    }

    // 6) Crash on every 8-bar boundary.
    if (stepInBar === 0 && bar % 8 === 0) {
      const crashLen = Math.floor(stepSamples * 5);
      let prev = 0;
      for (let k = 0; k < crashLen && stepStart + k < len; k += 1) {
        const localT = k / SAMPLE_RATE;
        const u = k / Math.max(1, crashLen - 1);
        const n = rng() * 2 - 1;
        const hp = n - prev;
        prev = n;
        const env = Math.exp(-localT * 3.2) * (1 - u);
        samples[stepStart + k] += hp * env * 0.12;
      }
    }
  }

  for (let i = 0; i < len; i += 1) {
    samples[i] = softClip(samples[i]);
  }

  // Smooth zero-crossing seam at loop start/end so looping has zero click
  applyEdgeFade(samples, msToSamples(3), msToSamples(3));
  normalizePeak(samples, 0.72);
  return samples;
}

function encodeMp3(wavPath, mp3Path, bitrate) {
  if (ffmpegPath === null) {
    throw new Error('ffmpeg-static did not provide a binary for this platform');
  }
  execFileSync(
    ffmpegPath,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      wavPath,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      bitrate,
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      String(CHANNELS),
      '-map_metadata',
      '-1',
      mp3Path,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
}

const SPECS = [
  {
    filename: 'swing_knight_sword.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 101,
        durationSec: 0.16,
        startFreq: 760,
        endFreq: 210,
        brightness: 0.46,
        toneGain: 0.26,
      }),
  },
  {
    filename: 'swing_war_hammer.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 102,
        durationSec: 0.24,
        startFreq: 380,
        endFreq: 82,
        brightness: 0.3,
        toneGain: 0.18,
        thumpGain: 0.55,
      }),
  },
  {
    filename: 'swing_long_spear.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 103,
        durationSec: 0.14,
        startFreq: 1080,
        endFreq: 560,
        brightness: 0.72,
        toneGain: 0.34,
      }),
  },
  {
    filename: 'swing_frying_pan.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 104,
        durationSec: 0.19,
        startFreq: 620,
        endFreq: 340,
        brightness: 0.5,
        toneGain: 0.2,
        metallic: 0.55,
      }),
  },
  {
    filename: 'swing_laser_sword.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 105,
        durationSec: 0.17,
        startFreq: 1500,
        endFreq: 180,
        brightness: 0.36,
        toneGain: 0.3,
        saw: true,
      }),
  },
  {
    filename: 'swing_grenade_launcher.mp3',
    bitrate: '96k',
    generator: () =>
      generateSwingSfx({
        seed: 106,
        durationSec: 0.28,
        startFreq: 260,
        endFreq: 60,
        brightness: 0.26,
        toneGain: 0.16,
        thumpGain: 0.75,
      }),
  },
  { filename: 'hit.mp3', bitrate: '96k', generator: generateHitSfx },
  { filename: 'death.mp3', bitrate: '96k', generator: generateDeathSfx },
  { filename: 'pickup.mp3', bitrate: '96k', generator: generatePickupSfx },
  { filename: 'player_hurt.mp3', bitrate: '96k', generator: generatePlayerHurtSfx },
  { filename: 'ui_click.mp3', bitrate: '96k', generator: generateUiClickSfx },
  { filename: 'wave_start.mp3', bitrate: '96k', generator: generateWaveStartSfx },
  { filename: 'boss_spawn.mp3', bitrate: '96k', generator: generateBossSpawnSfx },
  { filename: 'draft_open.mp3', bitrate: '96k', generator: generateDraftOpenSfx },
  { filename: 'draft_pick.mp3', bitrate: '96k', generator: generateDraftPickSfx },
  { filename: 'victory.mp3', bitrate: '96k', generator: generateVictorySfx },
  { filename: 'game_over.mp3', bitrate: '96k', generator: generateGameOverSfx },
  { filename: 'ultimate_ready.mp3', bitrate: '96k', generator: generateUltimateReadySfx },
  { filename: 'ultimate_cast.mp3', bitrate: '96k', generator: generateUltimateCastSfx },
  { filename: 'round_start.mp3', bitrate: '96k', generator: generateRoundStartSfx },
  { filename: 'ko.mp3', bitrate: '96k', generator: generateKoSfx },
  { filename: 'bgm.mp3', bitrate: '48k', generator: generateBgmLoop },
  {
    filename: 'bgm_menu.mp3',
    bitrate: '48k',
    generator: () =>
      generateThemedBgm({
        seed: 2001,
        bpm: 104,
        bars: 16,
        barRoots: [45, 45, 41, 41, 48, 48, 43, 43],
        chordThirds: [3, 3, 4, 4, 4, 4, 4, 4],
        chordFifths: [7, 7, 7, 7, 7, 7, 7, 7],
        melodyA: [0, null, null, 3, 7, null, 5, null, 3, null, null, 0, -2, null, null, null],
        melodyB: [7, null, 5, null, 3, null, 5, null, 12, null, 10, null, 7, null, null, null],
        melodyC: [3, null, 7, null, 10, null, 7, null, 5, null, 3, null, 0, null, null, null],
        leadBaseMidi: 69,
        bassGain: 0.24,
        arpGain: 0.1,
        leadGain: 0.2,
        drumGain: 0.16,
        padGain: 0.075,
        arpWave: 'sine',
      }),
  },
  {
    filename: 'bgm_rift_colosseum.mp3',
    bitrate: '48k',
    generator: () =>
      generateThemedBgm({
        seed: 2002,
        bpm: 128,
        bars: 16,
        barRoots: [45, 41, 48, 43, 45, 41, 50, 43],
        chordThirds: [3, 4, 4, 4, 3, 4, 3, 4],
        chordFifths: [7, 7, 7, 7, 7, 7, 7, 7],
        melodyA: [0, null, 3, 5, 7, null, 5, 3, 0, null, -2, 0, 3, null, 5, null],
        melodyB: [7, null, 10, 12, 10, null, 7, 5, 3, null, 5, 3, 0, null, -2, null],
        melodyC: [12, null, 10, 7, 5, null, 7, 10, 12, null, 15, 12, 10, null, 7, null],
        leadBaseMidi: 69,
      }),
  },
  {
    filename: 'bgm_sky_bridges.mp3',
    bitrate: '48k',
    generator: () =>
      generateThemedBgm({
        seed: 2003,
        bpm: 134,
        bars: 16,
        barRoots: [48, 43, 45, 41, 48, 43, 50, 43],
        chordThirds: [4, 4, 3, 4, 4, 4, 3, 4],
        chordFifths: [7, 7, 7, 7, 7, 7, 7, 7],
        melodyA: [0, null, 4, 7, 12, null, 9, 7, 4, null, 7, 5, 4, null, 2, null],
        melodyB: [12, null, 11, 9, 7, null, 4, 5, 7, null, 9, 12, 14, null, 12, null],
        melodyC: [7, 9, 12, null, 16, null, 14, 12, 9, null, 7, 5, 4, null, 0, null],
        leadBaseMidi: 72,
        bassGain: 0.28,
        arpGain: 0.16,
        leadGain: 0.24,
        drumGain: 0.25,
        padGain: 0.06,
        arpWave: 'sine',
      }),
  },
  {
    filename: 'bgm_magma_foundry.mp3',
    bitrate: '48k',
    generator: () =>
      generateThemedBgm({
        seed: 2004,
        bpm: 122,
        bars: 16,
        barRoots: [40, 40, 41, 43, 40, 40, 47, 41],
        chordThirds: [3, 3, 4, 4, 3, 3, 3, 4],
        chordFifths: [7, 7, 7, 7, 7, 7, 7, 7],
        melodyA: [0, null, 1, null, 5, null, 3, 1, 0, null, -2, null, 1, null, 0, null],
        melodyB: [7, null, 8, null, 7, 5, 3, null, 1, null, 3, 5, 3, null, 0, null],
        melodyC: [0, 0, 7, null, 8, 7, 5, null, 3, 1, 0, null, -5, null, -2, null],
        leadBaseMidi: 64,
        bassGain: 0.38,
        arpGain: 0.12,
        leadGain: 0.26,
        drumGain: 0.36,
        padGain: 0.04,
        arpWave: 'saw',
      }),
  },
  {
    filename: 'bgm_cyber_lab.mp3',
    bitrate: '48k',
    generator: () =>
      generateThemedBgm({
        seed: 2005,
        bpm: 138,
        bars: 16,
        barRoots: [42, 42, 47, 44, 42, 49, 47, 45],
        chordThirds: [3, 3, 4, 4, 3, 3, 4, 4],
        chordFifths: [7, 7, 7, 7, 7, 7, 7, 7],
        melodyA: [0, 7, null, 10, 12, null, 10, 7, 3, null, 7, 10, 12, null, 15, null],
        melodyB: [12, null, 14, 15, 14, null, 12, 10, 7, null, 10, 7, 3, null, 0, null],
        melodyC: [15, null, 12, 10, 7, 10, 12, null, 14, null, 15, 17, 15, null, 12, null],
        leadBaseMidi: 66,
        bassGain: 0.34,
        arpGain: 0.19,
        leadGain: 0.24,
        drumGain: 0.32,
        padGain: 0.045,
        arpWave: 'saw',
      }),
  },
];

const LEGACY_WAVS = [
  'swing.wav',
  'hit.wav',
  'death.wav',
  'pickup.wav',
  'ui_click.wav',
  'bgm.wav',
];

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEMP_DIR, { recursive: true });

  for (const name of LEGACY_WAVS) {
    fs.rmSync(path.join(OUTPUT_DIR, name), { force: true });
  }

  let wavBytes = 0;
  let mp3Bytes = 0;

  for (const spec of SPECS) {
    const samples = spec.generator();
    const wavPath = path.join(TEMP_DIR, `${spec.filename}.wav`);
    const mp3Path = path.join(OUTPUT_DIR, spec.filename);
    wavBytes += writeWavFile(wavPath, samples);
    encodeMp3(wavPath, mp3Path, spec.bitrate);
    const bytes = fs.statSync(mp3Path).size;
    mp3Bytes += bytes;
    const durationSec = (samples.length / SAMPLE_RATE).toFixed(3);
    console.log(
      `${spec.filename}: ${bytes} bytes (${(bytes / 1024).toFixed(2)} KB), ${durationSec}s @ ${SAMPLE_RATE}Hz ${spec.bitrate}`,
    );
  }

  fs.rmSync(TEMP_DIR, { recursive: true, force: true });

  console.log(
    `Source WAV: ${(wavBytes / (1024 * 1024)).toFixed(2)} MB -> MP3: ${mp3Bytes} bytes (${(mp3Bytes / 1024).toFixed(2)} KB / ${(mp3Bytes / (1024 * 1024)).toFixed(3)} MB)`,
  );
}

main();
