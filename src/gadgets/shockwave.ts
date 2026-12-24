import { Vector3 } from 'three';
import { DT, MOVEMENT_CONFIG, PLAYER_SHAPE, SHOCKWAVE_CONFIG, USAGE_CONFIG } from '../config';
import { type Box, raycast } from '../sim/collision';
import { type MovementConfig, type PlayerState, launchPlayer } from '../sim/player';
import { handPosition } from './grapple';
import { type GadgetContext, GadgetEvent, GadgetId, type GadgetRuntime } from './types';

/** A thrown grenade: flying along its arc, then stuck where it landed until its fuse runs out. */
export interface Grenade {
  from: Vector3;
  vel: Vector3;
  /** Seconds since the throw. */
  t: number;
  pos: Vector3;
  /** The surface it's stuck to, or null in flight. */
  normal: Vector3 | null;
  /** Seconds until it goes off, once stuck. */
  fuse: number;
}

const hand = new Vector3();
const push = new Vector3();
const next = new Vector3();
const leg = new Vector3();
const DOWN = new Vector3(0, -1, 0);

/**
 * The velocity a blast at `at`, on a surface facing `normal`, gives a player at `feet` moving at `vel`, or null if it's out of
 * reach. It pushes straight away from the blast, just as hard anywhere in reach, on top of your
 * horizontal speed: underfoot sends you up, behind you sends you on, ahead of you throws you back.
 */
export function blastLaunch(at: Vector3, normal: Vector3, feet: Vector3, vel: Vector3, out: Vector3): Vector3 | null {
  const c = SHOCKWAVE_CONFIG;
  push.set(feet.x - at.x, feet.y + PLAYER_SHAPE.height / 2 - at.y, feet.z - at.z);
  if (push.length() > c.radius) return null;
  // It pushes off the surface: from a little way behind it.
  push.addScaledVector(normal, c.depth).normalize();
  out.copy(push).multiplyScalar(c.power);
  // Always enough lift to leave the ground, unless the blast is above you.
  if (push.y > -0.3) out.y = Math.max(out.y, c.minLift);
  out.x += vel.x;
  out.z += vel.z;
  const cap = Math.max(c.maxHorizontal, Math.hypot(vel.x, vel.z));
  const speed = Math.hypot(out.x, out.z);
  if (speed > cap) {
    out.x *= cap / speed;
    out.z *= cap / speed;
  }
  return out;
}

/** The throw's starting velocity: lobbed from the hand to land on whatever is under the crosshair. */
function throwVelocity(boxes: readonly Box[], aimOrigin: Vector3, aimDir: Vector3, from: Vector3): Vector3 {
  const reach = SHOCKWAVE_CONFIG.aimRange + aimOrigin.distanceTo(from);
  const hit = raycast(boxes, aimOrigin, aimDir, reach);
  const target = hit ? hit.point : aimOrigin.clone().addScaledVector(aimDir, reach);
  const t = target.sub(from).length() / SHOCKWAVE_CONFIG.throwSpeed;
  target.divideScalar(Math.max(t, 1e-3));
  // Aimed as much above it as it will drop on the way.
  target.y += 0.5 * SHOCKWAVE_CONFIG.gravity * t;
  return target;
}

/** Where a throw is after `t` seconds. */
function arc(from: Vector3, vel: Vector3, t: number, out: Vector3): Vector3 {
  out.copy(from).addScaledVector(vel, t);
  out.y -= 0.5 * SHOCKWAVE_CONFIG.gravity * t * t;
  return out;
}

/** Moves a flying grenade on by `dt`, sticking it to the first surface in the way. */
function fly(g: Grenade, boxes: readonly Box[], dt: number): void {
  arc(g.from, g.vel, g.t + dt, next);
  leg.subVectors(next, g.pos);
  const dist = leg.length();
  const hit = raycast(boxes, g.pos, leg.divideScalar(dist), dist);
  if (hit) {
    g.t += (dt * hit.distance) / dist;
    g.pos.copy(hit.point).addScaledVector(hit.normal, SHOCKWAVE_CONFIG.size);
    g.normal = hit.normal;
    g.fuse = SHOCKWAVE_CONFIG.fuse;
  } else {
    g.t += dt;
    g.pos.copy(next);
  }
}

function thrown(boxes: readonly Box[], aimOrigin: Vector3, aimDir: Vector3, player: PlayerState): Grenade {
  handPosition(player, hand);
  const vel = throwVelocity(boxes, aimOrigin, aimDir, hand);
  return { from: hand.clone(), vel, t: 0, pos: hand.clone(), normal: null, fuse: Infinity };
}

export interface ShockPreview {
  pos: Vector3;
  normal: Vector3;
  /** How it would launch you if you carry on as you are, or null if it wouldn't reach you. */
  launch: Vector3 | null;
}

/** Coarser than the sim's tick: this runs every frame. */
const PREVIEW_STEP = 1 / 30;

/** Where a throw right now would stick, and what it would do to you by the time it goes off. */
export function shockPreview(boxes: readonly Box[], aimOrigin: Vector3, aimDir: Vector3, player: PlayerState): ShockPreview | null {
  const g = thrown(boxes, aimOrigin, aimDir, player);
  while (!g.normal && g.t < SHOCKWAVE_CONFIG.maxFlight) fly(g, boxes, PREVIEW_STEP);
  if (!g.normal) return null;
  const t = g.t + g.fuse;
  const feet = player.pos.clone().addScaledVector(player.vel, t);
  // Running into a wall stops you there.
  const travel = new Vector3(player.vel.x * t, 0, player.vel.z * t);
  const far = travel.length();
  if (far > 0) {
    travel.divideScalar(far);
    const middle = player.pos.clone().setY(player.pos.y + PLAYER_SHAPE.height / 2);
    const wall = raycast(boxes, middle, travel, far + PLAYER_SHAPE.radius);
    if (wall && wall.normal.y < 0.1) feet.copy(player.pos).addScaledVector(travel, Math.max(0, wall.distance - PLAYER_SHAPE.radius)).setY(player.pos.y + player.vel.y * t);
  }
  if (!player.grounded) {
    // Falling, but not through the floor.
    feet.y -= 0.5 * MOVEMENT_CONFIG.gravity * t * t;
    const above = new Vector3(feet.x, player.pos.y + 0.5, feet.z);
    const floor = raycast(boxes, above, DOWN, 60);
    if (floor) feet.y = Math.max(feet.y, floor.point.y);
  }
  return { pos: g.pos, normal: g.normal, launch: blastLaunch(g.pos, g.normal, feet, player.vel, new Vector3()) };
}

/** For one that has landed: what it would do to you if it went off right now. */
export function shockArmed(g: Grenade, player: PlayerState): ShockPreview | null {
  return g.normal && { pos: g.pos, normal: g.normal, launch: blastLaunch(g.pos, g.normal, player.pos, player.vel, new Vector3()) };
}

/**
 * Press to throw a grenade at whatever is under the crosshair. It sticks, and half a second later its
 * shockwave throws you away from it if you're close. One out at a time; one that doesn't catch
 * you costs nothing.
 */
export class ShockwaveGadget implements GadgetRuntime {
  readonly id = GadgetId.Shockwave;
  limited = true;
  budget = USAGE_CONFIG.shockwaves;
  used = 0;
  grenade: Grenade | null = null;
  /** Where the last one went off, for the blast effect. */
  blast: Vector3 | null = null;
  /** Seconds since it did. */
  sinceBlast = Infinity;
  /** It launched the player during this tick's afterMove. */
  launchedThisTick = false;

  get active(): boolean {
    return this.grenade !== null || this.sinceBlast < 0.3;
  }

  get remaining(): number {
    return this.limited ? Math.max(0, 1 - this.used / this.budget) : 1;
  }

  get usageLabel(): string {
    return this.limited ? `x${Math.max(0, this.budget - this.used)}` : '∞';
  }

  /** A thrown grenade carries on. */
  unequip(): void {}

  movement(base: MovementConfig): MovementConfig {
    return base;
  }

  beforeMove(ctx: GadgetContext): void {
    this.launchedThisTick = false;
    this.sinceBlast += DT;
    const { input } = ctx;
    if (!input.pressed || this.grenade || this.remaining <= 0) return;
    this.grenade = thrown(ctx.boxes, input.aimOrigin, input.aimDir, ctx.player);
    ctx.emit(GadgetEvent.ShockThrown);
  }

  afterMove(ctx: GadgetContext): void {
    const g = this.grenade;
    if (!g) return;
    if (!g.normal) {
      fly(g, ctx.boxes, DT);
      // Thrown off into the sky: gone.
      if (!g.normal && g.t >= SHOCKWAVE_CONFIG.maxFlight) {
        this.grenade = null;
        ctx.emit(GadgetEvent.ShockMissed);
      }
      return;
    }
    g.fuse -= DT;
    if (g.fuse > 0) return;
    this.grenade = null;
    this.blast = g.pos;
    this.sinceBlast = 0;
    const p = ctx.player;
    // Pulling up a ledge is a fixed move: a blast can't interrupt it.
    const launch = p.mantle ? null : blastLaunch(g.pos, g.normal, p.pos, p.vel, push2);
    if (!launch) {
      ctx.emit(GadgetEvent.ShockMissed);
      return;
    }
    // Off the wall, if running on one.
    if (p.wallRun) p.lastWall = p.wallRun.normal.clone();
    p.wallRun = null;
    launchPlayer(p, launch);
    this.used++;
    this.launchedThisTick = true;
    ctx.emit(GadgetEvent.ShockLaunched);
  }

  resetTransientState(_player: PlayerState): void {
    this.grenade = null;
    this.blast = null;
    this.sinceBlast = Infinity;
    this.launchedThisTick = false;
  }
}
const push2 = new Vector3();
