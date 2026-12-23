import { Download, Play, Trash2 } from 'lucide-react';
import type { SavedTrack } from '../types/music';
import { formatTimecode } from '../audio/musicTheory';

interface LibrarySectionProps {
  items: SavedTrack[];
  activeTrackId: string | null;
  onSelectTrack: (track: SavedTrack, autoPlay: boolean) => void;
  onDownloadTrack: (track: SavedTrack) => void;
  onDeleteTrack: (trackId: string) => void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function LibrarySection({
  items,
  activeTrackId,
  onSelectTrack,
  onDownloadTrack,
  onDeleteTrack,
}: LibrarySectionProps) {
  return (
    <section id="library" className="border-t border-hairline">
      <div className="mx-auto max-w-[1280px] px-6 py-16 md:px-10 md:py-20">
        <div className="flex items-end justify-between gap-4 pb-8">
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-medium tracking-tight text-ink">
              Saved Compositions
            </h2>
            <p className="text-sm text-ink-muted">
              Tracks you compose are stored privately in this browser so you can replay or export them anytime.
            </p>
          </div>
          {items.length > 0 && (
            <span className="font-mono-tabular text-xs text-ink-subtle shrink-0">
              {items.length} {items.length === 1 ? 'track' : 'tracks'}
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-hairline px-6 py-12 text-center">
            <p className="font-display text-xl text-ink">Your archive is empty</p>
            <p className="mt-2 text-sm text-ink-muted">
              Upload a photograph or pick a curated scene above to compose your first piece.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hairline border-y border-hairline">
            {items.map((track) => {
              const isActive = track.id === activeTrackId;
              return (
                <div
                  key={track.id}
                  className={`flex flex-col gap-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                    isActive ? 'bg-accent-soft/40 -mx-3 px-3 rounded-md' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTrack(track, true)}
                    className="flex items-center gap-4 text-left min-w-0 flex-1 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <div className="h-12 w-16 shrink-0 overflow-hidden rounded bg-surface-elevated">
                      <img
                        src={track.thumbnailDataUrl}
                        alt={track.score.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`font-display text-lg font-medium truncate transition-colors ${
                          isActive ? 'text-accent' : 'text-ink group-hover:text-accent'
                        }`}
                      >
                        {track.score.title}
                      </p>
                      <p className="text-xs text-ink-muted truncate font-mono-tabular">
                        <span className="font-sans">{track.score.key}</span>
                        <span aria-hidden="true" className="mx-1.5 text-ink-subtle">·</span>
                        <span>{track.score.bpm} BPM</span>
                        <span aria-hidden="true" className="mx-1.5 text-ink-subtle">·</span>
                        <span>{formatTimecode(track.durationSec)}</span>
                        <span aria-hidden="true" className="mx-1.5 text-ink-subtle">·</span>
                        <span className="font-sans">{track.score.genre}</span>
                        {formatDate(track.createdAt) && (
                          <>
                            <span aria-hidden="true" className="mx-1.5 text-ink-subtle">·</span>
                            <span className="font-sans">{formatDate(track.createdAt)}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectTrack(track, true)}
                      aria-label={`Play ${track.score.title}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline text-ink hover:border-accent hover:text-accent transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadTrack(track)}
                      aria-label={`Download ${track.score.title} as WAV`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline text-ink-muted hover:border-ink-subtle hover:text-ink transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(track.id)}
                      aria-label={`Delete ${track.score.title}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline text-ink-muted hover:border-red-500/60 hover:text-red-400 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
