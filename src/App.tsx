import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ParameterPanel } from './components/ParameterPanel.tsx';
import { CanvasPreview } from './components/CanvasPreview.tsx';
import { MockupCarousel } from './components/MockupCarousel.tsx';
import { DownloadButton } from './components/DownloadButton.tsx';
import { PrintPlanningTab } from './components/PrintPlanning/PrintPlanningTab.tsx';
import { WordpressPrintPlanningTab } from './components/PrintPlanning/WordpressPrintPlanningTab.tsx';
import { DesignEditor, type DesignEditorHandle } from './components/Editor/DesignEditor.tsx';
import { useContour } from './hooks/useContour.ts';
import type { ContourParams } from './types/contour.ts';
import { LangContext, type Theme } from './lib/LangContext.ts';
import { translations, type Lang } from './lib/i18n.ts';
import { MaterialFinishPicker, type Material, type Finish } from './components/MaterialFinishPicker.tsx';
import type { PlannedFile } from './types/printPlanning.ts';
import { buildSheetItem, SHEET_COLORS } from './lib/sheetItem.ts';
import { UploadStart } from './components/UploadStart.tsx';
import { ShapeSelector } from './components/ShapeSelector.tsx';
import { useTour } from './hooks/useTour.ts';
import { fetchTemplate, generateTemplatePdfBlob } from './lib/api.ts';
import { sameSize } from './lib/templateSize.ts';
import type { StickerTemplate, TemplateSizeMm } from './types/template.ts';
import type { DesignPreset } from './types/editor.ts';
import { FlagBuilder } from './components/FlagBuilder/FlagBuilder.tsx';

const DEFAULT_PARAMS: ContourParams = {
  threshold: 128,
  kissOffset: 0,
  perfOffset: 2,
  smoothing: 4,
  enclose: true,
  cutMode: 'perf',
  shapeType: 'contour',
  shapeSize: 90,
  shapeOffsetX: 0,
  shapeOffsetY: 0,
};

type Tab = 'design' | 'contour' | 'print-planning';
type WpMode = null | 'single' | 'sheet' | 'design' | 'upload' | 'template' | 'flags';

const IS_WORDPRESS = import.meta.env.VITE_MODE === 'wordpress';

// Template ids the editor accepts via ?tool=<id>. Each has its own WooCommerce
// product page whose iframe boots straight into the template editor — navigating
// there (rather than switching mode inside this iframe) keeps the design attached
// to the correct product & cart.
const TEMPLATE_TOOLS = ['peltor', 'arctis-nova', 'olburk', 'vinflaska', 'barfront'] as const;

/** Back arrow on the flag product: cut → editor → builder → start page. */
const flagBackTarget = (mode: WpMode): WpMode =>
  mode === 'flags' ? null : mode === 'design' ? 'flags' : 'design';

// ?tool=flaggor: the flag builder product. Unlike template tools it is a normal
// free-form sticker (builder → editor → cut), just with its own product page.
const FLAG_TOOL = 'flaggor';

// The "Custom Peltor design" shortcut on the mode-select page links to the
// dedicated Peltor product page (its own product/price; boots via ?tool=peltor).
const PELTOR_PRODUCT_URL = 'https://nimstick.se/product/egen-design-peltor/';
const ARCTIS_NOVA_PRODUCT_URL = 'https://nimstick.se/product/egen-design-steelseries-arctis-nova-plate-dekaler/';
const FLAGS_PRODUCT_URL = 'https://nimstick.se/product/best-of-two-worlds-egen-design/';

export default function App() {
  const [tab, setTab] = useState<Tab>('design');
  // WordPress opens on the mode-select start page (single vs sheet); standalone
  // goes straight to the editor (it uses `tab`, not `wpMode`).
  const initialTool = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tool') : null;
  const templateId = initialTool && (TEMPLATE_TOOLS as readonly string[]).includes(initialTool) ? initialTool : null;
  const isFlagTool = initialTool === FLAG_TOOL;
  const [wpMode, setWpMode] = useState<WpMode>(
    IS_WORDPRESS ? (templateId ? 'template' : isFlagTool ? 'flags' : null) : 'design',
  );
  // Flag builder output waiting to be loaded into the editor.
  const [preset, setPreset] = useState<DesignPreset | null>(null);
  const handleFlagsComplete = (p: Omit<DesignPreset, 'id'>) => {
    setPreset({ ...p, id: Date.now() });
    setFlow('single');
    setWpMode('design');
  };
  const [template, setTemplate] = useState<StickerTemplate | null>(null);
  // Selected label size for parametric templates; null = the template's default.
  const [templateSizeMm, setTemplateSizeMm] = useState<TemplateSizeMm | null>(null);
  // True while a template (re)fetch is in flight — gates Save so the generated
  // PDF and the postMessage dimensions can never come from different sizes.
  const [templateBusy, setTemplateBusy] = useState(false);
  const [bgColor, setBgColor] = useState('#000000');
  const [pairMode, setPairMode] = useState<'identical' | 'different'>('identical');
  // Single vs sheet INTENT, chosen on the WP start page. Separate from wpMode
  // (which only routes views): flow === 'single' hides ALL sheet/ARK UI.
  const [flow, setFlow] = useState<'single' | 'sheet' | 'upload'>('single');
  const [file, setFile] = useState<File | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [params, setParams] = useState<ContourParams>(DEFAULT_PARAMS);
  const [stickerWidthCm, setStickerWidthCm] = useState<number | null>(null);
  const [stickerHeightCm, setStickerHeightCm] = useState<number | null>(null);
  const [material, setMaterial] = useState<Material>('laminerad');
  const [finish, setFinish] = useState<Finish>('glossy');
  const [sheetItems, setSheetItems] = useState<PlannedFile[]>([]);
  const [sendingToSheet, setSendingToSheet] = useState(false);
  const [showSheetPrompt, setShowSheetPrompt] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>('sv');
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('cutz-theme') : null;
    return saved === 'light' ? 'light' : 'dark';
  });
  const t = translations[lang];
  const { autoStartOnce, start: startTour } = useTour(flow, lang);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('cutz-theme', theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    if (wpMode !== 'template' || !templateId) return;
    let stale = false;
    setTemplateBusy(true);
    fetchTemplate(templateId, templateSizeMm ?? undefined)
      .then(tpl => { if (!stale) setTemplate(tpl); })
      // Keep the last good template on a failed refetch — clearing it would
      // silently degrade the product into the free-form editor.
      .catch(() => {})
      .finally(() => { if (!stale) setTemplateBusy(false); });
    return () => { stale = true; };
  }, [wpMode, templateId, templateSizeMm]);

  // Ignore no-op size changes so a clamp landing on the current value doesn't
  // trigger a redundant refetch.
  const handleTemplateSizeChange = (size: TemplateSizeMm) =>
    setTemplateSizeMm(prev => (sameSize(prev, size) ? prev : size));

  const { data: contour, isLoading, error } = useContour(file, params);

  const cutActive = IS_WORDPRESS ? wpMode === 'single' : tab === 'contour';
  useEffect(() => {
    if (!cutActive || !file) return;
    // Wait a frame so the cut-page controls (data-tour anchors) are laid out.
    const id = window.setTimeout(() => autoStartOnce(), 350);
    return () => window.clearTimeout(id);
  }, [cutActive, file, autoStartOnce]);

  // Editor hands its flattened design off to the cut dialog for cut refinement.
  const handleDesignComplete = (f: File, dataUrl: string, widthCm: number, heightCm: number) => {
    setFile(f);
    setImageDataUrl(dataUrl);
    setStickerWidthCm(widthCm);
    setStickerHeightCm(heightCm);
    if (IS_WORDPRESS) setWpMode('single');
    else setTab('contour');
  };

  const handleSaveTemplate = async (file: File, _dataUrl: string, originals: File[]): Promise<void> => {
    if (!templateId) return;
    const pdf = await generateTemplatePdfBlob(file, templateId, bgColor, templateSizeMm ?? undefined);
    if (IS_WORDPRESS) {
      const wCm = template ? template.widthMm / 10 : 0;
      const hCm = template ? template.heightMm / 10 : 0;
      window.parent.postMessage(
        { type: 'nimstick_save_design', pdf, image: file, originals, filename: `${templateId}-${bgColor.replace('#', '')}.pdf`, width: wCm, height: hCm, bgColor },
        '*',
      );
    } else {
      const url = URL.createObjectURL(pdf);
      const a = document.createElement('a'); a.href = url; a.download = `${templateId}.pdf`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }
  };

  const designRef = useRef<DesignEditorHandle>(null);

  // The customer's own source images for the print archive: the uploaded file
  // itself in the upload flow, else whatever they uploaded into the editor.
  const getOriginals = (): File[] =>
    flow === 'upload' ? (file ? [file] : []) : designRef.current?.getOriginals() ?? [];

  const goToDesign = () => { if (IS_WORDPRESS) setWpMode('design'); else setTab('design'); };

  // Entering the cut view (via the tab/button, not just "Continue") should also
  // flatten the current design so the cut generator shows the latest version.
  const goToCut = async () => {
    const result = await designRef.current?.flatten();
    if (result) handleDesignComplete(result.file, result.dataUrl, result.widthCm, result.heightCm);
    else if (IS_WORDPRESS) setWpMode('single'); else setTab('contour');
  };

  const handleSendToSheet = async () => {
    if (!file || !stickerWidthCm || !stickerHeightCm || sendingToSheet) return;
    setSendingToSheet(true);
    setSheetError(null);
    try {
      const item = await buildSheetItem(file, params, stickerWidthCm, stickerHeightCm, sheetItems.length);
      // Derive the color tag from the authoritative previous state so rapid
      // adds always get a distinct, correctly-cycled color.
      setSheetItems(prev => [
        ...prev,
        { ...item, color: SHEET_COLORS[prev.length % SHEET_COLORS.length] },
      ]);
      setShowSheetPrompt(true);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Failed to add to sheet');
    } finally {
      setSendingToSheet(false);
    }
  };

  // "Add another design" — reset the artboard and cut-step state for a fresh design.
  const handleAddAnother = () => {
    setShowSheetPrompt(false);
    designRef.current?.clear();
    setFile(null);
    setImageDataUrl(null);
    setStickerWidthCm(null);
    setStickerHeightCm(null);
    goToDesign();
  };

  // ── Header tagline ──────────────────────────────────────────────────────────
  const headerTagline = IS_WORDPRESS
    ? (wpMode === 'single' ? t.taglineContour : wpMode === 'sheet' ? t.taglinePrint : wpMode === 'design' ? t.modeDesign : wpMode === 'upload' ? t.modeUpload : wpMode === 'flags' ? t.modeFlags : wpMode === 'template' ? (template?.name ?? (templateId ? templateId.charAt(0).toUpperCase() + templateId.slice(1) : '')) : 'CUTZ')
    : (tab === 'print-planning' ? t.taglinePrint : tab === 'contour' ? t.taglineContour : t.modeDesign);

  // Shared preview column for the cut dialog.
  const previewColumn = (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="nim-label">{t.livePreview}</p>
        {isLoading && (
          <span className="flex items-center gap-1.5 text-xs text-nim-yellow/70">
            <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
            </svg>
            {t.detectingContour}
          </span>
        )}
      </div>
      {error && (
        <div className="text-sm text-red-400 bg-red-950/40 border border-red-800/50 rounded-xl px-4 py-3 flex items-start gap-2">
          <svg className="w-4 h-4 shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <span><strong>{t.detectionFailed}:</strong> {error.message}</span>
        </div>
      )}
      <div className="flex-1 rounded-2xl overflow-hidden border border-white/10" style={{ minHeight: '500px' }} data-tour="preview">
        <CanvasPreview imageDataUrl={imageDataUrl} contour={contour ?? null} params={params} isLoading={isLoading} finish={finish} />
      </div>
      <MockupCarousel imageDataUrl={imageDataUrl} contour={contour ?? null} params={params} finish={finish} />
    </div>
  );

  // The cut dialog: cut-parameter refinement (+ material/finish in WP) and download.
  // Upload, size and shape are handled upstream in the Design window.
  const cutDialog = !file ? (
    <CutEmptyState
      title={t.cutEmptyTitle}
      hint={t.cutEmptyHint}
      cta={t.cutGoToDesign}
      onGoToDesign={goToDesign}
    />
  ) : (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          onClick={() => { if (flow === 'upload') setWpMode('upload'); else goToDesign(); }}
          className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/50 hover:text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          {flow === 'upload' ? t.cutChangeImage : t.cutEditDesign}
        </button>
        {stickerWidthCm && stickerHeightCm && (
          <div className="flex items-center gap-2 rounded-xl bg-nim-yellow/10 border border-nim-yellow/30 px-3 py-1.5">
            <svg className="w-4 h-4 text-nim-yellow flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l4-4 14 14-4 4L3 8z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7l2 2M11 10l2 2M14 13l2 2" />
            </svg>
            <span className="text-[10px] font-bold uppercase tracking-widest text-nim-yellow/70">{t.edSize}</span>
            <span className="text-sm font-black text-white tabular-nums">{stickerWidthCm} × {stickerHeightCm} cm</span>
          </div>
        )}
        <button
          onClick={startTour}
          className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/50 hover:text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {t.tourReplay}
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr] lg:gap-x-6 lg:gap-y-4 lg:items-start">
        {/* Cut params (01) + material & finish (02) */}
        <div className="order-1 lg:col-start-1 lg:row-start-1 flex flex-col gap-4">
          <div className="bg-nim-darker rounded-2xl border border-white/10 overflow-hidden">
            <div className="px-5 pt-5 pb-2">
              {/* Desktop: full "Adjust parameters". Mobile: only the offset shows,
                  so the title becomes the offset name + its value. */}
              <div className="hidden sm:block"><StepLabel n="01" label={t.step02} /></div>
              <div className="sm:hidden">
                <StepLabel
                  n="01"
                  label={t.perfCutOffset}
                  right={<span className="text-xs font-bold text-nim-yellow tabular-nums">{params.perfOffset} mm</span>}
                />
              </div>
            </div>
            <div className="px-5 pb-5">
              {flow === 'upload' && (
                <div className="mb-4" data-tour="shape">
                  <ShapeSelector
                    value={params.shapeType}
                    onChange={(s) => setParams(p => ({ ...p, shapeType: s }))}
                    shapeSize={params.shapeSize}
                    onSizeChange={(size) => setParams(p => ({ ...p, shapeSize: size }))}
                    shapeOffsetX={params.shapeOffsetX}
                    shapeOffsetY={params.shapeOffsetY}
                    onOffsetChange={(x, y) => setParams(p => ({ ...p, shapeOffsetX: x, shapeOffsetY: y }))}
                  />
                </div>
              )}
              {/* Cut mode hidden for now — perf-cut only (DEFAULT_PARAMS.cutMode='perf'). */}
              <ParameterPanel params={params} onChange={setParams} hideCutMode />
            </div>
          </div>
          {IS_WORDPRESS && (
            <div className="bg-nim-darker rounded-2xl border border-white/10 overflow-hidden" data-tour="finish">
              {/* Only Finish is shown (single material), so the title is "Finish". */}
              <div className="px-5 pt-5 pb-2"><StepLabel n="02" label={t.finish} /></div>
              <div className="px-5 pb-5">
                <MaterialFinishPicker
                  material={material} finish={finish}
                  onMaterialChange={setMaterial} onFinishChange={setFinish}
                  hideMaterialOnMobile
                />
              </div>
            </div>
          )}
        </div>

        {/* Live preview / canvas */}
        <div className="order-2 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          {previewColumn}
        </div>

        {/* Save design / Send to sheet (03) — below the canvas on mobile, under
            the controls on desktop. */}
        <div className="order-3 lg:col-start-1 lg:row-start-2 bg-nim-darker rounded-2xl border border-white/10 overflow-hidden" data-tour="save">
          <div className="px-5 pt-5 pb-2"><StepLabel n={IS_WORDPRESS ? '03' : '02'} label={IS_WORDPRESS ? t.step03wp : t.step03} /></div>
          <div className="px-5 pb-5 flex flex-col gap-3">
            {IS_WORDPRESS
              ? <DownloadButton file={file} params={params} widthCm={stickerWidthCm} heightCm={stickerHeightCm} material={material} finish={finish} getOriginals={getOriginals} />
              : <DownloadButton file={file} params={params} widthCm={stickerWidthCm} heightCm={stickerHeightCm} />}
            {IS_WORDPRESS && flow === 'sheet' && (
              <>
                <button
                  onClick={handleSendToSheet}
                  disabled={!file || sendingToSheet}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-lg border-2 font-bold text-sm uppercase tracking-wide transition-all disabled:opacity-40 disabled:cursor-not-allowed border-nim-yellow/60 text-nim-yellow hover:bg-nim-yellow/10"
                >
                  {sendingToSheet ? t.edPreparing : `+ ${t.sendToSheet}`}
                </button>
                {sheetError && (
                  <p className="text-xs text-red-400 bg-red-950/50 border border-red-800 rounded-lg px-3 py-2">{sheetError}</p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const designActive = IS_WORDPRESS ? (wpMode === 'design' || wpMode === 'template') : tab === 'design';

  return (
    <LangContext.Provider value={{ lang, t, setLang, theme, setTheme }}>
    <div className="min-h-screen bg-nim-black flex flex-col">

      {/* ── "Sent to sheet" prompt — add another design or go to the sheet? ── */}
      {IS_WORDPRESS && flow === 'sheet' && showSheetPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowSheetPrompt(false)}
        >
          <div
            className="w-full max-w-md bg-nim-darker border border-nim-yellow/30 rounded-2xl p-7 shadow-2xl flex flex-col items-center text-center gap-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center">
              <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <p className="text-base font-black text-white uppercase tracking-wider">{t.sentToSheet}</p>
              <p className="text-sm text-white/50 mt-2 leading-relaxed">{t.sheetPromptQuestion}</p>
            </div>
            <div className="flex flex-col w-full gap-2.5 mt-1">
              <button
                onClick={handleAddAnother}
                className="w-full px-5 py-3 rounded-lg border-2 border-nim-yellow/60 text-nim-yellow hover:bg-nim-yellow/10 font-bold text-sm uppercase tracking-wide transition-all"
              >
                + {t.sheetAddAnother}
              </button>
              <button
                onClick={() => { setShowSheetPrompt(false); setWpMode('sheet'); }}
                className="nim-btn-yellow w-full"
              >
                {t.sheetGoToSheet}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <header className="bg-nim-darker border-b-2 border-nim-yellow/80 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-3 sm:gap-6 flex-wrap">

          {/* Logo + back button (WP mode with a chosen mode) */}
          <div className="flex items-center gap-3 sm:gap-4">
            {IS_WORDPRESS && wpMode !== null && (
              <button
                onClick={() => setWpMode(isFlagTool ? flagBackTarget(wpMode) : null)}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/70 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            )}
            {/* Branding — redundant inside the WordPress page on mobile (the WP
                site shows its own logo), so hide it there to reclaim space. */}
            <div className={`items-center gap-3 sm:gap-4 ${IS_WORDPRESS ? 'hidden sm:flex' : 'flex'}`}>
              <img
                src="/nimstick-logo.png"
                alt="Nimstick"
                className="h-10 w-auto"
                onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
              <div className="h-6 w-px bg-white/10" />
              <div>
                <p className="text-white font-bold text-sm tracking-widest uppercase leading-none">CUTZ</p>
                <p className="hidden sm:block text-white/30 text-xs tracking-wider mt-0.5">{headerTagline}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {IS_WORDPRESS && flow === 'sheet' && sheetItems.length > 0 && (
              <button
                onClick={() => setWpMode('sheet')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-nim-yellow/15 border border-nim-yellow/40 text-xs font-bold uppercase tracking-widest text-nim-yellow hover:bg-nim-yellow/25 transition-all"
              >
                {t.arkBadge}
                <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-nim-yellow text-nim-black text-[10px] font-black">
                  {sheetItems.length}
                </span>
              </button>
            )}
            {/* Tab switcher — non-WP only. Design first + default. */}
            {!IS_WORDPRESS && (
              <nav className="flex gap-1 bg-white/5 p-1 rounded-lg border border-white/10">
                {([
                  { id: 'design',         label: t.tabDesign  },
                  { id: 'contour',        label: t.tabContour },
                  { id: 'print-planning', label: t.tabPrint   },
                ] as { id: Tab; label: string }[]).map(tb => (
                  <button
                    key={tb.id}
                    onClick={() => tb.id === 'contour' ? void goToCut() : setTab(tb.id)}
                    className={`px-4 py-2 rounded-md text-xs font-bold uppercase tracking-widest transition-all ${
                      tab === tb.id
                        ? 'bg-nim-yellow text-nim-black shadow'
                        : 'text-white/40 hover:text-white/70'
                    }`}
                  >
                    {tb.label}
                  </button>
                ))}
              </nav>
            )}

            {/* Mode indicator — WP with active mode */}
            {IS_WORDPRESS && wpMode !== null && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-nim-yellow/10 border border-nim-yellow/30">
                <span className="text-xs font-bold uppercase tracking-widest text-nim-yellow">
                  {wpMode === 'single' ? t.modeSingle : wpMode === 'sheet' ? t.modeSheet : wpMode === 'upload' ? t.modeUpload : wpMode === 'flags' ? t.modeFlags : t.modeDesign}
                </span>
              </div>
            )}

            {/* Theme toggle — Luke (light side) vs Vader (dark side) */}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Switch to the light side (Luke)' : 'Switch to the dark side (Vader)'}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-lg border border-white/10 hover:border-white/30 transition-all flex items-center justify-center overflow-hidden"
            >
              <img
                src={theme === 'dark' ? '/luke-skywalker.svg' : '/darth-vader.svg'}
                alt={theme === 'dark' ? 'Luke Skywalker' : 'Darth Vader'}
                className="h-7 w-auto"
              />
            </button>

            {/* Language toggle — far right */}
            <button
              onClick={() => setLang(lang === 'en' ? 'sv' : 'en')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs font-bold text-white/40 hover:text-white/70 hover:border-white/20 transition-all uppercase tracking-widest"
            >
              {lang === 'en' ? 'SV' : 'EN'}
            </button>
          </div>
        </div>
      </header>

      {/* ── Main ── */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8">

        {/* Design editor — always mounted (hidden when inactive) so the design
            persists when you go to the cut dialog and back to keep editing. */}
        <div className={designActive ? '' : 'hidden'}>
          <DesignEditor
            ref={designRef}
            onComplete={handleDesignComplete}
            template={wpMode === 'template' && template ? template : undefined}
            bgColor={bgColor}
            onBgColorChange={setBgColor}
            onSaveTemplate={handleSaveTemplate}
            pairMode={wpMode === 'template' && template && template.shields.length === 2 ? pairMode : undefined}
            onPairModeChange={setPairMode}
            templateSizeMm={templateSizeMm}
            onTemplateSizeChange={handleTemplateSizeChange}
            saveDisabled={templateBusy}
            preset={preset}
          />
        </div>

        {/* Flag builder — kept mounted so going back from the editor keeps the choices. */}
        {IS_WORDPRESS && isFlagTool && (
          <div className={wpMode === 'flags' ? '' : 'hidden'}>
            <FlagBuilder onComplete={handleFlagsComplete} />
          </div>
        )}

        {/* ── WordPress: mode selection landing (reached via back arrow) ── */}
        {IS_WORDPRESS && wpMode === null && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] gap-8">
            <div className="text-center">
              <h1 className="text-2xl font-black text-white uppercase tracking-widest">{t.modeSelectTitle}</h1>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-6xl">
              {/* Upload your own image (first / leftmost) */}
              <button
                onClick={() => { setFlow('upload'); setWpMode('upload'); }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-nim-yellow hover:bg-nim-yellow/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-nim-yellow/10 border border-nim-yellow/20 flex items-center justify-center group-hover:bg-nim-yellow/20 transition-colors">
                  <svg className="w-8 h-8 text-nim-yellow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-nim-yellow transition-colors">{t.modeUpload}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modeUploadDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-nim-yellow transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>

              {/* Design your own */}
              <button
                onClick={() => { setFlow('single'); setWpMode('design'); }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-nim-yellow hover:bg-nim-yellow/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-nim-yellow/10 border border-nim-yellow/20 flex items-center justify-center group-hover:bg-nim-yellow/20 transition-colors">
                  <svg className="w-8 h-8 text-nim-yellow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-nim-yellow transition-colors">{t.modeSingle}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modeSingleDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-nim-yellow transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>

              {/* Kiss cut sheet */}
              <button
                onClick={() => { setFlow('sheet'); setWpMode('design'); }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-pink-400 hover:bg-pink-500/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center group-hover:bg-pink-500/20 transition-colors">
                  <svg className="w-8 h-8 text-pink-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-pink-400 transition-colors">{t.modeSheet}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modeSheetDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-pink-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>
              {/* Custom Peltor design — links to the dedicated Peltor product page */}
              <button
                onClick={() => { (window.top ?? window).location.href = PELTOR_PRODUCT_URL; }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-cyan-400 hover:bg-cyan-500/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center group-hover:bg-cyan-500/20 transition-colors">
                  <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 15v-3a8 8 0 0116 0v3" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 15a2 2 0 012-2h1v6H6a2 2 0 01-2-2v-2zM20 15a2 2 0 00-2-2h-1v6h1a2 2 0 002-2v-2z" />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-cyan-400 transition-colors">{t.modePeltor}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modePeltorDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-cyan-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>

              {/* Custom SteelSeries Arctis Nova design — links to its own product page */}
              <button
                onClick={() => { (window.top ?? window).location.href = ARCTIS_NOVA_PRODUCT_URL; }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-cyan-400 hover:bg-cyan-500/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center group-hover:bg-cyan-500/20 transition-colors">
                  <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <circle cx="7" cy="12" r="4.5" strokeWidth={1.5} />
                    <circle cx="17" cy="12" r="4.5" strokeWidth={1.5} />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-cyan-400 transition-colors">{t.modeArctisNova}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modeArctisNovaDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-cyan-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>

              {/* Flag sticker builder — links to its own product page (?tool=flaggor) */}
              <button
                onClick={() => { (window.top ?? window).location.href = FLAGS_PRODUCT_URL; }}
                className="group flex flex-col items-center gap-4 p-8 rounded-2xl border-2 border-white/10 bg-nim-darker hover:border-green-400 hover:bg-green-500/5 transition-all text-left"
              >
                <div className="w-16 h-16 rounded-xl bg-green-500/10 border border-green-500/20 flex items-center justify-center group-hover:bg-green-500/20 transition-colors">
                  <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 21V4m0 0h15l-2.5 5L19 14H4" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 14l8-10" />
                  </svg>
                </div>
                <div className="w-full">
                  <p className="text-base font-black text-white uppercase tracking-wider group-hover:text-green-400 transition-colors">{t.modeFlags}</p>
                  <p className="text-xs text-white/40 mt-1 leading-relaxed">{t.modeFlagsDesc}</p>
                </div>
                <div className="w-full flex justify-end">
                  <svg className="w-5 h-5 text-white/20 group-hover:text-green-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* ── WordPress: upload-only entry (upload → cut, no editor) ── */}
        {IS_WORDPRESS && wpMode === 'upload' && (
          <div className="p-4 sm:p-6">
            <UploadStart onReady={handleDesignComplete} />
          </div>
        )}

        {/* ── WordPress: cut dialog (post-design) ── */}
        {IS_WORDPRESS && wpMode === 'single' && cutDialog}

        {/* ── WordPress: sheet mode ── */}
        {IS_WORDPRESS && flow === 'sheet' && wpMode === 'sheet' && (
          <WordpressPrintPlanningTab
            items={sheetItems}
            onItemsChange={setSheetItems}
            onGoToDesign={goToDesign}
          />
        )}

        {/* ── Non-WordPress: tabs (design editor is the always-mounted block above) ── */}
        {!IS_WORDPRESS && tab === 'contour' && cutDialog}

        {!IS_WORDPRESS && tab === 'print-planning' && <PrintPlanningTab />}

      </main>

      {/* ── Footer — hidden in wordpress mode ── */}
      {!IS_WORDPRESS && (
        <footer className="border-t border-white/5 px-6 py-4 flex items-center justify-between text-xs text-white/20">
          <span>{t.footerLabel}</span>
          <a href="https://nimstick.se" target="_blank" rel="noreferrer" className="hover:text-white/40 transition-colors">
            nimstick.se ↗
          </a>
        </footer>
      )}
    </div>
    </LangContext.Provider>
  );
}

function StepLabel({ n, label, right }: { n: string; label: string; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-1">
      <span className="w-5 h-5 rounded-md bg-nim-yellow flex items-center justify-center text-nim-black text-xs font-black leading-none shrink-0">
        {n}
      </span>
      <span className="text-xs font-bold uppercase tracking-widest text-white">{label}</span>
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
}

function CutEmptyState({ title, hint, cta, onGoToDesign }: { title: string; hint: string; cta: string; onGoToDesign: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 text-center">
      <svg className="w-12 h-12 text-white/15" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
      <p className="text-base font-black text-white uppercase tracking-wider">{title}</p>
      <p className="text-sm text-white/40 max-w-sm leading-relaxed">{hint}</p>
      <button onClick={onGoToDesign} className="nim-btn-yellow mt-2">{cta}</button>
    </div>
  );
}
