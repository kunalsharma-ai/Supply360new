import { z } from 'zod';
import { LoginRequest, PasswordPolicy } from './auth.js';
import { Person } from './oidc.js';
import { Feature, FEATURES, type FeatureKey } from './features.js';

/**
 * The Samp360 DIY Console: the people who run the platform, above all workspaces. It has its own accounts and its own
 * sign-in. A workspace role, Super Admin included, gives no access to it.
 */

// ───────────────────────────── subscriptions ─────────────────────────────

const Day = z.iso.date('Use a date such as 2027-03-31');
const day = Day.nullable();
export type SubscriptionState = 'none' | 'trial' | 'active' | 'expired' | 'cancelled';
export const SUBSCRIPTION_LABELS: Record<SubscriptionState, string> = {
  none: 'No plan',
  trial: 'Trial',
  active: 'Active',
  expired: 'Expired',
  cancelled: 'Cancelled',
};
interface Dates {
  planId: string | null;
  trialEndsOn: string | null;
  endsOn: string | null;
  cancelled: boolean;
}
/** Worked out from the dates each time, so it can never be out of date. `today` is an ISO date. */
export function subscriptionState(s: Dates | null, today: string): SubscriptionState {
  if (!s?.planId) return 'none';
  if (s.cancelled) return 'cancelled';
  if (s.endsOn && s.endsOn < today) return 'expired';
  if (s.trialEndsOn) return s.trialEndsOn < today ? 'expired' : 'trial';
  return 'active';
}
/** The day a trial or subscription runs out, if it has one. */
export const runsOutOn = (s: Dates): string | null =>
  s.trialEndsOn && s.endsOn ? (s.trialEndsOn < s.endsOn ? s.trialEndsOn : s.endsOn) : (s.trialEndsOn ?? s.endsOn);

const userLimit = z.number().int().min(1, 'At least 1').max(100_000).nullable();
const featureList = z.array(Feature).max(FEATURES.length);
const price = z.number().min(0).max(99_999_999).multipleOf(0.01).nullable();
export const PlanInput = z.object({
  name: z.string().trim().min(2, 'Give the plan a name').max(60),
  description: z.string().trim().max(300).default(''),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Three letters, such as INR'),
  /** Null: on request. Kept as a record; Samp360 DIY takes no payments. */
  monthlyPrice: price,
  yearlyPrice: price,
  trialDays: z.number().int().min(0).max(365),
  /** Null: no limit. */
  userLimit,
  features: featureList,
  /** In place of a price, such as "On request". */
  priceText: z.string().trim().max(80),
  /** What speaks for the plan, in plain words, for the websites. */
  points: z.array(z.string().trim().min(1).max(160)).max(30),
  /** Shown on the websites while subscriptions are on. */
  public: z.boolean(),
  highlighted: z.boolean(),
});
export type PlanInput = z.infer<typeof PlanInput>;
export const PlanStatus = z.object({ status: z.enum(['active', 'archived']) });
export interface Plan extends PlanInput {
  id: string;
  status: 'active' | 'archived';
  workspaces: number;
  createdAt: string;
}

export const SubscriptionInput = z
  .object({
    planId: z.uuid().nullable(),
    startsOn: day,
    trialEndsOn: day,
    endsOn: day,
    cancelled: z.boolean(),
    /** In place of the plan's limit. */
    userLimit,
    featuresOn: featureList,
    featuresOff: featureList,
    note: z.string().trim().max(500),
  })
  .refine((s) => !s.featuresOn.some((f) => s.featuresOff.includes(f)), {
    message: 'A feature cannot be added and taken away at once',
    path: ['featuresOn'],
  })
  .refine((s) => !s.startsOn || !s.endsOn || s.endsOn >= s.startsOn, {
    message: 'The end is before the start',
    path: ['endsOn'],
  });
export type SubscriptionInput = z.infer<typeof SubscriptionInput>;
export const EMPTY_SUBSCRIPTION: SubscriptionInput = {
  planId: null,
  startsOn: null,
  trialEndsOn: null,
  endsOn: null,
  cancelled: false,
  userLimit: null,
  featuresOn: [],
  featuresOff: [],
  note: '',
};

// ───────────────────────────── workspaces ─────────────────────────────

const reason = z.string().trim().min(3, 'Say why, in a few words').max(500);
export const WorkspaceCreate = z.object({
  name: z.string().trim().min(2, 'Enter the name of the company').max(120),
  slug: LoginRequest.shape.tenant,
  adminName: z.string().trim().min(2, 'Enter a name').max(120),
  adminEmail: z.string().trim().toLowerCase().pipe(z.email('Enter a full e-mail address').max(254)),
  planId: z.uuid().nullable(),
});
export type WorkspaceCreate = z.infer<typeof WorkspaceCreate>;
export const WorkspaceRename = z.object({ name: WorkspaceCreate.shape.name });
export const WorkspaceStatus = z.object({ status: z.enum(['active', 'suspended']), reason });
export const ConsoleUserStatus = z.object({ status: z.enum(['active', 'disabled']), reason });

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  createdAt: string;
  planId: string | null;
  planName: string | null;
  subscription: SubscriptionState;
  runsOutOn: string | null;
  /** People who may sign in, and how many may. */
  activeUsers: number;
  userLimit: number | null;
  lastSignInAt: string | null;
}
export interface ConsoleUser {
  id: string;
  workspaceId: string;
  workspace: string;
  email: string;
  name: string;
  roles: string[];
  status: 'active' | 'disabled';
  mfaEnabled: boolean;
  lastSignInAt: string | null;
  createdAt: string;
}
export interface WorkspaceDetail extends WorkspaceSummary {
  settings: SubscriptionInput;
  featuresOff: FeatureKey[];
  users: ConsoleUser[];
  history: ConsoleAuditEvent[];
}
/** What a change of plan does, in sentences, before it is made. */
export interface SubscriptionImpact {
  lines: { tone: 'info' | 'warning'; text: string }[];
}
export interface OneTimeLink {
  url: string;
  expiresAt: string;
  mailed: boolean;
}
/** What became of the automatic invitation: on its way, or why not. */
export interface WorkspaceCreated {
  id: string;
  link: Omit<OneTimeLink, 'mailed'>;
  invitation: { status: 'queued' | 'skipped'; detail: string | null };
}

// ───────────────────────────── Console admins ─────────────────────────────

export const CONSOLE_PERMISSIONS = [
  'workspaces.read',
  'workspaces.manage',
  'users.read',
  'users.manage',
  'plans.read',
  'plans.manage',
  'features.manage',
  'prices.read',
  'prices.manage',
  'tickets.read',
  'tickets.manage',
  'enquiries.read',
  'enquiries.manage',
  'audit.read',
  'settings.manage',
  'admins.read',
  'admins.manage',
] as const;
export type ConsolePermission = (typeof CONSOLE_PERMISSIONS)[number];
export const ConsoleRole = z.enum(['owner', 'admin', 'support', 'viewer']);
export type ConsoleRole = z.infer<typeof ConsoleRole>;
const READ = CONSOLE_PERMISSIONS.filter((p) => p.endsWith('.read'));
export const CONSOLE_ROLES: Record<ConsoleRole, { name: string; about: string; permissions: ConsolePermission[] }> = {
  owner: {
    name: 'Primary admin',
    about: 'Everything, with Console admins and settings.',
    permissions: [...CONSOLE_PERMISSIONS],
  },
  admin: {
    name: 'Admin',
    about: 'Workspaces, people, prices, plans, features, tickets and enquiries.',
    permissions: CONSOLE_PERMISSIONS.filter((p) => p !== 'admins.manage' && p !== 'settings.manage'),
  },
  support: {
    name: 'Support',
    about: 'Answers tickets and enquiries, and sees workspaces and people.',
    permissions: [
      'workspaces.read',
      'users.read',
      'tickets.read',
      'tickets.manage',
      'enquiries.read',
      'enquiries.manage',
    ],
  },
  viewer: { name: 'Viewer', about: 'Sees everything and changes nothing.', permissions: READ },
};

export const ConsoleLogin = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
});
export type ConsoleLogin = z.infer<typeof ConsoleLogin>;
export const ConsoleCode = z.object({ code: z.string().regex(/^\d{6}$/) });
export const ConsoleSetPassword = z.object({ token: z.string().min(40).max(200), password: PasswordPolicy });
export type ConsoleSetPassword = z.infer<typeof ConsoleSetPassword>;
export const ConsoleAdminCreate = z.object({
  email: WorkspaceCreate.shape.adminEmail,
  name: WorkspaceCreate.shape.adminName,
  role: ConsoleRole,
});
export type ConsoleAdminCreate = z.infer<typeof ConsoleAdminCreate>;
export const ConsoleAdminUpdate = z.object({
  role: ConsoleRole.optional(),
  status: z.enum(['active', 'disabled']).optional(),
});
export type ConsoleAdminUpdate = z.infer<typeof ConsoleAdminUpdate>;
export interface ConsoleAdmin {
  id: string;
  email: string;
  name: string;
  role: ConsoleRole;
  status: 'active' | 'disabled';
  mfaEnabled: boolean;
  /** False until the person has chosen a password with the link. */
  ready: boolean;
  lastSignInAt: string | null;
  createdAt: string;
}
export interface ConsoleMe {
  id: string;
  email: string;
  name: string;
  role: ConsoleRole;
  permissions: ConsolePermission[];
  /** Whether plans, trials and limits count at the moment (settings, `subscriptions`). */
  subscriptions: boolean;
}

// ───────────────────────────── tickets to the Samp360 DIY team ─────────────────────────────

export const TICKET_CATEGORIES = ['question', 'problem', 'account', 'other'] as const;
export const TICKET_CATEGORY_LABELS: Record<(typeof TICKET_CATEGORIES)[number], string> = {
  question: 'A question',
  problem: 'Something does not work',
  account: 'Our account',
  other: 'Something else',
};
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const TICKET_STATUSES = ['new', 'open', 'in_progress', 'waiting', 'escalated', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: 'New',
  open: 'Open',
  in_progress: 'In progress',
  waiting: 'Waiting for client',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed',
};
export const isSettled = (s: TicketStatus) => s === 'resolved' || s === 'closed';
const message = z.string().trim().min(1).max(4000);
export const TicketCreate = z.object({
  category: z.enum(TICKET_CATEGORIES),
  subject: z.string().trim().min(4, 'Say in a few words what it is about').max(140),
  message: z.string().trim().min(10, 'Tell a little more, at least 10 characters').max(4000),
});
export type TicketCreate = z.infer<typeof TicketCreate>;
export const TicketMessage = z.object({ message });
/** `internal` is a note only the Console sees. */
export const ConsoleTicketMessage = z.object({ message, internal: z.boolean() });
export const ConsoleTicketUpdate = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assignedTo: z.uuid().nullable().optional(),
});
export type ConsoleTicketUpdate = z.infer<typeof ConsoleTicketUpdate>;
export interface Ticket {
  id: string;
  number: number;
  category: (typeof TICKET_CATEGORIES)[number];
  subject: string;
  status: TicketStatus;
  askedBy: string;
  createdAt: string;
  updatedAt: string;
}
export interface TicketLine {
  id: string;
  author: string;
  fromTeam: boolean;
  internal: boolean;
  body: string;
  at: string;
}
export interface ConsoleTicket extends Ticket {
  workspaceId: string;
  workspace: string;
  priority: (typeof TICKET_PRIORITIES)[number];
  assignedTo: string | null;
  assignee: string | null;
  resolvedAt: string | null;
}
/** What a workspace admin sees under Help. `open` is false while the Console or its tickets are switched off. */
export interface TeamSupport {
  open: boolean;
  email: string | null;
  hours: string | null;
  tickets: (Ticket & { messages: TicketLine[] })[];
}

// ───────────────────────────── settings of the Console ─────────────────────────────

const optionalEmail = z.union([z.literal(''), z.email('Enter a full e-mail address').max(254)]);
export const ConsoleSettings = z.object({
  accounts: z.object({
    /** The registration form of the Sampledge website. Empty: the sign-in page shows no link to it. */
    registerUrl: z.union([
      z.literal(''),
      z
        .string()
        .trim()
        .max(300)
        .pipe(z.url({ protocol: /^https$/, error: 'Enter the full address, starting with https://' })),
    ]),
  }),
  subscriptions: z.object({
    /** Off: the app is free. No plan, trial, end date or limit counts or shows. What was set up is kept. */
    on: z.boolean(),
    /** Chosen beforehand for a new workspace. */
    defaultPlanId: z.uuid().nullable(),
    /** A subscription counts as "ending soon" this many days before. */
    endingSoonDays: z.number().int().min(1).max(90),
  }),
  support: z.object({
    ticketsOpen: z.boolean(),
    /** Shown to workspace admins, and told about new tickets. */
    email: optionalEmail,
    hours: z.string().trim().max(120),
  }),
  security: z.object({
    sessionHours: z.number().int().min(1).max(24),
    lockAfter: z.number().int().min(3).max(10),
    lockMinutes: z.number().int().min(5).max(1440),
    /** New Console admins must have an address here. Empty: any. */
    adminDomains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'A domain such as example.com'),
      )
      .max(20),
  }),
});
export type ConsoleSettings = z.infer<typeof ConsoleSettings>;
export type ConsoleSettingsKey = keyof ConsoleSettings;
export const DEFAULT_CONSOLE_SETTINGS: ConsoleSettings = {
  accounts: { registerUrl: '' },
  subscriptions: { on: false, defaultPlanId: null, endingSoonDays: 14 },
  support: { ticketsOpen: true, email: '', hours: '' },
  security: { sessionHours: 8, lockAfter: 5, lockMinutes: 15, adminDomains: [] },
};

// ───────────────────────────── mail of the platform ─────────────────────────────
// The same shape as docs/email-contract.md of the Master Samp Console, so both consoles show and change one record.

export const CLIENT_INVITATION = 'client.invitation';
/** The mails Samp360 DIY sends by itself. `fixed` ones always go when mail is set up. */
export const AUTOMATIC_MAILS = [
  {
    key: CLIENT_INVITATION,
    label: 'Invitation to a new client',
    description: 'Once to the first admin of each new workspace, with the link to sign in. Never to existing clients.',
    fixed: false,
  },
  {
    key: 'price.answer',
    label: 'Price for a project',
    description: 'To the person who asked, when the team sends a price or cannot offer one.',
    fixed: false,
  },
  {
    key: 'price.news',
    label: 'Price asked for or confirmed, to the team',
    description: 'To the support address in the Console settings.',
    fixed: false,
  },
  {
    key: 'ticket.answer',
    label: 'Answer to a ticket',
    description: 'To the person who wrote, when the team answers.',
    fixed: false,
  },
  {
    key: 'ticket.new',
    label: 'New ticket, to the team',
    description: 'To the support address in the Console settings.',
    fixed: false,
  },
  {
    key: 'account.link',
    label: 'Password links',
    description: 'To a person or a Console admin when someone makes a link for them.',
    fixed: true,
  },
] as const;
export type AutomaticMail = (typeof AUTOMATIC_MAILS)[number]['key'];
export const MAIL_PORTS = [25, 465, 587, 2525] as const;
const noBreaks = /^[^\r\n]*$/;
const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\r\n<>"]*$/, 'Leave out quotes, angle brackets and line breaks');
const mailAddress = z.string().trim().max(254).pipe(z.email('Enter a full e-mail address'));
export const MailSettings = z.object({
  host: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .regex(/^(?=.*[a-z0-9])[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/, 'Enter the server name only, such as smtp.example.com'),
  port: z.number().int('Enter a port number').min(1, 'Enter a port number').max(65535, 'Enter a port number'),
  security: z.enum(['tls', 'starttls']),
  username: z.string().trim().max(254).regex(noBreaks, 'Leave out line breaks').nullable(),
  /** Sent once and sealed. Left out, the stored one stays, but only for the same server and account. */
  password: z.string().min(1, 'Enter the password').max(500).regex(noBreaks, 'Leave out line breaks').optional(),
  fromName: oneLine(100).min(1, 'Enter the sender name'),
  fromEmail: mailAddress,
  replyTo: mailAddress.nullable(),
  automatic: z.record(z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/), z.boolean()),
});
export type MailSettings = z.infer<typeof MailSettings>;
export const MailSave = z.object({ baseVersion: z.string().min(1).max(200), settings: MailSettings });
export type MailSave = z.infer<typeof MailSave>;
export const MailTest = z.object({ to: mailAddress });
export interface MailStatus {
  version: string;
  configured: boolean;
  source: 'saved' | 'server' | 'none';
  locked: string | null;
  host: string | null;
  port: number | null;
  security: 'tls' | 'starttls' | 'none' | null;
  username: string | null;
  hasPassword: boolean;
  fromName: string | null;
  fromEmail: string | null;
  replyTo: string | null;
  automatic: { key: string; label: string; description: string; enabled: boolean; fixed: boolean }[];
  lastTest: { at: string; ok: boolean; message: string } | null;
  recent: {
    at: string;
    label: string;
    to: string;
    status: 'queued' | 'sent' | 'failed' | 'skipped';
    detail: string | null;
  }[];
}
export interface MailSaveResult {
  outcome: 'applied' | 'refused' | 'conflict';
  message?: string;
  fields?: Record<string, string>;
  status: MailStatus;
}
export interface MailTestResult {
  ok: boolean;
  message: string;
  status: MailStatus;
}

export interface ConsoleAuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  workspaceId: string | null;
  workspace: string | null;
  target: string | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
}
export interface ConsoleEnquiry {
  id: string;
  name: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  page: string;
  status: 'new' | 'answered';
  createdAt: string;
}
export interface ConsoleOverview {
  workspaces: { total: number; active: number; suspended: number; trial: number; endingSoon: number; expired: number };
  users: number;
  tickets: { open: number; resolved: number };
  enquiriesNew: number;
  prices: { asked: number; confirmed: number };
  subscriptions: boolean;
  newWorkspaces: { month: string; n: number }[];
  attention: { text: string; href: string }[];
}

// ───────────────────────────── free trials ─────────────────────────────
// The same shape as docs/trial-contract.md of the Master Samp Console. A visitor of the Sampledge website gets a workspace
// of their own by themselves; what it includes is set here or in the Master Console, in one record.

const trialKey = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/);
export const TrialSettings = z.object({
  days: z.number().int('Enter whole days').min(1, 'Enter at least 1 day').max(365, 'Enter 365 days at most'),
  plan: z.string().min(1).max(200).nullable(),
  /** Only the ones that change. Ones left out stay as they are. */
  features: z.record(trialKey, z.boolean()),
  limits: z.record(trialKey, z.number().nullable()),
});
export const TrialSave = z.object({ baseVersion: z.string().min(1).max(200), settings: TrialSettings });
export type TrialSave = z.infer<typeof TrialSave>;
export interface TrialStatus {
  version: string;
  /** Why no trial can start now, or null. */
  blocked: string | null;
  /** A change reaches later trials only. A running one is changed on the workspace's own page. */
  appliesTo: 'new';
  /** Null while the app is free: an account has no end. */
  days: number | null;
  plan: string | null;
  plans: { value: string; label: string }[];
  features: { key: FeatureKey; label: string; group: null; included: boolean; fixed: boolean }[];
  limits: { key: 'users'; label: string; value: number | null; min: number; max: number; fixed: boolean }[];
}
export interface TrialSaveResult {
  outcome: 'applied' | 'refused' | 'conflict';
  message?: string;
  fields?: Record<string, string>;
  status: TrialStatus;
}
export const TrialStart = z.object({
  id: z.string().min(8).max(150),
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(1).max(120),
  /** The person has shown that this address is theirs. */
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  phone: z.string().trim().max(40).nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  source: z.string().max(120),
  /** The Sampledge account they registered with. It opens the workspace, so no password has to be chosen. */
  identity: Person.optional(),
});
export type TrialStart = z.infer<typeof TrialStart>;
export type TrialStartResult =
  | { outcome: 'started'; client: { id: string; name: string }; endsAt: string | null }
  | { outcome: 'exists'; message: string }
  | { outcome: 'refused'; message: string };
