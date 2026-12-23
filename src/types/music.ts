export type MoodFocus = 'auto' | 'ambient' | 'cinematic' | 'lofi' | 'acoustic' | 'electronic';

export type ChordInstrument = 'epiano' | 'pad' | 'piano' | 'guitar' | 'organ';
export type LeadInstrument = 'bell' | 'piano' | 'synth' | 'flute' | 'pluck';
export type AtmosphereType = 'rain' | 'wind' | 'vinyl' | 'ocean' | 'shimmer' | 'night';

export interface ChordEvent {
  symbol: string;
  midiNotes: number[];
  bars: number;
  bassMidi: number;
  tension: number; // 0 (resolved) to 1 (tense/lifted)
}

export interface MelodyNote {
  midi: number;
  step: number; // 16th note offset within a 4-bar (64-step) or 8-bar loop
  durationSteps: number;
  velocity: number; // 0.25 to 1
}

export interface BassNote {
  step: number; // 16th note offset within one bar (0..15)
  offsetSemitones: number; // relative to chord bassMidi (0, 7, 12, etc.)
  durationSteps: number;
  velocity: number;
}

export interface DrumPattern {
  kick: number[]; // 0..15 steps
  snare: number[]; // 0..15 steps
  hihat: number[]; // 0..15 steps
  perc: number[]; // 0..15 steps (rimshot / shaker / woodblock)
}

export interface CompositionSection {
  name: string;
  startBar: number;
  bars: number;
  energy: number; // 0.2 to 1.0
  hasMelody: boolean;
  hasDrums: boolean;
  hasBass: boolean;
}

export interface VisualTranslationItem {
  aspect: string;
  observation: string;
  musicalChoice: string;
}

export interface MusicalScore {
  title: string;
  genre: string;
  mood: string;
  key: string;
  bpm: number;
  timeSignature: string;
  linerNotes: string;
  visualTranslation: VisualTranslationItem[];
  chordInstrument: ChordInstrument;
  leadInstrument: LeadInstrument;
  atmosphereType: AtmosphereType;
  swing: number; // 0 to 0.35
  reverbMix: number; // 0.15 to 0.78
  brightness: number; // 0.25 to 1.0
  chords: ChordEvent[];
  melodyLoopBars: number;
  melody: MelodyNote[];
  bassPattern: BassNote[];
  drumPattern: DrumPattern;
  sections: CompositionSection[];
  durationSec: number;
}

export interface StemMix {
  chords: { volume: number; muted: boolean };
  melody: { volume: number; muted: boolean };
  bass: { volume: number; muted: boolean };
  rhythm: { volume: number; muted: boolean };
  atmosphere: { volume: number; muted: boolean };
}

export interface PhotoMetrics {
  palette: string[]; // 5 dominant hex colors
  brightness: number; // 0..100
  warmth: number; // -100 (cool) to +100 (warm)
  saturation: number; // 0..100
  contrast: number; // 0..100
}

export interface SavedTrack {
  id: string;
  createdAt: string;
  thumbnailDataUrl: string;
  sourceName: string;
  durationSec: number;
  direction: string;
  moodFocus: MoodFocus;
  photoMetrics: PhotoMetrics;
  score: MusicalScore;
}

export interface SamplePhoto {
  id: string;
  title: string;
  location: string;
  moodHint: string;
  url: string;
  defaultDirection: string;
  aspect: 'wide' | 'standard';
}
