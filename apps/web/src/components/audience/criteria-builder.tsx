'use client';
import { AudienceCategory, CATEGORY_LABELS, PANEL_LABELS, PanelCode, type AudienceCriteria } from '@s360/contracts';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { isUnmapped, pickable, unfinished, valueLabel, type Attribute } from '@/lib/audience';
import { cn } from '@/lib/cn';

const chip = (on: boolean) =>
  cn(
    'rounded-md border border-border px-2.5 py-1 text-xs text-muted hover:text-text',
    on && 'border-accent/50 bg-accent/10 text-text',
  );

/**
 * Builds MADP criteria. MADP matches AND across attribute filters and OR within one filter's values; it has no
 * nested groups yet, so neither does this builder.
 */
export function CriteriaBuilder({
  value,
  onChange,
  attributes,
  forCell = false,
  showCountries = true,
}: {
  value: AudienceCriteria;
  onChange: (c: AudienceCriteria) => void;
  attributes: Attribute[];
  /** A quota cell's mapping: at least one panel, and with several each person is still invited once. */
  forCell?: boolean;
  showCountries?: boolean;
}) {
  const [countryText, setCountryText] = useState((value.countries ?? []).join(', '));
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
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  // A cell already has its market's country.
  const offered = forCell ? attributes.filter((a) => a.key !== 'location.country') : attributes;
  const { groups, waiting } = pickable(offered, value, search);

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">
          Which panels{forCell ? ' (someone in several panels is invited only once)' : ''}
        </legend>
        <div className="flex flex-wrap gap-1">
          {PanelCode.options.map((p) => (
            <button
              type="button"
              key={p}
              aria-pressed={!!value.panels?.includes(p)}
              className={chip(!!value.panels?.includes(p))}
              onClick={() => {
                const panels = toggle(value.panels, p);
                // A cell always keeps a panel: pressing its only one leaves it selected.
                if (panels.length || !forCell) set({ panels });
              }}
            >
              {PANEL_LABELS[p]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">Who should answer (any of)</legend>
        <div className="flex flex-wrap gap-1">
          {AudienceCategory.options.map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={!!value.categories?.includes(c)}
              className={chip(!!value.categories?.includes(c))}
              onClick={() => set({ categories: toggle(value.categories, c) })}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </fieldset>
      {showCountries && (
        <div>
          <Label htmlFor="cb-countries">Countries (ISO codes, comma separated)</Label>
          <Input
            id="cb-countries"
            placeholder="US, GB"
            value={countryText}
            onChange={(e) => {
              setCountryText(e.target.value);
              const cs = e.target.value
                .toUpperCase()
                .split(/[\s,]+/)
                .filter((x) => /^[A-Z]{2}$/.test(x));
              set({ countries: [...new Set(cs)] });
            }}
          />
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={!!value.verifiedEmailOnly}
          onChange={(e) => set({ verifiedEmailOnly: e.target.checked })}
        />
        Verified e-mail only
      </label>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted">Narrow it down (optional; a person must match every line)</p>
        {filters.map((f, i) => {
          const a = attributes.find((x) => x.key === f.key);
          return (
            <div key={f.key} className="rounded-lg border border-border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{a?.label ?? f.key}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${a?.label ?? f.key}`}
                  onClick={() => set({ attributes: filters.filter((_, j) => j !== i) })}
                >
                  <X />
                </Button>
              </div>
              {!!a?.values?.length && !f.values.length && (
                <p className="mb-2 text-xs text-warning">Pick at least one.</p>
              )}
              {a?.values?.length ? (
                <div className="flex max-h-48 flex-wrap gap-1 overflow-y-auto">
                  {a.values.map((v) => (
                    <button
                      type="button"
                      key={v}
                      aria-pressed={f.values.includes(v)}
                      className={chip(f.values.includes(v))}
                      onClick={() => {
                        const values = toggle(f.values, v);
                        set({ attributes: filters.map((x, j) => (j === i ? { ...x, values } : x)) });
                      }}
                    >
                      {valueLabel(a, v)}
                    </button>
                  ))}
                </div>
              ) : isUnmapped(a) ? (
                <p className="text-xs text-warning">
                  No question is approved for this attribute in MADP yet, so nobody can match it. Approve one on
                  MADP&apos;s Mappings page, or remove this attribute.
                </p>
              ) : (
                <>
                  <Input
                    aria-label={`Values for ${a?.label ?? f.key}`}
                    placeholder="Type the values, comma separated"
                    defaultValue={unfinished({ attributes: [f] }, attributes).length ? '' : f.values.join(', ')}
                    onChange={(e) => {
                      const values = e.target.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean);
                      set({ attributes: filters.map((x, j) => (j === i ? { ...x, values } : x)) });
                    }}
                  />
                  <p className="mt-2 text-xs text-muted">
                    MADP sends no list for this attribute, so type each value exactly as MADP stores it.
                  </p>
                </>
              )}
            </div>
          );
        })}
        {filters.length < 10 &&
          (picking ? (
            <div data-testid="attribute-picker" className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                    aria-hidden
                  />
                  <Input
                    aria-label="Search attributes"
                    placeholder="Search, e.g. gender or city"
                    className="pl-9"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Button size="icon" variant="ghost" aria-label="Close the list" onClick={() => setPicking(false)}>
                  <X />
                </Button>
              </div>
              {groups.map((g) => (
                <div key={g.title}>
                  <p className="mb-1.5 text-xs text-muted">{g.title}</p>
                  <div className="flex flex-wrap gap-1">
                    {g.items.map((a) => (
                      <button
                        type="button"
                        key={a.key}
                        className={chip(false)}
                        onClick={() => {
                          set({ attributes: [...filters, { key: a.key, values: [] }] });
                          setPicking(false);
                          setSearch('');
                        }}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!groups.length && <p className="text-xs text-muted">Nothing ready to use matches.</p>}
              {waiting.length > 0 && (
                <details className="text-xs text-muted">
                  <summary className="flex cursor-pointer items-center gap-1">
                    <ChevronDown className="size-3.5" aria-hidden /> {waiting.length} not ready in MADP yet
                  </summary>
                  <p className="mt-2">
                    Nobody can match these until someone approves a question for them on MADP&apos;s Mappings page:{' '}
                    {waiting.map((a) => a.label).join(', ')}.
                  </p>
                </details>
              )}
            </div>
          ) : (
            <Button size="sm" onClick={() => setPicking(true)} disabled={!attributes.length}>
              <Plus /> Add an attribute
            </Button>
          ))}
      </div>
    </div>
  );
}
