import { describe, expect, it } from 'vitest';
import { memberTitleOf, revealing, topicOf } from './topic.js';

const p = (name: string, o: object = {}) => ({ name, clientName: null, category: null, targetGroups: [], ...o });

describe('survey topic', () => {
  it('is made from the subject, without the client, wave or country', () => {
    expect(topicOf(p('Nestlé_Coffee U&A_US_Q1 2026', { clientName: 'Nestlé' }))).toBe('Coffee and tea');
    expect(topicOf(p('FIXTURE · Grocery shopper tracker Q1'))).toBe('Grocery shopping');
    expect(topicOf(p('EV purchase intent'))).toBe('Electric cars');
    expect(topicOf(p('ENERGY STUDY'))).toBe('Energy and environment');
  });
  it('is not taken from the name of the client', () => {
    expect(topicOf(p('Coffee Republic snacks wave 2', { clientName: 'Coffee Republic' }))).toBe('Food and snacks');
    expect(topicOf(p('Republic: banking', { clientName: 'Coffee Republic' }))).toBe('Banking and payments');
  });
  it('uses the people or the category when the name says nothing, and never shows that name', () => {
    expect(topicOf(p('Siddhant', { category: 'B2B' }))).toBe('Business');
    expect(topicOf(p('Siddhant', { targetGroups: ['Car owners'] }))).toBe('Cars and driving');
    expect(topicOf(p('Siddhant'))).toBe('General survey');
  });
  it('gives members a friendly name, and never a health topic', () => {
    expect(memberTitleOf('Grocery shopping')).toBe('Your grocery shopping');
    for (const x of [
      p('Medicine counselling study'),
      p('Snack habits', { targetGroups: ['Diabetes patients'] }),
      p('App usage', { category: 'Healthcare-Professional' }),
    ]) {
      expect(topicOf(x)).toBe('Health and medicine');
      expect(memberTitleOf(topicOf(x))).toBe('Share your opinion');
    }
    expect(memberTitleOf('something else')).toBe('Share your opinion');
  });
  it('refuses a typed name that gives the client or the project away', () => {
    const s = { sourceName: 'Acme Coffee U&A', clientName: 'Acme', projectCode: 'PRX1' };
    expect(revealing('ACME coffee survey', s)).toContain('client');
    expect(revealing('PRX1 survey', s)).toContain('code');
    expect(revealing('Bigbank tracker 2', { ...s, sourceName: 'Bigbank tracker' })).toContain('project name');
    expect(revealing('Your coffee moments', s)).toBeNull();
    expect(revealing('Acmena', s)).toBeNull();
  });
});
