import type { KitItem } from '../gadgets/types';
import { type BoxSpec, SurfaceKind } from '../sim/collision';
import { ramp, slab, wall } from './build';
import type { CourseDefinition, GateDefinition, MedalThresholds, Vec3Tuple } from './types';

// Routing levels built from Crosstown's spots. A level is a list of blocks: each is something to get
// past, a longer way round it on foot, and the island after it. The course can turn a quarter at any
// island. blockRoutes.ts has the bot's ways past each block.
//
// Each block is laid out in its own frame: the edge it takes off from is at (0, 0, 0), forward is -Z.

const A = SurfaceKind.Accent;

export type BlockKind =
  /** A wall to get up; a ramp round the side. Zip or pad. */
  | 'climb'
  /** Too far for a dash. Zip or pad. */
  | 'gap'
  /** Slide under a board (which hides the far side), then a shorter gap. Dash, zip or pad. */
  | 'hop'
  /** Long, landing far lower: a zip and one other charge. */
  | 'canyon'
  /** Out and down. Dash, zip or pad. */
  | 'drop'
  /** A gap with a wall along it: run it for free if you can, or spend as at a gap. */
  | 'wall';

export interface BlockSpec {
  kind: BlockKind;
  /** Which side the way round on foot is: -1 left, 1 right. After a turn it has to be the outside. */
  side: -1 | 1;
  /** Turn a quarter on the island after it: 1 left, -1 right. There's always a gate there. */
  turn?: -1 | 1;
  /** A gate on the island after it. */
  gate?: boolean;
  /** Metres across (not climbs), and how much higher the far side is. */
  across?: number;
  rise?: number;
}

export interface LevelSpec {
  id: string;
  name: string;
  /** Height of the starting roof. */
  startY: number;
  kit: KitItem[];
  medals: MedalThresholds;
  referenceSeconds: number;
  blocks: BlockSpec[];
}

/** Each kind's usual size: metres across, rise, and how deep the island after it is. */
const DEFAULTS: Record<BlockKind, { across: number; rise: number; island: number }> = {
  climb: { across: 0, rise: 6.5, island: 18 },
  gap: { across: 26, rise: -1, island: 18 },
  hop: { across: 19, rise: 0, island: 20 },
  canyon: { across: 75, rise: -17, island: 18 },
  drop: { across: 28, rise: -11.5, island: 18 },
  wall: { across: 24, rise: 0, island: 18 },
};

/** Half the width of an island, across the way you came. Corner islands are square, so they're wider. */
const HALF_WIDTH = 7;
const CORNER_HALF = 9;

/** Where a block sits: its take-off edge, and its heading in quarter turns to the left. */
export interface Frame {
  origin: Vec3Tuple;
  heading: number;
}

export interface PlacedBlock extends Required<Omit<BlockSpec, 'turn' | 'gate'>> {
  frame: Frame;
  /** Half the width of the island it takes off from. */
  half: number;
  /** The island after it is this deep. */
  island: number;
  turn: -1 | 0 | 1;
}

export function toWorld({ origin, heading }: Frame, [x, y, z]: Vec3Tuple): Vec3Tuple {
  const c = [1, 0, -1, 0][heading & 3];
  const s = [0, 1, 0, -1][heading & 3];
  return [origin[0] + x * c + z * s, origin[1] + y, origin[2] - x * s + z * c];
}

/** How far back along the block a point is: 0 at its take-off edge, less past it. */
export function toLocalZ({ origin, heading }: Frame, p: { x: number; z: number }): number {
  const c = [1, 0, -1, 0][heading & 3];
  const s = [0, 1, 0, -1][heading & 3];
  return (p.x - origin[0]) * s + (p.z - origin[2]) * c;
}

/** A size's X and Z swap on a quarter turn. */
function turnSize([x, y, z]: Vec3Tuple, heading: number): Vec3Tuple {
  return heading & 1 ? [z, y, x] : [x, y, z];
}

function place(frame: Frame, piece: BoxSpec): BoxSpec {
  const center = toWorld(frame, piece.center as Vec3Tuple);
  // Flat pieces stay square to the world, so they count as roofs and get buildings.
  if (!piece.rotation) return { ...piece, center, size: turnSize(piece.size as Vec3Tuple, frame.heading) };
  const [yaw, pitch, roll] = piece.rotation;
  return { ...piece, center, rotation: [yaw + frame.heading * 90, pitch, roll] };
}

/** An upright wall with no tilt, so `place` can turn it. */
function upright(x: number, z: number, width: number, depth: number, bottom: number, top: number): BoxSpec {
  const { center, size, kind } = wall(x, z, width, depth, bottom, top);
  return { center, size, kind };
}

/** How far out the way round runs, and where its ends join the islands (from their near edges). */
export const LANE = { gap: { out: 22, join: 6 }, wall: { out: 22, join: 6 }, hop: { out: 19, join: 3 }, drop: { out: 22, join: 3 }, canyon: { out: 38, join: 3 } };

/** The block's own pieces and the island after it, in its frame. */
function blockPieces(b: PlacedBlock): BoxSpec[] {
  const { side: s, across, rise, half } = b;
  const landingHalf = b.turn ? CORNER_HALF : HALF_WIDTH;
  const island = slab(0, rise, -across - b.island / 2, landingHalf * 2, b.island, SurfaceKind.Platform, b.kind === 'climb' ? rise + 1.5 : 1);
  /** A walkway from an island's side out to `to`. */
  const link = (from: number, to: number, y: number, z: number) => slab((s * (from + to)) / 2, y, z, to - from, 6, A);

  if (b.kind === 'climb') {
    const out = half + 14;
    return [
      ramp([s * half, 0, 14], [s * out, rise, 14], 6),
      slab(s * (out + 3), rise, 5.5, 6, 23, A),
      link(landingHalf, out, rise, -3),
      island,
    ];
  }

  const { out, join } = LANE[b.kind];
  const far = -across - join;
  const pieces = [island, link(half, out - 3, 0, join)];
  if (b.kind === 'canyon') {
    // Two ramps with a gap between to jump.
    const drop = rise + 0.5;
    const near = -across * 0.56;
    pieces.push(
      slab(s * out, 0, join, 6, 6, A),
      ramp([s * out, 0, join - 3], [s * out, drop / 2, near], 6),
      ramp([s * out, drop / 2 - 0.5, near - 8], [s * out, rise, far + 3], 6),
      slab(s * out, rise, far, 6, 6, A),
    );
  } else if (Math.abs(rise) > 1.5) {
    pieces.push(slab(s * out, 0, join, 6, 6, A), ramp([s * out, 0, join - 3], [s * out, rise, far + 3], 6), slab(s * out, rise, far, 6, 6, A));
  } else {
    pieces.push(slab(s * out, rise / 2, (join + far) / 2, 6, join - far + 6, A));
  }
  pieces.push(link(landingHalf, out - 3, rise, far));

  if (b.kind === 'hop') {
    pieces.push(
      upright(-3.5, 5, 3, 1, 0, 7),
      upright(3.5, 5, 3, 1, 0, 7),
      { center: [0, 4.15, 5], size: [4, 5.7, 1], kind: SurfaceKind.Wall },
    );
  }
  if (b.kind === 'wall') pieces.push({ center: [-s * 4.5, 4, -across / 2 + 1], size: [1, 12, across - 6], kind: SurfaceKind.Wall });
  return pieces;
}

const START_DEPTH = 32;
const FINISH_DEPTH = 24;

/** Where each block of a level goes. */
export function placeBlocks(level: Pick<LevelSpec, 'startY' | 'blocks'>): PlacedBlock[] {
  let frame: Frame = { origin: [0, level.startY, 0], heading: 0 };
  let half = HALF_WIDTH;
  return level.blocks.map((spec, i) => {
    const d = DEFAULTS[spec.kind];
    const last = i === level.blocks.length - 1;
    const turn = spec.turn ?? 0;
    const b: PlacedBlock = {
      kind: spec.kind,
      side: spec.side,
      across: spec.across ?? d.across,
      rise: spec.rise ?? d.rise,
      island: last ? FINISH_DEPTH : turn ? CORNER_HALF * 2 : d.island,
      frame,
      half,
      turn,
    };
    const next: Vec3Tuple = turn ? [-turn * CORNER_HALF, b.rise, -b.across - b.island / 2] : [0, b.rise, -b.across - b.island];
    frame = { origin: toWorld(frame, next), heading: (frame.heading + turn + 4) & 3 };
    half = turn ? CORNER_HALF : HALF_WIDTH;
    return b;
  });
}

export function buildLevel(level: LevelSpec): CourseDefinition {
  const blocks = placeBlocks(level);
  const y = level.startY;
  const pieces: BoxSpec[] = [slab(0, y, START_DEPTH / 2, HALF_WIDTH * 2, START_DEPTH)];
  const gates: GateDefinition[] = [];
  blocks.forEach((b, i) => {
    pieces.push(...blockPieces(b).map((p) => place(b.frame, p)));
    if (!level.blocks[i].gate && !b.turn) return;
    const middle = -b.across - b.island / 2;
    gates.push({
      // Deep as well as wide, so however you come onto the island you go through.
      center: toWorld(b.frame, [0, b.rise + 6, middle]),
      size: turnSize([40, 12, 14], b.frame.heading),
      respawn: {
        // Toward the back of the island, the way you face: room to run up.
        pos: toWorld(b.frame, b.turn ? [b.turn * 6, b.rise, middle] : [0, b.rise, middle + 4]),
        yaw: ((b.frame.heading + b.turn) * Math.PI) / 2,
      },
    });
  });
  const end = blocks[blocks.length - 1];
  return {
    id: level.id,
    name: level.name,
    environmentTheme: 'day',
    start: { pos: [0, y, START_DEPTH - 4], yaw: 0 },
    medalThresholds: level.medals,
    kit: level.kit,
    referenceTargetDurationSeconds: level.referenceSeconds,
    pieces,
    gates,
    finish: {
      center: toWorld(end.frame, [0, end.rise + 2.5, -end.across - FINISH_DEPTH + 5]),
      size: turnSize([12, 5, 2], end.frame.heading),
    },
  };
}
