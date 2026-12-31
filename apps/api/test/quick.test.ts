import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureStore } from '../src/ingestion/samptrek/fixture.js';
import { madpConnection, quotas } from './audience-setup.js';
import { PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
type Agent = Awaited<ReturnType<typeof signIn>>['agent'];
let admin: Agent;
let sourceId: string;
const csrf = { 'x-s360-csrf': '1' };
const ids: Record<string, string> = {};
const project = async (code: string) => (await admin.get(`/api/v1/projects/${ids[code]}`)).body;
const plan = (code: string) => admin.get(`/api/v1/projects/${ids[code]}/quick-setup`);
const quick = (code: string, body: object, who = admin) =>
  who.post(`/api/v1/projects/${ids[code]}/quick-setup`).set(csrf).send(body);
const links = { US: 'https://st.example/s/US?uid=[UID]', GB: 'https://st.example/s/GB?uid=[UID]' };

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
});
afterAll(async () => h?.close());

describe("a project whose link and audience came with the client's order", () => {
  it('says what stops it while MADP is missing, and changes nothing', async () => {
    const d = await project('PRX10005');
    expect(d.launch).toMatchObject({ possible: false, missingLinks: [] });
    expect(d.launch.blockers.join()).toContain('MADP is not connected');
    expect((await quick('PRX10005', { launch: true })).status).toBe(409);
    await madpConnection(admin);
  });
  it('needs no approval: the link is there and healthcare professionals are already chosen', async () => {
    const d = await project('PRX10005');
    expect(d.markets[0]).toMatchObject({ entryFrom: 'samptrek', entryUrl: expect.stringContaining('[UID]') });
    expect(d.launch).toEqual({ possible: true, blockers: [], skippable: [], missingLinks: [] });
    const p = (await plan('PRX10005')).body;
    expect(p.cells).toHaveLength(1);
    expect(p.cells[0]).toMatchObject({
      chosen: false,
      criteria: { panels: ['mho'], categories: ['healthcare_professional'] },
      basis: 'Target group: Pharmacist',
      needed: 2,
      cap: 12,
    });
    expect((await quotas(admin, ids.PRX10005!)).cells[0]!.criteria).toBeNull();
  });
  it('launches in one press, with every step in the audit log and no invitation sent', async () => {
    const r = await quick('PRX10005', { launch: true });
    expect(r.body).toMatchObject({ launched: true, chosen: 1, problems: [] });
    expect(r.body.held).toBeGreaterThan(0);
    const d = await project('PRX10005');
    expect(d).toMatchObject({ lifecycle: 'live', dispatchAllowed: true, launch: null });
    expect(d.checks.every((c: { ok: boolean }) => c.ok)).toBe(true);
    const log = (await admin.get('/api/v1/audit')).body.items as { action: string; targetId: string }[];
    for (const a of ['quota.mapped', 'allocation.updated', 'audience.reserved', 'project.lifecycle_changed'])
      expect(log.some((x) => x.action === a)).toBe(true);
    const ex = (await admin.get(`/api/v1/projects/${ids.PRX10005}/execution`)).body;
    expect(ex.batches ?? []).toHaveLength(0);
    expect((await quick('PRX10005', { launch: true })).status).toBe(409);
  });
});

describe('a project without its link', () => {
  it('asks for the link in the same step, and a refused launch changes nothing', async () => {
    const d = await project('PRX10001');
    expect(d.launch).toEqual({ possible: true, blockers: [], skippable: [], missingLinks: ['GB', 'US'] });
    const r = await quick('PRX10001', { launch: true, entryLinks: { US: links.US } });
    expect(r.status).toBe(409);
    expect(r.body.detail).toContain('GB');
    expect((await quick('PRX10001', { launch: true, entryLinks: { US: 'https://st.example/s/US' } })).status).toBe(400);
    expect((await quotas(admin, ids.PRX10001!)).cells.every((c) => !c.criteria && !c.held)).toBe(true);
    expect((await project('PRX10001')).markets.every((m: { entryUrl: string | null }) => !m.entryUrl)).toBe(true);
  });
  it("keeps what a person chose, and sets up the rest from SampTrek's cells", async () => {
    const own = (await quotas(admin, ids.PRX10001!)).cells.find((c) => c.name === 'Female')!;
    const criteria = { panels: ['mfr'], attributes: [{ key: 'demographics.gender', values: ['female'] }] };
    await admin.put(`/api/v1/projects/${ids.PRX10001}/quotas/${own.id}/mapping`).set(csrf).send({ criteria });
    const r = await quick('PRX10001', { launch: false });
    expect(r.body).toMatchObject({ launched: false, chosen: 2 });
    const { cells } = await quotas(admin, ids.PRX10001!);
    expect(cells.find((c) => c.name === 'Female')!.criteria).toEqual(criteria);
    expect(cells.find((c) => c.name === 'Male')!.criteria).toMatchObject({
      categories: ['consumer'],
      attributes: [{ key: 'demographics.gender', values: ['male'] }],
    });
    expect(cells.every((c) => c.inviteCap && c.held > 0 && c.held <= c.inviteCap)).toBe(true);
    const l = await quick('PRX10001', { launch: true, entryLinks: links });
    expect(l.body).toMatchObject({ launched: true, chosen: 0, held: 0 });
    expect((await project('PRX10001')).markets[0].entryFrom).toBe('person');
  });
});

describe('what it refuses', () => {
  it('never launches a project SampTrek does not show as LIVE', async () => {
    expect((await project('PRX10002')).launch.blockers[0]).toContain('TEST');
    expect((await quick('PRX10002', { launch: true })).status).toBe(409);
    expect((await quick('PRX10003', { launch: false })).body.code).toBe('project_stopped');
  });
  it('needs the rights of every step, and stays inside the tenant', async () => {
    await admin
      .post('/api/v1/users')
      .set(csrf)
      .send({
        email: 'exec@acme.example.invalid',
        name: 'Exec',
        roles: ['supply_executive'],
        password: PASSWORD,
      });
    const { agent } = await signIn(h, 'acme', 'exec@acme.example.invalid');
    expect((await quick('PRX10002', { launch: false }, agent)).status).toBe(403);
    expect((await agent.get(`/api/v1/projects/${ids.PRX10002}`)).body.launch.blockers.join()).toContain('Your role');
    const { agent: other } = await signIn(h, 'other', 'admin@other.example.invalid');
    expect((await quick('PRX10002', { launch: false }, other)).status).toBe(404);
  });
  it('a new link from SampTrek replaces a pasted one; a changed vendor link drops the pasted one', async () => {
    const st = fixtureStore(sourceId).find((x) => x.projectCode === 'PRX10001')!;
    const [us, gb] = st.markets;
    us!.vendorLinks[0]!.entryLink = 'https://samptrek.example/s/NEW?vid=[UID]';
    gb!.vendorLinks[0]!.id = 'fx-vl-3b';
    st.updatedAt = new Date(Date.now() + 1000).toISOString();
    await admin.post(`/api/v1/sources/${sourceId}/sync`).set(csrf).send({});
    const ms = (await project('PRX10001')).markets as { countryCode: string; entryUrl: string; entryFrom: string }[];
    expect(ms.find((m) => m.countryCode === 'US')).toMatchObject({
      entryUrl: 'https://samptrek.example/s/NEW?vid=[UID]',
      entryFrom: 'samptrek',
    });
    expect(ms.find((m) => m.countryCode === 'GB')).toMatchObject({ entryUrl: null, entryFrom: null });
  });
});

describe('the project list', () => {
  it('shows what is needed, under the topic and not the client', async () => {
    const r = await admin.get('/api/v1/projects?q=PRX10005-S360');
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({
      name: 'Health and medicine',
      targetGroups: ['Pharmacist'],
      loiMinutes: [5, 5],
      irPercent: [50, 50],
    });
  });
});
