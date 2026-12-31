/** Small colour maths for the look engine: everything the themes derive is measured, not guessed. */
export type Hex = string;
const parse = (h: Hex) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** `t` of b over a, 0..1. */
export const mix = (a: Hex, b: Hex, t: number): Hex => {
  const [x, y] = [parse(a), parse(b)];
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
};
export const alpha = (h: Hex, a: number) => `rgb(${parse(h).join(' ')} / ${Math.round(a * 1000) / 1000})`;

const lum = (h: Hex) => {
  const [r, g, b] = parse(h)
    .map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2.2 contrast ratio. */
export const ratio = (a: Hex, b: Hex) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};
export const isLightColour = (h: Hex) => lum(h) > 0.4;

/** Moves a colour towards black or white, a little at a time, until it reads on every background given. */
export function readable(c: Hex, on: (c: Hex) => Hex[], towards: '#000000' | '#ffffff', min = 4.6): Hex {
  for (let i = 0; i <= 50; i++) {
    const v = mix(c, towards, i / 50);
    if (on(v).every((b) => ratio(v, b) >= min)) return v;
  }
  return towards;
}
/** The same for a background: darkened until white text reads on it. */
export const underWhite = (c: Hex, min = 4.6) => readable(c, () => ['#ffffff'], '#000000', min);
