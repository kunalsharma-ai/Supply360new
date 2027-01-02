import { FEATURES } from '@s360/contracts';
import { z } from 'zod';

/**
 * What Samp360 DIY offers the Master Samp Console, in the shape of its integration contract (version 1): every section of
 * the Console as a list, the counts and the mail server. The changes are in commands.ts.
 */
export const MASTER_APP_KEY = 'samp360-diy';
export const CONNECTION_SCOPE = 'connection';

export const SCOPES = [
  {
    key: 'clients.read',
    label: 'See workspaces, with their number of users',
    area: 'clients',
    access: 'read',
  },
  { key: 'users.read', label: 'See people of every workspace, with e-mail addresses', area: 'users', access: 'read' },
  { key: 'admins.read', label: 'See Console admins', area: 'admins', access: 'read' },
  { key: 'plans.read', label: 'See plans and prices', area: 'plans', access: 'read' },
  { key: 'features.read', label: 'See features, and whether they are on', area: 'features', access: 'read' },
  {
    key: 'tickets.read',
    label: 'See tickets, with their messages and the notes of the team',
    area: 'tickets',
    access: 'read',
  },
  { key: 'enquiries.read', label: 'See website enquiries, with contact details', area: 'enquiries', access: 'read' },
  { key: 'prices.read', label: 'See prices asked for by clients', area: 'enquiries', access: 'read' },
  { key: 'identity.read', label: 'See who has an account', area: 'users', access: 'read' },
  { key: 'audit.read', label: 'See the Console log', area: 'audit', access: 'read' },
  { key: 'stats.read', label: 'See counts', area: 'stats', access: 'read' },
  { key: 'email.read', label: 'See mail settings', area: 'settings', access: 'read' },
  { key: 'email.write', label: 'Change mail settings and send tests', area: 'settings', access: 'write' },
  { key: 'oidc.read', label: 'See client sign-in settings (OIDC)', area: 'settings', access: 'read' },
  { key: 'oidc.write', label: 'Change client sign-in settings (OIDC)', area: 'settings', access: 'write' },
  {
    key: 'console.open',
    label: 'Open the Samp360 DIY Console as a linked admin',
    area: 'admins',
    access: 'write',
  },
  { key: 'trial.read', label: 'See what a free account or trial includes', area: 'subscriptions', access: 'read' },
  { key: 'settings.read', label: 'See the settings of the Console', area: 'settings', access: 'read' },
  {
    key: 'clients.write',
    label: 'Create, rename, suspend and reinstate workspaces, and send invitations',
    area: 'clients',
    access: 'write',
  },
  {
    key: 'subscriptions.write',
    label: 'Change the plan, dates, limit and features of a workspace',
    area: 'subscriptions',
    access: 'write',
  },
  { key: 'trial.write', label: 'Change what a free trial includes', area: 'subscriptions', access: 'write' },
  {
    key: 'trial.start',
    label: 'Open a free account or trial for a visitor of the website',
    area: 'clients',
    access: 'write',
  },
  {
    key: 'users.write',
    label: 'Disable and enable people, and mail them a password link',
    area: 'users',
    access: 'write',
  },
  { key: 'plans.write', label: 'Create, change and archive plans', area: 'plans', access: 'write' },
  { key: 'features.write', label: 'Switch features on and off for everybody', area: 'features', access: 'write' },
  { key: 'tickets.write', label: 'Answer and change tickets', area: 'tickets', access: 'write' },
  { key: 'enquiries.write', label: 'Mark website enquiries as answered', area: 'enquiries', access: 'write' },
  {
    key: 'prices.write',
    label: 'Send and refuse prices, and mark projects as launched',
    area: 'enquiries',
    access: 'write',
  },
  { key: 'identity.write', label: 'Suspend a person everywhere', area: 'users', access: 'write' },
  { key: 'admins.write', label: 'Invite, change and disable Console admins', area: 'admins', access: 'write' },
  { key: 'settings.write', label: 'Change the settings of the Console', area: 'settings', access: 'write' },
] as const;
export type MasterScope = (typeof SCOPES)[number]['key'] | typeof CONNECTION_SCOPE;

type Kind = 'text' | 'number' | 'date' | 'status' | 'boolean';
const list = <R extends string>(
  resource: R,
  group: string,
  label: string,
  scope: MasterScope,
  columns: Record<string, [label: string, kind?: Kind]>,
  more: { details?: true; parent?: string } = {},
) => ({
  ...more,
  resource,
  group,
  label,
  scope,
  columns: Object.entries(columns).map(([key, [l, kind = 'text']]) => ({ key, label: l, kind })),
});
export const LISTS = [
  list(
    'organisations',
    'Clients',
    'Workspaces',
    'clients.read',
    {
      name: ['Workspace'],
      slug: ['Sign-in name'],
      status: ['Status', 'status'],
      plan: ['Plan'],
      subscription: ['Subscription', 'status'],
      runsOutOn: ['Runs until', 'date'],
      users: ['Active people', 'number'],
      userLimit: ['Limit', 'number'],
      lastSignInAt: ['Last sign-in', 'date'],
      createdAt: ['Created', 'date'],
    },
    { details: true },
  ),
  list(
    'workspace-people',
    'Clients',
    'People',
    'users.read',
    {
      name: ['Name'],
      email: ['E-mail'],
      roles: ['Roles'],
      status: ['Status', 'status'],
      twoStep: ['Two-step sign-in', 'boolean'],
      lastSignInAt: ['Last sign-in', 'date'],
    },
    { parent: 'organisations' },
  ),
  list(
    'workspace-tickets',
    'Clients',
    'Tickets',
    'tickets.read',
    {
      number: ['Number', 'number'],
      subject: ['Subject'],
      askedBy: ['From'],
      status: ['Status', 'status'],
      updatedAt: ['Last change', 'date'],
    },
    { parent: 'organisations' },
  ),
  list(
    'workspace-history',
    'Clients',
    'History',
    'audit.read',
    {
      at: ['When', 'date'],
      who: ['Who'],
      what: ['What'],
      target: ['On'],
      reason: ['Reason'],
    },
    { parent: 'organisations' },
  ),
  list('users', 'Clients', 'People', 'users.read', {
    name: ['Name'],
    email: ['E-mail'],
    workspace: ['Workspace'],
    roles: ['Roles'],
    status: ['Status', 'status'],
    twoStep: ['Two-step sign-in', 'boolean'],
    lastSignInAt: ['Last sign-in', 'date'],
    createdAt: ['Added', 'date'],
  }),
  list('plans', 'Product', 'Plans', 'plans.read', {
    name: ['Plan'],
    description: ['Description'],
    status: ['Status', 'status'],
    currency: ['Currency'],
    monthly: ['Monthly', 'number'],
    yearly: ['Yearly', 'number'],
    userLimit: ['User limit', 'number'],
    trialDays: ['Trial days', 'number'],
    public: ['On the websites', 'boolean'],
    features: ['Features'],
    workspaces: ['Workspaces on it', 'number'],
  }),
  list('features', 'Product', 'Features', 'features.read', {
    name: ['Feature'],
    about: ['What it is'],
    status: ['Status', 'status'],
    plans: ['In plans'],
    workspaces: ['Workspaces that can use it', 'number'],
  }),
  list(
    'prices',
    'Clients',
    'Prices for projects',
    'prices.read',
    {
      number: ['Number', 'number'],
      title: ['Project'],
      workspace: ['Workspace'],
      askedBy: ['From'],
      status: ['Status', 'status'],
      price: ['Price', 'number'],
      currency: ['Currency'],
      validUntil: ['Can be confirmed until', 'date'],
      neededBy: ['Needed by', 'date'],
      createdAt: ['Asked', 'date'],
      updatedAt: ['Last change', 'date'],
    },
    { details: true },
  ),
  list(
    'tickets',
    'Help',
    'Tickets',
    'tickets.read',
    {
      number: ['Number', 'number'],
      subject: ['Subject'],
      workspace: ['Workspace'],
      askedBy: ['From'],
      category: ['About'],
      priority: ['Priority'],
      status: ['Status', 'status'],
      assignee: ['Assigned to'],
      createdAt: ['Sent', 'date'],
      updatedAt: ['Last change', 'date'],
    },
    { details: true },
  ),
  list(
    'enquiries',
    'Help',
    'Website enquiries',
    'enquiries.read',
    {
      name: ['Name'],
      company: ['Company'],
      email: ['E-mail'],
      topic: ['About'],
      status: ['Status', 'status'],
      createdAt: ['Received', 'date'],
    },
    { details: true },
  ),
  list('admins', 'Console', 'Console admins', 'admins.read', {
    name: ['Name'],
    email: ['E-mail'],
    role: ['Role'],
    status: ['Status', 'status'],
    twoStep: ['Two-step sign-in', 'boolean'],
    lastSignInAt: ['Last sign-in', 'date'],
  }),
  list(
    'audit',
    'Console',
    'Console log',
    'audit.read',
    {
      at: ['When', 'date'],
      who: ['Who'],
      what: ['What'],
      target: ['On'],
      workspace: ['Workspace'],
      reason: ['Reason'],
    },
    { details: true },
  ),
  list('settings', 'Console', 'Settings', 'settings.read', {
    name: ['Settings'],
    summary: ['Now'],
  }),
];
export type ListKey = (typeof LISTS)[number]['resource'];

const scalar = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);
export const CommandRequest = z.object({
  id: z.string().min(8).max(100),
  mode: z.enum(['preview', 'execute']),
  type: z.string().max(64),
  targetId: z.string().min(1).max(200).nullable(),
  params: z.record(z.string().max(64), scalar),
  baseVersion: z.string().max(200).nullable(),
});
export type CommandRequest = z.infer<typeof CommandRequest>;
type Value = string | number | boolean | null;
export interface Change {
  field: string;
  label: string;
  from: Value;
  to: Value;
}
export interface CommandResult {
  outcome: 'preview' | 'applied' | 'refused' | 'conflict';
  message?: string;
  changes: Change[];
  warnings: string[];
  version: string | null;
  client: { id: string; name: string } | null;
  targetLabel: string | null;
}

/** Shown only while plans count: for everybody the app is free otherwise. */
const OF_PLANS: Partial<Record<ListKey, string[]>> = {
  organisations: ['plan', 'subscription', 'runsOutOn', 'userLimit'],
  features: ['plans'],
};

export const manifest = (o: {
  environment: string;
  version: string;
  commands: object[];
  subscriptions: boolean;
  /** The app's own address. */
  origin: string;
}) => ({
  contract: 1,
  application: { key: MASTER_APP_KEY, name: 'Samp360 DIY', version: o.version, environment: o.environment },
  modules: FEATURES.map((f) => ({ key: f.key, label: f.name })),
  scopes: SCOPES,
  resources: LISTS.map((l) => ({
    ...l,
    columns: l.columns.filter((c) => o.subscriptions || !OF_PLANS[l.resource]?.includes(c.key)),
  })),
  email: { readScope: 'email.read', writeScope: 'email.write' },
  oidc: { readScope: 'oidc.read', writeScope: 'oidc.write' },
  identity: {
    readScope: 'identity.read',
    writeScope: 'identity.write',
    startUrl: `${o.origin}/api/v1/auth/oidc/start`,
    backchannelUrl: `${o.origin}/api/v1/auth/oidc/backchannel-logout`,
  },
  plans: { readScope: 'plans.read', writeScope: 'plans.write' },
  launch: { scope: 'console.open' },
  trial: { readScope: 'trial.read', writeScope: 'trial.write', startScope: 'trial.start' },
  commands: o.commands,
});
