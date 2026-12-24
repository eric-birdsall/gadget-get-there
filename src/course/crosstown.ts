import { GadgetId } from '../gadgets/types';
import { SurfaceKind } from '../sim/collision';
import { ramp, slab, wall } from './build';
import type { CourseDefinition } from './types';

const A = SurfaceKind.Accent;

/** A tall board across an island: slide under its middle or run round its ends. It also hides what's past it from the grapple. */
function board(z: number, top: number) {
  return [
    wall(-3.5, z, 3, 1, top, top + 7),
    wall(3.5, z, 3, 1, top, top + 7),
    { center: [0, top + 4.15, z] as [number, number, number], size: [4, 5.7, 1] as [number, number, number], kind: SurfaceKind.Wall },
  ];
}

/**
 * "Crosstown": the first routing level. Forward is -Z. A spine of rooftops with a gap or a climb
 * between each, and a longer way round every one on foot. The kit is 2 zips, 1 dash and 1 shockwave, and
 * there's more to spend it on than that:
 *
 * 1. The climb: 6.5 m up. Ramp round the right; or zip or shockwave (then mantle) straight up.
 * 2. The gap: 26 m. Round the left; or zip or shockwave.        Gate 1 is on the far side.
 * 3. The hop: 19 m. Round the right; or dash, zip or shockwave. Too far for a slide-burst jump.
 * 4. The canyon: 75 m, landing 17 m lower. A long way round the left; it takes a zip and one other
 *    charge to cross. Any narrower and one zip at the far roof's edge does it alone.
 *                                                             Gate 2 is on the far side.
 * 5. The drop: 28 m out and 11.5 m down. A ramp down the right; or dash, zip or shockwave.
 */
export const crosstown: CourseDefinition = {
  id: 'crosstown',
  name: 'Crosstown',
  environmentTheme: 'day',
  start: { pos: [0, 20, 8], yaw: 0 },
  // Only until there's a developer run (developer.ts): the bot does about 20 s on its best routes, 34 s on foot.
  medalThresholds: { goldSeconds: 22, silverSeconds: 26, bronzeSeconds: 34 },
  kit: [
    { gadget: GadgetId.Grapple, charges: 2 },
    { gadget: GadgetId.Dash, charges: 1 },
    { gadget: GadgetId.Shockwave, charges: 1 },
  ],
  referenceTargetDurationSeconds: 28,

  pieces: [
    // Start, and 1. the climb: a ramp out to the right and a walkway back to the top.
    slab(0, 20, -4, 14, 32),
    ramp([7, 20, -6], [21, 26.5, -6], 6),
    slab(24, 26.5, -14, 6, 22, A),
    slab(14, 26.5, -22, 14, 6, A),
    slab(0, 26.5, -29, 14, 18, SurfaceKind.Platform, 8),

    // 2. The gap, and the way round the left.
    slab(-14.5, 26.5, -32, 15, 6, A),
    slab(-22, 26, -51, 6, 44, A),
    slab(-13, 25.5, -70, 12, 6, A),
    slab(0, 25.5, -73, 14, 18),
    ...board(-77, 25.5),

    // 3. The hop, and the way round the right.
    slab(13, 25.5, -79, 12, 6, A),
    slab(19, 25.5, -91.5, 6, 31, A),
    slab(13, 25.5, -104, 12, 6, A),
    slab(0, 25.5, -111, 14, 20),

    // 4. The canyon, and the long way round the left, with one gap to jump.
    slab(-22, 25.5, -118, 30, 6, A),
    ramp([-38, 25.5, -115], [-38, 17.5, -163], 6),
    ramp([-38, 17, -171], [-38, 8.5, -202], 6),
    slab(-22, 8.5, -199, 30, 6, A),
    slab(0, 8.5, -204, 14, 16),

    // 5. The drop, and the ramp down the right.
    slab(14.5, 8.5, -209, 15, 6, A),
    ramp([22, 8.5, -212], [22, -3, -240], 6),
    slab(14.5, -3, -243, 21, 6, A),
    slab(0, -3, -252, 14, 24),
  ],

  // Deep as well as wide, so however you come onto the island you go through.
  gates: [
    { center: [0, 31.5, -73], size: [40, 12, 14], respawn: { pos: [0, 25.5, -69], yaw: 0 } },
    { center: [0, 14.5, -204], size: [40, 12, 14], respawn: { pos: [0, 8.5, -202], yaw: 0 } },
  ],

  finish: { center: [0, -0.5, -259], size: [12, 5, 2] },
};
