'use client';
import type { LoginResponse } from '@s360/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LockKeyhole, Loader2, ShieldCheck } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { Field, Notice } from '@/components/auth/fields';
import { whatIsWrong } from '@/components/console/session';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';

/** Only pages of the Console, so a crafted link leads nowhere else. */
const safeNext = (v: string | null) => (v && /^\/console(\/[\w/-]*)?$/.test(v) ? v : '/console');

function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [stage, setStage] = useState<'password' | LoginResponse['stage']>('password');
  const [uri, setUri] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [f, setF] = useState({ email: '', password: '', code: '' });
  const [error, setError] = useState<string | null>(null);
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const codes = stage === 'mfa_setup' || stage === 'mfa_challenge';
  useEffect(() => {
    if (uri)
      import('qrcode').then((m) => m.default.toDataURL(uri, { margin: 1, width: 192 })).then(setQr, () => setQr(null));
  }, [uri]);
  const type = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setError(null);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (codes) {
        await api('/console/auth/code', { method: 'POST', body: { code: f.code.replace(/\s/g, '') } });
        qc.removeQueries({ queryKey: ['console'] });
        router.replace(safeNext(params.get('next')));
        return;
      }
      const r = await api<LoginResponse>('/console/auth/login', {
        method: 'POST',
        body: { email: f.email, password: f.password },
      });
      setUri(r.stage === 'mfa_setup' ? r.otpauthUri : null);
      setStage(r.stage);
      setF((x) => ({ ...x, password: '', code: '' }));
    } catch (err) {
      const s = err instanceof ApiError ? err.status : 0;
      if (s === 401 && err instanceof ApiError && err.problem.code === 'session_invalid') setStage('password');
      setError(
        s === 404
          ? 'The Console is not switched on here'
          : s === 429
            ? 'Too many tries. Wait a minute, then try again.'
            : s === 400
              ? codes
                ? 'Enter the 6 digits from your app'
                : 'E-mail or password is wrong'
              : whatIsWrong(err),
      );
      setShakes((n) => n + 1);
    }
    setBusy(false);
  }
  const secret = uri ? new URL(uri).searchParams.get('secret') : null;
  return (
    <AuthFrame
      tone="blue"
      mood={error ? 'bad' : 'calm'}
      shakes={shakes}
      picture={{
        p: codes ? { id: 'lock', icon: <LockKeyhole /> } : { id: 'shield', icon: <ShieldCheck /> },
        say: codes ? 'A code from your phone keeps others out.' : 'The control room of Samp360 DIY.',
      }}
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <div>
          <Title>
            {codes ? (stage === 'mfa_setup' ? 'Set up two-step sign-in' : 'Enter your code') : 'Console Admin'}
          </Title>
          <p className="mt-1.5 text-base text-muted">
            {codes
              ? stage === 'mfa_setup'
                ? 'Scan this with an authenticator app, then enter the 6-digit code it shows.'
                : 'Open your authenticator app and enter the current 6-digit code.'
              : 'For the team that runs Samp360 DIY. Your workspace account does not work here.'}
          </p>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        {codes ? (
          <>
            {stage === 'mfa_setup' && (
              <div className="mx-auto flex w-fit flex-col items-center gap-2 rounded-2xl border border-border bg-white p-4">
                {qr ? (
                  <img src={qr} alt="QR code for your authenticator app" width={192} height={192} />
                ) : (
                  <div className="size-48" />
                )}
                {secret && <code className="font-mono text-xs break-all text-slate-700">{secret}</code>}
              </div>
            )}
            <Field
              id="code"
              label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              autoFocus
              style={{ letterSpacing: '0.4em' }}
              value={f.code}
              onChange={type('code')}
              refused={!!error}
            />
          </>
        ) : (
          <>
            <Field
              id="email"
              label="E-mail"
              type="email"
              autoComplete="username"
              value={f.email}
              onChange={type('email')}
              refused={!!error}
            />
            <Field
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              value={f.password}
              onChange={type('password')}
              refused={!!error}
            />
          </>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : codes ? <ShieldCheck /> : <ArrowRight />}
          {codes ? 'Verify and open the Console' : 'Continue'}
        </Button>
      </form>
    </AuthFrame>
  );
}

export default function ConsoleLoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
