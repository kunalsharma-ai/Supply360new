'use client';
import {
  MAIL_PORTS,
  type MailSaveResult,
  type MailSettings,
  type MailStatus,
  type MailTestResult,
} from '@s360/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, KeyRound, Send, Server, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAct, useAdmin, useConsole } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { fmtTime } from '@/lib/ingestion';

const TONE = { queued: 'accent', sent: 'success', failed: 'danger', skipped: 'neutral' } as const;
const SAY = { queued: 'On its way', sent: 'Sent', failed: 'Failed', skipped: 'Not sent' } as const;

function Setup({ s }: { s: MailStatus }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    host: s.host ?? '',
    port: s.port ?? 587,
    security: (s.security === 'tls' ? 'tls' : 'starttls') as 'tls' | 'starttls',
    username: s.username ?? '',
    password: '',
    fromName: s.fromName ?? 'Samp360 DIY',
    fromEmail: s.fromEmail ?? '',
    replyTo: s.replyTo ?? '',
    // Suggested at the first setup: that is what the mail server is for.
    automatic: Object.fromEntries(s.automatic.map((m) => [m.key, s.configured ? m.enabled : true])),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAct<MailSaveResult>((r) => {
    setErrors(r.fields ?? {});
    if (r.outcome === 'applied') toast.success('Saved. Send a test now.');
    else toast.error(r.message ?? 'Not saved');
    qc.setQueryData(['console', '/mail'], r.status);
  });
  const set = (p: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...p }));
    setErrors({});
  };
  const moved =
    f.host !== (s.host ?? '') || f.port !== s.port || f.security !== s.security || f.username !== (s.username ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const settings: MailSettings = {
      ...f,
      username: f.username || null,
      password: f.password || undefined,
      replyTo: f.replyTo || null,
    };
    save.mutate({ path: '/mail', method: 'PUT', body: { baseVersion: s.version, settings } });
  };
  const keeps = s.hasPassword && !moved;
  return (
    <Card>
      <CardHeader
        title="Mail server"
        description="Your own SMTP account. Invitations and password links go out through it."
      />
      <CardBody>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.6fr)]">
            <Field label="Server" icon={Server} required error={errors.host}>
              <Input
                value={f.host}
                placeholder="smtp.example.com"
                onChange={(e) => set({ host: e.target.value.trim() })}
              />
            </Field>
            <Field label="Port" error={errors.port}>
              <Select
                value={f.port}
                onChange={(e) => {
                  const port = Number(e.target.value);
                  set({ port, security: port === 465 ? 'tls' : 'starttls' });
                }}
              >
                {MAIL_PORTS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </Field>
            <Field label="Encryption" error={errors.security}>
              <Select value={f.security} onChange={(e) => set({ security: e.target.value as 'tls' | 'starttls' })}>
                <option value="starttls">STARTTLS</option>
                <option value="tls">TLS from the start</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="User name" icon={User} hint="Empty when the server asks for none" error={errors.username}>
              <Input autoComplete="off" value={f.username} onChange={(e) => set({ username: e.target.value })} />
            </Field>
            <Field
              label="Password"
              icon={KeyRound}
              required={!!f.username && !keeps}
              error={errors.password}
              hint={
                keeps
                  ? 'One is saved. Leave this empty to keep it.'
                  : s.hasPassword
                    ? 'The server or account changed, so enter the password again.'
                    : 'Kept encrypted and never shown again'
              }
            >
              <Input
                type="password"
                autoComplete="new-password"
                value={f.password}
                onChange={(e) => set({ password: e.target.value })}
              />
            </Field>
            <Field label="Sender name" required error={errors.fromName}>
              <Input value={f.fromName} maxLength={100} onChange={(e) => set({ fromName: e.target.value })} />
            </Field>
            <Field label="Sender address" required error={errors.fromEmail}>
              <Input type="email" value={f.fromEmail} onChange={(e) => set({ fromEmail: e.target.value })} />
            </Field>
            <Field label="Answers go to" hint="Empty: the sender address" error={errors.replyTo}>
              <Input type="email" value={f.replyTo} onChange={(e) => set({ replyTo: e.target.value })} />
            </Field>
          </div>
          <fieldset className="space-y-4 border-t border-border pt-5">
            <legend className="sr-only">Mails that go out by themselves</legend>
            <p className="text-lg font-bold">Mails that go out by themselves</p>
            {s.automatic.map((m) => (
              <div key={m.key}>
                <Toggle
                  id={m.key}
                  checked={m.fixed || (f.automatic[m.key] ?? false)}
                  disabled={m.fixed}
                  onChange={(on) => set({ automatic: { ...f.automatic, [m.key]: on } })}
                >
                  {m.label}
                  {m.fixed && <span className="font-normal text-muted">(always)</span>}
                </Toggle>
                <p className="mt-1 ml-14 text-sm text-muted">{m.description}</p>
              </div>
            ))}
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

function Test({ s }: { s: MailStatus }) {
  const me = useAdmin();
  const qc = useQueryClient();
  const [to, setTo] = useState(me.email);
  const act = useAct<MailTestResult>((r) => qc.setQueryData(['console', '/mail'], r.status));
  return (
    <Card>
      <CardHeader title="Send a test" description="With the settings as they are saved" />
      <CardBody>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            act.mutate({ path: '/mail/test', body: { to } });
          }}
        >
          <Field label="To" required className="min-w-0 flex-1 basis-52">
            <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!s.configured || act.isPending} className="h-11">
            <Send /> {act.isPending ? 'Sending' : 'Send a test'}
          </Button>
        </form>
        {s.lastTest ? (
          <p role="status" className="mt-4 flex items-start gap-2 text-sm">
            {s.lastTest.ok ? (
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
            ) : (
              <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
            )}
            <span>
              <span className="font-semibold">{s.lastTest.message}</span>
              <span className="block text-muted">{fmtTime(s.lastTest.at)}</span>
            </span>
          </p>
        ) : (
          <p className="mt-4 text-sm text-muted">
            {s.configured ? 'These settings have not been tested yet.' : 'Save a mail server first.'}
          </p>
        )}
      </CardBody>
    </Card>
  );
}

export default function MailPage() {
  const q = useConsole<MailStatus>('/mail');
  const s = q.data;
  return (
    <>
      <Top say="The mail server of Samp360 DIY itself. The mail servers that workspaces set up for their own alerts stay as they are." />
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
            <Test s={s} />
            <Card>
              <CardHeader title="Last mails" />
              {s.recent.length ? (
                <ul className="divide-y divide-border">
                  {s.recent.map((m, i) => (
                    <li key={i} className="px-5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold">{m.label}</p>
                          <p className="text-sm break-all text-muted">{m.to}</p>
                        </div>
                        <Badge tone={TONE[m.status]}>{SAY[m.status]}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-muted">
                        {fmtTime(m.at)}
                        {m.detail && `. ${m.detail}`}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title="No mail has gone out yet" art="invitations" />
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
