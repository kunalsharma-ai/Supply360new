import { z } from 'zod';
import { LoginRequest, PasswordPolicy, SignInRequest } from './auth.js';
import { Role } from './roles.js';

const Email = z.string().trim().toLowerCase().pipe(z.email('Enter a full e-mail address').max(254));
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/** Asking for an account in a workspace. Nobody gets in with this: an admin approves it and gives the roles. */
export const SignupRequest = z.object({
  tenant: LoginRequest.shape.tenant,
  name: z.string().trim().min(2, 'Enter your full name').max(120),
  email: Email,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, 'Use digits, with the country code, such as +91 98765 43210')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  designation: optional(80),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  note: optional(300),
  password: PasswordPolicy,
});
export type SignupRequest = z.infer<typeof SignupRequest>;

export const ForgotPassword = z.object({ tenant: SignInRequest.shape.tenant, email: Email });
export type ForgotPassword = z.infer<typeof ForgotPassword>;
/** `token` comes from a one-time link. */
export const ResetPassword = z.object({ token: z.string().min(40).max(200), password: PasswordPolicy });
export type ResetPassword = z.infer<typeof ResetPassword>;
export const VerifyEmail = z.object({ token: z.string().min(40).max(200) });

export const AccessDecision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), roles: z.array(Role).min(1) }),
  z.object({ decision: z.literal('decline'), reason: z.string().trim().min(3).max(300) }),
]);
export type AccessDecision = z.infer<typeof AccessDecision>;

export const AccessRequest = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  designation: z.string().nullable(),
  country: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'declined']),
  /** True once the person opened the link that was mailed to the address. */
  emailVerified: z.boolean(),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
  reason: z.string().nullable(),
});
export type AccessRequest = z.infer<typeof AccessRequest>;

export const SUPPORT_TOPICS = ['question', 'problem', 'access', 'idea'] as const;
export const SupportCreate = z.object({
  topic: z.enum(SUPPORT_TOPICS),
  subject: z.string().trim().min(4, 'Say in a few words what it is about').max(140),
  message: z.string().trim().min(10, 'Tell a little more, at least 10 characters').max(4000),
  /** The page the person was on. */
  page: z.string().startsWith('/').max(200).optional(),
});
export type SupportCreate = z.infer<typeof SupportCreate>;
export const SupportReply = z.object({ message: z.string().trim().min(1).max(4000) });
export const SupportStatus = z.object({ status: z.enum(['open', 'closed']) });

export interface SupportRequest {
  id: string;
  topic: (typeof SUPPORT_TOPICS)[number];
  subject: string;
  page: string | null;
  /** open: waits for an admin. answered: waits for the person who asked. */
  status: 'open' | 'answered' | 'closed';
  mine: boolean;
  askedBy: string;
  createdAt: string;
  updatedAt: string;
  messages: { id: string; author: string; fromSupport: boolean; body: string; at: string }[];
}

/** One day of Home's chart, in the workspace's time zone. */
export interface TrendDay {
  day: string;
  invited: number;
  started: number;
  completes: number;
}
