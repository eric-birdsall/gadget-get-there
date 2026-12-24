import { Quaternion, Vector3 } from 'three';
import { PLAYER_SHAPE } from '../config';
import type { CourseDefinition } from '../course/types';
import { type Box, type Contact, SurfaceKind, capsuleBoxContact, raycast } from '../sim/collision';

/** Where a practice restart puts you: feet position, and the way you face (radians, 0 faces -Z). */
export interface PracticeSpot {
  pos: Vector3;
  yaw: number;
}

/** Keeps a spot this far in from a surface's edge, so you don't start by slipping off, m. */
const EDGE = 0.8;
/** Overlap with another piece that still counts as clear: a ramp's end sits slightly inside its neighbour, m. */
const TOUCH = 0.15;

/** Pieces you can stand on, so can practise from. */
export function isStandable(b: Box): boolean {
  return b.kind === SurfaceKind.Platform || b.kind === SurfaceKind.Accent || b.kind === SurfaceKind.Ramp;
}

/** Half a piece's extent seen from above, along X and Z. */
export function footprint(b: Box): { x: number; z: number } {
  const out = { x: 0, z: 0 };
  const axis = new Vector3();
  for (const i of [0, 1, 2]) {
    axis.set(0, 0, 0).setComponent(i, 1).applyQuaternion(b.rot);
    out.x += Math.abs(axis.x) * b.half.getComponent(i);
    out.z += Math.abs(axis.z) * b.half.getComponent(i);
  }
  return out;
}

const DOWN = new Vector3(0, -1, 0);
const local = new Vector3();
const flat = new Quaternion();

/** The point on `piece`'s top nearest to (x, z), in from its edges; its centre's top if there's none there. */
function onTop(piece: Box, x: number, z: number): Vector3 {
  // Clamp along the piece's own sides, seen from above.
  local.set(x - piece.center.x, 0, z - piece.center.z).applyQuaternion(flat.copy(piece.invRot));
  for (const axis of ['x', 'z'] as const) {
    const room = Math.max(0, piece.half[axis] - EDGE);
    local[axis] = Math.min(room, Math.max(-room, local[axis]));
  }
  local.y = piece.half.y;
  local.applyQuaternion(piece.rot).add(piece.center);
  const above = piece.center.y + piece.bound + 1;
  const hit = raycast([piece], new Vector3(local.x, above, local.z), DOWN, piece.bound * 2 + 2);
  return hit ? hit.point : local.clone();
}

const low = new Vector3();
const high = new Vector3();
const contact: Contact = { normal: new Vector3(), depth: 0, onFace: false, point: new Vector3() };

/** Whether there's room to stand at `feet` on `on`, clear of every other piece (walls, slabs overhead). */
function isClear(pieces: readonly Box[], on: Box, feet: Vector3): boolean {
  const r = PLAYER_SHAPE.radius;
  low.set(feet.x, feet.y + r, feet.z);
  high.set(feet.x, feet.y + PLAYER_SHAPE.height - r, feet.z);
  return pieces.every((b) => {
    if (b === on) return true;
    const c = capsuleBoxContact(low, high, r, b, contact);
    return !c || c.depth <= TOUCH;
  });
}

/** Standing room on `piece` at (x, z), or as near to it as there is. */
export function standingSpot(pieces: readonly Box[], piece: Box, x: number, z: number): Vector3 {
  const wanted = onTop(piece, x, z);
  if (isClear(pieces, piece, wanted)) return wanted;
  for (let d = 0.5; d <= piece.bound; d += 0.5) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const p = onTop(piece, x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (isClear(pieces, piece, p)) return p;
    }
  }
  return wanted;
}

/** The leg of the course nearest `pos`: 0 runs from the start to the first gate, and so on to the finish. */
export function legAt(course: CourseDefinition, pos: Vector3): number {
  const stops = [course.start.pos, ...course.gates.map((g) => g.center), course.finish.center];
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i + 1 < stops.length; i++) {
    const [ax, , az] = stops[i];
    const dx = stops[i + 1][0] - ax;
    const dz = stops[i + 1][2] - az;
    const t = Math.min(1, Math.max(0, ((pos.x - ax) * dx + (pos.z - az) * dz) / (dx * dx + dz * dz)));
    const dist = Math.hypot(pos.x - ax - dx * t, pos.z - az - dz * t);
    // A tie is a gate itself: that's the start of the leg after it.
    if (dist <= bestDist + 1e-6) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

/** Facing the way the course runs at `pos`. */
export function courseYaw(course: CourseDefinition, pos: Vector3): number {
  const stops = [course.start.pos, ...course.gates.map((g) => g.center), course.finish.center];
  const leg = legAt(course, pos);
  return Math.atan2(-(stops[leg + 1][0] - stops[leg][0]), -(stops[leg + 1][2] - stops[leg][2]));
}
