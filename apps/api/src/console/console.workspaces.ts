import { Inject, Injectable } from '@nestjs/common';
import {
  EMPTY_SUBSCRIPTION,
  FEATURES,
  featuresOffFor,
  runsOutOn,
  subscriptionState,
  SUBSCRIPTION_LABELS,
  type ConsoleAuditEvent,
  type ConsoleUser,
  type FeatureKey,
  type OneTimeLink,
  type Plan,
  type PlanInput,
  type SubscriptionImpact,
  type SubscriptionInput,
  type Person,
  type WorkspaceCreate,
  type WorkspaceCreated,
  type WorkspaceDetail,
  type WorkspaceSummary,
} from '@s360/contracts';
import {
  consoleAudit,
  passwordResets,
  plans,
  platformFeaturesOff,
  sessions,
  subscriptions,
  tenants,
  users,
  type Db,
  type Tx,
} from '@s360/db';
import { randomBytes } from 'node:crypto';
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { newToken } from '../accounts/links.js';
import { AuthService } from '../auth/auth.service.js';
import { problem } from '../common/problem.js';
import { CONSOLE_DB } from '../db/db.module.js';
import {
  inDays,
  isTaken,
  on,
  readSetting,
  record,
  subscriptionsOn,
  tellWorkspace,
  today,
  type ConsoleContext,
} from './console.common.js';
import { ConsoleMail, queueInvitation } from './console.mail.js';

const FIRST_LINK_HOURS = 72;
const LINK_HOURS = 1;
const mailMissing = () =>
  problem.conflict('mail_not_set_up', 'Mail is not set up. Enter a mail server in Settings first.');
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const featureName = (k: string) => FEATURES.find((f) => f.key === k)?.name ?? k;
type SubRow = typeof subscriptions.$inferSelect;
const toInput = (s: SubRow | undefined): SubscriptionInput =>
  s
    ? {
        planId: s.planId,
        startsOn: s.startsOn,
        trialEndsOn: s.trialEndsOn,
        endsOn: s.endsOn,
        cancelled: s.cancelled,
        userLimit: s.userLimit,
        featuresOn: s.featuresOn as FeatureKey[],
        featuresOff: s.featuresOff as FeatureKey[],
        note: s.note,
      }
    : EMPTY_SUBSCRIPTION;

/** Workspaces, their people, plans and features. Every change is written to the Console's log and the workspace's own. */
@Injectable()
export class ConsoleWorkspaces {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly mail: ConsoleMail,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  // ───────────────────────────── workspaces ─────────────────────────────

  async list(only?: string): Promise<WorkspaceSummary[]> {
    const people = this.db
      .select({
        tenantId: users.tenantId,
        active: sql<number>`count(*) filter (where ${users.status} = 'active')::int`.as('active'),
        last: sql<string | null>`max(${users.lastSignInAt})`.as('last'),
      })
      .from(users)
      .groupBy(users.tenantId)
      .as('people');
    const rows = await this.db
      .select({
        t: tenants,
        s: subscriptions,
        planName: plans.name,
        planLimit: plans.userLimit,
        active: people.active,
        last: people.last,
      })
      .from(tenants)
      .leftJoin(people, eq(people.tenantId, tenants.id))
      .leftJoin(subscriptions, and(eq(subscriptions.tenantId, tenants.id), subscriptionsOn))
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(only ? eq(tenants.id, only) : undefined)
      .orderBy(asc(sql`lower(${tenants.name})`), asc(tenants.id));
    const now = today();
    return rows.map(({ t, s, ...r }) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      planId: s?.planId ?? null,
      planName: r.planName,
      subscription: subscriptionState(s, now),
      runsOutOn: s?.planId ? runsOutOn(s) : null,
      activeUsers: r.active ?? 0,
      userLimit: s?.userLimit ?? r.planLimit ?? null,
      lastSignInAt: r.last ? new Date(r.last).toISOString() : null,
    }));
  }

  /** What is set for each workspace, without the ones that have nothing. */
  async subscriptions(only?: string) {
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(and(subscriptionsOn, only ? eq(subscriptions.tenantId, only) : undefined));
    return new Map(rows.map((s) => [s.tenantId, toInput(s)]));
  }

  private async platformOff(tx: Db | Tx) {
    return (await tx.select({ f: platformFeaturesOff.feature }).from(platformFeaturesOff)).map((r) => r.f);
  }

  async detail(id: string, seesPeople: boolean, seesHistory: boolean): Promise<WorkspaceDetail> {
    const [w] = await this.list(id);
    if (!w) throw problem.notFound('Workspace not found');
    const [s] = await this.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.tenantId, id), subscriptionsOn));
    const [p] = s?.planId ? await this.db.select().from(plans).where(eq(plans.id, s.planId)) : [];
    const settings = toInput(s);
    return {
      ...w,
      settings,
      featuresOff: featuresOffFor({
        planFeatures: p?.features ?? null,
        featuresOn: settings.featuresOn,
        featuresOff: settings.featuresOff,
        platformOff: await this.platformOff(this.db),
      }),
      users: seesPeople ? (await this.people({ workspaceId: id, limit: 500, offset: 0 })).items : [],
      history: seesHistory ? (await this.auditLog({ workspaceId: id, limit: 50 })).items : [],
    };
  }

  /** A workspace gets a plan only while plans count. */
  private async needsSubscriptions(tx: Db | Tx) {
    if (!(await readSetting(tx, 'subscriptions')).on)
      throw problem.conflict('subscriptions_off', 'Subscriptions are switched off: Samp360 DIY is free for everybody');
  }

  /**
   * `visitor`: somebody who registered by themselves, where, and what they start with instead of the plan as it is. Their
   * address is confirmed. With `identity` their Sampledge account opens the workspace, and there is no password.
   */
  async create(
    a: ConsoleContext,
    b: WorkspaceCreate,
    visitor?: { source: string; subscription?: SubscriptionInput; identity?: Person },
  ): Promise<WorkspaceCreated> {
    // Nobody knows this password: the person chooses their own with the link.
    const passwordHash = await AuthService.hashPassword(randomBytes(32).toString('base64'));
    const made = await this.db
      .transaction(async (tx) => {
        if (b.planId) await this.needsSubscriptions(tx);
        const plan = b.planId ? await this.plan(tx, b.planId) : null;
        // Written out, because this role may fill in only these columns.
        const t = await tx.execute<{ id: string }>(
          sql`insert into tenants (slug, name) values (${b.slug}, ${b.name}) returning id`,
        );
        const id = t.rows[0]!.id;
        const u = await tx.execute<{ id: string }>(
          sql`insert into users (tenant_id, email, name, roles, password_hash, own_password, email_confirmed_at) values (${id}, ${b.adminEmail}, ${b.adminName}, array['tenant_admin'], ${passwordHash}, false, ${visitor ? sql`now()` : null}) returning id`,
        );
        const who = visitor?.identity;
        if (who)
          await tx.execute(
            sql`insert into user_identities (tenant_id, user_id, issuer, sub) values (${id}, ${u.rows[0]!.id}, ${who.issuer}, ${who.sub})`,
          );
        if (plan)
          await tx.insert(subscriptions).values({
            tenantId: id,
            planId: plan.id,
            ...(visitor?.subscription ?? {
              startsOn: today(),
              trialEndsOn: plan.trialDays ? inDays(plan.trialDays) : null,
            }),
          });
        const link = await this.link(tx, id, u.rows[0]!.id, FIRST_LINK_HOURS);
        const invitation = await queueInvitation(tx, { workspaceId: id, userId: u.rows[0]!.id, to: b.adminEmail });
        await record(tx, a, {
          action: 'workspace.created',
          workspaceId: id,
          target: b.name,
          after: { slug: b.slug, name: b.name, admin: b.adminEmail, plan: plan?.name, source: visitor?.source },
        });
        await tellWorkspace(tx, a, id, {
          action: 'tenant.provisioned',
          targetType: 'tenant',
          targetId: id,
          details: { slug: b.slug, firstAdmin: b.adminEmail, via: visitor ? 'registration' : 'console' },
        });
        return { id, link, invitation };
      })
      .catch((e: unknown) => {
        if (isTaken(e)) throw problem.conflict('slug_taken', `Another workspace already signs in as "${b.slug}"`);
        throw e;
      });
    this.mail.wake();
    return made;
  }

  private async link(tx: Tx, tenantId: string, userId: string, hours: number) {
    const { token, hash } = newToken(tenantId);
    const expiresAt = new Date(Date.now() + hours * 3_600_000);
    await tx.insert(passwordResets).values({ tenantId, userId, tokenHash: hash, expiresAt });
    return { url: `${this.mail.baseUrl}/reset#${token}`, expiresAt: expiresAt.toISOString() };
  }
  private async workspace(tx: Tx, id: string) {
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, id)).for('update');
    if (!t) throw problem.notFound('Workspace not found');
    return t;
  }

  /** Who gets the invitation again. Refuses, with the reason, when it may not go. */
  private async toInvite(tx: Tx, id: string) {
    const t = await this.workspace(tx, id);
    const [u] = await tx
      .select({ id: users.id, email: users.email, last: users.lastSignInAt })
      .from(users)
      .where(and(eq(users.tenantId, id), eq(users.status, 'active'), sql`'tenant_admin' = any(${users.roles})`))
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(1);
    if (!u) throw problem.conflict('no_admin', 'This workspace has no active admin');
    if (u.last) throw problem.conflict('signed_in_already', `${u.email} has signed in already`);
    if (t.status !== 'active') throw problem.conflict('suspended', 'Reinstate the workspace first');
    return u;
  }

  /** The first admin who has not been in yet gets the invitation once more. */
  inviteAgain(a: ConsoleContext, id: string) {
    return this.db
      .transaction(async (tx) => {
        const u = await this.toInvite(tx, id);
        if (!(await this.mail.inviteAgain(tx, { workspaceId: id, userId: u.id, to: u.email }))) throw mailMissing();
        await record(tx, a, { action: 'workspace.invited_again', workspaceId: id, target: u.email });
        return { to: u.email };
      })
      .finally(() => this.mail.wake());
  }

  rename(a: ConsoleContext, id: string, name: string) {
    return this.db.transaction(async (tx) => {
      const t = await this.workspace(tx, id);
      if (t.name === name) return;
      await tx.update(tenants).set({ name }).where(eq(tenants.id, id));
      const change = { before: { name: t.name }, after: { name } };
      await record(tx, a, { action: 'workspace.renamed', workspaceId: id, target: name, ...change });
      await tellWorkspace(tx, a, id, { action: 'tenant.renamed', targetType: 'tenant', targetId: id, details: change });
    });
  }

  /** Suspended: nobody can sign in and nothing is sent or polled. Nothing is deleted. */
  setStatus(a: ConsoleContext, id: string, status: 'active' | 'suspended', reason: string) {
    return this.db.transaction(async (tx) => {
      const t = await this.workspace(tx, id);
      if (t.status === status) return;
      await tx.update(tenants).set({ status }).where(eq(tenants.id, id));
      const action = status === 'suspended' ? 'suspended' : 'reinstated';
      await record(tx, a, {
        action: `workspace.${action}`,
        workspaceId: id,
        target: t.name,
        reason,
        before: { status: t.status },
        after: { status },
      });
      await tellWorkspace(tx, a, id, { action: `tenant.${action}`, targetType: 'tenant', targetId: id, reason });
    });
  }

  // ───────────────────────────── subscription ─────────────────────────────

  private async effect(tx: Db | Tx, s: SubscriptionInput) {
    const [p] = s.planId ? await tx.select().from(plans).where(eq(plans.id, s.planId)) : [];
    if (s.planId && !p) throw problem.badRequest('plan_unknown', 'That plan does not exist');
    return {
      plan: p ?? null,
      limit: s.userLimit ?? p?.userLimit ?? null,
      state: subscriptionState(s, today()),
      off: featuresOffFor({
        planFeatures: p?.features ?? null,
        featuresOn: s.featuresOn,
        featuresOff: s.featuresOff,
        platformOff: await this.platformOff(tx),
      }),
    };
  }

  /** What a change would do. Reads only. */
  async impact(id: string, next: SubscriptionInput): Promise<SubscriptionImpact> {
    await this.needsSubscriptions(this.db);
    const [w] = await this.list(id);
    if (!w) throw problem.notFound('Workspace not found');
    const [s] = await this.db.select().from(subscriptions).where(eq(subscriptions.tenantId, id));
    const [a, b] = [await this.effect(this.db, toInput(s)), await this.effect(this.db, next)];
    const lines: SubscriptionImpact['lines'] = [];
    const say = (text: string, tone: 'info' | 'warning' = 'info') => lines.push({ text, tone });
    const names = (l: string[]) => l.map(featureName).join(', ');
    if (a.plan?.id !== b.plan?.id) say(`Plan: from ${a.plan?.name ?? 'no plan'} to ${b.plan?.name ?? 'no plan'}.`);
    if (a.state !== b.state) say(`Status: from ${SUBSCRIPTION_LABELS[a.state]} to ${SUBSCRIPTION_LABELS[b.state]}.`);
    const gone = b.off.filter((f) => !a.off.includes(f));
    const back = a.off.filter((f) => !b.off.includes(f));
    if (gone.length)
      say(
        `Everybody in the workspace loses: ${names(gone)}. What is saved there is kept and comes back with the feature.`,
        'warning',
      );
    if (back.length) say(`Everybody in the workspace gets: ${names(back)}.`);
    if (a.limit !== b.limit) say(`Active people: from ${a.limit ?? 'no limit'} to ${b.limit ?? 'no limit'}.`);
    if (b.limit !== null && w.activeUsers > b.limit)
      say(
        `${w.activeUsers} people are active now, more than ${b.limit}. All of them keep access; no one can be added until there is room.`,
        'warning',
      );
    if (b.state === 'expired' || b.state === 'cancelled')
      say('The workspace goes on working. Suspend it if it should stop.', 'warning');
    if (!lines.length) say('Nothing changes for the people in the workspace.');
    return { lines };
  }

  setSubscription(a: ConsoleContext, id: string, next: SubscriptionInput) {
    return this.db.transaction(async (tx) => {
      await this.needsSubscriptions(tx);
      const t = await this.workspace(tx, id);
      const [s] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, id));
      const before = toInput(s);
      const [was, is] = [await this.effect(tx, before), await this.effect(tx, next)];
      if (is.plan?.status === 'archived' && is.plan.id !== before.planId)
        throw problem.badRequest('plan_archived', 'That plan is archived. Choose another one.');
      const set = { ...next, updatedAt: new Date() };
      await tx
        .insert(subscriptions)
        .values({ tenantId: id, ...set })
        .onConflictDoUpdate({ target: subscriptions.tenantId, set });
      const named = (x: SubscriptionInput, e: typeof is) => ({ ...x, plan: e.plan?.name ?? null });
      await record(tx, a, {
        action: 'subscription.changed',
        workspaceId: id,
        target: t.name,
        before: named(before, was),
        after: named(next, is),
      });
      // The note is the Console's own, so the workspace does not get it.
      await tellWorkspace(tx, a, id, {
        action: 'subscription.changed',
        targetType: 'tenant',
        targetId: id,
        details: {
          plan: is.plan?.name ?? null,
          userLimit: is.limit,
          featuresOff: is.off,
          endsOn: runsOutOn(next),
        },
      });
    });
  }

  // ───────────────────────────── plans and features ─────────────────────────────

  private async plan(tx: Tx, id: string) {
    const [p] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
    if (!p) throw problem.badRequest('plan_unknown', 'That plan does not exist');
    if (p.status !== 'active') throw problem.badRequest('plan_archived', 'That plan is archived. Choose another one.');
    return p;
  }
  async plans(): Promise<Plan[]> {
    const rows = await this.db
      .select({ p: plans, n: count(subscriptions.id) })
      .from(plans)
      .leftJoin(subscriptions, eq(subscriptions.planId, plans.id))
      .groupBy(plans.id)
      .orderBy(asc(plans.status), asc(plans.position), asc(plans.monthlyPrice), asc(plans.name));
    return rows.map(({ p: { position: _, ...p }, n }) => ({
      ...p,
      status: p.status as Plan['status'],
      features: p.features as FeatureKey[],
      createdAt: p.createdAt.toISOString(),
      workspaces: n,
    }));
  }
  private nameTaken = (e: unknown): never => {
    if (isTaken(e)) throw problem.conflict('name_taken', 'Another plan has this name');
    throw e;
  };
  createPlan(a: ConsoleContext, b: PlanInput) {
    return this.db
      .transaction(async (tx) => {
        const [p] = await tx
          .insert(plans)
          .values({ ...b, position: sql`(select coalesce(max(position), 0) + 1 from plans)` })
          .returning({ id: plans.id });
        await record(tx, a, { action: 'plan.created', target: b.name, after: b });
        return { id: p!.id };
      })
      .catch(this.nameTaken);
  }
  updatePlan(a: ConsoleContext, id: string, b: PlanInput) {
    return this.db
      .transaction(async (tx) => {
        const [p] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
        if (!p) throw problem.notFound('Plan not found');
        await tx.update(plans).set(b).where(eq(plans.id, id));
        const { id: _, createdAt: __, status: ___, position: ____, ...before } = p;
        await record(tx, a, { action: 'plan.changed', target: b.name, before, after: b });
        return { id };
      })
      .catch(this.nameTaken);
  }
  setPlanStatus(a: ConsoleContext, id: string, status: 'active' | 'archived') {
    return this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(plans).where(eq(plans.id, id)).for('update');
      if (!p) throw problem.notFound('Plan not found');
      if (p.status === status) return;
      await tx.update(plans).set({ status }).where(eq(plans.id, id));
      await record(tx, a, {
        action: status === 'archived' ? 'plan.archived' : 'plan.reopened',
        target: p.name,
        before: { status: p.status },
        after: { status },
      });
    });
  }

  /** As the websites show them. Every plan has to be named, so that nobody orders a list that has just changed. */
  orderPlans(a: ConsoleContext, ids: string[]) {
    return this.db.transaction(async (tx) => {
      const all = await tx.select({ id: plans.id, name: plans.name }).from(plans).for('update');
      if (ids.length !== all.length || !all.every((p) => ids.includes(p.id)))
        throw problem.conflict('changed_meanwhile', 'The plans have changed. Look at them again.');
      for (const [i, id] of ids.entries())
        await tx
          .update(plans)
          .set({ position: i + 1 })
          .where(eq(plans.id, id));
      await record(tx, a, {
        action: 'plan.order_changed',
        target: 'Plans',
        after: { order: ids.map((id) => all.find((p) => p.id === id)!.name) },
      });
    });
  }

  /** Every feature, whether it is on at all, and how many workspaces can use it right now. */
  async features() {
    const off = await this.platformOff(this.db);
    const rows = await this.db
      .select({ planFeatures: plans.features, on: subscriptions.featuresOn, off: subscriptions.featuresOff })
      .from(tenants)
      .leftJoin(subscriptions, and(eq(subscriptions.tenantId, tenants.id), subscriptionsOn))
      .leftJoin(plans, eq(plans.id, subscriptions.planId));
    const without = rows.map((r) =>
      featuresOffFor({
        planFeatures: r.planFeatures,
        featuresOn: r.on ?? [],
        featuresOff: r.off ?? [],
        platformOff: off,
      }),
    );
    const all = await this.plans();
    return FEATURES.map((f) => ({
      key: f.key,
      name: f.name,
      about: f.about,
      on: !off.includes(f.key),
      plans: all.filter((p) => p.status === 'active' && p.features.includes(f.key)).map((p) => p.name),
      workspaces: without.filter((w) => !w.includes(f.key)).length,
      allWorkspaces: rows.length,
    }));
  }
  setFeature(a: ConsoleContext, feature: FeatureKey, isOn: boolean) {
    return this.db.transaction(async (tx) => {
      const changed = isOn
        ? await tx.delete(platformFeaturesOff).where(eq(platformFeaturesOff.feature, feature)).returning()
        : await tx.insert(platformFeaturesOff).values({ feature }).onConflictDoNothing().returning();
      if (!changed.length) return;
      await record(tx, a, {
        action: isOn ? 'feature.switched_on' : 'feature.switched_off',
        target: featureName(feature),
        before: { on: !isOn },
        after: { on: isOn },
      });
    });
  }

  // ───────────────────────────── people ─────────────────────────────

  async people(q: { q?: string; id?: string; workspaceId?: string; limit: number; offset: number }) {
    const where = and(
      q.id ? eq(users.id, q.id) : undefined,
      q.workspaceId ? eq(users.tenantId, q.workspaceId) : undefined,
      q.q ? or(ilike(users.name, like(q.q)), ilike(users.email, like(q.q)), ilike(tenants.name, like(q.q))) : undefined,
    );
    const [n] = await this.db
      .select({ n: count() })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(where);
    const rows = await this.db
      .select({
        id: users.id,
        workspaceId: users.tenantId,
        workspace: tenants.name,
        email: users.email,
        name: users.name,
        roles: users.roles,
        status: users.status,
        mfaEnabled: users.mfaEnabled,
        lastSignInAt: users.lastSignInAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(where)
      .orderBy(asc(sql`lower(${users.name})`), asc(users.id))
      .limit(q.limit)
      .offset(q.offset);
    const items: ConsoleUser[] = rows.map((r) => ({
      ...r,
      lastSignInAt: r.lastSignInAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
    return { items, total: n!.n };
  }

  private async person(tx: Tx, id: string) {
    const [u] = await tx
      .select({ id: users.id, tenantId: users.tenantId, email: users.email, name: users.name, status: users.status })
      .from(users)
      .where(eq(users.id, id))
      .for('update');
    if (!u) throw problem.notFound('Person not found');
    return u;
  }

  setUserStatus(a: ConsoleContext, id: string, status: 'active' | 'disabled', reason: string) {
    return this.db.transaction(async (tx) => {
      const u = await this.person(tx, id);
      if (u.status === status) return;
      await tx.update(users).set({ status, failedSignIns: 0, lockedUntil: null }).where(eq(users.id, id));
      if (status === 'disabled')
        await tx
          .update(sessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      const action = status === 'disabled' ? 'user.disabled' : 'user.enabled';
      await record(tx, a, {
        action,
        workspaceId: u.tenantId,
        target: u.email,
        reason,
        before: { status: u.status },
        after: { status },
      });
      await tellWorkspace(tx, a, u.tenantId, { action, targetType: 'user', targetId: id, reason });
    });
  }

  /** The person's authenticator still protects the account. */
  async passwordLink(a: ConsoleContext, id: string): Promise<OneTimeLink> {
    const r = await this.db.transaction(async (tx) => {
      const u = await this.person(tx, id);
      if (u.status !== 'active') throw problem.badRequest('user_disabled', 'Enable the account first');
      const link = await this.link(tx, u.tenantId, id, LINK_HOURS);
      await record(tx, a, { action: 'user.password_link_created', workspaceId: u.tenantId, target: u.email });
      await tellWorkspace(tx, a, u.tenantId, {
        action: 'user.password_link_created',
        targetType: 'user',
        targetId: id,
      });
      return { link, email: u.email };
    });
    const mailed = await this.mail.sendLink(
      r.email,
      'Choose a new password',
      'The Samp360 DIY team made this link for you. It works once, for 60 minutes.',
      { href: r.link.url, label: 'Choose a new password' },
    );
    return { ...r.link, mailed };
  }

  // ───────────────────────────── the Console's log ─────────────────────────────

  async auditLog(q: { q?: string; id?: string; workspaceId?: string; cursor?: string; limit: number }) {
    const [at, id] = (q.cursor ?? '').split('|');
    if (q.cursor && !(at && id && !Number.isNaN(Date.parse(at)) && /^[0-9a-f-]{36}$/.test(id)))
      throw problem.badRequest('bad_page', 'Unknown page');
    const rows = await this.db
      .select({
        e: consoleAudit,
        workspace: tenants.name,
        // The cursor keeps the microseconds, which a JavaScript date would cut off.
        exact: sql<string>`to_char(${consoleAudit.at} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(consoleAudit)
      .leftJoin(tenants, eq(tenants.id, consoleAudit.workspaceId))
      .where(
        and(
          q.id ? eq(consoleAudit.id, q.id) : undefined,
          q.workspaceId ? eq(consoleAudit.workspaceId, q.workspaceId) : undefined,
          q.cursor ? sql`(${consoleAudit.at}, ${consoleAudit.id}) < (${at}::timestamptz, ${id}::uuid)` : undefined,
          q.q
            ? or(
                ilike(consoleAudit.actor, like(q.q)),
                ilike(consoleAudit.action, like(q.q.replace(/ /g, '_'))),
                ilike(consoleAudit.target, like(q.q)),
                ilike(tenants.name, like(q.q)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(consoleAudit.at), desc(consoleAudit.id))
      .limit(q.limit + 1);
    const last = rows.length > q.limit ? rows[q.limit - 1]! : null;
    const items: ConsoleAuditEvent[] = rows.slice(0, q.limit).map(({ e, workspace }) => ({
      id: e.id,
      at: e.at.toISOString(),
      actor: e.actor,
      action: e.action,
      workspaceId: e.workspaceId,
      workspace,
      target: e.target,
      reason: e.reason,
      before: e.before,
      after: e.after,
      ip: e.ip,
    }));
    return { items, next: last ? `${last.exact}|${last.e.id}` : null };
  }
}
