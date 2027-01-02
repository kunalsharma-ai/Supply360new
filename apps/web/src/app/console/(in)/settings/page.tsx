'use client';
import { ConsoleSettings, type ConsoleSettingsKey, type Plan } from '@s360/contracts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useAct, useConsole } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { TrialCard } from '@/components/console/trial-card';

/** One part of the settings, saved on its own. */
function Part<K extends ConsoleSettingsKey>({
  k,
  title,
  description,
  now,
  children,
}: {
  k: K;
  title: string;
  description: string;
  now: ConsoleSettings[K];
  children: (
    v: ConsoleSettings[K],
    set: (p: Partial<ConsoleSettings[K]>) => void,
    error: (f: keyof ConsoleSettings[K]) => string | null,
  ) => ReactNode;
}) {
  const [v, setV] = useState(now);
  const act = useAct();
  const wrong = ConsoleSettings.shape[k].safeParse(v).error?.issues;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!wrong) act.mutate({ path: `/settings/${k}`, method: 'PUT', body: v, done: 'Saved' });
  };
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>
        <form onSubmit={submit} className="space-y-4">
          {children(
            v,
            (p) => setV((x) => ({ ...x, ...p })),
            (f) => wrong?.find((i) => i.path[0] === f)?.message ?? null,
          )}
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              disabled={!!wrong || act.isPending || JSON.stringify(v) === JSON.stringify(now)}
            >
              Save
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export default function Settings() {
  const q = useConsole<ConsoleSettings>('/settings');
  const plans = useConsole<{ items: Plan[] }>('/plans');
  const s = q.data;
  const number = (value: number, set: (n: number) => void, min: number, max: number) => (
    <Input type="number" min={min} max={max} value={value || ''} onChange={(e) => set(Number(e.target.value))} />
  );
  return (
    <>
      <Top />
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !s || !plans.data ? (
        <Card>
          <Skeleton />
        </Card>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Part
            key={`a${JSON.stringify(s.accounts)}`}
            k="accounts"
            title="New accounts"
            description="Anybody can make an account on the Sampledge website"
            now={s.accounts}
          >
            {(v, set, error) => (
              <Field
                label="Registration form"
                hint="Its full address. The sign-in page then shows a link to it. Empty: no link."
                error={error('registerUrl')}
              >
                <Input
                  type="url"
                  value={v.registerUrl}
                  placeholder="https://"
                  onChange={(e) => set({ registerUrl: e.target.value.trim() })}
                />
              </Field>
            )}
          </Part>
          <Part
            key={`w${JSON.stringify(s.subscriptions)}`}
            k="subscriptions"
            title="Subscriptions"
            description="Off: Samp360 DIY is free, and no plan, trial, end date or limit counts or shows"
            now={s.subscriptions}
          >
            {(v, set, error) => (
              <>
                <Toggle id="subscriptions-on" checked={v.on} onChange={(on) => set({ on })}>
                  Sell Samp360 DIY with plans
                </Toggle>
                <p className="text-sm text-muted">
                  {v.on
                    ? 'The plans count for every workspace that has one, and the websites show the public ones with their prices.'
                    : 'Plans can be prepared on the Plans page in the meantime. They start to count when this is switched on.'}
                </p>
                <Field label="Plan of a new workspace" hint="Chosen beforehand. You can pick another one each time.">
                  <Select
                    value={v.defaultPlanId ?? ''}
                    onChange={(e) => set({ defaultPlanId: e.target.value || null })}
                  >
                    <option value="">No plan</option>
                    {plans.data.items
                      .filter((p) => p.status === 'active' || p.id === v.defaultPlanId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field
                  label="Days before the end to warn"
                  hint="The overview shows subscriptions that end within this time."
                  error={error('endingSoonDays')}
                >
                  {number(v.endingSoonDays, (endingSoonDays) => set({ endingSoonDays }), 1, 90)}
                </Field>
              </>
            )}
          </Part>
          <Part
            key={`s${JSON.stringify(s.support)}`}
            k="support"
            title="Support"
            description="How workspace admins reach your team"
            now={s.support}
          >
            {(v, set, error) => (
              <>
                <Toggle id="tickets-open" checked={v.ticketsOpen} onChange={(ticketsOpen) => set({ ticketsOpen })}>
                  Workspace admins can write tickets
                </Toggle>
                <Field
                  label="Support address"
                  hint="Shown to workspace admins. New tickets are also sent there, when that mail is on."
                  error={error('email')}
                >
                  <Input type="email" value={v.email} onChange={(e) => set({ email: e.target.value.trim() })} />
                </Field>
                <Field label="When you answer" hint="Such as: Monday to Friday, 9 to 18 IST" error={error('hours')}>
                  <Input value={v.hours} maxLength={120} onChange={(e) => set({ hours: e.target.value })} />
                </Field>
              </>
            )}
          </Part>
          <Part
            key={`c${JSON.stringify(s.security)}`}
            k="security"
            title="Sign-in to the Console"
            description="Two-step sign-in is always required"
            now={s.security}
          >
            {(v, set, error) => (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Signed in for" hint="Hours" error={error('sessionHours')}>
                    {number(v.sessionHours, (sessionHours) => set({ sessionHours }), 1, 24)}
                  </Field>
                  <Field label="Locked after" hint="Wrong tries" error={error('lockAfter')}>
                    {number(v.lockAfter, (lockAfter) => set({ lockAfter }), 3, 10)}
                  </Field>
                  <Field label="Locked for" hint="Minutes" error={error('lockMinutes')}>
                    {number(v.lockMinutes, (lockMinutes) => set({ lockMinutes }), 5, 1440)}
                  </Field>
                </div>
                <Field
                  label="E-mail domains of Console admins"
                  hint="One on each line. Empty allows any. It counts for new admins."
                  error={error('adminDomains')}
                >
                  <Textarea
                    rows={3}
                    value={v.adminDomains.join('\n')}
                    onChange={(e) => set({ adminDomains: e.target.value ? e.target.value.split('\n') : [] })}
                  />
                </Field>
              </>
            )}
          </Part>
          {s.subscriptions.on && <TrialCard />}
        </div>
      )}
    </>
  );
}
