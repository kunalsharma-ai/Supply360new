import type { PriceAsk } from '@s360/contracts';
import { countryName, fmtDate, fmtN } from '@/lib/ingestion';

/** What a client said about the project, for the client and for the team. */
export const ProjectFacts = ({ r }: { r: PriceAsk }) => (
  <>
    <p className="mt-3 font-semibold">
      {fmtN(r.completes)} completes, {r.minutes} {r.minutes === 1 ? 'minute' : 'minutes'},{' '}
      {r.countries.map(countryName).join(', ')}
      {r.neededBy && `, needed by ${fmtDate(r.neededBy)}`}
    </p>
    <p className="mt-1 max-w-prose break-words whitespace-pre-wrap text-muted">{r.details}</p>
  </>
);
