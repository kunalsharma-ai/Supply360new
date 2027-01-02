import { z } from 'zod';
import { Look, LookTheme } from './look.js';
import { Feature } from './features.js';
import { Permission, Role } from './roles.js';

export const LoginRequest = z.object({
  /** The workspace. May be left out where the app can find it from the e-mail address (contracts OidcWays). */
  tenant: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof LoginRequest>;
const noWorkspace = z.literal('').transform(() => undefined);
export const SignInRequest = LoginRequest.extend({ tenant: LoginRequest.shape.tenant.optional().or(noWorkspace) });
export type SignInRequest = z.infer<typeof SignInRequest>;

export const TotpCode = z.object({
  code: z.string().regex(/^\d{6}$/),
  /** False: the browser forgets the session when it is closed. It never lasts longer than the server allows. */
  remember: z.boolean().default(true),
});
export type TotpCode = z.infer<typeof TotpCode>;

/**
 * `mfa_setup`: enrol an authenticator. `mfa_challenge`: enter a code. `session`: signed in. `workspace`: the address and
 * password fit several workspaces, so the person chooses one and signs in there.
 */
export const LoginResponse = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('mfa_setup'), otpauthUri: z.string() }),
  z.object({ stage: z.literal('mfa_challenge') }),
  z.object({ stage: z.literal('session') }),
  z.object({ stage: z.literal('workspace'), workspaces: z.array(z.object({ slug: z.string(), name: z.string() })) }),
]);
export type LoginResponse = z.infer<typeof LoginResponse>;

export const Me = z.object({
  user: z.object({ id: z.string().uuid(), email: z.string(), name: z.string() }),
  tenant: z.object({ id: z.string().uuid(), slug: z.string(), name: z.string() }),
  roles: z.array(Role),
  permissions: z.array(Permission),
  /** Features that are not part of the workspace's plan. */
  featuresOff: z.array(Feature),
  /** Null until the person has chosen a look; the workspace's theme applies until then. */
  look: Look.nullable(),
  defaultTheme: LookTheme,
});
export type Me = z.infer<typeof Me>;

export const PasswordPolicy = z
  .string()
  .min(14, 'At least 14 characters')
  .max(256)
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'Use letters and numbers');
