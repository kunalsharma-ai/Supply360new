import { plans, subscriptions, users, type Tx } from '@s360/db';
import { and, count, eq, sql } from 'drizzle-orm';
import { problem } from '../common/problem.js';
import { subscriptionsOn } from '../console/console.common.js';

/**
 * Refuses one more active person when the workspace's plan has no room. People who are in already are never touched,
 * also when the limit is lowered below their number. A workspace without a plan has no limit, and
 * nobody has one while the app is free.
 */
export async function roomForOneMore(tx: Tx, tenantId: string): Promise<void> {
  const [s] = await tx
    .select({ own: subscriptions.userLimit, plan: plans.userLimit })
    .from(subscriptions)
    .leftJoin(plans, eq(plans.id, subscriptions.planId))
    .where(and(eq(subscriptions.tenantId, tenantId), subscriptionsOn));
  const limit = s?.own ?? s?.plan ?? null;
  if (limit === null) return;
  // Two admins adding the last person at the same moment take turns.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`user-limit:${tenantId}`}, 0))`);
  const [n] = await tx.select({ n: count() }).from(users).where(eq(users.status, 'active'));
  if (n!.n >= limit)
    throw problem.conflict(
      'user_limit',
      `Your plan has room for ${limit} active ${limit === 1 ? 'person' : 'people'}. Disable someone, or ask the Samp360 DIY team for more.`,
    );
}
