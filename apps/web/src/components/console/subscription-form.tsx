'use client';
import {
  SubscriptionInput,
  type Plan,
  type SubscriptionImpact,
  type SubscriptionInput as Sub,
  type WorkspaceDetail,
} from '@s360/contracts';
import { CalendarDays, Info, TriangleAlert, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { Toggle } from '../ui/choice';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Input, Label, Select, Textarea } from '../ui/input';
import { Skeleton } from '../ui/states';
import { FeatureChips } from './parts';
import { useAct, useConsole } from './session';

/** The plan of one workspace and its exceptions. What a change does is shown before it is made. */
export function SubscriptionForm({ w, readOnly }: { w: WorkspaceDetail; readOnly: boolean }) {
  const plans = useConsole<{ items: Plan[] }>('/plans');
  const [s, setS] = useState<Sub>(w.settings);
  const [impact, setImpact] = useState<SubscriptionImpact | null>(null);
  const look = useAct<SubscriptionImpact>(setImpact);
  const save = useAct(() => setImpact(null));
  const set = (p: Partial<Sub>) => setS((x) => ({ ...x, ...p }));
  const wrong = SubscriptionInput.safeParse(s).error?.issues;
  const errorAt = (k: string) => wrong?.find((i) => i.path[0] === k)?.message ?? null;
  const path = `/workspaces/${w.id}/subscription`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!wrong) look.mutate({ path: `${path}/preview`, body: s });
  };
  if (!plans.data)
    return (
      <Card>
        <Skeleton />
      </Card>
    );
  const plan = plans.data.items.find((p) => p.id === s.planId);
  const date = (k: 'startsOn' | 'trialEndsOn' | 'endsOn', label: string, hint?: string) => (
    <Field label={label} icon={CalendarDays} hint={hint} error={errorAt(k)}>
      <Input type="date" value={s[k] ?? ''} onChange={(e) => set({ [k]: e.target.value || null })} />
    </Field>
  );
  return (
    <Card>
      <CardHeader title="Plan and limits" description="Without a plan everything is on and there is no limit." />
      <form onSubmit={submit}>
        <fieldset disabled={readOnly}>
          <CardBody className="space-y-5">
            <Field label="Plan">
              <Select value={s.planId ?? ''} onChange={(e) => set({ planId: e.target.value || null })}>
                <option value="">No plan</option>
                {plans.data.items
                  .filter((p) => p.status === 'active' || p.id === w.settings.planId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.status === 'archived' ? ' (archived)' : ''}
                    </option>
                  ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              {date('startsOn', 'Starts on')}
              {date('trialEndsOn', 'Trial ends on', 'Empty when it is not a trial')}
              {date('endsOn', 'Ends on', 'Empty for no end')}
            </div>
            <Field
              label="Limit of people"
              icon={Users}
              error={errorAt('userLimit')}
              hint={
                plan
                  ? `Empty takes the plan's: ${plan.userLimit ? `${plan.userLimit} people` : 'no limit'}.`
                  : 'Empty for no limit.'
              }
            >
              <Input
                type="number"
                min={1}
                max={100000}
                value={s.userLimit ?? ''}
                onChange={(e) => set({ userLimit: e.target.value ? Number(e.target.value) : null })}
              />
            </Field>
            {plan && (
              <div role="group" aria-labelledby="extra">
                <Label id="extra">On although the plan leaves it out</Label>
                <FeatureChips
                  value={s.featuresOn}
                  onChange={(featuresOn) =>
                    set({ featuresOn, featuresOff: s.featuresOff.filter((f) => !featuresOn.includes(f)) })
                  }
                />
              </div>
            )}
            <div role="group" aria-labelledby="without">
              <Label id="without">Off for this workspace</Label>
              <FeatureChips
                value={s.featuresOff}
                onChange={(featuresOff) =>
                  set({ featuresOff, featuresOn: s.featuresOn.filter((f) => !featuresOff.includes(f)) })
                }
              />
            </div>
            <Field label="Note" hint="Only the Console sees it.">
              <Textarea rows={2} maxLength={500} value={s.note} onChange={(e) => set({ note: e.target.value })} />
            </Field>
            {s.planId && (
              <Toggle id="cancelled" checked={s.cancelled} onChange={(cancelled) => set({ cancelled })}>
                The subscription is cancelled
              </Toggle>
            )}
            {!readOnly && (
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!!wrong || look.isPending || JSON.stringify(s) === JSON.stringify(w.settings)}
                >
                  See what changes
                </Button>
              </div>
            )}
          </CardBody>
        </fieldset>
      </form>
      {impact && (
        <Dialog open onOpenChange={(o) => !o && setImpact(null)} title={`Change ${w.name}?`}>
          <ul className="space-y-3" aria-label="What changes">
            {impact.lines.map((l) => (
              <li key={l.text} className="flex items-start gap-2.5">
                {l.tone === 'warning' ? (
                  <TriangleAlert className="mt-0.5 size-4.5 shrink-0 text-warning" aria-label="Careful" />
                ) : (
                  <Info className="mt-0.5 size-4.5 shrink-0 text-muted" aria-hidden />
                )}
                <span className={cn(l.tone === 'warning' && 'font-semibold')}>{l.text}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={() => setImpact(null)}>Back</Button>
            <Button
              variant="primary"
              disabled={save.isPending}
              onClick={() => save.mutate({ path, method: 'PUT', body: s, done: 'Saved' })}
            >
              Save
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}
