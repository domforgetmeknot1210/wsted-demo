// The Feedback form's categories, and what counts as a comment worth saving.
import type { FeedbackKind } from '@/lib/data/types';
import { RULES } from './config';

export const FEEDBACK_KINDS: { value: FeedbackKind; label: string }[] = [
  { value: 'broken', label: 'Something isn’t working' },
  { value: 'idea', label: 'I have an idea' },
  { value: 'wrong_spot', label: 'A spot on the map is wrong' },
  { value: 'privacy', label: 'A question about privacy or a photo' },
  { value: 'other', label: 'Something else' },
];

export const feedbackLabel = (kind: FeedbackKind) => FEEDBACK_KINDS.find((k) => k.value === kind)?.label ?? 'Something else';

/** The comment as it is saved, or null when the category is unknown or there are no words. The server runs this too. */
export function cleanFeedback(input: { kind?: unknown; text?: unknown } | undefined): { kind: FeedbackKind; text: string } | null {
  const kind = FEEDBACK_KINDS.find((k) => k.value === input?.kind)?.value;
  const text = typeof input?.text === 'string' ? input.text.trim().slice(0, RULES.feedbackMaxLength) : '';
  return kind && text ? { kind, text } : null;
}
