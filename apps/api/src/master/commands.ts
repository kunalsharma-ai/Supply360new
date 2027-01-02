import {
  CONSOLE_ROLES,
  ConsoleAdminCreate,
  ConsoleSettings,
  ConsoleTicketMessage,
  ConsoleTicketUpdate,
  ConsoleUserStatus,
  FEATURES,
  PlanInput,
  PriceAnswer,
  PriceRefusal,
  SubscriptionInput,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  WorkspaceCreate,
  WorkspaceRename,
  WorkspaceStatus,
  type ConsoleSettingsKey,
  type FeatureKey,
} from '@s360/contracts';
import type { z } from 'zod';
import { problem } from '../common/problem.js';
import type { ConsoleAdminService } from '../console/console.admin.js';
import type { ConsoleContext } from '../console/console.common.js';
import type { ConsolePrices } from '../console/console.prices.js';
import type { ConsoleTickets } from '../console/console.tickets.js';
import type { ConsoleWorkspaces } from '../console/console.workspaces.js';
import type { Change, CommandRequest, ListKey, MasterScope } from './manifest.js';

/**
 * Every change of the Console, for the Master Samp Console. Each one checks its input with the schema of the Console's own
 * route and then calls the Console's own service, so no rule is written down twice. Links for a password go by mail only
 * and never into an answer.
 */
type Params = CommandRequest['params'];
export interface Field {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'multiselect' | 'date';
  required?: boolean;
  help?: string;
  options?: { value: string; label: string }[];
  source?: ListKey;
  min?: number;
  max?: number;
  from?: string;
}
interface Services {
  a: ConsoleContext;
  work: ConsoleWorkspaces;
  tickets: ConsoleTickets;
  prices: ConsolePrices;
  admin: ConsoleAdminService;
}
/** What a command says beyond the difference it makes to its record. */
export interface Done {
  /** The record it made. */
  made?: { list: ListKey; id: string };
  changes?: Change[];
  warnings?: string[];
  message?: string;
}
export interface Command {
  type: string;
  label: string;
  description: string;
  scope: MasterScope;
  target: ListKey | null;
  list?: ListKey;
  sensitive?: boolean;
  fields: Field[];
  run(s: Services, id: string, p: Params): Promise<Done | void>;
}

const check = <T extends z.ZodType>(schema: T, value: unknown): z.infer<T> => {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw problem.badRequest('validation_failed', r.error.issues.map((i) => i.message).join('. '));
};
const many = (v: Params[string] | undefined) => (typeof v === 'string' && v ? v.split(',') : []);
const line = (field: string, label: string, to: string): Change => ({ field, label, from: null, to });
const mailed = (ok: boolean) => {
  // Thrown inside the transaction, so a link that reached nobody does not exist either.
  if (!ok)
    throw problem.conflict(
      'mail_failed',
      'The link goes by e-mail, and the e-mail could not be sent. Nothing was changed. Check the mail server first.',
    );
};

const text = (key: string, label: string, more: Partial<Field> = {}): Field => ({ key, label, kind: 'text', ...more });
const featureOptions = FEATURES.map((f) => ({ value: f.key, label: f.name }));
const roleOptions = Object.entries(CONSOLE_ROLES).map(([value, r]) => ({ value, label: r.name }));
const reason: Field = { key: 'reason', label: 'Reason', kind: 'textarea', required: true, help: 'Kept in the log.' };
const workspaceName = text('name', 'Workspace name', { required: true, from: 'name' });
const planFields: Field[] = [
  text('name', 'Name', { required: true, from: 'name' }),
  text('description', 'Description', { from: 'description' }),
  text('currency', 'Currency', { required: true, from: 'currency', help: 'Three letters, such as INR.' }),
  {
    key: 'monthlyPrice',
    label: 'Price per month',
    kind: 'number',
    min: 0,
    from: 'monthly',
    help: 'Empty: on request. Samp360 DIY takes no payments.',
  },
  { key: 'yearlyPrice', label: 'Price per year', kind: 'number', min: 0, from: 'yearly', help: 'Empty: on request.' },
  { key: 'trialDays', label: 'Trial days', kind: 'number', min: 0, max: 365, from: 'trialDays' },
  { key: 'userLimit', label: 'User limit', kind: 'number', min: 1, from: 'userLimit', help: 'Empty: no limit.' },
  { key: 'features', label: 'Features', kind: 'multiselect', options: featureOptions, from: 'featureKeys' },
  text('priceText', 'Text in place of a price', { from: 'priceText', help: 'Such as "On request". Empty: the price.' }),
  {
    key: 'points',
    label: 'Selling points',
    kind: 'textarea',
    from: 'points',
    help: 'One on each line, for the websites.',
  },
  {
    key: 'public',
    label: 'Show on the websites',
    kind: 'boolean',
    from: 'public',
    help: 'Only while subscriptions are on.',
  },
  { key: 'highlighted', label: 'Highlight on the websites', kind: 'boolean', from: 'highlighted' },
];
const plan = (p: Params) =>
  check(PlanInput, {
    ...p,
    description: p.description ?? '',
    monthlyPrice: p.monthlyPrice ?? null,
    yearlyPrice: p.yearlyPrice ?? null,
    trialDays: p.trialDays ?? 0,
    userLimit: p.userLimit ?? null,
    features: many(p.features),
    priceText: p.priceText ?? '',
    points: String(p.points ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    public: p.public ?? false,
    highlighted: p.highlighted ?? false,
  });
const settings = <K extends ConsoleSettingsKey>(
  key: K,
  label: string,
  fields: Field[],
  value: (p: Params) => unknown,
): Command => ({
  type: `settings.${key}`,
  label,
  description: '',
  scope: 'settings.write',
  target: 'settings',
  fields,
  async run(s, id, p) {
    if (id !== key) throw problem.badRequest('wrong_setting', 'This change belongs to another part of the settings');
    await s.admin.saveSettings(s.a, key, check(ConsoleSettings.shape[key], value(p)) as ConsoleSettings[K]);
  },
});

export const COMMANDS: Command[] = [
  // ───────────────────────────── workspaces ─────────────────────────────
  {
    type: 'organisation.create',
    label: 'Create workspace',
    description: 'Makes a workspace with its first admin, who gets the invitation by e-mail when mail is set up.',
    scope: 'clients.write',
    target: null,
    list: 'organisations',
    fields: [
      text('name', 'Workspace name', { required: true }),
      text('slug', 'Sign-in name', {
        required: true,
        help: 'Small letters, numbers and hyphens. People type it when they sign in, and it cannot be changed.',
      }),
      text('adminName', 'Name of the first admin', { required: true }),
      text('adminEmail', 'E-mail of the first admin', { required: true }),
      {
        key: 'planId',
        label: 'Plan',
        kind: 'select',
        source: 'plans',
        help: 'Without a plan everything is on and there is no limit.',
      },
    ],
    async run(s, _, p) {
      const b = check(WorkspaceCreate, { ...p, planId: p.planId || null });
      const { id, invitation: i } = await s.work.create(s.a, b);
      const no = `No invitation goes out: ${i.detail}. Afterwards, set up mail and send the invitation again.`;
      return {
        made: { list: 'organisations', id },
        ...(i.status === 'queued'
          ? { message: `The invitation is on its way to ${b.adminEmail}.` }
          : { warnings: [no] }),
      };
    },
  },
  {
    type: 'organisation.invite',
    label: 'Send invitation again',
    description: 'To the first admin of the workspace, as long as they have not signed in yet.',
    scope: 'clients.write',
    target: 'organisations',
    fields: [],
    async run(s, id) {
      const { to } = await s.work.inviteAgain(s.a, id);
      return { changes: [line('to', 'Invitation to', to)], message: `The invitation is on its way to ${to}.` };
    },
  },
  {
    type: 'organisation.rename',
    label: 'Rename',
    description: 'The sign-in name stays as it is.',
    scope: 'clients.write',
    target: 'organisations',
    fields: [workspaceName],
    run: (s, id, p) => s.work.rename(s.a, id, check(WorkspaceRename, p).name),
  },
  {
    type: 'organisation.subscription',
    label: 'Change plan and features',
    description: 'Plan, dates, limit, and features this workspace gets or loses whatever its plan says.',
    scope: 'subscriptions.write',
    target: 'organisations',
    fields: [
      {
        key: 'planId',
        label: 'Plan',
        kind: 'select',
        source: 'plans',
        from: 'planId',
        help: 'Without a plan everything is on and there is no limit.',
      },
      { key: 'startsOn', label: 'Starts', kind: 'date', from: 'startsOn' },
      { key: 'trialEndsOn', label: 'Trial ends', kind: 'date', from: 'trialEndsOn', help: 'Empty: no trial.' },
      { key: 'endsOn', label: 'Ends', kind: 'date', from: 'endsOn', help: 'Empty: no end.' },
      { key: 'cancelled', label: 'Cancelled', kind: 'boolean', from: 'cancelled' },
      {
        key: 'userLimit',
        label: 'Own limit of active people',
        kind: 'number',
        min: 1,
        from: 'ownLimit',
        help: 'In place of the limit of the plan. Empty: the limit of the plan.',
      },
      {
        key: 'featuresOn',
        label: 'Extra features',
        kind: 'multiselect',
        options: featureOptions,
        from: 'featuresOn',
        help: 'On for this workspace, even when the plan leaves them out.',
      },
      {
        key: 'featuresOff',
        label: 'Features taken away',
        kind: 'multiselect',
        options: featureOptions,
        from: 'featuresOff',
        help: 'Off for this workspace, even when the plan has them.',
      },
      { key: 'note', label: 'Note', kind: 'textarea', from: 'note', help: 'The workspace does not see it.' },
    ],
    async run(s, id, p) {
      const next = check(SubscriptionInput, {
        planId: p.planId || null,
        startsOn: p.startsOn || null,
        trialEndsOn: p.trialEndsOn || null,
        endsOn: p.endsOn || null,
        cancelled: p.cancelled ?? false,
        userLimit: p.userLimit ?? null,
        featuresOn: many(p.featuresOn),
        featuresOff: many(p.featuresOff),
        note: p.note ?? '',
      });
      const { lines } = await s.work.impact(id, next);
      await s.work.setSubscription(s.a, id, next);
      return { warnings: lines.filter((l) => l.tone === 'warning').map((l) => l.text) };
    },
  },
  {
    type: 'organisation.suspend',
    label: 'Suspend',
    description: 'Nobody in the workspace can sign in and nothing is sent, until it is reinstated. Nothing is deleted.',
    scope: 'clients.write',
    target: 'organisations',
    sensitive: true,
    fields: [reason],
    run: (s, id, p) =>
      s.work.setStatus(s.a, id, 'suspended', check(WorkspaceStatus, { ...p, status: 'suspended' }).reason),
  },
  {
    type: 'organisation.reinstate',
    label: 'Reinstate',
    description: 'Everybody can sign in again.',
    scope: 'clients.write',
    target: 'organisations',
    fields: [reason],
    run: (s, id, p) => s.work.setStatus(s.a, id, 'active', check(WorkspaceStatus, { ...p, status: 'active' }).reason),
  },

  // ───────────────────────────── people ─────────────────────────────
  {
    type: 'user.disable',
    label: 'Disable',
    description: 'Signs the person out everywhere. They cannot sign in until the account is enabled.',
    scope: 'users.write',
    target: 'users',
    sensitive: true,
    fields: [reason],
    run: (s, id, p) =>
      s.work.setUserStatus(s.a, id, 'disabled', check(ConsoleUserStatus, { ...p, status: 'disabled' }).reason),
  },
  {
    type: 'user.enable',
    label: 'Enable',
    description: 'The person can sign in again.',
    scope: 'users.write',
    target: 'users',
    fields: [reason],
    run: (s, id, p) =>
      s.work.setUserStatus(s.a, id, 'active', check(ConsoleUserStatus, { ...p, status: 'active' }).reason),
  },
  {
    type: 'user.password-link',
    label: 'Mail a password link',
    description: 'The person chooses a new password with it. It works once, for 60 minutes.',
    scope: 'users.write',
    target: 'users',
    fields: [],
    async run(s, id) {
      mailed((await s.work.passwordLink(s.a, id)).mailed);
      const [u] = (await s.work.people({ id, limit: 1, offset: 0 })).items;
      return { changes: [line('to', 'Password link to', u!.email)] };
    },
  },

  // ───────────────────────────── plans and features ─────────────────────────────
  {
    type: 'plan.create',
    label: 'Create plan',
    description: '',
    scope: 'plans.write',
    target: null,
    list: 'plans',
    fields: planFields.map(({ from: _, ...f }) => f),
    async run(s, _, p) {
      return { made: { list: 'plans', id: (await s.work.createPlan(s.a, plan(p))).id } };
    },
  },
  {
    type: 'plan.update',
    label: 'Change',
    description: 'Counts at once for every workspace on this plan.',
    scope: 'plans.write',
    target: 'plans',
    fields: planFields,
    async run(s, id, p) {
      const next = plan(p);
      const now = (await s.work.plans()).find((x) => x.id === id);
      await s.work.updatePlan(s.a, id, next);
      const lost = FEATURES.filter((f) => now?.features.includes(f.key) && !next.features.includes(f.key));
      return lost.length && now?.workspaces
        ? { warnings: [`Workspaces on this plan lose: ${lost.map((f) => f.name).join(', ')}. What is saved is kept.`] }
        : {};
    },
  },
  {
    type: 'plan.archive',
    label: 'Archive',
    description: 'Workspaces on it keep it. Nobody new can get it.',
    scope: 'plans.write',
    target: 'plans',
    fields: [],
    run: (s, id) => s.work.setPlanStatus(s.a, id, 'archived'),
  },
  {
    type: 'plan.reopen',
    label: 'Use again',
    description: '',
    scope: 'plans.write',
    target: 'plans',
    fields: [],
    run: (s, id) => s.work.setPlanStatus(s.a, id, 'active'),
  },
  {
    type: 'feature.off',
    label: 'Switch off for everybody',
    description: 'No workspace can use it. What is saved there is kept.',
    scope: 'features.write',
    target: 'features',
    sensitive: true,
    fields: [],
    run: (s, id) => s.work.setFeature(s.a, id as FeatureKey, false),
  },
  {
    type: 'feature.on',
    label: 'Switch on',
    description: 'Workspaces can use it again.',
    scope: 'features.write',
    target: 'features',
    fields: [],
    run: (s, id) => s.work.setFeature(s.a, id as FeatureKey, true),
  },

  // ───────────────────────────── prices for single projects ─────────────────────────────
  {
    type: 'price.answer',
    label: 'Send a price',
    description: 'For the whole project. The client hears of it, and confirms or declines the launch.',
    scope: 'prices.write',
    target: 'prices',
    fields: [
      { key: 'price', label: 'Price', kind: 'number', required: true, min: 0.01, from: 'price' },
      text('currency', 'Currency', { required: true, from: 'currency', help: 'Three letters, such as INR.' }),
      {
        key: 'validUntil',
        label: 'Can be confirmed until',
        kind: 'date',
        from: 'validUntil',
        help: 'The last day. Empty: no end.',
      },
      { key: 'note', label: 'Note to the client', kind: 'textarea', from: 'teamNote' },
    ],
    run: (s, id, p) =>
      s.prices.answer(s.a, id, check(PriceAnswer, { ...p, validUntil: p.validUntil || null, note: p.note ?? '' })),
  },
  {
    type: 'price.refuse',
    label: 'No offer possible',
    description: 'The client gets the reason, and can ask again.',
    scope: 'prices.write',
    target: 'prices',
    fields: [{ key: 'note', label: 'Reason, for the client', kind: 'textarea', required: true }],
    run: (s, id, p) => s.prices.refuse(s.a, id, check(PriceRefusal, p).note),
  },
  {
    type: 'price.launched',
    label: 'Mark as launched',
    description: 'For a project whose launch the client has confirmed. The client hears of it.',
    scope: 'prices.write',
    target: 'prices',
    fields: [],
    run: (s, id) => s.prices.launched(s.a, id),
  },

  // ───────────────────────────── tickets and enquiries ─────────────────────────────
  {
    type: 'ticket.reply',
    label: 'Answer',
    description: 'The person who asked sees it under Help, and gets an e-mail when mail is set up.',
    scope: 'tickets.write',
    target: 'tickets',
    fields: [{ key: 'message', label: 'Answer', kind: 'textarea', required: true }],
    async run(s, id, p) {
      const { message } = check(ConsoleTicketMessage, { ...p, internal: false });
      await s.tickets.write(s.a, id, message, false);
      return { changes: [line('message', 'Answer', message)] };
    },
  },
  {
    type: 'ticket.note',
    label: 'Add a note',
    description: 'Only the team sees it.',
    scope: 'tickets.write',
    target: 'tickets',
    fields: [{ key: 'message', label: 'Note', kind: 'textarea', required: true }],
    async run(s, id, p) {
      const { message } = check(ConsoleTicketMessage, { ...p, internal: true });
      await s.tickets.write(s.a, id, message, true);
      return { changes: [line('message', 'Note', message)] };
    },
  },
  {
    type: 'ticket.update',
    label: 'Change status or person',
    description: '',
    scope: 'tickets.write',
    target: 'tickets',
    fields: [
      {
        key: 'status',
        label: 'Status',
        kind: 'select',
        required: true,
        options: TICKET_STATUSES.map((value) => ({ value, label: TICKET_STATUS_LABELS[value] })),
        from: 'statusKey',
      },
      {
        key: 'priority',
        label: 'Priority',
        kind: 'select',
        required: true,
        options: TICKET_PRIORITIES.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) })),
        from: 'priorityKey',
      },
      {
        key: 'assignedTo',
        label: 'Assigned to',
        kind: 'select',
        source: 'admins',
        from: 'assigneeId',
        help: 'Empty: nobody. Viewers cannot answer tickets.',
      },
    ],
    run: (s, id, p) =>
      s.tickets.update(s.a, id, check(ConsoleTicketUpdate, { ...p, assignedTo: p.assignedTo || null })),
  },
  {
    type: 'enquiry.answered',
    label: 'Mark as answered',
    description: '',
    scope: 'enquiries.write',
    target: 'enquiries',
    fields: [],
    run: (s, id) => s.admin.setEnquiry(s.a, id, 'answered'),
  },
  {
    type: 'enquiry.new',
    label: 'Mark as new',
    description: '',
    scope: 'enquiries.write',
    target: 'enquiries',
    fields: [],
    run: (s, id) => s.admin.setEnquiry(s.a, id, 'new'),
  },

  // ───────────────────────────── Console admins ─────────────────────────────
  {
    type: 'admin.invite',
    label: 'Invite Console admin',
    description: 'They get a link by e-mail to choose their password. It works once, for 72 hours.',
    scope: 'admins.write',
    target: null,
    list: 'admins',
    sensitive: true,
    fields: [
      text('name', 'Name', { required: true }),
      text('email', 'E-mail', { required: true }),
      {
        key: 'role',
        label: 'Role',
        kind: 'select',
        required: true,
        options: roleOptions,
        help: Object.values(CONSOLE_ROLES)
          .map((r) => `${r.name}: ${r.about}`)
          .join(' '),
      },
    ],
    async run(s, _, p) {
      const { id, link } = await s.admin.invite(s.a, check(ConsoleAdminCreate, p));
      mailed(link.mailed);
      return { made: { list: 'admins', id } };
    },
  },
  {
    type: 'admin.role',
    label: 'Change role',
    description: '',
    scope: 'admins.write',
    target: 'admins',
    sensitive: true,
    fields: [{ key: 'role', label: 'Role', kind: 'select', required: true, options: roleOptions, from: 'roleKey' }],
    run: (s, id, p) => s.admin.update(s.a, id, { role: check(ConsoleAdminCreate.shape.role, p.role) }),
  },
  {
    type: 'admin.disable',
    label: 'Disable',
    description: 'Signs them out of the Samp360 DIY Console and keeps them out.',
    scope: 'admins.write',
    target: 'admins',
    sensitive: true,
    fields: [],
    run: (s, id) => s.admin.update(s.a, id, { status: 'disabled' }),
  },
  {
    type: 'admin.enable',
    label: 'Enable',
    description: '',
    scope: 'admins.write',
    target: 'admins',
    fields: [],
    run: (s, id) => s.admin.update(s.a, id, { status: 'active' }),
  },
  {
    type: 'admin.password-link',
    label: 'Mail a password link',
    description: 'For someone who lost the password or the phone. It works once, for 72 hours.',
    scope: 'admins.write',
    target: 'admins',
    sensitive: true,
    fields: [
      {
        key: 'resetCode',
        label: 'Set up two-step sign-in again as well',
        kind: 'boolean',
        help: 'For a lost phone. It also signs them out.',
      },
    ],
    async run(s, id, p) {
      mailed((await s.admin.link(s.a, id, p.resetCode === true)).mailed);
      const x = (await s.admin.admins()).find((y) => y.id === id);
      return { changes: [line('to', 'Password link to', x!.email)] };
    },
  },

  // ───────────────────────────── settings ─────────────────────────────
  settings(
    'accounts',
    'Change',
    [
      text('registerUrl', 'Address of the registration form', {
        from: 'registerUrl',
        help: 'On the Sampledge website. Empty: the sign-in page shows no "Create a free account".',
      }),
    ],
    (p) => ({ registerUrl: p.registerUrl ?? '' }),
  ),
  settings(
    'subscriptions',
    'Change',
    [
      {
        key: 'on',
        label: 'Subscriptions are on',
        kind: 'boolean',
        from: 'on',
        help: 'Off: Samp360 DIY is free, and nobody sees or is limited by a plan. Plans are kept.',
      },
      {
        key: 'defaultPlanId',
        label: 'Plan chosen beforehand for a new workspace',
        kind: 'select',
        source: 'plans',
        from: 'defaultPlanId',
      },
      {
        key: 'endingSoonDays',
        label: 'Days before the end that count as ending soon',
        kind: 'number',
        required: true,
        min: 1,
        max: 90,
        from: 'endingSoonDays',
      },
    ],
    (p) => ({ ...p, on: p.on ?? false, defaultPlanId: p.defaultPlanId || null }),
  ),
  settings(
    'support',
    'Change',
    [
      { key: 'ticketsOpen', label: 'Workspaces can send tickets', kind: 'boolean', from: 'ticketsOpen' },
      text('email', 'Support e-mail', {
        from: 'email',
        help: 'Workspace admins see it, and new tickets are told here.',
      }),
      text('hours', 'Support hours', { from: 'hours' }),
    ],
    (p) => ({ ticketsOpen: p.ticketsOpen ?? false, email: p.email ?? '', hours: p.hours ?? '' }),
  ),
  settings(
    'security',
    'Change',
    [
      {
        key: 'sessionHours',
        label: 'Hours a sign-in lasts',
        kind: 'number',
        required: true,
        min: 1,
        max: 24,
        from: 'sessionHours',
      },
      {
        key: 'lockAfter',
        label: 'Wrong passwords before the account is locked',
        kind: 'number',
        required: true,
        min: 3,
        max: 10,
        from: 'lockAfter',
      },
      {
        key: 'lockMinutes',
        label: 'Minutes it stays locked',
        kind: 'number',
        required: true,
        min: 5,
        max: 1440,
        from: 'lockMinutes',
      },
      text('adminDomains', 'Addresses new Console admins may have', {
        from: 'adminDomains',
        help: 'Domains such as example.com, separated by commas. Empty: any.',
      }),
    ],
    (p) => ({
      ...p,
      adminDomains: many(p.adminDomains)
        .map((d) => d.trim())
        .filter(Boolean),
    }),
  ),
];

/** As they stand in the manifest. */
export const offered = (subscriptions: boolean) =>
  COMMANDS.filter((c) => subscriptions || c.scope !== 'subscriptions.write').map(
    ({ run: _, sensitive = false, ...c }) => ({
      ...c,
      // A new workspace has a plan only while plans count.
      fields: c.fields.filter((f) => subscriptions || f.key !== 'planId'),
      sensitive,
    }),
  );
export const commandScope = (type: unknown) => COMMANDS.find((c) => c.type === type)?.scope;
