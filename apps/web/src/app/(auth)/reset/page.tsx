'use client';
import { PasswordPolicy } from '@s360/contracts';
import { Check, KeyRound, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { Field, Notice, Strength } from '@/components/auth/fields';
import { keepLink, useWays } from '@/components/auth/oidc';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';

/** Opened with a one-time link. The token stands after the #, so it never reaches a server log. */
export default function ResetPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const ways = useWays();
  useEffect(() => {
    setToken(window.location.hash.slice(1));
    window.history.replaceState(null, '', '/reset');
  }, []);
  const weak = PasswordPolicy.safeParse(password).error?.issues[0]?.message ?? null;
  const differs = again === password && again ? null : 'The two passwords are not the same';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (weak || differs) return setShakes((n) => n + 1);
    setBusy(true);
    setError(null);
    try {
      await api('/auth/reset', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.status === 400
            ? 'This link has been used already or has run out. Ask for a new one.'
            : (err.problem.detail ?? err.message)
          : 'Samp360 DIY cannot be reached right now.',
      );
      setShakes((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  if (done || token === '')
    return (
      <AuthFrame
        mood={done ? 'good' : 'calm'}
        tone="blue"
        picture={
          done
            ? { p: { id: 'ok', icon: <Check /> }, say: 'Done.' }
            : { p: { text: '?' }, say: 'This link does not work any more.' }
        }
      >
        <div role="status" className="flex flex-col items-center gap-3 text-center">
          <Title>{done ? 'Your new password is set' : 'This link is not complete'}</Title>
          <p className="text-base text-muted">
            {done
              ? 'You were signed out everywhere. Sign in with the new password and the code from your authenticator app.'
              : 'Open the link from your mail again, or ask for a new one.'}
          </p>
          <Button asChild variant="primary" size="lg" className="mt-3">
            <Link href={done ? '/login' : '/forgot'}>{done ? 'Sign in' : 'Ask for a new link'}</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  return (
    <AuthFrame
      mood={error || (tried && (weak || differs)) ? 'bad' : 'calm'}
      shakes={shakes}
      tone="blue"
      picture={{ p: { id: 'key', icon: <KeyRound /> }, say: 'A new key for your account.' }}
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <div>
          <Title>Choose a new password</Title>
          <p className="mt-1.5 text-base text-muted">The link works once.</p>
        </div>
        {error && (
          <Notice tone="bad">
            <span>
              {error}{' '}
              <Link href="/forgot" className="underline">
                New link
              </Link>
            </span>
          </Notice>
        )}
        <Field
          id="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={tried ? weak : null}
          ok={!!password && !weak}
          hint={<Strength value={password} />}
        />
        <Field
          id="again"
          label="New password again"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          error={tried ? differs : null}
          ok={!!again && !differs}
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Save the new password
        </Button>
        {ways.data?.buttons.map((b) => (
          <Button key={b.id} asChild size="lg" className="w-full">
            {/* The same link shows that the account is theirs, so no password has to be chosen. */}
            <a href={`/api/v1/auth/oidc/start?button=${encodeURIComponent(b.id)}`} onClick={() => keepLink(token)}>
              Or continue with {b.name}
            </a>
          </Button>
        ))}
      </form>
    </AuthFrame>
  );
}
