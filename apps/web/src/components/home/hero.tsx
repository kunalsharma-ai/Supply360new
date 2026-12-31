'use client';
import { FolderKanban, Rocket } from 'lucide-react';
import Link from 'next/link';
import type { ProjectListing } from '@/lib/ingestion';
import { HeroPattern } from '../art/hero-pattern';
import { useTodo } from '../projects/home-panels';
import { Scene } from '../scene/scene';
import { Button } from '../ui/button';

/** Where things stand in one sentence, and the one button that moves the work on. */
export function HomeHero({ name, data }: { name: string; data: ProjectListing | undefined }) {
  const todo = useTodo(data?.items ?? []);
  const first = todo[0];
  const live = data?.items.filter((p) => p.lifecycle === 'live').length ?? 0;
  return (
    <section className="hero mb-6 rounded-3xl" aria-labelledby="home-title">
      <HeroPattern section="home" />
      <div className="grid items-center gap-x-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="px-6 py-8 md:py-10 md:pl-10">
          <p className="text-base font-semibold">Hello {name}</p>
          <h1
            id="home-title"
            className="mt-1.5 text-3xl font-extrabold tracking-tight text-balance md:text-4xl xl:text-5xl"
          >
            {!data
              ? 'Your projects at a glance'
              : todo.length
                ? `${todo.length} ${todo.length === 1 ? 'project waits' : 'projects wait'} for you`
                : data.items.length
                  ? 'Nothing waits for you'
                  : 'Let us bring in your first project'}
          </h1>
          <p className="mt-3 max-w-xl text-lg text-muted">
            {!data
              ? 'Here is where everything stands.'
              : first
                ? `Start with ${first.name}. ${first.reason}.`
                : live
                  ? `${live} ${live === 1 ? 'project is' : 'projects are'} running by themselves.`
                  : data.items.length
                    ? 'You will see it here as soon as something needs a decision.'
                    : 'Connect a source below and projects arrive by themselves.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {first && (
              <Button asChild variant="primary" size="lg" className="h-auto min-h-12 py-2 whitespace-normal">
                <Link href={first.href}>
                  <Rocket /> {first.action} {first.name}
                </Link>
              </Button>
            )}
            <Button asChild size="lg">
              <Link href="/projects">
                <FolderKanban /> See all projects
              </Link>
            </Button>
          </div>
        </div>
        <Scene
          name="hub"
          bleed={0.08}
          className="mx-auto -mt-4 mb-2 aspect-[25/19] w-60 sm:hidden lg:my-0 lg:block lg:w-full lg:max-w-md"
        />
      </div>
    </section>
  );
}
