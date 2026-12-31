import type { SourceSession, StListItem, StProject, StQuotas, StSampleRequest } from './samptrek/types.js';

/**
 * A project source. SampTrek and SampCode implement it in FIXTURE and LIVE mode. SampTrek's API shapes are the common
 * form: SampCode's surveys are turned into the same project shape, so everything after this interface is shared.
 */
export interface ProjectSource {
  readonly mode: 'fixture' | 'live';
  /** Newest first, paged; `updatedSince` limits to projects changed since the last poll. */
  listProjects(q: { updatedSince?: Date; cursor?: string | null }): Promise<{
    data: StListItem[];
    nextCursor: string | null;
  }>;
  getProject(ref: string): Promise<StProject | null>;
  /** Quota cells per market; null when the project is not visible. */
  getQuotas(ref: string): Promise<StQuotas | null>;
  /**
   * Respondent sessions of Samp360 DIY's own vendor link only (other vendors' sessions are dropped on arrival), with
   * final client approval. Null when the project is not visible.
   */
  getSessions(ref: string, vendorCode: string, since?: Date): Promise<SessionList | null>;
  /**
   * SampTrek Marketplace sample requests changed since `updatedSince`, all pages. Null when this SampTrek has no
   * Marketplace yet; a SourceError with status 403 when the key lacks marketplace:read.
   */
  listSampleRequests?(q: { updatedSince?: Date }): Promise<StSampleRequest[] | null>;
}

export interface SessionList {
  sessions: SourceSession[];
  /** The source could not send them all, so one that is not here is not proof that the source lacks it. */
  truncated: boolean;
}

export class SourceError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
  }
}
