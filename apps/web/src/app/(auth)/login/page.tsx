'use client';
import type { LoginResponse } from '@s360/contracts';
import { ArrowRight, Check, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthFrame, type Mood } from '@/components/auth/auth-frame';
import { Field, Notice } from '@/components/auth/fields';
import { useLook } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { greetSignIn } from '@/components/greetings/ask';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

/** Only same-site paths, so a crafted link cannot bounce the person to another site after sign-in. */
function safeNext(v: string | null) {
  return v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/';
}
const LAST = 's360-last-account';
const readLast = (): { tenant: string; email: string } | null => {
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null');
    return v && typeof v.tenant === 'string' && typeof v.email === 'string' ? v : null;
  } catch {
    return null;
  }
};
const writeLast = (v: { tenant: string; email: string } | null) => {
  try {
    if (v) localStorage.setItem(LAST, JSON.stringify(v));
    else localStorage.removeItem(LAST);
  } catch {
    /* storage unavailable */
  }
};
type Missing = Partial<Record<'tenant' | 'email' | 'password' | 'code', string>>;

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { look } = useLook();
  const [stage, setStage] = useState<'password' | 'mfa_setup' | 'mfa_challenge'>('password');
  const [f, setF] = useState({ tenant: '', email: '', password: '', code: '' });
  const [remember, setRemember] = useState(true);
  const [uri, setUri] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Missing>({});
  const [mood, setMood] = useState<Mood>('calm');
  const [shakes, setShakes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const last = readLast();
    if (last) setF((x) => ({ ...x, tenant: x.tenant || last.tenant, email: x.email || last.email }));
  }, []);
  useEffect(() => {
    // Only the first sign-in ever shows a code, so its library is not part of the page.
    if (uri)
      import('qrcode').then((m) => m.default.toDataURL(uri, { margin: 1, width: 192 })).then(setQr, () => setQr(null));
  }, [uri]);

  const bad = (message: string | null, fields: Missing = {}) => {
    setError(message);
    setMissing(fields);
    setMood('bad');
    setShakes((n) => n + 1);
    const first = Object.keys(fields)[0];
    if (first) form.current?.querySelector<HTMLInputElement>(`#${first}`)?.focus();
  };
  /** Typing again clears the red: the answer was about what stood there before. */
  const type = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setMissing((m) => ({ ...m, [k]: undefined }));
    if (mood === 'bad') {
      setMood('calm');
      setError(null);
    }
  };
  const said = (err: unknown) =>
    err instanceof ApiError
      ? err.status === 429
        ? 'Too many tries. Wait a minute, then try again.'
        : (err.problem.detail ?? err.message)
      : 'Samp360 DIY cannot be reached right now. Check your connection and try again.';

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    const gaps: Missing = {
      ...(f.tenant.trim() ? {} : { tenant: 'Enter your workspace' }),
      ...(f.email.trim() ? {} : { email: 'Enter your e-mail' }),
      ...(f.password ? {} : { password: 'Enter your password' }),
    };
    if (Object.keys(gaps).length) return bad(null, gaps);
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return bad(null, { email: 'That is not a full e-mail address' });
    setBusy(true);
    setError(null);
    setMood('calm');
    try {
      const r = await api<LoginResponse>('/auth/login', {
        method: 'POST',
        body: { tenant: f.tenant, email: f.email, password: f.password },
      });
      if (r.stage === 'mfa_setup') setUri(r.otpauthUri);
      if (r.stage !== 'session') setStage(r.stage);
      setF((x) => ({ ...x, password: '', code: '' }));
      setMood('good');
    } catch (err) {
      // A malformed workspace or address gets the same answer as a wrong one.
      if (err instanceof ApiError && err.status === 400) bad('Workspace, e-mail or password is wrong');
      else bad(said(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    const code = f.code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) return bad(null, { code: 'Enter the 6 digits from your app' });
    setBusy(true);
    setError(null);
    try {
      await api('/auth/mfa', { method: 'POST', body: { code, remember } });
      writeLast(remember ? { tenant: f.tenant.trim().toLowerCase(), email: f.email.trim().toLowerCase() } : null);
      setDone(true);
      setMood('good');
      if (look.welcome) greetSignIn();
      router.replace(safeNext(params.get('next')));
    } catch (err) {
      setBusy(false);
      bad(said(err));
      if (err instanceof ApiError && err.problem.code === 'session_invalid') setStage('password');
    }
  }

  const secret = uri ? new URL(uri).searchParams.get('secret') : null;
  const refused = mood === 'bad' && !!error;

  if (done)
    return (
      <AuthFrame mood="good" picture={{ p: { id: 'in', icon: <Check /> }, say: 'Welcome back.' }}>
        <div role="status" className="flex flex-col items-center gap-3 py-8 text-center">
          <Title big>You are in</Title>
          <p className="text-base text-muted">Opening your workspace.</p>
        </div>
      </AuthFrame>
    );

  return (
    <AuthFrame
      mood={mood}
      shakes={shakes}
      picture={
        stage === 'password'
          ? undefined
          : { p: { id: 'lock', icon: <LockKeyhole /> }, say: 'A code from your phone keeps others out.' }
      }
    >
      {stage === 'password' && (
        <form
          ref={form}
          onSubmit={submitPassword}
          className="grid items-start gap-x-4 gap-y-4 md:grid-cols-3 xl:grid-cols-[auto_1fr_1.25fr_1fr_auto]"
          noValidate
        >
          <div className="md:col-span-3 xl:col-span-1 xl:row-span-2 xl:pr-10">
            <Title big>Sign in</Title>
          </div>
          {error && (
            <div className="md:col-span-3 xl:order-last xl:col-span-3 xl:col-start-2">
              <Notice tone="bad">{error}</Notice>
            </div>
          )}
          <Field
            id="tenant"
            label="Workspace"
            autoComplete="organization"
            placeholder="your-workspace"
            value={f.tenant}
            onChange={type('tenant')}
            error={missing.tenant}
            refused={refused}
          />
          <Field
            id="email"
            label="Work e-mail"
            type="email"
            autoComplete="username"
            value={f.email}
            onChange={type('email')}
            error={missing.email}
            refused={refused}
          />
          <Field
            id="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            value={f.password}
            onChange={type('password')}
            error={missing.password}
            refused={refused}
          />
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2 text-sm md:col-span-3 xl:order-3 xl:col-start-2">
            <label className="flex min-h-8 cursor-pointer items-center gap-2.5 font-medium">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="size-5 accent-[var(--accent)]"
              />
              Remember me here
            </label>
            <Link href="/forgot" className="font-semibold text-accent hover:underline">
              Forgot password?
            </Link>
            <p className="text-muted">
              No account yet?{' '}
              <Link href="/signup" className="font-semibold text-accent hover:underline">
                Ask for one
              </Link>
            </p>
          </div>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full md:col-span-3 xl:order-2 xl:col-span-1 xl:mt-[1.7rem] xl:h-12 xl:w-auto"
            disabled={busy}
          >
            {busy ? (
              <>
                <Loader2 className="animate-spin" /> Checking
              </>
            ) : (
              <>
                Continue <ArrowRight />
              </>
            )}
          </Button>
        </form>
      )}
      {stage !== 'password' && (
        <form
          ref={form}
          onSubmit={submitCode}
          className="mx-auto grid max-w-5xl items-center gap-x-10 gap-y-5 lg:grid-cols-[1fr_auto_1fr]"
          noValidate
        >
          <div className={cn('space-y-4', stage !== 'mfa_setup' && 'lg:col-span-2')}>
            {error ? (
              <Notice tone="bad">{error}</Notice>
            ) : (
              mood === 'good' && <Notice tone="good">Password is right. One more step.</Notice>
            )}
            <Title>{stage === 'mfa_setup' ? 'Set up two-step sign-in' : 'Enter your code'}</Title>
            <p className="mt-1.5 text-base text-muted">
              {stage === 'mfa_setup'
                ? 'Scan this with an authenticator app, then enter the 6-digit code it shows.'
                : 'Open your authenticator app and enter the current 6-digit code.'}
            </p>
          </div>
          {stage === 'mfa_setup' && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-white p-4">
              {qr ? (
                <img src={qr} alt="QR code for your authenticator app" width={192} height={192} />
              ) : (
                <div className="size-48" />
              )}
              {secret && <code className="font-mono text-xs break-all text-slate-700">{secret}</code>}
            </div>
          )}
          <div className="space-y-4">
            <Field
              id="code"
              name="code"
              label="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              style={{ letterSpacing: '0.4em' }}
              value={f.code}
              onChange={type('code')}
              error={missing.code}
            />
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Verify and sign in
            </Button>
            <button
              type="button"
              className="block w-full text-center text-sm font-semibold text-accent hover:underline"
              onClick={() => {
                setStage('password');
                setMood('calm');
                setError(null);
              }}
            >
              Use another account
            </button>
          </div>
        </form>
      )}
    </AuthFrame>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
