import { fmtN } from '@/lib/audience';
import { cn } from '@/lib/cn';

export interface Part {
  key: string;
  label: string;
  value: number;
  colour: string;
}

/** One bar cut into its parts, with every part named and counted below it. Nothing depends on colour alone. */
export function PartsBar({ parts, label, empty }: { parts: Part[]; label: string; empty: string }) {
  const all = parts.reduce((a, p) => a + p.value, 0);
  return (
    <figure aria-label={label} className="m-0">
      <div aria-hidden className="grow-x flex h-7 gap-0.5 overflow-hidden rounded-lg bg-surface-3">
        {parts
          .filter((p) => p.value)
          .map((p) => (
            <span
              key={p.key}
              title={`${p.label}: ${p.value}`}
              className="min-w-1.5"
              style={{ flexGrow: p.value, flexBasis: 0, background: p.colour }}
            />
          ))}
      </div>
      {!all && <figcaption className="mt-2 text-sm text-muted">{empty}</figcaption>}
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 min-[26rem]:grid-cols-2">
        {parts.map((p) => (
          <li key={p.key} className={cn('flex items-center gap-2 text-sm', !p.value && 'text-muted')}>
            <span aria-hidden className="size-3 shrink-0 rounded" style={{ background: p.colour }} />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            <span className="font-semibold tabular-nums">{fmtN(p.value)}</span>
            {all > 0 && (
              <span className="w-10 text-right text-xs text-muted tabular-nums">
                {Math.round((p.value / all) * 100)}%
              </span>
            )}
          </li>
        ))}
      </ul>
    </figure>
  );
}
