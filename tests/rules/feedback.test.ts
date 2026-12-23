import { describe, expect, it } from 'vitest';
import { cleanFeedback, FEEDBACK_KINDS, feedbackLabel } from '@/lib/rules/feedback';
import { RULES } from '@/lib/rules/config';

describe('feedback', () => {
  it('keeps a known category and trims the comment', () => {
    expect(cleanFeedback({ kind: 'idea', text: '  More bins  ' })).toEqual({ kind: 'idea', text: 'More bins' });
  });
  it('refuses an unknown category, an empty comment or no input', () => {
    expect(cleanFeedback({ kind: 'spam', text: 'x' })).toBeNull();
    expect(cleanFeedback({ kind: 'idea', text: '   ' })).toBeNull();
    expect(cleanFeedback({ kind: 'idea', text: 5 })).toBeNull();
    expect(cleanFeedback(undefined)).toBeNull();
  });
  it('cuts a comment that is too long, and saves nothing but the two fields', () => {
    const clean = cleanFeedback({ kind: 'other', text: 'a'.repeat(5000), userId: 'someone' } as never)!;
    expect(clean.text).toHaveLength(RULES.feedbackMaxLength);
    expect(Object.keys(clean).sort()).toEqual(['kind', 'text']);
  });
  it('has words for every category', () => {
    for (const k of FEEDBACK_KINDS) expect(feedbackLabel(k.value)).toBe(k.label);
  });
});
