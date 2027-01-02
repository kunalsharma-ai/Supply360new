'use client';
import { ALL_FEATURES, type FeatureKey, type Plan, type PlanInput } from '@s360/contracts';
import { Archive, ArrowLeft, ArrowRight, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { featureName, FeatureChips } from '@/components/console/parts';
import { useAct, useConsole, useMay, useSubscriptions } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { money } from '@/lib/money';

function PlanDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const [features, setFeatures] = useState<FeatureKey[]>(plan?.features ?? ALL_FEATURES);
  const [onSite, setOnSite] = useState(plan?.public ?? true);
  const [highlighted, setHighlighted] = useState(plan?.highlighted ?? false);
  const act = useAct(onClose);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => (f.get(k) === '' ? null : Number(f.get(k)));
    const body: PlanInput = {
      name: String(f.get('name')),
      description: String(f.get('description')),
      currency: String(f.get('currency')).toUpperCase(),
      monthlyPrice: n('monthlyPrice'),
      yearlyPrice: n('yearlyPrice'),
      trialDays: n('trialDays') ?? 0,
      userLimit: n('userLimit'),
      features,
      priceText: String(f.get('priceText')),
      points: String(f.get('points'))
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean),
      public: onSite,
      highlighted,
    };
    act.mutate({
      path: plan ? `/plans/${plan.id}` : '/plans',
      method: plan ? 'PUT' : 'POST',
      body,
      done: 'Plan saved',
    });
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={plan ? `Change ${plan.name}` : 'New plan'}
      description={
        plan?.workspaces
          ? `${plan.workspaces} ${plan.workspaces === 1 ? 'workspace is' : 'workspaces are'} on this plan. Features and limits change for them at once.`
          : 'Nothing changes for a workspace until you give it this plan.'
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" required>
          <Input name="name" defaultValue={plan?.name} minLength={2} maxLength={60} autoFocus />
        </Field>
        <Field label="In one line">
          <Textarea name="description" defaultValue={plan?.description} rows={2} maxLength={300} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency" required>
            <Input
              name="currency"
              defaultValue={plan?.currency ?? 'INR'}
              pattern="[A-Za-z]{3}"
              title="Three letters, such as INR"
              maxLength={3}
              className="uppercase"
            />
          </Field>
          <Field label="Monthly price" hint="Empty: on request">
            <Input name="monthlyPrice" type="number" min={0} step="0.01" defaultValue={plan?.monthlyPrice ?? ''} />
          </Field>
          <Field label="Yearly price" hint="Empty: on request">
            <Input name="yearlyPrice" type="number" min={0} step="0.01" defaultValue={plan?.yearlyPrice ?? ''} />
          </Field>
          <Field label="Limit of people" hint="Empty: no limit">
            <Input name="userLimit" type="number" min={1} max={100000} defaultValue={plan?.userLimit ?? ''} />
          </Field>
          <Field label="Trial days" hint="For new workspaces">
            <Input name="trialDays" type="number" min={0} max={365} defaultValue={plan?.trialDays ?? 0} />
          </Field>
        </div>
        <div role="group" aria-labelledby="plan-features">
          <Label id="plan-features">Features in the plan</Label>
          <FeatureChips value={features} onChange={setFeatures} />
        </div>
        <div className="space-y-4 border-t border-border pt-4">
          <p className="font-bold">On the websites</p>
          <Field label="Text in place of a price" hint="Such as: On request. Empty: the prices are shown">
            <Input name="priceText" defaultValue={plan?.priceText} maxLength={80} />
          </Field>
          <Field label="What speaks for it" hint="One on each line">
            <Textarea name="points" defaultValue={plan?.points.join('\n')} rows={3} />
          </Field>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <Toggle id="plan-public" checked={onSite} onChange={setOnSite}>
              Show this plan
            </Toggle>
            <Toggle id="plan-highlighted" checked={highlighted} onChange={setHighlighted}>
              Recommend it
            </Toggle>
          </div>
        </div>
        <p className="text-sm text-muted">Samp360 DIY takes no payments itself.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={act.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function Plans() {
  const q = useConsole<{ items: Plan[] }>('/plans');
  const may = useMay('plans.manage');
  const [edit, setEdit] = useState<Plan | 'new' | null>(null);
  const act = useAct();
  const subscriptions = useSubscriptions();
  const settings = useMay('settings.manage');
  const all = q.data?.items ?? [];
  const move = (i: number, by: number) => {
    const ids = all.map((p) => p.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    act.mutate({ path: '/plans-order', method: 'PUT', body: { ids } });
  };
  const add = may && (
    <Button variant="primary" onClick={() => setEdit('new')}>
      <Plus /> New plan
    </Button>
  );
  return (
    <>
      <Top actions={add} />
      {!subscriptions && (
        <Card className="mb-6" data-testid="subscriptions-off">
          <CardBody>
            <p className="font-bold">Subscriptions are off, so Samp360 DIY is free</p>
            <p className="mt-1 max-w-3xl text-muted">
              Plans made here are only prepared. They count for nobody, and no website shows them or a price, until
              subscriptions are switched on
              {settings ? (
                <>
                  {' '}
                  in the{' '}
                  <Link href="/console/settings" className="font-semibold text-accent hover:underline">
                    settings
                  </Link>
                </>
              ) : (
                ' by a primary admin'
              )}
              .
            </p>
          </CardBody>
        </Card>
      )}
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !q.data ? (
        <Card>
          <Skeleton />
        </Card>
      ) : !q.data.items.length ? (
        <Card>
          <Empty title="No plans yet" action={add}>
            Until a workspace has a plan, everything is on for it and there is no limit.
          </Empty>
        </Card>
      ) : (
        <ul className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3" aria-label="Plans">
          {q.data.items.map((p, i) => {
            const old = p.status === 'archived';
            return (
              <li key={p.id} data-testid="plan">
                <Card className="flex h-full flex-col p-6">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-2xl font-extrabold">{p.name}</h2>
                    <Badge tone={old ? 'neutral' : p.workspaces ? 'accent' : 'neutral'}>
                      {old ? 'Archived' : `${p.workspaces} ${p.workspaces === 1 ? 'workspace' : 'workspaces'}`}
                    </Badge>
                  </div>
                  {p.description && <p className="mt-1 text-muted">{p.description}</p>}
                  <p className="mt-4">
                    {p.priceText || p.monthlyPrice === null ? (
                      <span className="font-display text-3xl font-extrabold">{p.priceText || 'On request'}</span>
                    ) : (
                      <>
                        <span className="font-display text-4xl font-extrabold">
                          {money(p.monthlyPrice, p.currency)}
                        </span>{' '}
                        <span className="text-muted">a month</span>
                      </>
                    )}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {p.yearlyPrice !== null && `${money(p.yearlyPrice, p.currency)} a year. `}
                    {p.userLimit ? `Up to ${p.userLimit} people` : 'No limit of people'}
                    {p.trialDays ? `, ${p.trialDays} trial days` : ''}.
                  </p>
                  <ul className="my-5 space-y-2 border-t border-border pt-4">
                    {ALL_FEATURES.map((f) => {
                      const has = p.features.includes(f);
                      return (
                        <li
                          key={f}
                          className={has ? 'flex items-center gap-2.5' : 'flex items-center gap-2.5 text-muted'}
                        >
                          {has ? (
                            <Check className="size-4 text-success" aria-label="Has" />
                          ) : (
                            <X className="size-4" aria-label="Does not have" />
                          )}
                          {featureName(f)}
                        </li>
                      );
                    })}
                  </ul>
                  {(p.highlighted || !p.public) && (
                    <p className="mb-4 flex flex-wrap gap-1.5">
                      {p.highlighted && <Badge tone="accent">Recommended</Badge>}
                      {!p.public && <Badge>Not on the websites</Badge>}
                    </p>
                  )}
                  {may && (
                    <div className="mt-auto flex flex-wrap gap-2">
                      {!old && (
                        <Button size="sm" onClick={() => setEdit(p)}>
                          <Pencil /> Change
                        </Button>
                      )}
                      <Button
                        size="sm"
                        disabled={act.isPending}
                        onClick={() =>
                          act.mutate({
                            path: `/plans/${p.id}/status`,
                            body: { status: old ? 'active' : 'archived' },
                            done: old ? 'In use again' : 'Archived. Workspaces on it keep it.',
                          })
                        }
                      >
                        {old ? <RotateCcw /> : <Archive />} {old ? 'Use again' : 'Archive'}
                      </Button>
                      {all.length > 1 && (
                        <span className="ml-auto flex gap-2">
                          <Button
                            size="sm"
                            aria-label={`Move ${p.name} forward`}
                            disabled={!i || act.isPending}
                            onClick={() => move(i, -1)}
                          >
                            <ArrowLeft />
                          </Button>
                          <Button
                            size="sm"
                            aria-label={`Move ${p.name} back`}
                            disabled={i === all.length - 1 || act.isPending}
                            onClick={() => move(i, 1)}
                          >
                            <ArrowRight />
                          </Button>
                        </span>
                      )}
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {edit && <PlanDialog plan={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
