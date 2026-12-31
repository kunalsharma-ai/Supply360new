import type { GreetingKind } from '@s360/contracts';

const PARTY: GreetingKind[] = ['milestone', 'birthday', 'anniversary', 'occasion', 'live'];
/** Notes in hertz and when they start in seconds: a soft welcome, and a brighter run upwards for good news. */
const WELCOME: [number, number][] = [
  [523.25, 0],
  [659.25, 0.16],
  [783.99, 0.34],
];
const CELEBRATE: [number, number][] = [
  [523.25, 0],
  [659.25, 0.1],
  [783.99, 0.2],
  [1046.5, 0.32],
  [1318.5, 0.5],
  [1046.5, 0.5],
];

/**
 * A short sound made on the spot, so nothing has to be loaded. A browser that does not allow sound before the first
 * click stays silent: it is never played late. Returns what stops it.
 */
export function chime(kind: GreetingKind, volume: number): () => void {
  if (!volume || typeof AudioContext === 'undefined') return () => {};
  // Asked first where the browser can say, since making a context that may not play leaves a warning.
  const allowed = navigator.userActivation?.hasBeenActive ?? true;
  if (!allowed) return () => {};
  const ctx = new AudioContext();
  const notes = PARTY.includes(kind) ? CELEBRATE : WELCOME;
  const out = ctx.createGain();
  out.gain.value = (volume / 100) * 0.25;
  out.connect(ctx.destination);
  for (const [hz, at] of notes) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + 0.05 + at;
    o.type = 'sine';
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.95);
  }
  let open = true;
  const stop = () => {
    if (!open) return;
    open = false;
    void ctx.close();
  };
  const t = setTimeout(stop, 2200);
  return () => {
    clearTimeout(t);
    stop();
  };
}
