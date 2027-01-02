import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FixtureDelivery, type DeliveryRequest, type DeliveryResult } from '../src/audience/delivery.js';
import { madpConnection, quotas, type Cell } from './audience-setup.js';
import { signIn, startHarness, tenant, type Harness } from './harness.js';

/**
 * Parents and teens as audiences of their own (2 Jan 2027): the same invitations, reminders, follow-ups and reinvites
 * as adults, results per audience, and a survey for teens that waits until an admin approves it in MADP.
 */
let h: Harness;
const csrf = { 'x-s360-csrf': '1' };
type Agent = Awaited<ReturnType<typeof signIn>>['agent'];
let admin: Agent;
let pid: string;
let cells: Cell[];

const db = async <T extends pg.QueryResultRow>(q: string, p: unknown[] = []) => {
  const c = new pg.Client({ connectionString: h.adminUrl });
  await c.connect();
  try {
    return (await c.query<T>(q, p)).rows;
  } finally {
    await c.end();
  }
};
const cell = (name: string) => cells.find((c) => c.name === name)!;
const map = (id: string, criteria: object) =>
  admin.put(`/api/v1/projects/${pid}/quotas/${id}/mapping`).set(csrf).send({ criteria });
/** In manual mode a new batch goes out at once. */
const batch = async (cellId: string, size: number) => {
  const r = await admin.post(`/api/v1/projects/${pid}/batches`).set(csrf).send({ cellId, size, reason: 'test batch' });
  expect(r.status).toBe(201);
  return r.body as { id: string; status: string; sent: number; refused: number };
};
const send = async (id: string) =>
  (await admin.post(`/api/v1/projects/${pid}/batches/${id}/send`).set(csrf).send({})).body;
const tick = () => admin.post('/api/v1/execution/tick').set(csrf).send({});
const invited = async (q = '') => (await admin.get(`/api/v1/projects/${pid}/invited?show=all${q}`)).body;

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'acme');
  ({ agent: admin } = await signIn(h, 'acme', 'admin@acme.example.invalid'));
  const s = await admin
    .post('/api/v1/sources')
    .set(csrf)
    .send({ kind: 'samptrek', name: 'SampTrek (FIXTURE)', mode: 'fixture', vendorCode: 'S360' });
  await admin.post(`/api/v1/sources/${s.body.id}/sync`).set(csrf).send({ full: true });
  pid = (await admin.get('/api/v1/projects')).body.items.find(
    (x: { projectCode: string }) => x.projectCode === 'PRX10001',
  ).id;
  for (const m of (await admin.get(`/api/v1/projects/${pid}`)).body.markets)
    await admin
      .put(`/api/v1/projects/${pid}/markets/${m.countryCode}/entry-link`)
      .set(csrf)
      .send({ entryUrl: `https://st.example/s/${m.countryCode}?uid=[UID]` });
  const act = (action: string) =>
    admin.post(`/api/v1/projects/${pid}/lifecycle`).set(csrf).send({ action, reason: 'test' });
  await act('mark_ready');
  await madpConnection(admin);
  cells = (await quotas(admin, pid)).cells;
  for (const c of cells)
    expect(
      (
        await map(
          c.id,
          c.name === 'Female'
            ? { panels: ['t2o', 'mfr', 'mho'], audience: 'parents' }
            : c.name === 'Male'
              ? { panels: ['t2o', 'mfr', 'mho'], audience: 'teens', teenAges: [14, 15, 16, 17] }
              : { panels: ['t2o'] },
        )
      ).status,
    ).toBe(200);
  expect((await act('launch')).body.lifecycle).toBe('live');
  const p = await admin
    .put(`/api/v1/projects/${pid}/execution/policy`)
    .set(csrf)
    .send({
      mode: 'manual',
      batchSize: 10,
      dailyMax: 10_000,
      reviewIntervalMinutes: 5,
      quietStartHour: 0,
      quietEndHour: 0,
      timezone: 'UTC',
      reminderOffsetsHours: [24, 72],
      allowedPanels: ['t2o', 'mfr', 'mho'],
      linkValidDays: 7,
      escalateRefusalPercent: 50,
      memberPoints: 100,
      reason: 'test policy',
    });
  expect(p.status).toBe(200);
  for (const c of cells) {
    const r = await admin.post(`/api/v1/projects/${pid}/quotas/${c.id}/reserve`).set(csrf).send({ count: 10 });
    expect(r.status).toBe(200);
  }
});
afterAll(async () => h?.close());

describe('parents and teens', () => {
  it('counts them on their own, and refuses filters that only fit adults', async () => {
    const counts = (body: object) => admin.post('/api/v1/audience/counts').set(csrf).send(body);
    const p = await counts({ audience: 'parents', countries: ['US'] });
    expect(p.body).toMatchObject({ audience: 'parents' });
    expect(p.body.uniquePeople).toBeGreaterThan(50);
    const d = await counts({ devices: ['mobile'], operatingSystems: ['Android'] });
    expect(d.body.bySystem).toHaveLength(1);
    expect((await counts({ audience: 'teens', categories: ['consumer'] })).status).toBe(400);
    expect((await counts({ teenAges: [14] })).status).toBe(400);
  });

  it('says why parents are left out: no yes of their own yet', async () => {
    const r = await admin
      .post(`/api/v1/projects/${pid}/quotas/${cell('Female').id}/reach`)
      .set(csrf)
      .send({ criteria: { panels: ['t2o', 'mfr', 'mho'], audience: 'parents' } });
    expect(r.body.canInvite).toBeGreaterThan(10);
    expect(r.body.excluded.map((x: { reason: string }) => x.reason)).toContain('no_consent');
  });

  it('a survey for teens waits for the approval in MADP, then the same batch goes', async () => {
    const waits = vi.spyOn(FixtureDelivery.prototype, 'sendMany').mockImplementation(async (rs: DeliveryRequest[]) =>
      rs.map((): DeliveryResult => ({
        status: 'unavailable',
        detail: 'an admin approves it in MADP',
        retryable: true,
        waits: 'madp_teen_approval',
      })),
    );
    let b: { id: string };
    try {
      b = await batch(cell('Male').id, 10);
      expect(b).toMatchObject({
        status: 'sending',
        blockedReason: 'madp_teen_approval',
        sent: 0,
        blockedText: expect.stringContaining('waits for an approval in MADP'),
      });
    } finally {
      waits.mockRestore();
    }
    expect(await send(b.id)).toMatchObject({ status: 'sent', sent: 10, refused: 0 });
  });

  it('one panel that is not ready holds back only its own teens', async () => {
    const more = await admin
      .post(`/api/v1/projects/${pid}/quotas/${cell('Male').id}/reserve`)
      .set(csrf)
      .send({ count: 9 });
    expect(more.status).toBe(200);
    const real = FixtureDelivery.prototype.send;
    const half = vi.spyOn(FixtureDelivery.prototype, 'sendMany').mockImplementation(async function (
      this: FixtureDelivery,
      rs: DeliveryRequest[],
    ) {
      return Promise.all(
        rs.map((r, i) =>
          i % 3 === 0
            ? ({ status: 'unavailable', detail: 'x', retryable: true, waits: 'madp_panel_update' } as const)
            : real.call(this, r),
        ),
      );
    });
    let b: { id: string };
    try {
      b = await batch(cell('Male').id, 9);
      expect(b).toMatchObject({ status: 'sending', blockedReason: 'madp_panel_update', sent: 6 });
    } finally {
      half.mockRestore();
    }
    expect(await send(b.id)).toMatchObject({ status: 'sent', sent: 9 });
  });

  it('keeps who each person was picked as, and shows the results apart', async () => {
    expect(await batch(cell('Female').id, 10)).toMatchObject({ sent: 10, refused: 0 });
    const gb = cells.find((c) => c.countryCode === 'GB')!;
    expect(await batch(gb.id, 10)).toMatchObject({ sent: 10 });
    const all = await invited();
    expect(all.audiences.map((a: { audience: string; invited: number }) => [a.audience, a.invited])).toEqual([
      ['adults', 10],
      ['parents', 10],
      ['teens', 19],
    ]);
    const parents = await invited('&audience=parents');
    expect(parents.total).toBe(10);
    expect(new Set(parents.rows.map((r: { audience: string }) => r.audience))).toEqual(new Set(['parents']));
    const live = (await admin.get('/api/v1/fieldwork/live')).body;
    expect(live.audiences.find((a: { audience: string }) => a.audience === 'teens')).toMatchObject({
      sent: 19,
      projects: 1,
    });
  });

  it('reminds parents and teens by themselves, like adults', async () => {
    await db("update invitations set sent_at = now() - interval '25 hours' where project_id = $1", [pid]);
    await db("update reminder_jobs set due_at = now() - interval '1 minute' where project_id = $1 and attempt = 1", [
      pid,
    ]);
    await tick();
    const jobs = await db<{ audience: string; status: string; n: number }>(
      `select i.audience, j.status, count(*)::int as n from reminder_jobs j join invitations i on i.id = j.invitation_id
       where j.project_id = $1 and j.attempt = 1 group by 1, 2 order by 1`,
      [pid],
    );
    expect(jobs).toEqual([
      { audience: 'adults', status: 'sent', n: 10 },
      { audience: 'parents', status: 'sent', n: 10 },
      { audience: 'teens', status: 'sent', n: 19 },
    ]);
  });

  it('follows up one audience by hand, and reinvites dropouts of each', async () => {
    await db("update reminder_jobs set done_at = now() - interval '25 hours' where status = 'sent'");
    const f = await admin
      .post(`/api/v1/projects/${pid}/invited/follow-up`)
      .set(csrf)
      .send({ all: true, audience: 'parents' });
    expect(f.body).toMatchObject({ followedUp: 10, sent: 10 });
    const rows = await db<{ id: string; audience: string }>(
      `update invitations set clicked_at = now() - interval '5 hours', started_at = now() - interval '5 hours'
       where id in (select distinct on (audience) id from invitations where project_id = $1 order by audience, id)
       returning id, audience`,
      [pid],
    );
    const r = await admin
      .post(`/api/v1/projects/${pid}/reinvite`)
      .set(csrf)
      .send({ invitationIds: rows.map((x) => x.id), reason: 'Please finish it' });
    expect(r.body).toMatchObject({ reinvited: 3, refused: 0 });
  });

  it('asks teens again only for a quota of teens', async () => {
    await db(
      "update invitations set outcome = 'complete', outcome_at = now() where project_id = $1 and clicked_at is not null",
      [pid],
    );
    const other = (await admin.get('/api/v1/projects')).body.items.find(
      (x: { projectCode: string; id: string }) => x.id !== pid && x.projectCode === 'PRX10005',
    );
    const c = (await quotas(admin, other.id)).cells[0]!;
    await admin
      .put(`/api/v1/projects/${other.id}/quotas/${c.id}/mapping`)
      .set(csrf)
      .send({ criteria: { panels: ['t2o', 'mfr', 'mho'] } });
    const [teen] = await db<{ id: string }>(
      "select id from invitations where audience = 'teens' and clicked_at is not null limit 1",
    );
    const r = await admin
      .post(`/api/v1/projects/${other.id}/quotas/${c.id}/recontact`)
      .set(csrf)
      .send({ invitationIds: [teen!.id], max: 5 });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('no_one_to_recontact');
  });
});
