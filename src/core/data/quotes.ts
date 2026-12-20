import rawQuotes from './scientist-quotes.json';

export interface ScientistQuote {
  readonly id: string;
  readonly author: {
    readonly en: string;
    readonly fa: string;
  };
  readonly deathYear: number;
  readonly text: {
    readonly en: string;
    readonly fa: string;
  };
}

interface QuoteCatalogFile {
  readonly schemaVersion: string;
  readonly count: number;
  readonly quotes: readonly ScientistQuote[];
}

const catalog = rawQuotes as QuoteCatalogFile;

export const SCIENTIST_QUOTES: readonly ScientistQuote[] = catalog.quotes;

export function pickRandomQuoteIndex(length: number, excludeIndex = -1, rand: () => number = Math.random): number {
  if (length <= 1) return 0;
  let idx = Math.floor(rand() * length);
  if (idx === excludeIndex) idx = (idx + 1) % length;
  return Math.max(0, Math.min(length - 1, idx));
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

function toPersianDigits(text: string): string {
  return text.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

/** Formats negative deathYear as BCE / پ.م and positive deathYear as CE year. */
export function formatDeathYear(deathYear: number): { readonly en: string; readonly fa: string } {
  if (deathYear < 0) {
    const abs = String(Math.abs(Math.trunc(deathYear)));
    return {
      en: `d. ${abs} BCE`,
      fa: `درگذشته ${toPersianDigits(abs)} پ.م`,
    };
  }
  const yr = String(Math.trunc(deathYear));
  return {
    en: `d. ${yr}`,
    fa: `درگذشته ${toPersianDigits(yr)}`,
  };
}
