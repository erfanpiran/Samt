import { PROJECT_MAX_BYTES, hasCredentials } from '../../src/shared/projectTransport';

const SAFE_CSV_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,75}\.csv$/;
export const MAX_CSV_BYTES = 8 * PROJECT_MAX_BYTES;

/** Validates renderer CSV export input: safe basename only (never a directory path), bounded UTF-8, no credentials. */
export function validCsvExportInput(language: unknown, suggestedName: unknown, csv: unknown): {
  readonly language: 'fa' | 'en';
  readonly suggestedName: string;
  readonly csv: string;
  readonly bytes: number;
} | null {
  if (language !== 'fa' && language !== 'en') return null;
  if (typeof suggestedName !== 'string' || suggestedName.includes('..') || !SAFE_CSV_NAME_RE.test(suggestedName)) return null;
  if (typeof csv !== 'string') return null;
  const bytes = Buffer.byteLength(csv, 'utf8');
  if (bytes === 0 || bytes > MAX_CSV_BYTES) return null;
  if (hasCredentials(csv)) return null;
  return { language, suggestedName, csv, bytes };
}
