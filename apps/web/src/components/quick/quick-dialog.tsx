'use client';
import {
  EntryLinkApproval,
  IGNORE_EFFECT,
  type IgnorableCheck,
  type LaunchReadiness,
  type QuickPlan,
  type QuickResult,
} from '@s360/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Info, PackageCheck, Rocket, Sparkles, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { cellLabel, describeCriteria, fmtN, type Attribute, type Catalogue } from '@/lib/audience';
import { countryName } from '@/lib/ingestion';

export const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

export const usePlan = (projectId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: ['quick-setup', projectId],
    queryFn: () => api<QuickPlan>(`/projects/${projectId}/quick-setup`),
    enabled: enabled && !!projectId,
    retry: false,
    staleTime: 60_000,
  });

const linkOk = (url: string) => EntryLinkApproval.safeParse({ entryUrl: url.trim() }).success;

/**
 * Shows what will be chosen and held, then does it in one press: with `launch` the project goes live too. Nothing
 * a person already set is changed, and no invitation is sent from here.
 */
export function QuickDialog({
  projectId,
  projectName,
  launch,
  missingLinks = [],
  skippable = [],
  onClose,
  onDone,
}: {
  projectId: string;
  projectName: string;
  launch: boolean;
  missingLinks?: string[];
  /** Failing checks the project can launch without. Pressing Launch here is the choice to do so. */
  skippable?: LaunchReadiness['skippable'];
  onClose: () => void;
  onDone: () => void;
}) {
  const plan = usePlan(projectId, true);
  const catalogue = useQuery({
    queryKey: ['audience-attributes'],
    queryFn: () => api<Catalogue>('/audience/attributes'),
    retry: false,
  });
  const attrs: Attribute[] = catalogue.data?.attributes ?? [];
  const [links, setLinks] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuickResult | null>(null);
  const [noLinks, setNoLinks] = useState(false);
  const run = useMutation({
    mutationFn: (skip: IgnorableCheck[]) =>
      api<QuickResult>(`/projects/${projectId}/quick-setup`, {
        method: 'POST',
        body: {
          launch,
          entryLinks: Object.fromEntries(
            missingLinks.filter((cc) => linkOk(links[cc] ?? '')).map((cc) => [cc, links[cc]!.trim()]),
          ),
          ignore: launch ? [...skippable.map((c) => c.key), ...(noLinks ? ['entry_link'] : []), ...skip] : [],
        },
      }),
    onSuccess: (r) => {
      onDone();
      if (r.problems.length) return setResult(r);
      toast.success(r.launched ? 'Launched' : `Done: ${fmtN(r.held)} people held`);
      onClose();
    },
    onError: (e) => {
      onDone();
      toast.error(errMsg(e));
    },
  });
  // Without a link is fine once the person says so; a half-typed one is not.
  const linksReady = missingLinks.every((cc) => linkOk(links[cc] ?? '') || (noLinks && !links[cc]?.trim()));
  const cells = plan.data?.cells ?? [];

  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={launch ? `Launch ${projectName}` : 'Set up the audience for me'}
      description={
        launch
          ? 'Samp360 DIY has picked the people. Check them and launch. Nobody is contacted yet.'
          : 'Chooses the audience, sets the limit and holds people for every open quota. Nobody is contacted.'
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate([]);
        }}
      >
        <div className="max-h-[62vh] space-y-4 overflow-y-auto pr-2">
          {missingLinks.map((cc) => {
            const v = links[cc] ?? '';
            const bad = !!v.trim() && !linkOk(v);
            return (
              <div key={cc}>
                <Label htmlFor={`link-${cc}`}>Survey entry link for {countryName(cc)}</Label>
                <Input
                  id={`link-${cc}`}
                  type="url"
                  required={!noLinks}
                  aria-invalid={bad}
                  aria-describedby={`link-${cc}-help`}
                  placeholder="https://samptrek.example/s/Ab12Cd34?vid=[UID]"
                  value={v}
                  onChange={(e) => setLinks({ ...links, [cc]: e.target.value })}
                />
                <p id={`link-${cc}-help`} className={`mt-1 text-xs ${bad ? 'text-danger' : 'text-muted'}`}>
                  {bad
                    ? 'The link must start with https:// and contain [UID].'
                    : 'Copy it from SampTrek: the project, Vendors & links, Samp360 DIY, live link. You paste it only once.'}
                </p>
              </div>
            );
          })}
          {launch && missingLinks.length > 0 && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--accent)]"
                checked={noLinks}
                onChange={(e) => setNoLinks(e.target.checked)}
              />
              <span>
                Launch without a missing link
                <span className="block text-xs text-muted">{IGNORE_EFFECT.entry_link}</span>
              </span>
            </label>
          )}
          {skippable.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-400/20 p-4 text-sm">
              <p className="font-semibold">Not complete, and ignored when you launch:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {skippable.map((c) => (
                  <li key={c.key}>
                    {c.text}
                    <span className="block text-xs">{IGNORE_EFFECT[c.key]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {plan.isLoading ? (
            <Loading label="Finding the right people" />
          ) : plan.error ? (
            <ErrorState error={plan.error} />
          ) : (
            <ul className="space-y-3">
              {plan.data!.blockers.map((b) => (
                <li
                  key={b}
                  className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-400/20 p-4 text-sm text-warning"
                >
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {b}
                </li>
              ))}
              {plan.data!.marketplace.length > 0 && (
                <li className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 p-4 text-sm">
                  <PackageCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    This project was ordered in SampTrek&apos;s Marketplace ({plan.data!.marketplace.join(', ')}). Its
                    audience and numbers are used as they are.
                  </span>
                </li>
              )}
              {cells.map((c) => (
                <li key={c.id} data-testid="plan-cell" className="rounded-2xl border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold">{c.isMarketCell ? countryName(c.countryCode) : cellLabel(c)}</p>
                    <Badge tone={c.chosen ? 'success' : 'accent'}>
                      {c.chosen ? 'Your choice' : 'Selected for you'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm">{describeCriteria(c.criteria, attrs)}</p>
                  {c.basis && <p className="mt-0.5 text-xs text-muted">From the brief. {c.basis}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                    <span>
                      <Users className="mr-1 inline size-3.5" aria-hidden />
                      {c.available == null ? 'Not counted' : `${fmtN(c.available)} people on the panels`}
                    </span>
                    <span>{fmtN(c.needed)} completes needed</span>
                    <span>{c.held ? `${fmtN(c.held)} already held` : `up to ${fmtN(c.toHold)} will be held`}</span>
                  </p>
                  {c.available === 0 && (
                    <p className="mt-2 text-xs text-warning">
                      Nobody on the panels matches yet. Choose a wider audience for this quota.
                    </p>
                  )}
                  {c.notes.map((n) => (
                    <p key={n} className="mt-2 flex items-start gap-1.5 text-xs text-muted">
                      <Info className="mt-px size-3.5 shrink-0" aria-hidden /> {n}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {result && (
            <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
              <p className="font-medium">
                {launch ? 'Not launched: people could not be held for every quota.' : 'Some quotas still need you.'}
              </p>
              <ul className="mt-1 list-disc pl-5">
                {result.problems.map((p) => (
                  <li key={p.cell}>
                    {p.cell}: {p.detail}
                  </li>
                ))}
              </ul>
              {launch && result.canSkip && (
                <div className="mt-3 space-y-2 text-text">
                  <p>{IGNORE_EFFECT.audience}</p>
                  <Button
                    type="button"
                    disabled={run.isPending || !linksReady}
                    onClick={() => run.mutate(['audience'])}
                  >
                    <Rocket /> Ignore and launch
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {launch && (
            <Button asChild variant="ghost" className="mr-auto">
              <Link href={`/projects/${projectId}/audience`}>Change the audience</Link>
            </Button>
          )}
          <Button variant="ghost" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={run.isPending || !cells.length || !!plan.data?.blockers.length || !linksReady}
          >
            {launch ? <Rocket /> : <Sparkles />}
            {run.isPending ? (launch ? 'Launching' : 'Setting up') : launch ? 'Launch now' : 'Set it up'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
