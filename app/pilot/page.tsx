import type { Metadata } from 'next';
import { Pilot } from '@/components/pilot/Pilot';

// Outside /r on purpose: a building manager who opens a shared link should not have to agree to the terms for logging waste.
export const metadata: Metadata = {
  title: 'WSTED for buildings and the City',
  description: 'A weekly dog waste clean-up we’re piloting for apartment buildings in Williamsburg, with photos and a log of every round.',
};

export default function PilotPage() {
  return <Pilot />;
}
