/** SampTrek's own limit for a logo. */
export const MAX_LOGO_BYTES = 200 * 1024;

const starts = (b: Buffer, s: string, at = 0) => b.toString('latin1', at, at + s.length) === s;

/**
 * The type of a logo from its bytes, never from what the sender says; null for anything else, for one that is too
 * big and for an SVG with active content. The formats are the ones SampTrek accepts.
 */
export function imageType(b: Buffer): string | null {
  if (b.length < 16 || b.length > MAX_LOGO_BYTES) return null;
  if (starts(b, '\x89PNG\r\n\x1a\n')) return 'image/png';
  if (starts(b, '\xff\xd8\xff')) return 'image/jpeg';
  if (starts(b, 'GIF87a') || starts(b, 'GIF89a')) return 'image/gif';
  if (starts(b, 'RIFF') && starts(b, 'WEBP', 8)) return 'image/webp';
  if (starts(b, 'ftypavif', 4) || starts(b, 'ftypavis', 4)) return 'image/avif';
  if (starts(b, 'BM')) return 'image/bmp';
  if (starts(b, '\0\0\x01\0')) return 'image/x-icon';
  const text = b.toString('utf8');
  if (!/^\uFEFF?\s*(<\?xml[^>]*>\s*)?(<!--[^]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(text)) return null;
  return /<script|<foreignObject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object/i.test(text)
    ? null
    : 'image/svg+xml';
}
