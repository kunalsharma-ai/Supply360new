'use client';
import { PasswordPolicy, SignupRequest } from '@s360/contracts';
import { ArrowLeft, ArrowRight, Check, Loader2, LockKeyhole, Send } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthFrame, type Mood } from '@/components/auth/auth-frame';
import { Field, Notice, Strength } from '@/components/auth/fields';
import { FreeAccount, OidcButtons, useWays } from '@/components/auth/oidc';
import { Button } from '@/components/ui/button';
import { Label, Select } from '@/components/ui/input';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';
import { COUNTRY_CODES } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName } from '@/lib/ingestion';

const STEPS = ['About you', 'Your workspace', 'Password'] as const;
const EMPTY = {
  name: '',
  email: '',
  phone: '',
  designation: '',
  country: '',
  tenant: '',
  note: '',
  password: '',
  again: '',
  agree: false,
};
type Form = typeof EMPTY;
type Key = keyof Form;
const ON_STEP: Key[][] = [
  ['name', 'email', 'phone', 'designation', 'country'],
  ['tenant', 'note'],
  ['password', 'again', 'agree'],
];

/** The same rules the server uses, in words for one field. */
function wrong(k: Key, f: Form): string | null {
  if (k === 'agree') return f.agree ? null : 'Tick this to go on';
  if (k === 'again') return f.again && f.again === f.password ? null : 'The two passwords are not the same';
  if (k === 'password') return PasswordPolicy.safeParse(f.password).error?.issues[0]?.message ?? null;
  if (k === 'tenant')
    return SignupRequest.shape.tenant.safeParse(f.tenant).success
      ? null
      : 'Small letters, digits and dashes only, such as my-company';
  if (k === 'country') return null;
  return SignupRequest.shape[k].safeParse(f[k]).error?.issues[0]?.message ?? null;
}

/** The value once it has not changed for a moment. */
function useSlow(v: string, ms: number) {
  const [slow, setSlow] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setSlow(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return slow;
}

export default function SignupPage() {
  const [f, setF] = useState<Form>(EMPTY);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState<Partial<Record<Key, boolean>>>({});
  const [mood, setMood] = useState<Mood>('calm');
  const [shakes, setShakes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const registerUrl = useWays().data?.registerUrl;
  const form = useRef<HTMLFormElement>(null);
  // The server and the browser may name a country differently, so the browser alone makes the list.
  const [countries, setCountries] = useState<{ c: string; name: string }[]>([]);
  useEffect(
    () =>
      setCountries(
        COUNTRY_CODES.map((c) => ({ c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name)),
      ),
    [],
  );

  const put = <K extends Key>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setError(null);
    setMood('calm');
  };
  const field = (k: Exclude<Key, 'agree'>) => ({
    id: k,
    name: k,
    value: f[k],
    onChange: (e: { target: { value: string } }) => put(k, e.target.value),
    // A moment later, so that a message that opens does not move what is being pressed right now.
    onBlur: () => void setTimeout(() => f[k] && setSeen((s) => ({ ...s, [k]: true })), 250),
    error: seen[k] ? wrong(k, f) : null,
    ok: !!f[k] && !wrong(k, f),
  });

  async function next(e: FormEvent) {
    e.preventDefault();
    const keys = ON_STEP[step]!;
    const bad = keys.filter((k) => wrong(k, f));
    if (bad.length) {
      setSeen((s) => ({ ...s, ...Object.fromEntries(keys.map((k) => [k, true])) }));
      setMood('bad');
      setShakes((n) => n + 1);
      form.current?.querySelector<HTMLElement>(`#${bad[0]}`)?.focus();
      return;
    }
    if (step < 2) return setStep(step + 1);
    setBusy(true);
    try {
      const { again: _a, agree: _b, country, ...rest } = f;
      await api('/auth/signup', { method: 'POST', body: { ...rest, ...(country ? { country } : {}) } });
      setSent(true);
      setMood('good');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.status === 429
            ? 'Too many tries. Wait a minute, then try again.'
            : (err.problem.detail ?? err.message)
          : 'Samp360 DIY cannot be reached right now. Try again in a moment.',
      );
      setMood('bad');
      setShakes((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  // The dots write what is typed: first the name, then the workspace, then a lock for the password.
  const word = useSlow((step === 0 ? f.name.trim().split(/\s+/)[0] : f.tenant.trim())?.slice(0, 12) ?? '', 450);
  const room =
    step === 2
      ? { p: { id: 'lock', icon: <LockKeyhole /> }, say: 'Only you know this one.' }
      : word
        ? { p: { text: word }, say: step === 0 ? `Nice to meet you, ${word}.` : 'This is where you will work.' }
        : {
            p: { rings: true as const },
            say: step === 0 ? 'People from every side, 360 degrees.' : 'Which workspace is yours?',
          };

  if (sent)
    return (
      <AuthFrame mood="good" room={{ p: { id: 'sent', icon: <Check /> }, say: 'An admin will open the door.' }}>
        <div role="status" className="flex flex-col items-center gap-3 text-center">
          <Title>Your request is on its way</Title>
          <p className="text-base text-muted">
            An admin of <strong className="text-text">{f.tenant.trim().toLowerCase()}</strong> looks at it and chooses
            what you may do. Once it is approved, sign in with the e-mail and password you just gave.
          </p>
          <p className="text-sm text-muted">If you get a mail asking you to confirm your address, open its link.</p>
          <Button asChild variant="primary" size="lg" className="mt-3">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthFrame>
    );

  return (
    <AuthFrame mood={mood} shakes={shakes} room={room}>
      <form ref={form} onSubmit={next} noValidate className="space-y-5">
        <div>
          <Title>Ask for an account</Title>
          <p className="mt-1.5 text-base text-muted">Three short steps. An admin of your workspace then lets you in.</p>
          {registerUrl && (
            <p className="mt-1.5 text-base text-muted">
              Your company is not here yet? <FreeAccount url={registerUrl} />
            </p>
          )}
        </div>
        <ol className="flex items-start" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li
              key={s}
              aria-current={i === step ? 'step' : undefined}
              className="relative flex flex-1 flex-col items-center gap-1.5 text-center text-xs font-semibold sm:text-sm"
            >
              {i > 0 && (
                <span
                  aria-hidden
                  className="absolute top-4 right-[calc(50%+1.4rem)] left-[calc(-50%+1.4rem)] h-1 overflow-hidden rounded-full bg-surface-3"
                >
                  <span
                    className={cn(
                      'block h-full rounded-full bg-success transition-[width] duration-500',
                      i <= step ? 'w-full' : 'w-0',
                    )}
                  />
                </span>
              )}
              <span
                className={cn(
                  'grid size-9 place-items-center rounded-full text-sm font-bold transition-colors',
                  i < step
                    ? 'bg-emerald-700 text-white'
                    : i === step
                      ? 'btn-primary'
                      : 'border-2 border-border text-muted',
                )}
              >
                {i < step ? <Check className="size-4" aria-label="Done" /> : i + 1}
              </span>
              <span className={i === step ? 'text-text' : 'text-muted'}>{s}</span>
            </li>
          ))}
        </ol>
        {error && <Notice tone="bad">{error}</Notice>}
        <div key={step} className="page-in space-y-5">
          {step === 0 && (
            <>
              <Field label="Full name" autoComplete="name" autoFocus {...field('name')} />
              <Field label="Work e-mail" type="email" autoComplete="email" {...field('email')} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+91 98765 43210"
                  optional
                  {...field('phone')}
                />
                <Field label="Job title" autoComplete="organization-title" optional {...field('designation')} />
              </div>
              <div>
                <Label htmlFor="country">
                  Country <span className="font-normal text-muted">(if you like)</span>
                </Label>
                <Select
                  id="country"
                  data-icon="globe"
                  className="h-12 text-base"
                  value={f.country}
                  onChange={(e) => put('country', e.target.value)}
                >
                  <option value="">Not chosen</option>
                  {countries.map((c) => (
                    <option key={c.c} value={c.c}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <Field
                label="Workspace"
                autoFocus
                autoComplete="organization"
                placeholder="your-workspace"
                hint="The short name your company uses for Samp360 DIY. A colleague who signs in already knows it."
                {...field('tenant')}
              />
              <Field
                label="A word to the admin"
                placeholder="Which team you are in, or who asked you to join"
                optional
                maxLength={300}
                {...field('note')}
              />
            </>
          )}
          {step === 2 && (
            <>
              <Field
                label="Password"
                type="password"
                autoFocus
                autoComplete="new-password"
                hint={<Strength value={f.password} />}
                {...field('password')}
              />
              <Field label="Password again" type="password" autoComplete="new-password" {...field('again')} />
              <div>
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    id="agree"
                    type="checkbox"
                    checked={f.agree}
                    onChange={(e) => put('agree', e.target.checked)}
                    aria-invalid={!!seen.agree && !f.agree}
                    className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                  />
                  I understand that the admins of the workspace see these details, and that I can sign in only after one
                  of them approves me.
                </label>
                {seen.agree && !f.agree && (
                  <p className="fun-pop mt-1.5 text-sm font-medium text-danger">{wrong('agree', f)}</p>
                )}
              </div>
            </>
          )}
        </div>
        <div className="flex gap-3">
          {step > 0 && (
            <Button type="button" size="lg" onClick={() => setStep(step - 1)}>
              <ArrowLeft /> Back
            </Button>
          )}
          <Button type="submit" variant="primary" size="lg" className="flex-1" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : step === 2 ? <Send /> : null}
            {step === 2 ? 'Send my request' : 'Next'}
            {step < 2 && <ArrowRight />}
          </Button>
        </div>
        {step === 0 && <OidcButtons asking className="justify-center" />}
        <p className="border-t border-border pt-5 text-center text-sm text-muted">
          Have an account?{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
