'use client';
import { KeyRound, Loader2, Mail, Send } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { Field, Notice } from '@/components/auth/fields';
import { useWays } from '@/components/auth/oidc';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';

export default function ForgotPage() {
  const [tenant, setTenant] = useState('');
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const ways = useWays();
  const asksWorkspace = ways.isError || ways.data?.emailOnly === false;
  const badTenant = !asksWorkspace || /^[a-z0-9-]{2,40}$/i.test(tenant.trim()) ? null : 'Enter your workspace';
  const badEmail = /^\S+@\S+\.\S+$/.test(email.trim()) ? null : 'Enter your full e-mail address';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (badTenant || badEmail) return setShakes((n) => n + 1);
    setBusy(true);
    setError(null);
    try {
      await api('/auth/forgot', { method: 'POST', body: asksWorkspace ? { tenant, email } : { email } });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Too many tries. Wait a minute, then try again.'
          : 'Samp360 DIY cannot be reached right now. Try again in a moment.',
      );
      setShakes((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame
      mood={error || (tried && !sent && (badTenant || badEmail)) ? 'bad' : 'calm'}
      shakes={shakes}
      tone="blue"
      picture={
        sent
          ? { p: { id: 'mail', icon: <Mail /> }, say: 'Look in your mail.' }
          : { p: { id: 'key', icon: <KeyRound /> }, say: 'It happens to everyone.' }
      }
    >
      {sent ? (
        <div role="status" className="flex flex-col items-center gap-3 text-center">
          <Title>Thank you</Title>
          <p className="text-base text-muted">
            If there is an account for this address, help is on its way. Look in your mail for a link; it works for 30
            minutes. Some workspaces do not send mail: there an admin has been told and gives you a link.
          </p>
          <Button asChild variant="primary" size="lg" className="mt-3">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          <div>
            <Title>Forgot your password?</Title>
            <p className="mt-1.5 text-base text-muted">Say who you are and choose a new one through a link.</p>
          </div>
          {error && <Notice tone="bad">{error}</Notice>}
          {asksWorkspace && (
            <Field
              id="tenant"
              label="Workspace"
              autoComplete="organization"
              placeholder="your-workspace"
              value={tenant}
              onChange={(e) => setTenant(e.target.value)}
              error={tried ? badTenant : null}
            />
          )}
          <Field
            id="email"
            label="Work e-mail"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={tried ? badEmail : null}
          />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || ways.isLoading}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />} Send me a link
          </Button>
          <p className="text-center text-sm">
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthFrame>
  );
}
