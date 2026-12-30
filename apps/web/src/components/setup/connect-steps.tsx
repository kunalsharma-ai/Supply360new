import type { ReactNode } from 'react';

/** What a page shows before its first connection: what to do, in order, and the button that starts it. */
export function ConnectSteps({ title, steps, action }: { title: string; steps: ReactNode[]; action?: ReactNode }) {
  return (
    <section className="mx-auto max-w-2xl p-6 sm:p-10">
      <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
      <ol className="mt-6 space-y-5">
        {steps.map((s, i) => (
          // The steps are fixed text, so their place is their identity.
          <li key={i} className="flex gap-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-contrast">
              {i + 1}
            </span>
            <p className="min-w-0 pt-1.5 text-base">{s}</p>
          </li>
        ))}
      </ol>
      {action && <div className="mt-8 flex flex-wrap items-center gap-3">{action}</div>}
    </section>
  );
}
