'use client';
import type { AttributeFilter } from '@s360/contracts';
import { ArrowLeft, Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { IconTile } from '@/components/fun/icon-tile';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { COUNTRY_CODES, isUnmapped, unfinished, valueLabel, type Attribute, type pickable } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { countryName } from '@/lib/ingestion';
import { attributeLook, topicLook } from './looks';

/** The API takes at most this many values in one filter, and as many countries. */
const MAX_CHOICES = 50;

const option = (on: boolean) =>
  cn(
    'inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1 text-left text-sm transition-colors disabled:opacity-50',
    on
      ? 'border-accent bg-accent/10 font-medium text-text'
      : 'border-border bg-surface text-text hover:border-accent/50 hover:bg-surface-2',
  );

function SearchBox({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input
        aria-label={label}
        placeholder={placeholder}
        className="pl-9"
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

const matches = (label: string, search: string) => label.toLowerCase().includes(search.trim().toLowerCase());

/** The choices of one attribute. MADP matches a person who has any of them. */
function ValuePicker({
  attribute: a,
  filter,
  onChange,
}: {
  attribute: Attribute | undefined;
  filter: AttributeFilter;
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const { values } = filter;
  // Only the first text: retyping the joined list would eat a comma as it is typed.
  const [typed, setTyped] = useState(() =>
    unfinished({ attributes: [filter] }, a ? [a] : []).length ? '' : values.join(', '),
  );
  if (isUnmapped(a))
    return (
      <p className="p-4 text-sm text-warning">
        No question is approved for this attribute in MADP yet, so nobody can match it. Approve one on MADP&apos;s
        Mappings page, or remove this filter.
      </p>
    );
  if (!a?.values?.length)
    return (
      <div className="p-4">
        <Input
          aria-label={`Values for ${a?.label ?? filter.key}`}
          placeholder="Type the values, comma separated"
          autoFocus
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange(
              e.target.value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            );
          }}
        />
        <p className="mt-2 text-xs text-muted">
          MADP sends no list for this attribute, so type each value exactly as MADP stores it.
        </p>
      </div>
    );
  const shown = a.values.filter((v) => matches(valueLabel(a, v), search));
  return (
    <>
      {a.values.length > 12 && (
        <div className="px-4 pt-3">
          <SearchBox
            label={`Search ${a.label}`}
            placeholder={`Search ${a.values.length} choices`}
            value={search}
            onChange={setSearch}
          />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-wrap content-start gap-2 overflow-y-auto p-4">
        {shown.map((v) => {
          const on = values.includes(v);
          return (
            <button
              type="button"
              key={v}
              aria-pressed={on}
              disabled={!on && values.length >= MAX_CHOICES}
              className={option(on)}
              onClick={() => onChange(on ? values.filter((x) => x !== v) : [...values, v])}
            >
              {on && <Check className="size-3.5 shrink-0 text-accent" aria-hidden />}
              {valueLabel(a, v)}
            </button>
          );
        })}
        {!shown.length && <p className="text-sm text-muted">Nothing matches.</p>}
      </div>
    </>
  );
}

function PopHeader({ look, title, hint, onBack }: { look?: string; title: string; hint: string; onBack?: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-3">
      {onBack && (
        <Button size="icon" aria-label="Back to all filters" onClick={onBack}>
          <ArrowLeft />
        </Button>
      )}
      {look && <IconTile {...attributeLook(look)} size="sm" />}
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
    </div>
  );
}

function PopFooter({ note, children }: { note: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
      <p className="text-xs text-muted" aria-live="polite">
        {note}
      </p>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

const picked = (n: number) => (n ? `${n} chosen` : 'Choose at least one');

/** One filter as a compact card in the row: what it is about, what was chosen, and a way out. */
export function FilterPill({
  filter,
  attribute: a,
  onChange,
  onRemove,
}: {
  filter: AttributeFilter;
  attribute: Attribute | undefined;
  onChange: (values: string[]) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const label = a?.label ?? filter.key;
  const problem = isUnmapped(a)
    ? 'Not ready in MADP'
    : unfinished({ attributes: [filter] }, a ? [a] : []).length
      ? 'Choose at least one'
      : null;
  const words = filter.values.map((v) => valueLabel(a, v));
  const text = words.length > 2 ? `${words.slice(0, 2).join(', ')} +${words.length - 2}` : words.join(' or ');
  return (
    <div
      data-testid="filter-pill"
      className={cn(
        'flex max-w-full items-stretch overflow-hidden rounded-xl border border-border bg-surface',
        problem && 'outline-2 outline-warning/60',
      )}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${problem ?? words.join(' or ')}`}
            title={words.join(' or ')}
            className="flex min-w-0 items-center gap-2.5 py-2 pr-2 pl-2.5 text-left hover:bg-surface-2"
          >
            <IconTile {...attributeLook(filter.key)} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-[11px] leading-tight text-muted">{label}</span>
              <span
                className={cn('block max-w-56 truncate text-sm leading-tight font-semibold', problem && 'text-warning')}
              >
                {problem ?? text}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent aria-label={label}>
          <PopHeader look={filter.key} title={label} hint="A person with any of these is included." />
          <ValuePicker attribute={a} filter={filter} onChange={onChange} />
          <PopFooter note={isUnmapped(a) ? '' : picked(filter.values.length)}>
            <Button size="sm" variant="primary" onClick={() => setOpen(false)}>
              Done
            </Button>
          </PopFooter>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="grid w-9 shrink-0 place-items-center border-l border-border text-muted hover:bg-danger/10 hover:text-danger"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Picks an attribute, then its values, in one window. The filter joins the row only once it has a value, so a half
 * made filter never blocks counting. Clicking away keeps what was chosen; Escape drops it.
 */
export function AddFilter({
  search,
  onSearch,
  groups,
  waiting,
  disabled,
  onAdd,
}: {
  search: string;
  onSearch: (s: string) => void;
  disabled: boolean;
  onAdd: (f: AttributeFilter) => void;
} & ReturnType<typeof pickable>) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ attribute: Attribute; values: string[] } | null>(null);
  const finish = (keep: boolean) => {
    if (keep && draft?.values.length) onAdd({ key: draft.attribute.key, values: draft.values });
    setDraft(null);
    onSearch('');
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : finish(true))}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="inline-flex h-[52px] items-center gap-2 rounded-xl border-2 border-dashed border-accent/40 px-4 text-sm font-semibold text-accent transition-colors hover:border-accent hover:bg-accent/5 disabled:opacity-50"
        >
          <Plus className="size-4" aria-hidden /> Add a filter
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Add a filter"
        data-testid="attribute-picker"
        className="w-[min(92vw,44rem)]"
        onEscapeKeyDown={(e) => {
          e.preventDefault();
          finish(false);
        }}
      >
        {draft ? (
          <>
            <PopHeader
              look={draft.attribute.key}
              title={draft.attribute.label}
              hint="A person with any of these is included."
              onBack={() => setDraft(null)}
            />
            <ValuePicker
              attribute={draft.attribute}
              filter={{ key: draft.attribute.key, values: draft.values }}
              onChange={(values) => setDraft({ ...draft, values })}
            />
            <PopFooter note={picked(draft.values.length)}>
              <Button size="sm" onClick={() => finish(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" disabled={!draft.values.length} onClick={() => finish(true)}>
                Add filter
              </Button>
            </PopFooter>
          </>
        ) : (
          <>
            <div className="border-b border-border p-4">
              <SearchBox
                label="Search attributes"
                placeholder="Search, e.g. gender or city"
                value={search}
                onChange={onSearch}
              />
            </div>
            <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-4">
              {groups.map((g) => (
                <div key={g.title} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[11rem_1fr]">
                  <p className="flex items-center gap-2 self-start text-xs font-semibold sm:min-h-8">
                    <IconTile {...topicLook(g.title)} size="sm" /> {g.title}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {g.items.map((a) => (
                      <button
                        type="button"
                        key={a.key}
                        className={option(false)}
                        onClick={() => setDraft({ attribute: a, values: [] })}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!groups.length && <p className="py-4 text-sm text-muted">Nothing ready to use matches.</p>}
              {waiting.length > 0 && (
                <details className="py-3 text-xs text-muted">
                  <summary className="flex min-h-6 cursor-pointer items-center gap-1">
                    <ChevronDown className="size-3.5" aria-hidden /> {waiting.length} not ready in MADP yet
                  </summary>
                  <p className="mt-2">
                    Nobody can match these until someone approves a question for them on MADP&apos;s Mappings page:{' '}
                    {waiting.map((a) => a.label).join(', ')}.
                  </p>
                </details>
              )}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

const COUNTRIES = COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
  a.name.localeCompare(b.name),
);

/** The chosen countries side by side, and a searchable list to add more by name. */
export function CountryPicker({ value, onChange }: { value: string[]; onChange: (c: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const code = search.trim().toUpperCase();
  const shown = COUNTRIES.filter((c) => matches(c.name, search) || c.code === code);
  const toggle = (c: string) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {value.map((c) => (
        <span
          key={c}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface pr-1 pl-1.5 text-sm font-medium"
        >
          <span
            aria-hidden
            className="grid h-7 min-w-7 place-items-center rounded-full bg-accent/10 px-1 text-[11px] font-bold text-accent"
          >
            {c}
          </span>
          {countryName(c)}
          <button
            type="button"
            aria-label={`Remove ${countryName(c)}`}
            onClick={() => toggle(c)}
            className="grid size-7 place-items-center rounded-full text-muted hover:bg-danger/10 hover:text-danger"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </span>
      ))}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          setSearch('');
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-full border-2 border-dashed border-accent/40 px-4 text-sm font-semibold text-accent transition-colors hover:border-accent hover:bg-accent/5"
          >
            <Plus className="size-4" aria-hidden /> Add a country
          </button>
        </PopoverTrigger>
        <PopoverContent aria-label="Add a country" className="w-[min(92vw,40rem)]">
          <div className="border-b border-border p-4">
            <SearchBox
              label="Search countries"
              placeholder="Search by name or code, e.g. India or IN"
              value={search}
              onChange={setSearch}
            />
          </div>
          <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((c) => {
              const on = value.includes(c.code);
              return (
                <button
                  type="button"
                  key={c.code}
                  aria-pressed={on}
                  disabled={!on && value.length >= MAX_CHOICES}
                  className={option(on)}
                  onClick={() => toggle(c.code)}
                >
                  {on ? (
                    <Check className="size-3.5 w-5 shrink-0 text-accent" aria-hidden />
                  ) : (
                    <span aria-hidden className="w-5 shrink-0 text-[11px] font-bold text-muted">
                      {c.code}
                    </span>
                  )}
                  <span className="truncate">{c.name}</span>
                </button>
              );
            })}
            {!shown.length && <p className="text-sm text-muted">No country matches.</p>}
          </div>
          <PopFooter note={value.length ? `${value.length} chosen` : 'None chosen means every country'}>
            <Button size="sm" variant="primary" onClick={() => setOpen(false)}>
              Done
            </Button>
          </PopFooter>
        </PopoverContent>
      </Popover>
    </div>
  );
}
