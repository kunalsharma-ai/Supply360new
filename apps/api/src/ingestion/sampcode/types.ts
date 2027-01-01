import { z } from 'zod';
import type { SourceSession, StProject, StQuotas } from '../samptrek/types.js';

/**
 * SampCode (github.com/kunalsharma-ai/SampCode) as Supply360 reads it. These are the parts of its studio API that Supply360
 * reads with an organization key (surveys.controller.ts, survey-countries.ts). One survey there is one project here:
 * the survey, not SampCode's project, has the countries, the targets, the links and the status.
 *
 * Parsed loosely, and everything not named below is dropped.
 */
const iso = z.iso.datetime({ offset: true });

/** One row of `GET /api/surveys`. Its other fields (public links, response counts) are not used. */
export const ScSurvey = z.looseObject({
  id: z.string().min(1).max(60),
  name: z.string(),
  status: z.enum(['DRAFT', 'LIVE', 'PAUSED', 'CLOSED', 'INVOICING']),
  client: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  lastModified: iso,
  archivedAt: iso.nullable().optional(),
  target: z.number().int().nullable().optional(),
});
export type ScSurvey = z.infer<typeof ScSurvey>;
export const ScSurveyPage = z.looseObject({ total: z.number().int(), items: z.array(ScSurvey) });

const ScVendorLink = z.looseObject({
  vendorId: z.string().min(1),
  code: z.string(),
  integration: z.string(),
  idParam: z.string().min(1),
  status: z.enum(['ACTIVE', 'HOLD', 'CLOSED']),
  template: z.string(),
  /**
   * What SampCode offered this vendor in this country (SampCode ADR 0096, since 2027-01-01): target group,
   * language, length of interview in minutes, incidence rate in percent, CPI and completes. Older SampCode sends none.
   */
  offer: z
    .looseObject({
      language: z.string().nullable().optional(),
      targetGroup: z.string().nullable().optional(),
      loi: z.number().nullable().optional(),
      ir: z.number().nullable().optional(),
      cpi: z.number().nullable().optional(),
      completes: z.number().nullable().optional(),
    })
    .nullable()
    .optional()
    .catch(null),
});
/** `GET /api/surveys/:id/links`: every vendor's live link, and per country the same link with `cc=`. */
export const ScLinks = z.looseObject({
  live: z.array(ScVendorLink),
  countries: z.looseObject({
    list: z.array(z.looseObject({ code: z.string().regex(/^[A-Z]{2}$/), live: z.array(ScVendorLink) })),
  }),
});
export type ScLinks = z.infer<typeof ScLinks>;

/** `GET /api/surveys/:id/countries`: targets and completes per country, over all vendors. */
export const ScCountries = z.looseObject({
  list: z.array(
    z.looseObject({
      code: z.string().regex(/^[A-Z]{2}$/),
      target: z.number().int().nullable(),
      completes: z.number().int(),
    }),
  ),
});
export type ScCountries = z.infer<typeof ScCountries>;

/** `GET /api/surveys/:id/quotas`: survey-wide quotas of the published version. */
export const ScQuotas = z.array(
  z.looseObject({
    id: z.string().min(1).max(60),
    label: z.string(),
    condition: z.string(),
    target: z.number().int(),
    count: z.number().int(),
  }),
);
export type ScQuotas = z.infer<typeof ScQuotas>;

/** One row of `GET /api/surveys/:id/responses` (never answers). Device, interviewer and recordings are dropped. */
export const ScResponse = z.looseObject({
  id: z.string().min(1),
  uid: z.string(),
  country: z.string().nullable().optional(),
  status: z.string().regex(/^[A-Z_]+$/),
  startedAt: iso.nullable().optional(),
  completedAt: iso.nullable().optional(),
  reviewState: z.string().nullable().optional(),
  vendor: z.looseObject({ code: z.string() }).nullable().optional(),
});
export type ScResponse = z.infer<typeof ScResponse>;

/** Webhook body: `{ id, type, createdAt, data }`, signed with X-Zapx-Signature. */
export const ScEnvelope = z.object({
  id: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  createdAt: iso,
  data: z.record(z.string(), z.unknown()),
});
export type ScEnvelope = z.infer<typeof ScEnvelope>;
export const ScStatusChanged = z.looseObject({
  surveyId: z.string().min(1).max(60),
  from: z.string().nullable().optional(),
  to: z.string(),
});
export const ScPublished = z.looseObject({ surveyId: z.string().min(1).max(60), firstPublish: z.boolean().optional() });
export const ScFinished = z.looseObject({
  responseId: z.string().min(1).max(60),
  surveyId: z.string().min(1).max(60),
  status: z.string(),
  vendor: z.string().nullable(),
  uid: z.string(),
  finishedAt: iso,
});
export const ScReviewed = z.looseObject({
  responseId: z.string().min(1).max(60),
  surveyId: z.string().min(1).max(60),
  uid: z.string(),
  decision: z.enum(['accepted', 'rejected']),
});

const STATUS: Record<string, string> = {
  DRAFT: 'DRAFT',
  LIVE: 'LIVE',
  PAUSED: 'HOLD',
  CLOSED: 'CLOSED',
  INVOICING: 'INVOICED',
};
/** SampCode's survey status in SampTrek's words, which the lifecycle rules use. Anything unknown stops sending. */
export const statusOf = (s: string) => STATUS[s] ?? 'HOLD';

/** SampCode surveys have no number of their own, so the end of the survey's id stands in for one. */
export const codeOf = (surveyId: string) => `SC-${surveyId.slice(-8).toUpperCase()}`;

/**
 * Supply360's live link with [UID] where the respondent reference goes. Null when a link needs something only the
 * vendor's own system could fill in: a signature, or a return address on each click.
 */
export function entryLinkOf(l: { template: string; idParam: string }): string | null {
  const start = `&${l.idParam}=`;
  const at = l.template.lastIndexOf(start);
  if (at < 0) return null;
  const link = l.template.slice(0, at);
  return link.includes('[') ? null : `${link}${start}[UID]`;
}

const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/** The survey as a project. `sampTrek` says the survey also has SampTrek as a vendor, so it may arrive twice. */
export function toProject(
  s: ScSurvey,
  links: ScLinks,
  countries: ScCountries,
  vendorCode: string,
): { project: StProject; isVendor: boolean; sampTrek: boolean } {
  const status = s.archivedAt && s.status !== 'CLOSED' && s.status !== 'INVOICING' ? 'HOLD' : statusOf(s.status);
  const only = countries.list.length === 1;
  const mine = links.live.some((l) => same(l.code, vendorCode));
  return {
    isVendor: mine,
    sampTrek: links.live.some((l) => l.integration === 'PROJEXA'),
    project: {
      id: s.id,
      projectCode: codeOf(s.id),
      name: s.name,
      category: s.category ?? null,
      status,
      updatedAt: s.lastModified,
      client: s.client ? { name: s.client } : null,
      markets: countries.list.map((c) => {
        // Every vendor of a country works towards the same target there; SampCode has no target per vendor.
        const target = c.target ?? (only ? (s.target ?? 0) : 0);
        const link = links.countries.list.find((x) => x.code === c.code)?.live.find((l) => same(l.code, vendorCode));
        const offer = link?.offer ?? null;
        return {
          countryCode: c.code,
          status,
          // Supply360's offer in SampCode: the brief's language, target group, survey length and IR.
          language: offer?.language ?? null,
          targetGroup: offer?.targetGroup ?? null,
          loiMinutes: offer?.loi != null ? Math.round(offer.loi) : null,
          irPercent: offer?.ir ?? null,
          targetCompletes: target,
          completes: c.completes,
          vendorLinks: link
            ? [
                {
                  id: link.vendorId,
                  status: link.status,
                  targetCompletes: target,
                  completes: c.completes,
                  entryLink: entryLinkOf(link),
                  vendor: { id: link.vendorId, name: 'Supply360', code: link.code },
                },
              ]
            : [],
        };
      }),
    },
  };
}

const WORDS = new Set(['and', 'or', 'not', 'in', 'true', 'false', 'null']);
/** The variables a quota condition asks about: `GENDER == 1 and AGE >= 18` is about GENDER + AGE. */
export function variablesOf(condition: string): string[] {
  const bare = condition.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, ' ');
  const names = [...bare.matchAll(/[A-Za-z_]\w*(?!\w*\s*\()/g)].map((m) => m[0]);
  return [...new Set(names.filter((n) => !WORDS.has(n.toLowerCase())))];
}

/**
 * Quota cells. SampCode counts a quota over the whole survey, so it says how many are needed in a country only when
 * the survey runs in one. In several countries each country is one cell, and SampCode's own quotas still decide at
 * the end of the survey. Quotas on the same variables are alternatives (male, female), so they form one group.
 */
export function toQuotas(s: ScSurvey, p: StProject, quotas: ScQuotas): StQuotas {
  const one = p.markets.length === 1;
  return {
    projectCode: codeOf(s.id),
    markets: p.markets.map((m) => ({
      countryCode: m.countryCode,
      targetCompletes: m.targetCompletes,
      completes: m.completes,
      cells: one
        ? quotas.map((q) => ({
            id: q.id,
            group: variablesOf(q.condition).join(' + '),
            name: q.label,
            conditions: [{ source: 'sampcode', expression: q.condition }],
            target: q.target,
            completes: q.count,
            isOpen: q.count < q.target,
          }))
        : [],
    })),
  };
}

/**
 * A response as a session. SampCode has no client approval; its quality review comes closest. An accepted complete
 * is approved and a rejected one rejected. One nobody had to review counts as approved once the survey is being
 * invoiced, because that is when the completes are final; until then it waits, and so do the member's points.
 */
export function toSession(r: ScResponse, survey: ScSurvey): SourceSession {
  const rejected = r.reviewState === 'REJECTED';
  // A rejected complete is kept as a complete with a rejection, the way SampTrek reports it.
  const status = rejected ? 'COMPLETE' : r.status === 'IN_PROGRESS' ? 'STARTED' : r.status;
  const approval =
    status !== 'COMPLETE'
      ? 'NOT_APPLICABLE'
      : rejected
        ? 'REJECTED'
        : r.reviewState === 'ACCEPTED' || (r.reviewState !== 'PENDING' && survey.status === 'INVOICING')
          ? 'APPROVED'
          : 'PENDING';
  return {
    id: r.id,
    status,
    approval,
    verified: true,
    uid: r.uid,
    startedAt: r.startedAt ?? null,
    outcomeAt: r.completedAt ?? null,
    countryCode: r.country ?? null,
  };
}
