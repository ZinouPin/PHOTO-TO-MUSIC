import type { MusicalScore, PhotoMetrics } from '../types/music';

interface PaletteTranslationProps {
  metrics: PhotoMetrics;
  score: MusicalScore;
}

export function PaletteTranslation({ metrics, score }: PaletteTranslationProps) {
  const tempLabel =
    metrics.warmth > 15 ? 'Warm' : metrics.warmth < -15 ? 'Cool' : 'Balanced';

  return (
    <section aria-label="Visual to musical translation" className="border-t border-hairline">
      <div className="mx-auto max-w-[1280px] px-6 py-12 md:px-10 md:py-16">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Extracted Color Palette */}
          <div className="space-y-5 lg:col-span-5">
            <div className="space-y-1.5">
              <h3 className="font-display text-2xl font-medium tracking-tight text-ink">
                Photo Palette
              </h3>
              <p className="text-sm text-ink-muted">
                Five dominant tones sampled directly from your image pixels.
              </p>
            </div>

            <div className="flex h-20 w-full overflow-hidden rounded-md border border-hairline">
              {metrics.palette.map((hex, i) => (
                <div
                  key={`${hex}-${i}`}
                  className="flex-1 flex items-end p-2"
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>

            <div className="grid grid-cols-5 gap-2 font-mono-tabular text-[11px] text-ink-muted">
              {metrics.palette.map((hex, i) => (
                <span key={`${hex}-label-${i}`} className="truncate uppercase">
                  {hex}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4 pt-4 border-t border-hairline sm:grid-cols-4">
              <div>
                <p className="text-xs text-ink-subtle">Luminance</p>
                <p className="mt-1 font-mono-tabular text-base text-ink">{metrics.brightness}%</p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Tone</p>
                <p className="mt-1 text-base text-ink">{tempLabel}</p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Saturation</p>
                <p className="mt-1 font-mono-tabular text-base text-ink">{metrics.saturation}%</p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Contrast</p>
                <p className="mt-1 font-mono-tabular text-base text-ink">{metrics.contrast}%</p>
              </div>
            </div>
          </div>

          {/* Visual -> Musical Mappings */}
          <div className="space-y-5 lg:col-span-7">
            <div className="space-y-1.5">
              <h3 className="font-display text-2xl font-medium tracking-tight text-ink">
                How Image Became Sound
              </h3>
              <p className="text-sm text-ink-muted">
                Visual qualities mapped to harmony, timbre, space, and movement.
              </p>
            </div>

            <div className="divide-y divide-hairline border-y border-hairline">
              {score.visualTranslation.map((item, idx) => (
                <div
                  key={`${item.aspect}-${idx}`}
                  className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:gap-4"
                >
                  <div className="sm:col-span-2">
                    <span className="text-sm font-semibold text-ink">{item.aspect}</span>
                  </div>
                  <div className="sm:col-span-5">
                    <p className="text-sm text-ink-muted">{item.observation}</p>
                  </div>
                  <div className="sm:col-span-5">
                    <p className="text-sm text-accent">{item.musicalChoice}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
