// Crew photos whose chalk doesn't match the tap. In the samples build only: anywhere else this page doesn't exist.
import { notFound } from 'next/navigation';
import { ChalkReview } from '@/components/admin/ChalkReview';
import { PHOTO_CHECK_SAMPLES } from '@/lib/ui/features';

export default function ChalkPage() {
  if (!PHOTO_CHECK_SAMPLES) notFound();
  return <ChalkReview />;
}
