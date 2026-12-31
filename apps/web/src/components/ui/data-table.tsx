'use client';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Search, X } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';
import { Input } from './input';
import { Empty } from './states';

export interface Column<T> {
  key: string;
  head: string;
  cell: (row: T) => ReactNode;
  /** What to sort by. Without it the column cannot be sorted. */
  sort?: (row: T) => string | number | null | undefined;
  /** Numbers stand on the right, so their digits line up. */
  right?: boolean;
  /** Takes what room is left; the others stay as narrow as their content. */
  wide?: boolean;
  /** May be hidden; `off` starts hidden. */
  optional?: boolean | 'off';
  /** Shown at the top of the column in place of the name, such as a box that ticks every row. */
  top?: ReactNode;
  /** The head is for screen readers only, such as over buttons. */
  quiet?: boolean;
  className?: string;
}

const kept = {
  get(id: string): string[] | null {
    try {
      return JSON.parse(localStorage.getItem(`s360-cols-${id}`) ?? 'null') as string[] | null;
    } catch {
      return null;
    }
  },
  set(id: string, hidden: string[]) {
    try {
      localStorage.setItem(`s360-cols-${id}`, JSON.stringify(hidden));
    } catch {
      /* storage unavailable */
    }
  },
};

/**
 * The one table of the app. Sorting, searching, hiding columns and paging work the same on every page, only the rows
 * of one page are drawn, and on a narrow screen each row becomes a card with the name of every value beside it.
 */
export function DataTable<T>({
  id,
  label,
  rows,
  columns,
  rowKey,
  rowTestId,
  search,
  searchLabel = 'Search this list',
  tools,
  pageSize = 25,
  sorted,
  empty = 'Nothing here yet',
  footer,
}: {
  id: string;
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  rowTestId?: string;
  /** The text a row is found by. Without it there is no search field. */
  search?: (row: T) => string;
  searchLabel?: string;
  /** Filters and buttons beside the search field. */
  tools?: ReactNode;
  pageSize?: number;
  sorted?: { key: string; desc?: boolean };
  empty?: ReactNode;
  footer?: ReactNode;
}) {
  const [sort, setSort] = useState<{ key: string; desc?: boolean } | null>(sorted ?? null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<string[]>(
    () => kept.get(id) ?? columns.filter((c) => c.optional === 'off').map((c) => c.key),
  );
  const text = useDeferredValue(q.trim().toLowerCase());

  const found = useMemo(
    () => (search && text ? rows.filter((r) => search(r).toLowerCase().includes(text)) : rows),
    [rows, search, text],
  );
  const ordered = useMemo(() => {
    const by = sort && columns.find((c) => c.key === sort.key)?.sort;
    if (!by) return found;
    const way = sort.desc ? -1 : 1;
    return [...found].sort((a, b) => {
      const [x, y] = [by(a), by(b)];
      // Rows without a value stand last, whichever way it is sorted.
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return way * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)));
    });
  }, [found, sort, columns]);

  const pages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const at = Math.min(page, pages - 1);
  const shown = ordered.slice(at * pageSize, (at + 1) * pageSize);
  const cols = columns.filter((c) => !hidden.includes(c.key));
  const optional = columns.filter((c) => c.optional);
  const press = (key: string) => {
    setSort((s) => (s?.key !== key ? { key } : s.desc ? (sorted ?? null) : { key, desc: true }));
    setPage(0);
  };

  return (
    <div className="dt">
      {(search || tools || optional.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
          {search && (
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <Input
                aria-label={searchLabel}
                placeholder={searchLabel}
                className="h-10 px-9"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(0);
                }}
              />
              {q && (
                <button
                  type="button"
                  aria-label="Clear the search"
                  onClick={() => setQ('')}
                  className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-text"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          )}
          {tools}
          {optional.length > 0 && (
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger asChild>
                <Button className="dt-wide ml-auto" size="sm">
                  <Columns3 /> Columns
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="floating pop-in z-50 min-w-48 rounded-xl p-1.5"
                >
                  {optional.map((c) => (
                    <DropdownMenu.CheckboxItem
                      key={c.key}
                      checked={!hidden.includes(c.key)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(on) => {
                        const next = on ? hidden.filter((k) => k !== c.key) : [...hidden, c.key];
                        setHidden(next);
                        kept.set(id, next);
                      }}
                      className="group flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium outline-none data-[highlighted]:bg-surface-3"
                    >
                      <span
                        aria-hidden
                        className="grid size-4.5 place-items-center rounded border border-border text-[0.7rem] leading-none text-transparent group-data-[state=checked]:border-transparent group-data-[state=checked]:bg-accent group-data-[state=checked]:text-accent-contrast"
                      >
                        ✓
                      </span>
                      {c.head}
                    </DropdownMenu.CheckboxItem>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </div>
      )}
      {!shown.length ? (
        text ? (
          <Empty
            title={`Nothing matches “${q.trim()}”`}
            action={
              <Button size="sm" onClick={() => setQ('')}>
                Clear the search
              </Button>
            }
          />
        ) : typeof empty === 'string' ? (
          <Empty title={empty} />
        ) : (
          empty
        )
      ) : (
        // Roles are written out, because a table drawn as cards on a phone would lose them.
        <div className="dt-scroll" tabIndex={0} role="region" aria-label={label}>
          <table role="table" aria-label={label} className="w-full text-sm">
            <thead role="rowgroup">
              <tr role="row">
                {cols.map((c) => {
                  const on = sort?.key === c.key;
                  return (
                    <th
                      key={c.key}
                      role="columnheader"
                      scope="col"
                      aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : undefined}
                      className={cn(c.right && 'text-right', c.wide && 'w-full')}
                    >
                      {c.top ? (
                        c.top
                      ) : c.quiet ? (
                        <span className="sr-only">{c.head}</span>
                      ) : c.sort ? (
                        <button
                          type="button"
                          onClick={() => press(c.key)}
                          className={cn('dt-sort', c.right && 'flex-row-reverse', on && 'text-text')}
                        >
                          {c.head}
                          {on ? (
                            sort.desc ? (
                              <ArrowDown aria-hidden />
                            ) : (
                              <ArrowUp aria-hidden />
                            )
                          ) : (
                            <ChevronsUpDown aria-hidden className="opacity-50" />
                          )}
                        </button>
                      ) : (
                        c.head
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((r) => (
                <tr key={rowKey(r)} role="row" data-testid={rowTestId}>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      role="cell"
                      data-head={c.quiet || c.top ? undefined : c.head}
                      className={cn(c.right && 'dt-num', c.className)}
                    >
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(ordered.length > pageSize || footer) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted sm:px-5">
          {ordered.length > pageSize ? (
            <p className="tabular-nums" role="status">
              {at * pageSize + 1} to {at * pageSize + shown.length} of {ordered.length}
            </p>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {footer}
            {ordered.length > pageSize && (
              <>
                <Button size="sm" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="Page before">
                  <ChevronLeft /> Back
                </Button>
                <Button size="sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="Next page">
                  Next <ChevronRight />
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
