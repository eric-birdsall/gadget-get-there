import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DT } from '../config';
import { crosstown } from '../course/crosstown';
import { courseYaw, footprint, isStandable, legAt, standingSpot } from './practice';
import { AttemptState, RunSession, SessionEvent, idleInput } from './session';

const run = { ...idleInput(), forward: 1 };

describe('practice', () => {
  it('has standing room wherever you click on every surface of Crosstown', () => {
    const s = new RunSession(crosstown);
    for (const piece of s.pieces.filter(isStandable)) {
      const f = footprint(piece);
      for (const u of [-1, -0.5, 0, 0.5, 1]) {
        for (const v of [-1, -0.5, 0, 0.5, 1]) {
          const pos = standingSpot(s.pieces, piece, piece.center.x + u * f.x, piece.center.z + v * f.z);
          s.practice = { pos, yaw: 0 };
          s.restart();
          for (let i = 0; i < 60; i++) s.step(idleInput());
          expect(s.player.grounded, `${pos.toArray()}`).toBe(true);
          expect(s.player.pos.distanceTo(pos), `${pos.toArray()}`).toBeLessThan(0.4);
        }
      }
    }
  });

  it('restarts at the spot, facing the same way, with every charge and no clock', () => {
    const s = new RunSession(crosstown);
    const spot = { pos: new Vector3(0, 25.5, -111), yaw: 0.7 };
    s.practice = spot;
    expect(s.restart()).toEqual([SessionEvent.Spawned]);
    expect(s.gate).toBe(0);
    for (let i = 0; i < 60; i++) s.step({ ...run, usePressed: [false, i === 0], use: [false, i === 0] });
    expect(s.gadgets[1].used).toBeGreaterThan(0);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.elapsed).toBe(0);
    s.restart();
    expect(s.player.pos.toArray()).toEqual([0, 25.5, -111]);
    expect(s.spawnYaw).toBe(0.7);
    expect(s.gadgets.every((g) => g.used === 0)).toBe(true);
  });

  it('a fall goes back to the spot, not to a gate passed since', () => {
    const s = new RunSession(crosstown);
    s.practice = { pos: new Vector3(0, 26.5, -30), yaw: 0 };
    s.restart();
    s.player.pos.set(0, 25.5, -73);
    expect(s.step(idleInput())).toContain(SessionEvent.GatePassed);
    s.player.pos.y = s.killY - 1;
    const events = s.step(idleInput());
    expect(events).toContain(SessionEvent.Fell);
    expect(events).toContain(SessionEvent.Spawned);
    expect(s.player.pos.toArray()).toEqual([0, 26.5, -30]);
    expect(s.gate).toBe(-1);
  });

  it('never finishes or gives a result, and timed runs come back afterwards', () => {
    const s = new RunSession(crosstown);
    s.practice = { pos: new Vector3(0, -3, -250), yaw: 0 };
    s.restart();
    for (let t = 0; t < 1.5; t += DT) expect(s.step(run)).not.toContain(SessionEvent.Finished);
    expect(s.player.pos.z).toBeLessThan(-259);
    expect(s.result).toBeNull();
    s.practice = null;
    s.restart();
    expect(s.player.pos.toArray()).toEqual(crosstown.start.pos);
    s.step(run);
    expect(s.elapsed).toBeCloseTo(DT);
  });

  it('knows which leg a spot is on, and faces along it', () => {
    const at = (x: number, z: number) => new Vector3(x, 0, z);
    expect([at(0, 5), at(-22, -51), at(0, -73), at(-38, -140), at(22, -225)].map((p) => legAt(crosstown, p))).toEqual([0, 0, 1, 1, 2]);
    expect(courseYaw(crosstown, at(22, -225))).toBeCloseTo(0);
  });
});
