import { FEATURES } from '@s360/contracts';
import { z } from 'zod';

/**
 * What Samp360 DIY offers the Master Samp Console, in the shape of its integration contract (version 1): lists and counts
 * to read, the mail server, and the two commands that go with the invitation of a new client.
 */
export const MASTER_APP_KEY = 'samp360-diy';
export const CONNECTION_SCOPE = 'connection';

export const SCOPES = [
  {
    key: 'clients.read',
    label: 'See workspaces, with their plan and number of users',
    area: 'clients',
    access: 'read',
  },
  { key: 'users.read', label: 'See people of every workspace, with e-mail addresses', area: 'users', access: 'read' },
  { key: 'admins.read', label: 'See Console admins', area: 'admins', access: 'read' },
  { key: 'plans.read', label: 'See plans and prices', area: 'plans', access: 'read' },
  { key: 'features.read', label: 'See features, and whether they are on', area: 'features', access: 'read' },
  { key: 'tickets.read', label: 'See tickets, without their messages', area: 'tickets', access: 'read' },
  { key: 'enquiries.read', label: 'See website enquiries, with contact details', area: 'enquiries', access: 'read' },
  { key: 'audit.read', label: 'See the Console log', area: 'audit', access: 'read' },
  { key: 'stats.read', label: 'See counts', area: 'stats', access: 'read' },
  { key: 'email.read', label: 'See mail settings', area: 'settings', access: 'read' },
  { key: 'email.write', label: 'Change mail settings and send tests', area: 'settings', access: 'write' },
  {
    key: 'console.open',
    label: 'Open the Samp360 DIY Console as a linked admin',
    area: 'admins',
    access: 'write',
  },
  { key: 'clients.write', label: 'Create workspaces and send invitations', area: 'clients', access: 'write' },
] as const;
export type MasterScope = (typeof SCOPES)[number]['key'] | typeof CONNECTION_SCOPE;

type Kind = 'text' | 'number' | 'date' | 'status' | 'boolean';
const list = <R extends string>(
  resource: R,
  group: string,
  label: string,
  scope: MasterScope,
  columns: Record<string, [label: string, kind?: Kind]>,
) => ({
  resource,
  group,
  label,
  scope,
  columns: Object.entries(columns).map(([key, [l, kind = 'text']]) => ({ key, label: l, kind })),
});
export const LISTS = [
  list('organisations', 'Clients', 'Workspaces', 'clients.read', {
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
  }),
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
  list('admins', 'Console', 'Console admins', 'admins.read', {
    name: ['Name'],
    email: ['E-mail'],
    role: ['Role'],
    status: ['Status', 'status'],
    twoStep: ['Two-step sign-in', 'boolean'],
    lastSignInAt: ['Last sign-in', 'date'],
  }),
  list('plans', 'Plans', 'Plans', 'plans.read', {
    name: ['Plan'],
    status: ['Status', 'status'],
    currency: ['Currency'],
    monthly: ['Monthly', 'number'],
    yearly: ['Yearly', 'number'],
    userLimit: ['User limit', 'number'],
    trialDays: ['Trial days', 'number'],
    features: ['Features'],
    workspaces: ['Workspaces on it', 'number'],
  }),
  list('features', 'Plans', 'Features', 'features.read', {
    name: ['Feature'],
    about: ['What it is'],
    status: ['Status', 'status'],
    plans: ['In plans'],
    workspaces: ['Workspaces that can use it', 'number'],
  }),
  list('tickets', 'Help', 'Tickets', 'tickets.read', {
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
  }),
  list('enquiries', 'Help', 'Website enquiries', 'enquiries.read', {
    name: ['Name'],
    company: ['Company'],
    email: ['E-mail'],
    topic: ['About'],
    message: ['Message'],
    status: ['Status', 'status'],
    createdAt: ['Received', 'date'],
  }),
  list('audit', 'Console', 'Console log', 'audit.read', {
    at: ['When', 'date'],
    who: ['Who'],
    what: ['What'],
    target: ['On'],
    workspace: ['Workspace'],
    reason: ['Reason'],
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
export interface CommandResult {
  outcome: 'preview' | 'applied' | 'refused' | 'conflict';
  message?: string;
  changes: { field: string; label: string; from: string | null; to: string | null }[];
  warnings: string[];
  version: string | null;
  client: { id: string; name: string } | null;
  targetLabel: string | null;
}

export const COMMAND_SCOPE: MasterScope = 'clients.write';
/** The plans are the ones in use right now, so this is made for each request. */
export const manifest = (env: string, version: string, plans: { id: string; name: string }[]) => ({
  contract: 1,
  application: {
    key: MASTER_APP_KEY,
    name: 'Samp360 DIY',
    version,
    environment: env,
  },
  modules: FEATURES.map((f) => ({ key: f.key, label: f.name })),
  scopes: SCOPES,
  resources: LISTS,
  email: { readScope: 'email.read', writeScope: 'email.write' },
  launch: { scope: 'console.open' },
  commands: [
    {
      type: 'organisation.create',
      label: 'Create workspace',
      description: 'Makes a workspace with its first admin, who gets the invitation by e-mail when mail is set up.',
      scope: COMMAND_SCOPE,
      target: null,
      list: 'organisations',
      sensitive: false,
      fields: [
        { key: 'name', label: 'Workspace name', kind: 'text', required: true },
        {
          key: 'slug',
          label: 'Sign-in name',
          kind: 'text',
          required: true,
          help: 'Small letters, numbers and hyphens. People type it when they sign in, and it cannot be changed.',
        },
        { key: 'adminName', label: 'Name of the first admin', kind: 'text', required: true },
        { key: 'adminEmail', label: 'E-mail of the first admin', kind: 'text', required: true },
        ...(plans.length
          ? [
              {
                key: 'planId',
                label: 'Plan',
                kind: 'select',
                required: false,
                help: 'Without a plan everything is on and there is no limit.',
                options: plans.map((p) => ({ value: p.id, label: p.name })),
              },
            ]
          : []),
      ],
    },
    {
      type: 'organisation.invite',
      label: 'Send invitation again',
      description: 'To the first admin of the workspace, as long as they have not signed in yet.',
      scope: COMMAND_SCOPE,
      target: 'organisations',
      sensitive: false,
      fields: [],
    },
  ],
});
