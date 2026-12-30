import type { sourceConnections } from '@s360/db';
import { problem } from '../common/problem.js';

/**
 * A pasted link must be on the connected SampTrek, so a typo or a foreign address never reaches respondents.
 * SampCloud sends its links by itself, so none is ever pasted.
 */
export function checkEntryHost(
  c: Pick<typeof sourceConnections.$inferSelect, 'kind' | 'mode' | 'baseUrl'> | undefined,
  entryUrl: string,
) {
  if (c?.kind === 'sampcloud')
    throw problem.badRequest(
      'entry_from_source',
      'SampCloud sends this link by itself. Change it in SampCloud and sync.',
    );
  if (c?.mode !== 'live' || !c.baseUrl) return;
  const host = new URL(c.baseUrl).host;
  if (new URL(entryUrl).host !== host) throw problem.badRequest('entry_host', `The entry link must be on ${host}`);
}
