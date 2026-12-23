import type { AtmosphereType, MusicalScore, StemMix } from '../types/music';
import { getChordAtBar, getSectionAtBar, getTotalBars, midiToFreq } from './musicTheory';

interface StudioBuses {
  master: GainNode;
  chords: GainNode;
  melody: GainNode;
  bass: GainNode;
  rhythm: GainNode;
  atmosphere: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  noiseBuffer: AudioBuffer;
  pinkBuffer: AudioBuffer;
}

export interface PlaybackSnapshot {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  currentBar: number;
  currentChordIndex: number;
  currentSectionName: string;
}

function createWhiteNoiseBuffer(ctx: BaseAudioContext, seconds = 3): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

function createPinkNoiseBuffer(ctx: BaseAudioContext, seconds = 6): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

function createReverbImpulse(ctx: BaseAudioContext, seconds = 3.2, decay = 2.6): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * (1 - Math.exp(-t * 95));
      const white = Math.random() * 2 - 1;
      // Gentle low-pass damping gives warm wooden room / hall tone
      lp = lp * 0.62 + white * 0.38;
      data[i] = lp * env;
    }
  }
  return buffer;
}

function buildStudioBuses(
  ctx: BaseAudioContext,
  score: MusicalScore,
  stems: StemMix,
  masterVolume: number,
  destination: AudioNode,
  bpm: number,
): StudioBuses {
  const master = ctx.createGain();
  master.gain.value = masterVolume;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 32;

  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowshelf';
  warmth.frequency.value = 180;
  warmth.gain.value = 2.0;

  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 3200 + score.brightness * 9200;
  tone.Q.value = 0.6;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.012;
  compressor.release.value = 0.18;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2.5;
  limiter.knee.value = 4;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.08;

  master.connect(hp);
  hp.connect(warmth);
  warmth.connect(tone);
  tone.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(destination);

  // Convolution reverb send
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0.3 + score.reverbMix * 0.55;
  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, 2.2 + score.reverbMix * 2.2, 2.8 - score.reverbMix * 0.7);
  const reverbLP = ctx.createBiquadFilter();
  reverbLP.type = 'lowpass';
  reverbLP.frequency.value = 3600 + score.brightness * 2800;
  reverbSend.connect(convolver);
  convolver.connect(reverbLP);
  reverbLP.connect(master);

  // Synced stereo delay send (dotted 8th feel)
  const delaySend = ctx.createGain();
  delaySend.gain.value = 0.24;
  const delayTimeSec = Math.min(0.65, Math.max(0.18, (60 / bpm) * 0.75));
  const delayL = ctx.createDelay(1.0);
  const delayR = ctx.createDelay(1.0);
  delayL.delayTime.value = delayTimeSec;
  delayR.delayTime.value = Math.min(0.95, delayTimeSec * 0.66);
  const fbL = ctx.createGain();
  const fbR = ctx.createGain();
  fbL.gain.value = 0.32;
  fbR.gain.value = 0.28;
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2600;
  const panL = ctx.createStereoPanner();
  const panR = ctx.createStereoPanner();
  panL.pan.value = -0.45;
  panR.pan.value = 0.45;

  delaySend.connect(delayFilter);
  delayFilter.connect(delayL);
  delayL.connect(fbL);
  fbL.connect(delayR);
  delayR.connect(fbR);
  fbR.connect(delayL);
  delayL.connect(panL);
  delayR.connect(panR);
  panL.connect(master);
  panR.connect(master);

  const makeStemBus = (gainVal: number, muted: boolean, revAmt: number, dlyAmt: number) => {
    const g = ctx.createGain();
    g.gain.value = muted ? 0 : gainVal;
    g.connect(master);
    if (revAmt > 0) {
      const s = ctx.createGain();
      s.gain.value = revAmt;
      g.connect(s);
      s.connect(reverbSend);
    }
    if (dlyAmt > 0) {
      const d = ctx.createGain();
      d.gain.value = dlyAmt;
      g.connect(d);
      d.connect(delaySend);
    }
    return g;
  };

  return {
    master,
    chords: makeStemBus(stems.chords.volume, stems.chords.muted, 0.58, 0.08),
    melody: makeStemBus(stems.melody.volume, stems.melody.muted, 0.52, 0.34),
    bass: makeStemBus(stems.bass.volume, stems.bass.muted, 0.06, 0),
    rhythm: makeStemBus(stems.rhythm.volume, stems.rhythm.muted, 0.16, 0),
    atmosphere: makeStemBus(stems.atmosphere.volume, stems.atmosphere.muted, 0.25, 0),
    reverbSend,
    delaySend,
    noiseBuffer: createWhiteNoiseBuffer(ctx, 2.5),
    pinkBuffer: createPinkNoiseBuffer(ctx, 6.0),
  };
}

function triggerChordVoice(
  ctx: BaseAudioContext,
  buses: StudioBuses,
  score: MusicalScore,
  midiNotes: number[],
  time: number,
  durationSec: number,
  energy: number,
) {
  const inst = score.chordInstrument;
  const noteCount = Math.max(1, midiNotes.length);
  const baseAmp = (0.24 / Math.sqrt(noteCount)) * (0.65 + energy * 0.4);

  midiNotes.forEach((midi, idx) => {
    const freq = midiToFreq(midi);
    const stagger = inst === 'guitar' ? idx * 0.032 : inst === 'piano' ? idx * 0.008 : idx * 0.004;
    const t0 = time + stagger;
    const pan = ctx.createStereoPanner();
    pan.pan.value = (idx / Math.max(1, noteCount - 1) - 0.5) * 0.5;
    pan.connect(buses.chords);

    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    env.connect(filter);
    filter.connect(pan);

    if (inst === 'pad') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, t0);
      osc2.frequency.setValueAtTime(freq, t0);
      osc1.detune.value = -5;
      osc2.detune.value = 6;
      const mix2 = ctx.createGain();
      mix2.gain.value = 0.28;
      osc1.connect(env);
      osc2.connect(mix2);
      mix2.connect(env);

      filter.frequency.setValueAtTime(420, t0);
      filter.frequency.exponentialRampToValueAtTime(1100 + score.brightness * 1800, t0 + durationSec * 0.45);
      filter.frequency.exponentialRampToValueAtTime(520, t0 + durationSec + 0.5);

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(baseAmp * 0.85, t0 + Math.min(0.85, durationSec * 0.35));
      env.gain.setValueAtTime(baseAmp * 0.72, t0 + Math.max(0.2, durationSec - 0.45));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec + 0.9);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + durationSec + 1.0);
      osc2.stop(t0 + durationSec + 1.0);
    } else if (inst === 'epiano') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, t0);
      osc2.frequency.setValueAtTime(freq * 2, t0);
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(0.22, t0);
      tineGain.gain.exponentialRampToValueAtTime(0.02, t0 + 0.55);

      osc1.connect(env);
      osc2.connect(tineGain);
      tineGain.connect(env);

      filter.frequency.setValueAtTime(1400 + score.brightness * 2200, t0);
      filter.frequency.exponentialRampToValueAtTime(750, t0 + durationSec);

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(baseAmp * 1.15, t0 + 0.014);
      env.gain.exponentialRampToValueAtTime(baseAmp * 0.42, t0 + Math.min(0.7, durationSec * 0.5));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec + 0.65);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + durationSec + 0.75);
      osc2.stop(t0 + durationSec + 0.75);
    } else if (inst === 'guitar') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      const oscH = ctx.createOscillator();
      oscH.type = 'sine';
      oscH.frequency.setValueAtTime(freq * 2, t0);
      const gH = ctx.createGain();
      gH.gain.setValueAtTime(0.25, t0);
      gH.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);

      osc.connect(env);
      oscH.connect(gH);
      gH.connect(env);

      filter.frequency.setValueAtTime(2200 + score.brightness * 1800, t0);
      filter.frequency.exponentialRampToValueAtTime(550, t0 + Math.min(1.8, durationSec));

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(baseAmp * 1.25, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(2.6, durationSec + 0.5));

      osc.start(t0);
      oscH.start(t0);
      osc.stop(t0 + Math.min(2.7, durationSec + 0.6));
      oscH.stop(t0 + Math.min(2.7, durationSec + 0.6));
    } else if (inst === 'organ') {
      const partials = [
        { mult: 1, gain: 0.75 },
        { mult: 2, gain: 0.22 },
        { mult: 3, gain: 0.08 },
      ];
      const stopT = t0 + durationSec + 0.3;
      filter.frequency.setValueAtTime(1200 + score.brightness * 1400, t0);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(baseAmp * 0.78, t0 + 0.14);
      env.gain.setValueAtTime(baseAmp * 0.7, t0 + Math.max(0.2, durationSec - 0.18));
      env.gain.exponentialRampToValueAtTime(0.0001, stopT);

      for (const p of partials) {
        const osc = ctx.createOscillator();
        const pg = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * p.mult, t0);
        pg.gain.value = p.gain;
        osc.connect(pg);
        pg.connect(env);
        osc.start(t0);
        osc.stop(stopT + 0.05);
      }
    } else {
      // Felt / acoustic piano default
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, t0);
      osc2.frequency.setValueAtTime(freq * 2, t0);
      osc1.detune.value = idx % 2 === 0 ? -1.5 : 1.5;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.2, t0);
      g2.gain.exponentialRampToValueAtTime(0.01, t0 + 0.75);

      osc1.connect(env);
      osc2.connect(g2);
      g2.connect(env);

      filter.frequency.setValueAtTime(1600 + score.brightness * 2800, t0);
      filter.frequency.exponentialRampToValueAtTime(420, t0 + durationSec + 0.4);

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(baseAmp * 1.18, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(baseAmp * 0.35, t0 + Math.min(1.0, durationSec * 0.55));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec + 0.7);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + durationSec + 0.8);
      osc2.stop(t0 + durationSec + 0.8);
    }
  });
}

function triggerMelodyNote(
  ctx: BaseAudioContext,
  buses: StudioBuses,
  score: MusicalScore,
  midi: number,
  time: number,
  durationSec: number,
  velocity: number,
) {
  const inst = score.leadInstrument;
  const freq = midiToFreq(midi);
  const amp = 0.24 * velocity;

  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.sin(midi * 0.6) * 0.28;
  pan.connect(buses.melody);

  const env = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  env.connect(filter);
  filter.connect(pan);

  const stopTime = time + durationSec + 0.85;

  if (inst === 'bell') {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);
    mod.frequency.setValueAtTime(freq * 3.0, time);
    modGain.gain.setValueAtTime(freq * 0.9, time);
    modGain.gain.exponentialRampToValueAtTime(0.5, time + 0.45);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);

    filter.frequency.value = 4500 + score.brightness * 3500;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp * 0.95, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(2.2, durationSec + 0.7));

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopTime);
    mod.stop(stopTime);
  } else if (inst === 'flute') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.value = 4.8;
    vibGain.gain.setValueAtTime(0, time);
    vibGain.gain.linearRampToValueAtTime(freq * 0.008, time + 0.35);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);
    osc.connect(env);

    // Subtle airy breath component
    const breath = ctx.createBufferSource();
    breath.buffer = buses.pinkBuffer;
    const breathBP = ctx.createBiquadFilter();
    breathBP.type = 'bandpass';
    breathBP.frequency.value = freq * 1.4;
    breathBP.Q.value = 2.8;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.09;
    breath.connect(breathBP);
    breathBP.connect(breathGain);
    breathGain.connect(env);

    filter.frequency.value = 2800 + score.brightness * 2200;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp * 0.88, time + Math.min(0.14, durationSec * 0.3));
    env.gain.setValueAtTime(amp * 0.78, time + Math.max(0.15, durationSec * 0.75));
    env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.35);

    osc.start(time);
    vib.start(time);
    breath.start(time, Math.random() * 2);
    osc.stop(stopTime);
    vib.stop(stopTime);
    breath.stop(stopTime);
  } else if (inst === 'synth') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.value = -4;
    osc2.detune.value = 5;
    osc1.connect(env);
    osc2.connect(env);

    filter.frequency.setValueAtTime(500, time);
    filter.frequency.exponentialRampToValueAtTime(1800 + score.brightness * 3200, time + 0.08);
    filter.frequency.exponentialRampToValueAtTime(650, time + durationSec + 0.25);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp * 0.56, time + 0.035);
    env.gain.exponentialRampToValueAtTime(amp * 0.32, time + durationSec * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.45);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  } else if (inst === 'pluck') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.35, time);
    g2.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);

    filter.frequency.setValueAtTime(2800 + score.brightness * 2800, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + 0.48);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp * 1.1, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(1.1, durationSec + 0.38));

    osc1.start(time);
    osc2.start(time);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  } else {
    // Expressive felt piano melody
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.24, time);
    g2.gain.exponentialRampToValueAtTime(0.01, time + 0.42);
    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);

    filter.frequency.setValueAtTime(2100 + score.brightness * 2800, time);
    filter.frequency.exponentialRampToValueAtTime(480, time + durationSec + 0.45);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp * 1.05, time + 0.01);
    env.gain.exponentialRampToValueAtTime(amp * 0.32, time + Math.min(0.65, durationSec * 0.55));
    env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.65);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  }
}

function triggerBassNote(
  ctx: BaseAudioContext,
  buses: StudioBuses,
  midi: number,
  time: number,
  durationSec: number,
  velocity: number,
) {
  const safeMidi = Math.max(28, Math.min(55, midi));
  const freq = midiToFreq(safeMidi);
  const sub = ctx.createOscillator();
  const warm = ctx.createOscillator();
  sub.type = 'sine';
  warm.type = 'triangle';
  sub.frequency.setValueAtTime(freq, time);
  warm.frequency.setValueAtTime(freq, time);

  const warmGain = ctx.createGain();
  warmGain.gain.value = 0.38;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(420, time);
  filter.frequency.exponentialRampToValueAtTime(160, time + Math.min(0.8, durationSec));

  const env = ctx.createGain();
  const amp = 0.36 * velocity;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(amp, time + 0.016);
  env.gain.exponentialRampToValueAtTime(amp * 0.6, time + Math.min(0.25, durationSec * 0.5));
  env.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.25);

  sub.connect(env);
  warm.connect(warmGain);
  warmGain.connect(filter);
  filter.connect(env);
  env.connect(buses.bass);

  sub.start(time);
  warm.start(time);
  sub.stop(time + durationSec + 0.3);
  warm.stop(time + durationSec + 0.3);
}

function triggerKick(ctx: BaseAudioContext, buses: StudioBuses, time: number, intensity: number) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(128, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.14);
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.55 * intensity, time + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);
  osc.connect(env);
  env.connect(buses.rhythm);
  osc.start(time);
  osc.stop(time + 0.38);
}

function triggerSnare(ctx: BaseAudioContext, buses: StudioBuses, time: number, intensity: number) {
  // Soft brushed snare / warm clap
  const noise = ctx.createBufferSource();
  noise.buffer = buses.noiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1650;
  bp.Q.value = 1.2;
  const nEnv = ctx.createGain();
  nEnv.gain.setValueAtTime(0.0001, time);
  nEnv.gain.linearRampToValueAtTime(0.22 * intensity, time + 0.005);
  nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
  noise.connect(bp);
  bp.connect(nEnv);
  nEnv.connect(buses.rhythm);
  noise.start(time, Math.random() * 0.5);
  noise.stop(time + 0.19);

  const body = ctx.createOscillator();
  const bEnv = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(190, time);
  body.frequency.exponentialRampToValueAtTime(115, time + 0.07);
  bEnv.gain.setValueAtTime(0.0001, time);
  bEnv.gain.linearRampToValueAtTime(0.16 * intensity, time + 0.004);
  bEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
  body.connect(bEnv);
  bEnv.connect(buses.rhythm);
  body.start(time);
  body.stop(time + 0.12);
}

function triggerHiHat(ctx: BaseAudioContext, buses: StudioBuses, time: number, intensity: number, open = false) {
  const noise = ctx.createBufferSource();
  noise.buffer = buses.noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6200;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.08 * intensity, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + (open ? 0.18 : 0.055));
  noise.connect(hp);
  hp.connect(env);
  env.connect(buses.rhythm);
  noise.start(time, Math.random() * 0.8);
  noise.stop(time + (open ? 0.2 : 0.07));
}

function triggerPerc(ctx: BaseAudioContext, buses: StudioBuses, time: number, intensity: number) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(680, time);
  osc.frequency.exponentialRampToValueAtTime(340, time + 0.03);
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.1 * intensity, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  osc.connect(env);
  env.connect(buses.rhythm);
  osc.start(time);
  osc.stop(time + 0.08);
}

function startAtmosphereBed(
  ctx: BaseAudioContext,
  buses: StudioBuses,
  type: AtmosphereType,
  baseMidi: number,
  startTime: number,
  durationSec: number,
): AudioNode[] {
  const nodes: AudioNode[] = [];
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(1.0, startTime + Math.min(2.0, durationSec * 0.15));
  env.gain.setValueAtTime(1.0, startTime + Math.max(0.5, durationSec - 1.5));
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 1.0);
  env.connect(buses.atmosphere);

  if (type === 'rain' || type === 'ocean' || type === 'wind') {
    const src = ctx.createBufferSource();
    src.buffer = buses.pinkBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (type === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.55;
      g.gain.value = 0.42;
    } else if (type === 'ocean') {
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      g.gain.value = 0.36;
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoG.gain.value = 0.2;
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      lfo.start(startTime);
      lfo.stop(startTime + durationSec + 1.1);
      nodes.push(lfo);
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 480;
      filter.Q.value = 1.6;
      g.gain.value = 0.34;
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.11;
      lfoG.gain.value = 220;
      lfo.connect(lfoG);
      lfoG.connect(filter.frequency);
      lfo.start(startTime);
      lfo.stop(startTime + durationSec + 1.1);
      nodes.push(lfo);
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(env);
    src.start(startTime);
    src.stop(startTime + durationSec + 1.1);
    nodes.push(src);
  } else if (type === 'shimmer') {
    const f1 = midiToFreq(baseMidi + 24);
    const f2 = midiToFreq(baseMidi + 31);
    [f1, f2].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.04 : 0.025;
      osc.connect(g);
      g.connect(env);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 1.1);
      nodes.push(osc);
    });
  } else {
    // Warm vinyl / night subtle room tone
    const src = ctx.createBufferSource();
    src.buffer = buses.pinkBuffer;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = type === 'vinyl' ? 'bandpass' : 'lowpass';
    lp.frequency.value = type === 'vinyl' ? 2400 : 380;
    lp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = type === 'vinyl' ? 0.16 : 0.24;
    src.connect(lp);
    lp.connect(g);
    g.connect(env);
    src.start(startTime);
    src.stop(startTime + durationSec + 1.1);
    nodes.push(src);
  }

  return nodes;
}

function scheduleStepEvents(
  ctx: BaseAudioContext,
  buses: StudioBuses,
  score: MusicalScore,
  globalStep: number,
  time: number,
  secPerStep: number,
  totalSteps: number,
) {
  if (globalStep >= totalSteps) return;
  const bar = Math.floor(globalStep / 16);
  const stepInBar = globalStep % 16;
  const swingOffset = stepInBar % 2 === 1 ? score.swing * secPerStep : 0;
  const t = time + swingOffset;

  const section = getSectionAtBar(score, bar);
  const { chord, isStart } = getChordAtBar(score, bar);
  const barDuration = secPerStep * 16;

  // Chords trigger on downbeat of each chord span
  if (stepInBar === 0 && isStart) {
    const chordDuration = barDuration * Math.max(1, chord.bars);
    triggerChordVoice(ctx, buses, score, chord.midiNotes, t, chordDuration, section.energy);
  }

  // Bass pattern
  if (section.hasBass) {
    for (const b of score.bassPattern) {
      if (b.step === stepInBar) {
        triggerBassNote(ctx, buses, chord.bassMidi + b.offsetSemitones, t, b.durationSteps * secPerStep, b.velocity * (0.7 + section.energy * 0.35));
      }
    }
  }

  // Melody loop
  if (section.hasMelody) {
    const loopSteps = Math.max(16, score.melodyLoopBars * 16);
    const mStep = globalStep % loopSteps;
    for (const m of score.melody) {
      if (m.step === mStep) {
        triggerMelodyNote(ctx, buses, score, m.midi, t, m.durationSteps * secPerStep, m.velocity * (0.78 + section.energy * 0.25));
      }
    }
  }

  // Rhythm section
  if (section.hasDrums) {
    const drumIntensity = 0.6 + section.energy * 0.45;
    if (score.drumPattern.kick.includes(stepInBar)) {
      triggerKick(ctx, buses, t, drumIntensity);
    }
    if (score.drumPattern.snare.includes(stepInBar)) {
      triggerSnare(ctx, buses, t, drumIntensity);
    }
    if (score.drumPattern.hihat.includes(stepInBar)) {
      const human = stepInBar % 4 === 0 ? 1.0 : stepInBar % 2 === 0 ? 0.72 : 0.48;
      triggerHiHat(ctx, buses, t, drumIntensity * human, stepInBar === 14);
    }
    if (score.drumPattern.perc.includes(stepInBar)) {
      triggerPerc(ctx, buses, t, drumIntensity * 0.75);
    }
  }
}

export class CadenceSynthEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buses: StudioBuses | null = null;
  private atmosphereNodes: AudioNode[] = [];
  private schedulerTimer: number | null = null;
  private rafId: number | null = null;

  private score: MusicalScore | null = null;
  private stems: StemMix | null = null;
  private masterVolume = 0.85;
  private bpm = 84;
  private loop = true;
  private isPlaying = false;

  private nextStepTime = 0;
  private nextStepIndex = 0;
  private startedAtCtxTime = 0;
  private offsetSeconds = 0;

  private onTick?: (snapshot: PlaybackSnapshot) => void;
  private freqCache: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

  setOnTick(cb: (snapshot: PlaybackSnapshot) => void) {
    this.onTick = cb;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.8;
      this.analyser.connect(this.ctx.destination);
      this.freqCache = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return this.ctx;
  }

  private teardownGraph() {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const node of this.atmosphereNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.atmosphereNodes = [];
    if (this.buses) {
      try {
        this.buses.master.disconnect();
      } catch {
        // Ignore disconnect race
      }
      this.buses = null;
    }
  }

  private emitTick(currentTimeSec: number) {
    if (!this.score || !this.onTick) return;
    const totalBars = getTotalBars(this.score);
    const secPerBar = (60 / this.bpm) * 4;
    const duration = totalBars * secPerBar;
    const clamped = Math.max(0, Math.min(duration, currentTimeSec));
    const currentBar = Math.min(totalBars - 1, Math.floor(clamped / secPerBar));
    const { index } = getChordAtBar(this.score, currentBar);
    const section = getSectionAtBar(this.score, currentBar);

    this.onTick({
      isPlaying: this.isPlaying,
      currentTime: clamped,
      duration,
      currentBar,
      currentChordIndex: index,
      currentSectionName: section.name,
    });
  }

  async play(score: MusicalScore, stems: StemMix, bpm: number, loop: boolean, startOffsetSec = 0) {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.teardownGraph();
    this.score = score;
    this.stems = stems;
    this.bpm = Math.max(55, Math.min(165, bpm));
    this.loop = loop;
    this.isPlaying = true;

    const totalBars = getTotalBars(score);
    const totalSteps = totalBars * 16;
    const secPerStep = 60 / this.bpm / 4;
    const duration = totalSteps * secPerStep;
    const safeOffset = Math.max(0, Math.min(Math.max(0, duration - 0.1), startOffsetSec));

    this.offsetSeconds = safeOffset;
    this.nextStepIndex = Math.floor(safeOffset / secPerStep);
    this.startedAtCtxTime = ctx.currentTime - safeOffset;
    this.nextStepTime = ctx.currentTime + 0.04;

    if (!this.analyser) return;
    this.buses = buildStudioBuses(ctx, score, stems, this.masterVolume, this.analyser, this.bpm);
    const baseMidi = score.chords[0]?.bassMidi ?? 45;
    this.atmosphereNodes = startAtmosphereBed(
      ctx,
      this.buses,
      score.atmosphereType,
      baseMidi,
      ctx.currentTime,
      Math.max(6, duration - safeOffset),
    );

    const scheduleAhead = 0.14;
    this.schedulerTimer = window.setInterval(() => {
      if (!this.isPlaying || !this.ctx || !this.buses || !this.score) return;
      const stepDur = 60 / this.bpm / 4;
      while (this.nextStepTime < this.ctx.currentTime + scheduleAhead) {
        if (this.nextStepIndex >= totalSteps) {
          if (this.loop) {
            this.nextStepIndex = 0;
            this.startedAtCtxTime = this.nextStepTime;
          } else {
            break;
          }
        }
        scheduleStepEvents(this.ctx, this.buses, this.score, this.nextStepIndex, this.nextStepTime, stepDur, totalSteps);
        this.nextStepTime += stepDur;
        this.nextStepIndex += 1;
      }
    }, 25);

    const tickLoop = () => {
      if (!this.isPlaying || !this.ctx || !this.score) return;
      const current = this.ctx.currentTime - this.startedAtCtxTime;
      const totalDur = getTotalBars(this.score) * 4 * (60 / this.bpm);
      if (!this.loop && current >= totalDur) {
        this.stop(0);
        return;
      }
      this.emitTick(current % Math.max(0.1, totalDur));
      this.rafId = window.requestAnimationFrame(tickLoop);
    };
    this.rafId = window.requestAnimationFrame(tickLoop);
  }

  pause() {
    if (!this.isPlaying || !this.ctx) return;
    const elapsed = this.ctx.currentTime - this.startedAtCtxTime;
    const totalDur = this.score ? getTotalBars(this.score) * 4 * (60 / this.bpm) : 60;
    this.offsetSeconds = elapsed % Math.max(0.1, totalDur);
    this.isPlaying = false;
    this.teardownGraph();
    this.emitTick(this.offsetSeconds);
  }

  stop(resetTo = 0) {
    this.isPlaying = false;
    this.offsetSeconds = resetTo;
    this.teardownGraph();
    this.emitTick(resetTo);
  }

  seek(targetSeconds: number) {
    this.offsetSeconds = Math.max(0, targetSeconds);
    if (this.isPlaying && this.score && this.stems) {
      void this.play(this.score, this.stems, this.bpm, this.loop, this.offsetSeconds);
    } else {
      this.emitTick(this.offsetSeconds);
    }
  }

  updateStems(stems: StemMix) {
    this.stems = stems;
    if (!this.buses || !this.ctx) return;
    const now = this.ctx.currentTime;
    const setGain = (node: GainNode, cfg: { volume: number; muted: boolean }) => {
      node.gain.setTargetAtTime(cfg.muted ? 0 : cfg.volume, now, 0.03);
    };
    setGain(this.buses.chords, stems.chords);
    setGain(this.buses.melody, stems.melody);
    setGain(this.buses.bass, stems.bass);
    setGain(this.buses.rhythm, stems.rhythm);
    setGain(this.buses.atmosphere, stems.atmosphere);
  }

  updateMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.buses && this.ctx) {
      this.buses.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  updateBpm(newBpm: number) {
    const safe = Math.max(55, Math.min(165, newBpm));
    if (safe === this.bpm) return;
    const oldDur = this.score ? getTotalBars(this.score) * 4 * (60 / this.bpm) : 60;
    const progress = oldDur > 0 ? this.offsetSeconds / oldDur : 0;
    this.bpm = safe;
    if (this.isPlaying && this.ctx && this.score && this.stems) {
      const elapsed = (this.ctx.currentTime - this.startedAtCtxTime) / Math.max(0.1, oldDur);
      const newDur = getTotalBars(this.score) * 4 * (60 / this.bpm);
      void this.play(this.score, this.stems, this.bpm, this.loop, (elapsed % 1) * newDur);
    } else if (this.score) {
      const newDur = getTotalBars(this.score) * 4 * (60 / this.bpm);
      this.offsetSeconds = progress * newDur;
      this.emitTick(this.offsetSeconds);
    }
  }

  setLoop(loop: boolean) {
    this.loop = loop;
  }

  getFrequencyData(): Uint8Array | null {
    if (!this.analyser || !this.isPlaying) return null;
    this.analyser.getByteFrequencyData(this.freqCache);
    return this.freqCache;
  }

  dispose() {
    this.stop(0);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.analyser = null;
    }
  }
}

function encodeWavStereo(buffer: AudioBuffer): Blob {
  const numChannels = 2;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function exportTrackToWav(
  score: MusicalScore,
  stems: StemMix,
  bpmOverride?: number,
): Promise<Blob> {
  const bpm = Math.max(55, Math.min(165, bpmOverride || score.bpm));
  const totalBars = getTotalBars(score);
  const totalSteps = totalBars * 16;
  const secPerStep = 60 / bpm / 4;
  const durationSec = totalSteps * secPerStep;
  const tailSec = 2.4;
  const sampleRate = 44100;

  const offline = new OfflineAudioContext(2, Math.ceil((durationSec + tailSec) * sampleRate), sampleRate);
  const buses = buildStudioBuses(offline, score, stems, 0.88, offline.destination, bpm);

  const baseMidi = score.chords[0]?.bassMidi ?? 45;
  startAtmosphereBed(offline, buses, score.atmosphereType, baseMidi, 0, durationSec);

  for (let step = 0; step < totalSteps; step++) {
    scheduleStepEvents(offline, buses, score, step, step * secPerStep, secPerStep, totalSteps);
  }

  const rendered = await offline.startRendering();
  return encodeWavStereo(rendered);
}
