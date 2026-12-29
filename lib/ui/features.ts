// What is parked for now. Residents and admins come first (Dom, Dec 22); the crew and volunteer side stays in the code.
// Set NEXT_PUBLIC_SHOW_CREW=true to bring it back: crew and volunteer screens, dispatch, first-report approval as its
// own page, the Profile page with its volunteer switch, and logging bags at the older demo drop-offs.
// The server follows the same switch: while it is off, app/api/store refuses the calls only those screens make.
export const SHOW_CREW = process.env.NEXT_PUBLIC_SHOW_CREW === 'true';

// The photo check and the 311 draft on the admin side, with made-up spots and saved answers (lib/seed/photoSamples.ts).
// It needs both settings, so it can't show on the live app or a preview, which use the shared database. No AI service is
// connected and nothing goes to 311. Try it with: pnpm dev:samples
export const PHOTO_CHECK_SAMPLES = process.env.NEXT_PUBLIC_PHOTO_CHECK === 'samples' && process.env.NEXT_PUBLIC_DATA === 'local';
