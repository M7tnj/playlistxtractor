/**
 * Canvas image preprocessing (spec 2.4): upscaling, grayscale, contrast
 * stretch, Otsu binarization and rotation-based deskew estimation.
 * Runs entirely in the browser; only used when a pass has low confidence.
 */

export interface PreprocessResult {
  canvas: HTMLCanvasElement;
  applied: string[];
}

export function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

/**
 * Build the OCR canvas. Text readability depends on absolute pixel size, not
 * on how many megapixels the photo has, so we scale towards a short-side
 * target (small photos are upscaled, tall phone screenshots get a gentle
 * boost) and only mild-downscale genuinely huge images under the long-side
 * cap. Empirically (see docs): a 1080x2408 music-app screenshot at ~1.25x
 * reads 25/27 ground-truth tokens vs 0 at the old broken scaling.
 */
export function toCanvas(img: HTMLImageElement, maxSide = 1600): HTMLCanvasElement {
  void maxSide; // kept for API compatibility; the cap below governs size
  const SHORT_TARGET = 1350;
  const LONG_CAP = 3100;
  const MAX_UP = 1.6;
  const maxDim = Math.max(img.width, img.height);
  const shortSide = Math.min(img.width, img.height);
  let scale = Math.min(MAX_UP, Math.max(1, SHORT_TARGET / shortSide));
  if (maxDim * scale > LONG_CAP) scale = LONG_CAP / maxDim;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  return c;
}

export function grayscale(c: HTMLCanvasElement): void {
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const data = g.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  g.putImageData(data, 0, 0);
}

/** Min-max contrast stretch. */
export function contrastStretch(c: HTMLCanvasElement): void {
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const data = g.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const v = px[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (max - min < 10) return;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = ((v - min) * 255) / (max - min);
  for (let i = 0; i < px.length; i += 4) {
    px[i] = px[i + 1] = px[i + 2] = lut[px[i]];
  }
  g.putImageData(data, 0, 0);
}

/** Otsu threshold — small histogram, fast. */
export function otsuBinarize(c: HTMLCanvasElement): void {
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const data = g.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < px.length; i += 4) hist[px[i]]++;
  const total = px.length / 4;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  for (let i = 0; i < px.length; i += 4) {
    const v = px[i] > threshold ? 255 : 0;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  g.putImageData(data, 0, 0);
}

/** Estimate skew by maximizing horizontal-projection variance across angles. */
export function estimateSkew(c: HTMLCanvasElement): number {
  const small = document.createElement('canvas');
  const s = 0.25;
  small.width = Math.max(1, Math.round(c.width * s));
  small.height = Math.max(1, Math.round(c.height * s));
  const sg = small.getContext('2d') as CanvasRenderingContext2D;
  sg.drawImage(c, 0, 0, small.width, small.height);
  grayscale(small);

  let bestAngle = 0;
  let bestVar = -1;
  for (let deg = -6; deg <= 6; deg += 0.5) {
    const rotated = document.createElement('canvas');
    rotated.width = small.width;
    rotated.height = small.height;
    const rg = rotated.getContext('2d') as CanvasRenderingContext2D;
    rg.translate(small.width / 2, small.height / 2);
    rg.rotate((deg * Math.PI) / 180);
    rg.drawImage(small, -small.width / 2, -small.height / 2);
    const d = rg.getImageData(0, 0, rotated.width, rotated.height).data;
    const rowSums = new Array<number>(rotated.height).fill(0);
    for (let y = 0; y < rotated.height; y++) {
      let sum = 0;
      for (let x = 0; x < rotated.width; x += 2) {
        const v = d[(y * rotated.width + x) * 4];
        if (v < 128) sum += 1; // dark pixels
      }
      rowSums[y] = sum;
    }
    const mean = rowSums.reduce((a, b) => a + b, 0) / rowSums.length;
    const variance = rowSums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / rowSums.length;
    if (variance > bestVar) {
      bestVar = variance;
      bestAngle = deg;
    }
  }
  return bestAngle;
}

export function rotateCanvas(src: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const g = out.getContext('2d') as CanvasRenderingContext2D;
  g.translate(src.width / 2, src.height / 2);
  g.rotate((deg * Math.PI) / 180);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

/** Full enhancement pipeline for low-confidence second passes. */
export function enhance(source: HTMLCanvasElement, skew?: number): PreprocessResult {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  (c.getContext('2d') as CanvasRenderingContext2D).drawImage(source, 0, 0);
  const applied: string[] = [];
  if (skew && Math.abs(skew) >= 0.5) {
    const rotated = rotateCanvas(c, skew);
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    (c.getContext('2d') as CanvasRenderingContext2D).drawImage(rotated, 0, 0);
    applied.push(`deskew ${(-skew).toFixed(1)}°`);
  }
  grayscale(c);
  contrastStretch(c);
  otsuBinarize(c);
  applied.push('grayscale', 'contrast stretch', 'Otsu binarize');
  return { canvas: c, applied };
}
