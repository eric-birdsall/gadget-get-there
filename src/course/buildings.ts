import { type Box, SurfaceKind, makeBox } from '../sim/collision';

/** Street level, far below every course's fall line, m. */
export const GROUND_Y = -160;

/** A building's walls stand this far in from its rooftop's edge, m. */
const INSET = 0.1;

/**
 * The building under each rooftop of the course (flat platforms and stepping stones), down to the
 * street. The same boxes are drawn and collided with, so what you see is what you hit.
 */
export function rooftopBuildings(pieces: readonly Box[]): Box[] {
  const out: Box[] = [];
  for (const b of pieces) {
    if (b.kind !== SurfaceKind.Platform && b.kind !== SurfaceKind.Accent) continue;
    // Flat, level slabs only (not ramps or tilted pieces).
    if (Math.abs(b.rot.w) < 0.9999 || b.half.y > 6) continue;
    const top = b.center.y - b.half.y;
    out.push(
      makeBox({
        center: [b.center.x, (top + GROUND_Y) / 2, b.center.z],
        size: [(b.half.x - INSET) * 2, top - GROUND_Y, (b.half.z - INSET) * 2],
        kind: SurfaceKind.Wall,
      }),
    );
  }
  return out;
}
