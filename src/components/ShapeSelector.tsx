import type { ShapeType } from '../types/contour.ts';
import { useLang } from '../lib/LangContext.ts';

interface Props {
  value: ShapeType;
  onChange: (shape: ShapeType) => void;
  shapeSize: number;
  onSizeChange: (size: number) => void;
  shapeOffsetX: number;
  shapeOffsetY: number;
  onOffsetChange: (x: number, y: number) => void;
}

const SHAPES: { value: ShapeType; labelEn: string; labelSv: string; icon: React.ReactNode }[] = [
  {
    value: 'contour',
    labelEn: 'Contour',
    labelSv: 'Kontur',
    icon: (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2">
        {/* dashed cut-line hugging an irregular (non-circular) silhouette */}
        <path d="M14 6 C22 4 27 8 31 11 C36 15 37 22 33 27 C30 31 31 36 25 36 C19 36 15 33 10 31 C4 28 3 21 6 16 C8 12 9 8 14 6 Z"
          strokeDasharray="3 2.5" strokeLinejoin="round" />
        {/* image hint inside */}
        <rect x="15" y="16" width="11" height="9" rx="1.5" opacity="0.35" />
      </svg>
    ),
  },
  {
    value: 'circle',
    labelEn: 'Circle',
    labelSv: 'Cirkel',
    icon: (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="20" cy="20" r="14" />
      </svg>
    ),
  },
  {
    value: 'oval',
    labelEn: 'Oval',
    labelSv: 'Oval',
    icon: (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2">
        <ellipse cx="20" cy="20" rx="15" ry="10" />
      </svg>
    ),
  },
  {
    value: 'square',
    labelEn: 'Square',
    labelSv: 'Kvadrat',
    icon: (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="6" y="6" width="28" height="28" rx="2" />
      </svg>
    ),
  },
  {
    value: 'triangle',
    labelEn: 'Triangle',
    labelSv: 'Triangel',
    icon: (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2">
        <polygon points="20,5 35,34 5,34" />
      </svg>
    ),
  },
];

/** Percent of the image moved per arrow click. */
export const SHAPE_NUDGE_STEP = 0.2;

/** Clamp to ±50 % and round to 0.1 so repeated 0.2 steps don't drift (0.6000000001). */
export function clampShapeOffset(v: number): number {
  return Math.round(Math.max(-50, Math.min(50, v)) * 10) / 10;
}

export function formatShapeOffset(v: number): string {
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function ShapeSelector({ value, onChange, shapeSize, onSizeChange, shapeOffsetX, shapeOffsetY, onOffsetChange }: Props) {
  const { lang } = useLang();
  const pct = ((shapeSize - 10) / (100 - 10)) * 100;
  // Fine nudge: 5 % per click jumped too far to place a cut shape precisely.
  const STEP = SHAPE_NUDGE_STEP;
  const clamp = clampShapeOffset;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-2">
        {SHAPES.map(shape => (
          <button
            key={shape.value}
            onClick={() => onChange(shape.value)}
            className={`flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl border-2 transition-all ${
              value === shape.value
                ? 'border-nim-yellow bg-nim-yellow/10 text-nim-yellow'
                : 'border-white/10 text-white/40 hover:border-white/20 hover:text-white/60'
            }`}
          >
            {shape.icon}
            <span className="text-xs font-bold uppercase tracking-wide">
              {lang === 'sv' ? shape.labelSv : shape.labelEn}
            </span>
          </button>
        ))}
      </div>

      {/* Size slider — only for geometric shapes */}
      {value !== 'contour' && (
        <div className="space-y-4" data-tour="size">
        <div className="space-y-2">
          <div className="flex justify-between items-baseline">
            <span className="text-xs font-semibold text-white">{lang === 'sv' ? 'Storlek' : 'Size'}</span>
            <span className="text-xs font-bold text-nim-yellow tabular-nums">{shapeSize}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={1}
            value={shapeSize}
            onChange={e => onSizeChange(parseInt(e.target.value))}
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
            style={{ background: `linear-gradient(to right, #ffed00 ${pct}%, rgba(255,255,255,0.1) ${pct}%)` }}
          />
          <div className="flex justify-between text-xs text-white/20">
            <span>10%</span>
            <span>100%</span>
          </div>
        </div>

        {/* Move controls */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-white">{lang === 'sv' ? 'Flytta' : 'Move'}</span>
          <div className="flex flex-col items-center gap-1">
            {/* Up */}
            <button onClick={() => onOffsetChange(shapeOffsetX, clamp(shapeOffsetY - STEP))}
              className="w-8 h-8 rounded-lg border border-white/10 text-white/50 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7"/></svg>
            </button>
            <div className="flex items-center gap-1">
              {/* Left */}
              <button onClick={() => onOffsetChange(clamp(shapeOffsetX - STEP), shapeOffsetY)}
                className="w-8 h-8 rounded-lg border border-white/10 text-white/50 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
              </button>
              {/* Center reset */}
              <button onClick={() => onOffsetChange(0, 0)}
                className="w-8 h-8 rounded-lg border border-white/10 text-white/30 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors text-xs font-bold">
                ○
              </button>
              {/* Right */}
              <button onClick={() => onOffsetChange(clamp(shapeOffsetX + STEP), shapeOffsetY)}
                className="w-8 h-8 rounded-lg border border-white/10 text-white/50 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7"/></svg>
              </button>
            </div>
            {/* Down */}
            <button onClick={() => onOffsetChange(shapeOffsetX, clamp(shapeOffsetY + STEP))}
              className="w-8 h-8 rounded-lg border border-white/10 text-white/50 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/></svg>
            </button>
          </div>
          <p className="text-xs text-white/20 text-center">{formatShapeOffset(shapeOffsetX)} / {formatShapeOffset(shapeOffsetY)}</p>
        </div>
        </div>
      )}
    </div>
  );
}
