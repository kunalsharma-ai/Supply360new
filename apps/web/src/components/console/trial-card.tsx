'use client';
import type { FeatureKey, TrialSave, TrialSaveResult, TrialStatus } from '@s360/contracts';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { Toggle } from '../ui/choice';
import { Field } from '../ui/field';
import { Input, Select } from '../ui/input';
import { ErrorState, Skeleton } from '../ui/states';
import { useAct, useConsole } from './session';

/** What a visitor of the Sampledge website gets for free. The Master Console shows and changes the same record. */
export function TrialCard() {
  const q = useConsole<TrialStatus>('/trial');
  return (
    <Card>
      <CardHeader
        title="Free trial"
        description="What a visitor of the Sampledge website gets. A change counts for trials that start later."
      />
      <CardBody>
        {q.error ? <ErrorState error={q.error} /> : q.data ? <Offer key={q.data.version} s={q.data} /> : <Skeleton />}
      </CardBody>
    </Card>
  );
}

function Offer({ s }: { s: TrialStatus }) {
  const [days, setDays] = useState(s.days ?? 0);
  const [plan, setPlan] = useState(s.plan);
  const [people, setPeople] = useState(s.limits[0]!.value);
  // Only what was switched here: the rest follows the plan.
  const [features, setFeatures] = useState<Partial<Record<FeatureKey, boolean>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const act = useAct<TrialSaveResult>((r) => {
    setErrors(r.fields ?? {});
    if (r.outcome === 'applied') toast.success('Saved');
    else toast.error(r.message ?? 'Not saved');
  });
  const limits: Record<string, number | null> = people === s.limits[0]!.value ? {} : { users: people };
  const nothing =
    days === (s.days ?? 0) && plan === s.plan && !Object.keys(limits).length && !Object.keys(features).length;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: TrialSave = { baseVersion: s.version, settings: { days, plan, features, limits } };
    act.mutate({ path: '/trial', method: 'PUT', body });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="flex items-start gap-2 text-sm">
        {s.blocked ? (
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        ) : (
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        )}
        {s.blocked
          ? `No trial can start now. ${s.blocked}`
          : 'Ready. Trials start once they are switched on in the Master Console.'}
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Days" error={errors.days}>
          <Input
            type="number"
            min={1}
            max={365}
            required
            value={days || ''}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </Field>
        <Field label="Plan of a trial" error={errors.plan}>
          <Select value={plan ?? ''} onChange={(e) => setPlan(e.target.value || null)}>
            {!s.plan && <option value="">No plan yet</option>}
            {s.plans.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Active people" hint="Empty: no limit" error={errors.users}>
          <Input
            type="number"
            min={1}
            max={s.limits[0]!.max}
            value={people ?? ''}
            onChange={(e) => setPeople(e.target.value ? Number(e.target.value) : null)}
          />
        </Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold">Features in a trial</legend>
        {s.features.map((f) => (
          <Toggle
            key={f.key}
            id={`trial-${f.key}`}
            checked={features[f.key] ?? f.included}
            disabled={f.fixed}
            onChange={(v) =>
              setFeatures(({ [f.key]: _, ...rest }) => (v === f.included ? rest : { ...rest, [f.key]: v }))
            }
          >
            {f.label}
            {f.fixed ? ' (switched off for everybody)' : ''}
          </Toggle>
        ))}
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={nothing || act.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
