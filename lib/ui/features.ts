// What is parked for now. Residents and admins come first (Dom, Dec 22); the crew and volunteer side stays in the code.
// Set NEXT_PUBLIC_SHOW_CREW=true to bring it back: crew and volunteer screens, dispatch, first-report approval as its
// own page, the Profile page with its volunteer switch, and logging bags at the older demo drop-offs.
// The server follows the same switch: while it is off, app/api/store refuses the calls only those screens make.
export const SHOW_CREW = process.env.NEXT_PUBLIC_SHOW_CREW === 'true';

// The cleaning service, built in steps and off until Dom turns each one on. The server follows the same switches.
/** 1.3: /crew, where a crew member logs and cleans with chalk numbers, and Settings > Crew. Set NEXT_PUBLIC_CREW_MODE=true. */
export const CREW_MODE = process.env.NEXT_PUBLIC_CREW_MODE === 'true';
/** 1.4 and 1.5: building labels, the filter by building and the building report. Set NEXT_PUBLIC_BUILDINGS=true. */
export const SHOW_BUILDINGS = process.env.NEXT_PUBLIC_BUILDINGS === 'true';
/** 1.7: handing a building to another company, and the private job sheet (/job). It needs buildings. Set NEXT_PUBLIC_HANDOVER=true. */
export const HANDOVER = SHOW_BUILDINGS && process.env.NEXT_PUBLIC_HANDOVER === 'true';
