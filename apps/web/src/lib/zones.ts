/** Every time zone the browser knows, with the ones asked for first. */
const ALL = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
export const zonesWith = (...first: string[]) => [...new Set([...first.filter(Boolean), 'UTC', ...ALL])];
