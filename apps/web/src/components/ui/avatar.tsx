import { cn } from '@/lib/cn';

/** The first letters of a name in one of four calm colours. The same name always has the same one. */
const LOOKS = ['bg-[#1537f5]', 'bg-[#00685c]', 'bg-[#a3126f]', 'bg-[#0b1240]'];

export function Avatar({ name, className }: { name: string; className?: string }) {
  const at = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % LOOKS.length;
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white',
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
