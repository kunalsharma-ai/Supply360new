import {
  Inject,
  Injectable,
  Logger,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { masterRequestIds, type Db } from '@s360/db';
import { lt } from 'drizzle-orm';
import type { Request } from 'express';
import { createPublicKey } from 'node:crypto';
import { problem } from '../common/problem.js';
import { ENV, type Env } from '../config.js';
import { CONSOLE_DB } from '../db/db.module.js';
import { commandScope } from './commands.js';
import { LISTS, MASTER_APP_KEY, type MasterScope } from './manifest.js';
import { createVerifier, MasterAuthError } from './signing.js';

const SCOPE = 'master_scope';
/** Each command has a scope of its own, named in commands.ts. */
export const OF_THE_COMMAND = 'of-the-command';
export const NeedsScope = (s: MasterScope | typeof OF_THE_COMMAND) => SetMetadata(SCOPE, s);
/** Not a Console admin: no account has this id. */
const NOBODY = '00000000-0000-0000-0000-000000000000';

/** MASTER_CONSOLE_KEYS: `<key id>=<public key>`, comma-separated, two while a key is being replaced. */
export function masterKeys(setting: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of (setting ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [, id, key] = /^([\w-]+)=([A-Za-z0-9+/]+=*)$/.exec(entry) ?? [];
    if (!id || !key) throw new Error('each entry must look like k_1a2b3c=MCowBQYDK2VwAyEA...');
    const pem = `-----BEGIN PUBLIC KEY-----\n${key}\n-----END PUBLIC KEY-----\n`;
    if (createPublicKey(pem).asymmetricKeyType !== 'ed25519') throw new Error(`${id} is not an Ed25519 public key`);
    out[id] = pem;
  }
  return out;
}

/**
 * Lets in only requests the Master Samp Console signed for this application, this exact route and content and this
 * minute, each once. While it is off every route answers 404, as if it did not exist.
 */
@Injectable()
export class MasterGuard implements CanActivate {
  private readonly verify: ReturnType<typeof createVerifier> | null = null;
  private nextPrune = 0;

  constructor(
    private readonly reflector: Reflector,
    @Inject(CONSOLE_DB) private readonly db: Db | null,
    @Inject(ENV) env: Env,
  ) {
    try {
      const publicKeys = masterKeys(env.MASTER_CONSOLE_KEYS);
      if (db && Object.keys(publicKeys).length)
        this.verify = createVerifier({
          app: MASTER_APP_KEY,
          publicKeys,
          rememberOnce: (jti, until) => this.once(db, jti, until),
        });
    } catch (e) {
      // A mistake here must not stop the app: the connection stays off.
      new Logger('MasterConsole').error(
        `MASTER_CONSOLE_KEYS is not valid, so the Master Console connection is off: ${(e as Error).message}`,
      );
    }
  }

  async canActivate(ec: ExecutionContext): Promise<boolean> {
    if (!this.verify) throw problem.notFound();
    const req = ec.switchToHttp().getRequest<RawBodyRequest<Request>>();
    const claims = await this.verify({
      authorization: req.headers.authorization,
      method: req.method,
      path: req.originalUrl,
      body: req.rawBody ?? '',
    }).catch((e: unknown) => {
      throw e instanceof MasterAuthError ? problem.unauthorized('bad_signature', e.message) : e;
    });
    const named = this.reflector.get<Parameters<typeof NeedsScope>[0] | undefined>(SCOPE, ec.getHandler());
    const needed =
      named === OF_THE_COMMAND
        ? commandScope((req.body as { type?: unknown } | undefined)?.type)
        : (named ?? LISTS.find((l) => l.resource === req.params.list)?.scope);
    if (!needed) throw problem.notFound();
    if (claims.scope !== needed) throw problem.forbidden('wrong_scope', 'The request was signed for another scope');
    const who = `Master Console: ${claims.name}`;
    req.consoleCtx = {
      id: NOBODY,
      email: who,
      name: who,
      role: 'viewer',
      permissions: [],
      sessionId: `master:${claims.jti}`,
      ip: req.ip ?? null,
      correlationId: req.correlationId ?? 'none',
      master: true,
    };
    return true;
  }

  /** Kept in the database, so a request cannot be repeated against another API server either. */
  private async once(db: Db, jti: string, expiresAt: Date): Promise<boolean> {
    const fresh = await db.insert(masterRequestIds).values({ jti, expiresAt }).onConflictDoNothing().returning();
    if (!fresh.length) return false;
    if (Date.now() > this.nextPrune) {
      this.nextPrune = Date.now() + 3_600_000;
      await db.delete(masterRequestIds).where(lt(masterRequestIds.expiresAt, new Date()));
    }
    return true;
  }
}
