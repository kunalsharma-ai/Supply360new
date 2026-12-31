'use client';
import { Check, Monitor, Moon, Play, RotateCcw, Sun, X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import {
  DEFAULT_LOOK,
  lookVars,
  sameLook,
  sectionVars,
  THEMES,
  type Look,
  type LookTheme,
  type Mode,
} from '@/lib/look';
import { FunSwitch } from '../fun/fun-switch';
import { useLook } from '../providers';
import { Button } from '../ui/button';
import { Select } from '../ui/input';

type Pick<K extends keyof Look> = { v: Look[K]; label: string }[];
const BACKGROUNDS: Pick<'background'> = [
  { v: 'aurora', label: 'Soft light' },
  { v: 'waves', label: 'Waves' },
  { v: 'dots', label: 'Dots' },
  { v: 'plain', label: 'Plain' },
];
const CARDS: Pick<'cards'> = [
  { v: 'glass', label: 'Glass' },
  { v: 'soft', label: 'Raised' },
  { v: 'solid', label: 'Solid' },
  { v: 'outline', label: 'Outline' },
];
const MENUS: Pick<'menu'> = [
  { v: 'theme', label: 'Gradient' },
  { v: 'dark', label: 'Dark' },
  { v: 'light', label: 'Light' },
];
const HEADERS: Pick<'header'> = [
  { v: 'glass', label: 'Glass' },
  { v: 'solid', label: 'Solid' },
  { v: 'tint', label: 'Tinted' },
];
const CHARTS: Pick<'charts'> = [
  { v: 'theme', label: 'Like the theme' },
  { v: 'colourful', label: 'Colourful' },
  { v: 'calm', label: 'One colour' },
];
const LEVELS = [
  ['gradient', 'Gradients'],
  ['glass', 'Glass'],
  ['shadow', 'Shadows'],
  ['border', 'Borders'],
] as const;
const SWATCHES = ['#2563eb', '#0891b2', '#059669', '#ca8a04', '#ea580c', '#e11d48', '#c026d3', '#7c3aed'];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border px-5 py-5 first:border-0">
      <h3 className="text-base font-bold">{title}</h3>
      {children}
    </section>
  );
}

function Segments<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { v: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={value === o.v}
            onClick={() => onChange(o.v)}
            className={cn(
              'btn h-9 rounded-lg border px-3 text-sm font-semibold',
              value === o.v ? 'btn-primary border-transparent' : 'border-border bg-surface text-muted hover:text-text',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function OwnColour({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
          className={cn(
            'btn h-9 rounded-lg border px-3 text-sm font-semibold',
            value === null ? 'btn-primary border-transparent' : 'border-border bg-surface text-muted hover:text-text',
          )}
        >
          Theme
        </button>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${c}`}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className="grid size-8 place-items-center rounded-full text-white ring-1 ring-black/10 transition-transform hover:scale-110"
            style={{ background: c }}
          >
            {value === c && <Check className="size-4" />}
          </button>
        ))}
        <label
          htmlFor={id}
          className="relative grid h-9 cursor-pointer place-items-center rounded-lg border border-border px-3 text-sm font-semibold text-muted hover:text-text"
        >
          Any colour
          <input
            id={id}
            type="color"
            value={value ?? '#2563eb'}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

/** A small Samp360 DIY in the colours being tried. Nothing on the real page changes until they are applied. */
function Preview({ look, mode }: { look: Look; mode: Mode }) {
  const vars = useMemo(() => ({ ...lookVars(look, mode), ...sectionVars('home', look, mode) }), [look, mode]);
  const line = (w: string) => <span className="block h-1.5 rounded-full bg-[var(--surface-3)]" style={{ width: w }} />;
  return (
    <div
      aria-label="Preview"
      role="img"
      data-cards={look.cards}
      className="overflow-hidden rounded-2xl border border-[var(--border)]"
      style={
        {
          ...vars,
          background: `radial-gradient(14rem 9rem at 90% 0%, var(--wash-2), transparent 70%), radial-gradient(12rem 9rem at 40% 110%, var(--wash-1), transparent 70%), var(--bg)`,
        } as CSSProperties
      }
    >
      <div
        className="flex h-7 items-center gap-2 border-b border-[var(--border)] px-3"
        style={{ background: 'var(--header)' }}
      >
        <span className="size-3 rounded-full" style={{ background: 'var(--btn)' }} />
        {line('22%')}
        <span className="ml-auto size-3.5 rounded-full" style={{ background: 'var(--btn)' }} />
      </div>
      <div className="flex">
        <div className="w-14 space-y-2 p-2" style={{ background: 'var(--menu)' }}>
          <span
            className="block h-4 rounded"
            style={{ background: 'var(--hero)', boxShadow: '0 0 0 1px rgb(255 255 255 / .3)' }}
          />
          {[0, 1, 2].map((i) => (
            <span key={i} className="block h-1.5 rounded-full opacity-60" style={{ background: 'var(--menu-muted)' }} />
          ))}
        </div>
        <div className="flex-1 space-y-2 p-2.5">
          <div className="rounded-lg px-3 py-2 text-xs font-bold text-white" style={{ background: 'var(--hero)' }}>
            Projects
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="card flex h-16 items-end gap-1 rounded-lg p-2">
              {[45, 70, 55, 90, 75].map((h, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-t-sm"
                  style={{ height: `${h}%`, background: `var(--chart-${(i % 4) + 1})` }}
                />
              ))}
            </div>
            <div className="card space-y-1.5 rounded-lg p-2">
              <span className="block text-xs font-bold" style={{ color: 'var(--accent)' }}>
                Ready
              </span>
              {line('80%')}
              <span
                className="inline-block rounded-md px-2 py-0.5 text-[0.68rem] font-bold text-white"
                style={{ background: 'var(--btn)' }}
              >
                Launch
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LookPanel({
  open,
  onOpenChange,
  onPlay,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Plays the film; only inside the app. */
  onPlay?: () => void;
}) {
  const { look, setLook } = useLook();
  const [draft, setDraft] = useState(look);
  const [device, setDevice] = useState<Mode>('light');
  useEffect(() => {
    if (!open) return;
    setDraft(look);
    setDevice(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    // Only when it opens: afterwards the draft belongs to the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const mode: Mode = draft.mode === 'system' ? device : draft.mode;
  const set = <K extends keyof Look>(k: K, v: Look[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const changed = !sameLook(draft, look);
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fade-in fixed inset-0 z-40 bg-black/45" />
        <D.Content className="slide-right fixed inset-y-0 right-0 z-50 flex w-[min(100vw,30rem)] flex-col border-l border-border bg-surface shadow-lift">
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4">
            <div>
              <D.Title className="text-xl font-extrabold tracking-tight">Colours and style</D.Title>
              <D.Description className="mt-0.5 text-sm text-muted">
                Try things here. The app changes when you apply them.
              </D.Description>
            </div>
            <D.Close
              aria-label="Close"
              className="rounded-xl border border-border p-2.5 text-muted hover:bg-surface-2 hover:text-text"
            >
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="px-5 pb-4">
            <Preview look={draft} mode={mode} />
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto border-t border-border"
            tabIndex={0}
            role="region"
            aria-label="Choices"
          >
            <Group title="Light or dark">
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Light or dark">
                {(
                  [
                    ['light', 'Light', Sun],
                    ['dark', 'Dark', Moon],
                    ['system', 'Like my device', Monitor],
                  ] as const
                ).map(([v, label, Icon]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={draft.mode === v}
                    onClick={() => set('mode', v)}
                    className={cn(
                      'btn flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-sm font-semibold',
                      draft.mode === v ? 'btn-primary border-transparent' : 'border-border text-muted hover:text-text',
                    )}
                  >
                    <Icon className="size-5" /> {label}
                  </button>
                ))}
              </div>
            </Group>
            <Group title="Theme">
              <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Theme">
                {THEMES.map((t) => {
                  const on = draft.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setDraft((d) => ({ ...d, theme: t.id, accent: null, button: null, menuColour: null }))
                      }
                      className={cn(
                        'card card-lift overflow-hidden rounded-xl text-left',
                        on && 'outline-2 outline-offset-2 outline-accent',
                      )}
                    >
                      <span
                        aria-hidden
                        className="relative block h-14"
                        style={{
                          background: `radial-gradient(5rem 4rem at 85% 10%, ${t.g[2]}, transparent 75%), linear-gradient(120deg, ${t.g[0]}, ${t.g[1]})`,
                        }}
                      >
                        {on && (
                          <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-white text-black">
                            <Check className="size-4" />
                          </span>
                        )}
                      </span>
                      <span className="block px-3 pt-2 pb-2.5">
                        <span className="block text-sm font-bold">{t.name}</span>
                        <span className="block text-xs leading-snug text-muted">{t.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Group>
            <Group title="Own colours">
              <OwnColour label="Highlights" value={draft.accent} onChange={(v) => set('accent', v)} />
              <OwnColour label="Buttons" value={draft.button} onChange={(v) => set('button', v)} />
              <OwnColour label="Menu" value={draft.menuColour} onChange={(v) => set('menuColour', v)} />
            </Group>
            <Group title="Style">
              <Segments
                label="Background"
                options={BACKGROUNDS}
                value={draft.background}
                onChange={(v) => set('background', v)}
              />
              <Segments label="Cards" options={CARDS} value={draft.cards} onChange={(v) => set('cards', v)} />
              <Segments
                label="Menu style"
                options={MENUS}
                value={draft.menu}
                onChange={(v) => setDraft((d) => ({ ...d, menu: v, menuColour: null }))}
              />
              <Segments label="Header" options={HEADERS} value={draft.header} onChange={(v) => set('header', v)} />
              <Segments label="Charts" options={CHARTS} value={draft.charts} onChange={(v) => set('charts', v)} />
              <div className="grid gap-3 sm:grid-cols-2">
                {LEVELS.map(([k, label]) => (
                  <label key={k} className="block text-sm font-semibold">
                    <span className="flex justify-between">
                      {label} <span className="font-normal text-muted tabular-nums">{draft[k]}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={draft[k]}
                      onChange={(e) => set(k, Number(e.target.value))}
                      className="mt-1.5 h-6 w-full cursor-pointer accent-[var(--accent)]"
                    />
                  </label>
                ))}
              </div>
            </Group>
            <Group title="Movement">
              <FunSwitch checked={draft.motion} onCheckedChange={(v) => set('motion', v)} label="Motion effects" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <FunSwitch
                  checked={draft.welcome}
                  onCheckedChange={(v) => set('welcome', v)}
                  label="Welcome film after signing in"
                />
                {onPlay && (
                  <Button size="sm" onClick={onPlay}>
                    <Play /> Play it
                  </Button>
                )}
              </div>
              <label className="block text-sm font-semibold">
                Colours of the film
                <Select
                  className="mt-1.5"
                  value={draft.welcomeTheme ?? ''}
                  onChange={(e) => set('welcomeTheme', (e.target.value || null) as LookTheme | null)}
                >
                  <option value="">Same as the theme</option>
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </label>
            </Group>
          </div>
          <div className="flex items-center gap-2 border-t border-border bg-surface-2 px-5 py-4">
            <Button variant="ghost" onClick={() => setDraft(DEFAULT_LOOK)}>
              <RotateCcw /> Start over
            </Button>
            <Button
              variant="primary"
              className="ml-auto px-6"
              disabled={!changed}
              onClick={() => {
                setLook(draft);
                onOpenChange(false);
                toast.success('Your new look is on');
              }}
            >
              Apply
            </Button>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
