/**
 * World flag catalogue for the flag builder.
 *
 * Flag artwork: the MIT-licensed `flag-icons` package (4:3 SVGs). Each SVG is
 * emitted as its own asset and only fetched when shown, so the catalogue costs
 * no bundle size beyond the URL table.
 */

export interface Flag {
  /** flag-icons code, e.g. "se", "gb-sct". */
  code: string;
  /** Display name in the requested language. */
  name: string;
  url: string;
}

const FLAG_URLS = import.meta.glob('../../node_modules/flag-icons/flags/4x3/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

/** Flags that are not regions Intl knows, with hand-written names. */
const EXTRA_NAMES: Record<string, { sv: string; en: string }> = {
  'gb-eng': { sv: 'England', en: 'England' },
  'gb-sct': { sv: 'Skottland', en: 'Scotland' },
  'gb-wls': { sv: 'Wales', en: 'Wales' },
  'gb-nir': { sv: 'Nordirland', en: 'Northern Ireland' },
  'es-ct': { sv: 'Katalonien', en: 'Catalonia' },
  'es-ga': { sv: 'Galicien', en: 'Galicia' },
  'es-pv': { sv: 'Baskien', en: 'Basque Country' },
  'iq-kr': { sv: 'Kurdistan', en: 'Kurdistan' },
  arab: { sv: 'Arabförbundet', en: 'Arab League' },
  eu: { sv: 'EU', en: 'EU' },
  un: { sv: 'FN', en: 'United Nations' },
};

/** Organisation/placeholder flags nobody combines on a sticker. */
const EXCLUDED = new Set(['xx', 'afu', 'asean', 'cefta', 'eac', 'nato', 'pc', 'bq-bo', 'bq-se', 'pt-20', 'pt-30', 'sh-ac', 'sh-hl', 'sh-ta']);

export type FlagLang = 'sv' | 'en';

/** Display name for a flag code, or null when no readable name exists. */
export function flagName(code: string, lang: FlagLang): string | null {
  const extra = EXTRA_NAMES[code];
  if (extra) return extra[lang];
  if (!/^[a-z]{2}$/.test(code)) return null;
  try {
    const name = new Intl.DisplayNames([lang], { type: 'region' }).of(code.toUpperCase());
    // Unknown regions echo the code back.
    return name && name.toUpperCase() !== code.toUpperCase() ? name : null;
  } catch {
    return null;
  }
}

/** Code from a glob key like "/node_modules/flag-icons/flags/4x3/gb-sct.svg". */
export function codeFromPath(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.svg$/, '');
}

/** All usable flags, sorted by name in the given language. */
export function listFlags(lang: FlagLang, urls: Record<string, string> = FLAG_URLS): Flag[] {
  const collator = new Intl.Collator(lang);
  return Object.entries(urls)
    .map(([path, url]) => ({ code: codeFromPath(path), url }))
    .filter(f => !EXCLUDED.has(f.code))
    .flatMap(f => {
      const name = flagName(f.code, lang);
      return name ? [{ ...f, name }] : [];
    })
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Case/diacritic-insensitive search on name or code. */
export function searchFlags(flags: readonly Flag[], query: string): Flag[] {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const q = norm(query.trim());
  if (!q) return [...flags];
  return flags.filter(f => norm(f.name).includes(q) || f.code === q);
}
