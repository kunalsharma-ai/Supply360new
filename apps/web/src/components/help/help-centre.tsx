'use client';
import { ArrowRight, ChevronDown, Clock, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { GUIDES, NEWS, searchHelp, TOPICS, type Faq, type Guide, type Topic } from '@/lib/help';
import { Art } from '../art/art';
import { useSectionStyle } from '../section';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Input } from '../ui/input';
import { Empty } from '../ui/states';

/** One question that unfolds. `details` keeps it working from the keyboard and in the page search of the browser. */
function Answer({ f, inside }: { f: Faq; inside: boolean }) {
  return (
    <details id={`faq-${f.id}`} name="faq" className="group border-b border-border last:border-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 text-base font-semibold hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{f.q}</span>
        <ChevronDown
          className="size-5 shrink-0 text-m1 transition-transform duration-300 group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="px-5 pb-5">
        <p className="max-w-3xl text-base text-pretty text-muted">{f.a}</p>
        {inside && f.href && (
          <Button asChild size="sm" className="mt-3">
            <Link href={f.href}>
              {f.go} <ArrowRight />
            </Link>
          </Button>
        )}
      </div>
    </details>
  );
}

function TopicCard({ t, on, onPick }: { t: Topic; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={on}
      style={useSectionStyle(t.section)}
      className={cn(
        'card card-lift relative flex items-center gap-3 overflow-hidden rounded-2xl p-3 pr-4 text-left',
        on && 'ring-2 ring-m1',
      )}
    >
      <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-m1/20 to-m2/25">
        <Art name={t.art} className="h-auto w-16" />
      </span>
      <span className="min-w-0">
        <span className="block text-base leading-snug font-bold">{t.title}</span>
        <span className="block text-sm text-muted">{t.faqs.length} answers</span>
      </span>
    </button>
  );
}

function GuideCard({ g, onOpen }: { g: Guide; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={useSectionStyle(g.section)}
      className="card card-lift flex flex-col overflow-hidden rounded-2xl text-left"
    >
      <span aria-hidden className="grid h-32 w-full place-items-center bg-gradient-to-br from-m1 to-m2">
        <Art name={g.art} className="h-auto w-36 drop-shadow-xl" />
      </span>
      <span className="flex flex-1 flex-col p-5">
        <span className="font-display text-lg font-bold">{g.title}</span>
        <span className="mt-1 flex-1 text-sm text-muted">{g.text}</span>
        <span className="mt-3 flex items-center gap-1.5 text-sm font-medium text-muted">
          <Clock className="size-4" aria-hidden /> {g.steps.length} steps, about {g.minutes} minutes
        </span>
      </span>
    </button>
  );
}

function GuideWindow({ g, inside, onClose }: { g: Guide | null; inside: boolean; onClose: () => void }) {
  return (
    <Dialog open={!!g} onOpenChange={(o) => !o && onClose()} size="lg" title={g?.title ?? ''} description={g?.text}>
      {g && (
        <>
          <div className="max-h-[62vh] overflow-y-auto pr-1" tabIndex={0} role="region" aria-label="Steps">
            {g.shot && (
              <figure className="mb-5">
                <img
                  src={`/help/${g.shot}.webp`}
                  alt={`The page "${g.go}"`}
                  width={1200}
                  height={750}
                  loading="lazy"
                  className="h-auto w-full rounded-xl border border-border"
                />
                <figcaption className="mt-1.5 text-xs text-muted">
                  Taken in the demo workspace. The projects are made up.
                </figcaption>
              </figure>
            )}
            <ol className="stagger space-y-1">
              {g.steps.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-4 last:pb-0">
                  {i < g.steps.length - 1 && (
                    <span aria-hidden className="absolute top-10 bottom-0 left-[1.2rem] w-0.5 rounded bg-surface-3" />
                  )}
                  <span className="btn-primary grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold">
                    {i + 1}
                  </span>
                  <div className="pt-1.5">
                    <h3 className="text-base font-bold">{s.title}</h3>
                    <p className="mt-0.5 text-sm text-muted">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {inside && (
            <div className="mt-5 flex justify-end">
              <Button asChild variant="primary">
                <Link href={g.href} onClick={onClose}>
                  {g.go} <ArrowRight />
                </Link>
              </Button>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}

const H2 = 'mb-4 text-2xl font-extrabold tracking-tight';

/** Answers, guides and what is new. `inside` is false before signing in: only what helps there, and no links into the app. */
export function HelpCentre({ inside }: { inside: boolean }) {
  const topics = TOPICS.filter((t) => inside || t.open);
  const [text, setText] = useState('');
  const [topic, setTopic] = useState(topics[0]!.id);
  const [guide, setGuide] = useState<Guide | null>(null);
  const found = searchHelp(text, !inside);
  const searching = text.trim().length > 1;
  const now = topics.find((t) => t.id === topic) ?? topics[0]!;
  // A link such as /help#faq-forgot opens that answer.
  useEffect(() => {
    const id = window.location.hash.replace('#faq-', '');
    const t = topics.find((x) => x.faqs.some((f) => f.id === id));
    if (!t) return;
    setTopic(t.id);
    requestAnimationFrame(() => {
      const el = document.getElementById(`faq-${id}`) as HTMLDetailsElement | null;
      if (el) el.open = true;
      el?.scrollIntoView({ block: 'center' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);

  return (
    <div className="space-y-10">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-m1" aria-hidden />
        <Input
          type="search"
          aria-label="Search the answers and guides"
          placeholder="What do you want to do?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-14 rounded-2xl pr-12 pl-12 text-lg [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={() => setText('')}
            className="absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-2"
          >
            <X className="size-5" />
          </button>
        )}
      </div>
      {searching ? (
        <section aria-labelledby="found">
          <h2 id="found" className={H2} aria-live="polite">
            {found.faqs.length + found.guides.length || 'Nothing'} found
          </h2>
          {found.guides.length > 0 && (
            <div className="mb-6 flex flex-wrap gap-2">
              {found.guides.map((g) => (
                <Button key={g.id} onClick={() => setGuide(g)}>
                  <Clock /> Guide: {g.title}
                </Button>
              ))}
            </div>
          )}
          {found.faqs.length > 0 && (
            <div className="card overflow-hidden rounded-2xl">
              {found.faqs.map((f) => (
                <Answer key={f.id} f={f} inside={inside} />
              ))}
            </div>
          )}
          {!found.faqs.length && !found.guides.length && (
            <div className="card rounded-2xl">
              <Empty title="No answer has these words" art="help">
                Try one word, such as "launch" or "password".{inside && ' Or ask your admins under Ask for support.'}
              </Empty>
            </div>
          )}
        </section>
      ) : (
        <>
          <section aria-labelledby="answers">
            <h2 id="answers" className={H2}>
              Questions people ask
            </h2>
            <div className="stagger mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {topics.map((t) => (
                <TopicCard key={t.id} t={t} on={t.id === now.id} onPick={() => setTopic(t.id)} />
              ))}
            </div>
            <div key={now.id} className="card fun-pop overflow-hidden rounded-2xl" role="region" aria-label={now.title}>
              {now.faqs.map((f) => (
                <Answer key={f.id} f={f} inside={inside} />
              ))}
            </div>
          </section>
          {inside && (
            <section aria-labelledby="guides">
              <h2 id="guides" className={H2}>
                Step by step
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {GUIDES.map((g) => (
                  <GuideCard key={g.id} g={g} onOpen={() => setGuide(g)} />
                ))}
              </div>
            </section>
          )}
          {inside && (
            <section aria-labelledby="news">
              <h2 id="news" className={H2}>
                What is new
              </h2>
              <ul className="card divide-y divide-border rounded-2xl">
                {NEWS.map((n) => (
                  <li key={n.title} className="px-5 py-4">
                    <p className="text-base font-semibold">{n.title}</p>
                    <p className="text-sm text-muted">{n.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <GuideWindow g={guide} inside={inside} onClose={() => setGuide(null)} />
    </div>
  );
}
