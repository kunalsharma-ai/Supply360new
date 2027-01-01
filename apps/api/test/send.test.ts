import type { ReachView, SendPage } from '@s360/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FixtureMadp } from '../src/audience/madp/fixture.js';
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
const page = async (code: string) => (await admin.get(url(code, 'sends'))).body as SendPage;
const offer = { memberTitle: 'Your views', memberPoints: 150, timezone: 'UTC', anyHour: true };
const send = (code: string, body: object, who = admin) =>
  who
    .post(url(code, 'sends'))
    .set(csrf)
    .send({ ...offer, ...body });
const press = async (code: string, sendId: string, what: 'rest' | 'stop') =>
  (
    await admin
      .post(url(code, `sends/${sendId}/${what}`))
      .set(csrf)
      .send({})
  ).body as SendPage;
const tick = () => h.app.get(DispatchScheduler).tick();
const db = async <T extends pg.QueryResultRow>(q: string, v: unknown[] = []) => {
  const c = new pg.Client({ connectionString: h.adminUrl });
  await c.connect();
  try {
    return (await c.query<T>(q, v)).rows;
  } finally {
    await c.end();
  }
};
const cellsOf = async (code: string) => (await quotas(admin, ids[code]!)).cells;
const map = (code: string, cellId: string, criteria: object) =>
  admin
    .put(url(code, `quotas/${cellId}/mapping`))
    .set(csrf)
    .send({ criteria });
const reach = async (code: string, cellId: string) =>
  (
    await admin
      .post(url(code, `quotas/${cellId}/reach`))
      .set(csrf)
      .send({})
  ).body as ReachView;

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

describe('sending a survey in one press', () => {
  let us: string;
  let gb: string;

  it('launches with nobody held, and only a live project sends', async () => {
    const [c] = await cellsOf('PRX10001');
    expect((await send('PRX10001', { style: 'full', cells: [{ id: c!.id, count: 1 }] })).body.code).toBe('cannot_send');
    for (const x of await cellsOf('PRX10001')) await map('PRX10001', x.id, { panels: ['t2o'] });
    const entryLinks = { US: 'https://st.example/s/US?uid=[UID]', GB: 'https://st.example/s/GB?uid=[UID]' };
    const r = await admin.post(url('PRX10001', 'quick-setup')).set(csrf).send({ launch: true, entryLinks });
    expect(r.body).toMatchObject({ launched: true });
    const cells = await cellsOf('PRX10001');
    expect(cells.every((x) => x.held === 0)).toBe(true);
    us = cells.find((x) => x.countryCode === 'US')!.id;
    gb = cells.find((x) => x.countryCode === 'GB')!.id;
    expect(await page('PRX10001')).toMatchObject({ stopped: null, automatic: false, sent: 0, sends: [] });
  });

  it('says how many can really be invited, and why the others cannot', async () => {
    const r = await reach('PRX10001', us);
    expect(r.canInvite).toBeGreaterThan(500);
    expect(r.invited).toBe(0);
    const { uniquePeople } = (
      await admin
        .post(url('PRX10001', `quotas/${us}/feasibility`))
        .set(csrf)
        .send({})
    ).body;
    expect(r.canInvite! + r.excluded.reduce((a, x) => a + x.count, 0)).toBe(uniquePeople);
    expect(r.excluded.map((x) => x.text)).toContain('asked not to get mails');
  });

  it('full launch: everyone asked for goes at once, whatever limits were set for automation', async () => {
    await admin
      .put(url('PRX10001', 'allocation'))
      .set(csrf)
      .send({ mode: 'proportional', caps: { [us]: 5 } });
    const r = await send('PRX10001', {
      style: 'full',
      cells: [
        { id: us, count: 300 },
        { id: gb, count: 40 },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sent: 340, memberPoints: 150 });
    expect(r.body.sends[0]).toMatchObject({ style: 'full', status: 'done', total: 340, sent: 340, notes: [] });
    const [n] = await db<{ n: string; d: string; p: string }>(
      'select count(*) n, count(distinct ref) d, min(member_points) p from invitations where project_id = $1',
      [ids.PRX10001],
    );
    expect(n).toMatchObject({ n: '340', d: '340', p: 150 });
  });

  it('more people later are new people, and the count that can be invited goes down', async () => {
    const before = (await reach('PRX10001', us)).canInvite!;
    expect((await send('PRX10001', { style: 'full', cells: [{ id: us, count: 60 }] })).body.sent).toBe(400);
    const after = await reach('PRX10001', us);
    expect(after.canInvite).toBe(before - 60);
    expect(after.invited).toBe(360);
  });

  it('soft launch: a few first, then the rest when a person says so', async () => {
    const r = (await send('PRX10001', { style: 'soft', first: 20, cells: [{ id: us, count: 100 }] })).body as SendPage;
    expect(r.sends[0]).toMatchObject({ style: 'soft', status: 'waiting', total: 100, sent: 20 });
    await tick();
    expect((await page('PRX10001')).sends[0]!.sent).toBe(20);
    const all = await press('PRX10001', r.sends[0]!.id, 'rest');
    expect(all.sends[0]).toMatchObject({ status: 'done', sent: 100 });
  });

  it('batches: one now, the next when its time comes, and it can be stopped', async () => {
    const r = (
      await send('PRX10001', { style: 'batches', waveSize: 25, everyMinutes: 60, cells: [{ id: us, count: 80 }] })
    ).body as SendPage;
    const s = r.sends[0]!;
    expect(s).toMatchObject({ status: 'running', sent: 25 });
    expect(Date.parse(s.nextAt!)).toBeGreaterThan(Date.now() + 50 * 60_000);
    await tick();
    expect((await page('PRX10001')).sends[0]!.sent).toBe(25);
    expect((await send('PRX10001', { style: 'full', cells: [{ id: us, count: 1 }] })).body.code).toBe(
      'already_sending',
    );
    await db('update survey_sends set next_at = now() where id = $1', [s.id]);
    await tick();
    expect((await page('PRX10001')).sends[0]!.sent).toBe(50);
    const stopped = (await press('PRX10001', s.id, 'stop')).sends[0]!;
    expect(stopped).toMatchObject({ status: 'stopped', sent: 50, nextAt: null });
    await db('update survey_sends set next_at = now() where id = $1', [s.id]);
    await tick();
    expect((await page('PRX10001')).sends[0]!.sent).toBe(50);
  });

  it('asks MADP in parts when one answer does not hold everyone', async () => {
    const real = FixtureMadp.prototype.match;
    // MADP's real limit is 5,000 a call; the DEMO population is too small for it, so the limit is made smaller.
    const spy = vi.spyOn(FixtureMadp.prototype, 'match').mockImplementation(function (this: FixtureMadp, q) {
      return real.call(this, { ...q, limit: Math.min(q.limit, 300) });
    });
    try {
      await map('PRX10001', gb, { panels: ['t2o', 'mfr', 'mho'] });
      const r = (await send('PRX10001', { style: 'full', cells: [{ id: gb, count: 500 }] })).body as SendPage;
      expect(spy.mock.calls.length).toBeGreaterThan(1);
      expect(r.sends[0]!.sent).toBe(500);
    } finally {
      spy.mockRestore();
    }
    const people = await db<{ n: string }>(
      'select count(*) n from invitations where project_id = $1 group by ref having count(*) > 1',
      [ids.PRX10001],
    );
    expect(people).toEqual([]);
  });

  it('says so when there are fewer people than asked for', async () => {
    const r = (await send('PRX10001', { style: 'full', cells: [{ id: gb, count: 100_000 }] })).body as SendPage;
    expect(r.sends[0]!.status).toBe('done');
    expect(r.sends[0]!.sent).toBeLessThan(100_000);
    expect(r.sends[0]!.notes).toEqual([{ cell: 'GB', detail: 'Everyone who can be invited has it' }]);
  });

  it('the emergency stop holds a send back, and it goes on by itself afterwards', async () => {
    const r = (await send('PRX10001', { style: 'soft', first: 5, cells: [{ id: us, count: 30 }] })).body as SendPage;
    const halt = (halted: boolean) =>
      admin.put('/api/v1/execution/kill-switch').set(csrf).send({ halted, reason: 'Test of the stop' });
    await halt(true);
    const held = (await press('PRX10001', r.sends[0]!.id, 'rest')).sends[0]!;
    expect(held).toMatchObject({ status: 'running', sent: 5, waiting: 'The emergency stop is on' });
    expect((await send('PRX10001', { style: 'full', cells: [{ id: us, count: 1 }] })).body.code).toBe('cannot_send');
    await halt(false);
    await tick();
    await tick();
    expect((await page('PRX10001')).sends[0]).toMatchObject({ status: 'done', sent: 30 });
  });

  it('at night it waits for the morning unless the person says otherwise', async () => {
    await db(
      `update execution_policies set quiet_hours_by = 'project', timezone = 'UTC',
        quiet_start_hour = extract(hour from now() at time zone 'UTC')::int,
        quiet_end_hour = (extract(hour from now() at time zone 'UTC')::int + 2) % 24 where project_id = $1`,
      [ids.PRX10001],
    );
    const night = await page('PRX10001');
    expect(night.night.map((n) => n.countryCode).sort()).toEqual(['GB', 'US']);
    const r = (await send('PRX10001', { style: 'full', anyHour: false, cells: [{ id: us, count: 7 }] }))
      .body as SendPage;
    expect(r.sends[0]).toMatchObject({ status: 'running', sent: 0, waiting: 'Quiet hours' });
    await press('PRX10001', r.sends[0]!.id, 'stop');
    const now = (await send('PRX10001', { style: 'full', cells: [{ id: us, count: 7 }] })).body as SendPage;
    expect(now.sends[0]).toMatchObject({ status: 'done', sent: 7 });
  });

  it('needs the right role, and stays inside the tenant', async () => {
    await admin
      .post('/api/v1/users')
      .set(csrf)
      .send({ email: 'exec@acme.example.invalid', name: 'Exec', roles: ['read_only'], password: PASSWORD });
    const body = { style: 'full', cells: [{ id: us, count: 1 }] };
    const signed = await signIn(h, 'acme', 'exec@acme.example.invalid').catch(() => null);
    if (signed) expect((await send('PRX10001', body, signed.agent)).status).toBe(403);
    const { agent: other } = await signIn(h, 'other', 'admin@other.example.invalid');
    expect((await other.get(url('PRX10001', 'sends'))).status).toBe(404);
    expect((await send('PRX10001', body, other)).status).toBe(404);
  });
});

describe('a launch the client ordered as a soft launch or in batches', () => {
  it('sends the first part, and the next one by itself when SampTrek releases it', async () => {
    const p = fixtureStore(sourceId).find((x) => x.projectCode === 'PRX10002')!;
    p.status = 'LIVE';
    p.markets[0]!.status = 'LIVE';
    p.markets[0]!.vendorLinks[0]!.entryLink = 'https://samptrek.example/s/PRX10002?vid=[UID]';
    p.updatedAt = new Date().toISOString();
    await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({});
    await admin.put('/api/v1/sample-requests/settings').set(csrf).send({ matching: 'auto', apply: 'auto' });
    await admin
      .put('/api/v1/sample-requests/attributes/t2o/pet16')
      .set(csrf)
      .send({ madpKey: 'location.urbanicity', values: { Dog: ['urban'], Cat: ['suburban', 'rural'] } });
    const l = await admin.post(url('PRX10002', 'quick-setup')).set(csrf).send({ launch: true });
    expect(l.body).toMatchObject({ launched: true });
    const { order } = await page('PRX10002');
    expect(order).toMatchObject({ code: 'SR-PRX10002-01', style: 'batches' });
    expect(order!.released).toBeLessThan(order!.completes);
    const cell = (await cellsOf('PRX10002')).find((c) => c.countryCode === 'DE')!;
    await map('PRX10002', cell.id, { panels: ['t2o'] });
    const r = (await send('PRX10002', { style: 'batches', bySource: true, cells: [{ id: cell.id, count: 90 }] }))
      .body as SendPage;
    const first = Math.round((90 * order!.released) / order!.completes);
    expect(r.sends[0]).toMatchObject({ status: 'waiting', bySource: true, sent: first });
    await tick();
    expect((await page('PRX10002')).sends[0]!.sent).toBe(first);
    fixtureRelease(sourceId, 'SR-PRX10002-01');
    await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({});
    await tick();
    expect((await page('PRX10002')).sends[0]!.sent).toBeGreaterThan(first);
  });
});
