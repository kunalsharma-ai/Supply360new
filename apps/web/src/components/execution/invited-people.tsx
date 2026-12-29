'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Copy, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { countryName, fmtAgo, fmtTime } from '@/lib/ingestion';
import { errMsg } from './use-batch-actions';

interface Row {
  id: string;
  ref: string;
  code: string;
  panel: string;
  countryCode: string;
  cell: string;
  sentAt: string | null;
  mailOpenedAt: string | null;
  surveyOpenedAt: string | null;
  outcome: string | null;
  followUps: number;
  lastFollowUpAt: string | null;
  state: 'waiting' | 'opened' | 'finished' | 'not_sent';
  canFollowUp: boolean;
  why: string | null;
}
interface Invited {
  countries: { countryCode: string; invited: number; waiting: number; opened: number }[];
  total: number;
  page: number;
  more: boolean;
  rows: Row[];
}
interface FollowUpResult {
  followedUp: number;
  sent: number;
  skipped: Record<string, number>;
}

const DAY = 24 * 60 * 60_000;

/** One status in words, from the mail to the survey. */
function status(r: Row): [string, 'warning' | 'success' | 'accent' | 'neutral' | 'danger'] {
  if (r.state === 'not_sent') return ['Not sent', 'neutral'];
  if (r.state === 'finished') {
    const o = (r.outcome ?? 'finished').replace(/_/g, ' ');
    return [o.charAt(0).toUpperCase() + o.slice(1), r.outcome === 'complete' ? 'success' : 'neutral'];
  }
  if (r.state === 'opened') return ['Opened the survey', 'accent'];
  return r.mailOpenedAt ? ['Read the mail, survey not opened', 'warning'] : ['Mail not opened yet', 'danger'];
}

/** Why a reminder can't go now, as the time it can go when that is known. */
function whenNext(r: Row): string | null {
  if (!r.why) return null;
  if (r.why === 'Last message less than a day ago') {
    const last = [r.sentAt, r.lastFollowUpAt].filter(Boolean).map((x) => new Date(x!).getTime());
    if (last.length) return `Can send ${fmtAgo(new Date(Math.max(...last) + DAY).toISOString())}`;
  }
  return r.why;
}

/**
 * Everyone this project's survey went to, country by country. People who have not opened the survey keep a
 * Send reminder button until they do. Each person has a short member code (T2O-3FA9-C21B): MADP shows the same code on
 * its Supply360 project page and finds the member by it. Names and contacts stay in MADP.
 */
export function InvitedPeople({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const canSend = useCan('invitations.dispatch');
  const [country, setCountry] = useState('');
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState('');
  const [find, setFind] = useState('');
  const q = useQuery({
    queryKey: ['invited', projectId, country, show, page, find],
    queryFn: () =>
      api<Invited>(
        `/projects/${projectId}/invited?show=${find ? 'all' : show}&page=${page}${country ? `&country=${country}` : ''}${
          find ? `&q=${encodeURIComponent(find)}` : ''
        }`,
      ),
  });
  const follow = useMutation({
    mutationFn: (body: { ids?: string[]; countryCode?: string }) =>
      api<FollowUpResult>(`/projects/${projectId}/invited/follow-up`, { method: 'POST', body }),
    onSuccess: (r) => {
      const skipped = Object.entries(r.skipped)
        .map(([why, n]) => `${fmtN(n)}: ${why.toLowerCase()}`)
        .join('; ');
      if (r.followedUp) toast.success(`Followed up ${fmtN(r.followedUp)}${skipped ? ` (skipped ${skipped})` : ''}`);
      else toast.warning(skipped ? `Nobody followed up. ${skipped}` : 'Nobody to follow up');
      void qc.invalidateQueries({ queryKey: ['invited', projectId] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const d = q.data;
  const waitingHere = d
    ? country
      ? (d.countries.find((c) => c.countryCode === country)?.waiting ?? 0)
      : d.countries.reduce((n, c) => n + c.waiting, 0)
    : 0;

  return (
    <Card>
      <CardHeader
        title="Invited people"
        description="Everyone the survey went to, by country. Until someone opens the survey, Send reminder mails them again through MADP. Each person has a member code; MADP shows the same code, so you can find the member there. Names and e-mails stay in MADP."
        action={
          canSend &&
          country &&
          waitingHere > 0 && (
            <Button size="sm" disabled={follow.isPending} onClick={() => follow.mutate({ countryCode: country })}>
              <BellRing className="size-4" aria-hidden /> Remind everyone in {countryName(country)} who has not opened
              it
            </Button>
          )
        }
      />
      <CardBody>
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !d ? (
          <Loading />
        ) : !d.countries.length ? (
          <Empty title="Nobody invited yet">People appear here as soon as a batch is sent.</Empty>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {[
                { countryCode: '', invited: 0, waiting: 0, opened: 0, all: true },
                ...d.countries.map((c) => ({ ...c, all: false })),
              ].map((c) => (
                <button
                  key={c.countryCode || 'all'}
                  type="button"
                  onClick={() => {
                    setCountry(c.countryCode);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    country === c.countryCode
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-border bg-surface-2 text-muted'
                  }`}
                >
                  {c.all
                    ? 'All countries'
                    : `${countryName(c.countryCode)} · ${fmtN(c.invited)} sent · ${fmtN(c.waiting)} not opened`}
                </button>
              ))}
              <form
                className="ml-auto flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  setFind(typed.trim());
                  setPage(1);
                }}
              >
                <Input
                  aria-label="Find by member code"
                  placeholder="Find member code, e.g. T2O-3FA9-C21B"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    if (!e.target.value) setFind('');
                  }}
                  className="h-8 w-64 text-xs"
                />
                <Button size="sm" variant="ghost" type="submit" aria-label="Find">
                  <Search className="size-4" aria-hidden />
                </Button>
              </form>
              <span className="flex gap-1 text-xs">
                {(['waiting', 'all'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setShow(s);
                      setPage(1);
                    }}
                    className={`rounded-md px-2 py-1 ${show === s ? 'bg-surface-3 font-medium' : 'text-muted'}`}
                  >
                    {s === 'waiting' ? 'Not opened yet' : 'Everyone'}
                  </button>
                ))}
              </span>
            </div>
            {!d.rows.length ? (
              <Empty
                title={
                  find
                    ? `No member with code ${find} here`
                    : show === 'waiting'
                      ? 'Everyone here has opened the survey'
                      : 'Nobody here'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted">
                      <th className="py-2 pr-3 font-medium">Member code</th>
                      <th className="px-3 py-2 font-medium">Country</th>
                      <th className="px-3 py-2 font-medium">Survey sent</th>
                      <th className="px-3 py-2 font-medium">Where they are</th>
                      <th className="px-3 py-2 font-medium">Reminders</th>
                      <th className="py-2 pl-3 text-right font-medium" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {d.rows.map((r) => {
                      const [label, tone] = status(r);
                      const next = whenNext(r);
                      return (
                        <tr key={r.id} className="align-top">
                          <td className="py-2.5 pr-3">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="font-mono text-[13px] font-semibold" title={`MADP reference ${r.ref}`}>
                                {r.code}
                              </span>
                              <button
                                type="button"
                                className="text-muted hover:text-fg"
                                aria-label={`Copy ${r.code}`}
                                title="Copy the code, to find this member in MADP"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(r.code);
                                  toast.success(`Copied ${r.code}`);
                                }}
                              >
                                <Copy className="size-3.5" aria-hidden />
                              </button>
                            </span>
                            <p className="text-[11px] text-muted">{r.panel.toUpperCase()} panel</p>
                          </td>
                          <td className="px-3 py-2.5">
                            {countryName(r.countryCode)}
                            {r.cell && !/^whole market$/i.test(r.cell) && (
                              <p className="text-[11px] text-muted">{r.cell}</p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs" title={fmtTime(r.sentAt)}>
                            {r.sentAt ? fmtAgo(r.sentAt) : '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge tone={tone}>{label}</Badge>
                          </td>
                          <td
                            className="px-3 py-2.5 text-xs"
                            title={r.lastFollowUpAt ? fmtTime(r.lastFollowUpAt) : undefined}
                          >
                            {r.followUps ? (
                              <>
                                {r.followUps} sent
                                <p className="text-[11px] text-muted">last {fmtAgo(r.lastFollowUpAt)}</p>
                              </>
                            ) : (
                              <span className="text-muted">None yet</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {r.state !== 'waiting' ? (
                              <span className="inline-flex items-center gap-1 text-xs text-success">
                                <CheckCircle2 className="size-4" aria-hidden /> No reminder needed
                              </span>
                            ) : r.canFollowUp ? (
                              <Button
                                size="sm"
                                disabled={!canSend || follow.isPending}
                                title={
                                  canSend ? 'Mail them a reminder now, through MADP' : 'Your role can’t send reminders'
                                }
                                onClick={() => follow.mutate({ ids: [r.id] })}
                              >
                                <BellRing className="size-4" aria-hidden /> Send reminder
                              </Button>
                            ) : (
                              <span className="text-xs text-muted">{next}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="mt-3 flex items-center justify-between text-xs text-muted">
                  <span>
                    {fmtN(d.total)} {show === 'waiting' ? 'not opened yet' : 'invited'}
                  </span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
                      Previous
                    </Button>
                    <Button size="sm" variant="ghost" disabled={!d.more} onClick={() => setPage(page + 1)}>
                      Next
                    </Button>
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
