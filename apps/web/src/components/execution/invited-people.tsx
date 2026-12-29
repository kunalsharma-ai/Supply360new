'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, MailOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { countryName, fmtTime } from '@/lib/ingestion';
import { errMsg } from './use-batch-actions';

interface Row {
  id: string;
  ref: string;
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

const STATE: Record<Row['state'], [string, 'warning' | 'success' | 'accent' | 'neutral']> = {
  waiting: ['Not opened yet', 'warning'],
  opened: ['Opened the survey', 'accent'],
  finished: ['Finished', 'success'],
  not_sent: ['Not sent', 'neutral'],
};

/**
 * Everyone this project's survey went to, country by country. People who have not opened the survey keep a
 * Follow up bell until they do. People are shown by panel reference only: names and contacts stay in MADP.
 */
export function InvitedPeople({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const canSend = useCan('invitations.dispatch');
  const [country, setCountry] = useState('');
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['invited', projectId, country, show, page],
    queryFn: () =>
      api<Invited>(`/projects/${projectId}/invited?show=${show}&page=${page}${country ? `&country=${country}` : ''}`),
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
        description="Everyone the survey went to, by country. Until someone opens the survey, the bell sends them a reminder through MADP. Shown by panel reference only."
        action={
          canSend &&
          country &&
          waitingHere > 0 && (
            <Button size="sm" disabled={follow.isPending} onClick={() => follow.mutate({ countryCode: country })}>
              <BellRing className="size-4" aria-hidden /> Follow up all not opened in {country}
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
                    : `${countryName(c.countryCode)} · ${fmtN(c.invited)} invited · ${fmtN(c.waiting)} not opened`}
                </button>
              ))}
              <span className="ml-auto flex gap-1 text-xs">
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
              <Empty title={show === 'waiting' ? 'Everyone here has opened the survey' : 'Nobody here'} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted">
                      <th className="py-2 pr-3 font-medium">Panel reference</th>
                      <th className="px-3 py-2 font-medium">Country · cell</th>
                      <th className="px-3 py-2 font-medium">Sent</th>
                      <th className="px-3 py-2 font-medium">Mail</th>
                      <th className="px-3 py-2 font-medium">Survey</th>
                      <th className="px-3 py-2 text-right font-medium">Follow-ups</th>
                      <th className="py-2 pl-3 text-right font-medium">Follow up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {d.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 font-mono text-xs">
                          {r.panel.toUpperCase()} · {r.ref}
                        </td>
                        <td className="px-3 py-2">
                          {r.countryCode} · {r.cell}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted">{fmtTime(r.sentAt)}</td>
                        <td className="px-3 py-2 text-xs">
                          {r.mailOpenedAt ? (
                            <span className="inline-flex items-center gap-1 text-success">
                              <MailOpen className="size-3.5" aria-hidden /> Opened
                            </span>
                          ) : (
                            <span className="text-muted">Not opened</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={STATE[r.state][1]}>
                            {r.state === 'finished' ? (r.outcome ?? 'finished').replace('_', ' ') : STATE[r.state][0]}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right text-xs">
                          {r.followUps ? `${r.followUps} · last ${fmtTime(r.lastFollowUpAt)}` : '—'}
                        </td>
                        <td className="py-2 pl-3 text-right">
                          {r.state !== 'waiting' ? (
                            <CheckCircle2 className="ml-auto size-4 text-success" aria-label="Opened" />
                          ) : (
                            <Button
                              size="sm"
                              variant={r.canFollowUp ? 'primary' : 'ghost'}
                              disabled={!canSend || !r.canFollowUp || follow.isPending}
                              title={r.why ?? 'Send a reminder now'}
                              aria-label={`Follow up ${r.ref}${r.why ? ` (${r.why})` : ''}`}
                              onClick={() => follow.mutate({ ids: [r.id] })}
                            >
                              <BellRing className="size-4" aria-hidden />
                            </Button>
                          )}
                          {r.state === 'waiting' && r.why && <p className="mt-0.5 text-[11px] text-muted">{r.why}</p>}
                        </td>
                      </tr>
                    ))}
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
