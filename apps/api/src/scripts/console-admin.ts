import { parseArgs } from 'node:util';
import { ConsoleLogin, PasswordPolicy } from '@s360/contracts';
import { consoleAdmins, consoleAudit, consoleSessions, createDb, createPool } from '@s360/db';
import { eq } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service.js';
import { readSecret } from './secret-input.js';

/**
 * Registers the primary admin of the Console, or lets a locked-out one in again: new password, lock cleared, sessions
 * ended, and with `--reset-code` a new authenticator. Uses the owner connection (DATABASE_ADMIN_URL) and writes to the
 * Console's log. Prints no secrets.
 */
const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    'reset-code': { type: 'boolean', default: false },
  },
});
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const usage =
  'Usage: docker compose exec -it api node dist/scripts/console-admin.js --email <e-mail> --name "<name>" [--reset-code]\n' +
  'It asks for the password, or reads S360_CONSOLE_ADMIN_PASSWORD when set.';
const url = process.env.DATABASE_ADMIN_URL ?? fail(usage);
const address = ConsoleLogin.shape.email.safeParse(values.email);
const email = address.success ? address.data : fail(usage);
const password =
  (await readSecret('S360_CONSOLE_ADMIN_PASSWORD', 'Password (14+ characters, letters and numbers)')) ?? fail(usage);
const policy = PasswordPolicy.safeParse(password);
if (!policy.success) fail(`Password refused: ${policy.error.issues.map((i) => i.message).join('; ')}`);

const pool = createPool(url, 1);
try {
  const passwordHash = await AuthService.hashPassword(password);
  const made = await createDb(pool).transaction(async (tx) => {
    const [known] = await tx.select().from(consoleAdmins).where(eq(consoleAdmins.email, email)).for('update');
    const set = {
      passwordHash,
      role: 'owner',
      status: 'active',
      failedSignIns: 0,
      lockedUntil: null,
      linkHash: null,
      linkExpiresAt: null,
      ...(values.name ? { name: values.name } : {}),
      ...(values['reset-code'] ? { mfaEnabled: false, totpSecret: null, totpLastStep: null } : {}),
    };
    if (known) {
      await tx.update(consoleAdmins).set(set).where(eq(consoleAdmins.id, known.id));
      await tx.update(consoleSessions).set({ revokedAt: new Date() }).where(eq(consoleSessions.adminId, known.id));
    } else {
      if (!values.name) throw new Error('Give a --name for the new admin');
      await tx.insert(consoleAdmins).values({ ...set, email, name: values.name });
    }
    await tx.insert(consoleAudit).values({
      actor: 'server',
      action: known ? 'admin.reset' : 'admin.registered',
      target: email,
      before: known ? { role: known.role, status: known.status } : null,
      after: { role: 'owner', via: 'cli', resetCode: values['reset-code'] },
    });
    return !known;
  });
  console.log(
    `${email} ${made ? 'is registered as' : 'can sign in again as'} primary admin. Open /console to sign in.`,
  );
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
