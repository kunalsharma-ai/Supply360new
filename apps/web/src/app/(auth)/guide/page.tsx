'use client';
import { ArrowLeft, KeyRound, UserPlus } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { Scene } from '@/components/scene/scene';
import { HeroPattern } from '@/components/art/hero-pattern';
import { HelpCentre } from '@/components/help/help-centre';
import { useLook } from '@/components/providers';
import { Logo } from '@/components/shell/logo';
import { Button } from '@/components/ui/button';
import { sectionVars } from '@/lib/look';

/** Help for people who are not signed in: getting an account, signing in, and what Samp360 DIY is. */
export default function GuidePage() {
  const { look, mode } = useLook();
  return (
    <div className="min-h-screen" style={sectionVars('help', look, mode) as CSSProperties}>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <Link href="/login" aria-label="Samp360 DIY, sign in" className="rounded-lg">
          <Logo />
        </Link>
        <Button asChild>
          <Link href="/login">
            <ArrowLeft /> Sign in
          </Link>
        </Button>
      </header>
      <main className="page-in mx-auto max-w-6xl px-4 pb-16 sm:px-8">
        <div className="hero mb-8 rounded-3xl">
          <HeroPattern section="help" />
          <div className="flex items-center gap-6 px-6 py-8 sm:px-10">
            <div className="flex-1">
              <h1 className="text-3xl font-extrabold tracking-tight md:text-5xl">How can we help?</h1>
              <p className="mt-2 text-lg text-muted">Getting in, and what Samp360 DIY is. More guides wait inside.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button asChild variant="primary">
                  <Link href="/signup">
                    <UserPlus /> Ask for an account
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/forgot">
                    <KeyRound /> Forgot password
                  </Link>
                </Button>
              </div>
            </div>
            <Scene name="help" className="hidden aspect-[25/21] w-56 shrink-0 sm:block lg:w-72" />
          </div>
        </div>
        <HelpCentre inside={false} />
      </main>
    </div>
  );
}
