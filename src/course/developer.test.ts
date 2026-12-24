import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GHOST_CONFIG } from '../config';
import { GhostPlayer, type GhostPose } from '../game/ghost';
import { Medal, medalFor, medalTimes } from '../game/medals';
import { AttemptState, RunSession, idleInput } from '../game/session';
import { COURSES } from './courses';
import { crosstown } from './crosstown';
import { type DeveloperRun, developerRun, medalThresholds, parseDeveloperRun } from './developer';
import type { CourseDefinition, TriggerVolume } from './types';

const inside = (p: Vector3, v: TriggerVolume, slack = 1.5) =>
  [p.x, p.y, p.z].every((n, i) => Math.abs(n - v.center[i]) <= v.size[i] / 2 + slack);

/** The run's ghost is in each gate at its split (give or take one sample), and at the finish at the end: it was set on this layout. */
function fits(run: DeveloperRun, course: CourseDefinition): boolean {
  const g = new GhostPlayer(run.ghost);
  const at = (t: number) => g.poseAt(t, { pos: new Vector3(), yaw: 0, rope: null } as GhostPose).pos;
  return Math.abs(g.duration - run.seconds) < 0.01 && run.splits.every((t, i) => inside(at(t + 1 / GHOST_CONFIG.sampleRate), course.gates[i])) && inside(at(run.seconds), course.finish);
}

/** A finished run, hopping from gate to gate. */
function hopThrough(course: CourseDefinition): DeveloperRun {
  const s = new RunSession(course);
  s.step({ ...idleInput(), forward: 1 });
  for (const v of [...course.gates.map((g) => g.respawn.pos), course.finish.center]) {
    for (let i = 0; i < 30; i++) s.step(idleInput());
    s.player.pos.set(...v);
    s.step(idleInput());
  }
  expect(s.state).toBe(AttemptState.Finished);
  return s.result!;
}

describe('developer runs', () => {
  const run = hopThrough(crosstown);

  it('are read back whole', () => {
    expect(parseDeveloperRun(JSON.parse(JSON.stringify(run)), crosstown)).toEqual(run);
    expect(fits(run, crosstown)).toBe(true);
  });

  it('that are broken or from other gates count as none', () => {
    for (const bad of [
      undefined,
      {},
      { ...run, seconds: 'fast' },
      { ...run, splits: run.splits.slice(1) },
      { ...run, splits: [...run.splits].reverse() },
      { ...run, splits: [1, run.seconds + 1] },
      { ...run, ghost: null },
    ]) {
      expect(parseDeveloperRun(bad, crosstown)).toBeNull();
    }
  });

  it('that are shipped fit their level as it is now', () => {
    for (const c of COURSES) {
      const dev = developerRun(c);
      if (dev) expect(fits(dev, c), `${c.name}: the level has changed since; set the developer run again`).toBe(true);
    }
  });

  it('a level always has medal times, fastest first', () => {
    for (const c of COURSES) {
      const t = medalThresholds(c);
      expect(t.goldSeconds).toBeLessThan(t.silverSeconds);
      expect(t.silverSeconds).toBeLessThan(t.bronzeSeconds);
    }
  });
});

describe('medal times', () => {
  it('come from the developer time, rounded up to the half second', () => {
    expect(medalTimes(19)).toEqual({ goldSeconds: 21, silverSeconds: 25, bronzeSeconds: 32.5 });
    expect(medalFor(19, medalTimes(19))).toBe(Medal.Gold);
  });
});
