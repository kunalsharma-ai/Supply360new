'use client';
import { OidcAsk, type LoginResponse, type OidcWays, type OidcWho } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, KeyRound, Loader2, Send } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Field, Notice } from './fields';

/** What the sign-in page offers. */
export const useWays = () =>
  useQuery({ queryKey: ['oidc'], queryFn: () => api<OidcWays>('/auth/oidc'), retry: false, staleTime: 60_000 });

const LINK = 's360-account-link';
/** A link from a mail shows that the account is theirs. It is kept in this tab while the person signs in elsewhere. */
export const keepLink = (token: string | null) => {
  try {
    if (token) sessionStorage.setItem(LINK, token);
    else sessionStorage.removeItem(LINK);
  } catch {
    /* storage unavailable: the password is asked for instead */
  }
};
const readLink = () => {
  try {
    return sessionStorage.getItem(LINK);
  } catch {
    return null;
  }
};
/** "Create a free account" on the website, where the Console names its address. */
export const FreeAccount = ({ url, className }: { url: string; className?: string }) => (
  <a href={url} className={cn('font-semibold text-accent hover:underline', className)}>
    Create a free account
  </a>
);

/** "Continue with ..." for the OIDC server that the Console is set up with. Nothing at all while there is none. */
export function OidcButtons({
  asking = false,
  next,
  className,
}: {
  asking?: boolean;
  /** The page to open afterwards. */
  next?: string | null;
  className?: string;
}) {
  const q = useWays();
  if (!q.data?.buttons.length || (asking && q.data.newAccounts === 'off')) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)} role="group" aria-label="Other ways to sign in">
      <span className="text-sm text-muted">{asking ? 'Or ask with' : 'Or sign in with'}</span>
      {q.data.buttons.map((b) => (
        <Button key={b.id} asChild size="lg">
          {/* A plain link and not a page of the app: the server sends the browser on to the provider. */}
          <a
            href={`/api/v1/auth/oidc/start?${new URLSearchParams({ button: b.id, ...(next ? { return: next } : {}) }).toString()}`}
          >
            <KeyRound /> Continue with {b.name}
          </a>
        </Button>
      ))}
    </div>
  );
}

type Went = { tenant: string; email: string; response: LoginResponse };
type Place = OidcWho['workspaces'][number];

/** After the way back from the OIDC server: which workspace, or a request for an account. */
export function OidcArrival({ onEnter, onLeave }: { onEnter: (w: Went) => void; onLeave: () => void }) {
  const [who, setWho] = useState<OidcWho | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Place | null>(null);
  const registerUrl = useWays().data?.registerUrl;
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ password: '', name: '', tenant: '', note: '' });
  const type = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setError(null);
  };
  const said = (e: unknown) =>
    !(e instanceof ApiError)
      ? 'Samp360 DIY cannot be reached right now. Check your connection and try again.'
      : e.status === 429
        ? 'Too many tries. Wait a minute, then try again.'
        : e.problem.code === 'invalid_credentials'
          ? 'That is not the password of this account'
          : e.problem.code === 'link_invalid'
            ? 'The link from your mail does not work any more. Enter your password here once instead.'
            : (e.problem.detail ?? e.message);

  useEffect(() => {
    api<OidcWho>('/auth/oidc/who').then(
      (w) => {
        setWho(w);
        setF((x) => ({ ...x, name: x.name || w.name }));
        if (w.workspaces.length === 1) choose(w.workspaces[0]!, w);
      },
      (e: unknown) => setError(said(e)),
    );
    // Once, on the way back.
  }, []);

  /** Nothing more to ask: go in at once. */
  function choose(w: Place, who: OidcWho) {
    if (w.needsPassword && !readLink()) return setPick(w);
    void enter(w, who);
  }
  async function enter(w: Place, who: OidcWho) {
    setBusy(true);
    setError(null);
    const link = w.needsPassword && !f.password ? readLink() : null;
    try {
      const response = await api<LoginResponse>('/auth/oidc/enter', {
        method: 'POST',
        body: { workspace: w.slug, ...(link ? { link } : w.needsPassword ? { password: f.password } : {}) },
      });
      keepLink(null);
      onEnter({ tenant: w.slug, email: who.email ?? '', response });
    } catch (e) {
      if (link) keepLink(null);
      setPick(w);
      setError(said(e));
      setBusy(false);
    }
  }
  const ask = OidcAsk.safeParse({ tenant: f.tenant, name: f.name, note: f.note });
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!ask.success) return setError('Enter your full name and the short name of your workspace, such as my-company');
    setBusy(true);
    setError(null);
    try {
      await api('/auth/oidc/ask', { method: 'POST', body: ask.data });
      setSent(true);
    } catch (e) {
      setError(said(e));
    }
    setBusy(false);
  }

  const other = (
    <button
      type="button"
      onClick={onLeave}
      className="block w-full text-center text-sm font-semibold text-accent hover:underline"
    >
      Back to sign in
    </button>
  );
  const box = 'mx-auto w-full max-w-lg space-y-5';
  if (sent)
    return (
      <div role="status" className={cn(box, 'text-center')}>
        <Check className="mx-auto size-10 text-success" aria-hidden />
        <Title>Your request is on its way</Title>
        <p className="text-base text-muted">
          An admin of <strong className="text-text">{f.tenant.trim().toLowerCase()}</strong> looks at it and chooses
          what you may do. Once it is approved, sign in here the same way.
        </p>
        {other}
      </div>
    );
  if (!who)
    return (
      <div className={box}>
        {error ? (
          <>
            <Notice tone="bad">{error}</Notice>
            {other}
          </>
        ) : (
          <p role="status" className="flex items-center justify-center gap-2 text-muted">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Looking for your workspace
          </p>
        )}
      </div>
    );
  if (asking || (!who.workspaces.length && who.newAccounts === 'approval'))
    return (
      <form onSubmit={send} noValidate className={box}>
        <div>
          <Title>Ask for an account</Title>
          <p className="mt-1.5 text-base text-muted">
            {who.workspaces.length ? 'In another workspace, for' : 'There is no account yet for'}{' '}
            <strong className="break-all text-text">{who.email}</strong>. An admin of the workspace sees these details
            and lets you in.
          </p>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <Field id="name" label="Full name" autoComplete="name" value={f.name} onChange={type('name')} />
        <Field
          id="ask-tenant"
          label="Workspace"
          autoComplete="organization"
          placeholder="your-workspace"
          hint="The short name your company uses for Samp360 DIY. A colleague who signs in already knows it."
          value={f.tenant}
          onChange={type('tenant')}
        />
        <Field id="note" label="A word to the admin" optional maxLength={300} value={f.note} onChange={type('note')} />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Send />} Send my request
        </Button>
        {other}
      </form>
    );
  if (!who.workspaces.length)
    return (
      <div className={box}>
        <Title>No account yet</Title>
        <p className="text-base text-muted">
          {who.email ? (
            <>
              You are signed in as <strong className="break-all text-text">{who.email}</strong>, but there is no Samp360
              DIY account for this address.
            </>
          ) : (
            'You are signed in, but there is no Samp360 DIY account for you.'
          )}{' '}
          {registerUrl ? 'Create one for free, or ask' : 'Ask'} an admin of your workspace to add you.
        </p>
        {registerUrl && (
          <Button asChild variant="primary" size="lg" className="w-full">
            <a href={registerUrl}>
              Create a free account <ArrowRight />
            </a>
          </Button>
        )}
        {other}
      </div>
    );
  if (!pick)
    return (
      <div className={box}>
        <Title>Which workspace?</Title>
        {error && <Notice tone="bad">{error}</Notice>}
        <ul className="space-y-3">
          {who.workspaces.map((w) => (
            <li key={w.slug}>
              <Button size="lg" className="w-full justify-between" disabled={busy} onClick={() => choose(w, who)}>
                {w.name} <ArrowRight />
              </Button>
            </li>
          ))}
        </ul>
        {other}
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void enter(pick, who);
      }}
      noValidate
      className={box}
    >
      <div>
        <Title>{pick.name}</Title>
        <p className="mt-1.5 text-base text-muted">
          {pick.needsPassword
            ? 'You have an account here already. Enter its password once, to show that it is yours. After that you no longer need it.'
            : 'You are signed in as '}
          {!pick.needsPassword && <strong className="break-all text-text">{who.email}</strong>}
        </p>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {pick.needsPassword && (
        <Field
          id="once"
          label="Password"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={f.password}
          onChange={type('password')}
          refused={!!error}
        />
      )}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full"
        disabled={busy || (pick.needsPassword && !f.password)}
      >
        {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />} Continue
      </Button>
      {who.newAccounts === 'approval' && (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="block w-full text-center text-sm font-semibold text-accent hover:underline"
        >
          Ask for an account in another workspace
        </button>
      )}
      {other}
    </form>
  );
}
