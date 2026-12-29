import type { SourceSession } from './types.js';
import type { ProjectSource } from '../adapter.js';
import { StProject, StQuotas, StSampleRequest, type StClient, type StListItem } from './types.js';

/**
 * FIXTURE mode: labelled sample projects shaped exactly like SampTrek's public API, used until a live key is
 * verified. Nothing here is real client data. Each connection gets its own copy, so tests and demos can change a
 * project (for example put it on HOLD) and watch Supply360 react, the same way a live SampTrek change would arrive.
 */
const now = Date.now();
const day = 86_400_000;
const iso = (offsetDays: number) => new Date(now + offsetDays * day).toISOString();

export const FIXTURE_VENDOR_CODE = 'S360';

function link(id: string, status: string, target: number, completes: number) {
  return { id, status, targetCompletes: target, completes, vendor: { id: 'v-s360', name: 'Supply360', code: 'S360' } };
}
const other = (id: string) => ({
  id,
  status: 'ACTIVE',
  targetCompletes: 100,
  completes: 12,
  vendor: { id: 'v-other', name: 'Another vendor', code: 'OTH' },
});

export function fixtureProjects(): StProject[] {
  return [
    {
      id: 'fx-prj-10001',
      projectCode: 'PRX10001',
      name: 'FIXTURE · Grocery shopper tracker Q1',
      type: 'TRACKER',
      category: 'Retail',
      status: 'LIVE',
      fieldStartAt: iso(-3),
      fieldEndAt: iso(18),
      updatedAt: iso(-1),
      client: { name: 'FIXTURE Client A' },
      projectManager: { name: 'FIXTURE PM' },
      markets: [
        {
          countryCode: 'US',
          language: 'en',
          targetGroup: 'Adults 18+, main grocery shopper',
          status: 'LIVE',
          loiMinutes: 12,
          irPercent: 45,
          targetCompletes: 800,
          completes: 214,
          vendorLinks: [link('fx-vl-1', 'ACTIVE', 400, 96), other('fx-vl-2')],
        },
        {
          countryCode: 'GB',
          language: 'en',
          targetGroup: 'Adults 18+, main grocery shopper',
          status: 'LIVE',
          loiMinutes: 12,
          irPercent: 40,
          targetCompletes: 400,
          completes: 88,
          vendorLinks: [link('fx-vl-3', 'ACTIVE', 200, 41)],
        },
      ],
    },
    {
      id: 'fx-prj-10002',
      projectCode: 'PRX10002',
      name: 'FIXTURE · EV purchase intent',
      type: 'ADHOC',
      category: 'Automotive',
      status: 'TEST',
      fieldStartAt: iso(2),
      fieldEndAt: iso(20),
      updatedAt: iso(-2),
      client: { name: 'FIXTURE Client B' },
      projectManager: { name: 'FIXTURE PM' },
      markets: [
        {
          countryCode: 'DE',
          language: 'de',
          targetGroup: 'Car owners intending to buy in 12 months',
          status: 'TEST',
          loiMinutes: 18,
          irPercent: 22,
          targetCompletes: 300,
          completes: 0,
          vendorLinks: [link('fx-vl-4', 'ACTIVE', 300, 0)],
        },
      ],
    },
    {
      id: 'fx-prj-10003',
      projectCode: 'PRX10003',
      name: 'FIXTURE · Streaming habits (on hold)',
      type: 'ADHOC',
      category: 'Media',
      status: 'HOLD',
      fieldStartAt: iso(-10),
      fieldEndAt: iso(5),
      updatedAt: iso(-4),
      client: { name: 'FIXTURE Client C' },
      projectManager: { name: 'FIXTURE PM' },
      markets: [
        {
          countryCode: 'IN',
          language: 'en',
          targetGroup: 'Adults 18-45 with a streaming subscription',
          status: 'HOLD',
          loiMinutes: 10,
          irPercent: 60,
          targetCompletes: 1000,
          completes: 412,
          vendorLinks: [link('fx-vl-5', 'PAUSED', 500, 230)],
        },
      ],
    },
    {
      id: 'fx-prj-10004',
      projectCode: 'PRX10004',
      name: 'FIXTURE · Grocery shopper tracker Q2 (recontact wave)',
      type: 'TRACKER',
      category: 'Retail',
      status: 'TEST',
      fieldStartAt: iso(5),
      fieldEndAt: iso(30),
      updatedAt: iso(-5),
      client: { name: 'FIXTURE Client A' },
      projectManager: { name: 'FIXTURE PM' },
      markets: [
        {
          countryCode: 'US',
          language: 'en',
          targetGroup: 'Q1 participants, main grocery shopper',
          status: 'TEST',
          loiMinutes: 12,
          irPercent: 70,
          targetCompletes: 300,
          completes: 0,
          vendorLinks: [link('fx-vl-6', 'ACTIVE', 300, 0)],
        },
      ],
    },
    {
      // SampTrek already said who it is for and sent Supply360's link: launching is the only step left.
      id: 'fx-prj-10005',
      projectCode: 'PRX10005',
      name: 'FIXTURE · Medicine counselling study',
      type: 'ADHOC',
      category: 'Healthcare-Professional',
      status: 'LIVE',
      fieldStartAt: iso(-6),
      fieldEndAt: iso(21),
      updatedAt: iso(-6),
      client: { name: 'FIXTURE Client D' },
      projectManager: { name: 'FIXTURE PM' },
      markets: [
        {
          countryCode: 'US',
          language: 'en',
          targetGroup: 'Pharmacist',
          status: 'LIVE',
          loiMinutes: 5,
          irPercent: 50,
          targetCompletes: 2,
          completes: 0,
          vendorLinks: [
            { ...link('fx-vl-7', 'ACTIVE', 2, 0), entryLink: 'https://samptrek.example/s/FXPHARMACIST?vid=[UID]' },
          ],
        },
      ],
    },
  ].map((p) => StProject.parse(p));
}

/** Quota cells, shaped like SampTrek's `GET /projects/{ref}/quotas`. Markets without cells are listed empty. */
const FIXTURE_CELLS: Record<string, Record<string, StQuotas['markets'][number]['cells']>> = {
  PRX10001: {
    US: [
      {
        id: 'fx-q-us-f',
        group: 'Gender',
        name: 'Female',
        conditions: [{ source: 'gate', questionId: 'q_gender', values: ['female'] }],
        target: 400,
        completes: 110,
        isOpen: true,
      },
      {
        id: 'fx-q-us-m',
        group: 'Gender',
        name: 'Male',
        conditions: [{ source: 'gate', questionId: 'q_gender', values: ['male'] }],
        target: 400,
        completes: 104,
        isOpen: true,
      },
    ],
  },
};

const cellStores = new Map<string, typeof FIXTURE_CELLS>();
/** The mutable quota cells behind one connection, so tests and demos can change a cell like SampTrek would. */
export function fixtureCells(connectionId: string) {
  let s = cellStores.get(connectionId);
  if (!s) cellStores.set(connectionId, (s = structuredClone(FIXTURE_CELLS)));
  return s;
}

export function fixtureQuotas(p: StProject, cells = FIXTURE_CELLS): StQuotas {
  return StQuotas.parse({
    projectCode: p.projectCode,
    markets: p.markets.map((m) => ({
      countryCode: m.countryCode,
      targetCompletes: m.targetCompletes,
      completes: m.completes,
      cells: cells[p.projectCode]?.[m.countryCode] ?? [],
    })),
  });
}

const stores = new Map<string, StProject[]>();
const sessionStores = new Map<string, Map<string, SourceSession & { projectCode: string; vendorCode: string }>>();

/**
 * FIXTURE respondent sessions behind one connection, by session id. The simulator adds one when it plays a
 * respondent finishing a survey, and a person can play the client approving or rejecting completes.
 */
export function fixtureSessions(connectionId: string) {
  let s = sessionStores.get(connectionId);
  if (!s) sessionStores.set(connectionId, (s = new Map()));
  return s;
}

/** The mutable fixture copy behind one connection. */
export function fixtureStore(connectionId: string): StProject[] {
  let s = stores.get(connectionId);
  if (!s) stores.set(connectionId, (s = fixtureProjects()));
  return s;
}

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;
/** Made-up marks for the FIXTURE clients. */
const LOGOS: Record<string, string> = {
  'FIXTURE Client A': svg(
    '<circle cx="24" cy="32" r="16" fill="#0f766e"/><circle cx="40" cy="32" r="16" fill="#f59e0b" fill-opacity=".85"/>',
  ),
  'FIXTURE Client B': svg('<path d="M10 50 32 12l22 38H42L32 32 22 50z" fill="#1d4ed8"/>'),
  'FIXTURE Client D': svg(
    '<rect x="26" y="10" width="12" height="44" rx="4" fill="#dc2626"/><rect x="10" y="26" width="44" height="12" rx="4" fill="#dc2626"/>',
  ),
};

export class FixtureSampTrek implements ProjectSource {
  readonly mode = 'fixture' as const;
  constructor(private readonly connectionId: string) {}

  async listProjects(q: { updatedSince?: Date; cursor?: string | null }) {
    const all = fixtureStore(this.connectionId)
      .filter((p) => !q.updatedSince || new Date(p.updatedAt) >= q.updatedSince)
      .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const start = q.cursor ? all.findIndex((p) => p.id === q.cursor) + 1 : 0;
    const page = all.slice(start, start + 2);
    const data: StListItem[] = page.map(({ id, projectCode, name, status, updatedAt }) => ({
      id,
      projectCode,
      name,
      status,
      updatedAt,
    }));
    return { data, nextCursor: start + 2 < all.length ? page.at(-1)!.id : null };
  }

  async getProject(ref: string) {
    const p = fixtureStore(this.connectionId).find((x) => x.id === ref || x.projectCode === ref.toUpperCase());
    return p ? structuredClone(p) : null;
  }

  async getQuotas(ref: string) {
    const p = await this.getProject(ref);
    return p ? fixtureQuotas(p, fixtureCells(this.connectionId)) : null;
  }

  async listClients(): Promise<StClient[]> {
    const names = [...new Set(fixtureStore(this.connectionId).flatMap((p) => (p.client ? [p.client.name] : [])))];
    // Client C has no logo, so the page also shows what that looks like.
    return names.map((name) => ({
      id: name,
      name,
      logo: LOGOS[name] ? { hash: `fixture-${name.at(-1)}-1` } : null,
    }));
  }

  async getClientLogo(id: string) {
    return LOGOS[id] ? Buffer.from(LOGOS[id]) : null;
  }

  async listSampleRequests(q: { updatedSince?: Date }) {
    return fixtureSampleRequests(this.connectionId)
      .filter((r) => !q.updatedSince || new Date(r.updatedAt) >= q.updatedSince)
      .map((r) => structuredClone(r));
  }

  async getSessions(ref: string, vendorCode: string, since?: Date) {
    const p = await this.getProject(ref);
    if (!p) return null;
    return [...fixtureSessions(this.connectionId).values()]
      .filter((x) => x.projectCode === p.projectCode && x.vendorCode === vendorCode)
      .filter((x) => !since || (x.outcomeAt && new Date(x.outcomeAt) >= since))
      .map(({ projectCode: _p, vendorCode: _v, ...s }) => ({ ...s }));
  }
}

/**
 * A FIXTURE SampTrek Marketplace launch on PRX10002 (Germany, 300 completes) in five batches of the sizes the
 * SampTrek user typed. Three attributes: two have the same name and values in the FIXTURE MADP (gender, education),
 * one does not (pet owned), so both automatic and manual matching show.
 */
export function fixtureSampleRequestList(): StSampleRequest[] {
  const sizes = [40, 80, 60, 70, 50];
  return [
    StSampleRequest.parse({
      code: 'SR-PRX10002-01',
      status: 'OPEN',
      type: 'batch',
      softPct: null,
      batches: sizes.length,
      released: 1,
      updatedAt: iso(-1),
      project: { projectCode: 'PRX10002', title: 'Survey PRX10002' },
      audience: { key: 'cons', segment: 'consumer', name: 'Consumers' },
      attributes: [
        { panel: 't2o', key: 'gender', name: 'Gender', values: ['Male', 'Female'], quota: 'target' },
        {
          panel: 't2o',
          key: 'education',
          name: 'Education level',
          values: ['Bachelor', 'Postgraduate'],
          quota: 'target',
        },
        { panel: 't2o', key: 'pet16', name: 'Pet owned', values: ['Dog', 'Cat'], quota: 'target' },
      ],
      markets: [{ countryCode: 'DE', completes: 300, released: 40, loi: 18, ir: 22, cpi: 6.4, currency: 'USD' }],
      plan: sizes.map((n, i) => ({
        wave: i + 1,
        released: i === 0,
        releasedAt: i === 0 ? iso(-1) : null,
        markets: [{ countryCode: 'DE', completes: n }],
      })),
    }),
  ];
}

const requestStores = new Map<string, StSampleRequest[]>();
/** The mutable sample requests behind one connection, so a test or demo can release the next batch like SampTrek. */
export function fixtureSampleRequests(connectionId: string) {
  let s = requestStores.get(connectionId);
  if (!s) requestStores.set(connectionId, (s = fixtureSampleRequestList()));
  return s;
}

/** Plays a SampTrek user releasing the next wave (or stopping the request). */
export function fixtureRelease(connectionId: string, code: string, stop = false) {
  const r = fixtureSampleRequests(connectionId).find((x) => x.code === code);
  if (!r) return null;
  if (stop) r.status = 'CANCELLED';
  else if (r.plan && r.released < r.plan.length) {
    const w = r.plan[r.released]!;
    w.released = true;
    w.releasedAt = new Date().toISOString();
    r.released++;
    for (const m of r.markets) m.released += w.markets.find((x) => x.countryCode === m.countryCode)?.completes ?? 0;
  }
  r.updatedAt = new Date().toISOString();
  return r;
}
