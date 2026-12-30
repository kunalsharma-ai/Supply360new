import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureCells, fixtureRelease, fixtureStore } from '../src/ingestion/samptrek/fixture.js';
import { madpConnection, quotas, type Cell } from './audience-setup.js';
import { signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
const csrf = { 'x-s360-csrf': '1' };
type Agent = Awaited<ReturnType<typeof signIn>>['agent'];
let admin: Agent;
let other: Agent;
let source: { id: string };

interface Req {
  id: string;
  code: string;
  state: string;
  blockers: string[];
  applied: number;
  released: number;
  plan: { wave: number; released: boolean; applied: boolean; markets: { countryCode: string; completes: number }[] }[];
  attributes: { key: string; matched: boolean; match: { madpKey: string; matchedBy?: string } | null }[];
  project: { id: string; projectCode: string } | null;
}
const sync = () => admin.post(`/api/v1/sources/${source.id}/sync`).set(csrf).send({});
const req = async () =>
  ((await admin.get('/api/v1/sample-requests')).body.data as Req[]).find((r) => r.code === 'SR-PRX10002-01')!;
const deCells = async (projectId: string) =>
  (await quotas(admin, projectId)).cells.filter((c) => c.countryCode === 'DE');

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'acme');
  await tenant(h, 'other');
  ({ agent: admin } = await signIn(h, 'acme', 'admin@acme.example.invalid'));
  ({ agent: other } = await signIn(h, 'other', 'admin@other.example.invalid'));
  const r = await admin
    .post('/api/v1/sources')
    .set(csrf)
    .send({ kind: 'samptrek', name: 'SampTrek (FIXTURE)', mode: 'fixture', vendorCode: 'S360' });
  expect(r.status).toBe(201);
  source = r.body;
});
afterAll(async () => h?.close());

describe('SampTrek Marketplace sample requests', () => {
  it('reads sample requests with the sync, linked to the imported project, with the same batches and sizes', async () => {
    const s = await admin.post(`/api/v1/sources/${source.id}/sync`).set(csrf).send({ full: true });
    expect(s.body).toMatchObject({ ok: true, sampleRequests: 1 });
    const r = await req();
    expect(r.project?.projectCode).toBe('PRX10002');
    expect(r.plan.map((w) => [w.wave, w.markets[0]!.completes, w.released])).toEqual([
      [1, 40, true],
      [2, 80, false],
      [3, 60, false],
      [4, 70, false],
      [5, 50, false],
    ]);
    // MADP is not connected and matching is Manual: every attribute waits for a person.
    expect(r.state).toBe('needs_matching');
    expect((await other.get('/api/v1/sample-requests')).body.data).toEqual([]);
  });

  it('suggests same-name MADP attributes; Automatic matching uses them, never a guess', async () => {
    await madpConnection(admin);
    const a = (await admin.get('/api/v1/sample-requests/attributes')).body;
    const by = (k: string) => a.attributes.find((x: { key: string }) => x.key === k);
    expect(by('gender').suggestion).toEqual({
      madpKey: 'demographics.gender',
      values: { Male: ['male'], Female: ['female'] },
    });
    expect(by('education').suggestion.madpKey).toBe('consumer.education_level');
    expect(by('pet16').suggestion).toBeNull();
    expect(by('gender').match).toBeNull(); // Manual: only a suggestion

    expect(
      (await admin.put('/api/v1/sample-requests/settings').set(csrf).send({ matching: 'auto', apply: 'manual' }))
        .status,
    ).toBe(200);
    const r = await req();
    expect(r.attributes.map((x) => [x.key, x.matched, x.match?.matchedBy ?? null])).toEqual([
      ['gender', true, 'auto'],
      ['education', true, 'auto'],
      ['pet16', false, null],
    ]);
    expect(r.blockers).toEqual(['Match “Pet owned” with a MADP attribute.']);
  });

  it('a person matches the rest; special-category MADP attributes are refused', async () => {
    const bad = await admin
      .put('/api/v1/sample-requests/attributes/t2o/pet16')
      .set(csrf)
      .send({ madpKey: 'demographics.ethnicity', values: { Dog: ['x'], Cat: ['y'] } });
    expect(bad.status).toBe(403);
    const ok = await admin
      .put('/api/v1/sample-requests/attributes/t2o/pet16')
      .set(csrf)
      .send({ madpKey: 'location.urbanicity', values: { Dog: ['urban'], Cat: ['suburban', 'rural'] } });
    expect(ok.status).toBe(200);
    expect((await req()).state).toBe('ready');
  });

  it('Manual apply puts the audience and batch 1 on the project cells', async () => {
    const r = await req();
    const a = await admin.post(`/api/v1/sample-requests/${r.id}/apply`).set(csrf).send({});
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ state: 'applied', applied: 1, appliedCompletes: { DE: 40 } });
    const [cell] = await deCells(r.project!.id);
    expect(cell).toMatchObject({ allocation: 40, inviteCap: Math.ceil((40 * 3 * 100) / 22) });
    expect(cell!.criteria).toEqual({
      panels: ['t2o'],
      categories: ['consumer'],
      attributes: [
        { key: 'demographics.gender', values: ['male', 'female'] },
        { key: 'consumer.education_level', values: ['bachelor', 'postgraduate'] },
        { key: 'location.urbanicity', values: ['urban', 'suburban', 'rural'] },
      ],
    });
    // Nothing new to apply.
    expect((await admin.post(`/api/v1/sample-requests/${r.id}/apply`).set(csrf).send({})).status).toBe(409);
  });

  it('a batch released at SampTrek waits for a person in Manual, and is applied by itself in Automatic', async () => {
    fixtureRelease(source.id, 'SR-PRX10002-01');
    await sync();
    let r = await req();
    expect(r).toMatchObject({ state: 'new_batch', released: 2, applied: 1 });
    await admin.put('/api/v1/sample-requests/settings').set(csrf).send({ matching: 'auto', apply: 'auto' });
    r = await req();
    expect(r).toMatchObject({ state: 'applied', applied: 2 });
    expect((await deCells(r.project!.id))[0]!.allocation).toBe(120);

    fixtureRelease(source.id, 'SR-PRX10002-01');
    await sync();
    r = await req();
    expect(r).toMatchObject({ state: 'applied', applied: 3 });
    expect(r.plan.filter((w) => w.applied).map((w) => w.markets[0]!.completes)).toEqual([40, 80, 60]);
    expect((await deCells(r.project!.id))[0]!.allocation).toBe(180);
  });

  it("SampTrek's exact quotas arrive as cells; each gets the audience narrowed to its answer and its share", async () => {
    const cond = (v: string) => [
      { source: 'marketplace', sampleRequest: 'SR-PRX10002-01', panel: 't2o', key: 'gender', values: [v] },
    ];
    fixtureCells(source.id).PRX10002 = {
      DE: [
        {
          id: 'mk-male',
          group: 'Gender',
          name: 'Male',
          conditions: cond('Male'),
          target: 180,
          completes: 0,
          isOpen: true,
        },
        {
          id: 'mk-female',
          group: 'Gender',
          name: 'Female',
          conditions: cond('Female'),
          target: 120,
          completes: 0,
          isOpen: true,
        },
      ],
    };
    const p = fixtureStore(source.id).find((x) => x.projectCode === 'PRX10002')!;
    p.updatedAt = new Date().toISOString();
    await sync();
    const r = await req();
    expect(r).toMatchObject({ state: 'applied', applied: 3 }); // Automatic: applied again by itself
    const cells = await deCells(r.project!.id);
    const by = (n: string) => cells.find((c) => c.name === n)!;
    expect(by('Male').allocation).toBe(108); // 180 released, split 180:120
    expect(by('Female').allocation).toBe(72);
    const gender = (c: Cell) =>
      (c.criteria as { attributes: { key: string; values: string[] }[] }).attributes.find(
        (a) => a.key === 'demographics.gender',
      )!.values;
    expect(gender(by('Male'))).toEqual(['male']);
    expect(gender(by('Female'))).toEqual(['female']);
  });

  it('a nested SampTrek quota cell (Male × Bachelor) is narrowed on every one of its attributes', async () => {
    const cond = (g: string, e: string) => [
      { source: 'marketplace', sampleRequest: 'SR-PRX10002-01', panel: 't2o', key: 'gender', values: [g] },
      { source: 'marketplace', sampleRequest: 'SR-PRX10002-01', panel: 't2o', key: 'education', values: [e] },
    ];
    const cell = (id: string, g: string, e: string, target: number) => ({
      id,
      group: 'Gender × Education level',
      name: `${g} · ${e}`,
      conditions: cond(g, e),
      target,
      completes: 0,
      isOpen: true,
    });
    fixtureCells(source.id).PRX10002 = {
      DE: [
        cell('mk-m-b', 'Male', 'Bachelor', 90),
        cell('mk-m-p', 'Male', 'Postgraduate', 60),
        cell('mk-f-b', 'Female', 'Bachelor', 90),
        cell('mk-f-p', 'Female', 'Postgraduate', 60),
      ],
    };
    const p = fixtureStore(source.id).find((x) => x.projectCode === 'PRX10002')!;
    p.updatedAt = new Date().toISOString();
    await sync();
    const r = await req();
    expect(r.state).toBe('applied');
    const cells = await deCells(r.project!.id);
    const attrs = (n: string) =>
      Object.fromEntries(
        (
          cells.find((c) => c.name === n)!.criteria as { attributes: { key: string; values: string[] }[] }
        ).attributes.map((a) => [a.key, a.values]),
      );
    const mb = attrs('Male · Bachelor');
    expect(mb['demographics.gender']).toEqual(['male']);
    const edu = Object.entries(mb).find(([k]) => /educ/i.test(k))!;
    expect(edu[1]).toHaveLength(1);
    expect(attrs('Female · Postgraduate')['demographics.gender']).toEqual(['female']);
    expect(Object.entries(attrs('Female · Postgraduate')).find(([k]) => /educ/i.test(k))![1]).not.toEqual(edu[1]);
    expect(cells.find((c) => c.name === 'Male · Bachelor')!.allocation).toBe(54); // 180 released, 90 of 300
  });

  it("Launch set to Automatic: launched with SampTrek's own entry link once SampTrek is live; until then it says why", async () => {
    const set = (launch: string) =>
      admin.put('/api/v1/sample-requests/settings').set(csrf).send({ matching: 'auto', apply: 'auto', launch });
    expect((await set('auto')).status).toBe(200);
    let r = await req();
    expect(r.blockers.join(' ')).toMatch(/Automatic launch waits: .*TEST/);
    const proj = async () => (await admin.get(`/api/v1/projects/${r.project!.id}`)).body;
    expect((await proj()).lifecycle).toBe('imported');

    const p = fixtureStore(source.id).find((x) => x.projectCode === 'PRX10002')!;
    p.status = 'LIVE';
    p.markets[0]!.status = 'LIVE';
    p.markets[0]!.vendorLinks[0]!.entryLink = 'https://samptrek.example/s/PRX10002?vid=[UID]';
    p.updatedAt = new Date().toISOString();
    await sync();
    r = await req();
    expect(r.blockers).toEqual([]);
    expect((await proj()).lifecycle).toBe('live');
    const log = (await admin.get('/api/v1/audit')).body.items as {
      action: string;
      targetId: string;
      actorEmail?: string | null;
      details: { via?: string; to?: string };
    }[];
    const moves = log.filter((a) => a.action === 'project.lifecycle_changed' && a.targetId === r.project!.id);
    expect(moves.map((a) => a.details.to).sort()).toEqual(['live', 'ready']);
    await set('manual');
  });

  it('a request stopped at SampTrek shows as stopped and is not applied again', async () => {
    fixtureRelease(source.id, 'SR-PRX10002-01', true);
    await sync();
    const r = await req();
    expect(r.state).toBe('stopped');
    expect((await admin.post(`/api/v1/sample-requests/${r.id}/apply`).set(csrf).send({})).status).toBe(409);
    const audit = await admin.get('/api/v1/audit?targetType=sample_request');
    expect(audit.status).toBe(200);
  });
});
