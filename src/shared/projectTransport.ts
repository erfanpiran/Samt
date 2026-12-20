/** OS capabilities accept data, never renderer-supplied paths. */
export const PROJECT_MAX_BYTES = 2 * 1024 * 1024;
export interface CaptureRect { x: number; y: number; width: number; height: number }
export type ProjectAction = 'new' | 'open' | 'adopt' | 'save' | 'save-as' | 'confirm' | 'export' | 'recovery-save' | 'recovery-open' | 'dirty';
export interface ProjectRequest {
  action: ProjectAction; language: 'fa' | 'en'; json?: string; token?: string;
  markdown?: string; csv?: string; rect?: CaptureRect; dirty?: boolean;
}
export type ProjectResult = { status: 'saved' | 'opened'; fileName: string; json?: string; token?: string }
  | { status: 'save' | 'discard' | 'canceled' | 'busy' | 'ok' }
  | { status: 'error'; code: string };
/** Reject common pasted credentials, including credentials in source URLs. Never log the rejected text. */
export function hasCredentials(text: string): boolean {
  return /\b(?:sk-[a-zA-Z0-9_-]{16,}|gh[pousr]_[a-zA-Z0-9]{16,}|Bearer\s+\S{8,})|(?:api[_-]?key|(?:access[_-]?)?token|password|secret)\s*[=:]\s*["']?[^\s"',}]{4,}|https?:\/\/[^\s/]+:[^\s/]+@/i.test(text);
}
