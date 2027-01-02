import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  date,
  index,
  integer,
  bigint,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/**
 * An index for a list sorted newest first is `.desc().nullsFirst()`: that is the order of a plain `order by x desc`, and
 * drizzle's own default (nulls last) gives an index such a list can never use. A test checks it.
 *
 * Phase 1 schema. Every table except `tenants` carries `tenant_id` and is protected by row-level security
 * (migration 0001_rls.sql): the API connects as `s360_app`, which can only see rows of the tenant set in
 * `app.tenant_id` for the current transaction.
 */
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const tenantId = () =>
  uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const tenantStatus = pgEnum('tenant_status', ['active', 'suspended']);
export const userStatus = pgEnum('user_status', ['active', 'disabled']);

export const tenants = pgTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  status: tenantStatus('status').notNull().default('active'),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: id(),
    tenantId: tenantId(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    roles: text('roles').array().notNull(),
    status: userStatus('status').notNull().default('active'),
    /** AES-256-GCM sealed TOTP secret; null until enrolment starts. */
    totpSecret: text('totp_secret'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    /** Last accepted TOTP time step, so a code can be used once. */
    totpLastStep: bigint('totp_last_step', { mode: 'number' }),
    failedSignIns: integer('failed_sign_ins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
    /** How the app looks for this person (contracts: Look). Null follows the workspace. */
    look: jsonb('look'),
    /** When somebody showed that the address is theirs, where the app knows it. */
    emailConfirmedAt: timestamp('email_confirmed_at', { withTimezone: true }),
    /** False until the person has chosen a password: then the hash is of a random one that nobody knows. */
    ownPassword: boolean('own_password').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_tenant_email').on(t.tenantId, t.email), index('users_tenant').on(t.tenantId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** password: MFA still owed; full: signed in. */
    stage: text('stage').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    ip: text('ip'),
    /** The session at the identity server it came from, so that it ends with it. */
    oidcSid: text('oidc_sid'),
    /** The sealed ID token, needed to sign out there as well. */
    oidcIdToken: text('oidc_id_token'),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user').on(t.tenantId, t.userId)],
);

/** Append-only (UPDATE and DELETE revoked from s360_app in 0001_rls.sql). */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    tenantId: tenantId(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    actorId: uuid('actor_id'),
    actorEmail: text('actor_email'),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    reason: text('reason'),
    correlationId: text('correlation_id'),
    details: jsonb('details').notNull().default({}),
  },
  (t) => [
    /** The news on Home: only these actions, newest first, out of a log that is mostly other things. */
    index('audit_project_news')
      .on(t.tenantId, t.at.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(
        sql`action in ('project.imported', 'project.version_created', 'project.lifecycle_changed', 'project.entry_link_approved', 'invitations.batch_created')`,
      ),
    index('audit_tenant_at').on(t.tenantId, t.at.desc().nullsFirst(), t.id.desc().nullsFirst()),
  ],
);

export const settings = pgTable(
  'settings',
  {
    id: id(),
    tenantId: tenantId(),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('settings_tenant_key').on(t.tenantId, t.key)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    link: text('link'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user').on(t.tenantId, t.userId, t.createdAt.desc().nullsFirst()),
    index('notifications_recent').on(t.tenantId, t.createdAt.desc().nullsFirst()),
  ],
);

// ───────────────────────────── Phase 2: project ingestion ─────────────────────────────
// Supply360 stores projects, markets and events only: no respondent identities, answers, health data or prices.

export const sourceKind = pgEnum('source_kind', ['samptrek', 'sampcode']);
export const adapterMode = pgEnum('adapter_mode', ['fixture', 'live']);
export const lifecycle = pgEnum('project_lifecycle', ['imported', 'ready', 'live', 'paused', 'source_hold', 'closed']);

export const sourceConnections = pgTable(
  'source_connections',
  {
    id: id(),
    tenantId: tenantId(),
    kind: sourceKind('kind').notNull(),
    mode: adapterMode('mode').notNull(),
    name: text('name').notNull(),
    baseUrl: text('base_url'),
    /** Sealed `pjx_` key; never returned by the API. */
    apiKeySealed: text('api_key_sealed'),
    /** Sealed webhook signing secret (`whsec_…`), shown once at creation. */
    webhookSecretSealed: text('webhook_secret_sealed').notNull(),
    /** Sealed secret SampTrek signs Supply360's vendor S2S callbacks with (SampTrek's vendor callbackSecret). */
    callbackSecretSealed: text('callback_secret_sealed'),
    vendorCode: text('vendor_code').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    /** `updatedSince` for the next poll; null means the next sync is a full backfill. */
    pollCheckpoint: timestamp('poll_checkpoint', { withTimezone: true }),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    lastSyncResult: jsonb('last_sync_result'),
    /** Signature failures are counted, not stored, so a flood cannot fill the database. */
    rejectedCount: integer('rejected_count').notNull().default(0),
    lastRejectedAt: timestamp('last_rejected_at', { withTimezone: true }),
    lastRejectedReason: text('last_rejected_reason'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [index('source_connections_tenant').on(t.tenantId)],
);

export const projects = pgTable(
  'projects',
  {
    id: id(),
    tenantId: tenantId(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => sourceConnections.id, { onDelete: 'restrict' }),
    source: sourceKind('source').notNull(),
    sourceProjectId: text('source_project_id').notNull(),
    projectCode: text('project_code').notNull(),
    /** The topic Supply360 made (ingestion/topic.ts). This is the only name people see. */
    name: text('name').notNull(),
    /** SampTrek's own name and client: used to find the audience and to keep both off every screen, never shown. */
    sourceName: text('source_name'),
    clientName: text('client_name'),
    projectManagerName: text('project_manager_name'),
    projectType: text('project_type'),
    category: text('category'),
    sourceStatus: text('source_status').notNull(),
    lifecycle: lifecycle('lifecycle').notNull().default('imported'),
    fieldStartAt: timestamp('field_start_at', { withTimezone: true }),
    fieldEndAt: timestamp('field_end_at', { withTimezone: true }),
    version: integer('version').notNull().default(1),
    contentHash: text('content_hash').notNull(),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }),
    /** Module 26: human_only, synthetic_qa_only or both_separate. Synthetic QA never adds to human counts. */
    qaMode: text('qa_mode').notNull().default('human_only'),
    /** Launch checks a person chose to launch without (contracts IgnorableCheck). A new end date clears field_dates. */
    ignoredChecks: text('ignored_checks')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('projects_source_ref').on(t.tenantId, t.source, t.sourceProjectId),
    index('projects_tenant_updated').on(t.tenantId, t.updatedAt.desc().nullsFirst()),
  ],
);

/** Every distinct content of a project, so a person can see what changed at the source and when. */
/** No longer read or filled since client names left the screens. SampTrek's logo of a client, kept under the client's name so pages never wait for SampTrek. Bytes as base64. */
export const clientLogos = pgTable(
  'client_logos',
  {
    id: id(),
    tenantId: tenantId(),
    clientName: text('client_name').notNull(),
    contentType: text('content_type').notNull(),
    data: text('data').notNull(),
    /** SampTrek's own hash of the picture: another value means a new logo. */
    hash: text('hash').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('client_logos_name').on(t.tenantId, t.clientName)],
);

export const projectVersions = pgTable(
  'project_versions',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    contentHash: text('content_hash').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    via: text('via').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('project_versions_n').on(t.projectId, t.version)],
);

export const projectMarkets = pgTable(
  'project_markets',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    countryCode: text('country_code').notNull(),
    language: text('language'),
    targetGroup: text('target_group'),
    sourceStatus: text('source_status').notNull(),
    loiMinutes: integer('loi_minutes'),
    irPercent: integer('ir_percent'),
    targetCompletes: integer('target_completes').notNull().default(0),
    completes: integer('completes').notNull().default(0),
    /** Supply360's own vendor link in this market at the source (other vendors are not stored). */
    vendorLinkId: text('vendor_link_id'),
    vendorLinkStatus: text('vendor_link_status'),
    vendorTarget: integer('vendor_target'),
    vendorCompletes: integer('vendor_completes'),
    /** The entry link a person approved; SampTrek never returns vendor entry links through its API. */
    entryUrl: text('entry_url'),
    entryApprovedBy: uuid('entry_approved_by'),
    entryApprovedAt: timestamp('entry_approved_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('project_markets_cc').on(t.projectId, t.countryCode)],
);

/** Inbox: one row per source event id, so a retried or duplicated delivery is processed once. */
export const inboundEvents = pgTable(
  'inbound_events',
  {
    id: id(),
    tenantId: tenantId(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => sourceConnections.id, { onDelete: 'restrict' }),
    source: sourceKind('source').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    deliveryId: text('delivery_id'),
    signedAt: timestamp('signed_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    /** pending → processed | ignored | failed */
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    duplicates: integer('duplicates').notNull().default(0),
    error: text('error'),
    payload: jsonb('payload').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('inbound_events_dedup').on(t.tenantId, t.source, t.eventId),
    index('inbound_events_recent').on(t.tenantId, t.receivedAt.desc().nullsFirst()),
  ],
);

/** Respondent arrivals on Supply360's redirect endpoints. Unverified until the S2S callback agrees (Phase 5). */
export const redirectHits = pgTable(
  'redirect_hits',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    outcome: text('outcome').notNull(),
    /** The opaque reference Supply360 issued; never a name, email or panel id. */
    respondentRef: text('respondent_ref'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('redirect_hits_project').on(t.tenantId, t.projectId, t.receivedAt.desc().nullsFirst())],
);

// ───────────────────────────── Phase 3: audience and quotas ─────────────────────────────
// Supply360 keeps MADP's pseudonymous references, counts and criteria only. Criteria never include health
// (special-category) attributes: the API refuses them before they reach MADP.

export const audienceConnections = pgTable(
  'audience_connections',
  {
    id: id(),
    tenantId: tenantId(),
    mode: adapterMode('mode').notNull(),
    name: text('name').notNull(),
    baseUrl: text('base_url'),
    clientId: text('client_id'),
    /** Sealed MADP client secret; never returned by the API. */
    secretSealed: text('secret_sealed'),
    enabled: boolean('enabled').notNull().default(true),
    lastCheckAt: timestamp('last_check_at', { withTimezone: true }),
    lastCheckResult: jsonb('last_check_result'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [index('audience_connections_tenant').on(t.tenantId)],
);

/**
 * Quota cells per Supply360 vendor market. Cells come from SampTrek's quota API; a market without cells gets one
 * whole-market cell (`source_cell_id` = '_market'). A person maps each cell to MADP criteria and sets its cap.
 */
export const quotaCells = pgTable(
  'quota_cells',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    countryCode: text('country_code').notNull(),
    sourceCellId: text('source_cell_id').notNull(),
    groupName: text('group_name').notNull().default(''),
    name: text('name').notNull(),
    /** SampTrek's conditions as received (question ids and option ids, no answers). */
    conditions: jsonb('conditions').notNull(),
    conditionsHash: text('conditions_hash').notNull(),
    /** Whole-market target and completes at the source, across all vendors. */
    sourceTarget: integer('source_target').notNull(),
    sourceCompletes: integer('source_completes').notNull().default(0),
    isOpen: boolean('is_open').notNull().default(true),
    /** Gone at the source; kept so its history and reservations stay readable. */
    removed: boolean('removed').notNull().default(false),
    /** MADP criteria a person mapped; cleared when the source conditions change. */
    criteria: jsonb('criteria'),
    mappedBy: uuid('mapped_by'),
    mappedAt: timestamp('mapped_at', { withTimezone: true }),
    /** Supply360 completes needed in this cell (allocation). */
    allocationTarget: integer('allocation_target'),
    /** Most people Supply360 may hold for this cell at once. Null blocks reservations. */
    inviteCap: integer('invite_cap'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('quota_cells_source').on(t.projectId, t.countryCode, t.sourceCellId)],
);

/** One allocation mode per project. */
export const allocationPlans = pgTable('allocation_plans', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: tenantId(),
  mode: text('mode').notNull().default('proportional'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Saved audience criteria a person can reuse. */
export const audienceSegments = pgTable(
  'audience_segments',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    description: text('description'),
    criteria: jsonb('criteria').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('audience_segments_name').on(t.tenantId, t.name)],
);

/** Immutable record of what MADP returned for one selection: criteria, eligibility and the references picked. */
export const audienceSelections = pgTable(
  'audience_selections',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cellId: uuid('cell_id')
      .notNull()
      .references(() => quotaCells.id, { onDelete: 'cascade' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => audienceConnections.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    criteria: jsonb('criteria').notNull(),
    eligible: integer('eligible'),
    returned: integer('returned').notNull(),
    excluded: jsonb('excluded').notNull(),
    refs: jsonb('refs').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [
    index('audience_selections_project').on(t.tenantId, t.projectId, t.createdAt.desc().nullsFirst()),
    index('audience_selections_recent').on(t.tenantId, t.createdAt.desc().nullsFirst()),
  ],
);

export const reservations = pgTable(
  'reservations',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cellId: uuid('cell_id')
      .notNull()
      .references(() => quotaCells.id, { onDelete: 'cascade' }),
    selectionId: uuid('selection_id')
      .notNull()
      .references(() => audienceSelections.id, { onDelete: 'restrict' }),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => audienceConnections.id, { onDelete: 'restrict' }),
    /** MADP's reservation id. */
    externalId: text('external_id').notNull(),
    /** match (new people from MADP criteria) | recontact (people who took part before) */
    origin: text('origin').notNull().default('match'),
    /** active → released | expired */
    status: text('status').notNull().default('active'),
    requested: integer('requested').notNull(),
    held: integer('held').notNull(),
    refused: jsonb('refused').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  (t) => [index('reservations_project').on(t.tenantId, t.projectId, t.createdAt.desc().nullsFirst())],
);

/**
 * The references Supply360 holds right now. Unique per project, so one MADP reference (one panel membership) is
 * never held twice for a project; released and expired holds are deleted.
 */
export const reservedRefs = pgTable(
  'reserved_refs',
  {
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cellId: uuid('cell_id')
      .notNull()
      .references(() => quotaCells.id, { onDelete: 'cascade' }),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    ref: text('ref').notNull(),
    panel: text('panel').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('reserved_refs_project_ref').on(t.projectId, t.ref),
    index('reserved_refs_cell').on(t.cellId, t.expiresAt),
  ],
);

// ───────────────────────────── Phase 4: invitations and execution modes ─────────────────────────────
// Invitations hold MADP references and MADP invitation ids only. Participation tokens are derived with an HMAC
// from the invitation id, so they are never stored and carry no personal data.

/** Per-project execution policy. Every change bumps the version, and batches record the version they ran under. */
export const executionPolicies = pgTable('execution_policies', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: tenantId(),
  mode: text('mode').notNull().default('manual'),
  batchSize: integer('batch_size').notNull(),
  dailyMax: integer('daily_max').notNull(),
  reviewIntervalMinutes: integer('review_interval_minutes').notNull(),
  quietStartHour: integer('quiet_start_hour').notNull(),
  quietEndHour: integer('quiet_end_hour').notNull(),
  timezone: text('timezone').notNull(),
  reminderOffsetsHours: jsonb('reminder_offsets_hours').notNull(),
  allowedPanels: jsonb('allowed_panels').notNull(),
  linkValidDays: integer('link_valid_days').notNull(),
  /** How MADP delivers invitations and reminders for this project: email or sms. Member contacts stay in MADP. */
  deliveryChannel: text('delivery_channel').notNull().default('email'),
  /** The survey name members see on their panel's Surveys page. */
  memberTitle: text('member_title'),
  /** Points for an approved complete. Null: not set, so MADP only mails the survey. */
  memberPoints: integer('member_points'),
  /** Flag a complete for review when its LOI is under this share of the expected LOI. Null: no speeder flag. */
  speederPercent: integer('speeder_percent'),
  /** Automatic mode stops proposing and asks a person when more than this share of a batch is refused. */
  escalateRefusalPercent: integer('escalate_refusal_percent').notNull(),
  /** Sending inside a batch: this many at a time, every dripEveryMinutes. Null: the whole batch at once. */
  dripSize: integer('drip_size'),
  dripEveryMinutes: integer('drip_every_minutes'),
  /** Quiet hours by the policy's time zone (project) or each country's own (country). */
  quietHoursBy: text('quiet_hours_by').notNull().default('project'),
  /** Country code to time zone, for countries with more than one or to change the usual one. */
  marketTimezones: jsonb('market_timezones').notNull().default({}),
  /** Set when automatic mode escalated; it sends nothing new until a person saves the policy again. */
  escalatedAt: timestamp('escalated_at', { withTimezone: true }),
  escalationReason: text('escalation_reason'),
  version: integer('version').notNull().default(1),
  lastReviewAt: timestamp('last_review_at', { withTimezone: true }),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What MADP was last told about a project members were invited to: open, on hold or closed, and the survey name. MADP
 * keeps the members' Surveys page and waiting mails in step with it.
 */
export const madpProjectStates = pgTable('madp_project_states', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: tenantId(),
  /** open | hold | closed, as MADP confirmed it. Null: not confirmed yet. */
  state: text('state'),
  name: text('name'),
  /** Goes up with every try, so MADP can ignore a late older call. */
  version: integer('version').notNull().default(0),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  /** Why the last try did not get through. */
  error: text('error'),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
});

/** Tenant-wide kill switch: while halted nothing is sent, scheduled or reminded, in any mode. */
export const executionControls = pgTable('execution_controls', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'restrict' }),
  halted: boolean('halted').notNull().default(false),
  reason: text('reason'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invitationBatches = pgTable(
  'invitation_batches',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cellId: uuid('cell_id')
      .notNull()
      .references(() => quotaCells.id, { onDelete: 'cascade' }),
    size: integer('size').notNull(),
    status: text('status').notNull(),
    mode: text('mode').notNull(),
    policyVersion: integer('policy_version').notNull(),
    /** person or system */
    origin: text('origin').notNull(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    reason: text('reason'),
    blockedReason: text('blocked_reason'),
    authorized: integer('authorized').notNull().default(0),
    refused: integer('refused').notNull().default(0),
    sent: integer('sent').notNull().default(0),
    /** The press of Send it belongs to. Its size was typed by a person, so the policy's batch and daily sizes don't cut it. */
    sendId: uuid('send_id').references((): AnyPgColumn => surveySends.id, { onDelete: 'set null' }),
    /** Goes at night too, because the person chose so. */
    anyHour: boolean('any_hour').notNull().default(false),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('invitation_batches_send').on(t.sendId),
    index('invitation_batches_project').on(t.tenantId, t.projectId, t.createdAt.desc().nullsFirst()),
    index('invitation_batches_recent').on(t.tenantId, t.createdAt.desc().nullsFirst()),
    index('invitation_batches_due').on(t.status, t.scheduledAt),
  ],
);

/**
 * One press of Send: how many people of each quota, and whether they go at once, a few first, or in waves. The
 * people are picked at MADP right before each batch, so nobody has to hold or release anyone by hand.
 */
export const surveySends = pgTable(
  'survey_sends',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** full | soft | batches */
    style: text('style').notNull(),
    /** [{cellId, count, done?}]: `done` says in words why no more people go for that quota. */
    cells: jsonb('cells').notNull(),
    total: integer('total').notNull(),
    /** How many of the total may go by now: all, the soft launch's first part, or the waves so far. */
    released: integer('released').notNull(),
    waveSize: integer('wave_size'),
    everyMinutes: integer('every_minutes'),
    /** The rest goes as the client releases it at the source (SampTrek's soft launch or batches). */
    bySource: boolean('by_source').notNull().default(false),
    /** The person chose to send at night too. */
    anyHour: boolean('any_hour').notNull().default(false),
    memberPoints: integer('member_points').notNull(),
    /** running | waiting (soft launch: a person sends the rest) | done | stopped */
    status: text('status').notNull(),
    nextAt: timestamp('next_at', { withTimezone: true }),
    /** One worker at a time; a crashed one loses its turn when this passes. */
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    error: text('error'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('survey_sends_project').on(t.tenantId, t.projectId, t.createdAt.desc().nullsFirst()),
    uniqueIndex('survey_sends_one_open')
      .on(t.projectId)
      .where(sql`status in ('running', 'waiting')`),
  ],
);

/** One invitation per MADP reference per project, whatever batch, mode or retry led to it. */
export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cellId: uuid('cell_id')
      .notNull()
      .references(() => quotaCells.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => invitationBatches.id, { onDelete: 'cascade' }),
    ref: text('ref').notNull(),
    panel: text('panel').notNull(),
    countryCode: text('country_code').notNull(),
    madpInvitationId: text('madp_invitation_id').notNull(),
    /** adults | parents | teens: who this person was picked as. MADP checks consent by it. */
    audience: text('audience').notNull().default('adults'),
    /** Points this person was offered for a complete; a later policy change leaves it alone. */
    memberPoints: integer('member_points'),
    status: text('status').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    clickedAt: timestamp('clicked_at', { withTimezone: true }),
    /** Outbox: when MADP acknowledged the click event. Null with a click means it is still to be reported. */
    clickReportedAt: timestamp('click_reported_at', { withTimezone: true }),
    // Phase 5: derived from participation events, never set directly.
    startedAt: timestamp('started_at', { withTimezone: true }),
    /** complete | terminate | quota_full | quality_fail | duplicate | security_reject | partial | technical_error */
    outcome: text('outcome'),
    outcomeAt: timestamp('outcome_at', { withTimezone: true }),
    outcomeSource: text('outcome_source'),
    /** SampTrek's session id. */
    sessionRef: text('session_ref'),
    loiSeconds: integer('loi_seconds'),
    /** Final client decision from SampTrek: approved | rejected; null while pending. */
    approval: text('approval'),
    approvalAt: timestamp('approval_at', { withTimezone: true }),
    /** Outbox: when MADP acknowledged the current outcome. */
    outcomeReportedAt: timestamp('outcome_reported_at', { withTimezone: true }),
    /** Times a person invited this dropout again to finish the same survey (capped). */
    reinviteCount: integer('reinvite_count').notNull().default(0),
    lastReinvitedAt: timestamp('last_reinvited_at', { withTimezone: true }),
    /** Latest delivery report from MADP: sent | delivered | opened | bounced | complained | failed | dropped. */
    deliveryStatus: text('delivery_status'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    bouncedAt: timestamp('bounced_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('invitations_click_outbox')
      .on(t.tenantId, t.clickedAt)
      .where(sql`click_reported_at is null and clicked_at is not null`),
    uniqueIndex('invitations_project_ref').on(t.projectId, t.ref),
    index('invitations_batch').on(t.batchId),
    /** Recontact searches past participants by when they took part, and reinvites list a project's dropouts. */
    index('invitations_participated').on(t.tenantId, t.outcomeAt.desc().nullsFirst()),
    /** The same search by when they last did something, which is how the recontact page sorts. */
    index('invitations_last_active')
      .on(t.tenantId, sql`(coalesce(outcome_at, started_at, clicked_at)) desc`, t.id.desc().nullsFirst())
      .where(sql`clicked_at is not null`),
    /** Progress per quota: read before every batch, and on the project's pages. */
    index('invitations_cell_outcome').on(t.cellId, t.outcome),
    index('invitations_sent').on(t.tenantId, t.sentAt),
    index('invitations_started')
      .on(t.tenantId, t.startedAt)
      .where(sql`started_at is not null`),
    index('invitations_project_outcome').on(t.projectId, t.outcome),
    /** Autopilot scores a person by their history across this tenant's projects. */
    index('invitations_ref_history').on(t.tenantId, t.ref),
    index('invitations_madp_id').on(t.tenantId, t.madpInvitationId),
  ],
);

export const reminderJobs = pgTable(
  'reminder_jobs',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    /** pending → sent | cancelled | skipped | blocked */
    status: text('status').notNull().default('pending'),
    reason: text('reason'),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('reminder_jobs_attempt').on(t.invitationId, t.attempt),
    index('reminder_jobs_recent').on(t.tenantId, t.dueAt.desc().nullsFirst()),
    index('reminder_jobs_project').on(t.tenantId, t.projectId, t.status),
    index('reminder_jobs_due').on(t.status, t.dueAt),
  ],
);

/** Every hand-off to the delivery channel, once per idempotency key, so a retry never sends twice. */
export const deliveryAttempts = pgTable(
  'delivery_attempts',
  {
    id: id(),
    tenantId: tenantId(),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    /** accepted | unavailable */
    status: text('status').notNull(),
    detail: text('detail'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('delivery_attempts_key').on(t.tenantId, t.idempotencyKey)],
);

/** What the survey router did with each participation link: click, prefetch by a link scanner, or refusal. */
export const routerEvents = pgTable(
  'router_events',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id').references(() => invitations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    reason: text('reason'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('router_events_recent').on(t.tenantId, t.at.desc().nullsFirst())],
);

// ───────────────────────────── Phase 5: participation, quality, reconciliation, rewards ─────────────────────────────

/**
 * Append-only participation events from verified sources: SampTrek's signed S2S callbacks, its sessions API
 * (reconciliation) and Supply360's own router. One row per dedupe key, so a retry or replay is never counted twice.
 */
export const participationEvents = pgTable(
  'participation_events',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    /** samptrek_callback | samptrek_sessions | router */
    source: text('source').notNull(),
    verified: boolean('verified').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    dedupeKey: text('dedupe_key').notNull(),
    sessionRef: text('session_ref'),
    /** What the derivation did with it: applied | ignored (and why) | conflict. */
    effect: text('effect').notNull(),
    detail: jsonb('detail'),
  },
  (t) => [
    uniqueIndex('participation_events_key').on(t.tenantId, t.dedupeKey),
    index('participation_events_project').on(t.tenantId, t.projectId, t.receivedAt.desc().nullsFirst()),
    index('participation_events_invitation').on(t.invitationId, t.occurredAt),
  ],
);

/** Reviewable quality flags. A flag never rejects anyone by itself: a person accepts or dismisses it. */
export const qualityFlags = pgTable(
  'quality_flags',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: jsonb('detail').notNull(),
    /** open | accepted | dismissed */
    status: text('status').notNull().default('open'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewReason: text('review_reason'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('quality_flags_once').on(t.invitationId, t.kind),
    index('quality_flags_recent').on(t.tenantId, t.createdAt.desc().nullsFirst()),
    index('quality_flags_open').on(t.tenantId, t.status, t.createdAt.desc().nullsFirst()),
  ],
);

/** One reconciliation of a project against SampTrek's sessions: counts and the differences found. */
export const reconciliationRuns = pgTable(
  'reconciliation_runs',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    summary: jsonb('summary').notNull(),
    differences: jsonb('differences').notNull(),
    startedBy: uuid('started_by'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('reconciliation_runs_project').on(t.tenantId, t.projectId, t.startedAt.desc().nullsFirst()),
    index('reconciliation_runs_recent').on(t.tenantId, t.startedAt.desc().nullsFirst()),
  ],
);

/**
 * Reward events: one per complete the client decided on, handed to MADP, which has the panel add the points the member
 * was offered (approved) or none (rejected). Supply360 never credits a wallet; the panel's own ledger does.
 */
export const rewardEvents = pgTable(
  'reward_events',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    /** approved | rejected: the client's decision. */
    decision: text('decision').notNull().default('approved'),
    /** Points MADP confirmed. */
    points: integer('points'),
    /** pending | acknowledged | refused | unavailable | cancelled (the decision was taken back before it went) */
    status: text('status').notNull().default('pending'),
    detail: text('detail'),
    attempts: integer('attempts').notNull().default(0),
    /** Not handed over again before this, after MADP could not take it. */
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    createdAt: createdAt(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('reward_events_invitation').on(t.invitationId),
    index('reward_events_recent').on(t.tenantId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()),
    index('reward_events_project').on(
      t.tenantId,
      t.projectId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index('reward_events_status').on(t.tenantId, t.status),
  ],
);

/** Module 26: one SampIntel AI connection per tenant. Scoped service token, sealed; never a shared database. */
export const sampintelConnections = pgTable(
  'sampintel_connections',
  {
    id: id(),
    tenantId: tenantId(),
    mode: adapterMode('mode').notNull(),
    baseUrl: text('base_url'),
    tokenSealed: text('token_sealed'),
    enabled: boolean('enabled').notNull().default(false),
    lastCheckAt: timestamp('last_check_at', { withTimezone: true }),
    lastStatus: text('last_status'),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sampintel_tenant').on(t.tenantId)],
);

// ───────────────────────────── Phase 7: intelligence, Copilot and reports ─────────────────────────────

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/** Module 11: a delivery forecast as it was computed, with its inputs, so a past recommendation can be explained. */
export const deliveryPredictions = pgTable(
  'delivery_predictions',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    modelVersion: text('model_version').notNull(),
    risk: text('risk').notNull(),
    forecast: jsonb('forecast').notNull(),
    inputs: jsonb('inputs').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('delivery_predictions_project').on(t.tenantId, t.projectId, t.createdAt.desc().nullsFirst())],
);

/**
 * Module 24: every Copilot request, the typed query it became, the model version and the rationale. A consequential
 * action is only proposed here; a person with the right permission approves it, and the normal service then runs it.
 */
export const copilotInteractions = pgTable(
  'copilot_interactions',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id').notNull(),
    prompt: text('prompt').notNull(),
    intent: text('intent').notNull(),
    query: jsonb('query'),
    modelVersion: text('model_version').notNull(),
    rationale: text('rationale').notNull(),
    /** answered | proposed | approved | rejected | failed | refused */
    status: text('status').notNull(),
    action: jsonb('action'),
    result: jsonb('result'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('copilot_user').on(t.tenantId, t.userId, t.createdAt.desc().nullsFirst())],
);

/** Module 29: an asynchronous export. The file is kept until it expires, then removed by the scheduler. */
export const reportExports = pgTable(
  'report_exports',
  {
    id: id(),
    tenantId: tenantId(),
    requestedBy: uuid('requested_by').notNull(),
    kind: text('kind').notNull(),
    format: text('format').notNull(),
    filters: jsonb('filters').notNull().default({}),
    timezone: text('timezone').notNull().default('UTC'),
    /** queued | ready | failed | expired */
    status: text('status').notNull().default('queued'),
    rows: integer('rows'),
    fileName: text('file_name'),
    content: bytea('content'),
    error: text('error'),
    downloads: integer('downloads').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    index('report_exports_tenant').on(t.tenantId, t.createdAt.desc().nullsFirst()),
    index('report_exports_status').on(t.status, t.createdAt),
  ],
);

/**
 * A saved project setup (execution policy, allocation mode, cell criteria and caps, QA mode) that can be applied to
 * another project. It holds MADP criteria and numbers only: no references, people or prices.
 */
export const setupTemplates = pgTable(
  'setup_templates',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    description: text('description'),
    sourceProjectCode: text('source_project_code'),
    content: jsonb('content').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('setup_templates_name').on(t.tenantId, t.name)],
);

/**
 * Where a tenant's alerts go and which ones. Set on the Alerts screen, never in environment files. The SMTP password
 * and the chat webhook address are sealed, and both hosts must be public.
 */
export const alertSettings = pgTable('alert_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'restrict' }),
  emailEnabled: boolean('email_enabled').notNull().default(false),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port').notNull().default(587),
  /** true: TLS from the start (port 465); false: STARTTLS, which is required. */
  smtpSecure: boolean('smtp_secure').notNull().default(false),
  smtpUser: text('smtp_user'),
  smtpPasswordSealed: text('smtp_password_sealed'),
  fromAddress: text('from_address'),
  recipients: jsonb('recipients').notNull().default([]),
  webhookEnabled: boolean('webhook_enabled').notNull().default(false),
  webhookUrlSealed: text('webhook_url_sealed'),
  /** Alert groups to send: delivery, automation, quota_full, ir_drop, other. */
  categories: jsonb('categories').notNull().default(['delivery', 'automation', 'quota_full', 'ir_drop']),
  minSeverity: text('min_severity').notNull().default('warning'),
  irDropPoints: integer('ir_drop_points').notNull().default(15),
  digestEnabled: boolean('digest_enabled').notNull().default(false),
  digestHour: integer('digest_hour').notNull().default(9),
  digestTimezone: text('digest_timezone').notNull().default('Asia/Kolkata'),
  /** Local date of the last digest sent, so it goes once a day. */
  lastDigestOn: text('last_digest_on'),
  /** Notifications created before this are never sent out, so switching alerts on does not flood old news. */
  sendSince: timestamp('send_since', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row per notification and channel, so an alert is sent at most once there and failures are visible. */
export const alertDeliveries = pgTable(
  'alert_deliveries',
  {
    id: id(),
    tenantId: tenantId(),
    notificationId: uuid('notification_id').references(() => notifications.id, { onDelete: 'cascade' }),
    /** email | webhook */
    channel: text('channel').notNull(),
    /** alert | digest | test */
    kind: text('kind').notNull(),
    /** sent | failed | skipped */
    status: text('status').notNull(),
    attempts: integer('attempts').notNull().default(1),
    error: text('error'),
    subject: text('subject').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('alert_deliveries_once').on(t.notificationId, t.channel),
    index('alert_deliveries_tenant_at').on(t.tenantId, t.at.desc().nullsFirst()),
  ],
);

/** Conditions already alerted on (a cell that filled, an IR drop on a day), so each is raised once. */
export const alertMarks = pgTable(
  'alert_marks',
  {
    tenantId: tenantId(),
    key: text('key').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('alert_marks_key').on(t.tenantId, t.key)],
);

/**
 * The AI the Copilot may use to understand questions in any language and to answer in that language. Set on the
 * Copilot screen by the tenant. The key is sealed and the address must be public https. The model only ever turns
 * words into one of the Copilot's typed, read-only questions; the answer itself always comes from Supply360's data.
 */
export const copilotAi = pgTable('copilot_ai', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'restrict' }),
  kind: text('kind').notNull(),
  label: text('label').notNull(),
  baseUrl: text('base_url'),
  authStyle: text('auth_style').notNull().default('bearer'),
  model: text('model').notNull(),
  sealedKey: text('sealed_key'),
  enabled: boolean('enabled').notNull().default(false),
  timeoutMs: integer('timeout_ms').notNull().default(20_000),
  dailyLimit: integer('daily_limit').notNull().default(500),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Delivery reports MADP posts back (signed with the connection's client secret): one row per MADP event id, so a
 * retried callback is harmless. Member contacts never come with them.
 */
export const deliveryEvents = pgTable(
  'delivery_events',
  {
    id: id(),
    tenantId: tenantId(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => audienceConnections.id, { onDelete: 'cascade' }),
    eventId: text('event_id').notNull(),
    invitationId: uuid('invitation_id').references(() => invitations.id, { onDelete: 'cascade' }),
    madpInvitationId: text('madp_invitation_id').notNull(),
    messageId: text('message_id'),
    kind: text('kind').notNull(),
    channel: text('channel').notNull(),
    status: text('status').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('delivery_events_once').on(t.tenantId, t.connectionId, t.eventId),
    index('delivery_events_invitation').on(t.invitationId, t.occurredAt),
  ],
);

/** Nonces of MADP callbacks inside the 300-second window; a repeat is a replay. Old rows are pruned. */
export const madpCallbackNonces = pgTable(
  'madp_callback_nonces',
  {
    tenantId: tenantId(),
    nonce: text('nonce').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('madp_callback_nonces_once').on(t.tenantId, t.nonce)],
);

/**
 * Autopilot per project (off by default): sizes automatic-mode waves from the field deadline and the cell's
 * response rate, invites the most responsive members first, reinvites dropouts within the fixed limits, raises
 * behind-schedule alerts and pauses itself when quality drops. It only ever invites real members through MADP.
 */
export const autopilotSettings = pgTable('autopilot_settings', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: tenantId(),
  enabled: boolean('enabled').notNull().default(false),
  /** even | front_loaded */
  pace: text('pace').notNull().default('even'),
  maxWaveSize: integer('max_wave_size').notNull().default(500),
  /** Members whose past surveys failed quality this often are not invited by Autopilot. */
  excludeQualityFailPercent: integer('exclude_quality_fail_percent').notNull().default(50),
  autoReinvite: boolean('auto_reinvite').notNull().default(true),
  reinviteAfterHours: integer('reinvite_after_hours').notNull().default(48),
  behindAlertPercent: integer('behind_alert_percent').notNull().default(15),
  /** Autopilot pauses the project's waves when this share of the last day's outcomes is flagged or failed. */
  pauseQualityPercent: integer('pause_quality_percent').notNull().default(20),
  /** Set when Autopilot paused itself; a person saving the settings again clears it. */
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  pausedReason: text('paused_reason'),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  lastBehindAlertAt: timestamp('last_behind_alert_at', { withTimezone: true }),
  lastPlan: jsonb('last_plan'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** What Autopilot did and why, for the project's timeline. */
export const autopilotActions = pgTable(
  'autopilot_actions',
  {
    id: id(),
    tenantId: tenantId(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** wave | reinvite | behind_schedule | quality_pause | quota_reached | waiting */
    kind: text('kind').notNull(),
    summary: text('summary').notNull(),
    details: jsonb('details').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('autopilot_actions_project').on(t.tenantId, t.projectId, t.at.desc().nullsFirst())],
);

/**
 * A SampTrek Marketplace launch ("sample request", `GET /sample-requests`): the audience a SampTrek user built, the
 * markets and every planned wave (batch sizes per market). Supply360 matches its panel attributes to MADP, puts the
 * audience on the project's quota cells and raises the cells' targets as SampTrek releases each wave.
 */
export const sampleRequests = pgTable(
  'sample_requests',
  {
    id: id(),
    tenantId: tenantId(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => sourceConnections.id, { onDelete: 'restrict' }),
    /** SR-<project code>-01, unique per SampTrek organisation. */
    code: text('code').notNull(),
    sourceProjectCode: text('source_project_code').notNull(),
    /** The Supply360 project once SampTrek's project is imported. */
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    /** At SampTrek: OPEN, CANCELLED or COMPLETED. */
    sourceStatus: text('source_status').notNull(),
    launchType: text('launch_type').notNull(),
    /** SampTrek's audience: { key, segment, name }. */
    audience: jsonb('audience').notNull(),
    /** [{ panel, key, name, values[], quota, targets, min, max }]: panel keys and saved values as the panels store them. */
    attributes: jsonb('attributes').notNull(),
    /** [{ countryCode, completes, released, loi, ir, cpi, currency }] */
    markets: jsonb('markets').notNull(),
    /** [{ wave, released, releasedAt, markets: [{ countryCode, completes }] }]: every wave exactly as planned at SampTrek. */
    plan: jsonb('plan').notNull(),
    /** Waves SampTrek has released. */
    released: integer('released').notNull().default(0),
    /** Waves Supply360 has put on the project's cells. */
    applied: integer('applied').notNull().default(0),
    /** Completes per market put on the cells so far: { US: 40 }. */
    appliedCompletes: jsonb('applied_completes').notNull().default({}),
    appliedBy: text('applied_by'),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    /** Why the last automatic step did not go ahead (plain words), or null. */
    blocked: text('blocked'),
    contentHash: text('content_hash').notNull(),
    sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }).notNull(),
    receivedAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('sample_requests_code').on(t.tenantId, t.connectionId, t.code),
    index('sample_requests_project').on(t.projectId),
  ],
);

/**
 * How one panel attribute of SampTrek's catalogue matches a MADP attribute: the MADP key and, for each saved value,
 * the MADP values it stands for. `matchedBy` is `auto` (same name and values, found by Supply360) or `person`.
 */
export const attributeMatches = pgTable(
  'attribute_matches',
  {
    id: id(),
    tenantId: tenantId(),
    panel: text('panel').notNull(),
    sourceKey: text('source_key').notNull(),
    madpKey: text('madp_key').notNull(),
    values: jsonb('values').notNull(),
    matchedBy: text('matched_by').notNull(),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('attribute_matches_key').on(t.tenantId, t.panel, t.sourceKey)],
);

/**
 * A member's question about a survey, sent by MADP from a support ticket the member raised on their panel (29 Dec
 * 2026). No name, e-mail or phone: the invitation tells Supply360 the project and country. A person tells the client
 * and answers; MADP keeps the answer as a draft for its support team to send.
 */
export const surveyQuestions = pgTable(
  'survey_questions',
  {
    id: id(),
    tenantId: tenantId(),
    connectionId: uuid('connection_id').notNull(),
    madpQuestionId: text('madp_question_id').notNull(),
    madpInvitationId: text('madp_invitation_id').notNull(),
    invitationId: uuid('invitation_id').references(() => invitations.id, { onDelete: 'set null' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    countryCode: text('country_code'),
    panel: text('panel').notNull(),
    question: text('question').notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull(),
    /** new | client_told | answered */
    status: text('status').notNull().default('new'),
    clientNote: text('client_note'),
    clientToldBy: uuid('client_told_by'),
    clientToldAt: timestamp('client_told_at', { withTimezone: true }),
    answer: text('answer'),
    answeredBy: uuid('answered_by'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('survey_questions_madp').on(t.tenantId, t.madpQuestionId),
    index('survey_questions_status').on(t.tenantId, t.status, t.askedAt.desc().nullsFirst()),
  ],
);

/** Someone asking for an account. It becomes a user only when an admin approves it. */
export const accessRequests = pgTable(
  'access_requests',
  {
    id: id(),
    tenantId: tenantId(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    phone: text('phone'),
    designation: text('designation'),
    country: text('country'),
    note: text('note'),
    /** Argon2id. Removed when the request is decided. */
    passwordHash: text('password_hash'),
    /** SHA-256 of the token mailed to the address, where the workspace sends mail. */
    verifyHash: text('verify_hash'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /** Who it is at the OIDC server, for a request that came from there. Then there is no password. */
    oidcIssuer: text('oidc_issuer'),
    oidcSub: text('oidc_sub'),
    /** pending | approved | declined */
    status: text('status').notNull().default('pending'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    reason: text('reason'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('access_requests_pending')
      .on(t.tenantId, t.email)
      .where(sql`status = 'pending'`),
    index('access_requests_status').on(t.tenantId, t.status, t.createdAt.desc().nullsFirst()),
  ],
);

/** One-time links to choose a new password. Only the hash of the token is kept. */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** The admin who made the link; null when the person asked by e-mail. */
    createdBy: uuid('created_by'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('password_resets_token').on(t.tenantId, t.tokenHash),
    index('password_resets_user').on(t.tenantId, t.userId, t.createdAt.desc().nullsFirst()),
  ],
);

/** Questions from staff to the workspace's admins, with the conversation. */
export const supportRequests = pgTable(
  'support_requests',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    subject: text('subject').notNull(),
    page: text('page'),
    /** open | answered | closed */
    status: text('status').notNull().default('open'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index('support_requests_updated').on(t.tenantId, t.updatedAt.desc().nullsFirst())],
);
export const supportMessages = pgTable(
  'support_messages',
  {
    id: id(),
    tenantId: tenantId(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => supportRequests.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('support_messages_request').on(t.tenantId, t.requestId, t.createdAt)],
);

/** Messages from the contact form of the public website. They belong to the workspace that runs it (S360_SITE_TENANT). */
export const siteEnquiries = pgTable(
  'site_enquiries',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    company: text('company').notNull(),
    topic: text('topic').notNull(),
    message: text('message').notNull(),
    page: text('page').notNull(),
    /** new | answered */
    status: text('status').notNull().default('new'),
    createdAt: createdAt(),
  },
  (t) => [index('site_enquiries_recent').on(t.tenantId, t.createdAt.desc().nullsFirst())],
);

/** A workspace's own greeting messages, and its changes to the built-in ones (contracts BUILT_IN_GREETINGS). */
export const greetingMessages = pgTable(
  'greeting_messages',
  {
    id: id(),
    tenantId: tenantId(),
    /** The built-in message this one replaces; null for one's own. */
    builtIn: text('built_in'),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    line: text('line').notNull().default(''),
    /** ISO dates. */
    fromDay: text('from_day'),
    toDay: text('to_day'),
    yearly: boolean('yearly').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('greeting_messages_built_in').on(t.tenantId, t.builtIn)],
);

/** What a person was greeted with, so nothing comes twice. */
export const greetingsSeen = pgTable(
  'greetings_seen',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    /** What it was about, such as the day or the project: unique for a person. */
    key: text('key').notNull(),
    messageId: text('message_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('greetings_seen_key').on(t.tenantId, t.userId, t.key),
    index('greetings_seen_user').on(t.tenantId, t.userId, t.createdAt.desc().nullsFirst()),
  ],
);

/** A person's own choices about greetings (contracts GreetingPrefs). */
export const greetingPrefs = pgTable(
  'greeting_prefs',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    tenantId: tenantId(),
    prefs: jsonb('prefs').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('greeting_prefs_tenant').on(t.tenantId)],
);

/*
 * The Samp360 DIY Console (docs/console.md). Its own tables have no tenant: only the role s360_console may read them,
 * and the app's role gets no more than it needs to keep to a plan (0047_console_access.sql).
 */
export const plans = pgTable('plans', {
  id: id(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  /** active | archived. An archived plan stays with the workspaces that have it. */
  status: text('status').notNull().default('active'),
  currency: text('currency').notNull(),
  monthlyPrice: numeric('monthly_price', { precision: 12, scale: 2, mode: 'number' }),
  yearlyPrice: numeric('yearly_price', { precision: 12, scale: 2, mode: 'number' }),
  trialDays: integer('trial_days').notNull().default(0),
  userLimit: integer('user_limit'),
  /** contracts FEATURES */
  features: text('features').array().notNull(),
  /** For the websites: shown in place of a price, selling points, whether it is shown at all, and where. */
  priceText: text('price_text').notNull().default(''),
  points: text('points').array().notNull().default([]),
  public: boolean('public').notNull().default(false),
  highlighted: boolean('highlighted').notNull().default(false),
  position: integer('position').notNull().default(0),
  createdAt: createdAt(),
});

/** What a workspace may use. No row, or no plan, means everything and no limit, as before there were plans. */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: id(),
    tenantId: tenantId(),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'restrict' }),
    startsOn: date('starts_on', { mode: 'string' }),
    trialEndsOn: date('trial_ends_on', { mode: 'string' }),
    endsOn: date('ends_on', { mode: 'string' }),
    cancelled: boolean('cancelled').notNull().default(false),
    userLimit: integer('user_limit'),
    featuresOn: text('features_on').array().notNull().default([]),
    featuresOff: text('features_off').array().notNull().default([]),
    note: text('note').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('subscriptions_tenant').on(t.tenantId), index('subscriptions_plan').on(t.planId)],
);

/** Features switched off for every workspace. */
export const platformFeaturesOff = pgTable('platform_features_off', {
  feature: text('feature').primaryKey(),
  since: timestamp('since', { withTimezone: true }).notNull().defaultNow(),
});

export const consoleAdmins = pgTable('console_admins', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  status: text('status').notNull().default('active'),
  /** Argon2id. Null until the person has chosen one with their link. */
  passwordHash: text('password_hash'),
  totpSecret: text('totp_secret'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  totpLastStep: bigint('totp_last_step', { mode: 'number' }),
  failedSignIns: integer('failed_sign_ins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
  /** SHA-256 of the one-time link to choose a password. */
  linkHash: text('link_hash').unique(),
  linkExpiresAt: timestamp('link_expires_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const consoleSessions = pgTable(
  'console_sessions',
  {
    id: id(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => consoleAdmins.id, { onDelete: 'cascade' }),
    /** password: the code is still owed; full: signed in; launch: only a code of the Master Console, not yet used. */
    stage: text('stage').notNull(),
    /** SHA-256 of the code that opens the Console from the Master Console, once. */
    launchHash: text('launch_hash').unique(),
    /** Who opened it there, for the log. */
    launchedBy: text('launched_by'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('console_sessions_admin').on(t.adminId)],
);

/** Append-only. Also the history of every subscription. */
export const consoleAudit = pgTable(
  'console_audit',
  {
    id: id(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    adminId: uuid('admin_id'),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    /** Not called tenant_id: these rows belong to the Console, not to the workspace. */
    workspaceId: uuid('workspace_id').references(() => tenants.id, { onDelete: 'restrict' }),
    target: text('target'),
    reason: text('reason'),
    before: jsonb('before'),
    after: jsonb('after'),
    ip: text('ip'),
    correlationId: text('correlation_id'),
  },
  (t) => [
    index('console_audit_at').on(t.at.desc().nullsFirst(), t.id.desc().nullsFirst()),
    index('console_audit_workspace').on(t.workspaceId, t.at.desc().nullsFirst()),
  ],
);

export const consoleSettings = pgTable('console_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** Only for mail: the password of the mail server. */
  secretSealed: text('secret_sealed'),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** From a workspace's admins to the Samp360 DIY team. Questions from staff to their own admins are support_requests. */
export const platformTickets = pgTable(
  'platform_tickets',
  {
    id: id(),
    tenantId: tenantId(),
    number: integer('number').generatedAlwaysAsIdentity({ startWith: 1001 }).unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    category: text('category').notNull(),
    subject: text('subject').notNull(),
    status: text('status').notNull().default('new'),
    priority: text('priority').notNull().default('normal'),
    assignedTo: uuid('assigned_to').references(() => consoleAdmins.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index('platform_tickets_updated').on(t.tenantId, t.updatedAt.desc().nullsFirst())],
);
export const platformTicketMessages = pgTable(
  'platform_ticket_messages',
  {
    id: id(),
    tenantId: tenantId(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => platformTickets.id, { onDelete: 'cascade' }),
    /** One of the two: a person of the workspace, or a Console admin. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    adminId: uuid('admin_id').references(() => consoleAdmins.id, { onDelete: 'set null' }),
    author: text('author').notNull(),
    fromTeam: boolean('from_team').notNull(),
    /** A note between Console admins. The database hides it from the app's role. */
    internal: boolean('internal').notNull().default(false),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('platform_ticket_messages_ticket').on(t.tenantId, t.ticketId, t.createdAt)],
);

/** Mail of the platform itself, sent by the Console's mail server. Without links or secrets: those are made when it goes. */
export const consoleMails = pgTable(
  'console_mails',
  {
    id: id(),
    /** contracts AUTOMATIC_MAILS */
    kind: text('kind').notNull(),
    /** The workspace whose one invitation this is. Unique, so it can never go twice. */
    invitationFor: uuid('invitation_for')
      .unique()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    workspaceId: uuid('workspace_id').references(() => tenants.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    toAddress: text('to_address').notNull(),
    subject: text('subject'),
    body: text('body'),
    /** A page of the app, for the button. */
    path: text('path'),
    /** queued | sent | failed | skipped */
    status: text('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    nextAt: timestamp('next_at', { withTimezone: true }).notNull().defaultNow(),
    detail: text('detail'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    index('console_mails_waiting')
      .on(t.nextAt)
      .where(sql`status = 'queued'`),
    index('console_mails_recent').on(t.createdAt.desc().nullsFirst()),
  ],
);

/** Results of changes asked for by the Master Samp Console, by its command id, so that asking again changes nothing. */
export const masterCommands = pgTable('master_commands', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  result: jsonb('result').notNull(),
  createdAt: createdAt(),
});

/** Requests of the Master Samp Console that were used already, so none counts twice. */
export const masterRequestIds = pgTable('master_request_ids', {
  jti: text('jti').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** Who an account is at the OIDC server of Samp360 DIY: issuer and subject, never just an e-mail address. */
export const userIdentities = pgTable(
  'user_identities',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    issuer: text('issuer').notNull(),
    sub: text('sub').notNull(),
    /** Suspended everywhere by the Master Console. Lifting it leaves the account's own status alone. */
    blocked: boolean('blocked').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('user_identities_person').on(t.tenantId, t.issuer, t.sub),
    uniqueIndex('user_identities_user').on(t.userId),
    index('user_identities_sub').on(t.issuer, t.sub),
  ],
);

/** A sign-in through the OIDC server that is under way, for ten minutes at most. */
export const oidcAttempts = pgTable('oidc_attempts', {
  id: id(),
  /** SHA-256 of the cookie of the browser that started it. */
  browserHash: text('browser_hash').notNull().unique(),
  state: text('state').notNull(),
  nonce: text('nonce').notNull(),
  verifier: text('verifier').notNull(),
  button: text('button'),
  /** enter: sign in; link: connect it to the account that is signed in already. */
  purpose: text('purpose').notNull().default('enter'),
  /** A page of this app to go to afterwards. */
  returnTo: text('return_to'),
  /** Set once the OIDC server has confirmed who it is: contracts OidcPerson. */
  identity: jsonb('identity'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
/** How sign-ins through the OIDC server ended, for the Console. Kept for 30 days. */
export const oidcSignIns = pgTable(
  'oidc_sign_ins',
  {
    id: id(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    email: text('email'),
    button: text('button'),
    result: text('result').notNull(),
    detail: text('detail'),
  },
  (t) => [index('oidc_sign_ins_at').on(t.at.desc().nullsFirst())],
);

/** The last word of the Master Console on a person, kept also before any account is linked. */
export const identityStates = pgTable(
  'identity_states',
  {
    issuer: text('issuer').notNull(),
    sub: text('sub').notNull(),
    active: boolean('active').notNull(),
    /** When it was said there. An older message changes nothing. */
    at: timestamp('at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.issuer, t.sub] })],
);

/** A client asks what a project would cost; the Samp360 DIY team answers; the client confirms or declines the launch. */
export const priceRequests = pgTable(
  'price_requests',
  {
    id: id(),
    tenantId: tenantId(),
    number: integer('number').generatedAlwaysAsIdentity({ startWith: 1001 }).unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    details: text('details').notNull(),
    countries: text('countries').array().notNull(),
    completes: integer('completes').notNull(),
    minutes: integer('minutes').notNull(),
    neededBy: date('needed_by', { mode: 'string' }),
    /** contracts PRICE_STATES */
    status: text('status').notNull().default('asked'),
    price: numeric('price', { precision: 14, scale: 2, mode: 'number' }),
    currency: text('currency'),
    /** What the team wrote with the price, or why it cannot offer one. */
    teamNote: text('team_note'),
    validUntil: date('valid_until', { mode: 'string' }),
    pricedAt: timestamp('priced_at', { withTimezone: true }),
    /** What the client wrote when deciding. */
    clientNote: text('client_note'),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index('price_requests_updated').on(t.tenantId, t.updatedAt.desc().nullsFirst())],
);
