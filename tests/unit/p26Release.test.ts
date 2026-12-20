import { describe, expect, it } from 'vitest';
import { SCIENTIST_QUOTES, formatDeathYear, pickRandomQuoteIndex } from '../../src/core/data/quotes';
import { AUTHOR_PROFILE } from '../../src/shared/author';
import { mergePersisted, useLabStore } from '../../src/state/labStore';

describe('Stage P26 — quotes, author profile & launch preference', () => {
  it('loads 250 complete bilingual scientist quotes with numeric death years', () => {
    expect(SCIENTIST_QUOTES).toHaveLength(250);
    const ids = new Set<string>();
    for (const q of SCIENTIST_QUOTES) {
      expect(q.id).toBeTruthy();
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      expect(q.author.en.trim().length).toBeGreaterThan(0);
      expect(q.author.fa.trim().length).toBeGreaterThan(0);
      expect(q.text.en.trim().length).toBeGreaterThan(0);
      expect(q.text.fa.trim().length).toBeGreaterThan(0);
      expect(Number.isFinite(q.deathYear)).toBe(true);
    }
  });

  it('formats BCE and CE death years cleanly in English and Persian', () => {
    expect(formatDeathYear(-212)).toEqual({ en: 'd. 212 BCE', fa: 'درگذشته ۲۱۲ پ.م' });
    expect(formatDeathYear(1630)).toEqual({ en: 'd. 1630', fa: 'درگذشته ۱۶۳۰' });
  });

  it('picks a distinct random quote index when multiple entries exist', () => {
    expect(pickRandomQuoteIndex(1, 0, () => 0)).toBe(0);
    expect(pickRandomQuoteIndex(5, 2, () => 0.41)).toBe(3);
  });

  it('locks SAMT author profile with plain contact URLs (poem removed in P27)', () => {
    expect(AUTHOR_PROFILE.appNameEn).toBe('SAMT');
    expect(AUTHOR_PROFILE.appNameFa).toBe('سمت');
    expect(AUTHOR_PROFILE.nameEn).toBe('Erfan Piran');
    expect(AUTHOR_PROFILE.nameFa).toBe('عرفان پیران');
    expect(AUTHOR_PROFILE.githubUrl).toBe('https://github.com/erfanpiran/Samt');
    expect(AUTHOR_PROFILE.telegramUrl).toBe('https://t.me/nightmilitant');
    expect(AUTHOR_PROFILE.email).toBe('erfanpiran588@gmail.com');
  });

  it('defaults showLaunchScreen to true and persists boolean values', () => {
    const base = useLabStore.getState();
    expect(mergePersisted({}, base).showLaunchScreen).toBe(true);
    expect(mergePersisted({ showLaunchScreen: false }, base).showLaunchScreen).toBe(false);
    expect(mergePersisted({ showLaunchScreen: 'invalid' }, base).showLaunchScreen).toBe(true);
  });
});
