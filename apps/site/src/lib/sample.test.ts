import { expect, test } from 'vitest';
import { completesFor, invitesFor } from './sample';

test('the usual sample sizes', () => {
  expect(completesFor(5, 95)).toBe(385);
  expect(completesFor(3, 95)).toBe(1068);
  expect(completesFor(5, 99)).toBe(664);
  expect(completesFor(5, 95, 1000)).toBe(278);
});
test('the example of the guide', () => {
  expect(invitesFor(300, 50, 85, 20)).toEqual({ qualify: 353, start: 706, invite: 3530 });
});
