import type { CompositionSection, MusicalScore, StemMix } from '../types/music';

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getTotalBars(score: MusicalScore): number {
  if (!score.sections || score.sections.length === 0) return 16;
  const last = score.sections[score.sections.length - 1];
  return Math.max(4, last.startBar + last.bars);
}

export function getEffectiveDuration(score: MusicalScore, bpmOverride?: number): number {
  const bpm = bpmOverride && bpmOverride > 0 ? bpmOverride : score.bpm;
  const totalBars = getTotalBars(score);
  return (totalBars * 4 * 60) / bpm;
}

export function getSectionAtBar(score: MusicalScore, bar: number): CompositionSection {
  for (const sec of score.sections) {
    if (bar >= sec.startBar && bar < sec.startBar + sec.bars) {
      return sec;
    }
  }
  return (
    score.sections[score.sections.length - 1] ?? {
      name: 'Main',
      startBar: 0,
      bars: 16,
      energy: 0.75,
      hasMelody: true,
      hasDrums: true,
      hasBass: true,
    }
  );
}

export function getChordTimeline(score: MusicalScore, totalBars: number) {
  const prog = score.chords;
  const entries: Array<{
    index: number;
    chord: MusicalScore['chords'][number];
    startBar: number;
    endBar: number;
  }> = [];

  if (!prog.length) return entries;
  let bar = 0;
  let i = 0;
  while (bar < totalBars) {
    const chord = prog[i % prog.length];
    const span = Math.max(1, chord.bars);
    entries.push({
      index: i % prog.length,
      chord,
      startBar: bar,
      endBar: Math.min(totalBars, bar + span),
    });
    bar += span;
    i += 1;
  }
  return entries;
}

export function getChordAtBar(score: MusicalScore, bar: number) {
  const prog = score.chords;
  if (!prog.length) {
    return {
      chord: { symbol: 'Cmaj7', midiNotes: [60, 64, 67, 71], bassMidi: 48, bars: 2, tension: 0.2 },
      index: 0,
      isStart: true,
      barInChord: 0,
    };
  }
  const cycleBars = prog.reduce((acc, c) => acc + Math.max(1, c.bars), 0);
  const pos = ((bar % cycleBars) + cycleBars) % cycleBars;
  let cursor = 0;
  for (let i = 0; i < prog.length; i++) {
    const span = Math.max(1, prog[i].bars);
    if (pos >= cursor && pos < cursor + span) {
      return {
        chord: prog[i],
        index: i,
        isStart: pos === cursor,
        barInChord: pos - cursor,
      };
    }
    cursor += span;
  }
  return { chord: prog[0], index: 0, isStart: true, barInChord: 0 };
}

export function createDefaultStemMix(score?: MusicalScore): StemMix {
  const isSparse =
    score &&
    score.drumPattern.kick.length === 0 &&
    score.drumPattern.snare.length === 0 &&
    score.drumPattern.hihat.length === 0;

  return {
    chords: { volume: 0.82, muted: false },
    melody: { volume: 0.78, muted: false },
    bass: { volume: 0.75, muted: false },
    rhythm: { volume: isSparse ? 0.35 : 0.72, muted: false },
    atmosphere: { volume: 0.48, muted: false },
  };
}

/**
 * Generates deterministic bar-level/sub-bar waveform envelope bars directly from the score's
 * actual sections, chord tension, melody density, and drum groove.
 */
export function buildScoreWaveform(score: MusicalScore, numBars = 128): number[] {
  const totalBars = getTotalBars(score);
  const loopSteps = Math.max(16, score.melodyLoopBars * 16);
  const out: number[] = [];

  for (let i = 0; i < numBars; i++) {
    const frac = i / Math.max(1, numBars - 1);
    const exactBar = frac * totalBars;
    const barIdx = Math.floor(exactBar);
    const stepInBar = Math.floor((exactBar - barIdx) * 16);
    const section = getSectionAtBar(score, barIdx);
    const { chord, isStart } = getChordAtBar(score, barIdx);

    let level = 0.22 + section.energy * 0.44;

    if (isStart && stepInBar <= 2) {
      level += 0.14;
    }

    if (section.hasDrums) {
      if (score.drumPattern.kick.includes(stepInBar)) level += 0.18;
      if (score.drumPattern.snare.includes(stepInBar)) level += 0.14;
      if (score.drumPattern.hihat.includes(stepInBar)) level += 0.05;
    }

    if (section.hasMelody) {
      const melodyStep = (barIdx * 16 + stepInBar) % loopSteps;
      const hasNote = score.melody.some(
        (m) => melodyStep >= m.step && melodyStep < m.step + m.durationSteps,
      );
      if (hasNote) level += 0.11;
    }

    level += chord.tension * 0.08;

    // Gentle organic edge fades so start/end visually match musical envelope
    if (frac < 0.04) level *= 0.45 + (frac / 0.04) * 0.55;
    if (frac > 0.94) level *= 0.4 + ((1 - frac) / 0.06) * 0.6;

    // Micro variance from deterministic trigonometric shaping (tied to position + pitch)
    const micro = 0.92 + 0.08 * Math.sin(i * 1.7 + (chord.bassMidi || 40));
    out.push(Math.max(0.08, Math.min(1, level * micro)));
  }

  return out;
}
