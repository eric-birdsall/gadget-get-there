import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ABILITY_CONFIG, MOVEMENT_CONFIG } from '../config';
import { RunSession, SessionEvent, idleInput } from '../game/session';
import { handPosition } from '../gadgets/grapple';
import { ShockwaveGadget } from '../gadgets/shockwave';
import { GadgetId } from '../gadgets/types';
import { crosstown } from './crosstown';
import { type Waypoint, runRoute } from './routeBot';

// Crosstown as a routing problem: each spot can be done on foot or with charges. The bot runs
// every way of spending the kit, which shows what each charge is worth where.

const { Grapple, Dash, Shockwave } = GadgetId;

interface Option {
  zip?: number;
  dash?: number;
  shock?: number;
  route: Waypoint[];
}

const zip = (x: number, z: number, at: [number, number, number], releaseZ: number, releaseY?: number): Waypoint => ({
  x, z, select: Grapple, grapple: { at, releaseZ, releaseY }, noJump: true,
});
/** Throw a grenade at the ground (height `y`) so that it goes off `behind` metres behind you as you pass `z`. */
const shock = (z: number, behind: number, y: number): Waypoint[] => [
  { x: 0, z: z + 2.7, noJump: true },
  { x: 0, z: z - 2.5, select: Shockwave, pad: [0, y, z + behind], noJump: true },
];
/** Slide under the middle of the board. */
const UNDER_BOARD: Waypoint[] = [{ x: 0, z: -73 }, { x: 0, z: -79, crouch: true }];

// A waypoint's action fires on passing the one before it (2.5 m short of it), so each action has a
// lining-up waypoint 2.5 m past where it should happen.
const SPOTS: Record<string, Record<string, Option>> = {
  climb: {
    foot: { route: [{ x: 8, z: -5 }, { x: 23, z: -7 }, { x: 22, z: -20 }, { x: 8, z: -22 }, { x: 1, z: -25 }] },
    zip: { zip: 1, route: [{ x: 0, z: 0 }, zip(0, -4, [0, 26.2, -20], -19), { x: 0, z: -27, holdJump: true }] },
    shock: { shock: 1, route: [...shock(-15.5, 0, 20), { x: 0, z: -27, holdJump: true, noJump: true }] },
  },
  gap: {
    foot: { route: [{ x: -8, z: -32, maxSpeed: 14 }, { x: -21, z: -37 }, { x: -21, z: -64 }, { x: -14, z: -70, maxSpeed: 12 }, { x: -3, z: -70, maxSpeed: 11 }] },
    zip: { zip: 1, route: [{ x: 0, z: -36 }, zip(0, -37, [0, 25.5, -68], -62)] },
    shock: { shock: 1, route: [...shock(-35, 0.6, 26.5), { x: 0, z: -66, holdJump: true, noJump: true }] },
  },
  hop: {
    foot: { route: [{ x: 5.6, z: -71, maxSpeed: 13 }, { x: 6.4, z: -76, maxSpeed: 12 }, { x: 9, z: -79.5, maxSpeed: 12 }, { x: 18, z: -84 }, { x: 18, z: -98 }, { x: 8, z: -103.5 }, { x: 1, z: -107 }, { x: 0, z: -110 }] },
    dash: { dash: 1, route: [...UNDER_BOARD, { x: 0, z: -82 }, { x: 0, z: -104, select: Dash, press: true, holdJump: true }, { x: 0, z: -110 }] },
    zip: { zip: 1, route: [...UNDER_BOARD, { x: 0, z: -83 }, zip(0, -82, [0, 25.5, -106], -99), { x: 0, z: -110 }] },
    shock: { shock: 1, route: [...UNDER_BOARD, ...shock(-80, 1.5, 25.5), { x: 0, z: -110, holdJump: true, noJump: true }] },
  },
  canyon: {
    foot: { route: [{ x: -4, z: -117, maxSpeed: 11 }, { x: -12, z: -118, maxSpeed: 12 }, { x: -36, z: -119 }, { x: -37, z: -167 }, { x: -37, z: -194 }, { x: -8, z: -199 }, { x: 0, z: -204 }] },
    'dash+zip': { dash: 1, zip: 1, route: [{ x: 0, z: -120 }, { x: 0, z: -161, select: Dash, press: true, noJump: false }, zip(0, -161, [0, 8.5, -198], -192), { x: 0, z: -204 }] },
    'shock+zip': { shock: 1, zip: 1, route: [...shock(-119.5, 1, 25.5), { x: 0, z: -161, noJump: true }, zip(0, -161, [0, 8.5, -198], -194.5), { x: 0, z: -204 }] },
  },
  drop: {
    foot: { route: [{ x: 5, z: -208, maxSpeed: 11 }, { x: 12, z: -209, maxSpeed: 12 }, { x: 20, z: -210.5, maxSpeed: 9 }, { x: 22, z: -216 }, { x: 21.5, z: -231 }, { x: 21, z: -241, maxSpeed: 10 }, { x: 10, z: -243, maxSpeed: 13 }, { x: 0, z: -262 }] },
    dash: { dash: 1, route: [{ x: 0, z: -212 }, { x: 0, z: -244, select: Dash, press: true, holdJump: true }, { x: 0, z: -262 }] },
    zip: { zip: 1, route: [{ x: 0, z: -216 }, zip(0, -215, [0, -3, -245], -238), { x: 0, z: -262 }] },
    shock: { shock: 1, route: [...shock(-210, 2.5, 8.5), { x: 0, z: -244, noJump: true }, { x: 0, z: -262 }] },
  },
};

const KIT = { zip: 2, dash: 1, shock: 1 };

/** Every way of doing the spots that the kit can pay for. */
function plans(): { name: string; uses: number; route: Waypoint[] }[] {
  let out = [{ name: '', zip: 0, dash: 0, shock: 0, route: [] as Waypoint[] }];
  for (const [spot, options] of Object.entries(SPOTS)) {
    out = out.flatMap((p) =>
      Object.entries(options).map(([how, o]) => ({
        name: how === 'foot' ? p.name : `${p.name} ${spot}:${how}`,
        zip: p.zip + (o.zip ?? 0),
        dash: p.dash + (o.dash ?? 0),
        shock: p.shock + (o.shock ?? 0),
        route: [...p.route, ...o.route],
      })),
    );
  }
  return out
    .filter((p) => p.zip <= KIT.zip && p.dash <= KIT.dash && p.shock <= KIT.shock)
    .map((p) => ({ name: p.name.trim() || 'on foot', uses: p.zip + p.dash + p.shock, route: p.route }));
}

describe('Crosstown', () => {
  const results = plans().map((p) => ({ ...p, run: runRoute(new RunSession(crosstown), p.route, 60) }));
  // The bot fluffs a few corners after a fast landing; those routes just aren't timed.
  const clean = results.filter((r) => r.run.finished && r.run.falls === 0).sort((a, b) => a.run.seconds - b.run.seconds);
  const time = (name: string) => clean.find((r) => r.name === name)?.run.seconds;
  const onFoot = time('on foot')!;

  it('can be finished on foot, in about 30 s', () => {
    expect(onFoot).toBeGreaterThan(27);
    expect(onFoot).toBeLessThan(35);
  });

  it('most ways of spending the kit work', () => {
    expect(clean.length).toBeGreaterThan(results.length * 0.75);
  });

  it('a single charge saves a similar, worthwhile time wherever it goes', () => {
    const saved = clean.filter((r) => r.uses === 1).map((r) => onFoot - r.run.seconds);
    expect(saved.length).toBeGreaterThanOrEqual(9);
    expect(Math.min(...saved)).toBeGreaterThan(1.5);
    expect(Math.max(...saved)).toBeLessThan(4.5);
  });

  it('no one route runs away with it: the best five are close, and spend the kit differently', () => {
    const best = clean.slice(0, 5);
    console.info(best.map((r) => `${r.run.seconds.toFixed(2)}  ${r.name}`).join('\n'));
    expect(best[4].run.seconds - best[0].run.seconds).toBeLessThan(1.5);
    // The canyon is one good answer, not the only one.
    expect(best.some((r) => !r.name.includes('canyon'))).toBe(true);
    expect(best[0].run.seconds).toBeLessThan(onFoot - 10);
  });

  it('a grenade and a dash do not cross the canyon, from a run or a slide burst', () => {
    for (const speed of [MOVEMENT_CONFIG.groundSpeed, ABILITY_CONFIG.slideBurstCeiling]) {
      for (const behind of [0, 0.4, 0.8, 1.2, 1.6, 2, 3, 4]) {
        for (let dashAt = 5; dashAt <= 230; dashAt += 15) {
          const s = new RunSession(crosstown);
          s.step({ ...idleInput(), forward: 1 });
          s.player.pos.set(0, 25.51, -120.5);
          s.player.vel.set(0, 0, -speed);
          s.player.grounded = true;
          // One about to go off behind them, right at the roof's edge.
          const normal = new Vector3(0, 1, 0);
          s.find(ShockwaveGadget)!.grenade = { from: new Vector3(), vel: new Vector3(), t: 0, pos: new Vector3(0, 25.66, -120.5 + behind), normal, fuse: 0 };
          let crossed = false;
          for (let tick = 0; tick < 500; tick++) {
            const dash = tick === dashAt;
            if (s.step({ ...idleInput(), forward: 1, jump: tick > 25, use: [false, dash], usePressed: [false, dash] }).includes(SessionEvent.Fell)) break;
            crossed ||= s.player.grounded && s.player.pos.z < -196;
          }
          expect(crossed, `${speed} m/s, blast ${behind} m behind, dash at tick ${dashAt}`).toBe(false);
        }
      }
    }
  });

  it('one zip does not cross the canyon: from a run or a slide burst, at any moment, even at the roof edge', () => {
    const hand = new Vector3();
    for (const speed of [MOVEMENT_CONFIG.groundSpeed, ABILITY_CONFIG.slideBurstCeiling]) {
      for (const [y, z] of [[8.5, -198], [8.5, -196.6], [7.8, -196], [5, -196]]) {
        for (let fireAt = 10; fireAt <= 290; fireAt += 10) {
          const s = new RunSession(crosstown);
          s.step({ ...idleInput(), forward: 1 });
          s.player.pos.set(0, 25.51, -120.2);
          s.player.vel.set(0, 0, -speed);
          s.player.grounded = true;
          let crossed = false;
          for (let tick = 0; tick < 700; tick++) {
            const input = { ...idleInput(), forward: 1, use: [tick >= fireAt], usePressed: [tick === fireAt] };
            // Jump off the lip, then hold jump to pull up onto anything in reach.
            input.jump = tick < 5 || tick > 25;
            handPosition(s.player, hand);
            input.aimOrigin = hand.clone();
            input.aimDir = new Vector3(0, y, z).sub(hand).normalize();
            if (s.step(input).includes(SessionEvent.Fell)) break;
            crossed ||= s.player.grounded && s.player.pos.z < -196;
          }
          expect(crossed, `${speed} m/s, zip at tick ${fireAt} to y ${y}`).toBe(false);
        }
      }
    }
  });
});
