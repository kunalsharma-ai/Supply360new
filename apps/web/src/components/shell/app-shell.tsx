'use client';
import type { Greeting } from '@s360/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog as D } from 'radix-ui';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { inPlan, moduleForPath, startsSection } from '@/lib/modules';
import { forgetPlaces } from '@/lib/nav-memory';
import { Greeter } from '../greetings/greeter';
import { Scene } from '../dots/scene';
import { useLook } from '../providers';
import { useSectionStyle, usePlace } from '../section';
import { useCan, useHas, useSession } from '../session';
import { NotInPlan } from './not-in-plan';
import { TooltipProvider } from '../ui/tooltip';
import { Logo } from './logo';
import { MenuList, Pins } from './menu-list';
import { PageTabs } from './page-tabs';
import { Panel } from './panel';
import { ShellCtx } from './shell-context';
import { Topbar } from './topbar';

// Windows most visits never open. Each is fetched the first time it is wanted; Search a moment after the page is ready.
const palettePart = () => import('./command-palette').then((m) => m.CommandPalette);
const CommandPalette = dynamic(palettePart, { ssr: false });
const CopilotDrawer = dynamic(() => import('./copilot-drawer').then((m) => m.CopilotDrawer), { ssr: false });
const HowItWorks = dynamic(() => import('./how-it-works').then((m) => m.HowItWorks), { ssr: false });
const LookPanel = dynamic(() => import('../look/look-panel').then((m) => m.LookPanel), { ssr: false });

/** True from the first time something is open, so that it also gets to close with its movement. */
function useWanted(open: boolean) {
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  return wanted || open;
}

const COLLAPSE_KEY = 's360-sidebar-collapsed';

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [palette, setPalette] = useState(false);
  const [copilot, setCopilot] = useState(false);
  const [how, setHow] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [example, setExample] = useState<Greeting | null>(null);
  const wants = {
    palette: useWanted(palette),
    how: useWanted(how),
    copilot: useWanted(copilot),
    look: useWanted(lookOpen),
  };
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const { look } = useLook();
  const hasCopilot = useHas('copilot');
  const canCopilot = useCan('copilot.use') && hasCopilot;
  const { featuresOff } = useSession();
  const mod = moduleForPath(path);
  const style = useSectionStyle(usePlace().section);
  // Windows and menus open outside the frame, on the body: they take the colours of the section from there.
  useEffect(() => {
    const el = document.body.style;
    const all = Object.entries(style as Record<string, string>);
    for (const [k, v] of all) el.setProperty(k, v);
    return () => all.forEach(([k]) => el.removeProperty(k));
  }, [style]);

  useEffect(() => {
    try {
      const kept = localStorage.getItem(COLLAPSE_KEY);
      setCollapsed(kept === '1');
    } catch {
      /* ignore */
    }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !c;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (!typing && e.key === '[') {
        toggle();
      } else if (!typing && e.key === '/') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void palettePart(), 3000);
    return () => clearTimeout(t);
  }, []);

  const noExample = useCallback(() => setExample(null), []);
  const signOut = async () => {
    let to: string | undefined;
    try {
      to = (await api<{ to?: string } | undefined>('/auth/logout', { method: 'POST' }))?.to;
    } catch {
      /* already signed out */
    }
    qc.clear();
    forgetPlaces();
    // Whoever came with a Sampledge account is signed out there as well, and comes back to the sign-in page.
    if (to) return window.location.assign(to);
    toast.success('Signed out');
    router.replace('/login');
  };

  const shell = useMemo(
    () => ({ openLook: () => setLookOpen(true), openHow: () => setHow(true), playGreeting: setExample }),
    [],
  );

  return (
    <ShellCtx.Provider value={shell}>
      <TooltipProvider>
        <div
          className="shell min-h-screen"
          data-menu={collapsed ? 'small' : 'open'}
          data-home={path === '/dashboard'}
          style={style}
        >
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-contrast"
          >
            Skip to content
          </a>
          <Panel small={collapsed} onToggle={toggle} onCopilot={canCopilot ? () => setCopilot(true) : undefined} />
          <div className="min-w-0">
            <Topbar
              onOpenPalette={() => setPalette(true)}
              onOpenHow={() => setHow(true)}
              onOpenLook={() => setLookOpen(true)}
              onOpenMobileNav={() => setMobileNav(true)}
              onSignOut={signOut}
              onCopilot={canCopilot ? () => setCopilot(true) : undefined}
            />
            <main id="main" className="mx-auto w-full max-w-[92rem] min-w-0 px-4 py-5 md:px-7 md:py-6 xl:px-9">
              {/* Where there is no panel, the scene of a section stands on a strip that joins the bar. */}
              {startsSection(path) && (
                <div aria-hidden className="slab -mx-4 -mt-5 mb-6 px-4 pb-5 md:-mx-7 md:-mt-6 md:px-7 lg:hidden">
                  <Scene words={false} className="h-40 w-full sm:h-52" />
                </div>
              )}
              <PageTabs />
              {/* A page of the same project keeps its frame, so only what changes moves. */}
              <div
                key={path.startsWith('/projects/') ? path.split('/').slice(0, 3).join('/') : path}
                className="page-in"
              >
                {inPlan(mod, featuresOff) ? children : <NotInPlan name={mod!.name} />}
              </div>
            </main>
          </div>
          {wants.palette && (
            <CommandPalette
              open={palette}
              onOpenChange={setPalette}
              onSignOut={signOut}
              onLook={() => setLookOpen(true)}
            />
          )}
          {wants.how && <HowItWorks open={how} onOpenChange={setHow} />}
          {wants.copilot && <CopilotDrawer open={copilot} onOpenChange={setCopilot} />}
          {wants.look && <LookPanel open={lookOpen} onOpenChange={setLookOpen} />}
          <Greeter example={example} onExampleDone={noExample} />
          <D.Root open={mobileNav} onOpenChange={setMobileNav}>
            <D.Portal>
              <D.Content
                className="panel menu-in fixed inset-0 z-50 flex flex-col overflow-y-auto px-5 py-4 lg:hidden"
                style={style}
              >
                <div className="flex shrink-0 items-center justify-between">
                  <Logo onDark={look.menu !== 'light' || !!look.menuColour} />
                  <D.Title className="sr-only">Navigation</D.Title>
                  <D.Description className="sr-only">Pages of Samp360 DIY</D.Description>
                  <D.Close
                    aria-label="Close navigation"
                    className="grid size-11 place-items-center rounded-full border border-border"
                  >
                    <X className="size-5" />
                  </D.Close>
                </div>
                <Scene words={false} className="my-4 min-h-24 w-full flex-1" />
                <nav aria-label="Sections" className="shrink-0">
                  <MenuList big onGo={() => setMobileNav(false)} />
                  <Pins onGo={() => setMobileNav(false)} />
                </nav>
                {canCopilot && (
                  <button
                    className="mt-4 h-12 w-full shrink-0 rounded-full border border-border px-4 text-sm font-semibold"
                    onClick={() => {
                      setMobileNav(false);
                      setCopilot(true);
                    }}
                  >
                    Ask Copilot
                  </button>
                )}
              </D.Content>
            </D.Portal>
          </D.Root>
        </div>
      </TooltipProvider>
    </ShellCtx.Provider>
  );
}
