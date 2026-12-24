// What is parked for now. Residents and admins come first (Dom, Dec 22); the crew and volunteer side stays in the code.
// Set NEXT_PUBLIC_SHOW_CREW=true to bring it back: crew and volunteer screens, dispatch, first-report approval as its
// own page, the Profile page with its volunteer switch, and logging bags at the older demo drop-offs.
// The server follows the same switch: while it is off, app/api/store refuses the calls only those screens make.
export const SHOW_CREW = process.env.NEXT_PUBLIC_SHOW_CREW === 'true';
