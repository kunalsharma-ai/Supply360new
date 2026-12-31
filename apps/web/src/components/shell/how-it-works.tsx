'use client';
import { ArrowRight, Inbox, PlugZap, Rocket, Send } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

const STEPS = [
  {
    icon: PlugZap,
    title: 'Connect, once',
    text: 'Projects come from SampTrek or SampCode. People come from MADP. An admin connects them in Settings.',
  },
  {
    icon: Inbox,
    title: 'A project arrives by itself',
    text: 'You never type a project in. It appears under Projects with who is needed, where, and how many.',
  },
  {
    icon: Rocket,
    title: 'Press Launch',
    text: 'Samp360 DIY picks the right people from the brief and shows you the count. You check it and launch. Nobody is contacted yet.',
  },
  {
    icon: Send,
    title: 'Send the invitations',
    text: 'Say how many days you have and the points for members. Samp360 DIY works out the batches. Then watch the completes come in.',
  },
] as const;

/** The whole tool in four sentences, one press away on every page. */
export function HowItWorks({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="How Samp360 DIY works"
      description="Four steps from a new project to finished answers."
    >
      <ol className="stagger grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 border-t-2 border-text pt-3">
            <span aria-hidden className="font-display text-5xl leading-none font-extrabold text-accent">
              {i + 1}
            </span>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-lg font-extrabold">
                {s.title} <s.icon className="size-5 shrink-0 text-accent" aria-hidden />
              </h3>
              <p className="mt-1 text-sm text-muted">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button asChild>
          <Link href="/settings" onClick={() => onOpenChange(false)}>
            Connections
          </Link>
        </Button>
        <Button asChild variant="primary">
          <Link href="/projects" onClick={() => onOpenChange(false)}>
            Go to projects <ArrowRight />
          </Link>
        </Button>
      </div>
    </Dialog>
  );
}
