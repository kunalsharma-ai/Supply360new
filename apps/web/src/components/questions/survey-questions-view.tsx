'use client';
import { supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircleQuestion, Send, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { countryName, fmtTime } from '@/lib/ingestion';
import { errMsg } from '@/components/execution/use-batch-actions';

interface Question {
  id: string;
  project: { id: string; projectCode: string | null; name: string | null } | null;
  countryCode: string | null;
  panel: string;
  /** Same member code as MADP shows, e.g. T2O-3FA9-C21B. */
  code: string | null;
  question: string;
  askedAt: string;
  status: 'new' | 'client_told' | 'answered';
  clientNote: string | null;
  clientToldAt: string | null;
  answer: string | null;
  answeredAt: string | null;
}
interface List {
  counts: { new: number; client_told: number; answered: number };
  items: Question[];
}
const TABS = [
  ['open', 'Waiting for an answer'],
  ['new', 'New'],
  ['client_told', 'Client told'],
  ['answered', 'Answered'],
  ['', 'All'],
] as const;
const TONE = { new: 'warning', client_told: 'accent', answered: 'success' } as const;
const LABEL = { new: 'New', client_told: 'Client told', answered: 'Answered' } as const;

/**
 * Questions members asked about a survey, from their panel's Help page through MADP. Shown without the member's name,
 * e-mail or phone. Tell the client and note what was said; answer, and MADP's support team sends the answer.
 */
export function SurveyQuestionsView() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('open');
  const q = useQuery({
    queryKey: ['survey-questions', tab],
    queryFn: () => api<List>(`/survey-questions${tab ? `?status=${tab}` : ''}`),
  });
  return (
    <>
      <PageHeader
        title="Survey questions"
        description="What members asked about a survey, sent by MADP from their panel's Help page. No name, e-mail or phone. Tell the client, then answer: MADP's support team sends your answer to the member."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <button
            key={k || 'all'}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              tab === k ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-surface-2 text-muted'
            }`}
          >
            {label}
            {k && k !== 'open' && q.data ? ` · ${q.data.counts[k]}` : ''}
          </button>
        ))}
      </div>
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : !q.data.items.length ? (
        <Card>
          <Empty title="No questions here">
            Questions arrive with MADP&apos;s delivery reports when a member raises a ticket about one of your surveys.
          </Empty>
        </Card>
      ) : (
        <div className="space-y-3">
          {q.data.items.map((x) => (
            <QuestionCard key={x.id} x={x} />
          ))}
        </div>
      )}
    </>
  );
}

function QuestionCard({ x }: { x: Question }) {
  const qc = useQueryClient();
  const canAct = useCan('invitations.dispatch');
  const [note, setNote] = useState(x.clientNote ?? '');
  const [answer, setAnswer] = useState(x.answer ?? '');
  const done = () => void qc.invalidateQueries({ queryKey: ['survey-questions'] });
  const told = useMutation({
    mutationFn: () => api(`/survey-questions/${x.id}/client`, { method: 'PUT', body: { clientNote: note } }),
    onSuccess: () => {
      toast.success('Noted: the client was told');
      done();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const send = useMutation({
    mutationFn: () => api(`/survey-questions/${x.id}/answer`, { method: 'POST', body: { answer } }),
    onSuccess: () => {
      toast.success('Answer sent to MADP: its support team sends it to the member');
      done();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Card>
      <CardBody>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded-lg bg-accent/15 p-2 text-accent">
              <MessageCircleQuestion className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium">&ldquo;{x.question}&rdquo;</p>
              <p className="mt-1 text-xs text-muted">
                {x.project ? (
                  <Link className="underline" href={`/projects/${x.project.id}`}>
                    {x.project.projectCode ? `${supplyCode(x.project.projectCode)} · ` : ''}
                    {x.project.name}
                  </Link>
                ) : (
                  'Project not known here'
                )}
                {x.countryCode ? ` · ${countryName(x.countryCode)}` : ''} ·{' '}
                {x.code ? (
                  <span className="font-mono font-semibold" title="The same code finds this member in MADP">
                    {x.code}
                  </span>
                ) : (
                  `${x.panel.toUpperCase()} member`
                )}{' '}
                · asked {fmtTime(x.askedAt)}
              </p>
            </div>
          </div>
          <Badge tone={TONE[x.status]}>{LABEL[x.status]}</Badge>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor={`n-${x.id}`}>1. What you told the client</Label>
            <textarea
              id={`n-${x.id}`}
              className="mt-1 w-full rounded-lg border border-border bg-surface-2 p-2 text-sm"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Told the client the car question has no 'None' option."
              disabled={!canAct}
            />
            <Button
              size="sm"
              className="mt-2"
              disabled={!canAct || note.trim().length < 2 || told.isPending}
              onClick={() => told.mutate()}
            >
              <UserCheck className="size-4" aria-hidden /> Client told
            </Button>
            {x.clientToldAt && <p className="mt-1 text-[11px] text-muted">Noted {fmtTime(x.clientToldAt)}</p>}
          </div>
          <div>
            <Label htmlFor={`a-${x.id}`}>2. Answer for the member</Label>
            <textarea
              id={`a-${x.id}`}
              className="mt-1 w-full rounded-lg border border-border bg-surface-2 p-2 text-sm"
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Plain words. No links that ask for personal details."
              disabled={!canAct}
            />
            <Button
              size="sm"
              variant="primary"
              className="mt-2"
              disabled={!canAct || answer.trim().length < 2 || send.isPending}
              onClick={() => send.mutate()}
            >
              <Send className="size-4" aria-hidden /> {x.answeredAt ? 'Send a new answer' : 'Send answer'}
            </Button>
            {x.answeredAt && (
              <p className="mt-1 text-[11px] text-muted">
                Sent {fmtTime(x.answeredAt)}; MADP&apos;s support team sends it to the member.
              </p>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
