import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DT } from '../config';
import { slab } from '../course/build';
import { crossing } from '../course/crossing';
import type { CourseDefinition } from '../course/types';
import { GadgetId } from '../gadgets/types';
import { AttemptState, RunSession, type SessionInput, SessionEvent, idleInput } from './session';

/** A 6 m start pad, a pad with a gate 10 m ahead, a finish pad beyond, and a pit below. */
const tiny: CourseDefinition = {
  ...crossing,
  id: 'tiny',
  start: { pos: [0, 0, 0], yaw: 0 },
  pieces: [slab(0, 0, 0, 6, 6), slab(0, 0, -10, 6, 6), slab(0, 0, -20, 6, 6)],
  gates: [{ center: [0, 1, -10], size: [6, 2, 6], respawn: { pos: [0, 0, -10], yaw: 0 } }],
  finish: { center: [0, 1, -21], size: [6, 2, 2] },
};

const go = (over: Partial<SessionInput> = {}): SessionInput => ({ ...idleInput(), forward: 1, ...over });

function stepUntil(s: RunSession, input: SessionInput, event: SessionEvent, maxSeconds = 10): boolean {
  for (let t = 0; t < maxSeconds; t += DT) if (s.step(input).includes(event)) return true;
  return false;
}

describe('attempt state machine', () => {
  it('waits in Ready, clock still, until a movement input', () => {
    const s = new RunSession(tiny);
    for (let i = 0; i < 60; i++) s.step(idleInput(i * 0.1));
    expect(s.state).toBe(AttemptState.Ready);
    expect(s.elapsed).toBe(0);
    expect(s.step(go())).toContain(SessionEvent.AttemptStarted);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.elapsed).toBeCloseTo(DT);
  });

  it('a gadget press also starts the clock', () => {
    const s = new RunSession(tiny);
    s.step({ ...idleInput(), use: [false, true], usePressed: [false, true] });
    expect(s.state).toBe(AttemptState.Running);
  });

  it('restart clears velocity, clock, gates and state', () => {
    const s = new RunSession(tiny);
    s.player.pos.set(0, 0, -10);
    s.step(go());
    expect(s.gate).toBe(0);
    s.restart();
    expect(s.player.vel.length()).toBe(0);
    expect(s.player.pos.toArray()).toEqual([0, 0, 0]);
    expect(s.elapsed).toBe(0);
    expect(s.gate).toBe(-1);
    expect(s.state).toBe(AttemptState.Ready);
  });
});

describe('gates and falls', () => {
  it('a fall after a gate respawns there and the clock keeps running', () => {
    const s = new RunSession(tiny);
    s.player.pos.set(0, 0, -10);
    s.step(go());
    const before = s.elapsed;
    // Walk off the side.
    expect(stepUntil(s, go({ forward: 0, right: 1 }), SessionEvent.Fell)).toBe(true);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.elapsed).toBeGreaterThan(before + 0.3);
    expect(s.player.pos.toArray()).toEqual([0, 0, -10]);
  });

  it('a fall before any gate returns to the start without resetting the clock', () => {
    const s = new RunSession(tiny);
    expect(stepUntil(s, go({ right: 1, forward: 0 }), SessionEvent.Fell)).toBe(true);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.elapsed).toBeGreaterThan(0.3);
    expect(s.player.pos.toArray()).toEqual([0, 0, 0]);
  });

  it('the finish only counts once every gate is passed; missing one is reported once', () => {
    const s = new RunSession(tiny);
    s.player.pos.set(0, 0, -21);
    let missed = 0;
    for (let i = 0; i < 20; i++) if (s.step(idleInput()).includes(SessionEvent.GateMissed)) missed++;
    s.step(go({ forward: 0.01 }));
    for (let i = 0; i < 20; i++) if (s.step(idleInput()).includes(SessionEvent.GateMissed)) missed++;
    expect(missed).toBeLessThanOrEqual(1);
    expect(s.state).toBe(AttemptState.Running);
    // Back for the gate, then the finish counts.
    s.player.pos.set(0, 0, -10);
    expect(s.step(idleInput())).toContain(SessionEvent.GatePassed);
    s.player.pos.set(0, 0, -21);
    expect(s.step(idleInput())).toContain(SessionEvent.Finished);
  });

  it('each gate records its time, a fall keeps it, a retry clears it', () => {
    const s = new RunSession(tiny);
    s.step({ ...idleInput(), forward: 1 });
    s.player.pos.set(0, 0, -10);
    s.step(idleInput());
    const at = s.elapsed;
    expect(s.splits).toEqual([at]);
    s.player.pos.y = s.killY - 1;
    s.step(idleInput());
    expect(s.gate).toBe(0);
    expect(s.splits).toEqual([at]);
    s.restart();
    expect(s.splits).toEqual([]);
  });

  it('gates count only in order', () => {
    const course: CourseDefinition = {
      ...tiny,
      gates: [
        { center: [0, 1, 0], size: [6, 2, 1], respawn: { pos: [0, 0, 0], yaw: 0 } },
        { center: [0, 1, -10], size: [6, 2, 2], respawn: { pos: [0, 0, -10], yaw: 0 } },
      ],
      start: { pos: [0, 0, 2.5], yaw: 0 },
    };
    const s = new RunSession(course);
    s.player.pos.set(0, 0, -10);
    expect(s.step(go())).toContain(SessionEvent.GateMissed);
    expect(s.gate).toBe(-1);
    s.player.pos.set(0, 0, 0);
    s.step(go());
    expect(s.gate).toBe(0);
    s.player.pos.set(0, 0, -10);
    s.step(go());
    expect(s.gate).toBe(1);
  });

  it('backtracking never moves the respawn point back', () => {
    const course: CourseDefinition = {
      ...tiny,
      gates: [
        { center: [0, 1, -5], size: [6, 2, 2], respawn: { pos: [0, 0, -5], yaw: 0 } },
        { center: [0, 1, -10], size: [6, 2, 6], respawn: { pos: [0, 0, -10], yaw: 0 } },
      ],
    };
    const s = new RunSession(course);
    s.player.pos.set(0, 0, -5);
    s.step(go());
    s.player.pos.set(0, 0, -10);
    s.step(go());
    expect(s.gate).toBe(1);
    s.player.pos.set(0, 0, -5);
    s.step(go());
    expect(s.gate).toBe(1);
  });
});

describe('finish', () => {
  it('stops the clock exactly once and records a result with a ghost', () => {
    const s = new RunSession(tiny, { loadout: [GadgetId.Jetpack] });
    s.player.pos.set(0, 0, -10);
    s.step(go());
    s.player.pos.set(0, 0, -18);
    let finishes = 0;
    for (let t = 0; t < 3; t += DT) if (s.step(go()).includes(SessionEvent.Finished)) finishes++;
    expect(finishes).toBe(1);
    expect(s.state).toBe(AttemptState.Finished);
    const time = s.elapsed;
    s.step(go());
    expect(s.elapsed).toBe(time);
    expect(s.result?.seconds).toBe(time);
    expect(s.result?.ghost.samples.length).toBeGreaterThan(0);
    // Coasting off the end afterwards keeps the result.
    for (let t = 0; t < 5; t += DT) s.step(go());
    expect(s.state).toBe(AttemptState.Finished);
    expect(s.result?.seconds).toBe(time);
  });

  it('a fall can never finish', () => {
    const course: CourseDefinition = { ...tiny, finish: { center: [0, -30, 0], size: [50, 4, 50] } };
    const s = new RunSession(course);
    const events: SessionEvent[] = [];
    for (let t = 0; t < 5; t += DT) events.push(...(s.step(go({ right: 1, forward: 0 })) as SessionEvent[]));
    expect(events).toContain(SessionEvent.Fell);
    expect(events).not.toContain(SessionEvent.Finished);
  });
});

describe('kit', () => {
  it("comes from the level's kit, with its charges", () => {
    const kit = [
      { gadget: GadgetId.Dash, charges: 1 },
      { gadget: GadgetId.Grapple, charges: 4 },
    ];
    const s = new RunSession({ ...tiny, kit });
    expect(s.loadout).toEqual([GadgetId.Dash, GadgetId.Grapple]);
    expect(s.gadgets.map((g) => g.usageLabel)).toEqual(['x1', 'x4']);
    // Kept through a retry.
    s.restart();
    expect(s.gadgets.map((g) => g.usageLabel)).toEqual(['x1', 'x4']);
  });

  it('a respawn restores gadgets to how they were at that gate', () => {
    const s = new RunSession(tiny, { loadout: [GadgetId.Grapple, GadgetId.Jetpack] });
    const jet = { ...idleInput(), use: [false, true] };
    s.step(go());
    // Burn a little fuel, then reach the gate.
    for (let i = 0; i < 30; i++) s.step(jet);
    s.player.pos.set(0, 0, -10);
    s.player.vel.set(0, 0, 0);
    s.step(idleInput());
    expect(s.gate).toBe(0);
    const atGate = s.gadgets[1].used;
    expect(atGate).toBeGreaterThan(0);
    // After it: burn more.
    for (let i = 0; i < 30; i++) s.step(jet);
    for (let i = 0; i < 120; i++) s.step(idleInput());
    expect(s.gadgets[1].used).toBeGreaterThan(atGate);
    // Fall: back to the gate's state.
    expect(stepUntil(s, go({ right: 1, forward: 0 }), SessionEvent.Fell)).toBe(true);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.gadgets[1].used).toBe(atGate);
    // A full retry refills everything.
    s.restart();
    expect(s.gadgets.every((g) => g.remaining === 1)).toBe(true);
  });

  it('a respawn before any gate gives back every charge', () => {
    const s = new RunSession(tiny, { loadout: [GadgetId.Jetpack, GadgetId.Grapple] });
    for (let i = 0; i < 30; i++) s.step({ ...idleInput(), use: [true] });
    for (let i = 0; i < 120; i++) s.step(idleInput());
    expect(s.gadgets[0].used).toBeGreaterThan(0);
    expect(stepUntil(s, go({ right: 1, forward: 0 }), SessionEvent.Fell)).toBe(true);
    expect(s.state).toBe(AttemptState.Running);
    expect(s.gadgets.every((g) => g.used === 0)).toBe(true);
  });
});

describe('falling into the void', () => {
  const twoLevels: CourseDefinition = { ...tiny, pieces: [slab(0, 0, 0, 6, 6), slab(30, -40, 0, 6, 6)] };

  it('falls only at the kill boundary below the course: you can dip well below the platforms first', () => {
    const s = new RunSession(twoLevels);
    let lowest = Infinity;
    let fell = false;
    for (let t = 0; t < 10 && !fell; t += DT) {
      fell = s.step(go()).includes(SessionEvent.Fell);
      if (!fell) lowest = Math.min(lowest, s.player.pos.y);
    }
    expect(fell).toBe(true);
    // Well past the lower platform's level, down to the boundary.
    expect(lowest).toBeLessThan(-41);
    expect(lowest).toBeGreaterThanOrEqual(s.killY - 1);
  });

  it('the kill boundary sits a fixed depth under the lowest point of the course', () => {
    const s = new RunSession(twoLevels);
    // The lower slab's underside is at -41.
    expect(s.killY).toBeCloseTo(-41 - 25, 5);
  });

  it('does not count while arcing toward a platform that is not yet below', () => {
    const s = new RunSession(twoLevels);
    s.player.pos.set(0, -20, 0);
    s.player.vel.set(25, -0.1, 0);
    expect(s.step(idleInput())).not.toContain(SessionEvent.Fell);
  });

  it('does not count while there is a platform below to land on', () => {
    const s = new RunSession(twoLevels);
    s.player.pos.set(30, 0, 0);
    let fell = false;
    for (let t = 0; t < 4; t += DT) fell ||= s.step(idleInput()).includes(SessionEvent.Fell);
    expect(fell).toBe(false);
    expect(s.player.pos.y).toBeCloseTo(-40, 2);
  });
});

it('spawns standing on The Crossing start runway', () => {
  const s = new RunSession(crossing);
  for (let i = 0; i < 30; i++) s.step(idleInput());
  expect(s.player.grounded).toBe(true);
  expect(s.player.pos.y).toBeCloseTo(crossing.start.pos[1], 2);
  expect(new Vector3(...crossing.start.pos).distanceTo(s.player.pos)).toBeLessThan(0.01);
});
