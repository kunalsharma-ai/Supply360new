'use client';
import { isPriceOver, PriceAsk, type PriceDecision, type PriceRequest, type PriceState } from '@s360/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Plus, Rocket, Send, Undo2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { CountryPicker } from '@/components/audience/filter-pickers';
import { PageHeader } from '@/components/page-header';
import { ProjectFacts } from '@/components/prices/facts';
import { usePrices } from '@/components/prices/use-prices';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/ingestion';
import { money } from '@/lib/money';

/** As the client sees it: whose turn it is. */
const STATE: Record<PriceState, [string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger']> = {
  asked: ['With the team', 'warning'],
  priced: ['Your price is here', 'accent'],
  confirmed: ['Launch confirmed', 'success'],
  declined: ['You declined', 'neutral'],
  withdrawn: ['Withdrawn', 'neutral'],
  refused: ['No offer possible', 'danger'],
  launched: ['Launched', 'success'],
};
const today = () => new Date().toISOString().slice(0, 10);
const wrong = (e: unknown) =>
  e instanceof ApiError
    ? (e.problem.errors?.map((x) => x.message).join('. ') ?? e.problem.detail ?? e.message)
    : 'Samp360 DIY cannot be reached right now. Try again.';

function Ask({ again, onClose }: { again: PriceRequest | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [countries, setCountries] = useState<string[]>(again?.countries ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ask = useMutation({
    mutationFn: (body: PriceAsk) => api('/prices', { method: 'POST', body }),
    onSuccess: () => {
      toast.success('Your project is with the team. The price appears here.');
      void qc.invalidateQueries({ queryKey: ['prices'] });
      onClose();
    },
    onError: (e) => toast.error(wrong(e)),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = PriceAsk.safeParse({
      title: f.get('title'),
      details: f.get('details'),
      countries,
      completes: Number(f.get('completes')),
      minutes: Number(f.get('minutes')),
      neededBy: f.get('neededBy') || null,
    });
    if (!body.success)
      return setErrors(Object.fromEntries(body.error.issues.map((i) => [String(i.path[0]), i.message])));
    setErrors({});
    ask.mutate(body.data);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Ask for a price"
      description="Describe the project. Asking is free, and nothing starts before you confirm the launch."
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Project" required error={errors.title}>
          <Input name="title" defaultValue={again?.title} maxLength={140} placeholder="Coffee study" autoFocus />
        </Field>
        <Field
          label="Who should take part, and what else matters"
          required
          error={errors.details}
          hint="Such as age, occupation, and how many of all people fit"
        >
          <Textarea name="details" defaultValue={again?.details} rows={4} maxLength={4000} />
        </Field>
        <div role="group" aria-labelledby="price-countries">
          <Label id="price-countries">
            Countries{' '}
            <span aria-hidden className="text-danger">
              *
            </span>
          </Label>
          <CountryPicker value={countries} onChange={setCountries} />
          {errors.countries && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
              {errors.countries}
            </p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Completes" required error={errors.completes}>
            <Input name="completes" type="number" min={1} defaultValue={again?.completes} />
          </Field>
          <Field label="Minutes" required hint="Length of the survey" error={errors.minutes}>
            <Input name="minutes" type="number" min={1} max={120} defaultValue={again?.minutes} />
          </Field>
          <Field label="Needed by" icon={CalendarDays} error={errors.neededBy}>
            <Input name="neededBy" type="date" min={today()} />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={ask.isPending}>
            <Send /> Send to the team
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type What = PriceDecision['decision'];
const SAY: Record<What, { title: string; text: string; button: string; done: string }> = {
  confirm: {
    title: 'Confirm the launch?',
    text: 'The team starts your project, and the price below is then owed.',
    button: 'Confirm the launch',
    done: 'Confirmed. The team launches your project.',
  },
  decline: {
    title: 'Decline this price?',
    text: 'Nothing starts and nothing is owed. The team can send another price.',
    button: 'Decline',
    done: 'Declined',
  },
  withdraw: {
    title: 'Withdraw this request?',
    text: 'The team stops working on a price. You can ask again at any time.',
    button: 'Withdraw',
    done: 'Withdrawn',
  },
};
function Decide({ r, what, onClose }: { r: PriceRequest; what: What; onClose: () => void }) {
  const qc = useQueryClient();
  const say = SAY[what];
  const act = useMutation({
    mutationFn: (note: string) =>
      api(`/prices/${r.id}/decision`, {
        method: 'POST',
        body: { decision: what, note, ...(what === 'confirm' ? { price: r.price, currency: r.currency } : {}) },
      }),
    onSuccess: () => toast.success(say.done),
    onError: (e) => toast.error(wrong(e)),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['prices'] });
      onClose();
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    act.mutate(String(new FormData(e.currentTarget).get('note')));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={say.title} description={say.text}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <p className="font-bold break-words">{r.title}</p>
          {what === 'confirm' && (
            <p className="font-display mt-1 text-4xl font-extrabold">{money(r.price!, r.currency!)}</p>
          )}
        </div>
        <Field label="A word to the team" hint="If you like">
          <Textarea name="note" rows={2} maxLength={1000} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Not now
          </Button>
          <Button type="submit" variant={what === 'confirm' ? 'primary' : 'danger'} disabled={act.isPending}>
            {say.button}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function Prices() {
  const sees = useCan('projects.read');
  const asks = useCan('projects.manage');
  const decides = useCan('settings.manage');
  const q = usePrices();
  const [asking, setAsking] = useState<PriceRequest | 'new' | null>(null);
  const [deciding, setDeciding] = useState<{ r: PriceRequest; what: What } | null>(null);
  if (!sees) return <NoPermission permission="projects.read" />;
  const add = asks && q.data?.open && (
    <Button variant="primary" onClick={() => setAsking('new')}>
      <Plus /> Ask for a price
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Prices"
        description="Ask what a project costs. You pay only when you decide to launch it."
        actions={add}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error || !q.data ? (
        <ErrorState error={q.error} />
      ) : !q.data.items.length ? (
        <Card>
          {q.data.open ? (
            <Empty title="No price asked for yet" art="projects" action={add}>
              Describe a project, and the Samp360 DIY team answers here with its price.
            </Empty>
          ) : (
            <Empty title="Prices cannot be asked for right now" art="projects">
              The Samp360 DIY team has not opened this yet.
            </Empty>
          )}
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Your requests">
          {q.data.items.map((r) => {
            const over = isPriceOver(r, today());
            const [label, tone] = STATE[r.status];
            return (
              <li key={r.id} data-testid="price">
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold break-words">{r.title}</h2>
                      <p className="text-sm text-muted">
                        Request {r.number}, {r.askedBy}, {fmtTime(r.createdAt)}
                      </p>
                    </div>
                    <Badge tone={over ? 'danger' : tone}>{over ? 'This price has run out' : label}</Badge>
                  </div>
                  <ProjectFacts r={r} />
                  {(r.price !== null || r.teamNote) && (
                    <div className="mt-4 border-t border-border pt-4">
                      {r.price !== null && r.currency && (
                        <p>
                          <span className="font-display text-4xl font-extrabold">{money(r.price, r.currency)}</span>{' '}
                          <span className="text-muted">
                            for the whole project{r.validUntil && `, to confirm until ${fmtDate(r.validUntil)}`}
                          </span>
                        </p>
                      )}
                      {r.teamNote && <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">{r.teamNote}</p>}
                    </div>
                  )}
                  {r.decidedBy && (
                    <p className="mt-3 max-w-prose text-sm break-words text-muted">
                      {r.decidedBy}, {fmtTime(r.decidedAt)}
                      {r.clientNote && `: ${r.clientNote}`}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
                    {r.status === 'priced' && decides && !over && (
                      <Button variant="primary" onClick={() => setDeciding({ r, what: 'confirm' })}>
                        <Rocket /> Confirm the launch
                      </Button>
                    )}
                    {r.status === 'priced' && decides && (
                      <Button onClick={() => setDeciding({ r, what: 'decline' })}>
                        <X /> Decline
                      </Button>
                    )}
                    {r.status === 'priced' && !decides && (
                      <p className="text-sm text-muted">An admin of your workspace confirms or declines the launch.</p>
                    )}
                    {(r.status === 'asked' || (r.status === 'priced' && !decides)) && asks && (
                      <Button onClick={() => setDeciding({ r, what: 'withdraw' })}>
                        <Undo2 /> Withdraw
                      </Button>
                    )}
                    {asks && q.data.open && (over || ['declined', 'withdrawn', 'refused'].includes(r.status)) && (
                      <Button onClick={() => setAsking(r)}>
                        <Plus /> Ask again
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {asking && <Ask again={asking === 'new' ? null : asking} onClose={() => setAsking(null)} />}
      {deciding && <Decide {...deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}
