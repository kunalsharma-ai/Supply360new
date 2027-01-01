import { describe, expect, it } from 'vitest';
import { signSampCode, verifySampCode } from '../signature.js';
import { entryLinkOf, toProject, toQuotas, toSession, variablesOf, type ScLinks, type ScSurvey } from './types.js';

const survey: ScSurvey = {
  id: 'cmabc0000000001coffee77',
  name: 'Coffee at home',
  status: 'LIVE',
  category: 'B2C',
  lastModified: '2026-12-30T10:00:00.000Z',
  target: 500,
};
const link = (code: string, template: string, integration = 'DIRECT') => ({
  vendorId: `v-${code}`,
  code,
  integration,
  idParam: 'uid',
  status: 'ACTIVE' as const,
  template,
});
const S360 = 'https://take.example/s/x?vid=s360&cc=IN&uid=';

describe('the entry link', () => {
  it('puts [UID] at the end, over an empty id or the panel placeholder', () => {
    expect(entryLinkOf({ template: S360, idParam: 'uid' })).toBe(`${S360}[UID]`);
    expect(entryLinkOf({ template: 'https://t.example/s/x?vid=a&pid=[%RID%]', idParam: 'pid' })).toBe(
      'https://t.example/s/x?vid=a&pid=[UID]',
    );
  });
  it('is refused when it needs a signature or a return address on every click', () => {
    expect(entryLinkOf({ template: 'https://t.example/s/x?vid=a&rurl=[RETURN_URL]&uid=', idParam: 'uid' })).toBeNull();
    expect(
      entryLinkOf({
        template: 'https://t.example/s/x?vid=a&exp=[UNIX_SECONDS]&sig=[HMAC_SHA256]&uid=',
        idParam: 'uid',
      }),
    ).toBeNull();
  });
});

describe('a survey as a project', () => {
  const links: ScLinks = {
    live: [link('s360', S360), link('ST', 'https://t.example', 'PROJEXA')],
    countries: {
      list: [
        { code: 'IN', live: [link('s360', S360)] },
        { code: 'DE', live: [link('ST', 'https://t.example', 'PROJEXA')] },
      ],
    },
  };
  const countries = {
    list: [
      { code: 'IN', target: 300, completes: 12 },
      { code: 'DE', target: null, completes: 0 },
    ],
  };
  it('keeps only our own link, and only in the countries it is open for', () => {
    const r = toProject(survey, links, countries, 'S360');
    expect(r).toMatchObject({ isVendor: true, sampTrek: true });
    const [india, germany] = r.project.markets;
    expect(india).toMatchObject({
      targetCompletes: 300,
      vendorLinks: [{ status: 'ACTIVE', entryLink: `${S360}[UID]` }],
    });
    // The survey's own total is not a country's target when there are several countries.
    expect(germany).toMatchObject({ targetCompletes: 0, vendorLinks: [] });
  });
  it("takes language, target group, LOI and IR from Supply360's offer in SampCode", () => {
    const offer = { language: 'hi', targetGroup: 'Car owners', loi: 12, ir: 35.5, cpi: 1.5, completes: 300 };
    const withOffer: ScLinks = {
      ...links,
      countries: { list: [{ code: 'IN', live: [{ ...link('s360', S360), offer }] }, links.countries.list[1]!] },
    };
    const [india, germany] = toProject(survey, withOffer, countries, 'S360').project.markets;
    expect(india).toMatchObject({ language: 'hi', targetGroup: 'Car owners', loiMinutes: 12, irPercent: 35.5 });
    // No offer (older SampCode, or not our country): a dash, as before.
    expect(germany).toMatchObject({ loiMinutes: null, irPercent: null });
  });
  it('uses the survey target for its only country', () => {
    const one = { list: [{ code: 'IN', target: null, completes: 1 }] };
    expect(toProject(survey, links, one, 'S360').project.markets[0]!.targetCompletes).toBe(500);
  });
  it('an archived survey never looks live', () => {
    const r = toProject({ ...survey, archivedAt: '2026-12-30T11:00:00.000Z' }, links, countries, 'S360');
    expect(r.project.status).toBe('HOLD');
  });
  it('quotas of one country are grouped by what they ask; several countries get none', () => {
    const quotas = [
      { id: 'a', label: 'Female', condition: 'GENDER == 2', target: 50, count: 50 },
      { id: 'b', label: 'Male', condition: 'GENDER == 1', target: 50, count: 3 },
    ];
    const one = toProject(survey, links, { list: [countries.list[0]!] }, 'S360').project;
    expect(toQuotas(survey, one, quotas).markets[0]!.cells).toMatchObject([
      { group: 'GENDER', name: 'Female', isOpen: false },
      { group: 'GENDER', name: 'Male', isOpen: true },
    ]);
    const two = toProject(survey, links, countries, 'S360').project;
    expect(toQuotas(survey, two, quotas).markets.every((m) => !m.cells.length)).toBe(true);
  });
  it('reads variables, not words, texts or functions', () => {
    expect(variablesOf(`GENDER == 1 and not answered(AGE) or CITY in ["New York", 'Pune']`)).toEqual([
      'GENDER',
      'AGE',
      'CITY',
    ]);
  });
});

describe('a response as a session', () => {
  const r = { id: 'r1', uid: 'u', status: 'COMPLETE', reviewState: 'NONE' };
  it('waits for the invoice unless somebody reviewed it', () => {
    expect(toSession(r, survey).approval).toBe('PENDING');
    expect(toSession(r, { ...survey, status: 'INVOICING' }).approval).toBe('APPROVED');
    expect(toSession({ ...r, reviewState: 'PENDING' }, { ...survey, status: 'INVOICING' }).approval).toBe('PENDING');
    expect(toSession({ ...r, reviewState: 'ACCEPTED' }, survey).approval).toBe('APPROVED');
  });
  it('a complete rejected in review stays a complete, rejected', () => {
    expect(toSession({ ...r, status: 'QUALITY_FAIL', reviewState: 'REJECTED' }, survey)).toMatchObject({
      status: 'COMPLETE',
      approval: 'REJECTED',
    });
    expect(toSession({ ...r, status: 'QUALITY_FAIL' }, survey)).toMatchObject({
      status: 'QUALITY_FAIL',
      approval: 'NOT_APPLICABLE',
    });
  });
});

describe('the webhook signature', () => {
  const body = '{"id":"1"}';
  it('verifies the raw body within five minutes', () => {
    const h = signSampCode('whsec_x', body)['x-zapx-signature'];
    expect(verifySampCode('whsec_x', h, Buffer.from(body)).ok).toBe(true);
    expect(verifySampCode('whsec_y', h, Buffer.from(body)).ok).toBe(false);
    expect(verifySampCode('whsec_x', h, Buffer.from(`${body} `)).ok).toBe(false);
    expect(verifySampCode('whsec_x', undefined, Buffer.from(body)).ok).toBe(false);
    expect(verifySampCode('whsec_x', h, Buffer.from(body), Date.now() + 400_000).ok).toBe(false);
  });
});
