'use client';
import { supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bookmark, ChevronDown, History, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { CriteriaChips } from '@/components/audience/criteria-chips';
import { IconTile } from '@/components/fun/icon-tile';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN, leftOut, type Attribute, type Catalogue, type Segment, type Selection } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { fmtDate, fmtTime } from '@/lib/ingestion';

/** Rows shown per project before asking for the rest. */
const FEW = 4;

export default function SegmentsPage() {
  const canRead = useCan('audience.read');
  const canEdit = useCan('audience.select');
  const qc = useQueryClient();
  const segments = useQuery({
    queryKey: ['segments'],
    queryFn: () => api<{ items: Segment[] }>('/audience/segments'),
    enabled: canRead,
  });
  const selections = useQuery({
    queryKey: ['selections'],
    queryFn: () => api<{ items: Selection[] }>('/audience/selections'),
    enabled: canRead,
  });
  // Only for wording: without MADP the chips fall back to the stored keys and values.
  const catalogue = useQuery({
    queryKey: ['audience-attributes'],
    queryFn: () => api<Catalogue>('/audience/attributes'),
    enabled: canRead,
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/audience/segments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Saved audience deleted');
      void qc.invalidateQueries({ queryKey: ['segments'] });
    },
  });
  if (!canRead) return <NoPermission permission="audience.read" />;
  const attributes = catalogue.data?.attributes ?? [];
  const projects = [...Map.groupBy(selections.data?.items ?? [], (s) => s.projectId).values()];

  return (
    <>
      <PageHeader
        title="Saved audiences"
        description="Audiences you saved to use again, and who was picked for each project."
        actions={
          <Button asChild variant="primary">
            <Link href="/audience/finder">Find an audience</Link>
          </Button>
        }
      />
      <div className="space-y-10">
        <section aria-labelledby="saved-h">
          <SectionTitle
            id="saved-h"
            icon={Bookmark}
            tint="from-emerald-400 to-teal-600"
            title="Saved audiences"
            text="Open one to count it again or change it."
          />
          {segments.isLoading ? (
            <Loading />
          ) : segments.error ? (
            <ErrorState error={segments.error} />
          ) : !segments.data?.items.length ? (
            <Card>
              <Empty title="Nothing saved yet">
                On Find people, describe who you need and press Save for later. It will be here next time.
              </Empty>
            </Card>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {segments.data.items.map((s, i) => (
                <li key={s.id} className="fun-pop flex" style={{ ['--d' as string]: `${Math.min(i, 8) * 40}ms` }}>
                  <Card className="flex w-full flex-col gap-3 p-4">
                    <div>
                      <h3 className="font-semibold break-words">{s.name}</h3>
                      <p className="text-xs text-muted">Saved {fmtDate(s.createdAt)}</p>
                    </div>
                    <CriteriaChips criteria={s.criteria} attributes={attributes} />
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <Button asChild size="sm">
                        <Link href={`/audience/finder?segment=${s.id}`} aria-label={`Open ${s.name}`}>
                          Open and count <ArrowRight />
                        </Link>
                      </Button>
                      {canEdit && (
                        <Button
                          size="icon"
                          aria-label={`Delete ${s.name}`}
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(s.id)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="picked-h">
          <SectionTitle
            id="picked-h"
            icon={History}
            tint="from-sky-500 to-indigo-600"
            title="Who was picked, by project"
            text="Written each time people are held, and never changed later. Only numbers are kept here, no names."
          />
          {selections.isLoading ? (
            <Loading />
          ) : selections.error ? (
            <ErrorState error={selections.error} />
          ) : !projects.length ? (
            <Card>
              <Empty title="Nobody picked yet">Hold people for a quota and the record appears here.</Empty>
            </Card>
          ) : (
            <div className="space-y-4">
              {projects.map((items) => (
                <ProjectPicks key={items[0]!.projectId} items={items} attributes={attributes} />
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function SectionTitle({
  id,
  title,
  text,
  ...look
}: { id: string; title: string; text: string } & Omit<Parameters<typeof IconTile>[0], 'size'>) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <IconTile {...look} />
      <div>
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        <p className="text-xs text-muted">{text}</p>
      </div>
    </div>
  );
}

/** One project's selections, newest first. */
function ProjectPicks({ items, attributes }: { items: Selection[]; attributes: Attribute[] }) {
  const [all, setAll] = useState(false);
  const p = items[0]!;
  const th = 'px-3 py-2.5 font-medium';
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">
            {p.projectName} {p.dataMode === 'demo' && <Badge tone="demo">DEMO</Badge>}
          </h3>
          <p className="text-xs text-muted">
            <span className="font-mono">{supplyCode(p.projectCode)}</span> · picked {items.length} time
            {items.length === 1 ? '' : 's'}
          </p>
        </div>
        <Button asChild size="sm">
          <Link href={`/projects/${p.projectId}/audience`} aria-label={`Open quotas of ${supplyCode(p.projectCode)}`}>
            Open quotas <ArrowRight />
          </Link>
        </Button>
      </div>
      <div className="border-t border-border dt dt-scroll" tabIndex={0}>
        <table role="table" className="w-full text-sm">
          <thead role="rowgroup">
            <tr role="row" className="bg-surface-2 text-left text-xs text-muted">
              <th role="columnheader" className={cn(th, 'pl-5')}>
                When
              </th>
              <th role="columnheader" className={th}>
                Quota
              </th>
              <th role="columnheader" className={th}>
                Who
              </th>
              <th role="columnheader" className={cn(th, 'text-right')}>
                Could be picked
              </th>
              <th role="columnheader" className={cn(th, 'text-right')}>
                Picked
              </th>
              <th role="columnheader" className={cn(th, 'pr-5')}>
                Left out by MADP
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-border">
            {(all ? items : items.slice(0, FEW)).map((s) => (
              <tr role="row" key={s.id}>
                <td
                  role="cell"
                  data-head="When"
                  className="px-3 py-3 pl-5 text-xs whitespace-nowrap text-muted tabular-nums"
                >
                  {fmtTime(s.createdAt)}
                </td>
                <td role="cell" data-head="Quota" className="px-3 py-3 font-medium">
                  {s.countryCode} · {s.cellName}
                </td>
                <td role="cell" data-head="Who" className="px-3 py-3">
                  <CriteriaChips criteria={s.criteria} attributes={attributes} />
                </td>
                <td role="cell" data-head="Could be picked" className="px-3 py-3 text-right tabular-nums">
                  {fmtN(s.eligible)}
                </td>
                <td role="cell" data-head="Picked" className="px-3 py-3 text-right text-base font-bold tabular-nums">
                  {fmtN(s.refs)}
                </td>
                <td role="cell" data-head="Left out by MADP" className="px-3 py-3 pr-5 text-xs text-muted">
                  {leftOut(s.excluded)
                    .map((x) => `${fmtN(x.n)} ${x.label}`)
                    .join(', ') || 'Nobody'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > FEW && (
        <div className="border-t border-border px-5 py-3">
          <Button size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${items.length}`}
            <ChevronDown className={cn('transition-transform', all && 'rotate-180')} />
          </Button>
        </div>
      )}
    </Card>
  );
}
