import type { Metadata } from 'next';
import { Faq } from '@/components/resident/Faq';

export const metadata: Metadata = { title: 'Questions' };

export default function FaqPage() {
  return <Faq />;
}
