import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_CHORD_INSTRUMENTS = new Set(['epiano', 'pad', 'piano', 'guitar', 'organ']);
const VALID_LEAD_INSTRUMENTS = new Set(['bell', 'piano', 'synth', 'flute', 'pluck']);
const VALID_ATMOSPHERES = new Set(['rain', 'wind', 'vinyl', 'ocean', 'shimmer', 'night']);
const VALID_MOOD_FOCUSES = new Set(['auto', 'ambient', 'cinematic', 'lofi', 'acoustic', 'electronic']);

const SCORE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Evocative 2 to 4 word poetic track title inspired by the photograph.' },
    genre: { type: 'string', description: 'Concise musical genre (e.g., Lo-Fi Jazz, Ambient Piano, Downtempo Electronic, Cinematic Folk).' },
    mood: { type: 'string', description: '2-3 words describing emotional tone (e.g., Wistful and Warm, Quietly Expansive).' },
    key: { type: 'string', description: 'Musical key and mode (e.g., F minor, D major, A Dorian, Eb Lydian).' },
    bpm: { type: 'integer', description: 'Tempo in beats per minute between 62 and 142.' },
    timeSignature: { type: 'string', description: '4/4' },
    linerNotes: {
      type: 'string',
      description: 'Two concise sentences describing how the photograph light, atmosphere, and composition inspired this piece of music.',
    },
    visualTranslation: {
      type: 'array',
      description: 'Exactly 4 mappings connecting specific visual observations in the photo to musical choices.',
      items: {
        type: 'object',
        properties: {
          aspect: { type: 'string', description: 'Visual element (e.g., Lighting, Palette, Horizon, Texture).' },
          observation: { type: 'string', description: 'Short concrete phrase about what is visible in the photo.' },
          musicalChoice: { type: 'string', description: 'Short concrete phrase explaining the corresponding musical choice.' },
        },
        required: ['aspect', 'observation', 'musicalChoice'],
      },
    },
    chordInstrument: {
      type: 'string',
      enum: ['epiano', 'pad', 'piano', 'guitar', 'organ'],
    },
    leadInstrument: {
      type: 'string',
      enum: ['bell', 'piano', 'synth', 'flute', 'pluck'],
    },
    atmosphereType: {
      type: 'string',
      enum: ['rain', 'wind', 'vinyl', 'ocean', 'shimmer', 'night'],
    },
    swing: { type: 'number', description: 'Subtle groove swing amount from 0 (straight) to 0.28 (relaxed swung).' },
    reverbMix: { type: 'number', description: 'Spatial reverb wetness from 0.2 (intimate) to 0.72 (vast).' },
    brightness: { type: 'number', description: 'Timbre filter brightness from 0.3 (dark muted) to 0.95 (bright open).' },
    chords: {
      type: 'array',
      description: '4 to 8 lush chords forming a coherent, emotionally resonant repeating progression (use 7ths, 9ths, sus2, add9 voicings).',
      items: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Chord symbol (e.g., Fm9, DbMaj7, Eb6, C7sus4).' },
          midiNotes: {
            type: 'array',
            description: '4 to 5 MIDI note numbers in comfortable midrange (52 to 76) voiced smoothly.',
            items: { type: 'integer' },
          },
          bassMidi: { type: 'integer', description: 'Root or fifth bass MIDI note between 33 and 50.' },
          bars: { type: 'integer', description: 'Number of bars this chord lasts (1 or 2).' },
          tension: { type: 'number', description: 'Harmonic tension from 0 (home/resolved) to 1 (lifted/suspended).' },
        },
        required: ['symbol', 'midiNotes', 'bassMidi', 'bars', 'tension'],
      },
    },
    melodyLoopBars: { type: 'integer', description: 'Total bars in the repeating melodic motif (usually 4 or 8).' },
    melody: {
      type: 'array',
      description: 'Expressive, singable melodic motif of 10 to 24 notes aligned with the chord progression tones. Leave breathing room and rests.',
      items: {
        type: 'object',
        properties: {
          midi: { type: 'integer', description: 'MIDI pitch between 60 and 86.' },
          step: { type: 'integer', description: '16th-note start position within melodyLoopBars (0 to melodyLoopBars*16 - 1).' },
          durationSteps: { type: 'integer', description: 'Duration in 16th notes (1 to 12).' },
          velocity: { type: 'number', description: 'Note intensity between 0.35 and 0.95.' },
        },
        required: ['midi', 'step', 'durationSteps', 'velocity'],
      },
    },
    bassPattern: {
      type: 'array',
      description: '2 to 6 bass note events within a single 16-step bar relative to bassMidi.',
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer', description: '16th-note step in a bar (0 to 15).' },
          offsetSemitones: { type: 'integer', description: 'Semitone offset from chord bassMidi (typically 0, 7, 12, or -2).' },
          durationSteps: { type: 'integer', description: 'Duration in 16th notes (2 to 12).' },
          velocity: { type: 'number', description: 'Velocity between 0.45 and 0.95.' },
        },
        required: ['step', 'offsetSemitones', 'durationSteps', 'velocity'],
      },
    },
    drumPattern: {
      type: 'object',
      description: '16-step groove pattern (indices 0..15). Leave empty arrays for very sparse ambient pieces.',
      properties: {
        kick: { type: 'array', items: { type: 'integer' } },
        snare: { type: 'array', items: { type: 'integer' } },
        hihat: { type: 'array', items: { type: 'integer' } },
        perc: { type: 'array', items: { type: 'integer' } },
      },
      required: ['kick', 'snare', 'hihat', 'perc'],
    },
  },
  required: [
    'title',
    'genre',
    'mood',
    'key',
    'bpm',
    'timeSignature',
    'linerNotes',
    'visualTranslation',
    'chordInstrument',
    'leadInstrument',
    'atmosphereType',
    'swing',
    'reverbMix',
    'brightness',
    'chords',
    'melodyLoopBars',
    'melody',
    'bassPattern',
    'drumPattern',
  ],
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeSteps(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<number>();
  for (const item of arr) {
    const n = Math.round(Number(item));
    if (Number.isFinite(n) && n >= 0 && n <= 15) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

function buildSections(totalBars: number, moodFocus: string) {
  const safeBars = Math.max(8, totalBars);
  if (safeBars <= 16) {
    const half = Math.floor(safeBars / 2);
    return [
      { name: 'Opening', startBar: 0, bars: Math.max(4, Math.floor(safeBars * 0.25)), energy: 0.45, hasMelody: false, hasDrums: false, hasBass: true },
      { name: 'Theme', startBar: Math.max(4, Math.floor(safeBars * 0.25)), bars: half, energy: 0.85, hasMelody: true, hasDrums: moodFocus !== 'ambient', hasBass: true },
      { name: 'Fade', startBar: Math.max(4, Math.floor(safeBars * 0.25)) + half, bars: Math.max(2, safeBars - Math.max(4, Math.floor(safeBars * 0.25)) - half), energy: 0.4, hasMelody: true, hasDrums: false, hasBass: false },
    ].filter((s) => s.bars > 0);
  }

  const introBars = 4;
  const outroBars = 4;
  const remaining = safeBars - introBars - outroBars;
  const verseBars = Math.max(4, Math.round(remaining * 0.4));
  const peakBars = Math.max(4, remaining - verseBars);
  const isAmbient = moodFocus === 'ambient';

  return [
    { name: 'Intro', startBar: 0, bars: introBars, energy: 0.42, hasMelody: false, hasDrums: false, hasBass: false },
    { name: 'Verse', startBar: introBars, bars: verseBars, energy: 0.68, hasMelody: true, hasDrums: !isAmbient, hasBass: true },
    { name: 'Peak', startBar: introBars + verseBars, bars: peakBars, energy: 0.96, hasMelody: true, hasDrums: true, hasBass: true },
    { name: 'Outro', startBar: introBars + verseBars + peakBars, bars: outroBars, energy: 0.38, hasMelody: true, hasDrums: false, hasBass: true },
  ];
}

function normalizeScore(raw: Record<string, unknown>, durationSec: number, moodFocus: string) {
  const bpm = Math.round(clamp(Number(raw.bpm ?? 84), 60, 148));
  const chordInstrument = VALID_CHORD_INSTRUMENTS.has(String(raw.chordInstrument))
    ? String(raw.chordInstrument)
    : 'epiano';
  const leadInstrument = VALID_LEAD_INSTRUMENTS.has(String(raw.leadInstrument))
    ? String(raw.leadInstrument)
    : 'piano';
  const atmosphereType = VALID_ATMOSPHERES.has(String(raw.atmosphereType))
    ? String(raw.atmosphereType)
    : 'vinyl';

  const rawChords = Array.isArray(raw.chords) ? raw.chords : [];
  const chords = rawChords
    .slice(0, 8)
    .map((ch: Record<string, unknown>) => {
      const midiNotes = Array.isArray(ch?.midiNotes)
        ? ch.midiNotes
            .map((n) => Math.round(clamp(Number(n), 46, 80)))
            .slice(0, 6)
        : [60, 64, 67, 71];
      return {
        symbol: String(ch?.symbol || 'Cmaj7').slice(0, 16),
        midiNotes: midiNotes.length >= 3 ? midiNotes : [60, 64, 67, 71],
        bassMidi: Math.round(clamp(Number(ch?.bassMidi ?? midiNotes[0] - 12), 28, 52)),
        bars: Number(ch?.bars) >= 2 ? 2 : 1,
        tension: clamp(Number(ch?.tension ?? 0.4), 0, 1),
      };
    });

  if (chords.length === 0) {
    chords.push(
      { symbol: 'Am9', midiNotes: [57, 60, 64, 67, 71], bassMidi: 45, bars: 2, tension: 0.25 },
      { symbol: 'Fmaj7', midiNotes: [53, 57, 60, 64], bassMidi: 41, bars: 2, tension: 0.45 },
      { symbol: 'Cmaj9', midiNotes: [55, 60, 62, 64, 67], bassMidi: 36, bars: 2, tension: 0.15 },
      { symbol: 'G6', midiNotes: [55, 59, 62, 64], bassMidi: 43, bars: 2, tension: 0.65 },
    );
  }

  const progBars = chords.reduce((sum, c) => sum + c.bars, 0);
  const melodyLoopBars = Math.round(clamp(Number(raw.melodyLoopBars ?? progBars), 4, 16));
  const maxStep = melodyLoopBars * 16 - 1;

  const rawMelody = Array.isArray(raw.melody) ? raw.melody : [];
  const melody = rawMelody
    .slice(0, 48)
    .map((m: Record<string, unknown>) => ({
      midi: Math.round(clamp(Number(m?.midi ?? 72), 55, 89)),
      step: Math.round(clamp(Number(m?.step ?? 0), 0, maxStep)),
      durationSteps: Math.round(clamp(Number(m?.durationSteps ?? 3), 1, 16)),
      velocity: clamp(Number(m?.velocity ?? 0.7), 0.25, 0.98),
    }))
    .sort((a, b) => a.step - b.step);

  const rawBass = Array.isArray(raw.bassPattern) ? raw.bassPattern : [];
  const bassPattern = (rawBass.length > 0 ? rawBass : [{ step: 0, offsetSemitones: 0, durationSteps: 8, velocity: 0.78 }])
    .slice(0, 12)
    .map((b: Record<string, unknown>) => ({
      step: Math.round(clamp(Number(b?.step ?? 0), 0, 15)),
      offsetSemitones: Math.round(clamp(Number(b?.offsetSemitones ?? 0), -12, 12)),
      durationSteps: Math.round(clamp(Number(b?.durationSteps ?? 4), 1, 16)),
      velocity: clamp(Number(b?.velocity ?? 0.78), 0.3, 1),
    }))
    .sort((a, b) => a.step - b.step);

  const dp = (raw.drumPattern && typeof raw.drumPattern === 'object' ? raw.drumPattern : {}) as Record<string, unknown>;
  const drumPattern = {
    kick: sanitizeSteps(dp.kick),
    snare: sanitizeSteps(dp.snare),
    hihat: sanitizeSteps(dp.hihat),
    perc: sanitizeSteps(dp.perc),
  };

  const visualTranslation = Array.isArray(raw.visualTranslation)
    ? raw.visualTranslation.slice(0, 4).map((item: Record<string, unknown>) => ({
        aspect: String(item?.aspect || 'Atmosphere').slice(0, 32),
        observation: String(item?.observation || '').slice(0, 120),
        musicalChoice: String(item?.musicalChoice || '').slice(0, 120),
      }))
    : [];

  const beatsPerBar = 4;
  const secondsPerBar = (60 / bpm) * beatsPerBar;
  const totalBars = Math.max(8, Math.round(durationSec / secondsPerBar));
  const actualDurationSec = Math.round(totalBars * secondsPerBar);
  const sections = buildSections(totalBars, moodFocus);

  return {
    title: String(raw.title || 'Untitled Study').slice(0, 64),
    genre: String(raw.genre || 'Ambient Instrumental').slice(0, 48),
    mood: String(raw.mood || 'Calm and Reflective').slice(0, 48),
    key: String(raw.key || 'A minor').slice(0, 24),
    bpm,
    timeSignature: '4/4',
    linerNotes: String(raw.linerNotes || 'A harmonic sketch inspired by the light, depth, and mood of this photograph.').slice(0, 420),
    visualTranslation,
    chordInstrument,
    leadInstrument,
    atmosphereType,
    swing: clamp(Number(raw.swing ?? 0.08), 0, 0.32),
    reverbMix: clamp(Number(raw.reverbMix ?? 0.45), 0.15, 0.78),
    brightness: clamp(Number(raw.brightness ?? 0.62), 0.25, 0.98),
    chords,
    melodyLoopBars,
    melody,
    bassPattern,
    drumPattern,
    sections,
    durationSec: actualDurationSec,
  };
}

const app = express();
app.use(express.json({ limit: '15mb' }));

app.post('/api/compose', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
      });
      return;
    }

    const { imageBase64, mimeType, moodFocus = 'auto', durationSec = 60, direction = '', previousScore } = req.body ?? {};

    if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
      res.status(400).json({ error: 'Please provide a valid photograph to compose from.' });
      return;
    }

    if (imageBase64.length > 14_000_000) {
      res.status(413).json({ error: 'Image is too large. Please upload a smaller photo (under 10 MB).' });
      return;
    }

    const safeMime = typeof mimeType === 'string' && ALLOWED_IMAGE_TYPES.has(mimeType) ? mimeType : 'image/jpeg';
    const safeMoodFocus = typeof moodFocus === 'string' && VALID_MOOD_FOCUSES.has(moodFocus) ? moodFocus : 'auto';
    const safeDuration = clamp(Number(durationSec) || 60, 25, 120);
    const safeDirection = typeof direction === 'string' ? direction.trim().slice(0, 320) : '';

    const moodHint =
      safeMoodFocus === 'auto'
        ? 'Choose the most fitting genre, instrumentation, groove, and tempo purely from what you see in the photograph.'
        : `Lean toward a ${safeMoodFocus} musical direction while staying deeply faithful to the photograph's visual mood.`;

    const refinementBlock =
      previousScore && typeof previousScore === 'object'
        ? `\n\nThe listener is refining a previous composition titled "${String(previousScore.title || '')}" (${String(previousScore.key || '')}, ${Number(previousScore.bpm || 84)} BPM, ${String(previousScore.genre || '')}). Keep its spirit where appropriate, while clearly evolving the music to honor the listener's new direction.`
        : '';

    const promptText = [
      'Study this photograph closely: its light temperature, shadows, color palette, horizon/perspective, movement, texture, time of day, weather, and emotional atmosphere.',
      'Compose an original, deeply musical, harmonious instrumental score inspired by this exact photograph. It will be performed directly by a polyphonic Web Audio synthesizer engine.',
      moodHint,
      safeDirection ? `Listener direction: "${safeDirection}"` : '',
      refinementBlock,
      '',
      'Musical quality requirements:',
      '- Use tasteful, expressive chord voicings (maj7, min9, add9, sus2, min11, 6/9) with smooth voice leading between MIDI 52 and 76.',
      '- Make the melody lyrical, memorable, and strictly consonant with the underlying chords at each step (use chord tones on strong beats, gentle passing tones in between, with rests and phrasing).',
      '- Ensure chord lengths sum neatly to 4 or 8 bars, matching melodyLoopBars.',
      '- Choose authentic instrument pairings and atmosphereType matching the scene (e.g. rain alley -> epiano + bell/flute + rain + swung lo-fi drums; alpine lake -> piano + flute/bell + wind + sparse/no drums; twilight dunes -> pad + synth/pluck + night/wind + hypnotic warm dowtempo beat; sunny vinyl cafe -> guitar/epiano + piano/pluck + vinyl + relaxed brushed groove).',
      '- Keep the drum pattern tasteful and genre-appropriate (ambient pieces can use very sparse percussion or empty arrays; lo-fi/electronic/acoustic grooves should feel musical, not crowded).',
      '- Write warm, grounded, poetic linerNotes and 4 specific visualTranslation items pointing to actual visible details in this photograph.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: imageBase64,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      system_instruction:
        'You are a world-class film composer, music theorist, and synesthetic sound designer. You translate photographs into evocative, harmonious, playable instrumental scores with impeccable voice leading and tasteful grooves.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SCORE_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The composer returned an empty score. Please try again.' });
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const start = rawText.indexOf('{');
      const end = rawText.lastIndexOf('}');
      if (start === -1 || end === -1 || end <= start) {
        res.status(502).json({ error: 'Unable to parse the generated musical score. Please try again.' });
        return;
      }
      parsed = JSON.parse(rawText.slice(start, end + 1));
    }

    const score = normalizeScore(parsed, safeDuration, safeMoodFocus);
    res.json({ score });
  } catch (err: unknown) {
    console.error('Error in /api/compose:', err);
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
    const message =
      status === 403 || status === 400
        ? 'Could not process the photo with Gemini. Please check the API key or try another photo.'
        : status === 429
          ? 'The composer is briefly busy due to rate limits. Please wait a moment and try again.'
          : 'Failed to compose music from this photograph. Please try again.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const srcAssetsPath = path.resolve(__dirname, 'src/assets');
    if (fs.existsSync(srcAssetsPath)) {
      app.use('/src/assets', express.static(srcAssetsPath));
    }
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
