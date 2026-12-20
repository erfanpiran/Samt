import { describe, expect, it } from 'vitest';
import { LANGUAGES, LANGUAGE_DIRECTION, MESSAGES, en, fa, formatMessage } from '../../src/ui/i18n/messages';

describe('i18n resources', () => {
  it('Persian and English define exactly the same keys', () => {
    expect(Object.keys(fa).sort()).toEqual(Object.keys(en).sort());
  });

  it('has no empty strings and keeps placeholders consistent', () => {
    for (const language of LANGUAGES) {
      for (const [key, value] of Object.entries(MESSAGES[language])) {
        expect(value.trim().length, `${language}:${key}`).toBeGreaterThan(0);
      }
    }
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();
      expect(placeholders(fa[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it('Persian strings contain Persian letters (not accidental English copies) for user-facing labels', () => {
    const persian = /[\u0600-\u06FF]/;
    for (const key of ['app.title', 'tools.title', 'inspector.title', 'view.reset', 'error.webglBody'] as const) {
      expect(fa[key]).toMatch(persian);
    }
  });

  it('declares the text direction of each language', () => {
    expect(LANGUAGE_DIRECTION.fa).toBe('rtl');
    expect(LANGUAGE_DIRECTION.en).toBe('ltr');
  });

  it('formats placeholders and leaves unknown ones visible', () => {
    expect(formatMessage('stage {stage}', { stage: 'P03' })).toBe('stage P03');
    expect(formatMessage('stage {missing}', { stage: 'P03' })).toBe('stage {missing}');
  });
});
