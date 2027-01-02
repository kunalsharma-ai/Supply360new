'use client';
import {
  GREETING_KINDS,
  GREETING_SCENES,
  GREETING_SKIES,
  GreetingInput,
  KIND_EVERY,
  KIND_TEXT,
  Role,
  ROLE_LABELS,
  SCENE_NAMES,
  SKY_NAMES,
  wordsFor,
  type GreetingAdmin,
  type GreetingEvery,
  type GreetingKind,
  type GreetingMessage,
  type GreetingRule,
  type GreetingScene,
  type GreetingSetup,
  type GreetingSky,
} from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  MessageSquareText,
  Pencil,
  Play,
  Plus,
  Save,
  Type,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { FunSwitch } from '../fun/fun-switch';
import { useCan, useSession } from '../session';
import { useShell } from '../shell/shell-context';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DataTable } from '../ui/data-table';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Input, Label, Select } from '../ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { ErrorState, Loading } from '../ui/states';
import { Tooltip } from '../ui/tooltip';
import { sample } from './samples';
import { Scene } from './scenes';

const EVERY: Record<GreetingEvery, string> = {
  event: 'Once each time it happens',
  signin: 'At every sign-in',
  day: 'Once a day',
  week: 'Once a week',
  month: 'Once a month',
};
const useAdmin = () => useQuery({ queryKey: ['greetings', 'all'], queryFn: () => api<GreetingAdmin>('/greetings') });

/** When greetings come, how they look and who gets them. */
export function WorkspaceTab() {
  const q = useAdmin();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  return <Rules key={JSON.stringify(q.data.setup)} data={q.data} />;
}

function Rules({ data }: { data: GreetingAdmin }) {
  const qc = useQueryClient();
  const can = useCan('settings.manage');
  const { playGreeting } = useShell();
  const { user } = useSession();
  const [draft, setDraft] = useState<GreetingSetup>(data.setup);
  const changed = JSON.stringify(draft) !== JSON.stringify(data.setup);
  const save = useMutation({
    mutationFn: () => api('/greetings', { method: 'PUT', body: draft }),
    onSuccess: () => {
      toast.success('Greetings saved');
      void qc.invalidateQueries({ queryKey: ['greetings', 'all'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const set = (k: GreetingKind, r: Partial<GreetingRule>) =>
    setDraft((d) => ({ ...d, rules: { ...d.rules, [k]: { ...d.rules[k], ...r } } }));
  const message = (k: GreetingKind) => data.messages.find((m) => m.kind === k && !m.archived);
  return (
    <fieldset disabled={!can}>
      <Card className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-4 p-5">
        <FunSwitch
          checked={draft.on}
          onCheckedChange={(on) => can && setDraft({ ...draft, on })}
          label="Greet people in this workspace"
        />
        <label className="flex items-center gap-2.5 text-sm font-medium">
          At most
          <Select
            className="h-10 w-20"
            value={draft.perDay}
            onChange={(e) => setDraft({ ...draft, perDay: Number(e.target.value) })}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </Select>
          for one person in a day
        </label>
        {can && (
          <div className="ml-auto flex gap-2">
            {changed && <Button onClick={() => setDraft(data.setup)}>Undo</Button>}
            <Button variant="primary" disabled={!changed || save.isPending} onClick={() => save.mutate()}>
              <Save /> Save
            </Button>
          </div>
        )}
      </Card>
      <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-label="Kinds of greetings">
        {GREETING_KINDS.map((k) => {
          const r = draft.rules[k];
          const g = sample(k, user.name, message(k), r);
          const { name, when } = KIND_TEXT[k];
          const choices = KIND_EVERY[k];
          return (
            <li key={k} data-testid={`rule-${k}`} className="card flex flex-col overflow-hidden rounded-2xl">
              <div className="flex gap-4 p-4">
                <div
                  className="sky grid h-20 w-28 shrink-0 place-items-center overflow-hidden rounded-xl"
                  data-sky={g.sky}
                  // The picture stands still here: fourteen that move would be too much.
                  data-motion="off"
                >
                  <Scene scene={g.scene} sky={g.sky} className="h-14 w-24" />
                </div>
                <div className="min-w-0 flex-1">
                  <FunSwitch
                    checked={r.on}
                    onCheckedChange={(on) => can && set(k, { on })}
                    label={name}
                    className="font-bold"
                  />
                  <p className="mt-1 text-sm text-muted">{when}</p>
                </div>
              </div>
              {/* The film looks as it was made. */}
              <div className="grid grid-cols-2 gap-3 px-4 pb-4" hidden={k === 'story'}>
                <label className="text-xs font-semibold">
                  Animation
                  <Select
                    className="mt-1 h-10"
                    value={r.scene}
                    onChange={(e) => set(k, { scene: e.target.value as GreetingScene })}
                  >
                    {GREETING_SCENES.map((s) => (
                      <option key={s} value={s}>
                        {SCENE_NAMES[s]}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="text-xs font-semibold">
                  Background
                  <Select
                    className="mt-1 h-10"
                    value={r.sky}
                    onChange={(e) => set(k, { sky: e.target.value as GreetingSky })}
                  >
                    {GREETING_SKIES.map((s) => (
                      <option key={s} value={s}>
                        {SKY_NAMES[s]}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border bg-surface-2 px-4 py-3">
                {choices ? (
                  <Select
                    aria-label={`How often: ${name}`}
                    className="h-9 w-auto"
                    value={r.every}
                    onChange={(e) => set(k, { every: e.target.value as GreetingEvery })}
                  >
                    {choices.map((x) => (
                      <option key={x} value={x}>
                        {EVERY[x]}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-xs text-muted">{EVERY.event}</span>
                )}
                <Roles name={name} value={r.roles} onChange={(roles) => set(k, { roles })} disabled={!can} />
                <button
                  type="button"
                  onClick={() => playGreeting(g)}
                  className="btn ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-semibold hover:border-accent/50"
                  aria-label={`Preview: ${name}`}
                >
                  <Play className="size-4" aria-hidden /> Preview
                </button>
              </div>
              {!message(k) && (
                <p className="bg-surface-2 px-4 pb-3 text-xs font-medium text-danger">
                  It has no message, so it does not come.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function Roles({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: Role[];
  onChange: (r: Role[]) => void;
  disabled: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" disabled={disabled} aria-label={`Who gets it: ${name}`}>
          <Users /> {value.length ? `${value.length} ${value.length === 1 ? 'role' : 'roles'}` : 'Everyone'}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={`Who gets it: ${name}`} className="w-72 p-4">
        <p className="mb-2 text-sm font-semibold">Who gets it</p>
        <p className="mb-2 text-xs text-muted">Choose none for everyone.</p>
        <ul className="min-h-0 space-y-0.5 overflow-y-auto">
          {Role.options.map((r) => (
            <li key={r}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={value.includes(r)}
                  onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))}
                />
                {ROLE_LABELS[r]}
              </label>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const shortDay = (iso: string, year: boolean) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    ...(year ? { year: 'numeric' } : {}),
  }).format(new Date(`${iso}T00:00:00Z`));
const dates = (m: GreetingMessage) =>
  !m.from || !m.to
    ? 'Any day'
    : `${shortDay(m.from, !m.yearly)}${m.to === m.from ? '' : ` to ${shortDay(m.to, !m.yearly)}`}${m.yearly ? ', every year' : ''}`;

/** Every message, built in or written here. */
export function MessagesTab() {
  const q = useAdmin();
  const qc = useQueryClient();
  const can = useCan('settings.manage');
  const { user } = useSession();
  const { playGreeting } = useShell();
  const [kind, setKind] = useState<GreetingKind | ''>('');
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState<GreetingMessage | 'new' | null>(null);
  const move = useMutation({
    mutationFn: (m: GreetingMessage) =>
      api(`/greetings/messages/${m.id}/archive`, { method: 'POST', body: { archived: !m.archived } }),
    onSuccess: (_, m) => {
      toast.success(m.archived ? 'Message is back in use' : 'Message archived');
      void qc.invalidateQueries({ queryKey: ['greetings', 'all'] });
    },
    onError: (e) => toast.error(e.message),
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const { messages, setup } = q.data;
  return (
    <Card className="overflow-hidden">
      <DataTable
        id="greetings"
        label="Greeting messages"
        rows={messages.filter((m) => m.archived === archived && (!kind || m.kind === kind))}
        rowKey={(m) => m.id}
        rowTestId="greeting-message"
        search={(m) => `${m.title} ${m.line} ${KIND_TEXT[m.kind].name}`}
        searchLabel="Search messages"
        empty={archived ? 'Nothing is archived' : 'No message here'}
        tools={
          <>
            <Select
              aria-label="Kind"
              className="h-10 w-auto"
              value={kind}
              onChange={(e) => setKind(e.target.value as GreetingKind | '')}
            >
              <option value="">All kinds</option>
              {GREETING_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_TEXT[k].name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Show"
              className="h-10 w-auto"
              value={archived ? 'archived' : 'used'}
              onChange={(e) => setArchived(e.target.value === 'archived')}
            >
              <option value="used">In use</option>
              <option value="archived">Archived</option>
            </Select>
            {can && (
              <Button variant="primary" onClick={() => setOpen('new')}>
                <Plus /> New message
              </Button>
            )}
          </>
        }
        columns={[
          {
            key: 'text',
            head: 'Message',
            wide: true,
            sort: (m) => m.title,
            cell: (m) => (
              <div>
                <span className="block font-semibold">{m.title}</span>
                <span className="block text-muted">{m.line}</span>
              </div>
            ),
          },
          {
            key: 'kind',
            head: 'Kind',
            sort: (m) => KIND_TEXT[m.kind].name,
            cell: (m) => <span className="whitespace-nowrap">{KIND_TEXT[m.kind].name}</span>,
          },
          {
            key: 'days',
            head: 'Days',
            optional: true,
            sort: (m) => (m.yearly ? m.from?.slice(5) : m.from),
            cell: (m) => <span className="whitespace-nowrap text-muted">{dates(m)}</span>,
          },
          {
            key: 'from',
            head: 'Written by',
            optional: true,
            cell: (m) => (
              <Badge tone={m.builtIn && !m.edited ? 'neutral' : 'accent'}>
                {!m.builtIn ? 'Your workspace' : m.edited ? 'Built in, changed' : 'Built in'}
              </Badge>
            ),
          },
          {
            key: 'do',
            head: 'Actions',
            quiet: true,
            cell: (m) => (
              <div className="flex justify-end gap-1.5">
                <Tooltip label="Preview">
                  <Button
                    size="sm"
                    aria-label={`Preview: ${m.title}`}
                    onClick={() => playGreeting(sample(m.kind, user.name, m, setup.rules[m.kind]))}
                  >
                    <Play />
                  </Button>
                </Tooltip>
                {can && (
                  <>
                    <Tooltip label="Change">
                      <Button size="sm" aria-label={`Change: ${m.title}`} onClick={() => setOpen(m)}>
                        <Pencil />
                      </Button>
                    </Tooltip>
                    <Tooltip label={m.archived ? 'Use again' : 'Archive'}>
                      <Button
                        size="sm"
                        aria-label={`${m.archived ? 'Use again' : 'Archive'}: ${m.title}`}
                        disabled={move.isPending}
                        onClick={() => move.mutate(m)}
                      >
                        {m.archived ? <ArchiveRestore /> : <Archive />}
                      </Button>
                    </Tooltip>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />
      {open && <MessageDialog message={open} setup={setup} first={kind || 'daily'} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function MessageDialog({
  message,
  setup,
  first,
  onClose,
}: {
  message: GreetingMessage | 'new';
  setup: GreetingSetup;
  first: GreetingKind;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const old = message === 'new' ? null : message;
  const [f, setF] = useState<GreetingInput>(
    old
      ? { kind: old.kind, title: old.title, line: old.line, from: old.from, to: old.to, yearly: old.yearly }
      : { kind: first, title: '', line: '', from: null, to: null, yearly: false },
  );
  const [tried, setTried] = useState(false);
  const checked = GreetingInput.safeParse(f);
  const wrong = (k: string) => (tried && checked.error?.issues.find((i) => i.path[0] === k)?.message) || null;
  const save = useMutation({
    mutationFn: () =>
      api(old ? `/greetings/messages/${old.id}` : '/greetings/messages', { method: old ? 'PUT' : 'POST', body: f }),
    onSuccess: () => {
      toast.success(old ? 'Message changed' : 'Message added');
      void qc.invalidateQueries({ queryKey: ['greetings', 'all'] });
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (checked.success) save.mutate();
  };
  const rule = setup.rules[f.kind];
  const g = sample(f.kind, user.name, { title: f.title || 'Your message', line: f.line }, rule);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={old ? 'Change the message' : 'New message'}
      description="What you see on top is what people get."
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="sky flex items-center gap-4 overflow-hidden rounded-2xl p-4 text-white" data-sky={g.sky}>
          <Scene key={`${g.scene}${g.sky}`} scene={g.scene} sky={g.sky} className="h-20 w-32 shrink-0" />
          <div className="relative min-w-0 rounded-xl bg-[color-mix(in_oklab,var(--s1)_82%,transparent)] px-3 py-2">
            <p className="font-bold break-words">{g.title}</p>
            <p className="text-sm break-words">{g.line}</p>
          </div>
        </div>
        <Field label="Kind" icon={MessageSquareText} hint={KIND_TEXT[f.kind].when}>
          <Select
            value={f.kind}
            disabled={old?.builtIn}
            onChange={(e) => setF({ ...f, kind: e.target.value as GreetingKind })}
          >
            {GREETING_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_TEXT[k].name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Message"
          icon={Type}
          required
          error={wrong('title')}
          hint={`${wordsFor(f.kind)
            .map((w) => `{${w}}`)
            .join(', ')} are filled in by themselves.`}
        >
          <Input value={f.title} maxLength={90} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Second line" icon={Type} error={wrong('line')}>
          <Input value={f.line} maxLength={160} onChange={(e) => setF({ ...f, line: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First day" icon={CalendarDays} required={f.kind === 'occasion'} error={wrong('from')}>
            <Input type="date" value={f.from ?? ''} onChange={(e) => setF({ ...f, from: e.target.value || null })} />
          </Field>
          <Field label="Last day" icon={CalendarDays} required={f.kind === 'occasion'} error={wrong('to')}>
            <Input type="date" value={f.to ?? ''} onChange={(e) => setF({ ...f, to: e.target.value || null })} />
          </Field>
        </div>
        <Label className="mb-0 flex items-center gap-2.5 font-medium">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={f.yearly}
            onChange={(e) => setF({ ...f, yearly: e.target.checked })}
          />
          Every year on these days
        </Label>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            <Save /> Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
