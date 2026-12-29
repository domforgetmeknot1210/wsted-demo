import { errorText } from '@/components/admin/helpers';
import { lostCall } from '@/components/resident/helpers';

const ERRORS: Record<string, string> = {
  outside_area: 'That place is outside Williamsburg and Greenpoint.',
  rate_limited: 'That’s a lot of spots in one hour. Wait a little, then try again.',
  bad_photo: 'That photo couldn’t be used. Take another.',
  bad_transition: 'Someone else already closed this one.',
  not_found: 'This spot is no longer there.',
  forbidden: 'Your crew sign-in has ended. Sign in again.',
  passcode_required: 'Your crew sign-in has ended. Sign in again.',
  number_taken: 'That number was just used on another spot. Chalk the new number shown here, then take the photo again.',
};
export const crewError = (e: unknown) => (lostCall(e) ? 'No answer from WSTED. Your photo is still here.' : errorText(e, ERRORS, 'Something went wrong. Try again.'));
export const stillToSend = (n: number, side: 'Log' | 'Clean') => `Number ${n} is chalked, but its photo hasn’t been sent. Open ${side} and send that one first.`;
/** Said before the photo is taken, so nobody finds out only once it won't send. */
export const PLACE_HINT = {
  ok: null,
  locating: 'Finding where you are…',
  denied: 'Location is off for WSTED. Turn it on in your phone’s settings, or tap the map where you’re standing.',
  unavailable: 'Your phone can’t find where you are. Tap the map where you’re standing.',
} as const;
export const NO_PLACE = 'We can’t find you yet. Allow location, or tap the map where you’re standing.';
