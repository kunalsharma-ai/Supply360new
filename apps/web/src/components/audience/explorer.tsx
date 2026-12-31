'use client';
import type { AudienceCriteria } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Calculator, RotateCcw, Save, Users } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { describeCriteria, unfinished, type Catalogue, type Counts, type Segment } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { CountsView } from './counts-view';
import { CriteriaBuilder } from './criteria-builder';

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SHORTCUTS = 6;

/** Describe who you need, count them, and keep the description for later. Nothing here holds or contacts anyone. */
export function AudienceExplorer() {
  const canRead = useCan('audience.read');
  const canSave = useCan('audience.select');
  const qc = useQueryClient();
  const params = useSearchParams();
  const [criteria, setCriteria] = useState<AudienceCriteria>({});
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const catalogue = useQuery({
    queryKey: ['audience-attributes'],
    queryFn: () => api<Catalogue>('/audience/attributes'),
    enabled: canRead,
    retry: false,
  });
  const segments = useQuery({
    queryKey: ['segments'],
    queryFn: () => api<{ items: Segment[] }>('/audience/segments'),
    enabled: canRead,
  });
  const count = useMutation({
    mutationFn: (c: AudienceCriteria) => api<Counts>('/audience/counts', { method: 'POST', body: c }),
    onError: (e) => toast.error(errMsg(e)),
  });
  const save = useMutation({
    mutationFn: () => api<Segment>('/audience/segments', { method: 'POST', body: { name, criteria } }),
    onSuccess: (s) => {
      toast.success(`Saved “${s.name}”`);
      setName('');
      setSaving(false);
      void qc.invalidateQueries({ queryKey: ['segments'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const attributes = catalogue.data?.attributes ?? [];
  const use = (s: Segment) => {
    setCriteria(s.criteria);
    // An old saved audience can hold a filter MADP cannot match; it is shown to be fixed, not counted.
    if (unfinished(s.criteria, attributes).length) count.reset();
    else count.mutate(s.criteria);
  };
  const segmentId = params.get('segment');
  const opened = useRef<string | null>(null);
  useEffect(() => {
    // Once per link: the list refreshes after a save and must not undo what was changed since.
    if (!catalogue.data || opened.current === segmentId) return;
    const s = segments.data?.items.find((x) => x.id === segmentId);
    if (!s) return;
    opened.current = segmentId;
    use(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentId, segments.data, catalogue.data]);

  if (!canRead) return <NoPermission permission="audience.read" />;
  const blocked = unfinished(criteria, attributes);
  const noSource = catalogue.error instanceof ApiError && catalogue.error.problem.code === 'no_audience_source';
  const saved = segments.data?.items ?? [];
  const stale = !!count.data && !same(count.variables, criteria);

  return (
    <>
      <PageHeader
        title="Find people"
        description="Describe who you need and see how many people can be reached. This only counts: nobody is held or contacted."
        actions={
          catalogue.data &&
          (catalogue.data.source.mode === 'fixture' ? (
            <Badge tone="demo">Demo data</Badge>
          ) : (
            <Badge tone="accent">MADP LIVE</Badge>
          ))
        }
      />
      {catalogue.isLoading ? (
        <Loading />
      ) : noSource ? (
        <Card>
          <Empty
            title="MADP is not connected"
            action={
              <Button asChild variant="primary">
                <Link href="/integrations/madp">Connect MADP</Link>
              </Button>
            }
          >
            Counts come from MADP. Connect it in Settings first, or start with demo data.
          </Empty>
        </Card>
      ) : catalogue.error ? (
        <ErrorState error={catalogue.error} />
      ) : (
        <div className="space-y-6">
          {saved.length > 0 && (
            <div role="group" aria-label="Saved audiences" className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold text-muted">Start from a saved audience</span>
              {saved.slice(0, SHORTCUTS).map((s) => {
                const on = same(s.criteria, criteria);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    title={describeCriteria(s.criteria, attributes)}
                    onClick={() => use(s)}
                    className={cn(
                      'inline-flex h-9 max-w-64 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-2',
                      on && 'outline-2 outline-accent',
                    )}
                  >
                    <Bookmark className="size-3.5 shrink-0 text-accent" aria-hidden />
                    <span className="truncate">{s.name}</span>
                  </button>
                );
              })}
              <Link
                href="/audience/segments"
                className="px-2 py-1 text-xs font-semibold text-accent underline underline-offset-2"
              >
                {saved.length > SHORTCUTS ? `See all ${saved.length}` : 'Manage'}
              </Link>
            </div>
          )}
          <Card>
            <CardBody>
              <CriteriaBuilder value={criteria} onChange={setCriteria} attributes={attributes} />
            </CardBody>
            <div className="flex flex-wrap items-center gap-3 rounded-b-xl border-t border-border bg-surface-2 px-5 py-4">
              <div className="min-w-0 flex-1 basis-64">
                {blocked.length > 0 ? (
                  <p className="text-sm text-warning">Finish or remove first: {blocked.join(', ')}</p>
                ) : (
                  <>
                    <p className="text-xs text-muted">Looking for</p>
                    <p className="text-sm font-medium break-words" data-testid="looking-for">
                      {describeCriteria(criteria, attributes)}
                    </p>
                  </>
                )}
              </div>
              <Button disabled={same(criteria, {})} onClick={() => setCriteria({})}>
                <RotateCcw /> Start over
              </Button>
              {canSave && (
                <Popover open={saving} onOpenChange={setSaving}>
                  <PopoverTrigger asChild>
                    <Button disabled={blocked.length > 0}>
                      <Save /> Save for later
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" aria-label="Save this audience" className="w-[min(92vw,22rem)] p-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save.mutate();
                      }}
                    >
                      <Label htmlFor="seg-name">Name this audience</Label>
                      <div className="flex gap-2">
                        <Input
                          id="seg-name"
                          data-icon="tag"
                          placeholder="e.g. US urban women"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          className="h-10"
                          disabled={name.trim().length < 2 || save.isPending}
                        >
                          Save
                        </Button>
                      </div>
                    </form>
                  </PopoverContent>
                </Popover>
              )}
              <Button
                variant="primary"
                size="lg"
                disabled={count.isPending || blocked.length > 0}
                onClick={() => count.mutate(criteria)}
              >
                <Calculator /> Count people
              </Button>
            </div>
          </Card>
          {count.isPending ? (
            <Loading label="Asking MADP" />
          ) : count.data ? (
            <section aria-label="Result" className="space-y-3">
              {stale && (
                <p role="status" className="text-sm text-warning">
                  You changed the audience after this count. Count again to refresh it.
                </p>
              )}
              <CountsView counts={count.data} />
            </section>
          ) : (
            <div className="flex items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border p-8 text-sm text-muted">
              <Users className="size-5 shrink-0" aria-hidden />
              <p>Press Count people, and the total with its split by panel, country and type of person shows here.</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
