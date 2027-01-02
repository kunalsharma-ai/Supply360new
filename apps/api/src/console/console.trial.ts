import { Inject, Injectable } from '@nestjs/common';
import {
  CLIENT_INVITATION,
  EMPTY_SUBSCRIPTION,
  Feature,
  FEATURES,
  LoginRequest,
  type FeatureKey,
  type Plan,
  type TrialSave,
  type TrialSaveResult,
  type TrialStart,
  type TrialStartResult,
  type TrialStatus,
} from '@s360/contracts';
import { consoleSettings, tenants, users, type Db } from '@s360/db';
import { eq, sql } from 'drizzle-orm';
import { createHash, randomInt } from 'node:crypto';
import { z } from 'zod';
import { problem } from '../common/problem.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { inDays, inOneTransaction, on, readSetting, record, today, type ConsoleContext } from './console.common.js';
import { OidcConnection } from '../oidc/oidc.settings.js';
import { ConsoleMail } from './console.mail.js';
import { ConsoleWorkspaces } from './console.workspaces.js';

const KEY = 'trial';
const DAYS = 14;
const MAX_PEOPLE = 100_000;
/** What differs from the plan, like a subscription, so that a change of the plan reaches later trials too. */
const Offer = z.object({
  planId: z.uuid().nullable(),
  days: z.number().int().min(1).max(365),
  userLimit: z.number().int().min(1).max(MAX_PEOPLE).nullable(),
  featuresOn: z.array(Feature),
  featuresOff: z.array(Feature),
});
type Offer = z.infer<typeof Offer>;

/**
 * Accounts for visitors of the Sampledge website: a workspace of their own. Free and without an end while subscriptions are
 * switched off, otherwise a trial of a plan.
 */
@Injectable()
export class ConsoleTrial {
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    private readonly work: ConsoleWorkspaces,
    private readonly mail: ConsoleMail,
    private readonly oidc: OidcConnection,
  ) {}
  private get db() {
    return on(this.maybe);
  }

  private async offer(plans: Plan[]): Promise<Offer> {
    const [r] = await this.db.select().from(consoleSettings).where(eq(consoleSettings.key, KEY));
    const saved = Offer.safeParse(r?.value);
    if (saved.success) return saved.data;
    // A suggestion until somebody saves. Nothing starts from it before trials are switched on in the Master Console.
    const { defaultPlanId } = await readSetting(this.db, 'subscriptions');
    const inUse = plans.filter((p) => p.status === 'active');
    const plan = inUse.find((p) => p.id === defaultPlanId) ?? inUse[0];
    return {
      planId: plan?.id ?? null,
      days: plan?.trialDays || DAYS,
      userLimit: null,
      featuresOn: [],
      featuresOff: [],
    };
  }

  private async subscribed() {
    return (await readSetting(this.db, 'subscriptions')).on;
  }

  async status(): Promise<TrialStatus> {
    // Free: whoever registers gets an account without an end, a plan or a limit.
    if (!(await this.subscribed()))
      return {
        version: 'free',
        blocked: await this.mailBlocked(),
        appliesTo: 'new',
        days: null,
        plan: null,
        plans: [],
        features: [],
        limits: [],
      };
    const all = await this.work.plans();
    const o = await this.offer(all);
    const plan = all.find((p) => p.id === o.planId);
    const features = (await this.work.features()).map((f) => ({
      key: f.key,
      label: f.name,
      group: null,
      included:
        f.on && !o.featuresOff.includes(f.key) && (!!plan?.features.includes(f.key) || o.featuresOn.includes(f.key)),
      // Switched off for everybody, so no trial can have it.
      fixed: !f.on,
    }));
    const limits: TrialStatus['limits'] = [
      {
        key: 'users',
        label: 'Active people',
        value: o.userLimit ?? plan?.userLimit ?? null,
        min: 1,
        max: MAX_PEOPLE,
        fixed: false,
      },
    ];
    const offer = { days: o.days, plan: plan?.id ?? null, features, limits };
    return {
      version: createHash('sha256').update(JSON.stringify(offer)).digest('base64url').slice(0, 22),
      blocked: await this.blocked(plan),
      appliesTo: 'new',
      ...offer,
      plans: all
        .filter((p) => p.status === 'active' || p.id === plan?.id)
        .map((p) => ({ value: p.id, label: p.status === 'active' ? p.name : `${p.name} (archived)` })),
    };
  }
  private async mailBlocked(): Promise<string | null> {
    const m = await this.mail.status();
    if (!m.configured) return 'Mail is not set up, so nobody would get the invitation.';
    if (!m.automatic.find((x) => x.key === CLIENT_INVITATION)?.enabled)
      return 'The invitation to new clients is switched off in the mail settings.';
    return null;
  }
  private async blocked(plan: Plan | undefined): Promise<string | null> {
    const mail = await this.mailBlocked();
    if (mail) return mail;
    if (!plan) return 'Make a plan first, under Plans. A trial runs on a plan.';
    return plan.status === 'active' ? null : 'The plan of the trial is archived. Choose another one.';
  }

  async save(a: ConsoleContext, { baseVersion, settings: s }: TrialSave): Promise<TrialSaveResult> {
    const result = await inOneTransaction(this.db, false, async (tx): Promise<Omit<TrialSaveResult, 'status'>> => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('console-trial', 0))`);
      if (!(await this.subscribed()))
        return { outcome: 'refused', message: 'Samp360 DIY is free: there is no trial while subscriptions are off.' };
      const now = await this.status();
      if (now.version !== baseVersion)
        return { outcome: 'conflict', message: 'Someone else has changed the free trial. Look at it again.' };
      const plans = await this.work.plans();
      const before = await this.offer(plans);
      const fields: Record<string, string> = {};
      const plan = plans.find((p) => p.id === s.plan);
      if (!plan) fields.plan = plans.length ? 'Choose a plan' : 'Make a plan first, under Plans';
      else if (plan.status !== 'active') fields.plan = 'That plan is archived. Choose another one.';

      const more = new Set<FeatureKey>(before.featuresOn);
      const less = new Set<FeatureKey>(before.featuresOff);
      for (const key of Object.keys(s.features))
        if (!now.features.some((f) => f.key === key)) fields[key] = 'Samp360 DIY has no such feature';
      for (const f of now.features) {
        // What is left out stays as it was shown, also under another plan: what the form showed is what counts.
        const wanted = s.features[f.key] ?? f.included;
        if (f.fixed) {
          if (wanted) fields[f.key] = 'Switched off for everybody, under Features';
          continue;
        }
        more.delete(f.key);
        less.delete(f.key);
        if (wanted !== plan?.features.includes(f.key)) (wanted ? more : less).add(f.key);
      }
      for (const key of Object.keys(s.limits)) if (key !== 'users') fields[key] = 'Samp360 DIY has no such limit';
      const shown = now.limits[0]!.value;
      const people = s.limits.users === undefined ? shown : s.limits.users;
      if (people === null && shown !== null && plan?.userLimit)
        fields.users = `The plan allows ${plan.userLimit}. Enter a number.`;
      else if (people !== null && !(Number.isInteger(people) && people >= 1 && people <= MAX_PEOPLE))
        fields.users = `Enter a whole number from 1 to ${MAX_PEOPLE}`;
      const userLimit = people === plan?.userLimit ? null : people;
      if (Object.keys(fields).length) return { outcome: 'refused', message: 'Some entries do not fit', fields };
      const value: Offer = { planId: plan!.id, days: s.days, userLimit, featuresOn: [...more], featuresOff: [...less] };
      const set = { value, updatedAt: new Date() };
      await tx
        .insert(consoleSettings)
        .values({ key: KEY, ...set })
        .onConflictDoUpdate({
          target: consoleSettings.key,
          set: { ...set, version: sql`${consoleSettings.version} + 1` },
        });
      const named = (o: Offer) => ({ ...o, plan: plans.find((p) => p.id === o.planId)?.name ?? null });
      await record(tx, a, {
        action: 'settings.changed',
        target: 'Free trial',
        before: named(before),
        after: named(value),
      });
      return { outcome: 'applied' };
    });
    return { ...result, status: await this.status() };
  }

  /** A workspace for a visitor who confirmed the address. Runs in the caller's transaction; a refusal undoes everything. */
  async start(a: ConsoleContext, b: TrialStart): Promise<TrialStartResult> {
    // One after the other: two requests for one person, or two companies of one name, would not see each other.
    await this.db.execute(sql`select pg_advisory_xact_lock(hashtextextended('trial-start', 0))`);
    const [known] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.email})`, b.email))
      .limit(1);
    if (known) return { outcome: 'exists', message: 'This address already has an account in Samp360 DIY' };
    if (b.identity) {
      if (!(await this.oidc.live()) || b.identity.issuer !== (await this.oidc.issuer()))
        throw problem.conflict('other_issuer', 'Samp360 DIY is not connected to this identity server');
      if (await this.oidc.suspended(b.identity))
        throw problem.conflict('suspended', 'This Sampledge account is suspended');
    }
    const s = (await this.subscribed()) ? await this.subscription(b) : null;
    const blocked = s ? s.blocked : await this.mailBlocked();
    if (blocked) throw problem.conflict('accounts_blocked', blocked);
    const made = await this.work.create(
      a,
      {
        name: b.company,
        slug: await this.freeSlug(b.company),
        // The Console asks for two letters at least; a visitor may have a shorter name.
        adminName: b.name.length < 2 ? b.email.slice(0, 120) : b.name,
        adminEmail: b.email,
        planId: s?.input.planId ?? null,
      },
      { source: b.source, subscription: s?.input, identity: b.identity },
    );
    // The trial includes the day itself.
    const endsAt = s ? `${s.input.trialEndsOn}T23:59:59Z` : null;
    return { outcome: 'started', client: { id: made.id, name: b.company }, endsAt };
  }

  private async subscription(b: TrialStart) {
    const plans = await this.work.plans();
    const o = await this.offer(plans);
    return {
      blocked: await this.blocked(plans.find((p) => p.id === o.planId)),
      input: {
        ...EMPTY_SUBSCRIPTION,
        planId: o.planId,
        startsOn: today(),
        trialEndsOn: inDays(o.days),
        userLimit: o.userLimit,
        featuresOn: o.featuresOn,
        featuresOff: o.featuresOff,
        note: [`Free trial from ${b.source}.`, b.phone && `Phone: ${b.phone}.`, b.country && `Country: ${b.country}.`]
          .filter(Boolean)
          .join(' '),
      },
    };
  }

  /** From the company's name. Letters without a plain form fall away; then it is "company" with a number. */
  private async freeSlug(company: string): Promise<string> {
    const plain = company
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 30)
      .replace(/^-+|-+$/g, '');
    const start = plain.length < 2 ? 'company' : plain;
    let slug = plain.length < 2 ? `${start}-${randomInt(1000, 10_000)}` : start;
    for (let n = 2; ; n++) {
      const [taken] = await this.db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug));
      if (!taken) return LoginRequest.shape.tenant.parse(slug);
      slug = `${start}-${n < 20 ? n : randomInt(1000, 10_000_000)}`;
    }
  }
}
