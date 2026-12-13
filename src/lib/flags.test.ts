import { describe, it, expect } from 'vitest';
import { codeFromPath, flagName, listFlags, searchFlags } from './flags';

describe('flagName', () => {
  it('uses Intl region names', () => {
    expect(flagName('se', 'sv')).toBe('Sverige');
    expect(flagName('de', 'en')).toBe('Germany');
  });
  it('uses hand-written names for sub-national flags', () => {
    expect(flagName('gb-sct', 'sv')).toBe('Skottland');
  });
  it('returns null for unknown codes', () => {
    expect(flagName('zz-qq', 'sv')).toBeNull();
  });
});

describe('listFlags', () => {
  it('includes real countries, drops organisation flags, sorts by name', () => {
    const flags = listFlags('sv');
    const codes = flags.map(f => f.code);
    expect(codes).toEqual(expect.arrayContaining(['se', 'de', 'us', 'ba', 'in', 'cg', 'gb-eng']));
    expect(codes).not.toContain('nato');
    expect(codes).not.toContain('xx');
    expect(flags.length).toBeGreaterThan(230);
    const names = flags.map(f => f.name);
    expect(names).toEqual([...names].sort(new Intl.Collator('sv').compare));
  });

  it('builds from an injected URL table', () => {
    const flags = listFlags('sv', { '/x/4x3/se.svg': 'se.svg', '/x/4x3/nato.svg': 'n.svg' });
    expect(flags).toEqual([{ code: 'se', name: 'Sverige', url: 'se.svg' }]);
  });
});

describe('searchFlags', () => {
  const flags = listFlags('sv');
  it('matches names ignoring case and diacritics', () => {
    expect(searchFlags(flags, 'osterrike').map(f => f.code)).toContain('at');
    expect(searchFlags(flags, 'SVER').map(f => f.code)).toEqual(['se']);
  });
  it('matches an exact code', () => {
    expect(searchFlags(flags, 'de').map(f => f.code)).toContain('de');
  });
  it('returns everything for an empty query', () => {
    expect(searchFlags(flags, '  ')).toHaveLength(flags.length);
  });
});

it('codeFromPath strips folder and extension', () => {
  expect(codeFromPath('/node_modules/flag-icons/flags/4x3/gb-sct.svg')).toBe('gb-sct');
});
