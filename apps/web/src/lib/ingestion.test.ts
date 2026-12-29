import { describe, expect, it } from 'vitest';
import { audienceKind, clientInitials, clientTint, nextStep } from './ingestion';

describe('project list', () => {
  it('shows the next step a person can take', () => {
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'LIVE' })).toBe('launch');
    expect(nextStep({ lifecycle: 'imported', sourceStatus: 'DRAFT' })).toBe('open');
    expect(nextStep({ lifecycle: 'paused', sourceStatus: 'LIVE' })).toBe('resume');
    expect(nextStep({ lifecycle: 'live', sourceStatus: 'LIVE' })).toBe('open');
  });
  it('pictures the audience from the SampTrek category', () => {
    expect(audienceKind('Healthcare-Professional')).toBe('professional');
    expect(audienceKind('Healthcare-Consumer')).toBe('patient');
    expect(audienceKind('B2B')).toBe('business');
    expect(audienceKind('B2C-B2B')).toBe('consumer');
    expect(audienceKind('Teens-And-Parents')).toBe('family');
    expect(audienceKind(null)).toBe('other');
  });
  it('gives a client its initials and one steady colour', () => {
    expect(clientInitials('Acme Research')).toBe('AR');
    expect(clientInitials('Cint')).toBe('CI');
    expect(clientInitials(null)).toBe('?');
    expect(clientTint('Cint')).toBe(clientTint('Cint'));
  });
});
