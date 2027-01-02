'use client';
import type { ConsoleAuditEvent } from '@s360/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { LogLines } from '@/components/console/log-lines';
import { Top } from '@/components/console/shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { api } from '@/lib/api';

export default function Log() {
  const [q, setQ] = useState('');
  const text = useDeferredValue(q.trim());
  const l = useInfiniteQuery({
    queryKey: ['console', '/audit', text],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      api<{ items: ConsoleAuditEvent[]; next: string | null }>(
        `/console/audit?${new URLSearchParams({ limit: '50', ...(text && { q: text }), ...(pageParam && { cursor: pageParam }) })}`,
      ),
    getNextPageParam: (p) => p.next,
  });
  const items = l.data?.pages.flatMap((p) => p.items);
  return (
    <>
      <Top />
      <Card>
        <div className="border-b border-border px-4 py-3 sm:px-5">
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              aria-label="Search the log"
              placeholder="Who, what or which workspace"
              className="h-10 pl-9"
              value={q}
              maxLength={200}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        {l.error ? (
          <ErrorState error={l.error} />
        ) : !items ? (
          <Skeleton />
        ) : items.length ? (
          <LogLines items={items} />
        ) : (
          <Empty title="Nothing fits this" art="security" />
        )}
        {l.hasNextPage && (
          <div className="border-t border-border p-4 text-center">
            <Button disabled={l.isFetchingNextPage} onClick={() => void l.fetchNextPage()}>
              Show older
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
