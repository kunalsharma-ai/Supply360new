import { cn } from '@/lib/cn';

/** A page title whose words rise one after another. */
export function Title({ children, big, id }: { children: string; big?: boolean; id?: string }) {
  return (
    <h1 key={children} id={id} className={cn('page-title')} data-big={big || undefined}>
      {children.split(' ').map((w, i, all) => (
        <span key={i}>
          <span className="rise" style={{ '--i': Math.min(i, 9) } as React.CSSProperties}>
            <span>{w}</span>
          </span>
          {i < all.length - 1 && ' '}
        </span>
      ))}
    </h1>
  );
}
