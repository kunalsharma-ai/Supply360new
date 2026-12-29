import { describe, expect, it } from 'vitest';
import {
  ago,
  clientHref,
  clientInitials,
  clientTint,
  groupCounts,
  groupOf,
  needsAttention,
  nextStep,
  sortProjects,
  tallyNames,
  type ProjectSummary,
} from './ingestion';

describe('project list', () => {
  it('shows the next step a person can take', () => {
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'LIVE' })).toBe('launch');
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'DRAFT' })).toBe('open');
    expect(nextStep({ lifecycle: 'paused', sourceStatus: 'LIVE' })).toBe('resume');
    expect(nextStep({ lifecycle: 'live', sourceStatus: 'LIVE' })).toBe('open');
  });
  it('puts every state in one of five groups', () => {
    expect(groupOf('ready').label).toBe('Not launched');
    expect(groupCounts({ imported: 2, ready: 1, live: 3, source_hold: 4 })).toEqual({
      '': 10,
      live: 3,
      new: 3,
      paused: 0,
      hold: 4,
      closed: 0,
    });
  });
  it('lists what waits for a person, most urgent first', () => {
    const now = Date.parse('2027-01-10T00:00:00Z');
    const p = (id: string, x: Partial<ProjectSummary>) =>
      ({
        id,
        name: id,
        sourceStatus: 'LIVE',
        vendorTarget: 10,
        vendorCompletes: 0,
        fieldEndAt: null,
        ...x,
      }) as ProjectSummary;
    const list = needsAttention(
      [
        p('launch', { lifecycle: 'imported' }),
        p('draft', { lifecycle: 'imported', sourceStatus: 'DRAFT' }),
        p('hold', { lifecycle: 'source_hold', sourceStatus: 'HOLD' }),
        p('paused', { lifecycle: 'paused' }),
        p('soon', { lifecycle: 'live', fieldEndAt: '2027-01-12T00:00:00Z' }),
        p('done', { lifecycle: 'live', fieldEndAt: '2027-01-12T00:00:00Z', vendorCompletes: 10 }),
        p('late', { lifecycle: 'live', fieldEndAt: '2027-01-09T00:00:00Z' }),
        p('fine', { lifecycle: 'live', fieldEndAt: '2027-03-01T00:00:00Z' }),
      ],
      now,
    );
    expect(list.map((x) => x.project.id)).toEqual(['late', 'soon', 'paused', 'launch']);
    expect(list[1]!.reason).toBe('Ends in 2 days, 10 completes still to go');
  });
  it('sorts by end date with undated projects last', () => {
    const p = (id: string, fieldEndAt: string | null) => ({ id, fieldEndAt }) as ProjectSummary;
    const ids = sortProjects([p('none', null), p('b', '2027-02-01'), p('a', '2027-01-01')], 'ending').map((x) => x.id);
    expect(ids).toEqual(['a', 'b', 'none']);
  });
  it('says how long ago something happened', () => {
    const now = Date.parse('2027-01-10T12:00:00Z');
    expect(ago('2027-01-10T11:59:50Z', now)).toBe('just now');
    expect(ago('2027-01-10T09:00:00Z', now)).toBe('3 hours ago');
    expect(ago('2027-01-09T12:00:00Z', now)).toBe('yesterday');
  });
  it('gives a client its initials and one steady colour', () => {
    expect(clientInitials('Acme Research')).toBe('AR');
    expect(clientInitials('Cint')).toBe('CI');
    expect(clientInitials(null)).toBe('?');
    expect(clientTint('Cint')).toBe(clientTint('Cint'));
  });
  it('links to a client whatever is in its name', () => {
    const u = new URL(clientHref('R&D / Söhne', 'paused'), 'http://x');
    expect(u.searchParams.get('name')).toBe('R&D / Söhne');
    expect(u.searchParams.get('state')).toBe('paused');
    expect(clientHref(null)).toBe('/projects/clients');
  });
  it('counts a name once per project, most used first', () => {
    expect(tallyNames([['Japan', 'Japan'], ['Japan', 'India'], ['—'], []])).toEqual([
      ['Japan', 2],
      ['India', 1],
    ]);
  });
});
