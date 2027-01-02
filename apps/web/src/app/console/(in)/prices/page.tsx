'use client';
import { PriceAnswer, type ConsolePriceRequest } from '@s360/contracts';
import { Ban, BadgeIndianRupee, Pencil, Rocket } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { PriceBadge, usePaged } from '@/components/console/parts';
import { useAct, useMay } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { ProjectFacts } from '@/components/prices/facts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { fmtDate, fmtTime } from '@/lib/ingestion';
import { money } from '@/lib/money';

const SHOW = {
  all: 'All requests',
  asked: 'Waits for a price',
  priced: 'Price sent',
  confirmed: 'Launch confirmed',
  done: 'Finished',
};

function Answer({ r, onClose }: { r: ConsolePriceRequest; onClose: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const act = useAct(onClose);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = PriceAnswer.safeParse({
      price: Number(f.get('price')),
      currency: f.get('currency'),
      validUntil: f.get('validUntil') || null,
      note: f.get('note'),
    });
    if (!body.success)
      return setErrors(Object.fromEntries(body.error.issues.map((i) => [String(i.path[0]), i.message])));
    act.mutate({ path: `/prices/${r.id}/answer`, body: body.data, done: `Price sent to ${r.askedBy}` });
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={r.price === null ? 'Send a price' : 'Send a new price'}
      description={`For "${r.title}" of ${r.workspace}. They see it at once and decide about the launch.`}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Price for the whole project" required error={errors.price}>
            <Input name="price" type="number" min={0} step="0.01" defaultValue={r.price ?? ''} autoFocus />
          </Field>
          <Field label="Currency" required error={errors.currency}>
            <Input name="currency" defaultValue={r.currency ?? 'INR'} maxLength={3} className="uppercase" />
          </Field>
        </div>
        <Field label="They can confirm it until" hint="Empty: no last day" error={errors.validUntil}>
          <Input name="validUntil" type="date" defaultValue={r.validUntil ?? ''} />
        </Field>
        <Field label="A word to the client" hint="Such as what the price includes, and tax" error={errors.note}>
          <Textarea name="note" rows={3} maxLength={2000} defaultValue={r.teamNote ?? ''} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={act.isPending}>
            Send the price
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Refuse({ r, onClose }: { r: ConsolePriceRequest; onClose: () => void }) {
  const act = useAct(onClose);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get('note'));
    act.mutate({ path: `/prices/${r.id}/refusal`, body: { note }, done: 'The client has been told' });
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Offer no price?"
      description={`${r.workspace} is told, and can change the project and ask again.`}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Why" required hint="The client reads this.">
          <Textarea name="note" minLength={3} maxLength={2000} rows={3} autoFocus />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={act.isPending}>
            Tell the client
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Prices() {
  const router = useRouter();
  const wanted = useSearchParams().get('show') ?? 'all';
  const show = Object.hasOwn(SHOW, wanted) ? wanted : 'all';
  const l = usePaged<ConsolePriceRequest>(
    '/prices',
    'Project, workspace or number',
    show === 'all' ? '' : `&show=${show}`,
  );
  const may = useMay('prices.manage');
  const act = useAct();
  const [open, setOpen] = useState<{ r: ConsolePriceRequest; what: 'answer' | 'refuse' } | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <Top
        actions={
          <>
            {l.search}
            <Select
              aria-label="Show"
              className="h-10 w-auto"
              value={show}
              onChange={(e) => router.replace(e.target.value === 'all' ? '/console/prices' : `?show=${e.target.value}`)}
            >
              {Object.entries(SHOW).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </>
        }
      />
      {l.error ? (
        <ErrorState error={l.error} />
      ) : !l.items ? (
        <Card>
          <Skeleton />
        </Card>
      ) : !l.items.length ? (
        <Card>
          <Empty
            title={l.text || show !== 'all' ? 'No request fits this' : 'Nobody has asked for a price yet'}
            art="projects"
          >
            A client asks on the page Prices of their workspace, and the request arrives here.
          </Empty>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Requests for a price">
          {l.items.map((r) => (
            <li key={r.id} data-testid="price-request">
              <Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold break-words">
                      <span className="text-muted">#{r.number}</span> {r.title}
                    </h2>
                    <p className="text-sm break-words text-muted">
                      <Link
                        href={`/console/workspaces/${r.workspaceId}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        {r.workspace}
                      </Link>
                      , {r.askedBy}, {r.email}, {fmtTime(r.createdAt)}
                    </p>
                  </div>
                  <PriceBadge s={r.status} />
                </div>
                <ProjectFacts r={r} />
                {r.price !== null && r.currency && (
                  <p className="mt-4">
                    <span className="font-display text-3xl font-extrabold">{money(r.price, r.currency)}</span>{' '}
                    <span className="text-muted">
                      {r.validUntil ? `to confirm until ${fmtDate(r.validUntil)}` : 'without a last day'}
                    </span>
                  </p>
                )}
                {r.teamNote && <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">{r.teamNote}</p>}
                {r.decidedBy && (
                  <p className="mt-3 max-w-prose text-sm break-words">
                    <span className="font-semibold">{r.decidedBy}</span>, {fmtTime(r.decidedAt)}
                    {r.clientNote && `: ${r.clientNote}`}
                  </p>
                )}
                {may && ['asked', 'priced', 'declined', 'confirmed'].includes(r.status) && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {r.status === 'confirmed' ? (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={act.isPending}
                        onClick={() => act.mutate({ path: `/prices/${r.id}/launched`, done: 'Marked as launched' })}
                      >
                        <Rocket /> The project is launched
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={r.status === 'asked' ? 'primary' : undefined}
                        onClick={() => setOpen({ r, what: 'answer' })}
                      >
                        {r.price === null ? <BadgeIndianRupee /> : <Pencil />}{' '}
                        {r.price === null ? 'Send a price' : 'Send a new price'}
                      </Button>
                    )}
                    {(r.status === 'asked' || r.status === 'priced') && (
                      <Button size="sm" onClick={() => setOpen({ r, what: 'refuse' })}>
                        <Ban /> Offer no price
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {l.footer && <div className="mt-4 flex items-center justify-end gap-2 text-sm text-muted">{l.footer}</div>}
      {open?.what === 'answer' && <Answer r={open.r} onClose={close} />}
      {open?.what === 'refuse' && <Refuse r={open.r} onClose={close} />}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Prices />
    </Suspense>
  );
}
