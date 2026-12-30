import type { z } from 'zod';
import { SourceError, type ProjectSource, type SessionList } from '../adapter.js';
import {
  ScCountries,
  ScLinks,
  ScQuotas,
  ScResponse,
  ScSurveyPage,
  codeOf,
  statusOf,
  toProject,
  toQuotas,
  toSession,
} from './types.js';
import type { ScSurvey } from './types.js';

const TIMEOUT_MS = 10_000;
const PAGE = 100;
/** The most responses SampCloud returns in one answer. It has no next page. */
const MAX_RESPONSES = 500;

/**
 * LIVE mode: SampCloud's studio API with an organization key (`zapx_`, viewer role is enough). Read-only by design:
 * Supply360 only ever sends GET. Not yet exercised against a real SampCloud, because no key has been issued; the
 * tests run it against a local stub that serves SampCode's shapes.
 */
export class LiveSampCloud implements ProjectSource {
  readonly mode = 'live' as const;
  private readonly base: string;

  constructor(
    baseUrl: string,
    private readonly apiKey: string,
    private readonly vendorCode: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {
    this.base = `${baseUrl.replace(/\/+$/, '')}/api`;
  }

  private async get<T extends z.ZodType>(path: string, shape: T, what: string): Promise<z.infer<T> | null> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}${path}`, {
        headers: { authorization: `Bearer ${this.apiKey}`, accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new SourceError(`SampCloud unreachable: ${(e as Error).message}`, true);
    }
    if (res.status === 404) return null;
    if (!res.ok) {
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      const hint =
        res.status === 401
          ? 'key rejected'
          : res.status === 403
            ? `key may not read ${what}`
            : `HTTP ${res.status} for ${what}`;
      throw new SourceError(`SampCloud ${hint}`, retryable, res.status);
    }
    const parsed = shape.safeParse(await res.json().catch(() => undefined));
    if (!parsed.success) throw new SourceError(`SampCloud ${what} have an unexpected shape`, false);
    return parsed.data;
  }

  /**
   * One survey's row from the list. `GET /surveys/:id` would also answer, but it returns the survey's stored record
   * with its access settings, which Supply360 has no business reading.
   */
  private async survey(id: string): Promise<ScSurvey | null> {
    for (const archived of ['false', 'true']) {
      const q = new URLSearchParams({ q: id, archived, sort: 'created', pageSize: '10' });
      const page = await this.get(`/surveys?${q}`, ScSurveyPage, 'surveys');
      const hit = page?.items.find((s) => s.id === id);
      if (hit) return hit;
    }
    return null;
  }

  async listProjects(q: { updatedSince?: Date; cursor?: string | null }) {
    const n = Number(q.cursor ?? 1);
    const page = await this.get(
      `/surveys?${new URLSearchParams({ sort: 'created', pageSize: String(PAGE), page: String(n) })}`,
      ScSurveyPage,
      'surveys',
    );
    if (!page) throw new SourceError('SampCloud has no survey list at this address', false, 404);
    return {
      data: page.items
        .filter((s) => !q.updatedSince || new Date(s.lastModified) >= q.updatedSince)
        .map((s) => ({
          id: s.id,
          projectCode: codeOf(s.id),
          name: s.name,
          status: statusOf(s.status),
          updatedAt: s.lastModified,
        })),
      nextCursor: page.items.length && n * PAGE < page.total ? String(n + 1) : null,
    };
  }

  private async read(ref: string) {
    const s = await this.survey(ref);
    if (!s) return null;
    const id = encodeURIComponent(s.id);
    const [links, countries] = await Promise.all([
      this.get(`/surveys/${id}/links`, ScLinks, 'survey links'),
      this.get(`/surveys/${id}/countries`, ScCountries, 'survey countries'),
    ]);
    return links && countries ? { s, ...toProject(s, links, countries, this.vendorCode) } : null;
  }

  async getProject(ref: string) {
    const r = await this.read(ref);
    return r && { ...r.project, isVendor: r.isVendor, alsoAtSampTrek: r.sampTrek };
  }

  async getQuotas(ref: string) {
    const [r, quotas] = await Promise.all([
      this.read(ref),
      this.get(`/surveys/${encodeURIComponent(ref)}/quotas`, ScQuotas, 'survey quotas'),
    ]);
    return r && quotas ? toQuotas(r.s, r.project, quotas) : null;
  }

  async getSessions(ref: string, vendorCode: string): Promise<SessionList | null> {
    const [s, rows] = await Promise.all([
      this.survey(ref),
      this.get(
        `/surveys/${encodeURIComponent(ref)}/responses?take=${MAX_RESPONSES}`,
        ScResponse.array(),
        'survey responses',
      ),
    ]);
    if (!s || !rows) return null;
    return {
      sessions: rows
        .filter((r) => r.vendor?.code.toUpperCase() === vendorCode.toUpperCase())
        .map((r) => toSession(r, s)),
      truncated: rows.length >= MAX_RESPONSES,
    };
  }
}
