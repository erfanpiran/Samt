import type { DialogLanguage, SaveCsvResult } from '../shared/bridge';
import { getBridge } from './bridge';

/** Saves a UTF-8 CSV via the narrow Electron save dialog, or triggers a browser download fallback. */
export async function saveCsvFile(language: DialogLanguage, suggestedName: string, csv: string): Promise<SaveCsvResult> {
  const bridge = getBridge();
  if (bridge?.saveCsv) {
    return bridge.saveCsv(language, suggestedName, csv);
  }
  try {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = suggestedName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { status: 'saved', fileName: suggestedName, bytes: blob.size };
  } catch {
    return { status: 'error', code: 'write-failed' };
  }
}
