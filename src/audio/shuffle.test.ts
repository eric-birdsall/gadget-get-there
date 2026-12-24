import { expect, it } from 'vitest';
import { shuffler } from './shuffle';

it('plays every track before any repeats, and never the same one twice running', () => {
  for (let session = 0; session < 200; session++) {
    const next = shuffler(6);
    const order = Array.from({ length: 30 }, next);
    for (let i = 0; i < 30; i += 6) expect(new Set(order.slice(i, i + 6)).size).toBe(6);
    order.slice(1).forEach((t, i) => expect(t).not.toBe(order[i]));
  }
  expect(new Set(Array.from({ length: 200 }, () => shuffler(6)())).size).toBe(6);
});
