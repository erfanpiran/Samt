import { useCallback } from 'react';
import { useLabStore } from '../../state/labStore';
import { MESSAGES, LANGUAGE_DIRECTION, formatMessage, type Language, type MessageKey } from './messages';

export type Translate = (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;

export function useI18n(): { t: Translate; language: Language; dir: 'rtl' | 'ltr' } {
  const language = useLabStore((state) => state.language);
  const t = useCallback<Translate>((key, params) => formatMessage(MESSAGES[language][key], params), [language]);
  return { t, language, dir: LANGUAGE_DIRECTION[language] };
}
