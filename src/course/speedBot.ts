import { Vector3 } from 'three';
import { DT, MOVEMENT_CONFIG } from '../config';
import { AttemptState, RunSession, SessionEvent, type SessionInput, idleInput } from '../game/session';
import { handPosition } from '../gadgets/grapple';
import { GadgetId } from '../gadgets/types';
import { Stance } from '../sim/player';
import { options, toWorldRoute } from './blockRoutes';
import { type Frame, type PlacedBlock, toWorld } from './blocks';
import { runRoute } from './routeBot';
import type { CourseDefinition, Vec3Tuple } from './types';

// A bot that carries its speed, for judging levels at the pace a good player runs them. It slides
// wherever it's going faster than it can run, and jumps gaps for free when it's fast enough.
//
// It searches rather than following a script: at each block it tries every way past at many
// timings, from each of the best few ways it has of getting there. Used by tests, never by the game.

const { Grapple, Dash, LaunchPad } = GadgetId;
type Charge = 'zip' | 'dash' | 'pad';
const GADGET: Record<Charge, GadgetId> = { zip: Grapple, dash: Dash, pad: LaunchPad };

type Act =
  /** Hook `hook` once past `at`; let go past `letGo`, or above `letGoY`. */
  | { kind: 'zip'; at: number; hook: Vec3Tuple; letGo: number; letGoY?: number }
  | { kind: 'dash'; at: number }
  /** Throw a pad at z `spot` once past `at`. */
  | { kind: 'pad'; at: number; spot: number };

/** One way past a block, in the block's frame (take-off edge at z 0, forward -Z). */
interface Move {
  how: string;
  acts: Act[];
  /** Points to steer through on the way; then straight on. */
  via: { x: number; z: number }[];
  /** Slide even at running speed, for the burst at the end of a long slide. */
  burst: boolean;
  /** Slide or crouch between these, whatever the speed: under a board. */
  low?: [number, number];
  /** Kick off the wall being run along once past here. */
  kick?: number;
}

export interface SpeedRun {
  seconds: number;
  /** How each block was passed, e.g. "1climb:pad 2gap:zip 3hop:jump". */
  name: string;
  /** Only where charges went. */
  spending: string;
  charges: number;
  /** Time and horizontal speed on reaching each island. */
  marks: { at: number; speed: number }[];
  /** What to do again, to replay it. */
  moves: (Move | null)[];
}

interface Node extends SpeedRun {
  session: RunSession;
}

function copy<T>(v: T): T {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Vector3) return v.clone() as T;
  if (Array.isArray(v)) return v.map(copy) as T;
  const out = Object.create(Object.getPrototypeOf(v));
  for (const k of Object.keys(v)) out[k] = copy((v as Record<string, unknown>)[k]);
  return out;
}

const SHARED = new Set(['course', 'pieces', 'boxes', 'movement', 'startPos', 'loadout', 'charges']);
const noRecorder = { sample() {}, reset() {}, finish: () => null };

/** A run to carry on from here, leaving the original be. It shares the level and doesn't record a ghost. */
function fork(session: RunSession): RunSession {
  const out = Object.create(RunSession.prototype);
  for (const [k, v] of Object.entries(session)) {
    if (k === 'recorder') out[k] = noRecorder;
    else if (k === 'emit') out[k] = (e: unknown) => out.events.push(e);
    else out[k] = SHARED.has(k) ? v : copy(v);
  }
  return out;
}

function toLocal(f: Frame, p: Vector3): [number, number] {
  const c = [1, 0, -1, 0][f.heading & 3];
  const s = [0, 1, 0, -1][f.heading & 3];
  const dx = p.x - f.origin[0];
  const dz = p.z - f.origin[2];
  return [dx * c - dz * s, dx * s + dz * c];
}

/** How far onto the island after a block it counts as past it. */
const ONTO = 2;
const past = (s: RunSession, b: PlacedBlock) => toLocal(b.frame, s.player.pos)[1] < -b.across - ONTO && s.player.pos.y > b.frame.origin[1] + b.rise - 0.5;

const hand = new Vector3();

/** Plays one move from where `session` is. True if it got past the block (or finished). */
function play(session: RunSession, b: PlacedBlock, move: Move, last: boolean): boolean {
  const p = session.player;
  let act = 0;
  let via = 0;
  let zipping: Extract<Act, { kind: 'zip' }> | null = null;
  let padDue = false;
  let kicked = false;
  const yawOnward = (b.frame.heading * Math.PI) / 2;
  const path = [...move.via, { x: 0, z: -b.across - 9 }, { x: 0, z: -b.across - 200 }];
  for (let t = 0; t < 9; t += DT) {
    if (session.state === AttemptState.Finished) return true;
    if (!last && past(session, b)) return true;
    const [x, z] = toLocal(b.frame, p.pos);
    if (p.pos.y < b.frame.origin[1] + Math.min(b.rise, 0) - 12) return false;
    while (via < path.length - 1 && z < path[via].z + 0.5) via++;
    // Steer in the block's frame, then turn that to a world yaw.
    let wx = path[via].x - x;
    let wz = path[via].z - z;
    const d = Math.hypot(wx, wz) || 1;
    wx /= d;
    wz /= d;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const [vx, vz] = toLocal({ origin: [0, 0, 0], heading: b.frame.heading }, p.vel);
    const straight = speed > 1 ? (vx * wx + vz * wz) / speed : 1;
    // In the air, push against sideways drift rather than just at the target.
    if (!p.grounded && straight < 0.995 && straight > 0) {
      wx = wx * speed - vx;
      wz = wz * speed - vz;
    }
    const input: SessionInput = idleInput(yawOnward + Math.atan2(-wx, -wz));
    input.forward = 1;

    const sliding = p.stance === Stance.Slide;
    const fast = move.burst ? speed > (sliding ? 11 : 12.6) : speed > (sliding ? MOVEMENT_CONFIG.groundSpeed : 13.5);
    if (p.grounded && fast && straight > 0.97) input.crouch = true;
    if (move.low && z < move.low[0] && z > move.low[1]) input.crouch = true;

    const next = move.acts[act];
    const use = (c: Charge, pressed: boolean) => {
      const i = session.loadout.indexOf(GADGET[c]);
      input.use[i] = true;
      if (pressed) input.usePressed[i] = true;
      return session.gadgets[i];
    };
    const aim = (at: Vec3Tuple) => {
      handPosition(p, hand);
      input.aimOrigin = hand.clone();
      input.aimDir = new Vector3(...toWorld(b.frame, at)).sub(hand).normalize();
    };
    let fired: { hit: () => boolean } | null = null;
    if (zipping) {
      const g = session.gadgets[session.loadout.indexOf(Grapple)];
      if (!g.active) zipping = null;
      else if (z > zipping.letGo && p.pos.y - b.frame.origin[1] < (zipping.letGoY ?? Infinity)) use('zip', false);
    } else if (next && z < next.at && !p.mantle) {
      act++;
      const g = use(next.kind, true);
      if (next.kind === 'zip') {
        aim(next.hook);
        zipping = next;
        fired = { hit: () => g.active };
      } else if (next.kind === 'dash') {
        const used = g.used;
        fired = { hit: () => g.used > used };
      } else {
        aim([0, 0, next.spot]);
        input.yaw = yawOnward;
        padDue = true;
        fired = { hit: () => (g as unknown as { pad: unknown }).pad !== null };
      }
    }
    // Jump at the edge, unless a pad is about to do it; in the air, hold jump to grab a ledge.
    if (p.grounded) input.jump = !p.jumpHeld && !padDue && !zipping && b.kind !== 'climb' && z < 0.35 + speed * DT * 3 && z > -0.5;
    else if (move.kick !== undefined) {
      input.jump = !kicked ? z < move.kick && !p.jumpHeld : z < -b.across + 3;
      if (z < move.kick) kicked = true;
    } else input.jump = p.jumpHeld || (!zipping && p.airTime > 0.15 && z < 3);

    const ev = session.step(input);
    if (fired && !fired.hit()) return false;
    if (padDue && ev.some((e) => e === 'pad-launched')) padDue = false;
    if (ev.includes(SessionEvent.Fell) || ev.includes(SessionEvent.GateMissed)) return false;
  }
  return false;
}

/** Every move worth trying at a block, by the charges it takes. */
function movesFor(b: PlacedBlock): { cost: Record<Charge, number>; move: Move }[] {
  const { across: g, rise: y, kind, side: s } = b;
  const out: { cost: Record<Charge, number>; move: Move }[] = [];
  // Under the board, or round either end of it on a corner island.
  const lines: Pick<Move, 'via' | 'low'>[] =
    kind === 'hop' ? [{ via: [{ x: 0, z: 7 }, { x: 0, z: 0 }], low: [8, 3.6] }, ...(b.half > 7 ? [-1, 1].map((e) => ({ via: [{ x: e * 6.6, z: 5 }, { x: e * 4, z: 0 }] })) : [])] : [{ via: [{ x: 0, z: 0 }] }];
  const add = (how: string, acts: Act[], extra: Partial<Move> = {}) => {
    const cost = { zip: 0, dash: 0, pad: 0 };
    for (const a of acts) cost[a.kind]++;
    for (const line of lines) for (const burst of [false, true]) out.push({ cost, move: { how, acts, burst, ...line, ...extra } });
  };
  const zips = (ats: number[], letGo: number[]): Act[] =>
    ats.flatMap((at) => [3, 7, 12].flatMap((d) => letGo.map((l): Act => ({ kind: 'zip', at, hook: [0, y, -g - d], letGo: -g + l }))));

  if (kind === 'climb') {
    for (const at of [24, 18, 13, 9]) for (const up of [3.5, 2, 0.5]) add('zip', [{ kind: 'zip', at, hook: [0, y - 0.3, 0], letGo: 0.9, letGoY: y - up }]);
    for (const spot of [3.5, 5.5, 7.5, 9.5, 12]) add('pad', [{ kind: 'pad', at: spot + 9, spot }]);
    return out;
  }
  const pads = (kind === 'hop' ? [0.8, 2] : [1.2, 5]).map((spot): Act => ({ kind: 'pad', at: spot + (kind === 'hop' ? 2 : 9), spot }));
  add('jump', []);
  for (const at of [3, -2, -7, -13]) add('dash', [{ kind: 'dash', at }]);
  for (const p of pads) add('pad', [p]);
  if (kind === 'canyon') {
    const far = zips([-33, -37, -42, -47, -52], [8, 2]);
    for (const z of far) {
      add('zip', [z]);
      for (const at of [3, -3, -14, -26]) add('dash+zip', [{ kind: 'dash', at }, z]);
      for (const p of pads) add('pad+zip', [p, z]);
    }
    for (const p of pads) for (const at of [-10, -22, -34]) add('pad+dash', [p, { kind: 'dash', at }]);
  } else {
    for (const z of zips(kind === 'drop' ? [3, -4, -9, -14] : [8, 2, -4, -9], [8, 2])) add('zip', [z]);
  }
  if (kind === 'wall') {
    const w = -s * 3.3;
    for (const kick of [-g + 9, -g + 6, -g + 3]) add('wall', [], { via: [{ x: w, z: 1 }, { x: w * 1.06, z: -g + 4 }], kick });
  }
  return out;
}

/** What a m/s in hand is worth when comparing two ways of getting somewhere, s. */
const SPEED_WORTH = [0, 0.09];

/** This far behind another way that has at least as many charges left, it's not worth carrying on, s. */
const HOPELESS = 3;

export interface SearchOptions {
  /** Different ways of getting to each island to carry on from, for each set of charges spent. Under 5 misses good routes; 12 finds the same best ones. */
  keep?: number;
}

/** The fastest run found for each way of spending the charges, fastest first. */
export function searchLevel(course: CourseDefinition, blocks: PlacedBlock[], { keep = 5 }: SearchOptions = {}): SpeedRun[] {
  const left = (n: Node, c: Charge) => {
    const g = n.session.gadgets[n.session.loadout.indexOf(GADGET[c])];
    return g ? g.budget - g.used : 0;
  };
  let nodes: Node[] = [{ session: fork(new RunSession(course)), seconds: 0, name: '', spending: '', charges: 0, marks: [], moves: [] }];
  blocks.forEach((b, i) => {
    const last = i === blocks.length - 1;
    const moves = movesFor(b);
    const end = toWorld(b.frame, [0, 0, -b.across - b.island + 1]);
    const foot = [...toWorldRoute(b, options(b).foot.route), { x: end[0], z: end[2] }];
    const found: Node[] = [];
    for (const from of nodes) {
      const done = (session: RunSession, how: string, move: Move | null, spent: number) => {
        const p = session.player;
        found.push({
          session,
          seconds: session.elapsed,
          name: `${from.name} ${i + 1}${b.kind}:${how}`.trim(),
          spending: spent ? `${from.spending} ${i + 1}${b.kind}:${how}`.trim() : from.spending,
          charges: from.charges + spent,
          marks: [...from.marks, { at: session.elapsed, speed: Math.hypot(p.vel.x, p.vel.z) }],
          moves: [...from.moves, move],
        });
      };
      for (const { cost, move } of moves) {
        if (cost.zip > left(from, 'zip') || cost.dash > left(from, 'dash') || cost.pad > left(from, 'pad')) continue;
        const session = fork(from.session);
        if (play(session, b, move, last)) done(session, move.how, move, move.acts.length);
      }
      const session = fork(from.session);
      const run = runRoute(session, foot, 20, 0, last ? undefined : () => past(session, b));
      if (!run.falls && (last ? run.finished : past(session, b))) done(session, 'foot', null, 0);
    }
    nodes = last ? found : prune(found, keep, (n) => [left(n, 'zip'), left(n, 'dash'), left(n, 'pad')]);
  });
  const best = new Map<string, SpeedRun>();
  for (const { session: _, ...run } of nodes.sort((a, b) => a.seconds - b.seconds)) if (!best.has(run.spending)) best.set(run.spending, run);
  return [...best.values()];
}

/** For each set of charges left, the `keep` best ways of spending them, each at its quickest and at its fastest-moving. */
function prune(all: Node[], keep: number, charges: (n: Node) => number[]): Node[] {
  const out = new Set<Node>();
  const left = (n: Node) => charges(n).join();
  // The quickest there with each set of charges left.
  const quickest = new Map<string, { seconds: number; has: number[] }>();
  for (const n of all) {
    if (n.seconds < (quickest.get(left(n))?.seconds ?? Infinity)) quickest.set(left(n), { seconds: n.seconds, has: charges(n) });
  }
  const nodes = all.filter((n) => {
    const has = charges(n);
    return ![...quickest.values()].some((q) => q.seconds < n.seconds - HOPELESS && q.has.every((c, i) => c >= has[i]));
  });
  for (const worth of SPEED_WORTH) {
    const score = (n: Node) => n.seconds - worth * n.marks[n.marks.length - 1].speed;
    const seen = new Map<string, Set<string>>();
    for (const n of [...nodes].sort((a, b) => score(a) - score(b))) {
      const names = seen.get(left(n)) ?? new Set();
      seen.set(left(n), names);
      if (names.has(n.spending) || names.size >= keep) continue;
      names.add(n.spending);
      out.add(n);
    }
  }
  return [...out];
}

/** Plays a found run again from the start on a fresh session, as proof. Null if it doesn't finish. */
export function replay(course: CourseDefinition, blocks: PlacedBlock[], run: SpeedRun): RunSession | null {
  const session = new RunSession(course);
  for (const [i, b] of blocks.entries()) {
    const last = i === blocks.length - 1;
    const move = run.moves[i];
    if (move) {
      if (!play(session, b, move, last)) return null;
      continue;
    }
    const end = toWorld(b.frame, [0, 0, -b.across - b.island + 1]);
    runRoute(session, [...toWorldRoute(b, options(b).foot.route), { x: end[0], z: end[2] }], 20, 0, last ? undefined : () => past(session, b));
  }
  return session.state === AttemptState.Finished ? session : null;
}
