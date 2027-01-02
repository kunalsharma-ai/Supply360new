import { z } from 'zod';
import { SignupRequest } from './accounts.js';

/**
 * Signing in with a Sampledge account: one OpenID Connect server for every Samp application, one connection for all of
 * Samp360 DIY. The shapes are those
 * of the Master Samp Console (its docs/oidc-contract.md), so the Console here and the one there use the same settings.
 */
export const NEW_ACCOUNTS = ['off', 'approval'] as const;
export type NewAccounts = (typeof NEW_ACCOUNTS)[number];
export const NEW_ACCOUNT_CHOICES: { value: NewAccounts; label: string; description: string }[] = [
  {
    value: 'off',
    label: 'Existing accounts only',
    description: 'Somebody without an account is told that there is none.',
  },
  {
    value: 'approval',
    label: 'Ask for approval',
    description:
      'The person names their workspace, and its admin approves the request and chooses the roles, as with "Ask for an account".',
  },
];

const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\r\n<>"]*$/, 'Leave out quotes, angle brackets and line breaks');
const printable = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[\x21-\x7e]*$/, 'Leave out spaces and special characters');

export const OidcButton = z.object({
  /** The name of the provider on the OIDC server, such as google. It opens that provider directly. */
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, 'Use letters, numbers, dots and dashes'),
  name: oneLine(40).min(1, 'Enter a name'),
});
export type OidcButton = z.infer<typeof OidcButton>;
export const OidcSettings = z.object({
  enabled: z.boolean(),
  /** Kept as typed: the server has to call itself exactly the same. */
  issuer: z
    .string()
    .trim()
    .max(300)
    .pipe(z.url({ protocol: /^https?$/, error: 'Enter the full address, starting with https://' }))
    .refine((v) => {
      if (!URL.canParse(v)) return true;
      const u = new URL(v);
      return !u.search && !u.hash && !u.username && !u.password;
    }, 'Enter the address without a password or extra parameters'),
  clientId: printable(200).min(1, 'Enter the client ID'),
  /** Sent once and sealed. Left out, the stored one stays, but only for the same server and client. */
  clientSecret: printable(500).min(1, 'Enter the client secret').optional(),
  /** Empty: one button that opens the sign-in page of the OIDC server. */
  buttons: z
    .array(OidcButton)
    .max(12)
    .refine((b) => new Set(b.map((x) => x.id)).size === b.length, 'A provider is listed twice'),
  newAccounts: z.enum(NEW_ACCOUNTS, 'Samp360 DIY does not offer this'),
});
export type OidcSettings = z.infer<typeof OidcSettings>;
export const OidcSave = z.object({ baseVersion: z.string().min(1).max(200), settings: OidcSettings });
export type OidcSave = z.infer<typeof OidcSave>;

export type OidcResult = 'signed-in' | 'account-created' | 'approval-requested' | 'refused';
export interface OidcStatus {
  version: string;
  live: boolean;
  enabled: boolean;
  source: 'saved' | 'server' | 'none';
  locked: string | null;
  issuer: string | null;
  clientId: string | null;
  hasSecret: boolean;
  buttons: OidcButton[];
  buttonsFromServer: boolean;
  newAccounts: NewAccounts;
  newAccountChoices: { value: NewAccounts; label: string; description: string }[];
  redirectUris: string[];
  lastTest: { at: string; ok: boolean; message: string } | null;
  recent: { at: string; email: string | null; button: string | null; result: OidcResult; detail: string | null }[];
}
export interface OidcSaveResult {
  outcome: 'applied' | 'refused' | 'conflict';
  message?: string;
  fields?: Record<string, string>;
  status: OidcStatus;
}
export interface OidcTestResult {
  ok: boolean;
  message: string;
  status: OidcStatus;
}

/** What the sign-in page shows. An empty id opens the OIDC server's own page. */
export interface OidcWays {
  buttons: { id: string; name: string }[];
  newAccounts: NewAccounts;
  /** The e-mail address is enough at sign-in; the workspace is found from it. */
  emailOnly: boolean;
  /** Where somebody makes a free account, or null. */
  registerUrl: string | null;
}
/** Why the way back from the OIDC server ended on the sign-in page. */
export const OIDC_PROBLEMS = {
  off: 'This way to sign in is switched off.',
  expired: 'This took too long, or was started in another browser. Please start again.',
  cancelled: 'The sign-in was cancelled.',
  unreachable: 'The sign-in server cannot be reached right now. Please try again in a moment.',
  invalid: 'The sign-in server did not confirm who you are. Please start again.',
  unverified: 'Your e-mail address is not confirmed with that provider yet. Confirm it there first.',
  suspended: 'This Sampledge account is suspended. Write to the Sampledge team.',
} as const;
export type OidcProblem = keyof typeof OIDC_PROBLEMS;

/** Who came back from the OIDC server, and where they can go. */
export interface OidcWho {
  email: string | null;
  name: string;
  workspaces: { slug: string; name: string; needsPassword: boolean }[];
  newAccounts: NewAccounts;
}
export const OidcEnter = z.object({
  workspace: SignupRequest.shape.tenant,
  /** Only the first time, to show that the account with this address is theirs: its password, or a link mailed for it. */
  password: z.string().min(1).max(200).optional(),
  link: z.string().min(40).max(200).optional(),
});
export type OidcEnter = z.infer<typeof OidcEnter>;
/** The details of "Ask for an account", without the address and password: the OIDC server has confirmed who it is. */
export const OidcAsk = SignupRequest.omit({ email: true, password: true });
export type OidcAsk = z.infer<typeof OidcAsk>;

/** Whether the account that is signed in belongs to a Sampledge account. */
export interface OidcLink {
  /** False while the connection is off. */
  available: boolean;
  linked: boolean;
  since: string | null;
  /** False while the account has no password of its own: without the link nobody could get in. */
  canUnlink: boolean;
  /** Somebody who has just come back from the identity server to be linked. */
  waiting: { email: string | null } | null;
}

// ───────────────────────────── the same person in every application ─────────────────────────────
// The shapes of docs/identity-contract.md of the Master Samp Console.

const person = { issuer: z.string().min(1).max(300), sub: z.string().min(1).max(255) };
export const Person = z.object(person);
export type Person = z.infer<typeof Person>;
/** `email` is null unless the identity server has confirmed it. */
export const IdentityFind = z.object({
  ...person,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()).nullable(),
});
export type IdentityFind = z.infer<typeof IdentityFind>;
export const IdentityState = z.object({ ...person, active: z.boolean(), at: z.iso.datetime() });
export type IdentityState = z.infer<typeof IdentityState>;
export interface IdentityAccount {
  id: string;
  client: { id: string; name: string } | null;
  status: 'active' | 'suspended';
  linked: boolean;
}
