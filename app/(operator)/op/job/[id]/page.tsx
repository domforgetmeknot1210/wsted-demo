import { Suspense } from 'react';
import { JobView } from '@/components/operator/JobView';

// In this Next.js version route params arrive as a Promise.
async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobView id={id} />;
}

export default function JobPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-md p-5 text-sm text-quiet">Loading…</main>}>
      <Resolved params={params} />
    </Suspense>
  );
}
