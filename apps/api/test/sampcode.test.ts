import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixtureOutbox } from '../src/audience/delivery.js';
import { signSampCode } from '../src/ingestion/signature.js';
import { madpConnection, prepareAudience, quotas } from './audience-setup.js';
import { signIn, startHarness, tenant, type Harness } from './harness.js';

/**
 * SampCode as a project source, over HTTP against a stub that serves SampCode's own shapes: which surveys
 * become projects, how they follow SampCode's status, and outcomes from its signed webhook and response list.
 */
const KEY = `zapx_${'a'.repeat(12)}_${'k'.repeat(32)}`;
const SECRET = 'whsec_sampcode_test_secret_0123456789';
const csrf = { 'x-s360-csrf': '1' };
const BROWSER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';

interface Survey {
  id: string;
  name: string;
  status: string;
  archivedAt: string | null;
  lastModified: string;
  target: number | null;
  category: string | null;
  client: string | null;
  vendors: { code: string; integration: string; status: string; signed?: boolean }[];
  countries: { code: string; target: number | null; completes: number }[];
  quotas: { id: string; label: string; condition: string; target: number; count: number }[];
  responses: Record<string, unknown>[];
  /** SampCode lists the survey but answers 404 for its links, as when the key's member may not open it. */
  noLinks?: boolean;
}
const make = (id: string, name: string, o: Partial<Survey> = {}): Survey => ({
  id,
  name,
  status: 'LIVE',
  archivedAt: null,
  lastModified: '2026-12-28T10:00:00.000Z',
  target: null,
  category: 'B2C',
  client: 'Secret Client Ltd',
  vendors: [{ code: 's360', integration: 'DIRECT', status: 'ACTIVE' }],
  countries: [{ code: 'IN', target: 200, completes: 5 }],
  quotas: [
    { id: 'Q_F', label: 'Female', condition: 'GENDER == 2', target: 100, count: 3 },
    { id: 'Q_M', label: 'Male', condition: 'GENDER == 1', target: 100, count: 2 },
  ],
  responses: [],
  ...o,
});
const OURS = 'cmsurvey0000000000ours01';
const TREK = 'cmsurvey0000000000trek02';
const BOTH = 'cmsurvey0000000000both03';
const ST = { code: 'SAMPTREK', integration: 'PROJEXA', status: 'ACTIVE' };
let surveys: Survey[] = [];
let up = true;
const asked: string[] = [];

/** The routes of SampCode's surveys.controller.ts that Samp360 DIY reads. */
function answer(url: URL): unknown {
  const m = /^\/api\/surveys(?:\/([^/]+)\/(links|countries|quotas|responses))?$/.exec(url.pathname);
  if (!m) return null;
  if (!m[1]) {
    const q = url.searchParams.get('q');
    const size = Number(url.searchParams.get('pageSize'));
    const page = Number(url.searchParams.get('page') ?? 1);
    const hit = surveys.filter(
      (s) =>
        !!s.archivedAt === (url.searchParams.get('archived') === 'true') && (!q || s.id === q || s.name.includes(q)),
    );
    return {
      total: hit.length,
      page,
      pageSize: size,
      items: hit
        .slice((page - 1) * size, page * size)
        .map(({ vendors: _v, countries: _c, quotas: _q, responses: _r, ...s }) => s),
    };
  }
  const s = surveys.find((x) => x.id === m[1]);
  if (!s || (s.noLinks && m[2] === 'links')) return null;
  const link = (v: Survey['vendors'][number], cc?: string) => ({
    vendorId: `ven-${v.code}`,
    vendor: v.code,
    code: v.code,
    integration: v.integration,
    idParam: 'uid',
    idMacro: null,
    status: v.status,
    template: `https://take.example/s/${s.id}?vid=${v.code}${cc ? `&cc=${cc}` : ''}${v.signed ? '&exp=[UNIX_SECONDS]&sig=[HMAC_SHA256]' : ''}&uid=`,
  });
  if (m[2] === 'links')
    return {
      surveyId: s.id,
      live: s.vendors.map((v) => link(v)),
      countries: {
        linkMode: 'COMMON',
        list: s.countries.map((c) => ({ code: c.code, live: s.vendors.map((v) => link(v, c.code)) })),
      },
    };
  if (m[2] === 'countries') return { linkMode: 'COMMON', list: s.countries.map((c) => ({ ...c, vendorIds: [] })) };
  return m[2] === 'quotas' ? s.quotas : s.responses;
}

let h: Harness;
let server: Server;
let admin: Awaited<ReturnType<typeof signIn>>['agent'];
let src: { id: string; webhookUrl: string; endLinks: { status: string; url: string }[]; webhookSecret: null };
let pid: string;
let madp: string;
let people: { id: string; uid: string }[] = [];

const db = async <T extends pg.QueryResultRow>(q: string, p: unknown[] = []) => {
  const c = new pg.Client({ connectionString: h.adminUrl });
  await c.connect();
  try {
    return (await c.query<T>(q, p)).rows;
  } finally {
    await c.end();
  }
};
const sync = async (full = false) => (await admin.post(`/api/v1/sources/${src.id}/sync`).set(csrf).send({ full })).body;
const project = async () => (await admin.get(`/api/v1/projects/${pid}`)).body;
const codes = async () =>
  ((await admin.get('/api/v1/projects')).body.items as { projectCode: string }[]).map((p) => p.projectCode).sort();
const deliver = (type: string, data: unknown, o: { id?: string; secret?: string } = {}) => {
  const body = JSON.stringify({
    id: o.id ?? randomBytes(8).toString('hex'),
    type,
    createdAt: new Date().toISOString(),
    data,
  });
  return h.http
    .post(new URL(src.webhookUrl).pathname)
    .set({ 'content-type': 'application/json', ...signSampCode(o.secret ?? SECRET, body) })
    .send(body);
};
const finished = (n: number, status: string, o: Record<string, unknown> = {}) => ({
  responseId: `resp000000000${n}`,
  surveyId: OURS,
  projectId: 'p',
  status,
  mode: 'CAWI',
  vendor: 's360',
  uid: people[n]!.uid,
  finishedAt: new Date().toISOString(),
  ...o,
});
const outcome = async (n: number) =>
  (
    await db<{ outcome: string | null; approval: string | null }>(
      'select outcome, approval from invitations where id = $1',
      [people[n]!.id],
    )
  )[0]!;
const act = (action: string) =>
  admin.post(`/api/v1/projects/${pid}/lifecycle`).set(csrf).send({ action, reason: 'test' });

beforeAll(async () => {
  server = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'application/json');
    const body = up && req.headers.authorization === `Bearer ${KEY}` ? answer(new URL(req.url!, 'http://x')) : null;
    res.statusCode = !up ? 503 : req.headers.authorization !== `Bearer ${KEY}` ? 401 : body ? 200 : 404;
    res.end(JSON.stringify(body ?? {}));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  surveys = [
    make(OURS, 'Coffee at home'),
    make(TREK, 'Sold through SampTrek', { vendors: [ST] }),
    make(BOTH, 'Pet food', { vendors: [ST, { code: 's360', integration: 'DIRECT', status: 'ACTIVE' }] }),
  ];
  h = await startHarness();
  await tenant(h, 'acme');
  ({ agent: admin } = await signIn(h, 'acme', 'admin@acme.example.invalid'));
});
afterAll(async () => {
  await h?.close();
  await new Promise<void>((r) => server.close(() => r()));
});

describe('the connection', () => {
  const body = () => ({
    kind: 'sampcode',
    name: 'SampCode',
    mode: 'live',
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    apiKey: KEY,
    vendorCode: 's360',
  });
  it('takes a SampCode key only, and gives the addresses SampCode needs', async () => {
    const wrong = await admin
      .post('/api/v1/sources')
      .set(csrf)
      .send({ ...body(), apiKey: `pjx_${'k'.repeat(32)}` });
    expect(wrong.status).toBe(400);
    const r = await admin.post('/api/v1/sources').set(csrf).send(body());
    expect(r.status).toBe(201);
    src = r.body;
    expect(src).toMatchObject({ webhookSecret: null, hasWebhookSecret: false });
    expect(src.webhookUrl).toContain(`/webhooks/sampcode/acme/${src.id}`);
    expect(src.endLinks).toHaveLength(8);
    expect(src.endLinks[0]!.url).toMatch(/\/r\/acme\/sampcode\/complete\?uid=\[UID\]$/);
    expect(JSON.stringify(r.body)).not.toContain(KEY);
    const patch = await admin
      .patch(`/api/v1/sources/${src.id}`)
      .set(csrf)
      .send({ apiKey: `pjx_${'k'.repeat(32)}` });
    expect(patch.status).toBe(400);
  });
});

describe('which surveys become projects', () => {
  it('only those where Samp360 DIY is a vendor; a survey sold through SampTrek is left to SampTrek', async () => {
    const r = await sync(true);
    expect(r).toMatchObject({ ok: true, seen: 3, created: 2 });
    expect(await codes()).toEqual(['SC-00BOTH03', 'SC-00OURS01']);
    expect(r.notes.join(' ')).toContain('1 SampCode survey was left out (SC-00TREK02 Sold through SampTrek)');
    // Both are vendors of one survey: a person is told, by the project's code.
    expect(r.notes.join(' ')).toContain('SC-00BOTH03-S360 also has SampTrek as a vendor');
    const list = (await admin.get('/api/v1/projects')).body.items as { id: string; projectCode: string }[];
    pid = list.find((p) => p.projectCode === 'SC-00OURS01')!.id;
  });
  it('shows the topic, the country, the target and our link, and never the client', async () => {
    const p = await project();
    expect(p).toMatchObject({ source: 'sampcode', sourceStatus: 'LIVE', lifecycle: 'imported' });
    expect(p.markets).toMatchObject([
      {
        countryCode: 'IN',
        targetCompletes: 200,
        vendorTarget: 200,
        entryUrl: `https://take.example/s/${OURS}?vid=s360&cc=IN&uid=[UID]`,
        entryFrom: 'sampcode',
      },
    ]);
    expect(JSON.stringify(p)).not.toMatch(/Secret Client|Coffee at home/);
    expect(p.checks.map((c: { label: string }) => c.label).join(' ')).not.toContain('SampTrek');
    expect(p.checks.some((c: { key: string }) => c.key === 'loi_ir')).toBe(false);
    expect((await quotas(admin, pid)).cells.map((c) => c.name).sort()).toEqual(['Female', 'Male']);
  });
  it('a second sync changes nothing', async () => {
    expect(await sync(true)).toMatchObject({ ok: true, created: 0, updated: 0, unchanged: 2 });
  });
  it('only ever reads, and never asks for the survey record with its access settings', () => {
    expect(asked.every((a) => a.startsWith('GET /api/surveys'))).toBe(true);
    expect(asked.some((a) => /^GET \/api\/surveys\/[^/?]+$/.test(a))).toBe(false);
  });
  it('a link that starts to need a signature is taken away and is named, with the reason, before launch', async () => {
    const s = surveys[0]!;
    s.vendors[0]!.signed = true;
    await sync();
    const p = await project();
    expect(p.markets[0].entryUrl).toBeNull();
    // A person may launch without it, but only by saying so: nobody is invited there until the link is back.
    const link = p.launch.skippable.find((c: { key: string }) => c.key === 'entry_link');
    expect(link.text).toContain('turn off signed entry links');
    const paste = await admin
      .put(`/api/v1/projects/${pid}/markets/IN/entry-link`)
      .set(csrf)
      .send({ entryUrl: 'https://take.example/s/x?uid=[UID]' });
    expect(paste.body.code ?? paste.body.type).toContain('entry_from_source');
    s.vendors[0]!.signed = false;
    await sync();
    expect((await project()).markets[0].entryUrl).toContain('[UID]');
  });
});

describe('outcomes', () => {
  beforeAll(async () => {
    expect((await act('mark_ready')).body.lifecycle).toBe('ready');
    madp = await madpConnection(admin);
    await prepareAudience(admin, pid, 60, 30);
    expect((await act('launch')).body.lifecycle).toBe('live');
    const policy = {
      mode: 'manual',
      batchSize: 50,
      dailyMax: 1000,
      reviewIntervalMinutes: 5,
      quietStartHour: 0,
      quietEndHour: 0,
      timezone: 'UTC',
      reminderOffsetsHours: [24],
      allowedPanels: ['t2o'],
      linkValidDays: 7,
      escalateRefusalPercent: 50,
      speederPercent: 40,
      reason: 'test policy',
    };
    expect((await admin.put(`/api/v1/projects/${pid}/execution/policy`).set(csrf).send(policy)).status).toBe(200);
    const cell = (await quotas(admin, pid)).cells.find((c) => c.name === 'Female')!;
    const b = await admin
      .post(`/api/v1/projects/${pid}/batches`)
      .set(csrf)
      .send({ cellId: cell.id, size: 8, reason: 'test batch' });
    expect(b.body.status).toBe('sent');
    const rows = await db<{ id: string }>("select id from invitations where status = 'sent' order by ref");
    people = rows.map(({ id }) => ({ id, uid: fixtureOutbox(madp).get(`inv-${id}`)!.link.split('/').pop()! }));
  });

  it('a click goes to the SampCode survey with our reference', async () => {
    const r = await h.http.get(`/api/v1/i/acme/${people[0]!.uid}`).set('user-agent', BROWSER);
    expect(r.headers.location).toBe(`https://take.example/s/${OURS}?vid=s360&cc=IN&uid=${people[0]!.uid}`);
  });
  it('refuses webhooks until the secret is pasted, and then a wrong signature', async () => {
    expect((await deliver('response.finished', finished(0, 'complete'))).status).toBe(401);
    const set = await admin.put(`/api/v1/sources/${src.id}/webhook-secret`).set(csrf).send({ secret: SECRET });
    expect(set.status).toBe(200);
    expect((await deliver('response.finished', finished(0, 'complete'), { secret: 'whsec_wrong' })).status).toBe(401);
    expect((await outcome(0)).outcome).toBeNull();
  });
  it('a signed complete is recorded once, and the log keeps no survey token', async () => {
    const body = finished(0, 'complete');
    expect((await deliver('response.finished', body, { id: 'evt-1' })).body.status).toBe('processed');
    expect((await deliver('response.finished', body, { id: 'evt-1' })).body.status).toBe('duplicate');
    // The address shown while SampCode was called SampCloud still works.
    const old = JSON.stringify({
      id: 'evt-1',
      type: 'response.finished',
      createdAt: new Date().toISOString(),
      data: body,
    });
    const viaOld = await h.http
      .post(new URL(src.webhookUrl).pathname.replace('sampcode', 'sampcloud'))
      .set({ 'content-type': 'application/json', ...signSampCode(SECRET, old) })
      .send(old);
    expect(viaOld.body.status).toBe('duplicate');
    expect(await outcome(0)).toEqual({ outcome: 'complete', approval: null });
    expect(JSON.stringify(await db('select payload from inbound_events'))).not.toContain(people[0]!.uid);
  });
  it("does not even store other vendors' respondents", async () => {
    const r = await deliver('response.finished', finished(1, 'complete', { vendor: 'OTHER', uid: 'someone-else' }), {
      id: 'evt-other',
    });
    expect(r.body.status).toBe('ignored');
    expect(await db("select 1 from inbound_events where event_id = 'evt-other'")).toHaveLength(0);
  });
  it('a quality review decides the complete; one that comes too early is tried again', async () => {
    const review = (n: number, decision: string) => ({
      responseId: `resp000000000${n}`,
      surveyId: OURS,
      uid: people[n]!.uid,
      decision,
    });
    expect((await deliver('response.review_decided', review(0, 'accepted'))).body.status).toBe('processed');
    expect((await outcome(0)).approval).toBe('approved');
    expect((await deliver('response.review_decided', review(1, 'rejected'))).body.status).toBe('failed');
    await deliver('response.finished', finished(1, 'complete'));
    const [e] = await db<{ id: string }>("select id from inbound_events where status = 'failed'");
    expect((await admin.post(`/api/v1/sources/events/${e!.id}/retry`).set(csrf).send({})).body.status).toBe(
      'processed',
    );
    expect(await outcome(1)).toEqual({ outcome: 'complete', approval: 'rejected' });
  });
  it('the response list fills in what no webhook brought, and an invoiced survey settles the rest', async () => {
    const row = (n: number, status: string, reviewState = 'NONE') => ({
      id: `resp000000000${n}`,
      uid: people[n]!.uid,
      status,
      reviewState,
      country: 'IN',
      startedAt: new Date(Date.now() - 600_000).toISOString(),
      completedAt: new Date().toISOString(),
      device: 'mobile',
      vendor: { code: 's360', name: 'Samp360 DIY' },
    });
    surveys[0]!.responses = [
      row(0, 'COMPLETE', 'ACCEPTED'),
      row(1, 'QUALITY_FAIL', 'REJECTED'),
      row(2, 'COMPLETE'),
      row(3, 'TERMINATE'),
      { ...row(4, 'COMPLETE'), vendor: { code: 'OTHER', name: 'Other' } },
    ];
    const run = () => admin.post(`/api/v1/projects/${pid}/reconciliation`).set(csrf).send({});
    expect((await run()).body).toMatchObject({ status: 'finished', summary: { sessions: 4, differences: 0 } });
    expect(await outcome(2)).toEqual({ outcome: 'complete', approval: null });
    expect((await outcome(3)).outcome).toBe('terminate');
    expect((await outcome(4)).outcome).toBeNull();
    surveys[0]!.status = 'INVOICING';
    await run();
    expect((await outcome(2)).approval).toBe('approved');
    expect((await outcome(1)).approval).toBe('rejected');
    surveys[0]!.status = 'LIVE';
  });
  it('the shared end link finds the project from the respondent, and says nothing about a stranger', async () => {
    const go = (uid: string) => h.http.get(`/api/v1/r/acme/sampcode/complete?uid=${uid}`);
    expect((await go(people[0]!.uid)).headers.location).toMatch(/\/done\/complete$/);
    expect((await go('stranger-reference')).headers.location).toMatch(/\/done\/complete$/);
    await h.http.get(`/api/v1/r/acme/sampcloud/complete?uid=${people[0]!.uid}`);
    const rows = await db<{ project_id: string }>('select project_id from redirect_hits');
    expect(rows).toEqual([{ project_id: pid }, { project_id: pid }]);
  });
});

describe('following SampCode', () => {
  it('a pause arrives at once by webhook, even when SampCode cannot be read, and later reads still count', async () => {
    up = false;
    const r = await deliver('survey.status_changed', { surveyId: OURS, projectId: 'p', from: 'LIVE', to: 'PAUSED' });
    expect(r.body.status).toBe('processed');
    expect(await project()).toMatchObject({ lifecycle: 'source_hold', sourceStatus: 'HOLD' });
    up = true;
    // Live again, with the survey's date unchanged: the next poll must not take this for an old copy.
    expect(await sync()).toMatchObject({ ok: true });
    expect(await project()).toMatchObject({ lifecycle: 'paused', sourceStatus: 'LIVE' });
    expect((await act('resume')).body.lifecycle).toBe('live');
  });
  it('a status change of a survey that is not ours is ignored', async () => {
    const r = await deliver('survey.status_changed', { surveyId: TREK, from: 'LIVE', to: 'PAUSED' });
    expect(r.body.status).toBe('ignored');
    expect(await codes()).toHaveLength(2);
  });
  it('holding our vendor stops sending there although the survey keeps its date', async () => {
    surveys[0]!.vendors[0]!.status = 'HOLD';
    await sync();
    expect((await project()).markets[0]).toMatchObject({ vendorLinkStatus: 'HOLD', dispatchAllowed: false });
    surveys[0]!.vendors[0]!.status = 'ACTIVE';
    await sync();
    expect((await project()).markets[0].dispatchAllowed).toBe(true);
  });
  it('a deleted survey is put on hold, and comes back as paused', async () => {
    const all = surveys;
    surveys = all.filter((s) => s.id !== OURS);
    await sync();
    expect(await project()).toMatchObject({ lifecycle: 'source_hold', dispatchAllowed: false });
    surveys = all;
    await sync();
    expect((await project()).lifecycle).toBe('paused');
  });
  it('names a survey SampCode lists but will not show, instead of skipping it quietly', async () => {
    const hidden = make('cmsurvey0000000000hide04', 'Hidden from the key', { noLinks: true });
    surveys = [...surveys, hidden];
    const r = await sync(true);
    expect(r.ok).toBe(true);
    expect(r.notes.join(' ')).toContain('1 SampCode survey could not be read (SC-00HIDE04 Hidden from the key)');
    surveys = surveys.filter((s) => s !== hidden);
  });
  it('an outage holds nothing and keeps the checkpoint', async () => {
    up = false;
    expect((await sync()).ok).toBe(false);
    up = true;
    expect((await project()).lifecycle).toBe('paused');
  });
  it('a closed survey closes the project', async () => {
    surveys[0]!.status = 'CLOSED';
    await sync();
    expect((await project()).lifecycle).toBe('closed');
  });
});

describe('FIXTURE mode', () => {
  it('loads two labelled samples', async () => {
    const c = await admin
      .post('/api/v1/sources')
      .set(csrf)
      .send({ kind: 'sampcode', name: 'Samples', mode: 'fixture', vendorCode: 'S360' });
    const r = await admin.post(`/api/v1/sources/${c.body.id}/sync`).set(csrf).send({ full: true });
    expect(r.body).toMatchObject({ ok: true, created: 2 });
  });
});
