'use client';
import { AudienceCategory, CATEGORY_LABELS, PANEL_LABELS, PanelCode, type AudienceCriteria } from '@s360/contracts';
import { Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { FunSwitch } from '@/components/fun/fun-switch';
import { IconTile } from '@/components/fun/icon-tile';
import { pickable, type Attribute } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { AddFilter, CountryPicker, FilterPill } from './filter-pickers';
import { CATEGORY_LOOK, PANEL_LOOK, type Look } from './looks';

/** One question per row: what is asked on the left, the answers side by side on the right. */
function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <fieldset className="py-4 first:pt-0 last:pb-0">
      <legend className="sr-only">{title}</legend>
      <div className="grid gap-x-6 gap-y-3 md:grid-cols-[10.5rem_minmax(0,1fr)]">
        <div>
          <p aria-hidden className="text-sm font-semibold">
            {title}
          </p>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
        </div>
        <div className="self-center">{children}</div>
      </div>
    </fieldset>
  );
}

function Tile({ on, label, look, onClick }: { on: boolean; label: string; look: Look; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'fun-wiggle relative flex items-center gap-2.5 rounded-xl border border-border bg-surface py-2 pr-3.5 pl-2 text-sm font-medium',
        on && 'bg-surface-2 outline-2 outline-accent',
      )}
    >
      <IconTile {...look} size="sm" />
      {label}
      {on && (
        <span
          aria-hidden
          className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-accent text-accent-contrast"
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

/**
 * Builds MADP criteria. MADP matches AND across attribute filters and OR within one filter's values; it has no
 * nested groups yet, so neither does this builder. Lists open in a window over the page, so adding filters only
 * fills the row and never stretches the form.
 */
export function CriteriaBuilder({
  value,
  onChange,
  attributes,
  forCell = false,
}: {
  value: AudienceCriteria;
  onChange: (c: AudienceCriteria) => void;
  attributes: Attribute[];
  /** A quota cell's mapping: its market sets the country, and it needs at least one panel. */
  forCell?: boolean;
}) {
  const set = (patch: Partial<AudienceCriteria>) => {
    const next = { ...value, ...patch };
    for (const k of Object.keys(next) as (keyof AudienceCriteria)[]) {
      const v = next[k];
      if (v === undefined || (Array.isArray(v) && !v.length) || v === false) delete next[k];
    }
    onChange(next);
  };
  const toggle = <T extends string>(list: T[] | undefined, x: T) =>
    list?.includes(x) ? list.filter((y) => y !== x) : [...(list ?? []), x];
  const filters = value.attributes ?? [];
  const [search, setSearch] = useState('');
  // A cell already has its market's country.
  const offered = forCell ? attributes.filter((a) => a.key !== 'location.country') : attributes;

  return (
    <div className="divide-y divide-border">
      <Row
        title="Which panels"
        hint={forCell ? 'Someone in several panels is invited only once.' : 'None chosen means all three.'}
      >
        <div className="flex flex-wrap gap-3">
          {PanelCode.options.map((p) => (
            <Tile
              key={p}
              label={PANEL_LABELS[p]}
              look={PANEL_LOOK[p]}
              on={!!value.panels?.includes(p)}
              onClick={() => {
                const panels = toggle(value.panels, p);
                // A cell always keeps a panel: pressing its only one leaves it selected.
                if (panels.length || !forCell) set({ panels });
              }}
            />
          ))}
        </div>
      </Row>
      <Row title="Who should answer" hint="Anyone who is one of these.">
        <div className="flex flex-wrap gap-3">
          {AudienceCategory.options.map((c) => (
            <Tile
              key={c}
              label={CATEGORY_LABELS[c]}
              look={CATEGORY_LOOK[c]}
              on={!!value.categories?.includes(c)}
              onClick={() => set({ categories: toggle(value.categories, c) })}
            />
          ))}
        </div>
      </Row>
      {!forCell && (
        <Row title="Countries" hint="None chosen means everywhere.">
          <CountryPicker value={value.countries ?? []} onChange={(countries) => set({ countries })} />
        </Row>
      )}
      <Row title="Filters" hint="Optional. A person must match every filter.">
        <div className="flex flex-wrap items-center gap-3">
          {filters.map((f, i) => (
            <FilterPill
              key={f.key}
              filter={f}
              attribute={attributes.find((x) => x.key === f.key)}
              onChange={(values) => set({ attributes: filters.map((x, j) => (j === i ? { ...x, values } : x)) })}
              onRemove={() => set({ attributes: filters.filter((_, j) => j !== i) })}
            />
          ))}
          {filters.length < 10 && (
            <AddFilter
              {...pickable(offered, value, search)}
              search={search}
              onSearch={setSearch}
              disabled={!attributes.length}
              onAdd={(f) => set({ attributes: [...filters, f] })}
            />
          )}
        </div>
      </Row>
      <Row title="E-mail" hint="Fewer people, surer delivery.">
        <FunSwitch
          label="Verified e-mail only"
          checked={!!value.verifiedEmailOnly}
          onCheckedChange={(v) => set({ verifiedEmailOnly: v })}
        />
      </Row>
    </div>
  );
}
