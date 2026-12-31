import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureStore } from '../src/ingestion/samptrek/fixture.js';
import { madpConnection } from './audience-setup.js';
import { signIn, startHarness, tenant, type Harness } from './harness.js';

/** A person may launch without the checks that are not complete, except the ones nothing can work without. */
let h: Harness;
let admin: Awaited<ReturnType<typeof signIn>>['agent'];
let sourceId: string;
const csrf = { 'x-s360-csrf': '1' };
const ids: Record<string, string> = {};
const DAY = 86_400_000;
const project = async (code: string) => (await admin.get(`/api/v1/projects/${ids[code]}`)).body;
const quick = (code: string, body: object) =>
  admin
    .post(`/api/v1/projects/${ids[code]}/quick-setup`)
    .set(csrf)
    .send({ launch: true, ...body });
const stopped = async (code: string) =>
  (await admin.get(`/api/v1/projects/${ids[code]}/sending-plan`)).body.stopped as string | null;
const change = async (code: string, f: (p: ReturnType<typeof fixtureStore>[number]) => void) => {
  const p = fixtureStore(sourceId).find((x) => x.projectCode === code)!;
  f(p);
  p.updatedAt = new Date(Date.now() + 1000).toISOString();
  expect((await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({ full: true })).body.ok).toBe(true);
};
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'acme');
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

describe('launching without a check that is not complete', () => {
  it('offers the end date and the length as things to ignore, and still refuses when nobody says so', async () => {
    await change('PRX10005', (p) => {
      p.fieldEndAt = ago(1);
      for (const m of p.markets) m.loiMinutes = null;
    });
    const { launch } = await project('PRX10005');
    expect(launch).toMatchObject({ possible: true, blockers: [] });
    expect(launch.skippable.map((c: { key: string }) => c.key)).toEqual(['loi_ir', 'field_dates']);
    const r = await quick('PRX10005', { ignore: ['loi_ir'] });
    expect(r.status).toBe(409);
    expect(r.body.detail).toContain('Field end date');
    expect((await quick('PRX10005', { ignore: ['source_status'] })).status).toBe(400);
  });
  it('launches when told to, remembers only what failed, and can really send after the end date', async () => {
    const r = await quick('PRX10005', { ignore: ['loi_ir', 'field_dates', 'target'] });
    expect(r.body).toMatchObject({ launched: true });
    const d = await project('PRX10005');
    expect(d.lifecycle).toBe('live');
    expect(d.checks.filter((c: { ignored?: boolean }) => c.ignored).map((c: { key: string }) => c.key)).toEqual([
      'loi_ir',
      'field_dates',
    ]);
    expect(await stopped('PRX10005')).toBeNull();
    const log = (await admin.get('/api/v1/audit')).body.items as { action: string; details: { ignored?: string[] } }[];
    expect(log.find((x) => x.action === 'project.lifecycle_changed')!.details.ignored).toEqual([
      'loi_ir',
      'field_dates',
    ]);
  });
  it('can be paused and resumed without asking again', async () => {
    const act = (action: string) =>
      admin.post(`/api/v1/projects/${ids.PRX10005}/lifecycle`).set(csrf).send({ action, reason: 'integration test' });
    expect((await act('pause')).status).toBe(200);
    expect((await act('resume')).status).toBe(200);
  });
  it('counts a new end date from the source again', async () => {
    await change('PRX10005', (p) => (p.fieldEndAt = ago(0.5)));
    expect(await stopped('PRX10005')).toContain('end date');
  });
});

describe('launching without a survey link', () => {
  it('goes live, invites nobody in the country without one, and takes the link later', async () => {
    const link = (cc: string) => `https://st.example/s/${cc}?uid=[UID]`;
    const r = await quick('PRX10001', { ignore: ['entry_link'], entryLinks: { US: link('US') } });
    expect(r.body).toMatchObject({ launched: true });
    const of = async (cc: string) =>
      (await project('PRX10001')).markets.find((m: { countryCode: string }) => m.countryCode === cc);
    expect(await of('US')).toMatchObject({ dispatchAllowed: true });
    expect(await of('GB')).toMatchObject({ dispatchAllowed: false, entryUrl: null });
    const put = await admin
      .put(`/api/v1/projects/${ids.PRX10001}/markets/GB/entry-link`)
      .set(csrf)
      .send({ entryUrl: link('GB') });
    expect(put.status).toBe(200);
    expect(await of('GB')).toMatchObject({ dispatchAllowed: true });
  });
});

describe('what cannot be ignored', () => {
  it('a project the source does not show as LIVE, whatever is ignored', async () => {
    const all = ['vendor_link_active', 'target', 'loi_ir', 'entry_link', 'field_dates', 'audience'];
    expect((await project('PRX10002')).launch.possible).toBe(false);
    expect((await quick('PRX10002', { ignore: all })).status).toBe(409);
  });
  it('a project without a country for Samp360 DIY', async () => {
    const c = new pg.Client({ connectionString: h.adminUrl });
    await c.connect();
    await c.query("update projects set source_status = 'LIVE' where id = $1", [ids.PRX10002]);
    await c.query('update project_markets set vendor_link_id = null where project_id = $1', [ids.PRX10002]);
    await c.end();
    const { launch } = await project('PRX10002');
    expect(launch).toMatchObject({ possible: false, skippable: [] });
  });
});
