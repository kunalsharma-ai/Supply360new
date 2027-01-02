import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomBytes } from 'node:crypto';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import {
  ConsoleSettings,
  DEFAULT_CONSOLE_SETTINGS,
  type ConsoleMe,
  type ConsolePermission,
  type ConsoleSettingsKey,
} from '@s360/contracts';
import { auditLogs, consoleAudit, consoleSettings, type Db, type Tx } from '@s360/db';
import { eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { problem } from '../common/problem.js';

/** A Console admin at work. It has no tenant: that is the difference to RequestContext. */
export interface ConsoleContext extends Omit<ConsoleMe, 'subscriptions'> {
  sessionId: string;
  ip: string | null;
  correlationId: string;
  /** Set when the change comes through the Master Samp Console: then there is no account of ours behind it. */
  master?: boolean;
}
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      consoleCtx?: ConsoleContext;
    }
  }
}
export const CONSOLE_PERMISSION = 'console_permission';
/** A list means any one of them is enough. */
export const ConsoleCan = (...p: ConsolePermission[]) => SetMetadata(CONSOLE_PERMISSION, p);
export const CONSOLE_CODE_OWED = 'console_code_owed';
export const Admin = createParamDecorator((_: unknown, ec: ExecutionContext): ConsoleContext => {
  const c = ec.switchToHttp().getRequest<Request>().consoleCtx;
  if (!c) throw new Error('No Console context: route is missing ConsoleGuard');
  return c;
});

export const today = () => new Date().toISOString().slice(0, 10);
export const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const newSecret = () => {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sha(token) };
};
/** Two people at once, or a name that exists: Postgres says so with this code. */
export const isTaken = (e: unknown) =>
  (e as { code?: string })?.code === '23505' || (e as { cause?: { code?: string } })?.cause?.code === '23505';
/** One transaction around several services: what they do stands or falls together, or is only tried out. */
interface Together {
  tx: Tx;
  /** Tried out: everything is undone at the end, so nothing may leave the building. */
  trial: boolean;
  /** For after the commit. */
  later: Set<() => void>;
}
const together = new AsyncLocalStorage<Together>();
export const insideTransaction = () => together.getStore();
class Undo extends Error {}
/** Runs `work` in one transaction that every Console service inside it joins. A trial gives the answer and keeps nothing. */
export async function inOneTransaction<T>(db: Db, trial: boolean, work: (tx: Tx) => Promise<T>): Promise<T> {
  const later = new Set<() => void>();
  let answer!: T;
  await db
    .transaction(async (tx) => {
      answer = await together.run({ tx, trial, later }, () => work(tx));
      if (trial) throw new Undo();
    })
    .catch((e: unknown) => {
      if (!(e instanceof Undo)) throw e;
    });
  if (!trial) for (const f of later) f();
  return answer;
}
/** The Console's services only run behind a guard that has checked this. */
export const on = (db: Db | null): Db => {
  if (!db) throw problem.notFound();
  return (together.getStore()?.tx as unknown as Db | undefined) ?? db;
};

export interface ConsoleAuditEntry {
  action: string;
  workspaceId?: string | null;
  target?: string | null;
  reason?: string | null;
  before?: unknown;
  after?: unknown;
}
/** In the caller's transaction, so the record stands or falls with the change. */
export async function record(tx: Tx, a: ConsoleContext, e: ConsoleAuditEntry): Promise<void> {
  await tx.insert(consoleAudit).values({
    adminId: a.master ? null : a.id,
    actor: a.master ? a.name : a.email,
    ip: a.ip,
    correlationId: a.correlationId,
    workspaceId: e.workspaceId ?? null,
    action: e.action,
    target: e.target ?? null,
    reason: e.reason ?? null,
    before: e.before ?? null,
    after: e.after ?? null,
  });
}
/** The same in the workspace's own log, so its admins see what was done from outside. It does not name the person. */
export async function tellWorkspace(
  tx: Tx,
  a: ConsoleContext,
  tenantId: string,
  e: { action: string; targetType: string; targetId?: string; reason?: string; details?: Record<string, unknown> },
): Promise<void> {
  await tx.insert(auditLogs).values({
    tenantId,
    actorEmail: 'Samp360 DIY team',
    action: e.action,
    targetType: e.targetType,
    targetId: e.targetId ?? null,
    reason: e.reason ?? null,
    correlationId: a.correlationId,
    details: e.details ?? {},
  });
}

/**
 * Whether plans, trials and limits count at the moment. Joins with plans and subscriptions carry it, so that nothing that
 * was prepared or kept has an effect while the app is free. Works with the app's role and with the Console's.
 */
export const subscriptionsOn = sql<boolean>`coalesce((select (${consoleSettings.value} ->> 'on')::boolean from ${consoleSettings} where ${consoleSettings.key} = 'subscriptions'), false)`;

/** What is stored for one part of the settings, filled up with the defaults. */
export async function readSetting<K extends ConsoleSettingsKey>(tx: Db | Tx, key: K): Promise<ConsoleSettings[K]> {
  const [row] = await tx
    .select({ value: consoleSettings.value })
    .from(consoleSettings)
    .where(eq(consoleSettings.key, key));
  const r = ConsoleSettings.shape[key].safeParse({ ...DEFAULT_CONSOLE_SETTINGS[key], ...(row?.value as object) });
  return (r.success ? r.data : DEFAULT_CONSOLE_SETTINGS[key]) as ConsoleSettings[K];
}
