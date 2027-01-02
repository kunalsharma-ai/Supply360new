import { createHash, randomBytes } from 'node:crypto';
import { mailFrame } from '../alerts/mail-frame.js';
import type { Mail } from '../alerts/transport.js';

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A token that also says which workspace it belongs to, because row-level security needs to know before looking. */
export const newToken = (tenantId: string) => {
  const token = `${Buffer.from(tenantId.replaceAll('-', ''), 'hex').toString('base64url')}.${randomBytes(32).toString('base64url')}`;
  return { token, hash: sha(token) };
};
/** The workspace a token belongs to, or null for one that is none of ours. */
export const tenantOf = (token: string) => {
  const hex = Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('hex');
  return hex.length === 32 ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : null;
};

/** A mail about an account, with one button. */
export const accountMail = (
  baseUrl: string,
  subject: string,
  text: string,
  link?: { href: string; label: string },
): Mail => ({
  subject: `[Samp360 DIY] ${subject}`,
  text: `${text}${link ? `\n\n${link.label}: ${link.href}` : ''}`,
  html: mailFrame(
    baseUrl,
    `<p>${esc(text)}</p>` +
      (link
        ? `<p><a href="${esc(link.href)}" style="background:#1d4ed8;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">${esc(link.label)}</a></p>`
        : ''),
  ),
});
