import type { SendingPlanView, SendingResult } from '@s360/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DispatchScheduler } from '../src/execution/scheduler.js';
import { fixtureRelease, fixtureStore } from '../src/ingestion/samptrek/fixture.js';
import { madpConnection, quotas } from './audience-setup.js';
import { PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
type Agent = Awaited<ReturnType<typeof signIn>>['agent'];
let admin: Agent;
let sourceId: string;
const csrf = { 'x-s360-csrf': '1' };
const ids: Record<string, string> = {};
const url = (code: string, rest: string) => `/api/v1/projects/${ids[code]}/${rest}`;
const plan = async (code: string, q = '') => (await admin.get(url(code, `sending-plan${q}`))).body as SendingPlanView;
const start = (code: string, body: object, who = admin) =>
  who
    .post(url(code, 'sending-plan'))
    .set(csrf)
    .send({ way: 'manual', days: 3, memberTitle: 'Your views', memberPoints: 100, timezone: 'UTC', ...body });
const launch = (code: string, entryLinks: object = {}) =>
  admin.post(url(code, 'quick-setup')).set(csrf).send({ launch: true, entryLinks });
const execution = async (code: string) => (await admin.get(url(code, 'execution'))).body;
/** Quiet hours follow each country's clock, so tests that send switch them off. */
const noQuietHours = async (code: string) => {
  const { policy } = await execution(code);
  const { escalatedAt: _a, escalationReason: _b, version: _c, lastReviewAt: _d, updatedAt: _e, ...p } = policy;
  const r = await admin
    .put(url(code, 'execution/policy'))
    .set(csrf)
    .send({ ...p, quietStartHour: 0, quietEndHour: 0, reason: 'Test' });
  expect(r.status).toBe(200);
};

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'acme');
  await tenant(h, 'other');
  ({ agent: admin } = await signIn(h, 'acme', 'admin@acme.example.invalid'));
  const s = await admin
    .post('/api/v1/sources')
    .set(csrf)
    .send({ kind: 'samptrek', name: 'SampTrek (FIXTURE)', mode: 'fixture', vendorCode: 'S360' });
  sourceId = s.body.id;
  await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({ full: true });
  for (const p of (await admin.get('/api/v1/projects')).body.items) ids[p.projectCode] = p.id;
  await madpConnection(admin);
});
afterAll(async () => h?.close());

describe('the sending plan after Launch', () => {
  it('sends nothing before the project is live', async () => {
    expect((await plan('PRX10005')).stopped).toBe('The project is not live.');
    expect((await start('PRX10005', {})).body.code).toBe('cannot_send');
    expect((await execution('PRX10005')).policy).toBeNull();
  });

  it('works out how many to invite from the target and the brief, and saves nothing by itself', async () => {
    expect((await launch('PRX10005')).body.launched).toBe(true);
    const p = await plan('PRX10005');
    // 2 completes; 10% start x 50% qualify (brief) x 90% finish = 4.5 completes per 100 invitations.
    expect(p).toMatchObject({ stopped: null, way: null, target: 2, need: 45, per100: 4.5, estimated: true });
    expect(p.next).toBe(Math.ceil(45 / p.days));
    expect(await plan('PRX10005', '?days=5')).toMatchObject({ days: 5, next: 9 });
    expect((await execution('PRX10005')).policy).toBeNull();
  });

  it('one press saves the mode and limits and sends the first batch; the limit goes up only when agreed', async () => {
    const [cell] = (await plan('PRX10005', '?days=1')).cells;
    expect(cell!.raiseLimitTo).toBe(45); // the launch limit is 12
    const r = await start('PRX10005', { days: 3 });
    expect(r.status).toBe(200);
    const ex = await execution('PRX10005');
    expect(ex.policy).toMatchObject({
      mode: 'manual',
      batchSize: 15,
      dailyMax: 30,
      memberTitle: 'Your views',
      memberPoints: 100,
      quietHoursBy: 'country',
      allowedPanels: ['mho'],
    });
    expect(ex.batches).toHaveLength(1);
    expect((await quotas(admin, ids.PRX10005!)).cells[0]!.inviteCap).toBe(12);
  });

  it('says when the panels have nobody left, and makes no batch that would only be stopped', async () => {
    await noQuietHours('PRX10005');
    await h.app.get(DispatchScheduler).tick();
    expect((await plan('PRX10005')).sent).toBe(10); // every healthcare professional the DEMO panel has there
    const r = await admin.post(url('PRX10005', 'sending-plan/next-batch')).set(csrf).send({ raiseLimits: true });
    expect(r.body).toEqual({
      held: 0,
      sent: 0,
      refused: 0,
      notes: [{ cell: 'US', detail: 'Everyone eligible is already held for this project' }],
    });
    expect((await execution('PRX10005')).batches).toHaveLength(1);
  });

  it('the next batch is worked out again and is never doubled while one is on its way', async () => {
    const links = { US: 'https://st.example/s/US?uid=[UID]', GB: 'https://st.example/s/GB?uid=[UID]' };
    expect((await launch('PRX10001', links)).body.launched).toBe(true);
    const before = await plan('PRX10001', '?days=30');
    expect(before.cells.length).toBeGreaterThan(1);
    // The policy exists first with quiet hours all but off, so the batches of this test really go.
    await start('PRX10001', { way: 'semi_auto', days: 30 });
    await noQuietHours('PRX10001');
    const one = (await start('PRX10001', { days: 30 })).body as SendingResult;
    expect(one.sent).toBeGreaterThan(0);
    expect(one.sent).toBeLessThanOrEqual(before.next);
    const p = await plan('PRX10001');
    expect(p.sent).toBe(one.sent);
    expect(p.need).toBeLessThan(before.need);
    const [c] = p.cells;
    const later = new Date(Date.now() + 86_400_000).toISOString();
    await admin
      .post(url('PRX10001', 'batches'))
      .set(csrf)
      .send({ cellId: c!.id, size: 1, scheduledAt: later, reason: 'Tomorrow' });
    const two = (await admin.post(url('PRX10001', 'sending-plan/next-batch')).set(csrf).send({})).body as SendingResult;
    expect(two.sent).toBeGreaterThan(0);
    expect(two.notes.some((x) => x.detail.includes('already on its way'))).toBe(true);
    expect((await plan('PRX10001')).sent).toBe(one.sent + two.sent);
  });

  it('Automatic hands over to Autopilot; going back to Manual switches it off', async () => {
    expect((await start('PRX10005', { way: 'auto' })).body).toMatchObject({ sent: 0 });
    const ap = async () => (await admin.get(url('PRX10005', 'autopilot'))).body;
    expect(await ap()).toMatchObject({ mode: 'auto', status: 'running' });
    expect((await admin.post(url('PRX10005', 'sending-plan/next-batch')).set(csrf).send({})).body.code).toBe(
      'not_manual',
    );
    expect((await start('PRX10005', { way: 'semi_auto' })).status).toBe(200);
    expect(await ap()).toMatchObject({ mode: 'semi_auto', status: 'off' });
  });

  it('needs the right role, and stays inside the tenant', async () => {
    await admin
      .post('/api/v1/users')
      .set(csrf)
      .send({ email: 'ops@acme.example.invalid', name: 'Ops', roles: ['ai_operations_manager'], password: PASSWORD });
    const { agent: ops } = await signIn(h, 'acme', 'ops@acme.example.invalid');
    expect((await start('PRX10005', { way: 'manual' }, ops)).status).toBe(403);
    expect((await start('PRX10005', { way: 'auto' }, ops)).status).toBe(403);
    const { agent: other } = await signIn(h, 'other', 'admin@other.example.invalid');
    expect((await other.get(url('PRX10005', 'sending-plan'))).status).toBe(404);
  });
});

describe('launching a project that has a Marketplace order', () => {
  const de = async () => (await quotas(admin, ids.PRX10002!)).cells.filter((c) => c.countryCode === 'DE');
  const orders = async () => (await admin.get(`/api/v1/sample-requests?project=${ids.PRX10002}`)).body.data;

  it('waits for the matching instead of going live with the brief', async () => {
    const p = fixtureStore(sourceId).find((x) => x.projectCode === 'PRX10002')!;
    p.status = 'LIVE';
    p.markets[0]!.status = 'LIVE';
    p.markets[0]!.vendorLinks[0]!.entryLink = 'https://samptrek.example/s/PRX10002?vid=[UID]';
    p.updatedAt = new Date().toISOString();
    await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({});
    expect(await orders()).toHaveLength(1);
    expect((await admin.get(`/api/v1/sample-requests?project=${ids.PRX10001}`)).body.data).toEqual([]);
    const shown = (await admin.get(url('PRX10002', 'quick-setup'))).body;
    expect(shown.blockers.join(' ')).toContain('Match “Gender”');
    const r = await launch('PRX10002');
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('sample_request');
    expect((await de()).every((c) => !c.criteria)).toBe(true);
  });

  it('shows and uses the Marketplace audience in the same press', async () => {
    await admin.put('/api/v1/sample-requests/settings').set(csrf).send({ matching: 'auto', apply: 'manual' });
    await admin
      .put('/api/v1/sample-requests/attributes/t2o/pet16')
      .set(csrf)
      .send({ madpKey: 'location.urbanicity', values: { Dog: ['urban'], Cat: ['suburban', 'rural'] } });
    const shown = (await admin.get(url('PRX10002', 'quick-setup'))).body;
    expect(shown).toMatchObject({ marketplace: ['SR-PRX10002-01'], blockers: [] });
    const cell = shown.cells.find((c: { countryCode: string }) => c.countryCode === 'DE');
    expect(cell).toMatchObject({ chosen: false, needed: 40, basis: 'Marketplace order SR-PRX10002-01' });
    expect((await de())[0]!.criteria).toBeNull(); // looking changes nothing
    const r = await launch('PRX10002');
    expect(r.body).toMatchObject({ launched: true, problems: [] });
    expect((await de())[0]).toMatchObject({ allocation: 40, criteria: cell.criteria });
    expect((await orders())[0]).toMatchObject({ state: 'applied', applied: 1 });
  });

  it('a batch SampTrek releases later holds the extra people when it is applied', async () => {
    // Nobody is held at the moment, so what is held afterwards came from applying the batch.
    const { reservations } = (await admin.get(url('PRX10002', 'quotas'))).body;
    for (const r of reservations.filter((r: { status: string }) => r.status === 'active'))
      await admin
        .post(url('PRX10002', `reservations/${r.id}/release`))
        .set(csrf)
        .send({ reason: 'Test' });
    expect((await de())[0]!.held).toBe(0);
    fixtureRelease(sourceId, 'SR-PRX10002-01');
    await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({});
    const [o] = await orders();
    expect(o.state).toBe('new_batch');
    expect((await admin.post(`/api/v1/sample-requests/${o.id}/apply`).set(csrf).send({})).status).toBe(200);
    expect((await de())[0]!.held).toBeGreaterThan(0);
    expect((await plan('PRX10002')).cells[0]).toMatchObject({ target: 120 });
  });
});
