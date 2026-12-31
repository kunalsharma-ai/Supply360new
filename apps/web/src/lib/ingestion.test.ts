import { describe, expect, it } from 'vitest';
import {
  ago,
  groupCounts,
  groupOf,
  lifecycleLabel,
  needsAttention,
  nextStep,
  sortProjects,
  stepOf,
  tallyNames,
  updateText,
  type ProjectSummary,
} from './ingestion';

describe('project list', () => {
  it('shows the next step a person can take', () => {
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'LIVE' })).toBe('launch');
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'DRAFT' })).toBe('open');
    expect(nextStep({ lifecycle: 'paused', sourceStatus: 'LIVE' })).toBe('resume');
    expect(nextStep({ lifecycle: 'live', sourceStatus: 'LIVE' })).toBe('open');
  });
  it('names the source a project came from', () => {
    expect(lifecycleLabel('source_hold', 'sampcode')).toBe('On hold by SampCode');
    expect(updateText({ kind: 'state', to: 'source_hold', source: 'samptrek' })).toBe('Put on hold by SampTrek');
    expect(updateText({ kind: 'imported', to: null, source: 'sampcode' })).toBe('New project from SampCode');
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
  it('counts a name once per project, most used first', () => {
    expect(tallyNames([['Japan', 'Japan'], ['Japan', 'India'], ['—'], []])).toEqual([
      ['Japan', 2],
      ['India', 1],
    ]);
  });
  it('moves a project from the audience to launch to invitations', () => {
    const launch = { possible: true, blockers: [], skippable: [], missingLinks: [] };
    expect(stepOf({ lifecycle: 'imported', launch, checks: [] }, [{ state: 'needs_matching' }])).toBe(1);
    expect(stepOf({ lifecycle: 'imported', launch, checks: [] }, [{ state: 'ready' }])).toBe(2);
    const checks = [{ key: 'quota_map', ok: true }];
    expect(stepOf({ lifecycle: 'imported', launch, checks }, [{ state: 'needs_matching' }])).toBe(2);
    expect(stepOf({ lifecycle: 'ready', launch, checks: [] }, [])).toBe(2);
    expect(stepOf({ lifecycle: 'live', launch: null, checks: [] }, [{ state: 'new_batch' }])).toBe(3);
    expect(stepOf({ lifecycle: 'closed', launch: null, checks: [] }, [])).toBe(4);
  });
});
