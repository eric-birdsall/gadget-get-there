import { describe, expect, it } from 'vitest';
import { RunSession, SessionEvent, idleInput, killPlaneY } from '../game/session';
import { makeBox } from '../sim/collision';
import { slab } from './build';
import { rooftopBuildings } from './buildings';
import { crosstown } from './crosstown';

describe('buildings under the course', () => {
  it('stand under every flat rooftop, from its underside down past the kill boundary', () => {
    const roof = makeBox(slab(5, 20, -8, 14, 32));
    const [b] = rooftopBuildings([roof]);
    expect(b.center.x).toBe(5);
    expect(b.center.z).toBe(-8);
    expect(b.center.y + b.half.y).toBeCloseTo(19);
    expect(b.center.y - b.half.y).toBeLessThan(killPlaneY([roof]));
  });

  it('do not move the kill boundary', () => {
    const s = new RunSession(crosstown);
    expect(s.killY).toBe(killPlaneY(crosstown.pieces.map(makeBox)));
  });

  it('stop you: flying at one from below its roof, you hit the wall and fall down its face', () => {
    const s = new RunSession(crosstown);
    // The far side of the gap: its roof is at 25.5 and its near wall at z -64.
    s.step({ ...idleInput(), forward: 1 });
    s.player.pos.set(0, 15, -55);
    s.player.vel.set(0, 0, -20);
    let furthest = 0;
    let fell = false;
    for (let i = 0; i < 600 && !fell; i++) {
      fell = s.step({ ...idleInput(), forward: 1 }).includes(SessionEvent.Fell);
      if (!fell) furthest = Math.min(furthest, s.player.pos.z);
    }
    expect(fell).toBe(true);
    expect(furthest).toBeLessThan(-63);
    expect(furthest).toBeGreaterThan(-64.1);
  });
});
