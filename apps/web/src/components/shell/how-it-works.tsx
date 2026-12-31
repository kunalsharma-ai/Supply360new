'use client';
import { ArrowRight, Inbox, PlugZap, Rocket, Send } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/cn';

const STEPS = [
  {
    icon: PlugZap,
    tint: 'from-sky-400 to-blue-600',
    title: 'Connect, once',
    text: 'Projects come from SampTrek or SampCode. People come from MADP. An admin connects them in Settings.',
  },
  {
    icon: Inbox,
    tint: 'from-amber-300 to-orange-500',
    title: 'A project arrives by itself',
    text: 'You never type a project in. It appears under Projects with who is needed, where, and how many.',
  },
  {
    icon: Rocket,
    tint: 'from-orange-400 to-rose-500',
    title: 'Press Launch',
    text: 'Samp360 DIY picks the right people from the brief and shows you the count. You check it and launch. Nobody is contacted yet.',
  },
  {
    icon: Send,
    tint: 'from-emerald-400 to-teal-600',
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
      <ol className="grid max-h-[62vh] gap-3 overflow-y-auto sm:grid-cols-2">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 rounded-2xl border border-border bg-surface-2 p-4">
            <span
              aria-hidden
              className={cn(
                'grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white',
                s.tint,
              )}
            >
              <s.icon className="size-6" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold">
                {i + 1}. {s.title}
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
