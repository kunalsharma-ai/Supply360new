import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

/**
 * A short, readable code for a panel member, shown in place of the long MADP reference. MADP shows the very same
 * code on its Samp360 DIY project page and finds a member by it, so a person in Samp360 DIY and the member in MADP can
 * be matched without a name or e-mail leaving MADP. It is the panel and the first 8 hex digits of SHA-256 of the
 * reference, e.g. `T2O-3FA9-C21B`. Must stay the same as `memberCode` in MADP (packages/contracts supply360.ts).
 */
export function memberCode(panel: string, ref: string): string {
  const h = createHash('sha256').update(ref, 'utf8').digest('hex').slice(0, 8).toUpperCase();
  return `${panel.toUpperCase()}-${h.slice(0, 4)}-${h.slice(4)}`;
}

/**
 * What a typed search means: a member code (with or without the panel and dashes) or a reference. Null when it is
 * neither, so nothing is guessed.
 */
export function parseMemberSearch(raw: string): { ref: string } | { panel: string | null; hex: string } | null {
  const s = raw.trim();
  if (/^ref_[A-Za-z0-9_-]{4,64}$/.test(s)) return { ref: s };
  const parts = s
    .toUpperCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  const hex = parts.join('').slice(-8);
  const rest = parts.join('').slice(0, -8);
  if (!/^[0-9A-F]{8}$/.test(hex)) return null;
  if (rest && !/^[A-Z][A-Z0-9_]{1,15}$/.test(rest)) return null;
  return { panel: rest ? rest.toLowerCase() : null, hex };
}

/** The same code in SQL, to find a person by it. */
export function memberSearchSql(refCol: SQL | unknown, panelCol: SQL | unknown, raw: string): SQL | null {
  const q = parseMemberSearch(raw);
  if (!q) return null;
  if ('ref' in q) return sql`${refCol} = ${q.ref}`;
  const hex = sql`upper(substr(encode(sha256(convert_to(${refCol}, 'UTF8')), 'hex'), 1, 8)) = ${q.hex}`;
  return q.panel ? sql`${hex} and ${panelCol} = ${q.panel}` : hex;
}
