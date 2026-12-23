import { ArrowUpRight } from 'lucide-react';
import type { SamplePhoto } from '../types/music';

interface GallerySectionProps {
  samples: SamplePhoto[];
  activeSampleId: string | null;
  onSelectSample: (sample: SamplePhoto, autoCompose: boolean) => void;
}

export function GallerySection({ samples, activeSampleId, onSelectSample }: GallerySectionProps) {
  return (
    <section id="gallery" className="border-t border-hairline">
      <div className="mx-auto max-w-[1280px] px-6 py-16 md:px-10 md:py-20">
        <div className="flex flex-col gap-3 pb-10 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-medium tracking-tight text-ink">
              Curated Scenes
            </h2>
            <p className="max-w-[56ch] text-sm leading-relaxed text-ink-muted">
              No photo handy? Select any scene below to load it into the studio and compose an original score inspired by its light and atmosphere.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {samples.map((sample) => {
            const isSelected = activeSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample, true)}
                className={`group relative overflow-hidden rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  isSelected ? 'border-accent' : 'border-hairline hover:border-ink-subtle'
                }`}
              >
                <div className="relative aspect-[16/10] w-full bg-surface-elevated">
                  <img
                    src={sample.url}
                    alt={`${sample.title} — ${sample.location}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5">
                    <div className="space-y-1 min-w-0">
                      <p className="font-display text-xl font-medium text-ink truncate">
                        {sample.title}
                      </p>
                      <p className="text-xs text-ink/75 truncate">
                        <span>{sample.location}</span>
                        <span aria-hidden="true" className="mx-2 text-ink/40">·</span>
                        <span>{sample.moodHint}</span>
                      </p>
                    </div>
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-black/50 text-ink backdrop-blur-sm transition-colors group-hover:bg-accent group-hover:text-canvas">
                      <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
