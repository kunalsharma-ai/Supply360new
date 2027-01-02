'use client';
import { PasswordPolicy } from '@s360/contracts';
import { Check, KeyRound, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { Field, Notice, Strength } from '@/components/auth/fields';
import { whatIsWrong } from '@/components/console/session';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api } from '@/lib/api';

/** Opened with the one-time link of a Console admin. The token stands after the #, so it never reaches a server log. */
export default function ConsoleSetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    setToken(window.location.hash.slice(1));
    window.history.replaceState(null, '', '/console/set-password');
  }, []);
  const weak = PasswordPolicy.safeParse(password).error?.issues[0]?.message ?? null;
  const differs = again && again === password ? null : 'The two passwords are not the same';
  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (weak || differs) return setShakes((n) => n + 1);
    setError(null);
    if (token.length < 40)
      return setError('This link is not complete. Open it from your mail again, or ask for a new one.');
    setBusy(true);
    try {
      await api('/console/auth/set-password', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(whatIsWrong(err));
      setShakes((n) => n + 1);
    }
    setBusy(false);
  }
  if (done)
    return (
      <AuthFrame mood="good" tone="blue" picture={{ p: { id: 'ok', icon: <Check /> }, say: 'Done.' }}>
        <div role="status" className="flex flex-col items-center gap-3 text-center">
          <Title>Your password is set</Title>
          <p className="text-base text-muted">Sign in with it, and keep your phone at hand for the code.</p>
          <Button asChild variant="primary" size="lg" className="mt-3">
            <Link href="/console/login">Sign in to the Console</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  return (
    <AuthFrame
      mood={error || (tried && (weak || differs)) ? 'bad' : 'calm'}
      shakes={shakes}
      tone="blue"
      picture={{ p: { id: 'key', icon: <KeyRound /> }, say: 'A key for the Console.' }}
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <div>
          <Title>Choose your Console password</Title>
          <p className="mt-1.5 text-base text-muted">The link works once.</p>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={tried ? weak : null}
          ok={!!password && !weak}
          hint={<Strength value={password} />}
        />
        <Field
          id="again"
          label="Password again"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          error={tried ? differs : null}
          ok={!!again && !differs}
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Save the password
        </Button>
      </form>
    </AuthFrame>
  );
}
