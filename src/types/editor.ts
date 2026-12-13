import type { ShapeType } from './contour.ts';

export type EditorTool = 'templates' | 'uploads' | 'text' | 'elements' | 'shape';

/** Standard shapes the user can drop onto the canvas as a sticker body.
 *  An opaque shape gives the contour page a single, predictable cut outline. */
export type ShapeKind = 'rectangle' | 'roundedRect' | 'circle' | 'ellipse' | 'triangle';

export interface ArtboardSize {
  wCm: number;
  hCm: number;
}

/** Cut configuration for a designed sticker. `mode` selects die-cut vs a
 *  geometric shape; `shapeType` is only meaningful when mode === 'shape'. */
export interface CutSettings {
  mode: 'diecut' | 'shape';
  shapeType: ShapeType;          // reused from contour types (circle/square/triangle)
  borderMm: number;              // sticker-body offset / kiss-perf offset, in mm
  body: 'white' | 'color' | 'none';
  bodyColor: string;             // used when body === 'color'
}

/** A ready-made design (e.g. from the flag builder) loaded into a fresh artboard. */
export interface DesignPreset {
  /** Changes for every new preset, so the same design can be loaded twice. */
  id: number;
  artboard: ArtboardSize;
  /** Generated artwork; not a customer upload, so it is not archived as an original. */
  image: File;
  label: string;
  /** Optional text placed over the lower part of the artwork. */
  caption?: string;
  /** Where the caption sits, as fractions of the artboard (centre y, max width). */
  captionBand?: { y: number; maxWidth: number };
}

export const DEFAULT_ARTBOARD: ArtboardSize = { wCm: 7, hCm: 7 };

export const DEFAULT_CUT: CutSettings = {
  mode: 'diecut',
  shapeType: 'contour',
  borderMm: 3,
  body: 'white',
  bodyColor: '#ffffff',
};
