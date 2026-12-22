// Drop-offs on the resident map: dog parks in Williamsburg and Greenpoint only (Dom, Dec 22). A list in the code, not in
// the database, so it can be tried on a preview without changing what the live app shows.
// Checked Dec 22, 2026 against park, council and local news pages. None of them says whether a park has a bin for bags.
import type { Point } from '@/lib/data/types';

export interface DogPark { id: string; name: string; where: string; point: Point }

export const DOG_PARKS: DogPark[] = [
  { id: 'park-mccarren', name: 'McCarren Park dog run', where: 'N 12th St and Driggs Ave', point: { lat: 40.72009, lng: -73.95289 } },
  { id: 'park-mcgolrick', name: 'McGolrick Park dog run', where: 'Driggs Ave and N Henry St', point: { lat: 40.72327, lng: -73.9436 } },
  { id: 'park-marsha-p-johnson', name: 'Marsha P. Johnson State Park dog run', where: 'Kent Ave and N 9th St', point: { lat: 40.72151, lng: -73.96091 } },
  { id: 'park-domino', name: 'Domino Park dog run', where: 'River St, by the water', point: { lat: 40.7132, lng: -73.96853 } },
  { id: 'park-marcy-green', name: 'Marcy Green dog run', where: 'Marcy Ave, near S 5th St', point: { lat: 40.70893, lng: -73.95743 } },
  { id: 'park-sternberg', name: 'Sternberg Park dog run', where: 'Leonard St, Montrose Ave to Boerum St', point: { lat: 40.70616, lng: -73.94668 } },
  { id: 'park-cooper', name: 'Cooper Park dog run', where: 'Morgan Ave and Sharon St', point: { lat: 40.71538, lng: -73.93595 } },
  // The sources place this one beside The Bellslip, with no address of its own, so the mark is on that building.
  { id: 'park-greenpoint-landing', name: 'Greenpoint Landing dog run', where: 'Beside The Bellslip, 1 Bell Slip', point: { lat: 40.73737, lng: -73.95858 } },
];
