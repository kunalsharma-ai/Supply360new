import { createServer, type Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureSessions } from '../src/ingestion/samptrek/fixture.js';
import { REASON_TEXT } from '../src/execution/execution.service.js';
import { FieldworkService } from '../src/fieldwork/fieldwork.service.js';
import { signMadp } from '../src/audience/madp/signing.js';
import { madpConnection, prepareAudience, quotas, type Cell } from './audience-setup.js';
import { PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

/**
 * MADP invitation sending (the endpoint agreed in the MADP brief), MADP's signed delivery reports, and Autopilot:
 * paced waves, best responders first, quality pause, behind-schedule alert, automatic reinvites. A local stub
 * stands in for MADP and verifies Samp360 DIY's signature exactly as MADP does.
 */
let h: Harness;
const csrf = { 'x-s360-csrf': '1' };
type Agent = Awaited<ReturnType<typeof signIn>>['agent'];
let admin: Agent;
let pid: string;
let src: string;
let cells: Cell[];
let liveId: string;
const CLIENT = 's360_test_client';
const SECRET = 'madp-secret-for-the-test-only-0002';

const db = async <T extends pg.QueryResultRow>(q: string, p: unknown[] = []) => {
  const c = new pg.Client({ connectionString: h.adminUrl });
  await c.connect();
  try {
    return (await c.query<T>(q, p)).rows;
  } finally {
    await c.end();
  }
};

/** Copies a row with some columns changed, whatever columns the table has today. */
async function cloneRow(table: string, id: string, over: Record<string, unknown>) {
  const cols = (
    await db<{ c: string }>(
      "select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name <> 'id' order by ordinal_position",
      [table],
    )
  ).map((x) => x.c);
  const params: unknown[] = [id];
  const sel = cols.map((c) => {
    if (!(c in over)) return `"${c}"`;
    params.push(over[c]);
    return `$${params.length}`;
  });
  const q = `insert into ${table} (${cols.map((c) => `"${c}"`).join(', ')}) select ${sel.join(', ')} from ${table} where id = $1 returning id`;
  return (await db<{ id: string }>(q, params))[0]!.id;
}

// ── a MADP stand-in ──────────────────────────────────────────────────────────
interface SendBody {
  projectRef: string;
  survey: { name?: string; loiMinutes?: number; closesAt?: string };
  deliveries: { invitationId: string; kind: string; channel: string; link: string; points?: number }[];
}
const stub = {
  mode: 'queue' as 'queue' | 'paused' | 'full' | 'missing',
  refuseFirst: false,
  rewards: 'missing' as 'missing' | 'done' | 'refuse',
  state: 'missing' as 'missing' | 'ok' | 'down',
  told: [] as { projectRef: string; state: string; name?: string; version: number }[],
  decisions: [] as { invitationId: string; decision: string }[],
  answers: [] as { id: string; answer: string }[],
  calls: [] as { body: SendBody; key: string | undefined; signed: boolean }[],
};
let server: Server;
let port = 0;
function startStub() {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const path = req.url!.split('?')[0]!;
      const sig = signMadp(
        SECRET,
        String(req.headers['x-madp-timestamp']),
        String(req.headers['x-madp-nonce']),
        req.method!,
        path,
        raw,
      );
      const signed = sig === req.headers['x-madp-signature'] && req.headers['x-madp-client'] === CLIENT;
      if (signed && path === '/api/v1/supply360/consent/check') {
        const { refs } = JSON.parse(raw) as { refs: string[] };
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(
          JSON.stringify({
            purpose: 'survey_invitation',
            results: refs.map((ref) => ({ ref, panel: 't2o', consent: 'granted', eligible: true })),
            unknownRefs: [],
          }),
        );
      }
      if (signed && path === '/api/v1/supply360/participation/events') {
        const { events } = JSON.parse(raw) as { events: unknown[] };
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ accepted: events.length, duplicates: 0, unknownInvitations: 0 }));
      }
      if (signed && path === '/api/v1/supply360/projects/state' && stub.state !== 'missing') {
        if (stub.state === 'down') {
          res.writeHead(503, { 'content-type': 'application/json' });
          return res.end('{}');
        }
        const b = JSON.parse(raw) as (typeof stub.told)[number];
        if (b.projectRef === `s360:${pid}`) stub.told.push(b); // other tests' copies of the project are told too
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ projectRef: b.projectRef, state: b.state, version: b.version, applied: true }));
      }
      const qa = /^\/api\/v1\/supply360\/questions\/([0-9a-f-]{36})\/answer$/.exec(path);
      if (signed && qa) {
        stub.answers.push({ id: qa[1]!, answer: (JSON.parse(raw) as { answer: string }).answer });
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ questionId: qa[1], state: 'draft_for_agent' }));
      }
      if (signed && path === '/api/v1/supply360/rewards' && stub.rewards !== 'missing') {
        const { decisions } = JSON.parse(raw) as { decisions: typeof stub.decisions };
        stub.decisions.push(...decisions);
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(
          JSON.stringify({
            results: decisions.map((d) =>
              stub.rewards === 'refuse'
                ? { invitationId: d.invitationId, status: 'refused', points: 0, reason: 'points_over_limit' }
                : { invitationId: d.invitationId, status: 'done', points: d.decision === 'approve' ? 150 : 0 },
            ),
          }),
        );
      }
      if (!signed || path !== '/api/v1/supply360/invitations/send' || stub.mode === 'missing') {
        res.writeHead(signed ? 404 : 401, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ message: signed ? 'Not Found' : 'bad signature' }));
      }
      const body = JSON.parse(raw) as SendBody;
      stub.calls.push({ body, key: req.headers['idempotency-key'] as string | undefined, signed });
      const paused = stub.mode === 'paused';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          paused,
          results: body.deliveries.map((d) =>
            paused || stub.mode === 'full'
              ? { invitationId: d.invitationId, status: 'refused', reason: 'sending_off' }
              : stub.refuseFirst && d === body.deliveries[0]
                ? { invitationId: d.invitationId, status: 'refused', reason: 'no_consent' }
                : { invitationId: d.invitationId, status: 'queued', messageId: `msg-${d.invitationId}` },
          ),
        }),
      );
    });
  });
  return new Promise<void>((ok) =>
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as { port: number }).port;
      ok();
    }),
  );
}

const BASE = {
  mode: 'manual',
  batchSize: 10,
  dailyMax: 10_000,
  reviewIntervalMinutes: 5,
  quietStartHour: 0,
  quietEndHour: 0,
  timezone: 'UTC',
  reminderOffsetsHours: [24],
  allowedPanels: ['t2o'],
  linkValidDays: 7,
  escalateRefusalPercent: 90,
  reason: 'test policy',
};
const policy = (over: Record<string, unknown> = {}) =>
  admin
    .put(`/api/v1/projects/${pid}/execution/policy`)
    .set(csrf)
    .send({ ...BASE, ...over });
const batch = (cellId: string, size: number) =>
  admin.post(`/api/v1/projects/${pid}/batches`).set(csrf).send({ cellId, size, reason: 'test batch' });
const tick = () => admin.post('/api/v1/execution/tick').set(csrf).send({});
const autopilot = (over: Record<string, unknown> = {}) =>
  admin
    .put(`/api/v1/projects/${pid}/autopilot`)
    .set(csrf)
    .send({ enabled: true, maxWaveSize: 5, reason: 'grow real completes', ...over });
const female = () => cells.find((c) => c.name === 'Female')!;
const male = () => cells.find((c) => c.name === 'Male')!;

function report(
  events: Record<string, unknown>[],
  o: { nonce?: string; secret?: string; ts?: number; questions?: Record<string, unknown>[] } = {},
) {
  const path = `/api/v1/integrations/madp/acme/${liveId}/delivery-events`;
  const raw = JSON.stringify(o.questions ? { events, questions: o.questions } : { events });
  const ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  const nonce = o.nonce ?? randomBytes(12).toString('base64url');
  return h.http
    .post(path)
    .set('content-type', 'application/json')
    .set('x-madp-client', CLIENT)
    .set('x-madp-timestamp', ts)
    .set('x-madp-nonce', nonce)
    .set('x-madp-signature', signMadp(o.secret ?? SECRET, ts, nonce, 'POST', path, raw))
    .send(raw);
}

beforeAll(async () => {
  await startStub();
  h = await startHarness();
  await tenant(h, 'acme');
  ({ agent: admin } = await signIn(h, 'acme', 'admin@acme.example.invalid'));
  const s = await admin
    .post('/api/v1/sources')
    .set(csrf)
    .send({ kind: 'samptrek', name: 'SampTrek (FIXTURE)', mode: 'fixture', vendorCode: 'S360' });
  src = s.body.id;
  await admin.post(`/api/v1/sources/${s.body.id}/sync`).set(csrf).send({ full: true });
  pid = (await admin.get('/api/v1/projects')).body.items.find(
    (x: { projectCode: string }) => x.projectCode === 'PRX10001',
  ).id;
  const d = (await admin.get(`/api/v1/projects/${pid}`)).body;
  for (const m of d.markets)
    await admin
      .put(`/api/v1/projects/${pid}/markets/${m.countryCode}/entry-link`)
      .set(csrf)
      .send({ entryUrl: `https://st.example/s/${m.countryCode}?uid=[UID]` });
  const act = (action: string) =>
    admin.post(`/api/v1/projects/${pid}/lifecycle`).set(csrf).send({ action, reason: 'test' });
  await act('mark_ready');
  await madpConnection(admin);
  await prepareAudience(admin, pid, 400, 120);
  expect((await act('launch')).body.lifecycle).toBe('live');
  cells = (await quotas(admin, pid)).cells;
  // People are held through the FIXTURE connection; delivery goes through the newest connection: LIVE, the stub.
  const live = await admin
    .post('/api/v1/audience/connections')
    .set(csrf)
    .send({
      name: 'MADP (LIVE stub)',
      mode: 'live',
      baseUrl: `http://127.0.0.1:${port}`,
      clientId: CLIENT,
      secret: SECRET,
    });
  expect(live.status).toBe(201);
  liveId = live.body.id;
  expect((await policy()).status).toBe(200);
});
afterAll(async () => {
  await h?.close();
  server?.close();
});

describe('sending through MADP', () => {
  it('hands invitations to MADP signed, with the link and survey length only', async () => {
    const before = stub.calls.length;
    const first = await batch(female().id, 6);
    expect(first.body).toMatchObject({ status: 'sent', sent: 6 });
    const call = stub.calls[before]!;
    expect(call.signed).toBe(true);
    expect(call.key).toMatch(/^s360-send-[0-9a-f]{40}$/);
    expect(call.body.projectRef).toBe(`s360:${pid}`);
    expect(call.body.deliveries).toHaveLength(6);
    for (const d of call.body.deliveries) {
      expect(d).toMatchObject({ kind: 'invitation', channel: 'email' });
      expect(d.link).toMatch(/\/api\/v1\/i\/acme\/[A-Za-z0-9_-]{44}$/);
    }
    // No MADP reference, e-mail address or name ever goes back to MADP in the hand-off.
    expect(JSON.stringify(call.body)).not.toMatch(/@|ref_/);
    const msg = await db<{ detail: string }>(
      'select a.detail from delivery_attempts a join invitations i on i.id = a.invitation_id where i.batch_id = $1',
      [first.body.id],
    );
    expect(msg).toHaveLength(6);
    expect(msg.every((m) => m.detail.startsWith('msg-'))).toBe(true);
  });

  it('keeps a person MADP turns away apart and sends the rest', async () => {
    stub.refuseFirst = true;
    const b = await batch(male().id, 4);
    stub.refuseFirst = false;
    expect(b.body).toMatchObject({ status: 'sent', sent: 3 });
    const refused = await db<{ status: string; delivery_status: string }>(
      "select status, delivery_status from invitations where batch_id = $1 and status <> 'sent'",
      [b.body.id],
    );
    expect(refused).toEqual([{ status: 'delivery_refused', delivery_status: 'dropped' }]);
    const [att] = await db<{ status: string; detail: string }>(
      "select a.status, a.detail from delivery_attempts a join invitations i on i.id = a.invitation_id where i.batch_id = $1 and a.status = 'refused'",
      [b.body.id],
    );
    expect(att).toEqual({ status: 'refused', detail: 'no_consent' });
  });

  it('waits while MADP sending is switched off, then goes once it is on', async () => {
    stub.mode = 'paused';
    const b = await batch(female().id, 3);
    expect(b.body).toMatchObject({ status: 'sending', blockedReason: 'madp_paused', sent: 0 });
    stub.mode = 'queue';
    await tick();
    const [row] = await db<{ status: string; sent: number }>(
      'select status, sent from invitation_batches where id = $1',
      [b.body.id],
    );
    expect(row).toMatchObject({ status: 'sent', sent: 3 });
  });

  it("says the panel's mail limit is reached, not that sending is off, and carries on by itself", async () => {
    stub.mode = 'full';
    const b = await batch(female().id, 2);
    expect(b.body).toMatchObject({ status: 'sending', blockedReason: 'madp_limit', sent: 0 });
    expect(REASON_TEXT.madp_limit).toMatch(/mail limit for today is reached.*go by themselves/);
    stub.mode = 'queue';
    await tick();
    const [row] = await db<{ status: string; sent: number; blocked_reason: string | null }>(
      'select status, sent, blocked_reason from invitation_batches where id = $1',
      [b.body.id],
    );
    expect(row).toEqual({ status: 'sent', sent: 2, blocked_reason: null });
  });

  it('stops as blocked, and tells a person, when MADP has no send endpoint', async () => {
    stub.mode = 'missing';
    const b = await batch(female().id, 2);
    expect(b.body).toMatchObject({ status: 'blocked', blockedReason: 'delivery_unavailable', sent: 0 });
    const n = (await admin.get('/api/v1/notifications')).body.items;
    expect(
      n.some(
        (x: { kind: string; body: string }) => x.kind === 'execution.batch_blocked' && /send endpoint/.test(x.body),
      ),
    ).toBe(true);
    stub.mode = 'queue';
  });
});

describe('delivery reports from MADP', () => {
  let inv: { id: string; madp: string }[];
  beforeAll(async () => {
    inv = await db<{ id: string; madp: string }>(
      "select id, madp_invitation_id madp from invitations where project_id = $1 and status = 'sent' order by created_at limit 3",
      [pid],
    );
  });
  const ev = (i: { madp: string }, status: string, n = 1) => ({
    eventId: `ev-${i.madp}-${status}-${n}`,
    invitationId: i.madp,
    messageId: `msg-${i.madp}`,
    kind: 'invitation',
    channel: 'email',
    status,
    occurredAt: new Date().toISOString(),
  });

  it('shows the callback URL to give MADP on the LIVE connection', async () => {
    const c = (await admin.get('/api/v1/audience/connections')).body.items.find((x: { id: string }) => x.id === liveId);
    expect(c.deliveryEventsUrl).toMatch(new RegExp(`/api/v1/integrations/madp/acme/${liveId}/delivery-events$`));
  });

  it('records delivered and opened, never moves back, and counts a repeat once', async () => {
    const r = await report([ev(inv[0]!, 'opened'), ev(inv[0]!, 'delivered'), ev(inv[1]!, 'delivered')]);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ accepted: 3, duplicates: 0, unknownInvitations: 0 });
    const again = await report([ev(inv[1]!, 'delivered')]);
    expect(again.body).toMatchObject({ accepted: 0, duplicates: 1 });
    const rows = await db<{ id: string; delivery_status: string; opened_at: Date | null; delivered_at: Date | null }>(
      'select id, delivery_status, opened_at, delivered_at from invitations where id = any($1::uuid[])',
      [inv.map((i) => i.id)],
    );
    const a = rows.find((x) => x.id === inv[0]!.id)!;
    expect(a.delivery_status).toBe('opened');
    expect(a.opened_at).not.toBeNull();
    expect(a.delivered_at).not.toBeNull();
  });

  it('a bounce stops the pending reminders of that invitation', async () => {
    const r = await report([ev(inv[2]!, 'bounced')]);
    expect(r.body.accepted).toBe(1);
    const rem = await db<{ status: string; reason: string }>(
      'select status, reason from reminder_jobs where invitation_id = $1',
      [inv[2]!.id],
    );
    expect(rem.length).toBeGreaterThan(0);
    expect(rem.every((x) => x.status === 'cancelled' && x.reason === 'bounced')).toBe(true);
  });

  it('refuses a wrong signature, a replayed nonce, an old timestamp and an unknown connection', async () => {
    expect((await report([ev(inv[0]!, 'opened', 2)], { secret: 'not-the-secret-000000000000000000' })).status).toBe(
      401,
    );
    const nonce = randomBytes(12).toString('base64url');
    expect((await report([ev(inv[0]!, 'opened', 3)], { nonce })).status).toBe(200);
    expect((await report([ev(inv[0]!, 'opened', 4)], { nonce })).status).toBe(401);
    expect((await report([ev(inv[0]!, 'opened', 5)], { ts: Math.floor(Date.now() / 1000) - 900 })).status).toBe(401);
    const r = await h.http
      .post(`/api/v1/integrations/madp/acme/00000000-0000-4000-8000-000000000000/delivery-events`)
      .set('content-type', 'application/json')
      .send('{}');
    expect(r.status).toBe(404);
  });
});

describe("members' survey questions from MADP", () => {
  const QID = '0f0e0d0c-0b0a-4908-8706-050403020100';
  let inv: { id: string; madp: string; country: string };
  const question = (id = QID) => ({
    eventId: `madp-question-${id}`,
    questionId: id,
    invitationId: inv.madp,
    projectRef: `s360:${pid}`,
    panel: 't2o',
    question: 'The survey asks for my car model but I have none. What should I choose?',
    askedAt: new Date().toISOString(),
  });
  beforeAll(async () => {
    const rows = await db<{ id: string; madp: string; country: string }>(
      "select id, madp_invitation_id madp, country_code country from invitations where project_id = $1 and status = 'sent' limit 1",
      [pid],
    );
    inv = rows[0]!;
  });
  it('arrive signed with the delivery reports, once, tied to the project and country, without contacts', async () => {
    const r = await report([], { questions: [question()] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ questions: 1 });
    expect((await report([], { questions: [question()] })).body).toMatchObject({ questions: 0 });
    expect((await report([], { questions: [question()], secret: 'wrong-secret-wrong-secret' })).status).toBe(401);
    expect((await report([])).status).toBe(400);
    const list = (await admin.get('/api/v1/survey-questions?status=new')).body;
    expect(list.counts).toMatchObject({ new: 1 });
    expect(list.items[0]).toMatchObject({
      project: { id: pid },
      countryCode: inv.country,
      panel: 't2o',
      status: 'new',
      question: expect.stringContaining('car model'),
    });
  });
  it('a person notes what the client was told, then answers; MADP gets the answer as a draft', async () => {
    const [q] = (await admin.get(`/api/v1/survey-questions?project=${pid}`)).body.items;
    const n = await admin
      .put(`/api/v1/survey-questions/${q.id}/client`)
      .set(csrf)
      .send({ clientNote: 'Told the client: no car option; they add "None".' });
    expect(n.body).toMatchObject({ status: 'client_told' });
    const a = await admin
      .post(`/api/v1/survey-questions/${q.id}/answer`)
      .set(csrf)
      .send({ answer: 'Please choose "Other". Thank you for telling us.' });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ status: 'answered', madp: 'draft_for_agent' });
    expect(stub.answers.at(-1)).toEqual({ id: QID, answer: 'Please choose "Other". Thank you for telling us.' });
    const after = (await admin.get('/api/v1/survey-questions?status=answered')).body.items[0];
    expect(after).toMatchObject({
      clientNote: expect.stringContaining('client'),
      answer: expect.stringContaining('Other'),
    });
  });
});

describe('Autopilot', () => {
  it('is off by default and needs automatic mode before it can be turned on', async () => {
    const v = (await admin.get(`/api/v1/projects/${pid}/autopilot`)).body;
    expect(v).toMatchObject({ status: 'off', canRun: false });
    expect(v.settings.enabled).toBe(false);
    expect(v.limits.join(' ')).toMatch(/never creates respondents/);
    const r = await autopilot();
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('needs_auto_mode');
  });

  it('invites the most responsive members first and skips people with repeated quality failures', async () => {
    const held = await db<{ ref: string }>(
      `select r.ref from reserved_refs r where r.cell_id = $1 and r.expires_at > now()
         and not exists (select 1 from invitations i where i.project_id = r.project_id and i.ref = r.ref) order by r.ref`,
      [female().id],
    );
    const bad = held[0]!.ref; // first in the plain order
    const good = held.at(-1)!.ref; // last in the plain order
    // History in another project of the same tenant: the good one completed, the bad one failed quality twice.
    const other = {
      id: await cloneRow('projects', pid, {
        source_project_id: 'history-1',
        project_code: 'HIST1',
        lifecycle: 'closed',
      }),
    };
    const cell = { id: await cloneRow('quota_cells', female().id, { project_id: other.id, source_cell_id: 'hist' }) };
    const [b] = await db<{ id: string }>(
      `insert into invitation_batches (tenant_id, project_id, cell_id, size, status, mode, policy_version, origin)
       select tenant_id, $1, $2, 3, 'sent', 'manual', 1, 'person' from projects where id = $1 returning id`,
      [other.id, cell.id],
    );
    const hist = (ref: string, outcome: string, n: number) =>
      db(
        `insert into invitations (tenant_id, project_id, cell_id, batch_id, ref, panel, country_code, madp_invitation_id, status, sent_at, clicked_at, outcome, outcome_at, expires_at)
         select tenant_id, $1, $2, $3, $4, 't2o', 'US', $5, 'sent', now() - interval '20 days', now() - interval '20 days', $6, now() - interval '19 days', now()
         from projects where id = $1`,
        [other.id, cell.id, b!.id, `${ref}`, `hist-${ref}-${n}`, outcome],
      );
    await hist(good, 'complete', 1);
    // Two failures need two projects (one invitation per person per project).
    await hist(bad, 'quality_fail', 1);
    const other2 = {
      id: await cloneRow('projects', pid, {
        source_project_id: 'history-2',
        project_code: 'HIST2',
        lifecycle: 'closed',
      }),
    };
    const cell2 = { id: await cloneRow('quota_cells', female().id, { project_id: other2.id, source_cell_id: 'hist' }) };
    const [b2] = await db<{ id: string }>(
      `insert into invitation_batches (tenant_id, project_id, cell_id, size, status, mode, policy_version, origin)
       select tenant_id, $1, $2, 3, 'sent', 'manual', 1, 'person' from projects where id = $1 returning id`,
      [other2.id, cell2.id],
    );
    await db(
      `insert into invitations (tenant_id, project_id, cell_id, batch_id, ref, panel, country_code, madp_invitation_id, status, sent_at, outcome, outcome_at, expires_at)
       select tenant_id, $1, $2, $3, $4, 't2o', 'US', $5, 'sent', now() - interval '10 days', 'quality_fail', now() - interval '9 days', now()
       from projects where id = $1`,
      [other2.id, cell2.id, b2!.id, bad, `hist-${bad}-2`],
    );

    expect((await policy({ mode: 'auto', batchSize: 50 })).status).toBe(200);
    // Only the female cell may get a wave in this test: close the others' holds for a moment.
    await db(
      "update reserved_refs set expires_at = now() - interval '1 second' where project_id = $1 and cell_id <> $2",
      [pid, female().id],
    );
    const on = await autopilot();
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ enabled: true, maxWaveSize: 5 });
    await tick();
    const waves = await db<{ id: string; reason: string; size: number; origin: string }>(
      "select id, reason, size, origin from invitation_batches where project_id = $1 and origin = 'system' order by created_at",
      [pid],
    );
    expect(waves).toHaveLength(1);
    expect(waves[0]!.reason).toMatch(/^Autopilot wave: /);
    expect(waves[0]!.size).toBe(5);
    const invited = (await db<{ ref: string }>('select ref from invitations where batch_id = $1', [waves[0]!.id])).map(
      (x) => x.ref,
    );
    expect(invited).toContain(good);
    expect(invited).not.toContain(bad);
    const v = (await admin.get(`/api/v1/projects/${pid}/autopilot`)).body;
    expect(v.status).toBe('running');
    expect(v.actions.some((a: { kind: string }) => a.kind === 'wave')).toBe(true);
    expect(v.lastPlan.cells.length).toBeGreaterThan(0);
    expect(v.lastPlan.cells[0]).toHaveProperty('limitedBy');
  });

  it('reinvites dropouts who clicked but did not finish, after the wait, within the limits', async () => {
    const [d] = await db<{ id: string; madp: string }>(
      "select id, madp_invitation_id madp from invitations where project_id = $1 and status = 'sent' and bounced_at is null order by created_at limit 1",
      [pid],
    );
    await db(
      "update invitations set sent_at = now() - interval '3 days', clicked_at = now() - interval '3 days', started_at = now() - interval '3 days' where id = $1",
      [d!.id],
    );
    const before = stub.calls.length;
    await tick();
    const reinv = stub.calls
      .slice(before)
      .flatMap((c) => c.body.deliveries)
      .filter((x) => x.kind === 'reinvite');
    expect(reinv.map((x) => x.invitationId)).toContain(d!.madp);
    const [row] = await db<{ reinvite_count: number }>('select reinvite_count from invitations where id = $1', [d!.id]);
    expect(row!.reinvite_count).toBe(1);
    // Not again the same day.
    const again = stub.calls.length;
    await tick();
    expect(
      stub.calls
        .slice(again)
        .flatMap((c) => c.body.deliveries)
        .filter((x) => x.invitationId === d!.madp),
    ).toHaveLength(0);
  });

  it('raises one behind-schedule alert a day', async () => {
    await db(
      "update projects set field_start_at = now() - interval '5 days', field_end_at = now() + interval '5 days' where id = $1",
      [pid],
    );
    await tick();
    await tick();
    const n = (await admin.get('/api/v1/notifications')).body.items.filter(
      (x: { kind: string }) => x.kind === 'autopilot.behind_schedule',
    );
    expect(n).toHaveLength(1);
    expect(n[0].body).toMatch(/behind/);
  });

  it('pauses itself when quality drops, and a person saving it again resumes it', async () => {
    expect((await batch(female().id, 20)).body.status).toBe('sent');
    const rows = await db<{ id: string }>(
      "select id from invitations where project_id = $1 and status = 'sent' and outcome is null limit 25",
      [pid],
    );
    expect(rows.length).toBeGreaterThanOrEqual(20);
    await db(
      "update invitations set outcome = 'quality_fail', outcome_at = now() - interval '1 hour' where id = any($1::uuid[])",
      [rows.map((r) => r.id)],
    );
    await tick();
    const v = (await admin.get(`/api/v1/projects/${pid}/autopilot`)).body;
    expect(v.status).toBe('paused');
    expect(v.settings.pausedReason).toMatch(/failed quality/);
    const n = (await admin.get('/api/v1/notifications')).body.items;
    expect(
      n.some(
        (x: { kind: string; severity: string }) => x.kind === 'autopilot.quality_pause' && x.severity === 'critical',
      ),
    ).toBe(true);
    // While paused: no new waves.
    const waves = (
      await db<{ n: number }>(
        "select count(*)::int n from invitation_batches where project_id = $1 and origin = 'system'",
        [pid],
      )
    )[0]!.n;
    await db('update execution_policies set last_review_at = null where project_id = $1', [pid]);
    await tick();
    expect(
      (
        await db<{ n: number }>(
          "select count(*)::int n from invitation_batches where project_id = $1 and origin = 'system'",
          [pid],
        )
      )[0]!.n,
    ).toBe(waves);
    const resumed = await autopilot({ reason: 'reviewed the flags' });
    expect(resumed.body.pausedAt).toBeNull();
  });

  it('turning it on needs execution.approve; turning it off does not', async () => {
    expect(
      (
        await admin
          .post('/api/v1/users')
          .set(csrf)
          .send({
            email: 'ai@acme.example.invalid',
            name: 'AI ops',
            roles: ['ai_operations_manager'],
            password: PASSWORD,
          })
      ).status,
    ).toBe(201);
    const { agent } = await signIn(h, 'acme', 'ai@acme.example.invalid');
    const on = await agent.put(`/api/v1/projects/${pid}/autopilot`).set(csrf).send({ enabled: true, reason: 'try' });
    expect(on.status).toBe(403);
    const off = await agent
      .put(`/api/v1/projects/${pid}/autopilot`)
      .set(csrf)
      .send({ enabled: false, reason: 'stop it' });
    expect(off.status).toBe(200);
    expect((await admin.get(`/api/v1/projects/${pid}/autopilot`)).body.status).toBe('off');
  });
});

describe('points and the survey name for members', () => {
  let ids: { id: string; madp: string }[] = [];
  const row = async (invitationId: string) =>
    (
      await db<{ status: string; decision: string; points: number | null; detail: string | null }>(
        'select status, decision, points, detail from reward_events where invitation_id = $1',
        [invitationId],
      )
    )[0];

  it('go to MADP with every hand-off; what a person was offered never changes', async () => {
    // Not set: members get the name made from the topic, and no points.
    expect(
      stub.calls.every(
        (c) => c.body.survey.name === 'Your grocery shopping' && c.body.deliveries.every((d) => !('points' in d)),
      ),
    ).toBe(true);
    expect((await policy({ memberTitle: 'Your morning coffee', memberPoints: 150 })).body.policy).toMatchObject({
      memberTitle: 'Your morning coffee',
      memberPoints: 150,
    });
    const at = stub.calls.length;
    const b = await batch(female().id, 4);
    expect(b.body).toMatchObject({ status: 'sent', sent: 4 });
    expect(stub.calls[at]!.body.survey).toMatchObject({ name: 'Your morning coffee' });
    expect(stub.calls[at]!.body.deliveries.every((d) => d.points === 150)).toBe(true);
    ids = await db<{ id: string; madp: string }>(
      'select id, madp_invitation_id as madp from invitations where batch_id = $1 order by id',
      [b.body.id],
    );
    // A policy saved without the two fields keeps them; new points are for new invitations only.
    expect((await policy()).body.policy).toMatchObject({ memberTitle: 'Your morning coffee', memberPoints: 150 });
    expect((await policy({ memberPoints: 90 })).body.policy.memberPoints).toBe(90);
    await db("update reminder_jobs set status = 'cancelled' where status = 'pending' and invitation_id <> $1", [
      ids[0]!.id,
    ]);
    await db('update reminder_jobs set due_at = now() where invitation_id = $1', [ids[0]!.id]);
    await tick();
    const last = stub.calls.at(-1)!.body.deliveries;
    expect(last).toMatchObject([{ kind: 'reminder', invitationId: ids[0]!.madp, points: 150 }]);
  });

  it("the client's decision reaches MADP by itself, waits while MADP can't take it, and is booked once", async () => {
    for (const i of ids.slice(0, 3))
      expect(
        (
          await admin
            .post(`/api/v1/sources/${src}/fixture/outcome`)
            .set(csrf)
            .send({ invitationId: i.id, status: 'complete', loiMinutes: 12 })
        ).status,
      ).toBeLessThan(300);
    const reconcile = () => admin.post(`/api/v1/projects/${pid}/reconciliation`).set(csrf).send({});
    const decide = async (invitationId: string, approval: 'APPROVED' | 'REJECTED') => {
      const [i] = await db<{ session_ref: string }>('select session_ref from invitations where id = $1', [
        invitationId,
      ]);
      fixtureSessions(src).get(i!.session_ref)!.approval = approval;
    };
    await reconcile();
    expect(await row(ids[0]!.id)).toBeUndefined(); // no decision, no points
    await decide(ids[0]!.id, 'APPROVED');
    await decide(ids[1]!.id, 'REJECTED');
    await reconcile();
    expect(await row(ids[0]!.id)).toMatchObject({ status: 'unavailable', decision: 'approved', points: null });
    expect((await row(ids[0]!.id))!.detail).toMatch(/new version/);

    stub.rewards = 'done';
    await tick(); // not due again yet
    expect(stub.decisions).toEqual([]);
    await db('update reward_events set next_attempt_at = now()');
    await tick();
    expect(stub.decisions).toHaveLength(2);
    expect(stub.decisions).toEqual(
      expect.arrayContaining([
        { invitationId: ids[0]!.madp, decision: 'approve' },
        { invitationId: ids[1]!.madp, decision: 'reject' },
      ]),
    );
    expect(await row(ids[0]!.id)).toMatchObject({ status: 'acknowledged', points: 150 });
    expect(await row(ids[1]!.id)).toMatchObject({ status: 'acknowledged', decision: 'rejected', points: 0 });
    await db('update reward_events set next_attempt_at = null');
    await tick();
    await reconcile();
    expect(stub.decisions).toHaveLength(2);

    // MADP says no: the reason shows, and only a person repeats it.
    stub.rewards = 'refuse';
    await decide(ids[2]!.id, 'APPROVED');
    await reconcile();
    expect(await row(ids[2]!.id)).toMatchObject({ status: 'refused' });
    await tick();
    expect(stub.decisions).toHaveLength(3);
    stub.rewards = 'done';
    expect((await admin.post('/api/v1/rewards/sync').set(csrf).send({})).body).toEqual({
      acknowledged: 1,
      unavailable: 0,
      refused: 0,
    });
  });

  it('an approval taken back before it reached MADP is not sent; one already booked is flagged', async () => {
    const outcome = async (invitationId: string, status: string) => {
      const [i] = await db<{ session_ref: string }>('select session_ref from invitations where id = $1', [
        invitationId,
      ]);
      const s = fixtureSessions(src).get(i!.session_ref)!;
      s.status = status as typeof s.status;
      s.approval = 'NOT_APPLICABLE';
      await admin.post(`/api/v1/projects/${pid}/reconciliation`).set(csrf).send({});
    };
    await db(
      "update reward_events set status = 'unavailable', next_attempt_at = now() + interval '1 hour' where invitation_id = $1",
      [ids[2]!.id],
    );
    await outcome(ids[2]!.id, 'TERMINATE');
    expect(await row(ids[2]!.id)).toMatchObject({ status: 'cancelled' });
    await outcome(ids[0]!.id, 'TERMINATE');
    expect(await row(ids[0]!.id)).toMatchObject({ status: 'acknowledged' });
    const flags = (await admin.get(`/api/v1/quality/flags?projectId=${pid}`)).body.items as {
      kind: string;
      invitationId: string;
    }[];
    expect(flags.some((f) => f.kind === 'reward_after_reversal' && f.invitationId === ids[0]!.id)).toBe(true);
  });
});

describe('rename, hold and close after sending', () => {
  const act = async (action: string) =>
    expect(
      (await admin.post(`/api/v1/projects/${pid}/lifecycle`).set(csrf).send({ action, reason: 'members test' })).body,
    ).toHaveProperty('lifecycle');
  const now = () => db('update madp_project_states set next_attempt_at = null');
  const members = async () => (await admin.get(`/api/v1/projects/${pid}`)).body.members;

  it('a MADP without the route changes nothing; the project page says why', async () => {
    // Every pass so far got 404, and sending went on all the same.
    expect(stub.told).toEqual([]);
    expect(await members()).toMatchObject({ state: null, wanted: 'open', error: expect.stringMatching(/new version/) });
  });

  it('tells MADP once per change, and again until it gets through', async () => {
    await policy({ memberTitle: 'Your evening tea', memberPoints: 90 });
    stub.state = 'ok';
    await now();
    await tick();
    expect(stub.told).toMatchObject([{ projectRef: `s360:${pid}`, state: 'open', name: 'Your evening tea' }]);
    await tick();
    expect(stub.told).toHaveLength(1);

    stub.state = 'down';
    await act('pause');
    await tick();
    expect(await members()).toMatchObject({ state: 'open', wanted: 'hold', error: expect.stringMatching(/503/) });
    stub.state = 'ok';
    await now();
    await tick();
    expect(stub.told.at(-1)).toMatchObject({ state: 'hold' });
    expect(await members()).toMatchObject({ state: 'hold', wanted: 'hold', error: null });

    // Resume needs people held for every open cell; an earlier test ended those holds.
    await db("update reserved_refs set expires_at = now() + interval '1 day' where project_id = $1", [pid]);
    await act('resume');
    await tick();
    expect(stub.told.at(-1)).toMatchObject({ state: 'open' });
    const v = stub.told.map((x) => x.version);
    expect(v).toEqual([...new Set(v)].sort((a, b) => a - b));
  });

  it('a hold at SampTrek counts too; a closed project is told once and still gets its approvals', async () => {
    await db("update projects set lifecycle = 'source_hold', source_status = 'HOLD' where id = $1", [pid]);
    await tick();
    expect(stub.told.at(-1)).toMatchObject({ state: 'hold' });
    await act('close');
    await tick();
    expect(stub.told.at(-1)).toMatchObject({ state: 'closed' });
    const n = stub.told.length;
    await tick();
    expect(stub.told).toHaveLength(n);

    const fw = h.app.get(FieldworkService);
    const [t] = await db<{ id: string }>("select id from tenants where slug = 'acme'");
    await db("update reconciliation_runs set started_at = now() - interval '7 hours' where project_id = $1", [pid]);
    await db(
      "update invitations set approval = null, outcome = 'complete', outcome_at = now() where id = (select id from invitations where project_id = $1 limit 1)",
      [pid],
    );
    const before = await db('select id from reconciliation_runs where project_id = $1', [pid]);
    await fw.autoReconcile(t!.id, 30);
    await fw.autoReconcile(t!.id, 30);
    expect(await db('select id from reconciliation_runs where project_id = $1', [pid])).toHaveLength(before.length + 1);
  });
});
