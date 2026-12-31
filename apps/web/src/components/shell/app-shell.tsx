'use client';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog as D } from 'radix-ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { forgetPlaces } from '@/lib/nav-memory';
import { Tilt } from '../fun/tilt';
import { useLook } from '../providers';
import { LookPanel } from '../look/look-panel';
import { useSectionStyle, usePlace } from '../section';
import { useCan, useSession } from '../session';
import { TooltipProvider } from '../ui/tooltip';
import { takeWelcome } from '../welcome/flag';
import { CommandPalette } from './command-palette';
import { CopilotDrawer } from './copilot-drawer';
import { HowItWorks } from './how-it-works';
import { Logo } from './logo';
import { MenuList } from './menu-list';
import { PageTabs } from './page-tabs';
import { ShellCtx } from './shell-context';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

const COLLAPSE_KEY = 's360-sidebar-collapsed';
/** Only loaded by people who see it. */
const Welcome = dynamic(() => import('../welcome/welcome'), { ssr: false });

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [palette, setPalette] = useState(false);
  const [copilot, setCopilot] = useState(false);
  const [how, setHow] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const me = useSession();
  const { look } = useLook();
  const canCopilot = useCan('copilot.use');
  const style = useSectionStyle(usePlace().section);

  useEffect(() => {
    if (takeWelcome()) setWelcome(true);
    try {
      const kept = localStorage.getItem(COLLAPSE_KEY);
      // On a tablet the page needs the room, until the person says otherwise.
      setCollapsed(kept ? kept === '1' : window.innerWidth < 1024);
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

  const signOut = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* already signed out */
    }
    qc.clear();
    forgetPlaces();
    toast.success('Signed out');
    router.replace('/login');
  };

  const shell = useMemo(
    () => ({ openLook: () => setLookOpen(true), openHow: () => setHow(true), playWelcome: () => setWelcome(true) }),
    [],
  );

  return (
    <ShellCtx.Provider value={shell}>
      <TooltipProvider>
        <div className="group/shell min-h-screen" data-menu={collapsed ? 'small' : 'open'} style={style}>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-contrast"
          >
            Skip to content
          </a>
          <Tilt />
          <Topbar
            onOpenPalette={() => setPalette(true)}
            onOpenHow={() => setHow(true)}
            onOpenLook={() => setLookOpen(true)}
            onOpenMobileNav={() => setMobileNav(true)}
            onSignOut={signOut}
            onCopilot={canCopilot ? () => setCopilot(true) : undefined}
          />
          <div className="flex">
            <Sidebar
              collapsed={collapsed}
              onToggle={toggle}
              onCopilot={canCopilot ? () => setCopilot(true) : undefined}
            />
            <main id="main" className="mx-auto w-full max-w-[96rem] min-w-0 flex-1 px-4 py-5 md:px-7 md:py-6">
              <PageTabs />
              {/* A page of the same project keeps its frame, so only what changes moves. */}
              <div
                key={path.startsWith('/projects/') ? path.split('/').slice(0, 3).join('/') : path}
                className="page-in"
              >
                {children}
              </div>
            </main>
          </div>
          <CommandPalette
            open={palette}
            onOpenChange={setPalette}
            onSignOut={signOut}
            onLook={() => setLookOpen(true)}
          />
          <HowItWorks open={how} onOpenChange={setHow} />
          <CopilotDrawer open={copilot} onOpenChange={setCopilot} />
          <LookPanel
            open={lookOpen}
            onOpenChange={setLookOpen}
            onPlay={() => {
              setLookOpen(false);
              setWelcome(true);
            }}
          />
          {welcome && <Welcome name={me.user.name.split(' ')[0] ?? ''} onDone={() => setWelcome(false)} />}
          <D.Root open={mobileNav} onOpenChange={setMobileNav}>
            <D.Portal>
              <D.Overlay className="fade-in fixed inset-0 z-40 bg-black/55 backdrop-blur-sm md:hidden" />
              <D.Content className="shell-nav slide-left fixed inset-y-0 left-0 z-50 w-[min(86vw,19rem)] overflow-y-auto p-3.5 md:hidden">
                <div className="mb-4 flex items-center justify-between pl-1.5">
                  <Logo onDark={look.menu !== 'light' || !!look.menuColour} />
                  <D.Title className="sr-only">Navigation</D.Title>
                  <D.Description className="sr-only">Pages of Samp360 DIY</D.Description>
                  <D.Close aria-label="Close navigation" className="rounded-xl border border-border p-2.5 text-muted">
                    <X className="size-4" />
                  </D.Close>
                </div>
                <MenuList onGo={() => setMobileNav(false)} />
                {canCopilot && (
                  <button
                    className="mt-3 w-full rounded-xl border border-border px-4 py-3 text-sm font-semibold text-text"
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
