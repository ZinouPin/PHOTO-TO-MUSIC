import type { PhotoMetrics } from '../types/music';

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToSaturation(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === 0) return 0;
  return (max - min) / max;
}

function colorDistance(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function extractPhotoMetricsFromImage(img: HTMLImageElement): PhotoMetrics {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return {
      palette: ['#1e1f24', '#3d4048', '#7e6a54', '#c29252', '#e8dfd1'],
      brightness: 45,
      warmth: 12,
      saturation: 32,
      contrast: 50,
    };
  }

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  let lumSum = 0;
  let lumSqSum = 0;
  let warmthSum = 0;
  let satSum = 0;
  let pixelCount = 0;
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lumSum += lum;
    lumSqSum += lum * lum;
    warmthSum += r - b;
    satSum += rgbToSaturation(r, g, b);
    pixelCount++;

    // Coarse 32-step quantization bucket for stable dominant colors
    const qr = Math.round(r / 32) * 32;
    const qg = Math.round(g / 32) * 32;
    const qb = Math.round(b / 32) * 32;
    const key = `${qr},${qg},${qb}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const avgLum = pixelCount > 0 ? lumSum / pixelCount : 120;
  const variance = pixelCount > 0 ? Math.max(0, lumSqSum / pixelCount - avgLum * avgLum) : 0;
  const stdDev = Math.sqrt(variance);
  const avgWarmth = pixelCount > 0 ? warmthSum / pixelCount : 0;
  const avgSat = pixelCount > 0 ? satSum / pixelCount : 0.3;

  // Score buckets by frequency + slight boost for distinct hue presence
  const ranked = Array.from(buckets.values())
    .map((b) => {
      const r = b.r / b.count;
      const g = b.g / b.count;
      const bl = b.b / b.count;
      const sat = rgbToSaturation(r, g, bl);
      return {
        rgb: [r, g, bl] as [number, number, number],
        score: b.count * (0.75 + sat * 0.9),
      };
    })
    .sort((a, b) => b.score - a.score);

  const selected: [number, number, number][] = [];
  for (const candidate of ranked) {
    if (selected.length >= 5) break;
    if (selected.every((s) => colorDistance(s, candidate.rgb) > 42)) {
      selected.push(candidate.rgb);
    }
  }
  for (const candidate of ranked) {
    if (selected.length >= 5) break;
    if (selected.every((s) => colorDistance(s, candidate.rgb) > 16)) {
      selected.push(candidate.rgb);
    }
  }
  while (selected.length < 5) {
    const base = ranked[0]?.rgb ?? [40, 40, 44];
    selected.push([base[0] * 0.8 + selected.length * 18, base[1] * 0.8 + selected.length * 14, base[2] * 0.8 + selected.length * 12]);
  }

  // Sort palette softly from darkest to brightest for harmonious swatch display
  selected.sort(
    (a, b) =>
      0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2] - (0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2]),
  );

  return {
    palette: selected.map(([r, g, b]) => rgbToHex(r, g, b)),
    brightness: Math.round((avgLum / 255) * 100),
    warmth: Math.max(-100, Math.min(100, Math.round((avgWarmth / 120) * 100))),
    saturation: Math.round(avgSat * 100),
    contrast: Math.max(0, Math.min(100, Math.round((stdDev / 95) * 100))),
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load the image.'));
    img.src = src;
  });
}

export async function preparePhotoPayload(
  source: File | string,
): Promise<{
  base64: string;
  mimeType: string;
  displayUrl: string;
  thumbnailDataUrl: string;
  metrics: PhotoMetrics;
  fileName: string;
}> {
  let displayUrl: string;
  let fileName = 'photograph.jpg';

  if (typeof source === 'string') {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error('Could not read the selected sample photograph.');
    }
    const blob = await response.blob();
    displayUrl = await blobToDataUrl(blob);
    fileName = source.split('/').pop() || 'sample.jpg';
  } else {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(source.type)) {
      throw new Error('Please upload a JPG, PNG, or WebP photograph.');
    }
    if (source.size > 15 * 1024 * 1024) {
      throw new Error('Please choose a photo smaller than 15 MB.');
    }
    displayUrl = await blobToDataUrl(source);
    fileName = source.name;
  }

  const img = await loadImageElement(displayUrl);
  const metrics = extractPhotoMetricsFromImage(img);

  // Resize for fast reliable Gemini API submission (max 1024px)
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 600) * scale));

  const apiCanvas = document.createElement('canvas');
  apiCanvas.width = w;
  apiCanvas.height = h;
  const apiCtx = apiCanvas.getContext('2d');
  if (!apiCtx) {
    throw new Error('Canvas processing is unavailable in this browser.');
  }
  apiCtx.drawImage(img, 0, 0, w, h);
  const apiDataUrl = apiCanvas.toDataURL('image/jpeg', 0.84);
  const base64 = apiDataUrl.split(',')[1] || '';

  // Compact thumbnail for localStorage library persistence
  const thumbW = 192;
  const thumbH = Math.max(1, Math.round((h / w) * thumbW));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  if (thumbCtx) {
    thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
  }
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

  return {
    base64,
    mimeType: 'image/jpeg',
    displayUrl,
    thumbnailDataUrl,
    metrics,
    fileName,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(blob);
  });
}
