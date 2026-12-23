import type { SavedTrack } from '../types/music';

const LIBRARY_KEY = 'cadence_library_v1';
const MAX_ITEMS = 24;

export function loadLibrary(): SavedTrack[] {
  try {
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLibrary(items: SavedTrack[]): void {
  try {
    window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // If quota exceeded, gracefully drop oldest thumbnails and retry once
    try {
      const trimmed = items.slice(0, 12);
      window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage write errors in private browsing mode
    }
  }
}
