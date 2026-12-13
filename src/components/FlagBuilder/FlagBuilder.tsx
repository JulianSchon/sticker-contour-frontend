import { useEffect, useMemo, useRef, useState } from 'react';
import { listFlags, type Flag } from '../../lib/flags.ts';
import {
  canvasSize, loadFlagImage, renderDiagonalSplit,
  type FlagImage, type FlagShape, type SplitDirection,
} from '../../lib/flagComposer.ts';
import { useLang } from '../../lib/LangContext.ts';
import type { DesignPreset } from '../../types/editor.ts';
import { FlagPicker } from './FlagPicker.tsx';

/** Templates offered in step 1. Only the diagonal split exists so far. */
type FlagTemplate = 'diagonal';

interface FlagBuilderProps {
  /** Hand the finished design to the editor. */
  onComplete: (preset: Omit<DesignPreset, 'id'>) => void;
}

const PREVIEW_LONG_SIDE = 900;
const EXPORT_LONG_SIDE = 2400;
/** Artboard width in cm for the hand-off; the customer sets the real size later. */
const ARTBOARD_WIDTH_CM = 10;
const DEFAULT_CODES = ['se', 'de'] as const;

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function FlagBuilder({ onComplete }: FlagBuilderProps) {
  const { t, lang } = useLang();
  const flags = useMemo(() => listFlags(lang), [lang]);
  const byCode = (code: string) => flags.find(f => f.code === code) ?? flags[0];

  const [template, setTemplate] = useState<FlagTemplate | null>(null);
  const [codes, setCodes] = useState<[string, string]>([...DEFAULT_CODES]);
  const [openPicker, setOpenPicker] = useState<0 | 1 | null>(null);
  const [direction, setDirection] = useState<SplitDirection>('/');
  const [shape, setShape] = useState<FlagShape>('rect');
  const [worn, setWorn] = useState(false);
  const [seed, setSeed] = useState(newSeed);
  const [caption, setCaption] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thumb, setThumb] = useState<string | null>(null);

  // Loaded flag images, kept across re-renders so changing options is instant.
  const imageCache = useRef(new Map<string, Promise<FlagImage>>());
  const loadImage = (flag: Flag): Promise<FlagImage> => {
    const cached = imageCache.current.get(flag.code);
    if (cached) return cached;
    const p = loadFlagImage(flag.url);
    imageCache.current.set(flag.code, p);
    p.catch(() => imageCache.current.delete(flag.code));
    return p;
  };

  const [flagA, flagB] = [byCode(codes[0]), byCode(codes[1])];
  const opts = { shape, direction, worn, seed };

  const render = async (longSide: number) => {
    const [a, b] = await Promise.all([loadImage(flagA), loadImage(flagB)]);
    return renderDiagonalSplit(a, b, opts, longSide);
  };

  // Template card thumbnail, drawn with the real renderer.
  useEffect(() => {
    let stale = false;
    Promise.all(DEFAULT_CODES.map(c => loadImage(byCode(c))))
      .then(([a, b]) => renderDiagonalSplit(a, b, { shape: 'rect', direction: '/', worn: false, seed: 1 }, 480))
      .then(c => { if (!stale) setThumb(c.toDataURL('image/png')); })
      .catch(() => undefined);
    return () => { stale = true; };
    // Deps: once per mount
  }, []);

  useEffect(() => {
    if (!template) return;
    let stale = false;
    render(PREVIEW_LONG_SIDE)
      .then(c => { if (!stale) { setPreview(c.toDataURL('image/png')); setError(null); } })
      .catch(() => { if (!stale) setError(t.flagsLoadError); });
    return () => { stale = true; };
    // Deps: render reads exactly these inputs
  }, [template, flagA.code, flagB.code, shape, direction, worn, seed, t.flagsLoadError]);

  const handleContinue = async () => {
    setBusy(true);
    try {
      const canvas = await render(EXPORT_LONG_SIDE);
      const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('export failed');
      const name = `flaggor-${flagA.code}-${flagB.code}.png`;
      const { w, h } = canvasSize(shape, EXPORT_LONG_SIDE);
      onComplete({
        artboard: { wCm: ARTBOARD_WIDTH_CM, hCm: Math.round((ARTBOARD_WIDTH_CM * h) / w * 10) / 10 },
        image: new File([blob], name, { type: 'image/png' }),
        label: `${flagA.name} / ${flagB.name}`,
        caption: caption.trim() || undefined,
        // Keep the text inside the circle's chord on round stickers.
        captionBand: shape === 'circle' ? { y: 0.74, maxWidth: 0.66 } : { y: 0.8, maxWidth: 0.88 },
      });
    } catch {
      setError(t.flagsLoadError);
    } finally {
      setBusy(false);
    }
  };

  if (!template) {
    return (
      <div className="flex flex-col items-center gap-8 py-8">
        <h1 className="text-2xl font-black text-white uppercase tracking-widest">{t.flagsChooseTemplate}</h1>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-4xl">
          <button
            type="button"
            onClick={() => setTemplate('diagonal')}
            className="group flex flex-col gap-4 p-6 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-nim-yellow hover:bg-nim-yellow/5 transition-all text-left"
          >
            {thumb
              ? <img src={thumb} alt="" className="w-full rounded-lg" />
              : <div className="w-full aspect-[4/3] rounded-lg bg-white/5 animate-pulse" />}
            <div>
              <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-nim-yellow transition-colors">{t.flagsTplDiagonal}</p>
              <p className="text-xs text-white/40 mt-1">{t.flagsTplDiagonalDesc}</p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  const segBtn = (active: boolean) =>
    `flex-1 px-3 py-2 rounded-md text-xs font-bold uppercase tracking-wide transition-colors ${
      active ? 'bg-nim-yellow text-nim-black' : 'bg-nim-darker text-white/70 hover:text-white border border-white/10'
    }`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setTemplate(null)} className="self-start flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/50 hover:text-white">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          {t.flagsBack}
        </button>
        <div
          className="flex items-center justify-center rounded-2xl border border-white/10 p-6 min-h-[320px] lg:min-h-[520px]"
          style={{ backgroundImage: 'repeating-conic-gradient(#2a2a2a 0% 25%, #222 0% 50%)', backgroundSize: '24px 24px' }}
        >
          {preview
            ? <img src={preview} alt={`${flagA.name} / ${flagB.name}`} className="max-w-full max-h-[480px] drop-shadow-2xl" />
            : <div className="w-10 h-10 border-4 border-nim-yellow/30 border-t-nim-yellow rounded-full animate-spin" />}
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>

      <div className="flex flex-col gap-3">
        {([0, 1] as const).map(i => (
          <FlagPicker
            key={i}
            label={i === 0 ? t.flagsFlag1 : t.flagsFlag2}
            flags={flags}
            value={i === 0 ? flagA : flagB}
            onChange={f => setCodes(prev => (i === 0 ? [f.code, prev[1]] : [prev[0], f.code]))}
            open={openPicker === i}
            onToggle={() => setOpenPicker(o => (o === i ? null : i))}
          />
        ))}
        <button type="button" onClick={() => setCodes(([a, b]) => [b, a])} className="nim-btn-white !py-2">
          ⇄ {t.flagsSwap}
        </button>

        <div className="nim-card p-3 flex flex-col gap-3">
          <div>
            <p className="nim-label mb-2">{t.flagsDirection}</p>
            <div className="flex gap-2">
              {(['/', '\\'] as const).map(d => (
                <button key={d} type="button" onClick={() => setDirection(d)} className={segBtn(direction === d)} aria-label={d}>
                  <svg viewBox="0 0 24 18" className="w-6 h-[18px] mx-auto"><rect x="1" y="1" width="22" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" /><line x1="1" y1={d === '/' ? 17 : 1} x2="23" y2={d === '/' ? 1 : 17} stroke="currentColor" strokeWidth="1.5" /></svg>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="nim-label mb-2">{t.flagsShape}</p>
            <div className="flex gap-2">
              {([['rect', t.flagsShapeRect], ['square', t.flagsShapeSquare], ['circle', t.flagsShapeCircle]] as const).map(([s, label]) => (
                <button key={s} type="button" onClick={() => setShape(s)} className={segBtn(shape === s)}>{label}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="nim-label mb-2">{t.flagsLook}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setWorn(false)} className={segBtn(!worn)}>{t.flagsLookClean}</button>
              <button type="button" onClick={() => setWorn(true)} className={segBtn(worn)}>{t.flagsLookWorn}</button>
            </div>
            {worn && (
              <button type="button" onClick={() => setSeed(newSeed())} className="mt-2 text-xs font-bold text-nim-yellow hover:underline">
                ↻ {t.flagsReshuffle}
              </button>
            )}
          </div>
          <div>
            <label className="nim-label mb-2 block" htmlFor="flag-caption">{t.flagsCaption}</label>
            <input
              id="flag-caption"
              value={caption}
              maxLength={40}
              onChange={e => setCaption(e.target.value)}
              placeholder={t.flagsCaptionPlaceholder}
              className="w-full rounded-lg bg-nim-darker border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-nim-yellow"
            />
            <p className="text-[11px] text-white/40 mt-1">{t.flagsCaptionHint}</p>
          </div>
        </div>

        <button type="button" onClick={handleContinue} disabled={busy || !preview} className="nim-btn-yellow">
          {t.flagsContinue}
        </button>
      </div>
    </div>
  );
}
