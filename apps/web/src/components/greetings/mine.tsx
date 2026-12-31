'use client';
import { DEFAULT_PREFS, GREETING_KINDS, KIND_TEXT, type GreetingKind, type GreetingPrefs } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cake, CalendarHeart, Play, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { FunSwitch } from '../fun/fun-switch';
import { useLook } from '../providers';
import { useSession } from '../session';
import { useShell } from '../shell/shell-context';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { Field } from '../ui/field';
import { Input, Select } from '../ui/input';
import { ErrorState, Loading } from '../ui/states';
import { sample } from './samples';
import { chime } from './sound';

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1))),
);
const two = (n: number) => String(n).padStart(2, '0');
const daysIn = (m: number) => new Date(Date.UTC(2024, m, 0)).getUTCDate();

/** Day and month, without a year: nobody has to say how old they are. */
function Birthday({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [m, setM] = useState(value ? Number(value.slice(0, 2)) : 0);
  const [d, setD] = useState(value ? Number(value.slice(3)) : 0);
  const set = (month: number, day: number) => {
    const fits = month ? Math.min(day, daysIn(month)) : day;
    setM(month);
    setD(fits);
    if (month && fits) onChange(`${two(month)}-${two(fits)}`);
    else if (!month && !fits) onChange(null);
  };
  return (
    <fieldset>
      <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
        <Cake className="size-4 text-muted" aria-hidden /> Birthday
      </legend>
      <div className="flex gap-2">
        <Select aria-label="Day of your birthday" value={d} onChange={(e) => set(m, Number(e.target.value))}>
          <option value={0}>Day</option>
          {Array.from({ length: m ? daysIn(m) : 31 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </Select>
        <Select aria-label="Month of your birthday" value={m} onChange={(e) => set(Number(e.target.value), d)}>
          <option value={0}>Month</option>
          {MONTHS.map((x, i) => (
            <option key={x} value={i + 1}>
              {x}
            </option>
          ))}
        </Select>
      </div>
      <p className="mt-1.5 text-xs text-muted">Choose “Day” and “Month” to remove it. Only you can see it.</p>
    </fieldset>
  );
}

/** What one person decides about their own greetings. */
export function MineTab() {
  const qc = useQueryClient();
  const me = useSession();
  const { look, setLook } = useLook();
  const { playGreeting } = useShell();
  const q = useQuery({ queryKey: ['greetings', 'mine'], queryFn: () => api<GreetingPrefs>('/greetings/mine') });
  const save = useMutation({
    mutationFn: (p: GreetingPrefs) => api<GreetingPrefs>('/greetings/mine', { method: 'PUT', body: p }),
    onMutate: (p) => {
      const before = qc.getQueryData<GreetingPrefs>(['greetings', 'mine']);
      qc.setQueryData(['greetings', 'mine'], p);
      return { before };
    },
    onSuccess: () => toast.success('Saved', { id: 'greeting-mine' }),
    onError: (e, _p, c) => {
      qc.setQueryData(['greetings', 'mine'], c?.before);
      toast.error(e.message);
    },
  });
  const p = q.data ?? DEFAULT_PREFS;
  const [volume, setVolume] = useState(p.volume);
  useEffect(() => setVolume(p.volume), [p.volume]);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const set = (x: Partial<GreetingPrefs>) => save.mutate({ ...p, ...x });
  const toggle = (k: GreetingKind, on: boolean) => set({ off: on ? p.off.filter((x) => x !== k) : [...p.off, k] });
  const name = me.user.name;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
      <Card>
        <CardHeader title="Which ones you want" description="A greeting never comes over a window or a form." />
        <ul className="divide-y divide-border">
          {GREETING_KINDS.map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <FunSwitch
                checked={!p.off.includes(k)}
                onCheckedChange={(on) => toggle(k, on)}
                label={KIND_TEXT[k].name}
                className="min-w-44"
              />
              <span className="min-w-0 flex-1 basis-40 text-sm text-muted">{KIND_TEXT[k].when}</span>
              <Button
                size="sm"
                onClick={() => playGreeting(sample(k, name))}
                aria-label={`Show an example: ${KIND_TEXT[k].name}`}
              >
                <Play /> Show
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Your days" description="Fill them in only if you want to be greeted on them." />
          <CardBody className="space-y-5">
            <Birthday key={p.birthday ?? 'none'} value={p.birthday} onChange={(birthday) => set({ birthday })} />
            <Field
              label="First day at work"
              icon={CalendarHeart}
              hint="For your work anniversary. Only you can see it."
            >
              <Input
                key={p.startedOn ?? 'none'}
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                defaultValue={p.startedOn ?? ''}
                onBlur={(e) => {
                  const v = e.target.value || null;
                  if (v !== p.startedOn && e.target.validity.valid) set({ startedOn: v });
                }}
              />
            </Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Film and sound" />
          <CardBody className="flex flex-col items-stretch gap-4">
            <FunSwitch
              checked={look.welcome}
              onCheckedChange={(welcome) => setLook({ ...look, welcome })}
              label="Greet me after signing in"
            />
            <FunSwitch
              checked={p.sound}
              onCheckedChange={(sound) => {
                set({ sound });
                if (sound) chime('login', volume);
              }}
              label="Play a short sound"
            />
            <label className="block text-sm font-semibold">
              <span className="flex items-center gap-1.5">
                <Volume2 className="size-4 text-muted" aria-hidden /> Volume
                <span className="ml-auto font-normal text-muted tabular-nums">{volume}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={volume}
                disabled={!p.sound}
                onChange={(e) => setVolume(Number(e.target.value))}
                onPointerUp={() => chime('login', volume)}
                onBlur={() => volume !== p.volume && set({ volume })}
                className="mt-2 h-6 w-full accent-[var(--accent)] disabled:opacity-50"
              />
            </label>
            <p className="text-xs text-muted">
              Movement follows “Motion effects” under Settings, and your device’s own choice for less motion.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
