'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellDot, Check, CheckCheck, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { AlertSettingsCard } from '@/components/alerts/alert-settings';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtTime } from '@/lib/ingestion';

type N = {
  id: string;
  title: string;
  body: string;
  severity: string;
  kind: string;
  createdAt: string;
  readAt: string | null;
};

const URGENT = { icon: CircleAlert, look: 'bg-danger/12 text-danger', word: 'Urgent' };
const LOOK: Record<string, typeof URGENT> = {
  critical: URGENT,
  danger: URGENT,
  warning: { icon: TriangleAlert, look: 'bg-warning/12 text-warning', word: 'Look at this' },
};
const GOOD_TO_KNOW = { icon: Info, look: 'bg-accent/12 text-accent', word: 'Good to know' };

const dayOf = (iso: string) => {
  const d = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (d >= start) return 'Today';
  if (d.getTime() >= start.getTime() - 86_400_000) return 'Yesterday';
  return 'Earlier';
};

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ items: N[]; unread: number }>('/notifications'),
  });
  const read = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => api(`/notifications/${id}/read`, { method: 'POST' }))),
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const unread = q.data?.items.filter((n) => !n.readAt) ?? [];
  const items = show === 'unread' ? unread : (q.data?.items ?? []);
  const days = ['Today', 'Yesterday', 'Earlier'].map((day) => ({
    day,
    items: items.filter((n) => dayOf(n.createdAt) === day),
  }));
  return (
    <>
      <PageHeader title="Notifications" description="Problems, risks and targets reached." />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-label="Inbox">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Tabs
              label="Which notifications"
              className="mb-0"
              value={show}
              onChange={setShow}
              items={[
                { key: 'all', label: 'All', icon: Bell },
                { key: 'unread', label: `Unread${unread.length ? ` · ${unread.length}` : ''}`, icon: BellDot },
              ]}
            />
            {unread.length > 0 && (
              <Button size="sm" disabled={read.isPending} onClick={() => read.mutate(unread.map((n) => n.id))}>
                <CheckCheck /> Mark all as read
              </Button>
            )}
          </div>
          <Card>
            {q.isLoading ? (
              <Skeleton rows={6} />
            ) : q.error ? (
              <ErrorState error={q.error} />
            ) : !items.length ? (
              <Empty title={show === 'unread' ? 'All read' : 'No notifications'}>
                {show === 'unread'
                  ? 'Nothing is waiting for you.'
                  : 'Alerts appear here once projects and integrations are running.'}
              </Empty>
            ) : (
              days
                .filter((d) => d.items.length)
                .map((d) => (
                  <div key={d.day} className="not-last:border-b not-last:border-border">
                    <h2 className="px-5 pt-4 pb-1 text-xs font-bold text-muted">{d.day}</h2>
                    <ul className="divide-y divide-border">
                      {d.items.map((n) => {
                        const l = LOOK[n.severity] ?? GOOD_TO_KNOW;
                        return (
                          <li key={n.id} className="flex flex-wrap items-start gap-3.5 px-5 py-3.5 sm:flex-nowrap">
                            <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', l.look)}>
                              <l.icon className="size-5" aria-hidden />
                              <span className="sr-only">{l.word}</span>
                            </span>
                            <div className="min-w-0 flex-1 basis-40">
                              <p className={cn('text-sm text-pretty', !n.readAt && 'font-bold')}>
                                {n.title}
                                {!n.readAt && (
                                  <span className="ml-2 inline-block size-2 rounded-full bg-accent align-middle">
                                    <span className="sr-only">Unread</span>
                                  </span>
                                )}
                              </p>
                              <p className="mt-0.5 text-sm break-words text-muted">{n.body}</p>
                              <p className="mt-1 text-xs text-muted tabular-nums">{fmtTime(n.createdAt)}</p>
                            </div>
                            {!n.readAt && (
                              <Button
                                size="sm"
                                disabled={read.isPending}
                                aria-label={`Mark read: ${n.title}`}
                                onClick={() => read.mutate([n.id])}
                              >
                                <Check /> Read
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
            )}
          </Card>
        </section>
        <AlertSettingsCard />
      </div>
    </>
  );
}
