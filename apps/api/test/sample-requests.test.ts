import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureRelease } from '../src/ingestion/samptrek/fixture.js';
import { madpConnection, quotas } from './audience-setup.js';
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
