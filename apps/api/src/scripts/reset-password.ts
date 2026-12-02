import { parseArgs } from 'node:util';
import { PasswordPolicy } from '@s360/contracts';
import { auditLogs, createDb, createPool, sessions, tenants, users } from '@s360/db';
import { and, eq } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service.js';
import { readSecret } from './secret-input.js';

/**
 * Break-glass CLI: sets a new password for one user, clears the sign-in lock and signs them out everywhere.
 * `--reset-mfa` also removes their authenticator, so they enrol a new one at the next sign-in.
 * Uses the owner connection (DATABASE_ADMIN_URL), like tenant:create, and writes an audit row. Prints no secrets.
 */
const { values } = parseArgs({
  options: {
    tenant: { type: 'string' },
    email: { type: 'string' },
    'reset-mfa': { type: 'boolean', default: false },
  },
});
const url = process.env.DATABASE_ADMIN_URL;
const usage =
  'Usage: docker compose exec -it api node dist/scripts/reset-password.js --tenant <workspace> --email <e-mail> [--reset-mfa]\n' +
  'It asks for the new password, or reads S360_NEW_PASSWORD when set.';
if (!url || !values.tenant || !values.email) {
  console.error(usage);
  process.exit(1);
}
const password = await readSecret('S360_NEW_PASSWORD', 'New password (14+ characters, letters and numbers)');
if (!password) {
  console.error(usage);
  process.exit(1);
}
const policy = PasswordPolicy.safeParse(password);
if (!policy.success) {
  console.error(`Password refused: ${policy.error.issues.map((i) => i.message).join('; ')}`);
  process.exit(1);
}

const pool = createPool(url, 1);
const db = createDb(pool);
try {
  const email = values.email.trim().toLowerCase();
  const slug = values.tenant.trim().toLowerCase();
  const [t] = await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (!t) throw new Error(`No workspace called ${slug}`);
  const [u] = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, t.id), eq(users.email, email)))
    .limit(1);
  if (!u) throw new Error(`No user ${email} in workspace ${slug}`);
  const resetMfa = values['reset-mfa'];
  const hash = await AuthService.hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash: hash,
        failedSignIns: 0,
        lockedUntil: null,
        ...(resetMfa ? { totpSecret: null, mfaEnabled: false, totpLastStep: null } : {}),
      })
      .where(eq(users.id, u.id));
    await tx.delete(sessions).where(eq(sessions.userId, u.id));
    await tx.insert(auditLogs).values({
      tenantId: t.id,
      action: 'user.password_reset',
      targetType: 'user',
      targetId: u.id,
      details: { via: 'cli', resetMfa },
    });
  });
  console.log(
    `Password set for ${email} in workspace ${slug}. Lock cleared, sessions ended${resetMfa ? ', authenticator removed' : ''}.`,
  );
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
