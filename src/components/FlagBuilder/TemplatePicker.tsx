import { useEffect, useState } from 'react';
import { FLAG_TEMPLATES, type FlagTemplateId } from '../../lib/flagSeams.ts';
import { renderFlagDesign, type FlagImage } from '../../lib/flagComposer.ts';
import { useLang } from '../../lib/LangContext.ts';
import type { T } from '../../lib/i18n.ts';

interface TemplatePickerProps {
  /** Two sample flags for the thumbnails (null while loading). */
  sample: [FlagImage, FlagImage] | null;
  onPick: (id: FlagTemplateId) => void;
}

const THUMB_LONG_SIDE = 480;
const THUMB_SEED = 7;

export function templateLabel(t: T, id: FlagTemplateId): { name: string; desc: string } {
  const names: Record<FlagTemplateId, [string, string]> = {
    classic: [t.flagsTplClassic, t.flagsTplClassicDesc],
    torn: [t.flagsTplTorn, t.flagsTplTornDesc],
    stitched: [t.flagsTplStitched, t.flagsTplStitchedDesc],
    lightning: [t.flagsTplLightning, t.flagsTplLightningDesc],
    wave: [t.flagsTplWave, t.flagsTplWaveDesc],
    glitch: [t.flagsTplGlitch, t.flagsTplGlitchDesc],
  };
  const [name, desc] = names[id];
  return { name, desc };
}

/** Step 1: a gallery of templates, each thumbnail drawn by the real renderer. */
export function TemplatePicker({ sample, onPick }: TemplatePickerProps) {
  const { t } = useLang();
  const [thumbs, setThumbs] = useState<Partial<Record<FlagTemplateId, string>>>({});

  useEffect(() => {
    if (!sample) return;
    let stale = false;
    // One per frame, so the page stays responsive while they render.
    const queue = [...FLAG_TEMPLATES];
    const next = () => {
      const tpl = queue.shift();
      if (!tpl || stale) return;
      const canvas = renderFlagDesign(sample[0], sample[1], {
        template: tpl.id, shape: 'rect', direction: tpl.defaultDirection, worn: false, seed: THUMB_SEED,
      }, THUMB_LONG_SIDE);
      setThumbs(prev => ({ ...prev, [tpl.id]: canvas.toDataURL('image/png') }));
      requestAnimationFrame(next);
    };
    next();
    return () => { stale = true; };
  }, [sample]);

  return (
    <div className="flex flex-col items-center gap-8 py-8">
      <h1 className="text-2xl font-black text-white uppercase tracking-widest">{t.flagsChooseTemplate}</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-5xl">
        {FLAG_TEMPLATES.map(tpl => {
          const { name, desc } = templateLabel(t, tpl.id);
          const thumb = thumbs[tpl.id];
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onPick(tpl.id)}
              className="group flex flex-col gap-4 p-5 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-nim-yellow hover:bg-nim-yellow/5 transition-all text-left"
            >
              {thumb
                ? <img src={thumb} alt="" className="w-full aspect-[4/3] object-contain" />
                : <div className="w-full aspect-[4/3] rounded-lg bg-white/5 animate-pulse" />}
              <div>
                <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-nim-yellow transition-colors">{name}</p>
                <p className="text-xs text-white/40 mt-1">{desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
