import { GadgetId } from '../gadgets/types';
import { LANE, type LevelSpec, type PlacedBlock, placeBlocks, toWorld } from './blocks';
import type { Waypoint } from './routeBot';
import type { Vec3Tuple } from './types';

// The bot's ways past each block, for the level tests: on foot, or with each charge that works.
// In the block's own frame, like blocks.ts: the take-off edge is z 0, forward is -Z.

export interface Option {
  zip?: number;
  dash?: number;
  pad?: number;
  route: Waypoint[];
}

const { Grapple, Dash, LaunchPad } = GadgetId;

const zip = (z: number, at: Vec3Tuple, releaseZ: number): Waypoint => ({ x: 0, z, select: Grapple, grapple: { at, releaseZ }, noJump: true });
const pad = (z: number, at: number, y = 0): Waypoint => ({ x: 0, z, select: LaunchPad, pad: [0, y, at] });

/** The ways past a block, in its own frame. They end about the middle of the island after it. */
export function options(b: PlacedBlock): Record<string, Option> {
  const { side: s, across: g, rise: y, half } = b;
  const end = { x: 0, z: -g - b.island / 2 };
  switch (b.kind) {
    case 'climb': {
      const out = half + 17;
      return {
        foot: { route: [{ x: s * 2, z: 15, maxSpeed: 12 }, { x: s * (half + 1), z: 14 }, { x: s * (out - 1), z: 13 }, { x: s * (out - 2), z: 0 }, { x: s * (half + 1), z: -3 }, { x: s, z: -5 }] },
        zip: { zip: 1, route: [{ x: 0, z: 14 }, zip(10, [0, y - 0.3, 0], 1), { x: 0, z: -7, holdJump: true }] },
        pad: { pad: 1, route: [{ x: 0, z: 11, maxSpeed: 11 }, pad(8, 5.5), { x: 0, z: 5.5, noJump: true }, { x: 0, z: -7, holdJump: true, noJump: true }] },
      };
    }
    case 'gap':
    case 'wall': {
      const x = LANE.gap.out - 1;
      const all: Record<string, Option> = {
        foot: { route: [{ x: s * (half + 1), z: 6, maxSpeed: 14 }, { x: s * x, z: 1 }, { x: s * x, z: -g }, { x: s * (x - 7), z: -g - 6, maxSpeed: 12 }, { x: s * 3, z: -g - 6, maxSpeed: 11 }] },
        zip: { zip: 1, route: [{ x: 0, z: 2 }, zip(1, [0, y, -g - 4], -g + 2), end] },
        pad: { pad: 1, route: [{ x: 0, z: 7 }, pad(4, 1.2), { x: 0, z: 1, noJump: true }, { x: 0, z: -g - 2, holdJump: true, noJump: true }, end] },
      };
      if (b.kind === 'wall') {
        const w = -s * 3.2;
        all.wall = { route: [{ x: w, z: 9, maxSpeed: 9 }, { x: w, z: 0 }, { x: w * 1.06, z: -4, jump: true, noJump: true }, { x: w * 1.06, z: -g + 8, noJump: true }, { x: 0, z: -g - 2, kick: true, noJump: true, holdJump: true }, end] };
      }
      return all;
    }
    case 'hop': {
      const under: Waypoint[] = [{ x: 0, z: 9 }, { x: 0, z: 3, crouch: true }];
      const x = LANE.hop.out - 1;
      return {
        foot: { route: [{ x: s * 3, z: 14, maxSpeed: 11 }, { x: s * 5.6, z: 11, maxSpeed: 12 }, { x: s * 6.4, z: 6, maxSpeed: 12 }, { x: s * (half + 2), z: 2.5, maxSpeed: 12 }, { x: s * x, z: -2 }, { x: s * x, z: -g + 3 }, { x: s * (half + 1), z: -g - 2.5 }, { x: s, z: -g - 6 }, end] },
        dash: { dash: 1, route: [...under, { x: 0, z: 0 }, { x: 0, z: -g - 3, select: Dash, press: true, holdJump: true }, end] },
        zip: { zip: 1, route: [...under, { x: 0, z: -1 }, zip(0, [0, y, -g - 5], -g + 2), end] },
        pad: { pad: 1, route: [...under, pad(2, 0.7), { x: 0, z: 0.5, noJump: true }, { ...end, noJump: true }] },
      };
    }
    case 'canyon': {
      const x = LANE.canyon.out - 1;
      return {
        foot: { route: [{ x: s * 4, z: 4, maxSpeed: 11 }, { x: s * 12, z: 3, maxSpeed: 12 }, { x: s * (x - 1), z: 2 }, { x: s * x, z: -g * 0.56 - 4 }, { x: s * x, z: -g + 2 }, { x: s * 8, z: -g - 3 }, end] },
        'pad+zip': { pad: 1, zip: 1, route: [{ x: 0, z: 7 }, pad(4, 1.2), { x: 0, z: 1, noJump: true }, { x: 0, z: -46, noJump: true }, zip(-46, [0, y, -g - 3], -g + 3), end] },
        'dash+zip': { dash: 1, zip: 1, route: [{ x: 0, z: 1 }, { x: 0, z: -40, select: Dash, press: true, noJump: false }, zip(-40, [0, y, -g - 2], -g + 4), end] },
      };
    }
    case 'drop': {
      const x = LANE.drop.out;
      return {
        foot: { route: [{ x: s * 5, z: 4, maxSpeed: 11 }, { x: s * 12, z: 3, maxSpeed: 12 }, { x: s * (x - 2), z: 1.5, maxSpeed: 9 }, { x: s * x, z: -4 }, { x: s * (x - 0.5), z: -g + 9 }, { x: s * (x - 1), z: -g - 1, maxSpeed: 10 }, { x: s * 10, z: -g - 3, maxSpeed: 13 }, end] },
        dash: { dash: 1, route: [{ x: 0, z: 0 }, { x: 0, z: -g - 4, select: Dash, press: true, holdJump: true }, end] },
        zip: { zip: 1, route: [{ x: 0, z: -4 }, zip(-3, [0, y, -g - 5], -g + 2), end] },
        pad: { pad: 1, route: [{ x: 0, z: 4 }, pad(2, 1.5), { x: 0, z: 1.3, noJump: true }, { x: 0, z: -g - 4, noJump: true }, end] },
      };
    }
  }
}

export function toWorldRoute(b: PlacedBlock, route: Waypoint[]): Waypoint[] {
  const at = (p: Vec3Tuple) => toWorld(b.frame, p);
  return route.map((w) => {
    const [x, , z] = at([w.x, 0, w.z]);
    const out: Waypoint = { ...w, x, z };
    if (w.pad) out.pad = at(w.pad);
    if (w.grapple) out.grapple = { ...w.grapple, at: at(w.grapple.at), from: b.frame };
    return out;
  });
}

export interface Plan {
  /** Where the charges went ("on foot" for none), e.g. "2 hop:dash". Free tricks are named too. */
  name: string;
  charges: number;
  route: Waypoint[];
}

/** Every way of doing the level's blocks that its kit can pay for. */
export function plans(level: LevelSpec): Plan[] {
  const charges = (g: GadgetId) => level.kit.find((k) => k.gadget === g)?.charges ?? 0;
  let out = [{ name: '', zip: 0, dash: 0, pad: 0, route: [] as Waypoint[] }];
  placeBlocks(level).forEach((b, i, all) => {
    const ways = Object.entries(options(b)).map(([how, o]) => {
      const route = toWorldRoute(b, o.route);
      // Ease up in the middle of a corner island, so the next jump is lined up.
      if (b.turn) {
        const [x, , z] = toWorld(b.frame, [0, 0, -b.across - b.island / 2]);
        route.push({ x, z, maxSpeed: 9 });
      }
      // Through the finish.
      if (i === all.length - 1) {
        const [x, , z] = toWorld(b.frame, [0, 0, -b.across - b.island + 1]);
        route.push({ x, z });
      }
      return { how, o, route };
    });
    out = out
      .flatMap((p) =>
        ways.map(({ how, o, route }) => ({
          name: how === 'foot' ? p.name : `${p.name} ${i + 1}${b.kind}:${how}`,
          zip: p.zip + (o.zip ?? 0),
          dash: p.dash + (o.dash ?? 0),
          pad: p.pad + (o.pad ?? 0),
          route: [...p.route, ...route],
        })),
      )
      .filter((p) => p.zip <= charges(Grapple) && p.dash <= charges(Dash) && p.pad <= charges(LaunchPad));
  });
  return out.map((p) => ({ name: p.name.trim() || 'on foot', charges: p.zip + p.dash + p.pad, route: p.route }));
}
