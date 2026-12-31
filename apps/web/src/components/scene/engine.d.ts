export interface Stage {
  /** Lets this model leave and another one come in. */
  show(name: string): void;
  destroy(): void;
}
export function mount(
  host: HTMLElement,
  options: { name: string; bleed?: number; particles?: number; onReady?: () => void; onTired?: () => void },
): Stage | null;
