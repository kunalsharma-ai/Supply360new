'use client';
import type {
  NewAccounts,
  OidcButton,
  OidcSaveResult,
  OidcSettings,
  OidcStatus,
  OidcTestResult,
} from '@s360/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Copy, Globe, KeyRound, Plug, Plus, Tag, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAct, useConsole } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { fmtTime } from '@/lib/ingestion';

const RESULT = {
  'signed-in': ['Signed in', 'success'],
  'account-created': ['Account created', 'success'],
  'approval-requested': ['Asked for an account', 'accent'],
  refused: ['Refused', 'danger'],
} as const;

function Setup({ s }: { s: OidcStatus }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    enabled: s.source === 'none' ? true : s.enabled,
    issuer: s.issuer ?? '',
    clientId: s.clientId ?? '',
    clientSecret: '',
    buttons: s.buttons,
    newAccounts: s.newAccounts as NewAccounts,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAct<OidcSaveResult>((r) => {
    setErrors(r.fields ?? {});
    if (r.outcome === 'applied') toast.success('Saved. Test the connection now.');
    else toast.error(r.message ?? 'Not saved');
    qc.setQueryData(['console', '/oidc'], r.status);
  });
  const set = (p: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...p }));
    setErrors({});
  };
  const button = (i: number, p: Partial<OidcButton>) =>
    set({ buttons: f.buttons.map((b, n) => (n === i ? { ...b, ...p } : b)) });
  const keeps = s.hasSecret && f.issuer === s.issuer && f.clientId === s.clientId;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const settings: OidcSettings = { ...f, clientSecret: f.clientSecret || undefined };
    save.mutate({ path: '/oidc', method: 'PUT', body: { baseVersion: s.version, settings } });
  };
  return (
    <Card>
      <CardHeader
        title="OIDC server"
        description="Your own sign-in server, one connection for all workspaces. Passwords keep working beside it."
      />
      <CardBody>
        <form onSubmit={submit} className="space-y-5">
          <Toggle id="oidc-on" checked={f.enabled} onChange={(enabled) => set({ enabled })}>
            Show it on the sign-in page
          </Toggle>
          <Field
            label="Issuer address"
            icon={Globe}
            required
            error={errors.issuer}
            hint="Exactly as the server calls itself"
          >
            <Input
              value={f.issuer}
              placeholder="https://id.example.com/realms/samp"
              onChange={(e) => set({ issuer: e.target.value.trim() })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client ID" icon={Tag} required error={errors.clientId}>
              <Input autoComplete="off" value={f.clientId} onChange={(e) => set({ clientId: e.target.value.trim() })} />
            </Field>
            <Field
              label="Client secret"
              icon={KeyRound}
              required={!keeps}
              error={errors.clientSecret}
              hint={keeps ? 'One is saved. Leave this empty to keep it.' : 'Kept encrypted and never shown again'}
            >
              <Input
                type="password"
                autoComplete="new-password"
                value={f.clientSecret}
                onChange={(e) => set({ clientSecret: e.target.value.trim() })}
              />
            </Field>
          </div>
          <Field
            label="People without an account"
            error={errors.newAccounts}
            hint={s.newAccountChoices.find((c) => c.value === f.newAccounts)?.description}
          >
            <Select value={f.newAccounts} onChange={(e) => set({ newAccounts: e.target.value as NewAccounts })}>
              {s.newAccountChoices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="space-y-3 border-t border-border pt-5">
            <legend className="sr-only">Buttons on the sign-in page</legend>
            <p className="text-lg font-bold">Buttons on the sign-in page</p>
            <p className="text-sm text-muted">
              One for each provider on your OIDC server, by the name it has there. Without any, one button opens the
              server&apos;s own page.
            </p>
            {errors.buttons && <p className="text-sm font-medium text-danger">{errors.buttons}</p>}
            {f.buttons.map((b, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  aria-label={`Provider name of button ${i + 1}`}
                  placeholder="google"
                  required
                  value={b.id}
                  onChange={(e) => button(i, { id: e.target.value.trim() })}
                />
                <Input
                  aria-label={`Text of button ${i + 1}`}
                  placeholder="Google"
                  required
                  maxLength={40}
                  value={b.name}
                  onChange={(e) => button(i, { name: e.target.value })}
                />
                <Button
                  size="sm"
                  aria-label={`Remove button ${i + 1}`}
                  onClick={() => set({ buttons: f.buttons.filter((_, n) => n !== i) })}
                  type="button"
                >
                  <X />
                </Button>
              </div>
            ))}
            {f.buttons.length < 12 && (
              <Button type="button" size="sm" onClick={() => set({ buttons: [...f.buttons, { id: '', name: '' }] })}>
                <Plus /> Add a button
              </Button>
            )}
          </fieldset>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={save.isPending}>
              Save
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export default function ClientSignIn() {
  const qc = useQueryClient();
  const q = useConsole<OidcStatus>('/oidc');
  const s = q.data;
  const test = useAct<OidcTestResult>((r) => qc.setQueryData(['console', '/oidc'], r.status));
  const copy = (v: string) =>
    navigator.clipboard.writeText(v).then(
      () => toast.success('Copied'),
      () => toast.error('Copy it by hand'),
    );
  return (
    <>
      <Top />
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !s ? (
        <Card>
          <Skeleton />
        </Card>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Setup key={s.version} s={s} />
          <div className="space-y-6">
            <Card>
              <CardHeader title="On your OIDC server" description="Register this address as redirect URI" />
              <CardBody>
                {s.redirectUris.map((u) => (
                  <div key={u} className="flex items-start gap-2">
                    <code className="min-w-0 flex-1 font-mono text-sm break-all">{u}</code>
                    <Button size="sm" aria-label="Copy the address" onClick={() => copy(u)}>
                      <Copy />
                    </Button>
                  </div>
                ))}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Test" description="With the settings as they are saved" />
              <CardBody>
                <Button
                  disabled={s.source === 'none' || test.isPending}
                  onClick={() => test.mutate({ path: '/oidc/test' })}
                >
                  <Plug /> {test.isPending ? 'Testing' : 'Test the connection'}
                </Button>
                {s.lastTest ? (
                  <p role="status" className="mt-4 flex items-start gap-2 text-sm">
                    {s.lastTest.ok ? (
                      <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
                    ) : (
                      <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
                    )}
                    <span className="min-w-0">
                      <span className="font-semibold break-words">{s.lastTest.message}</span>
                      <span className="block text-muted">{fmtTime(s.lastTest.at)}</span>
                    </span>
                  </p>
                ) : (
                  <p className="mt-4 text-sm text-muted">
                    {s.source === 'none' ? 'Save the settings first.' : 'These settings have not been tested yet.'}
                  </p>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Last sign-ins" />
              {s.recent.length ? (
                <ul className="divide-y divide-border">
                  {s.recent.map((r, i) => (
                    <li key={i} className="px-5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 font-semibold break-all">{r.email ?? 'Not known'}</p>
                        <Badge tone={RESULT[r.result][1]}>{RESULT[r.result][0]}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-muted">
                        {fmtTime(r.at)}
                        {r.detail && `. ${r.detail}`}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title="Nobody has signed in this way yet" art="invitations" />
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
