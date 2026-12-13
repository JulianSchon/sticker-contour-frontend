/**
 * Flag builder renderer: combines two flags into one sticker design.
 *
 * Geometry lives in flagShapes (outline, wear) and flagSeams (templates); this
 * module only paints. The result has a transparent outside so the cut generator
 * follows the (possibly frayed) outline.
 */
import { canvasSize, shapeOutline, wornMarks, type FlagShape, type Pt, type Size, type WornMarks } from './flagShapes.ts';
import {
  baseLine, glitchFx, paperRegion, seamLines, seamRegions, stitchMarks,
  type FlagTemplateId, type SplitDirection,
} from './flagSeams.ts';

export type { FlagShape, Size } from './flagShapes.ts';
export type { FlagTemplateId, SplitDirection } from './flagSeams.ts';
export { canvasSize } from './flagShapes.ts';

export interface FlagDesignOptions {
  template: FlagTemplateId;
  shape: FlagShape;
  direction: SplitDirection;
  worn: boolean;
  /** Seed for wear and random templates, so "shuffle" gives a new but stable look. */
  seed: number;
}

/** Colour painted into cracks, scuffs and the stitched gap. */
export const WORN_INK = '#161616';
const PAPER = '#f3efe6';
const THREAD = '#efe7d2';
const DEFAULT_LONG_SIDE = 2400;

/** A flag image plus its intrinsic size (SVGs may report 0 natural size). */
export type FlagImage = CanvasImageSource & Size;

/** Scale a source to cover the destination, centred (CSS object-fit: cover). */
export function coverRect(src: Size, dst: Size): { x: number; y: number; w: number; h: number } {
  const k = Math.max(dst.w / src.w, dst.h / src.h);
  const w = src.w * k;
  const h = src.h * k;
  return { x: (dst.w - w) / 2, y: (dst.h - h) / 2, w, h };
}

function tracePath(ctx: CanvasRenderingContext2D, pts: readonly Pt[], closed = true): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  if (closed) ctx.closePath();
}

function drawFlag(ctx: CanvasRenderingContext2D, img: FlagImage, region: readonly Pt[], size: Size): void {
  ctx.save();
  tracePath(ctx, region);
  ctx.clip();
  const r = coverRect({ w: img.w, h: img.h }, size);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

function drawWear(ctx: CanvasRenderingContext2D, marks: WornMarks, unit: number): void {
  ctx.save();
  ctx.fillStyle = WORN_INK;
  ctx.strokeStyle = WORN_INK;
  for (const s of marks.specks) {
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, s.rx, s.ry, s.rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = unit * 0.0016;
  for (const line of marks.cracks) {
    tracePath(ctx, line, false);
    ctx.stroke();
  }
  ctx.restore();
}

/** White torn-paper strip (with a soft shadow) showing under flag A. */
function drawPaper(ctx: CanvasRenderingContext2D, region: readonly Pt[], unit: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = unit * 0.02;
  ctx.fillStyle = PAPER;
  tracePath(ctx, region);
  ctx.fill();
  ctx.restore();
}

function drawStitches(ctx: CanvasRenderingContext2D, size: Size, direction: SplitDirection, unit: number): void {
  const stitches = stitchMarks(size, direction);
  ctx.save();
  ctx.lineCap = 'round';
  // Punch holes where the thread enters the fabric.
  ctx.fillStyle = WORN_INK;
  for (const s of stitches) {
    for (const p of [s.from, s.to]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, unit * 0.011, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Thread: dark outline, light body, thin highlight for a twisted look.
  const passes: [string, number][] = [[WORN_INK, 0.026], [THREAD, 0.016], ['rgba(255,255,255,0.7)', 0.005]];
  for (const [color, width] of passes) {
    ctx.strokeStyle = color;
    ctx.lineWidth = unit * width;
    for (const s of stitches) {
      ctx.beginPath();
      ctx.moveTo(s.from.x, s.from.y);
      ctx.lineTo(s.to.x, s.to.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** White bolt with a dark halo along the lightning seam. */
function drawBolt(ctx: CanvasRenderingContext2D, seam: readonly Pt[], unit: number): void {
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 6;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = unit * 0.034;
  tracePath(ctx, seam, false);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = unit * 0.016;
  ctx.stroke();
  ctx.restore();
}

/** Slice-shift and RGB bars, applied to what has been drawn so far. */
function applyGlitch(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, size: Size, seed: number): void {
  const fx = glitchFx(size, seed);
  const snapshot = document.createElement('canvas');
  snapshot.width = size.w;
  snapshot.height = size.h;
  snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
  for (const s of fx.shifts) {
    ctx.drawImage(snapshot, 0, s.y, size.w, s.h, s.dx, s.y, size.w, s.h);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const b of fx.bars) {
    ctx.fillStyle = b.color;
    ctx.fillRect(0, b.y, size.w, b.h);
  }
  ctx.restore();
}

/** Render two flags joined by the chosen template. Flag A takes the left/top side. */
export function renderFlagDesign(
  flagA: FlagImage,
  flagB: FlagImage,
  opts: FlagDesignOptions,
  longSide = DEFAULT_LONG_SIDE,
): HTMLCanvasElement {
  const size = canvasSize(opts.shape, longSide);
  const unit = Math.min(size.w, size.h);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  const base = baseLine(size, opts.direction);
  const seam = seamLines(opts.template, size, opts.direction, opts.seed);
  const [regionA, regionB] = seamRegions(seam, base, size);

  ctx.save();
  tracePath(ctx, shapeOutline(opts.shape, size, opts.worn, opts.seed));
  ctx.clip();
  if (opts.template === 'stitched') {
    ctx.fillStyle = WORN_INK;
    ctx.fillRect(0, 0, size.w, size.h);
  }
  drawFlag(ctx, flagB, regionB, size);
  const paper = paperRegion(seam, base, size);
  if (paper) drawPaper(ctx, paper, unit);
  drawFlag(ctx, flagA, regionA, size);
  if (opts.template === 'lightning') drawBolt(ctx, seam.a, unit);
  if (opts.template === 'glitch') applyGlitch(ctx, canvas, size, opts.seed);
  if (opts.worn) drawWear(ctx, wornMarks(opts.shape, size, opts.seed), unit);
  if (opts.template === 'stitched') drawStitches(ctx, size, opts.direction, unit);
  ctx.restore();
  return canvas;
}

/**
 * Load a flag SVG for canvas drawing. flag-icons SVGs only carry a viewBox;
 * Firefox draws such images at 0×0, so give the root explicit dimensions.
 */
export async function loadFlagImage(url: string): Promise<FlagImage> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load flag (${res.status})`);
  const svg = await res.text();
  const vb = /viewBox="\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*"/.exec(svg);
  const w = vb ? parseFloat(vb[1]) : 640;
  const h = vb ? parseFloat(vb[2]) : 480;
  const sized = /<svg[^>]*\swidth=/.test(svg) ? svg : svg.replace('<svg', `<svg width="${w}" height="${h}"`);
  const blobUrl = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode flag'));
      img.src = blobUrl;
    });
    // Fully decode before the blob URL is revoked.
    await img.decode().catch(() => undefined);
    return Object.assign(img, { w, h });
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
