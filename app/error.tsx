'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function SegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">College Rentals could not load</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Something interrupted the page before it could be displayed. Try loading it again.
        </p>
        <button
          onClick={() => reset()}
          className="mt-6 rounded-lg bg-blue-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-800"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
