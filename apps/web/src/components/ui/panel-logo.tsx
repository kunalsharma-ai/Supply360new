import { cn } from '@/lib/cn';

/**
 * The panels' own logos (the same files MADP uses: apps/admin/public/brands), 256×256 with transparent padding.
 * A panel without a logo file gets a coloured tile with its short name.
 */
const LOGO: Record<string, string> = { t2o: '/brands/t2o.png', mfr: '/brands/mfr.png', mho: '/brands/mho.png' };
export const PANEL_NAME: Record<string, string> = {
  t2o: 'Turn2Opinion',
  mfr: 'MyFrequentRewards',
  mho: 'MyHealthOpinions',
};

export function PanelLogo({ panel, size = 28, className }: { panel: string; size?: number; className?: string }) {
  const src = LOGO[panel];
  const name = PANEL_NAME[panel] ?? panel.toUpperCase();
  if (!src)
    return (
      <span
        title={name}
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size / 3)) }}
        className={cn(
          'inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-slate-500 to-slate-400 font-bold text-white',
          className,
        )}
      >
        {panel.slice(0, 3).toUpperCase()}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a tiny static logo; no optimisation needed
    <img
      src={src}
      alt={name}
      title={name}
      width={size}
      height={size}
      className={cn('shrink-0 rounded-full bg-white object-contain shadow-sm ring-1 ring-black/5', className)}
    />
  );
}
