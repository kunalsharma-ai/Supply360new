'use client';
import { Command } from 'cmdk';
import { LifeBuoy, LogOut, Moon, Palette, Search, SlidersHorizontal, Sun } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog as D } from 'radix-ui';
import { mayOpen, MODULES } from '@/lib/modules';
import { usePlaces } from '@/lib/nav-memory';
import { THEMES } from '@/lib/look';
import { useLook } from '../providers';
import { useSession } from '../session';
import { ModuleIcon } from './icons';

/** Searching for a module that is part of each project finds the projects. */
/** Every word typed has to be there; the start of a name counts most, then the start of any word. */
const match = (value: string, search: string) => {
  const v = value.toLowerCase();
  const q = search.toLowerCase().trim();
  if (!q.split(/\s+/).every((w) => v.includes(w))) return 0;
  return v.startsWith(q) ? 1 : ` ${v}`.includes(` ${q}`) ? 0.8 : 0.5;
};
const ON_PROJECT = MODULES.filter((m) => m.onProject)
  .map((m) => `${m.name} ${m.also ?? ''}`)
  .join(' ');

export function CommandPalette({
  open,
  onOpenChange,
  onSignOut,
  onLook,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSignOut: () => void;
  onLook: () => void;
}) {
  const router = useRouter();
  const { permissions } = useSession();
  const { look, mode, setLook } = useLook();
  const { recent } = usePlaces();
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };
  const item =
    'flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-muted data-[selected=true]:bg-surface-3 data-[selected=true]:text-text';
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fade-in fixed inset-0 z-50 bg-[#050816]/65" />
        <D.Content className="fixed top-[14vh] left-1/2 z-50 w-[min(92vw,640px)] -translate-x-1/2 dialog-in overflow-hidden rounded-[1.75rem] bg-surface shadow-lift">
          <D.Title className="sr-only">Command palette</D.Title>
          <D.Description className="sr-only">Search modules and run commands</D.Description>
          <Command label="Command palette" loop filter={match}>
            <div className="panel flex items-center gap-3 px-6">
              <Search className="size-6 shrink-0" aria-hidden />
              <Command.Input
                autoFocus
                placeholder="Where do you want to go?"
                className="font-display h-18 min-w-0 flex-1 bg-transparent text-lg font-extrabold outline-none! placeholder:text-muted sm:text-2xl"
              />
              <kbd className="rounded border border-border px-1.5 font-mono text-xs text-muted">Esc</kbd>
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="p-6 text-center text-sm text-muted">Nothing matches.</Command.Empty>
              {recent.length > 0 && (
                <Command.Group
                  heading="Last opened"
                  className="text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {recent.map((p) => (
                    <Command.Item
                      key={p.href}
                      value={`last opened ${p.title} ${p.href}`}
                      onSelect={() => go(p.href)}
                      className={item}
                    >
                      <ModuleIcon k={p.key} className="size-4" />
                      <span className="flex-1">{p.title}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group
                heading="Pages"
                className="text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
              >
                {MODULES.filter((m) => !m.onProject && mayOpen(m, permissions)).map((m) => (
                  <Command.Item
                    key={m.key}
                    value={`${m.name} ${m.also ?? ''} ${m.key} ${m.summary}${m.key === 'execution' ? ` ${ON_PROJECT}` : ''}`}
                    onSelect={() => go(m.href)}
                    className={item}
                  >
                    <ModuleIcon k={m.key} className="size-4" />
                    <span className="flex-1 normal-case">{m.name}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group
                heading="Theme"
                className="text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
              >
                <Command.Item
                  value="colours and style appearance customise"
                  onSelect={() => {
                    onOpenChange(false);
                    onLook();
                  }}
                  className={item}
                >
                  <SlidersHorizontal className="size-4" />
                  <span className="normal-case">Colours and style</span>
                </Command.Item>
                <Command.Item
                  value="dark mode light mode"
                  onSelect={() => {
                    setLook({ ...look, mode: mode === 'dark' ? 'light' : 'dark' });
                    onOpenChange(false);
                  }}
                  className={item}
                >
                  {mode === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
                  <span className="normal-case">Switch to {mode === 'dark' ? 'light' : 'dark'} mode</span>
                </Command.Item>
                {THEMES.map((t) => (
                  <Command.Item
                    key={t.id}
                    value={`theme ${t.name}`}
                    onSelect={() => {
                      setLook({ ...look, theme: t.id, accent: null, button: null, menuColour: null });
                      onOpenChange(false);
                    }}
                    className={item}
                  >
                    <Palette className="size-4" />
                    <span className="normal-case">Switch to {t.name}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group
                heading="Account"
                className="text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
              >
                <Command.Item value="ask for support help" onSelect={() => go('/help?view=requests')} className={item}>
                  <LifeBuoy className="size-4" />
                  <span className="normal-case">Ask for support</span>
                </Command.Item>
                <Command.Item value="sign out log out" onSelect={onSignOut} className={item}>
                  <LogOut className="size-4" />
                  <span className="normal-case">Sign out</span>
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
