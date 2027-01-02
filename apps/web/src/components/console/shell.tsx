'use client';
import { CONSOLE_ROLES } from '@s360/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Menu, Palette, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog as D } from 'radix-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Dots } from '../dots/dots';
import { TRAVEL } from '../dots/scene';
import { useLook } from '../providers';
import { useSectionStyle } from '../section';
import { Logo } from '../shell/logo';
import { Title } from '../ui/title';
import { TooltipProvider } from '../ui/tooltip';
import { PLACES, placeAt } from './places';
import { NoAccess } from './parts';
import { useAdmin } from './session';

const LookPanel = dynamic(() => import('../look/look-panel').then((m) => m.LookPanel), { ssr: false });

function MenuWords({ onGo }: { onGo?: () => void }) {
  const here = placeAt(usePathname());
  const { permissions } = useAdmin();
  const open = PLACES.filter((p) => permissions.includes(p.permission));
  return (
    <ul>
      {open.map((p, i) => (
        <li key={p.href}>
          {p.group && p.group !== open[i - 1]?.group && (
            <p className="mt-3 mb-0.5 text-xs font-semibold text-muted">{p.group}</p>
          )}
          <Link
            href={p.href}
            onClick={onGo}
            aria-current={p === here ? 'page' : undefined}
            className="word !min-h-9 !text-[1.05rem]"
          >
            <span>{p.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ConsoleShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useAdmin();
  const { look } = useLook();
  const [nav, setNav] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const place = placeAt(path);
  const style = useSectionStyle(place.section);
  const onDark = look.menu !== 'light' || !!look.menuColour;
  // Windows open outside the frame, on the body: they take the colours from there.
  useEffect(() => {
    const el = document.body.style;
    const all = Object.entries(style as Record<string, string>);
    for (const [k, v] of all) el.setProperty(k, v);
    return () => all.forEach(([k]) => el.removeProperty(k));
  }, [style]);

  const signOut = async () => {
    await api('/console/auth/logout', { method: 'POST' }).catch(() => {});
    router.replace('/console/login');
    qc.removeQueries({ queryKey: ['console'] });
  };
  const tools = (
    <div className="flex items-center gap-2">
      <div className="mr-1 min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{me.name}</p>
        <p className="truncate text-xs text-muted">{CONSOLE_ROLES[me.role].name}</p>
      </div>
      <button type="button" onClick={() => setLookOpen(true)} aria-label="Colours and style" className={round}>
        <Palette />
      </button>
      <button type="button" onClick={signOut} aria-label="Sign out of the Console" className={round}>
        <LogOut />
      </button>
    </div>
  );
  return (
    <TooltipProvider>
      <div className="shell min-h-screen" data-menu="open" style={style}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-contrast"
        >
          Skip to content
        </a>
        <aside className="panel sticky top-0 hidden h-screen flex-col overflow-hidden px-6 py-6 lg:flex">
          <Link href="/console" aria-label="Samp360 DIY Console, overview" className="w-fit shrink-0 rounded-lg">
            <Logo onDark={onDark} />
            <span className="mt-1 block text-sm font-semibold text-muted">Console Admin</span>
          </Link>
          <Dots
            pictures={[{ id: place.name, icon: <place.icon /> }]}
            travel={TRAVEL[place.section]}
            className="my-3 min-h-0 w-full flex-1"
          />
          <nav
            aria-label="Console pages"
            className="-mr-3 max-h-[70vh] shrink-0 overflow-y-auto border-t border-border pt-2 pr-3"
          >
            <MenuWords />
          </nav>
          <div className="mt-4 shrink-0 border-t border-border pt-4">{tools}</div>
        </aside>
        <div className="min-w-0">
          <header className="panel sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden">
            <Link href="/console" aria-label="Samp360 DIY Console, overview">
              <Logo onDark={onDark} />
            </Link>
            <button type="button" aria-label="Open the menu" onClick={() => setNav(true)} className={round}>
              <Menu />
            </button>
          </header>
          <main id="main" className="mx-auto w-full max-w-[92rem] min-w-0 px-4 py-6 md:px-7 xl:px-9">
            <div key={path} className="page-in">
              {me.permissions.includes(place.permission) ? children : <NoAccess />}
            </div>
          </main>
        </div>
        <D.Root open={nav} onOpenChange={setNav}>
          <D.Portal>
            <D.Content
              style={style}
              className="panel menu-in fixed inset-0 z-50 flex flex-col overflow-y-auto px-5 py-4 lg:hidden"
            >
              <div className="mb-3 flex items-center justify-between">
                <Logo onDark={onDark} />
                <D.Title className="sr-only">Console pages</D.Title>
                <D.Description className="sr-only">Where to go in the Console</D.Description>
                <D.Close aria-label="Close the menu" className={round}>
                  <X />
                </D.Close>
              </div>
              <nav aria-label="Console pages" className="flex-1">
                <MenuWords onGo={() => setNav(false)} />
              </nav>
              <div className="mt-4 border-t border-border pt-4">{tools}</div>
            </D.Content>
          </D.Portal>
        </D.Root>
        {lookOpen && <LookPanel open onOpenChange={setLookOpen} />}
      </div>
    </TooltipProvider>
  );
}
const round =
  'grid size-10 shrink-0 place-items-center rounded-full border border-border transition-colors hover:border-accent hover:text-accent [&_svg]:size-4.5';

/** The top of a Console page. Its name and line come from the menu unless the page has its own. */
export function Top({
  title,
  say,
  actions,
  above,
}: {
  title?: string;
  say?: ReactNode;
  actions?: ReactNode;
  above?: ReactNode;
}) {
  const place = placeAt(usePathname());
  const name = title ?? place.name;
  useEffect(() => {
    document.title = `${name} · Samp360 DIY Console`;
  }, [name]);
  return (
    <header className="mb-6">
      {above}
      <div className={cn('flex flex-wrap items-end gap-x-6 gap-y-4', above && 'mt-2')}>
        <div className="min-w-0 flex-1 basis-72">
          <Title>{name}</Title>
          <div className="mt-1.5 max-w-3xl text-muted">{say ?? place.say}</div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div aria-hidden className="dot-rule mt-5" />
    </header>
  );
}
