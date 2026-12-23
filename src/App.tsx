import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Music, Upload } from 'lucide-react';
import type {
  MoodFocus,
  MusicalScore,
  PhotoMetrics,
  SamplePhoto,
  SavedTrack,
  StemMix,
} from './types/music';
import { SAMPLE_PHOTOS } from './data/samples';
import { preparePhotoPayload } from './utils/imageUtils';
import { loadLibrary, saveLibrary } from './utils/storage';
import { createDefaultStemMix, getEffectiveDuration } from './audio/musicTheory';
import { CadenceSynthEngine, exportTrackToWav } from './audio/synthEngine';
import { TopBar } from './components/TopBar';
import { PlayerDeck } from './components/PlayerDeck';
import { PaletteTranslation } from './components/PaletteTranslation';
import { GallerySection } from './components/GallerySection';
import { LibrarySection } from './components/LibrarySection';

const MOOD_OPTIONS: Array<{ id: MoodFocus; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'ambient', label: 'Ambient' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'electronic', label: 'Electronic' },
];

const DURATION_OPTIONS = [
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 90, label: '90s' },
];

interface PreparedPhoto {
  base64: string;
  mimeType: string;
  displayUrl: string;
  thumbnailDataUrl: string;
  metrics: PhotoMetrics;
  fileName: string;
}

function triggerBlobDownload(blob: Blob, title: string) {
  const safeName = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'cadence-track';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<CadenceSynthEngine | null>(null);

  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(SAMPLE_PHOTOS[0].id);
  const [isDragging, setIsDragging] = useState(false);

  const [moodFocus, setMoodFocus] = useState<MoodFocus>('auto');
  const [targetDuration, setTargetDuration] = useState<number>(60);
  const [direction, setDirection] = useState('');

  const [isComposing, setIsComposing] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);

  const [library, setLibrary] = useState<SavedTrack[]>(() => loadLibrary());
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [activeScore, setActiveScore] = useState<MusicalScore | null>(null);
  const [activeMetrics, setActiveMetrics] = useState<PhotoMetrics | null>(null);
  const [activePhotoUrl, setActivePhotoUrl] = useState<string>('');

  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(60);
  const [currentChordIndex, setCurrentChordIndex] = useState(0);
  const [currentSectionName, setCurrentSectionName] = useState('Intro');
  const [bpm, setBpm] = useState(84);
  const [loop, setLoop] = useState(true);
  const [masterVolume, setMasterVolume] = useState(0.85);
  const [stems, setStems] = useState<StemMix>(() => createDefaultStemMix());

  // Initialize synthesis engine once
  useEffect(() => {
    const engine = new CadenceSynthEngine();
    engine.setOnTick((snap) => {
      setIsPlaying(snap.isPlaying);
      setCurrentTime(snap.currentTime);
      setDuration(snap.duration);
      setCurrentChordIndex(snap.currentChordIndex);
      setCurrentSectionName(snap.currentSectionName);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Load initial curated photo preview so the canvas starts visually rich
  useEffect(() => {
    let cancelled = false;
    preparePhotoPayload(SAMPLE_PHOTOS[0].url)
      .then((prepared) => {
        if (!cancelled) {
          setPhoto(prepared);
        }
      })
      .catch(() => {
        // Non-fatal; user can still upload any photo
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const getFrequencyData = useCallback(() => {
    return engineRef.current?.getFrequencyData() ?? null;
  }, []);

  const openFilePicker = () => {
    const studioEl = document.getElementById('studio');
    if (studioEl) {
      studioEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    fileInputRef.current?.click();
  };

  const handleLoadPhotoFile = async (file: File) => {
    setComposeError(null);
    try {
      const prepared = await preparePhotoPayload(file);
      setPhoto(prepared);
      setActiveSampleId(null);
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : 'Unable to load that photograph.');
    }
  };

  const composeFromPrepared = useCallback(
    async (
      targetPhoto: PreparedPhoto,
      opts: {
        mood: MoodFocus;
        seconds: number;
        customDirection: string;
        previousScore?: MusicalScore;
      },
    ) => {
      setIsComposing(true);
      setComposeError(null);

      try {
        const res = await fetch('/api/compose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: targetPhoto.base64,
            mimeType: targetPhoto.mimeType,
            moodFocus: opts.mood,
            durationSec: opts.seconds,
            direction: opts.customDirection,
            previousScore: opts.previousScore
              ? {
                  title: opts.previousScore.title,
                  key: opts.previousScore.key,
                  bpm: opts.previousScore.bpm,
                  genre: opts.previousScore.genre,
                }
              : undefined,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          score?: MusicalScore;
          error?: string;
        };

        if (!res.ok || !payload.score) {
          throw new Error(payload.error || 'Could not compose music from this photograph.');
        }

        const score = payload.score;
        const freshStems = createDefaultStemMix(score);
        const effDuration = getEffectiveDuration(score, score.bpm);
        const id = `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const saved: SavedTrack = {
          id,
          createdAt: new Date().toISOString(),
          thumbnailDataUrl: targetPhoto.thumbnailDataUrl,
          sourceName: targetPhoto.fileName,
          durationSec: Math.round(effDuration),
          direction: opts.customDirection,
          moodFocus: opts.mood,
          photoMetrics: targetPhoto.metrics,
          score,
        };

        setActiveTrackId(id);
        setActiveScore(score);
        setActiveMetrics(targetPhoto.metrics);
        setActivePhotoUrl(targetPhoto.displayUrl);
        setStems(freshStems);
        setBpm(score.bpm);
        setDuration(effDuration);
        setCurrentTime(0);
        setCurrentChordIndex(0);
        setCurrentSectionName(score.sections[0]?.name || 'Intro');

        setLibrary((prev) => {
          const updated = [saved, ...prev];
          saveLibrary(updated);
          return updated;
        });

        window.requestAnimationFrame(() => {
          document.getElementById('player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });

        if (engineRef.current) {
          await engineRef.current.play(score, freshStems, score.bpm, loop, 0);
        }
      } catch (err) {
        setComposeError(err instanceof Error ? err.message : 'Something went wrong while composing.');
      } finally {
        setIsComposing(false);
      }
    },
    [loop],
  );

  const handleComposeClick = async () => {
    if (!photo || isComposing) return;
    await composeFromPrepared(photo, {
      mood: moodFocus,
      seconds: targetDuration,
      customDirection: direction.trim(),
    });
  };

  const handleSelectSample = async (sample: SamplePhoto, autoCompose: boolean) => {
    setComposeError(null);
    setActiveSampleId(sample.id);
    setDirection(sample.defaultDirection);
    try {
      const prepared = await preparePhotoPayload(sample.url);
      setPhoto(prepared);
      if (autoCompose && !isComposing) {
        await composeFromPrepared(prepared, {
          mood: moodFocus,
          seconds: targetDuration,
          customDirection: sample.defaultDirection,
        });
      }
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : 'Failed to load sample photograph.');
    }
  };

  const handleTogglePlay = async () => {
    const engine = engineRef.current;
    if (!engine || !activeScore) return;
    if (isPlaying) {
      engine.pause();
    } else {
      await engine.play(activeScore, stems, bpm, loop, currentTime);
    }
  };

  const handleRestart = async () => {
    const engine = engineRef.current;
    if (!engine || !activeScore) return;
    await engine.play(activeScore, stems, bpm, loop, 0);
  };

  const handleSeek = (targetSec: number) => {
    setCurrentTime(targetSec);
    engineRef.current?.seek(targetSec);
  };

  const handleToggleLoop = () => {
    setLoop((prev) => {
      const next = !prev;
      engineRef.current?.setLoop(next);
      return next;
    });
  };

  const handleBpmChange = (nextBpm: number) => {
    setBpm(nextBpm);
    if (activeScore) {
      setDuration(getEffectiveDuration(activeScore, nextBpm));
    }
    engineRef.current?.updateBpm(nextBpm);
  };

  const handleMasterVolumeChange = (vol: number) => {
    setMasterVolume(vol);
    engineRef.current?.updateMasterVolume(vol);
  };

  const handleStemChange = (key: keyof StemMix, next: { volume: number; muted: boolean }) => {
    setStems((prev) => {
      const updated = { ...prev, [key]: next };
      engineRef.current?.updateStems(updated);
      return updated;
    });
  };

  const handleDownloadWav = async () => {
    if (!activeScore || isExporting) return;
    setIsExporting(true);
    setComposeError(null);
    try {
      const blob = await exportTrackToWav(activeScore, stems, bpm);
      triggerBlobDownload(blob, activeScore.title);
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : 'Unable to export WAV audio.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleRefine = async (refinementPrompt: string) => {
    if (!photo || !activeScore || isComposing) return;
    await composeFromPrepared(photo, {
      mood: moodFocus,
      seconds: targetDuration,
      customDirection: refinementPrompt,
      previousScore: activeScore,
    });
  };

  const handleSelectLibraryTrack = async (track: SavedTrack, autoPlay: boolean) => {
    const freshStems = createDefaultStemMix(track.score);
    const effDuration = getEffectiveDuration(track.score, track.score.bpm);

    setActiveTrackId(track.id);
    setActiveScore(track.score);
    setActiveMetrics(track.photoMetrics);
    setActivePhotoUrl(track.thumbnailDataUrl);
    setStems(freshStems);
    setBpm(track.score.bpm);
    setDuration(effDuration);
    setCurrentTime(0);
    setCurrentChordIndex(0);
    setCurrentSectionName(track.score.sections[0]?.name || 'Intro');

    window.requestAnimationFrame(() => {
      document.getElementById('player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    if (autoPlay && engineRef.current) {
      await engineRef.current.play(track.score, freshStems, track.score.bpm, loop, 0);
    }
  };

  const handleDownloadLibraryTrack = async (track: SavedTrack) => {
    setIsExporting(true);
    try {
      const blob = await exportTrackToWav(track.score, createDefaultStemMix(track.score), track.score.bpm);
      triggerBlobDownload(blob, track.score.title);
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : 'Unable to export WAV audio.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteLibraryTrack = (trackId: string) => {
    setLibrary((prev) => {
      const updated = prev.filter((item) => item.id !== trackId);
      saveLibrary(updated);
      return updated;
    });
    if (activeTrackId === trackId) {
      engineRef.current?.stop(0);
      setActiveTrackId(null);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <TopBar onUploadClick={openFilePicker} />

      <main className="flex-1">
        {/* Studio Hero & Photo Upload Stage */}
        <section id="studio" className="mx-auto max-w-[1280px] px-6 py-10 md:px-10 md:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch lg:gap-12">
            {/* Left Column: Photograph Canvas */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleLoadPhotoFile(file);
                  }
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) {
                    void handleLoadPhotoFile(file);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                aria-label="Upload or drop a photograph"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`group relative flex-1 min-h-[300px] sm:min-h-[380px] overflow-hidden rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  isDragging
                    ? 'border-accent bg-accent-soft/40'
                    : 'border-hairline bg-surface hover:border-ink-subtle'
                }`}
              >
                {photo ? (
                  <>
                    <img
                      src={photo.displayUrl}
                      alt={photo.fileName}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-90 transition-opacity group-hover:opacity-100" />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 p-4">
                      <p className="text-xs text-ink/90 truncate">
                        {activeSampleId
                          ? SAMPLE_PHOTOS.find((s) => s.id === activeSampleId)?.title || photo.fileName
                          : photo.fileName}
                      </p>
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-black/60 px-3 py-1.5 text-xs font-medium text-ink backdrop-blur-sm transition-colors group-hover:bg-accent group-hover:text-canvas whitespace-nowrap shrink-0">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Replace Photo</span>
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                    <ImagePlus className="h-8 w-8 text-ink-subtle" />
                    <p className="text-sm font-medium text-ink">Drop a photograph here</p>
                    <p className="text-xs text-ink-muted">JPG, PNG, or WebP · Click to browse</p>
                  </div>
                )}

                {isComposing && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-canvas/75 backdrop-blur-sm">
                    <Loader2 className="h-7 w-7 animate-spin text-accent" />
                    <p className="font-display text-xl text-ink">Composing your score</p>
                    <p className="text-xs text-ink-muted">Reading light, color, and atmosphere</p>
                  </div>
                )}
              </div>

              {/* Extracted mini swatch strip right under the photograph */}
              {photo && (
                <div className="flex items-center gap-3">
                  <div className="flex h-2.5 flex-1 overflow-hidden rounded-sm border border-hairline">
                    {photo.metrics.palette.map((hex, i) => (
                      <div key={`${hex}-${i}`} className="flex-1" style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <span className="font-mono-tabular text-[11px] text-ink-subtle whitespace-nowrap shrink-0">
                    {photo.metrics.warmth > 15
                      ? 'Warm palette'
                      : photo.metrics.warmth < -15
                        ? 'Cool palette'
                        : 'Balanced palette'}
                  </span>
                </div>
              )}

              {/* Compact sample switcher strip */}
              <div className="grid grid-cols-4 gap-2.5">
                {SAMPLE_PHOTOS.map((sample) => {
                  const selected = activeSampleId === sample.id;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => void handleSelectSample(sample, false)}
                      aria-label={`Select sample photo: ${sample.title}`}
                      className={`relative aspect-[16/10] overflow-hidden rounded border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        selected ? 'border-accent' : 'border-hairline opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={sample.url}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Composition Console */}
            <div className="flex flex-col justify-between gap-8 lg:col-span-5">
              <div className="space-y-4">
                <h1 className="font-display text-4xl font-medium leading-[1.08] tracking-tight text-ink sm:text-5xl text-balance">
                  Turn a photograph into music
                </h1>
                <p className="max-w-[44ch] text-base leading-relaxed text-ink-muted">
                  Upload any image and hear its light, palette, and stillness interpreted into an original chord progression, melody, rhythm, and exportable stereo WAV track.
                </p>
              </div>

              <div className="space-y-6 border-t border-hairline pt-6">
                {/* Style Focus Selector */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-medium text-ink-muted">Musical style</span>
                  <div className="grid grid-cols-3 gap-1.5 rounded-md bg-surface p-1 border border-hairline">
                    {MOOD_OPTIONS.map((opt) => {
                      const active = moodFocus === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMoodFocus(opt.id)}
                          aria-pressed={active}
                          className={`rounded px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                            active
                              ? 'bg-surface-elevated text-accent border border-hairline'
                              : 'text-ink-muted hover:text-ink border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Duration Selector */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-medium text-ink-muted">Track length</span>
                  <div className="grid grid-cols-3 gap-1.5 rounded-md bg-surface p-1 border border-hairline">
                    {DURATION_OPTIONS.map((opt) => {
                      const active = targetDuration === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setTargetDuration(opt.value)}
                          aria-pressed={active}
                          className={`rounded px-3 py-2 text-xs font-medium font-mono-tabular transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                            active
                              ? 'bg-surface-elevated text-accent border border-hairline'
                              : 'text-ink-muted hover:text-ink border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Direction Prompt */}
                <div className="space-y-2">
                  <label htmlFor="direction-input" className="block text-xs font-medium text-ink-muted">
                    Direction <span className="text-ink-subtle">(optional)</span>
                  </label>
                  <input
                    id="direction-input"
                    type="text"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                    placeholder="Example: Solo felt piano with gentle rain and slow tempo"
                    className="h-11 w-full rounded-md border border-hairline bg-surface px-4 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                {composeError && (
                  <p role="alert" className="rounded-md border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs leading-relaxed text-red-200">
                    {composeError}
                  </p>
                )}

                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleComposeClick()}
                    disabled={!photo || isComposing}
                    className="inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-md bg-accent px-6 text-sm font-semibold text-canvas transition-colors hover:bg-accent-hover disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {isComposing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Composing Music...</span>
                      </>
                    ) : (
                      <>
                        <Music className="h-4 w-4" />
                        <span>Compose Music</span>
                      </>
                    )}
                  </button>
                  <p className="text-center text-xs text-ink-subtle">
                    Synthesized live in your browser with downloadable 44.1 kHz stereo WAV.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Active Player & Stem Console */}
        {activeScore && (
          <>
            <PlayerDeck
              score={activeScore}
              photoUrl={activePhotoUrl}
              isPlaying={isPlaying}
              isExporting={isExporting}
              isComposing={isComposing}
              currentTime={currentTime}
              duration={duration}
              currentChordIndex={currentChordIndex}
              currentSectionName={currentSectionName}
              bpm={bpm}
              loop={loop}
              masterVolume={masterVolume}
              stems={stems}
              onTogglePlay={() => void handleTogglePlay()}
              onRestart={() => void handleRestart()}
              onSeek={handleSeek}
              onToggleLoop={handleToggleLoop}
              onBpmChange={handleBpmChange}
              onMasterVolumeChange={handleMasterVolumeChange}
              onStemChange={handleStemChange}
              onDownloadWav={() => void handleDownloadWav()}
              onRefine={(prompt) => void handleRefine(prompt)}
              getFrequencyData={getFrequencyData}
            />

            {activeMetrics && <PaletteTranslation metrics={activeMetrics} score={activeScore} />}
          </>
        )}

        {/* Curated Scenes Gallery */}
        <GallerySection
          samples={SAMPLE_PHOTOS}
          activeSampleId={activeSampleId}
          onSelectSample={(sample, autoCompose) => void handleSelectSample(sample, autoCompose)}
        />

        {/* Local Saved Library */}
        <LibrarySection
          items={library}
          activeTrackId={activeTrackId}
          onSelectTrack={(track, autoPlay) => void handleSelectLibraryTrack(track, autoPlay)}
          onDownloadTrack={(track) => void handleDownloadLibraryTrack(track)}
          onDeleteTrack={handleDeleteLibraryTrack}
        />

        {/* Concise How It Works / About */}
        <section id="about" className="border-t border-hairline">
          <div className="mx-auto max-w-[1280px] px-6 py-16 md:px-10 md:py-20">
            <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
              <div className="space-y-2">
                <p className="font-mono-tabular text-xs text-accent">01</p>
                <h3 className="font-display text-xl font-medium text-ink">Visual Reading</h3>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Your photograph is studied for color temperature, contrast, depth, weather, and mood, while five dominant hex tones are sampled locally from the pixels.
                </p>
              </div>
              <div className="space-y-2">
                <p className="font-mono-tabular text-xs text-accent">02</p>
                <h3 className="font-display text-xl font-medium text-ink">Musical Scoring</h3>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Those visual cues become a complete playable score: key, tempo, voice-led chords, melodic motif, bassline, percussion groove, and scene atmosphere.
                </p>
              </div>
              <div className="space-y-2">
                <p className="font-mono-tabular text-xs text-accent">03</p>
                <h3 className="font-display text-xl font-medium text-ink">Live Synthesis</h3>
                <p className="text-sm leading-relaxed text-ink-muted">
                  Five independent instrument stems perform the score directly through Web Audio with convolution reverb, stereo delay, live tempo control, and offline WAV export.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-6 py-8 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between md:px-10">
          <span className="font-display text-sm text-ink">Cadence</span>
          <span>Photo-to-music studio · Local compositions stay in your browser</span>
        </div>
      </footer>
    </div>
  );
}
