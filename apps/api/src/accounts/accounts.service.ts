import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  canGrant,
  permissionsFor,
  type AccessDecision,
  type AccessRequest,
  type ForgotPassword,
  type Permission,
  type ResetPassword,
  type Role,
  type SignupRequest,
} from '@s360/contracts';
import {
  accessRequests,
  notifications,
  passwordResets,
  sessions,
  settings,
  tenants,
  users,
  withTenant,
  type Db,
  type Tx,
} from '@s360/db';
import { and, count, desc, eq, gt, isNull } from 'drizzle-orm';
import { AlertsService } from '../alerts/alerts.service.js';
import { mailFrame } from '../alerts/mail-frame.js';
import type { Mail } from '../alerts/transport.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { RequestContext } from '../common/context.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { DB } from '../db/db.module.js';
import { roomForOneMore } from '../users/user-limit.js';

/** Open requests one workspace keeps, so the public page cannot fill the database. */
const MAX_PENDING = 200;
const MAX_LINKS_PER_HOUR = 3;
const MAIL_LINK_MINUTES = 30;
const ADMIN_LINK_MINUTES = 60;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A token that also says which workspace it belongs to, because row-level security needs to know before looking. */
export const newToken = (tenantId: string) => {
  const token = `${Buffer.from(tenantId.replaceAll('-', ''), 'hex').toString('base64url')}.${randomBytes(32).toString('base64url')}`;
  return { token, hash: sha(token) };
};
const tenantOf = (token: string) => {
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

/** Everybody in the workspace whose roles include a permission gets a personal notification. */
export async function notifyHolders(
  tx: Tx,
  tenantId: string,
  permission: Permission,
  n: { kind: string; title: string; body: string; link: string },
) {
  const all = await tx.select({ id: users.id, roles: users.roles }).from(users).where(eq(users.status, 'active'));
  const to = all.filter((u) => permissionsFor(u.roles as Role[]).includes(permission));
  if (to.length)
    await tx.insert(notifications).values(to.map((u) => ({ tenantId, userId: u.id, severity: 'info', ...n })));
}

/**
 * Accounts from the sign-up page and one-time password links. The public routes answer the same whatever they find,
 * so they never tell whether a workspace or an account exists; mail goes out after the answer.
 */
@Injectable()
export class AccountsService {
  private readonly log = new Logger('Accounts');
  private readonly baseUrl: string;
  /** Mails still on their way. Tests wait for them. */
  readonly outbox = new Set<Promise<unknown>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) env: Env,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
  ) {
    this.baseUrl = env.WEB_ORIGIN.replace(/\/+$/, '');
  }

  private later(work: Promise<unknown>) {
    const p = work.catch((e: Error) => this.log.error(`mail: ${e.message}`)).finally(() => this.outbox.delete(p));
    this.outbox.add(p);
  }

  private mail(subject: string, text: string, link?: { href: string; label: string }): Mail {
    return accountMail(this.baseUrl, subject, text, link);
  }

  private async tenantBySlug(slug: string) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
    return t?.status === 'active' ? t : null;
  }

  // ───────────────────────────── asking for an account ─────────────────────────────

  async signup(b: SignupRequest, correlationId: string): Promise<void> {
    // Hashed first in every case, so the time taken says nothing either.
    const passwordHash = await AuthService.hashPassword(b.password);
    const tenant = await this.tenantBySlug(b.tenant);
    if (!tenant) return;
    const canMail = await this.alerts.canMail(tenant.id);
    const { token, hash } = newToken(tenant.id);
    const created = await withTenant(this.db, tenant.id, async (tx) => {
      const actor = { tenantId: tenant.id, userId: null, email: b.email, correlationId };
      const [cfg] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, 'tenant'))
        .limit(1);
      if ((cfg?.value as { signups?: boolean } | undefined)?.signups === false) return false;
      const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, b.email)).limit(1);
      if (user) {
        await this.audit.write(tx, actor, {
          action: 'access.request_ignored',
          targetType: 'user',
          targetId: user.id,
          details: { reason: 'has_account' },
        });
        return false;
      }
      const [open] = await tx.select({ n: count() }).from(accessRequests).where(eq(accessRequests.status, 'pending'));
      if ((open?.n ?? 0) >= MAX_PENDING) return false;
      // A second request for the same address changes nothing: it must not swap the password of the first.
      const [row] = await tx
        .insert(accessRequests)
        .values({
          tenantId: tenant.id,
          email: b.email,
          name: b.name,
          phone: b.phone ?? null,
          designation: b.designation ?? null,
          country: b.country ?? null,
          note: b.note ?? null,
          passwordHash,
          verifyHash: canMail ? hash : null,
        })
        .onConflictDoNothing()
        .returning({ id: accessRequests.id });
      if (!row) return false;
      await notifyHolders(tx, tenant.id, 'users.manage', {
        kind: 'access.requested',
        title: `${b.name} asks for an account`,
        body: `${b.email}. Nobody gets in until you approve it and choose the roles.`,
        link: '/users?tab=requests',
      });
      await this.audit.write(tx, actor, { action: 'access.requested', targetType: 'access_request', targetId: row.id });
      return true;
    });
    if (created && canMail)
      this.later(
        this.alerts.mailTo(
          tenant.id,
          b.email,
          this.mail(
            'Confirm your e-mail address',
            'Someone asked for a Samp360 DIY account with this address. If it was you, confirm it. An admin then looks at your request. If it was not you, ignore this mail.',
            {
              href: `${this.baseUrl}/verify#${token}`,
              label: 'Confirm my address',
            },
          ),
        ),
      );
  }

  async verify(token: string): Promise<void> {
    const tid = tenantOf(token);
    const ok =
      tid &&
      (await withTenant(this.db, tid, async (tx) => {
        const r = await tx
          .update(accessRequests)
          .set({ emailVerifiedAt: new Date(), verifyHash: null })
          .where(and(eq(accessRequests.verifyHash, sha(token)), eq(accessRequests.status, 'pending')))
          .returning({ id: accessRequests.id });
        return r.length > 0;
      }));
    if (!ok) throw problem.badRequest('link_invalid', 'This link has been used already or is no longer valid.');
  }

  list(ctx: RequestContext): Promise<{ items: AccessRequest[] }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx.select().from(accessRequests).orderBy(desc(accessRequests.createdAt)).limit(200);
      const order = { pending: 0 } as Record<string, number>;
      return {
        items: rows
          .sort((a, b) => (order[a.status] ?? 1) - (order[b.status] ?? 1))
          .map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            phone: r.phone,
            designation: r.designation,
            country: r.country,
            note: r.note,
            status: r.status as AccessRequest['status'],
            emailVerified: !!r.emailVerifiedAt,
            createdAt: r.createdAt.toISOString(),
            decidedAt: r.decidedAt?.toISOString() ?? null,
            reason: r.reason,
          })),
      };
    });
  }

  async decide(ctx: RequestContext, id: string, d: AccessDecision) {
    if (d.decision === 'approve') {
      const bad = d.roles.filter((r) => !canGrant(ctx.permissions, r));
      if (bad.length) throw problem.forbidden('role_not_grantable', `You cannot grant ${bad.join(', ')}`);
    }
    const email = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const [r] = await tx.select().from(accessRequests).where(eq(accessRequests.id, id)).for('update').limit(1);
      if (!r) throw problem.notFound('Request not found');
      if (r.status !== 'pending' || !r.passwordHash)
        throw problem.conflict('already_decided', 'Someone has already decided this request');
      let userId: string | null = null;
      if (d.decision === 'approve') {
        const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, r.email)).limit(1);
        if (taken) throw problem.conflict('email_taken', 'Someone in this workspace already uses that e-mail');
        await roomForOneMore(tx, ctx.tenantId);
        const [u] = await tx
          .insert(users)
          .values({
            tenantId: ctx.tenantId,
            email: r.email,
            name: r.name,
            roles: d.roles,
            passwordHash: r.passwordHash,
          })
          .returning({ id: users.id });
        userId = u!.id;
      }
      await tx
        .update(accessRequests)
        .set({
          status: d.decision === 'approve' ? 'approved' : 'declined',
          reason: d.decision === 'decline' ? d.reason : null,
          passwordHash: null,
          verifyHash: null,
          decidedBy: ctx.userId,
          decidedAt: new Date(),
        })
        .where(eq(accessRequests.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: d.decision === 'approve' ? 'access.approved' : 'access.declined',
        targetType: userId ? 'user' : 'access_request',
        targetId: userId ?? id,
        reason: d.decision === 'decline' ? d.reason : null,
        details: {
          email: r.email,
          ...(d.decision === 'approve' ? { roles: d.roles, emailVerified: !!r.emailVerifiedAt } : {}),
        },
      });
      return r.email;
    });
    if (await this.alerts.canMail(ctx.tenantId))
      this.later(
        this.alerts.mailTo(
          ctx.tenantId,
          email,
          d.decision === 'approve'
            ? this.mail(
                'Your account is ready',
                `An admin approved your account in the workspace ${ctx.tenantSlug}. Sign in with the password you chose.`,
                { href: `${this.baseUrl}/login`, label: 'Sign in' },
              )
            : this.mail(
                'Your account request',
                'An admin looked at your request for a Samp360 DIY account and did not approve it. Ask them if you think this is a mistake.',
              ),
        ),
      );
    return { ok: true };
  }

  // ───────────────────────────── a new password ─────────────────────────────

  private async link(tx: Tx, tenantId: string, userId: string, minutes: number, createdBy: string | null) {
    const { token, hash } = newToken(tenantId);
    const expiresAt = new Date(Date.now() + minutes * 60_000);
    await tx.insert(passwordResets).values({ tenantId, userId, tokenHash: hash, expiresAt, createdBy });
    // After the #, so it never reaches a server log or another site.
    return { url: `${this.baseUrl}/reset#${token}`, expiresAt };
  }

  async forgot(b: ForgotPassword, correlationId: string): Promise<void> {
    const tenant = await this.tenantBySlug(b.tenant);
    if (!tenant) return;
    // Everything else happens after the answer, so its time does not tell whether the account exists.
    this.later(this.forgotWork(tenant.id, b.email, correlationId));
  }

  private async forgotWork(tenantId: string, email: string, correlationId: string) {
    const canMail = await this.alerts.canMail(tenantId);
    const url = await withTenant(this.db, tenantId, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.email, email)).for('update').limit(1);
      if (!u || u.status !== 'active') return null;
      const hourAgo = new Date(Date.now() - 3_600_000);
      const actor = { tenantId, userId: u.id, email: u.email, correlationId };
      if (canMail) {
        const recent = await tx
          .select({ id: passwordResets.id })
          .from(passwordResets)
          .where(
            and(
              eq(passwordResets.userId, u.id),
              gt(passwordResets.createdAt, hourAgo),
              isNull(passwordResets.createdBy),
            ),
          );
        if (recent.length >= MAX_LINKS_PER_HOUR) return null;
        await this.audit.write(tx, actor, {
          action: 'auth.password_link_requested',
          targetType: 'user',
          targetId: u.id,
          details: { via: 'email' },
        });
        return (await this.link(tx, tenantId, u.id, MAIL_LINK_MINUTES, null)).url;
      }
      // No mail set up: an admin makes the link and hands it over. One reminder an hour is enough.
      const title = `${u.name} needs a new password`;
      const [told] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.kind, 'access.password'),
            eq(notifications.title, title),
            gt(notifications.createdAt, hourAgo),
          ),
        )
        .limit(1);
      if (told) return null;
      await notifyHolders(tx, tenantId, 'users.manage', {
        kind: 'access.password',
        title,
        body: `${u.email} pressed "Forgot password". Check with the person, then make a link under People and roles.`,
        link: '/users',
      });
      await this.audit.write(tx, actor, {
        action: 'auth.password_link_requested',
        targetType: 'user',
        targetId: u.id,
        details: { via: 'admin' },
      });
      return null;
    });
    if (url)
      await this.alerts.mailTo(
        tenantId,
        email,
        this.mail(
          'Choose a new password',
          `Someone asked for a new Samp360 DIY password for this address. The link works once, for ${MAIL_LINK_MINUTES} minutes. If it was not you, ignore this mail: nothing has changed.`,
          {
            href: url,
            label: 'Choose a new password',
          },
        ),
      );
  }

  /** An admin makes the link and hands it over. The person's authenticator app still protects the account. */
  resetLink(ctx: RequestContext, userId: string) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!u) throw problem.notFound('User not found');
      if (!(u.roles as Role[]).every((r) => canGrant(ctx.permissions, r)))
        throw problem.forbidden('role_not_grantable', 'You cannot make a link for someone with more rights than you');
      if (u.status !== 'active') throw problem.badRequest('user_disabled', 'Enable the account first');
      const l = await this.link(tx, ctx.tenantId, u.id, ADMIN_LINK_MINUTES, ctx.userId);
      await this.audit.write(tx, actorOf(ctx), {
        action: 'user.password_link_created',
        targetType: 'user',
        targetId: u.id,
      });
      return { url: l.url, expiresAt: l.expiresAt.toISOString() };
    });
  }

  async reset(b: ResetPassword, correlationId: string): Promise<void> {
    const passwordHash = await AuthService.hashPassword(b.password);
    const tid = tenantOf(b.token);
    const done =
      tid &&
      (await withTenant(this.db, tid, async (tx) => {
        const [r] = await tx
          .update(passwordResets)
          .set({ usedAt: new Date() })
          .where(
            and(
              eq(passwordResets.tokenHash, sha(b.token)),
              isNull(passwordResets.usedAt),
              gt(passwordResets.expiresAt, new Date()),
            ),
          )
          .returning();
        if (!r) return false;
        const [u] = await tx
          .update(users)
          .set({ passwordHash, failedSignIns: 0, lockedUntil: null })
          .where(and(eq(users.id, r.userId), eq(users.status, 'active')))
          .returning({ id: users.id, email: users.email });
        if (!u) return false;
        const now = new Date();
        await tx
          .update(passwordResets)
          .set({ usedAt: now })
          .where(and(eq(passwordResets.userId, u.id), isNull(passwordResets.usedAt)));
        await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
        await this.audit.write(
          tx,
          { tenantId: tid, userId: u.id, email: u.email, correlationId },
          { action: 'user.password_reset', targetType: 'user', targetId: u.id, details: { via: 'link' } },
        );
        return true;
      }));
    if (!done)
      throw problem.badRequest('link_invalid', 'This link has been used already or has run out. Ask for a new one.');
  }
}
