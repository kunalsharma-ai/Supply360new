'use client';
import {
  AudienceCategory,
  CATEGORY_LABELS,
  DEVICE_LABELS,
  DeviceKind,
  DeviceOs,
  PANEL_LABELS,
  PanelCode,
  SURVEY_AUDIENCE_LABELS,
  SURVEY_AUDIENCES,
  TEEN_AGES,
  type AudienceCriteria,
  type SurveyAudience,
} from '@s360/contracts';
import { Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { FunSwitch } from '@/components/fun/fun-switch';
import { IconTile } from '@/components/fun/icon-tile';
import { pickable, type Attribute } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { AddFilter, CountryPicker, FilterPill } from './filter-pickers';
import { AUDIENCE_LOOK, CATEGORY_LOOK, DEVICE_LOOK, PANEL_LOOK, type Look } from './looks';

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
    <span className="relative inline-flex">
      <button
        type="button"
        aria-pressed={on}
        onClick={onClick}
        className={cn(
          'flex items-center gap-2.5 rounded-xl border border-border bg-surface py-2 pr-3.5 pl-2 text-sm font-medium',
          on && 'bg-surface-2 outline-2 outline-accent',
        )}
      >
        <IconTile {...look} size="sm" />
        {label}
      </button>
      {on && (
        // Beside the button, not in it: it sits on the corner, so inside it would spill out.
        <span
          aria-hidden
          className="pointer-events-none absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-accent text-accent-contrast"
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      )}
    </span>
  );
}

/** A small choice without a picture: an age, an operating system. */
function Pill({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-2',
        on && 'bg-surface-2 outline-2 outline-accent',
      )}
    >
      {on && <Check className="size-3.5 text-accent" strokeWidth={3} aria-hidden />}
      {label}
    </button>
  );
}

const ABOUT: Record<SurveyAudience, string | null> = {
  adults: null,
  parents:
    'Parents of a teen on the panels who said yes to surveys of their own. Filters on answers and devices find only parents with an account of their own (MHO).',
  teens:
    'Teens of 13 to 17 with an active permission from a parent. Each survey waits until an admin approves it in MADP (Teens & surveys), and the mail goes to the parent. No health surveys, and points must be set.',
};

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
  const toggle = <T extends string | number>(list: T[] | undefined, x: T) =>
    list?.includes(x) ? list.filter((y) => y !== x) : [...(list ?? []), x];
  const audience = value.audience ?? 'adults';
  const family = audience !== 'adults';
  const filters = value.attributes ?? [];
  const [search, setSearch] = useState('');
  // A cell already has its market's country.
  const offered = forCell ? attributes.filter((a) => a.key !== 'location.country') : attributes;

  return (
    <div className="divide-y divide-border">
      <Row title="Who is it for" hint="Each has its own people and its own results.">
        <div className="flex flex-wrap gap-3">
          {SURVEY_AUDIENCES.map((a) => (
            <Tile
              key={a}
              label={SURVEY_AUDIENCE_LABELS[a]}
              look={AUDIENCE_LOOK[a]}
              on={audience === a}
              onClick={() =>
                set(
                  a === 'adults'
                    ? { audience: undefined, teenAges: undefined }
                    : { audience: a, categories: undefined },
                )
              }
            />
          ))}
        </div>
        {ABOUT[audience] && (
          <p role="status" className="mt-3 max-w-2xl rounded-xl bg-accent/10 px-3 py-2 text-xs">
            {ABOUT[audience]}
          </p>
        )}
      </Row>
      {family && (
        <Row title={audience === 'parents' ? 'Age of their teen' : 'Age'} hint="None chosen means 13 to 17.">
          <div className="flex flex-wrap gap-2">
            {TEEN_AGES.map((a) => (
              <Pill
                key={a}
                label={`${a}`}
                on={!!value.teenAges?.includes(a)}
                onClick={() => set({ teenAges: toggle(value.teenAges, a) })}
              />
            ))}
          </div>
        </Row>
      )}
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
      {!family && (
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
      )}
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
      <Row title="Device" hint="What they last used the panel with.">
        <div className="flex flex-wrap gap-3">
          {DeviceKind.options.map((d) => (
            <Tile
              key={d}
              label={DEVICE_LABELS[d]}
              look={DEVICE_LOOK[d]}
              on={!!value.devices?.includes(d)}
              onClick={() => set({ devices: toggle(value.devices, d) })}
            />
          ))}
        </div>
        {(!!value.devices?.length || !!value.operatingSystems?.length) && (
          <p className="mt-3 max-w-2xl text-xs text-muted">
            People whose device is not known yet are left out. It is known after their next visit to the panel.
          </p>
        )}
      </Row>
      <Row title="Operating system" hint="None chosen means any.">
        <div className="flex flex-wrap gap-2">
          {DeviceOs.options.map((o) => (
            <Pill
              key={o}
              label={o}
              on={!!value.operatingSystems?.includes(o)}
              onClick={() => set({ operatingSystems: toggle(value.operatingSystems, o) })}
            />
          ))}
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
