import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CONSOLE_ROLES,
  type ConsoleLogin,
  type ConsolePermission,
  type ConsoleRole,
  type ConsoleSetPassword,
  type LoginResponse,
} from '@s360/contracts';
import { consoleAdmins, consoleSessions, type Db } from '@s360/db';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { AuthService } from '../auth/auth.service.js';
import { newTotpSecret, otpauthUri, verifyTotp } from '../auth/totp.js';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { sealerFor, type Sealer } from '../crypto/sealer.js';
import { CONSOLE_DB } from '../db/db.module.js';
import {
  CONSOLE_CODE_OWED,
  CONSOLE_PERMISSION,
  on,
  readSetting,
  record,
  sha,
  type ConsoleContext,
} from './console.common.js';

export const CONSOLE_COOKIE = 's360_console';
/** The cookie is only ever sent to the Console's own routes. */
export const CONSOLE_COOKIE_PATH = '/api/v1/console';
const CODE_SECONDS = 10 * 60;
const LAUNCH_SECONDS = 60;
const AUDIENCE = 's360-console';
const DUMMY_HASH = await argon2.hash('not-a-real-password-placeholder', { type: argon2.argon2id });
type Client = { ip: string | null; correlationId: string };
type Issued = { token: string; maxAgeSeconds: number };

/** Signing in to the Console: password, then a code from an authenticator app, like the app itself but apart from it. */
@Injectable()
export class ConsoleAuth {
  private readonly key: Uint8Array;
  private readonly sealer: Sealer;
  constructor(
    @Inject(CONSOLE_DB) private readonly maybe: Db | null,
    @Inject(ENV) env: Env,
  ) {
    this.key = new TextEncoder().encode(env.SESSION_SECRET);
    this.sealer = sealerFor(env);
  }
  get enabled() {
    return this.maybe !== null;
  }

  private sign(sid: string, seconds: number) {
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sid)
      .setIssuer('supply360')
      .setAudience(AUDIENCE)
      .setExpirationTime(`${seconds}s`)
      .sign(this.key);
  }
  private who(a: { id: string; email: string; name: string; role: string }, c: Client): ConsoleContext {
    const role = a.role as ConsoleRole;
    return { ...a, role, permissions: CONSOLE_ROLES[role].permissions, sessionId: '', ...c };
  }

  async login(b: ConsoleLogin, c: Client): Promise<{ response: LoginResponse; issued: Issued }> {
    const db = on(this.maybe);
    // Failures are committed first and reported afterwards, so that the throw cannot undo the count.
    const r = await db.transaction(async (tx) => {
      const rules = await readSetting(tx, 'security');
      const [a] = await tx.select().from(consoleAdmins).where(eq(consoleAdmins.email, b.email)).for('update');
      if (!a?.passwordHash) {
        await argon2.verify(DUMMY_HASH, b.password);
        return 'invalid' as const;
      }
      const ctx = this.who(a, c);
      if (a.lockedUntil && a.lockedUntil > new Date()) {
        await record(tx, ctx, { action: 'console.sign_in_refused_locked' });
        return 'locked' as const;
      }
      const ok = await argon2.verify(a.passwordHash, b.password);
      if (!ok || a.status !== 'active') {
        const n = a.failedSignIns + 1;
        const lock = n >= rules.lockAfter ? new Date(Date.now() + rules.lockMinutes * 60_000) : null;
        await tx
          .update(consoleAdmins)
          .set({ failedSignIns: lock ? 0 : n, lockedUntil: lock })
          .where(eq(consoleAdmins.id, a.id));
        await record(tx, ctx, { action: lock ? 'console.account_locked' : 'console.sign_in_failed' });
        return lock ? ('locked' as const) : ('invalid' as const);
      }
      let response: LoginResponse = { stage: 'mfa_challenge' };
      let totpSecret = a.totpSecret;
      if (!a.mfaEnabled || !totpSecret) {
        const secret = newTotpSecret();
        totpSecret = this.sealer.seal(secret, `console-totp:${a.id}`);
        response = { stage: 'mfa_setup', otpauthUri: otpauthUri(secret, a.email, 'Samp360 DIY Console') };
      }
      await tx
        .update(consoleAdmins)
        .set({ failedSignIns: 0, lockedUntil: null, totpSecret })
        .where(eq(consoleAdmins.id, a.id));
      const [s] = await tx
        .insert(consoleSessions)
        .values({ adminId: a.id, stage: 'password', expiresAt: new Date(Date.now() + CODE_SECONDS * 1000), ip: c.ip })
        .returning({ id: consoleSessions.id });
      return { response, issued: { token: await this.sign(s!.id, CODE_SECONDS), maxAgeSeconds: CODE_SECONDS } };
    });
    if (r === 'locked') throw problem.locked('Too many attempts. Wait, or ask the primary admin.');
    if (r === 'invalid') throw problem.unauthorized('invalid_credentials', 'E-mail or password is wrong');
    return r;
  }

  async code(ctx: ConsoleContext, code: string): Promise<Issued> {
    const db = on(this.maybe);
    const issued = await db.transaction(async (tx) => {
      const [a] = await tx.select().from(consoleAdmins).where(eq(consoleAdmins.id, ctx.id)).for('update');
      if (!a?.totpSecret) throw problem.badRequest('mfa_not_started', 'Sign in again to set up your authenticator');
      const step = verifyTotp(this.sealer.open(a.totpSecret, `console-totp:${a.id}`), code);
      if (step === null || (a.totpLastStep !== null && step <= a.totpLastStep)) {
        // Wrong codes count like wrong passwords, or a stolen password would leave all the time to guess.
        const rules = await readSetting(tx, 'security');
        const n = a.failedSignIns + 1;
        const lock = n >= rules.lockAfter;
        await tx
          .update(consoleAdmins)
          .set({
            failedSignIns: lock ? 0 : n,
            ...(lock ? { lockedUntil: new Date(Date.now() + rules.lockMinutes * 60_000) } : {}),
          })
          .where(eq(consoleAdmins.id, a.id));
        if (lock)
          await tx
            .update(consoleSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(consoleSessions.adminId, a.id), eq(consoleSessions.stage, 'password')));
        await record(tx, ctx, { action: lock ? 'console.account_locked' : 'console.code_wrong' });
        return null;
      }
      await tx
        .update(consoleAdmins)
        .set({ mfaEnabled: true, totpLastStep: step, lastSignInAt: new Date(), failedSignIns: 0 })
        .where(eq(consoleAdmins.id, a.id));
      await tx.update(consoleSessions).set({ revokedAt: new Date() }).where(eq(consoleSessions.id, ctx.sessionId));
      const ttl = (await readSetting(tx, 'security')).sessionHours * 3600;
      const [s] = await tx
        .insert(consoleSessions)
        .values({ adminId: a.id, stage: 'full', expiresAt: new Date(Date.now() + ttl * 1000), ip: ctx.ip })
        .returning({ id: consoleSessions.id });
      await record(tx, ctx, { action: a.mfaEnabled ? 'console.signed_in' : 'console.authenticator_added' });
      return { token: await this.sign(s!.id, ttl), maxAgeSeconds: ttl };
    });
    if (!issued)
      throw problem.unauthorized('invalid_code', 'That code is not valid. Use the current code from your app.');
    return issued;
  }

  /** A code that opens the Console as this admin, once and within a minute. Asked for by the Master Console only. */
  async launch(master: ConsoleContext, adminId: string): Promise<{ code: string } | { refused: string }> {
    const [a] = /^[0-9a-f-]{36}$/.test(adminId)
      ? await on(this.maybe).select().from(consoleAdmins).where(eq(consoleAdmins.id, adminId))
      : [];
    if (!a) return { refused: 'This admin does not exist in the Samp360 DIY Console' };
    if (a.status !== 'active') return { refused: `${a.name} is disabled in the Samp360 DIY Console` };
    const code = randomBytes(32).toString('base64url');
    await on(this.maybe).transaction(async (tx) => {
      await tx.insert(consoleSessions).values({
        adminId: a.id,
        stage: 'launch',
        launchHash: sha(code),
        launchedBy: master.name,
        expiresAt: new Date(Date.now() + LAUNCH_SECONDS * 1000),
      });
      await record(tx, master, { action: 'console.open_asked', target: a.email });
    });
    return { code };
  }

  /** Trades that code for the admin's normal session. The two steps of signing in were done in the Master Console. */
  async open(code: string, c: Client): Promise<Issued> {
    const issued = await on(this.maybe).transaction(async (tx) => {
      const now = new Date();
      const [l] = await tx
        .update(consoleSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(consoleSessions.launchHash, sha(code)),
            eq(consoleSessions.stage, 'launch'),
            isNull(consoleSessions.revokedAt),
            gt(consoleSessions.expiresAt, now),
          ),
        )
        .returning();
      if (!l) return null;
      const [a] = await tx
        .update(consoleAdmins)
        .set({ lastSignInAt: now })
        .where(and(eq(consoleAdmins.id, l.adminId), eq(consoleAdmins.status, 'active')))
        .returning();
      if (!a) return null;
      const ttl = (await readSetting(tx, 'security')).sessionHours * 3600;
      const [s] = await tx
        .insert(consoleSessions)
        .values({
          adminId: a.id,
          stage: 'full',
          launchedBy: l.launchedBy,
          expiresAt: new Date(Date.now() + ttl * 1000),
          ip: c.ip,
        })
        .returning({ id: consoleSessions.id });
      const who = l.launchedBy ?? 'Master Console';
      await record(
        tx,
        { ...this.who(a, c), email: who, name: who, master: true },
        {
          action: 'console.opened_from_master',
          target: a.email,
        },
      );
      return { token: await this.sign(s!.id, ttl), maxAgeSeconds: ttl };
    });
    if (!issued) throw problem.unauthorized('launch_invalid', 'This way in has been used already or has run out');
    return issued;
  }

  async logout(ctx: ConsoleContext) {
    await on(this.maybe).transaction(async (tx) => {
      await tx.update(consoleSessions).set({ revokedAt: new Date() }).where(eq(consoleSessions.id, ctx.sessionId));
      await record(tx, ctx, { action: 'console.signed_out' });
    });
  }

  async setPassword(b: ConsoleSetPassword, c: Client) {
    const db = on(this.maybe);
    const passwordHash = await AuthService.hashPassword(b.password);
    const done = await db.transaction(async (tx) => {
      const [a] = await tx
        .update(consoleAdmins)
        .set({ passwordHash, linkHash: null, linkExpiresAt: null, failedSignIns: 0, lockedUntil: null })
        .where(
          and(
            eq(consoleAdmins.linkHash, sha(b.token)),
            gt(consoleAdmins.linkExpiresAt, new Date()),
            eq(consoleAdmins.status, 'active'),
          ),
        )
        .returning();
      if (!a) return false;
      await tx
        .update(consoleSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(consoleSessions.adminId, a.id), isNull(consoleSessions.revokedAt)));
      await record(tx, this.who(a, c), { action: 'console.password_chosen' });
      return true;
    });
    if (!done)
      throw problem.badRequest('link_invalid', 'This link has been used already or has run out. Ask for a new one.');
  }

  async resolve(token: string, c: Client): Promise<(ConsoleContext & { stage: string }) | null> {
    const db = on(this.maybe);
    let sid: string | undefined;
    try {
      const v = await jwtVerify(token, this.key, { issuer: 'supply360', audience: AUDIENCE, algorithms: ['HS256'] });
      sid = v.payload.sub;
    } catch {
      return null;
    }
    if (!sid) return null;
    const [r] = await db
      .select({
        id: consoleAdmins.id,
        email: consoleAdmins.email,
        name: consoleAdmins.name,
        role: consoleAdmins.role,
        stage: consoleSessions.stage,
      })
      .from(consoleSessions)
      .innerJoin(consoleAdmins, eq(consoleAdmins.id, consoleSessions.adminId))
      .where(
        and(
          eq(consoleSessions.id, sid),
          isNull(consoleSessions.revokedAt),
          gt(consoleSessions.expiresAt, new Date()),
          eq(consoleAdmins.status, 'active'),
        ),
      );
    if (!r) return null;
    const { stage, ...a } = r;
    return { ...this.who(a, c), sessionId: sid, stage };
  }
}

export const clientOf = (req: Request): Client => ({
  ip: req.ip ?? null,
  correlationId: req.correlationId ?? 'none',
});

/** While the Console is off its routes answer as if they did not exist. SessionGuard has already asked for the CSRF header. */
@Injectable()
export class ConsoleOn implements CanActivate {
  constructor(private readonly auth: ConsoleAuth) {}
  canActivate() {
    if (!this.auth.enabled) throw problem.notFound();
    return true;
  }
}

@Injectable()
export class ConsoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: ConsoleAuth,
  ) {}
  async canActivate(ec: ExecutionContext): Promise<boolean> {
    if (!this.auth.enabled) throw problem.notFound();
    const req = ec.switchToHttp().getRequest<Request>();
    const token = (req.cookies as Record<string, string> | undefined)?.[CONSOLE_COOKIE];
    const found = token ? await this.auth.resolve(token, clientOf(req)) : null;
    if (!found) throw problem.unauthorized('session_invalid', 'Sign in to the Console');
    const { stage, ...ctx } = found;
    const targets = [ec.getHandler(), ec.getClass()];
    const codeOwed = this.reflector.getAllAndOverride<boolean>(CONSOLE_CODE_OWED, targets);
    if (stage !== 'full' && !codeOwed)
      throw problem.unauthorized('mfa_required', 'Enter the code from your authenticator app');
    const any = this.reflector.getAllAndOverride<ConsolePermission[]>(CONSOLE_PERMISSION, targets) ?? [];
    if (any.length && !any.some((p) => ctx.permissions.includes(p)))
      throw problem.forbidden('permission_denied', `Needs ${any.join(' or ')}`);
    req.consoleCtx = ctx;
    return true;
  }
}
