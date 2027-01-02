import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURES,
  PlanInput,
  publicPlans,
  type Plan,
  type PlanEdit,
  type PlansChange,
  type PlansSave,
  type PlansSaveResult,
  type PlansStatus,
  type PublicPlans,
} from '@s360/contracts';
import type { Db } from '@s360/db';
import { sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ProblemException } from '../common/problem.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { ConsoleAdminService } from './console.admin.js';
import { inOneTransaction, on, readSetting, type ConsoleContext } from './console.common.js';
import { ConsoleWorkspaces } from './console.workspaces.js';

const KEEP_MS = 30_000;
/** Where a mistake in the plan belongs in the form of the Master Console. */
const PART: Partial<Record<keyof PlanInput, string>> = {
  description: 'text',
  monthlyPrice: 'prices',
  yearlyPrice: 'prices',
  currency: 'prices',
  userLimit: 'limits.users',
};
class Refused extends Error {
  constructor(
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * The plans as the Master Samp Console changes them and as the websites show them (its docs/plans-contract.md). These are
 * the same plans, and every change goes through the same services, as on the Console's own page.
 */
@Injectable()
export class ConsoleCatalogue {
  private kept: { until: number; plans: PublicPlans } | null = null;
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly work: ConsoleWorkspaces,
    private readonly admin: ConsoleAdminService,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  async status(): Promise<PlansStatus> {
    const all = await this.work.plans();
    const { on: subscribed } = await readSetting(this.db, 'subscriptions');
    const plans = all.map((p) => ({
      id: p.id,
      name: p.name,
      text: p.description,
      prices: [
        ...(p.monthlyPrice === null ? [] : [{ currency: p.currency, every: 'month' as const, amount: p.monthlyPrice }]),
        ...(p.yearlyPrice === null ? [] : [{ currency: p.currency, every: 'year' as const, amount: p.yearlyPrice }]),
      ],
      priceText: p.priceText || (p.monthlyPrice === null && p.yearlyPrice === null ? 'On request' : ''),
      features: p.features,
      limits: { users: p.userLimit },
      points: p.points,
      public: p.public,
      active: p.status === 'active',
      highlighted: p.highlighted,
      subscribers: p.workspaces,
      locked: null,
    }));
    const version = createHash('sha256')
      .update(JSON.stringify([subscribed, plans.map(({ subscribers: _, ...p }) => p)]))
      .digest('base64url')
      .slice(0, 22);
    return {
      version,
      parts: [
        'name',
        'text',
        'prices',
        'priceText',
        'features',
        'limits',
        'points',
        'public',
        'active',
        'highlighted',
        'order',
      ],
      canAdd: true,
      subscriptions: { on: subscribed, canSwitch: true },
      // Nothing is charged here, and workspaces look at their plan each time.
      priceAppliesTo: 'all',
      contentsApplyTo: 'all',
      pricing: { per: '', currencies: [], periods: ['month', 'year'], single: false, yearlyByMonth: false },
      features: FEATURES.map((f) => ({ key: f.key, label: f.name, text: f.about, group: null, always: false })),
      limits: [{ key: 'users', label: 'Active people', unit: '', min: 1, max: 100_000, unlimited: true }],
      plans,
    };
  }

  /** For every visitor of the website. Nothing while subscriptions are off, and never a feature that is off for everybody. */
  async forWebsite(): Promise<PublicPlans> {
    if (this.kept && this.kept.until > Date.now()) return this.kept.plans;
    const none = { subscriptions: false, per: '', currencies: [], yearlyByMonth: false, plans: [] };
    let plans: PublicPlans = none;
    if (this.maybe) {
      const s = await this.status();
      const off = new Set<string>((await this.work.features()).filter((f) => !f.on).map((f) => f.key));
      if (s.subscriptions.on) plans = publicPlans({ ...s, features: s.features.filter((f) => !off.has(f.key)) });
    }
    this.kept = { until: Date.now() + KEEP_MS, plans };
    return plans;
  }

  async save(a: ConsoleContext, { baseVersion, change }: PlansSave): Promise<PlansSaveResult> {
    let answer: Omit<PlansSaveResult, 'status'> = { outcome: 'applied' };
    try {
      await inOneTransaction(this.db, false, async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('console-plans', 0))`);
        if ((await this.status()).version !== baseVersion)
          answer = { outcome: 'conflict', message: 'Someone else has changed the plans. Look at them again.' };
        else await this.carryOut(a, change);
      });
    } catch (e) {
      if (e instanceof Refused) answer = { outcome: 'refused', message: e.message, fields: e.fields };
      else if (e instanceof ProblemException && e.getStatus() < 500) {
        const message = (e.getResponse() as { detail: string }).detail;
        answer = { outcome: 'refused', message, ...(e.code === 'name_taken' ? { fields: { name: message } } : {}) };
      } else throw e;
    }
    this.kept = null;
    return { ...answer, status: await this.status() };
  }

  private async carryOut(a: ConsoleContext, c: PlansChange) {
    if (c.kind === 'subscriptions') {
      const now = await readSetting(this.db, 'subscriptions');
      if (now.on !== c.on) await this.admin.saveSettings(a, 'subscriptions', { ...now, on: c.on });
      return;
    }
    if (c.kind === 'order') return this.work.orderPlans(a, c.ids);
    const before = c.kind === 'change' ? (await this.work.plans()).find((p) => p.id === c.id) : undefined;
    if (c.kind === 'change' && !before) throw new Refused('This plan does not exist');
    const next = this.merged(before, c.plan);
    const id = before ? before.id : (await this.work.createPlan(a, next)).id;
    if (before && !this.same(before, next)) await this.work.updatePlan(a, id, next);
    if (c.plan.active !== undefined) await this.work.setPlanStatus(a, id, c.plan.active ? 'active' : 'archived');
  }
  private same = (before: Plan, next: PlanInput) =>
    (Object.keys(next) as (keyof PlanInput)[]).every((k) => JSON.stringify(before[k]) === JSON.stringify(next[k]));

  /** Only what was sent changes. */
  private merged(now: Plan | undefined, e: PlanEdit): PlanInput {
    const wrong: Record<string, string> = {};
    const currencies = [...new Set(e.prices?.map((p) => p.currency))];
    if (currencies.length > 1) wrong.prices = 'A plan of Samp360 DIY has its prices in one currency';
    if (e.prices?.some((p) => p.every === 'quarter')) wrong.prices = 'Use a price for a month or for a year';
    for (const k of Object.keys(e.limits ?? {}))
      if (k !== 'users') wrong[`limits.${k}`] = 'Samp360 DIY has no such limit';
    for (const k of e.features ?? [])
      if (!FEATURES.some((f) => f.key === k)) wrong[`features.${k}`] = 'Samp360 DIY has no such feature';
    const amount = (every: string, was: number | null) =>
      e.prices ? (e.prices.find((p) => p.every === every)?.amount ?? null) : was;
    const r = PlanInput.safeParse({
      name: e.name ?? now?.name,
      description: e.text ?? now?.description ?? '',
      currency: currencies[0] ?? now?.currency ?? 'INR',
      monthlyPrice: amount('month', now?.monthlyPrice ?? null),
      yearlyPrice: amount('year', now?.yearlyPrice ?? null),
      // "On request" is what the status says for a plan without a price, so it is no text of its own.
      priceText: e.priceText === undefined ? (now?.priceText ?? '') : e.priceText === 'On request' ? '' : e.priceText,
      trialDays: now?.trialDays ?? 0,
      userLimit: e.limits?.users === undefined ? (now?.userLimit ?? null) : e.limits.users,
      features: Object.keys(wrong).length ? [] : (e.features ?? now?.features ?? []),
      points: e.points ?? now?.points ?? [],
      public: e.public ?? now?.public ?? false,
      highlighted: e.highlighted ?? now?.highlighted ?? false,
    } satisfies Record<keyof PlanInput, unknown>);
    if (!r.success)
      for (const i of r.error.issues) {
        const k = i.path[0] as keyof PlanInput;
        wrong[PART[k] ?? k] ??= i.message;
      }
    if (!r.success || Object.keys(wrong).length) throw new Refused('Some entries do not fit', wrong);
    return r.data;
  }
}
/** Names the part for an entry that does not even have the right shape. */
export const planFields = (e: z.ZodError) =>
  Object.fromEntries(
    e.issues
      .filter((i) => i.path[0] === 'change' && i.path[1] === 'plan' && i.path[2])
      .map((i) => [
        ['features', 'limits'].includes(String(i.path[2])) && typeof i.path[3] === 'string'
          ? `${String(i.path[2])}.${i.path[3]}`
          : String(i.path[2]),
        i.message,
      ]),
  );
