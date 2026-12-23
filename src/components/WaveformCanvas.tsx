import { useEffect, useMemo, useRef } from 'react';
import type { MusicalScore } from '../types/music';
import { buildScoreWaveform, formatTimecode, getTotalBars } from '../audio/musicTheory';

interface WaveformCanvasProps {
  score: MusicalScore;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  getFrequencyData: () => Uint8Array | null;
  onSeek: (targetSec: number) => void;
}

export function WaveformCanvas({
  score,
  currentTime,
  duration,
  isPlaying,
  getFrequencyData,
  onSeek,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const envelope = useMemo(() => buildScoreWaveform(score, 120), [score]);
  const totalBars = useMemo(() => getTotalBars(score), [score]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(100, Math.floor(rect.width));
      const height = Math.max(60, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
      const playX = progress * width;
      const freq = isPlaying ? getFrequencyData() : null;

      // Subtle horizontal center baseline
      ctx.strokeStyle = 'rgba(244, 243, 239, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.56);
      ctx.lineTo(width, height * 0.56);
      ctx.stroke();

      // Section divider lines
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(156, 154, 148, 0.72)';
      for (const sec of score.sections) {
        const sx = (sec.startBar / totalBars) * width;
        if (sec.startBar > 0) {
          ctx.strokeStyle = 'rgba(244, 243, 239, 0.09)';
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, height - 18);
          ctx.stroke();
        }
        ctx.fillText(sec.name, sx + 5, height - 4);
      }

      // Draw waveform bars
      const count = envelope.length;
      const step = width / count;
      const barW = Math.max(2, step * 0.58);
      const maxBarH = height - 34;
      const centerY = (height - 20) * 0.52;

      for (let i = 0; i < count; i++) {
        const x = i * step + (step - barW) * 0.5;
        let amp = envelope[i];

        if (freq && freq.length > 0) {
          const binIdx = Math.floor((i / count) * (freq.length * 0.72));
          const energyBoost = (freq[binIdx] || 0) / 255;
          const barDist = Math.abs(i / count - progress);
          const proximity = Math.max(0, 1 - barDist * 3.8);
          amp = Math.min(1, amp * (0.86 + energyBoost * 0.35 * proximity + energyBoost * 0.14));
        }

        const h = Math.max(4, amp * maxBarH);
        const top = centerY - h * 0.56;
        const isPast = x + barW * 0.5 <= playX;

        ctx.fillStyle = isPast ? '#e5a93c' : 'rgba(244, 243, 239, 0.22)';
        ctx.beginPath();
        ctx.roundRect(x, top, barW, h, 1.5);
        ctx.fill();
      }

      // Crisp playhead marker
      ctx.strokeStyle = '#f4f3ef';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height - 18);
      ctx.stroke();

      if (isPlaying) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [currentTime, duration, envelope, getFrequencyData, isPlaying, score.sections, totalBars]);

  const seekFromEvent = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <div className="space-y-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Track playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, currentTime - 5));
          }
        }}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromEvent(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) {
            seekFromEvent(e.clientX);
          }
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        className="group relative h-[124px] w-full cursor-pointer select-none rounded-md bg-canvas/50 px-1 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <canvas ref={canvasRef} className="h-full w-full block" />
      </div>
      <div className="flex items-center justify-between font-mono-tabular text-xs text-ink-muted">
        <span>{formatTimecode(currentTime)}</span>
        <span>{formatTimecode(duration)}</span>
      </div>
    </div>
  );
}
