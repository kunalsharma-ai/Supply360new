import { cn } from '@/lib/cn';

/** The first letters of a name in one of four calm colours. The same name always has the same one. */
const LOOKS = [
  'from-[#2448c8] to-[#4a6fe8]',
  'from-[#0f766e] to-[#0b8579]',
  'from-[#8b2f7f] to-[#a0468f]',
  'from-[#334155] to-[#5a6a80]',
];

export function Avatar({ name, className }: { name: string; className?: string }) {
  const at = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % LOOKS.length;
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-white',
        LOOKS[at],
        className,
      )}
    >
      {name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]!.toUpperCase())
        .join('')}
    </span>
  );
}
