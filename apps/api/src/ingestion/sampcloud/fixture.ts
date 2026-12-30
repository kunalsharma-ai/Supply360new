import type { ProjectSource } from '../adapter.js';
import { toProject, toQuotas, type ScCountries, type ScLinks, type ScQuotas, type ScSurvey } from './types.js';

/** FIXTURE mode: two labelled sample surveys in SampCloud's own shapes. Nothing here is real client data. */
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

interface Sample {
  survey: ScSurvey;
  countries: ScCountries;
  quotas: ScQuotas;
}
const samples: Sample[] = [
  {
    survey: {
      id: 'fxscsurvey00000coffee01',
      name: 'FIXTURE · Coffee drinkers at home',
      status: 'LIVE',
      client: 'FIXTURE Client E',
      category: 'B2C',
      lastModified: ago(1),
      target: 300,
    },
    countries: { list: [{ code: 'IN', target: 300, completes: 24 }] },
    quotas: [
      { id: 'Q_F', label: 'Female', condition: 'GENDER == 2', target: 150, count: 13 },
      { id: 'Q_M', label: 'Male', condition: 'GENDER == 1', target: 150, count: 11 },
    ],
  },
  {
    survey: {
      id: 'fxscsurvey0000laptops02',
      name: 'FIXTURE · Laptops for small business',
      status: 'PAUSED',
      client: 'FIXTURE Client F',
      category: 'B2B',
      lastModified: ago(3),
      target: null,
    },
    countries: {
      list: [
        { code: 'GB', target: 100, completes: 0 },
        { code: 'US', target: 200, completes: 0 },
      ],
    },
    quotas: [],
  },
];

const linksOf = (x: Sample, vendorCode: string): ScLinks => {
  const link = (cc?: string) => ({
    vendorId: `fx-sc-${x.survey.id.slice(-2)}`,
    code: vendorCode,
    integration: 'DIRECT',
    idParam: 'uid',
    status: 'ACTIVE' as const,
    template: `https://sampcloud.example/s/${x.survey.id}?vid=${vendorCode}${cc ? `&cc=${cc}` : ''}&uid=`,
  });
  return { live: [link()], countries: { list: x.countries.list.map((c) => ({ code: c.code, live: [link(c.code)] })) } };
};

export class FixtureSampCloud implements ProjectSource {
  readonly mode = 'fixture' as const;
  constructor(private readonly vendorCode: string) {}

  private read(ref: string) {
    const x = samples.find((s) => s.survey.id === ref);
    return x ? { x, ...toProject(x.survey, linksOf(x, this.vendorCode), x.countries, this.vendorCode) } : null;
  }
  async listProjects(q: { updatedSince?: Date }) {
    const data = samples
      .filter((x) => !q.updatedSince || new Date(x.survey.lastModified) >= q.updatedSince)
      .map((x) => this.read(x.survey.id)!.project);
    return { data, nextCursor: null };
  }
  async getProject(ref: string) {
    const r = this.read(ref);
    return r && { ...r.project, isVendor: r.isVendor, alsoAtSampTrek: r.sampTrek };
  }
  async getQuotas(ref: string) {
    const r = this.read(ref);
    return r && toQuotas(r.x.survey, r.project, r.x.quotas);
  }
  async getSessions() {
    return { sessions: [], truncated: false };
  }
}
