'use client';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { whatIsWrong } from '@/components/console/session';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';

/** Opened by the Master Console with a code after the #, which works once and within a minute. */
export default function ConsoleOpenPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    const code = window.location.hash.slice(1);
    window.history.replaceState(null, '', '/console/open');
    api('/console/auth/open', { method: 'POST', body: { code } }).then(
      () => {
        qc.removeQueries({ queryKey: ['console'] });
        router.replace('/console');
      },
      (e: unknown) =>
        setError(
          e instanceof ApiError && e.status === 401
            ? 'It works once, and only for a minute. Go back to the Master Console and open this Console again.'
            : whatIsWrong(e),
        ),
    );
  }, [qc, router]);
  return (
    <AuthFrame
      tone="blue"
      mood={error ? 'bad' : 'calm'}
      picture={{
        p: error ? { id: 'lock', icon: <LockKeyhole /> } : { id: 'shield', icon: <ShieldCheck /> },
        say: 'The control room of Samp360 DIY.',
      }}
    >
      <div role="status" className="space-y-3">
        <Title>{error ? 'This way in has run out' : 'Opening the Console'}</Title>
        <p className="text-base text-muted">{error ?? 'You are signed in from the Master Console.'}</p>
        {error && (
          <Button asChild className="mt-3">
            <Link href="/console/login">
              <ArrowRight /> Sign in here instead
            </Link>
          </Button>
        )}
      </div>
    </AuthFrame>
  );
}
