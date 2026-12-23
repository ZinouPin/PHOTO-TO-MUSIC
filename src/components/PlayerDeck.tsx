import { useState } from 'react';
import { Download, Loader2, Pause, Play, Repeat, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { MusicalScore, StemMix } from '../types/music';
import { formatTimecode } from '../audio/musicTheory';
import { WaveformCanvas } from './WaveformCanvas';

interface PlayerDeckProps {
  score: MusicalScore;
  photoUrl: string;
  isPlaying: boolean;
  isExporting: boolean;
  isComposing: boolean;
  currentTime: number;
  duration: number;
  currentChordIndex: number;
  currentSectionName: string;
  bpm: number;
  loop: boolean;
  masterVolume: number;
  stems: StemMix;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (targetSec: number) => void;
  onToggleLoop: () => void;
  onBpmChange: (bpm: number) => void;
  onMasterVolumeChange: (vol: number) => void;
  onStemChange: (key: keyof StemMix, next: { volume: number; muted: boolean }) => void;
  onDownloadWav: () => void;
  onRefine: (refinementPrompt: string) => void;
  getFrequencyData: () => Uint8Array | null;
}

const STEM_LABELS: Array<{ key: keyof StemMix; label: string; detail: string }> = [
  { key: 'chords', label: 'Harmony', detail: 'Chords & voicings' },
  { key: 'melody', label: 'Melody', detail: 'Lead motif' },
  { key: 'bass', label: 'Bass', detail: 'Low foundation' },
  { key: 'rhythm', label: 'Rhythm', detail: 'Percussion & groove' },
  { key: 'atmosphere', label: 'Atmosphere', detail: 'Ambient scene texture' },
];

const INSTRUMENT_NAMES: Record<string, string> = {
  epiano: 'Electric Piano',
  pad: 'Warm Analog Pad',
  piano: 'Felt Piano',
  guitar: 'Nylon Guitar',
  organ: 'Drawbar Organ',
  bell: 'Celesta Bell',
  synth: 'Analog Lead',
  flute: 'Breathy Flute',
  pluck: 'Kalimba Pluck',
  rain: 'Soft Rain',
  wind: 'Distant Wind',
  vinyl: 'Vinyl Room Tone',
  ocean: 'Tidal Wash',
  shimmer: 'Harmonic Air',
  night: 'Night Ambience',
};

export function PlayerDeck({
  score,
  photoUrl,
  isPlaying,
  isExporting,
  isComposing,
  currentTime,
  duration,
  currentChordIndex,
  currentSectionName,
  bpm,
  loop,
  masterVolume,
  stems,
  onTogglePlay,
  onRestart,
  onSeek,
  onToggleLoop,
  onBpmChange,
  onMasterVolumeChange,
  onStemChange,
  onDownloadWav,
  onRefine,
  getFrequencyData,
}: PlayerDeckProps) {
  const [refineText, setRefineText] = useState('');

  const handleRefineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = refineText.trim();
    if (!cleaned || isComposing) return;
    onRefine(cleaned);
    setRefineText('');
  };

  return (
    <section
      id="player"
      aria-label="Active composition player"
      className="border-t border-hairline bg-surface/60"
    >
      <div className="mx-auto max-w-[1280px] px-6 py-12 md:px-10 md:py-16">
        {/* Track Header */}
        <div className="flex flex-col gap-6 pb-8 border-b border-hairline lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-start gap-5">
            {photoUrl && (
              <div className="hidden sm:block h-20 w-28 shrink-0 overflow-hidden rounded-md bg-surface-elevated">
                <img
                  src={photoUrl}
                  alt={score.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="space-y-2 min-w-0">
              <p className="text-xs text-ink-muted">
                <span>Now Playing</span>
                <span aria-hidden="true" className="mx-2 text-ink-subtle">·</span>
                <span>{currentSectionName}</span>
                <span aria-hidden="true" className="mx-2 text-ink-subtle">·</span>
                <span>{score.genre}</span>
              </p>
              <h2 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl text-balance">
                {score.title}
              </h2>
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted font-mono-tabular">
                <span className="font-sans text-ink">{score.key}</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>{bpm} BPM</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>{score.timeSignature}</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span>{formatTimecode(duration)}</span>
                <span aria-hidden="true" className="text-ink-subtle">·</span>
                <span className="font-sans">{score.mood}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onDownloadWav}
              disabled={isExporting}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-hairline bg-surface-elevated px-4 text-xs font-medium text-ink transition-colors hover:border-ink-subtle disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Rendering WAV...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 text-accent" />
                  <span>Download WAV</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Waveform & Transport */}
        <div className="py-8 border-b border-hairline space-y-6">
          <WaveformCanvas
            score={score}
            currentTime={currentTime}
            duration={duration}
            isPlaying={isPlaying}
            getFrequencyData={getFrequencyData}
            onSeek={onSeek}
          />

          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause composition' : 'Play composition'}
                className="inline-flex h-11 items-center gap-2.5 rounded-md bg-accent px-5 text-sm font-semibold text-canvas transition-colors hover:bg-accent-hover cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onRestart}
                aria-label="Restart from beginning"
                className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-hairline text-ink-muted transition-colors hover:border-ink-subtle hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onToggleLoop}
                aria-pressed={loop}
                aria-label="Toggle loop playback"
                className={`inline-flex h-11 items-center gap-1.5 rounded-md border px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  loop
                    ? 'border-accent/60 bg-accent-soft text-accent'
                    : 'border-hairline text-ink-muted hover:border-ink-subtle hover:text-ink'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Loop</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-3 text-xs text-ink-muted">
                <span className="whitespace-nowrap">Tempo</span>
                <input
                  type="range"
                  min={58}
                  max={152}
                  value={bpm}
                  onChange={(e) => onBpmChange(Number(e.target.value))}
                  className="studio-fader w-24"
                  aria-label="Tempo in beats per minute"
                />
                <span className="font-mono-tabular w-14 text-right text-ink">{bpm} BPM</span>
              </label>

              <label className="flex items-center gap-3 text-xs text-ink-muted">
                <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={masterVolume}
                  onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
                  className="studio-fader w-24"
                  aria-label="Master volume"
                />
                <span className="font-mono-tabular w-9 text-right text-ink">
                  {Math.round(masterVolume * 100)}%
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Lower Split: Liner Notes + Chord Progression | Stem Mixer */}
        <div className="grid grid-cols-1 gap-12 pt-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-ink">Liner Notes</h3>
              <p className="max-w-[65ch] text-base leading-relaxed text-ink-muted">
                {score.linerNotes}
              </p>
              <p className="pt-1 text-xs text-ink-subtle">
                <span>{INSTRUMENT_NAMES[score.chordInstrument] || score.chordInstrument}</span>
                <span aria-hidden="true" className="mx-2">·</span>
                <span>{INSTRUMENT_NAMES[score.leadInstrument] || score.leadInstrument}</span>
                <span aria-hidden="true" className="mx-2">·</span>
                <span>{INSTRUMENT_NAMES[score.atmosphereType] || score.atmosphereType}</span>
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-ink">Chord Progression</h3>
              <div className="grid grid-cols-2 gap-px bg-hairline border border-hairline rounded-md overflow-hidden sm:grid-cols-4">
                {score.chords.map((chord, idx) => {
                  const active = idx === currentChordIndex;
                  return (
                    <div
                      key={`${chord.symbol}-${idx}`}
                      className={`px-4 py-3.5 transition-colors ${
                        active ? 'bg-accent-soft' : 'bg-surface'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`font-display text-lg font-medium ${
                            active ? 'text-accent' : 'text-ink'
                          }`}
                        >
                          {chord.symbol}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-ink-subtle">
                          {chord.bars}b
                        </span>
                      </div>
                      <p className="mt-1 font-mono-tabular text-[11px] text-ink-muted">
                        {chord.midiNotes.length} voices
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleRefineSubmit} className="space-y-2.5 pt-2">
              <label htmlFor="refine-input" className="block text-sm font-semibold text-ink">
                Refine this arrangement
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="refine-input"
                  type="text"
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  placeholder="Example: Make it slower, warmer piano, remove the drums"
                  className="h-11 flex-1 rounded-md border border-hairline bg-canvas px-4 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isComposing || !refineText.trim()}
                  className="inline-flex h-11 items-center justify-center rounded-md border border-hairline bg-surface-elevated px-5 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {isComposing ? 'Re-scoring...' : 'Re-compose'}
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <h3 className="text-sm font-semibold text-ink">Stem Mixer</h3>
            <div className="divide-y divide-hairline border-y border-hairline">
              {STEM_LABELS.map(({ key, label, detail }) => {
                const stem = stems[key];
                return (
                  <div key={key} className="flex items-center gap-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => onStemChange(key, { ...stem, muted: !stem.muted })}
                      aria-label={stem.muted ? `Unmute ${label}` : `Mute ${label}`}
                      aria-pressed={stem.muted}
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        stem.muted
                          ? 'border-hairline text-ink-subtle bg-canvas'
                          : 'border-hairline text-ink hover:border-accent/60 hover:text-accent'
                      }`}
                    >
                      {stem.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>

                    <div className="w-28 shrink-0 min-w-0">
                      <p className={`text-sm font-medium truncate ${stem.muted ? 'text-ink-subtle' : 'text-ink'}`}>
                        {label}
                      </p>
                      <p className="text-xs text-ink-subtle truncate">{detail}</p>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      disabled={stem.muted}
                      value={stem.volume}
                      onChange={(e) =>
                        onStemChange(key, { volume: Number(e.target.value), muted: false })
                      }
                      aria-label={`${label} volume`}
                      className="studio-fader flex-1 min-w-0"
                    />

                    <span className="w-9 shrink-0 text-right font-mono-tabular text-xs text-ink-muted">
                      {stem.muted ? 'Off' : `${Math.round(stem.volume * 100)}%`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
