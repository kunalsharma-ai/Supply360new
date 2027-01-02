'use client';
import type { TenantSettings } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Palette, Save, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { FunSwitch } from '@/components/fun/fun-switch';
import { PageHeader } from '@/components/page-header';
import { useLook } from '@/components/providers';
import { useCan, useSession } from '@/components/session';
import { ModuleIcon } from '@/components/shell/icons';
import { useShell } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { mayOpen, MODULES } from '@/lib/modules';
import { THEMES, themeOf, type LookTheme } from '@/lib/look';

// Browsers leave UTC out of their list, and it is what a new workspace has.
const ZONES = [
  'UTC',
  ...(typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')
    : []),
];

const SETUP = [
  {
    title: 'Connections',
    text: 'Do these first. Each one is set up once.',
    keys: ['samptrek', 'sampcode', 'madp', 'sampintel'],
  },
  {
    title: 'Links and API',
    text: 'Works by itself. Look here when a link misbehaves.',
    keys: ['redirects', 'router', 'api'],
  },
  {
    title: 'People and safety',
    text: 'Who can sign in, how they are greeted, and what was changed.',
    keys: ['users', 'greetings', 'security', 'audit', 'super-admin'],
  },
  {
    title: 'Public website',
    text: 'What search engines show, and who wrote to you.',
    keys: ['website'],
  },
];

/** The setup pages, which nobody needs every day. */
function SetupLinks() {
  const { permissions } = useSession();
  return (
    <div className="mb-6 grid items-start gap-6 lg:grid-cols-3">
      {SETUP.map((g) => {
        const mods = g.keys.map((k) => MODULES.find((m) => m.key === k)!).filter((m) => mayOpen(m, permissions));
        if (!mods.length) return null;
        return (
          <Card key={g.title}>
            <CardHeader title={g.title} description={g.text} />
            <ul className="space-y-1 p-3">
              {mods.map((m) => (
                <li key={m.key}>
                  <Link
                    href={m.href}
                    className="group flex items-center gap-3.5 rounded-xl px-3 py-3 transition-colors hover:bg-surface-2"
                  >
                    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full tile-m">
                      <ModuleIcon k={m.key} className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold">{m.name}</span>
                      <span className="block text-sm text-muted">{m.summary}</span>
                    </span>
                    {!m.ready && <span className="text-xs font-normal text-muted">Not connected yet</span>}
                    <ChevronRight className="size-4 shrink-0 text-muted group-hover:text-text" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

export default function SettingsPage() {
  const can = useCan('settings.read');
  const canManage = useCan('settings.manage');
  const { look, setLook } = useLook();
  const { openLook } = useShell();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<{ value: TenantSettings; version: number }>('/settings/tenant'),
    enabled: can,
  });
  const save = useMutation({
    mutationFn: (v: TenantSettings) => api<{ version: number }>('/settings/tenant', { method: 'PUT', body: v }),
    onSuccess: (r) => {
      toast.success(`Saved (version ${r.version})`);
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Save failed'),
  });
  if (!can) return <NoPermission permission="settings.read" />;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({
      displayName: String(f.get('displayName')),
      timezone: String(f.get('timezone')),
      locale: String(f.get('locale')),
      defaultTheme: f.get('defaultTheme') as LookTheme,
      signups: f.get('signups') === 'on',
      defaultExecutionMode: 'manual',
    });
  };

  return (
    <>
      <PageHeader title="Settings" description="Connect your tools, add people, and choose how it looks." />
      <SetupLinks />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Workspace" description="Every change is kept in the audit log." />
          {q.isLoading ? (
            <Loading />
          ) : q.error ? (
            <ErrorState error={q.error} />
          ) : (
            q.data && (
              <CardBody>
                <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
                  <fieldset disabled={!canManage} className="contents">
                    <div className="sm:col-span-2">
                      <Label htmlFor="displayName">Display name</Label>
                      <Input
                        id="displayName"
                        data-icon="building"
                        name="displayName"
                        defaultValue={q.data.value.displayName}
                        required
                        minLength={2}
                      />
                    </div>
                    <div>
                      <Label htmlFor="timezone">Time zone</Label>
                      <Select id="timezone" data-icon="globe" name="timezone" defaultValue={q.data.value.timezone}>
                        {ZONES.map((z) => (
                          <option key={z}>{z}</option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="locale">Locale</Label>
                      <Select id="locale" data-icon="language" name="locale" defaultValue={q.data.value.locale}>
                        {['en', 'en-GB', 'en-IN', 'en-US', 'de-DE', 'fr-FR', 'es-ES', 'ja-JP'].map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="defaultTheme">Default theme for new people</Label>
                      <Select
                        id="defaultTheme"
                        data-icon="palette"
                        name="defaultTheme"
                        defaultValue={q.data.value.defaultTheme}
                      >
                        {THEMES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="execMode">Who sends invitations at first</Label>
                      <Input
                        id="execMode"
                        data-icon="list"
                        value="A person, until automation is set up"
                        readOnly
                        aria-readonly
                      />
                    </div>
                    <label className="flex items-start gap-3 rounded-xl border border-border p-3.5 text-sm sm:col-span-2">
                      <input
                        type="checkbox"
                        name="signups"
                        defaultChecked={q.data.value.signups}
                        className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
                      />
                      <span>
                        <span className="block font-semibold">People may ask for an account</span>
                        <span className="text-muted">
                          The sign-up page sends you a request. Nobody gets in until you approve it under People and
                          roles.
                        </span>
                      </span>
                    </label>
                    {canManage && (
                      <div className="flex justify-end sm:col-span-2">
                        <Button type="submit" variant="primary" disabled={save.isPending}>
                          <Save /> Save settings
                        </Button>
                      </div>
                    )}
                  </fieldset>
                </form>
                <p className="mt-4 text-xs text-muted">Version {q.data.version}</p>
              </CardBody>
            )
          )}
        </Card>
        <Card id="look" className="scroll-mt-24 overflow-hidden">
          <div
            aria-hidden
            className="h-24"
            style={{
              background: `radial-gradient(circle, var(--hot) 0.35rem, transparent 0.4rem) 0 0 / 1.5rem 1.5rem var(--panel)`,
            }}
          />
          <CardBody className="space-y-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight">Colours and style</h2>
              <p className="mt-0.5 text-sm text-muted">
                You use {themeOf(look.theme).name}. Only you see your choice, on every device you sign in on.
              </p>
            </div>
            <Button variant="primary" onClick={openLook}>
              <Palette /> Change the look
            </Button>
            <div className="space-y-3 border-t border-border pt-4">
              <FunSwitch
                checked={look.motion}
                onCheckedChange={(motion) => setLook({ ...look, motion })}
                label="Motion effects"
              />
              <Button asChild>
                <Link href="/settings/greetings">
                  <Sparkles /> Your greetings
                </Link>
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
