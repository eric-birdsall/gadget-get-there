import { Vector3 } from 'three';
import { DT, SHOCKWAVE_CONFIG } from '../config';
import { type Frame, toLocalZ } from './blocks';
import { handPosition } from '../gadgets/grapple';
import { ShockwaveGadget } from '../gadgets/shockwave';
import { GadgetId } from '../gadgets/types';
import { type AnyEvent, AttemptState, type RunSession, type SessionInput, SessionEvent, idleInput } from '../game/session';
import { raycast } from '../sim/collision';

// A scripted player for proving a course can be finished: it runs between waypoints, jumps at
// edges, and fires its gadget where the route says. Used by tests, never by the game.

export interface Waypoint {
  x: number;
  z: number;
  /** Brake toward this speed while heading here, m/s. */
  maxSpeed?: number;
  /** Don't auto-jump while heading here (e.g. on a pad or a rope). */
  noJump?: boolean;
  /** Jump as soon as this waypoint becomes the target. */
  jump?: boolean;
  /** Press jump on becoming the target even in the air (a wall jump off the wall being run). */
  kick?: boolean;
  /**
   * On becoming the target: hook this point and hold until `releaseZ` is passed (or, climbing, `releaseY`).
   * On a course that turns, `releaseZ` is in the frame of `from`.
   */
  grapple?: { at: [number, number, number]; releaseZ: number; releaseY?: number; from?: Frame };
  /** Throw a grenade at this point ahead of time, so that it goes off on reaching this waypoint. */
  bomb?: [number, number, number];
  /** On becoming the target: throw a pad at this point. */
  pad?: [number, number, number];
  /** From here on, press and hold this gadget's slot key (slot 1's until a route says otherwise). */
  select?: GadgetId;
  /** Press the gadget's key once on becoming the target (e.g. to dash). */
  press?: boolean;
  /** Hold the gadget's key (jetpack thrust) while heading here. */
  hold?: boolean;
  /** Hold slide/crouch while heading here. */
  crouch?: boolean;
  /** Keep jump held in the air while heading here, to mantle a ledge; on the ground, jump at a wall ahead. */
  holdJump?: boolean;
}

export interface BotRun {
  finished: boolean;
  seconds: number;
  falls: number;
  /** Where it was when the run ended or gave up, for debugging. */
  last: Vector3;
  /** The waypoint it was heading for. */
  waypoint: number;
  events: AnyEvent[];
}

const down = new Vector3(0, -1, 0);
const probe = new Vector3();
const ahead = new Vector3();
const hand = new Vector3();

/** Drives `session` along `route` until it finishes, `until` says stop, `maxSeconds` pass, or it falls more than `maxFalls` times. */
export function runRoute(session: RunSession, route: Waypoint[], maxSeconds = 120, maxFalls = 6, until?: () => boolean): BotRun {
  const p = session.player;
  let target = 0;
  let falls = 0;
  let holding: { releaseZ: number; releaseY: number; from?: Frame; slot: number } | null = null;
  /** The slot whose key the route is using. */
  let slot = 0;
  const use = (input: SessionInput, i: number, pressed: boolean) => {
    input.use[i] = true;
    if (pressed) input.usePressed[i] = true;
  };
  let entered = -1;
  /** The last waypoint whose grenade has been thrown. */
  let bombed = -1;
  const events: AnyEvent[] = [];
  const before = new Vector3();
  let fellAt: Vector3 | null = null;

  for (let t = 0; t < maxSeconds && session.state !== AttemptState.Finished && !until?.(); t += DT) {
    const wp = route[Math.min(target, route.length - 1)];
    const input: SessionInput = idleInput();
    // On a rope, steer for where the swing is going, not the waypoint that fired it.
    const aim = holding ? route[Math.min(target + 1, route.length - 1)] : wp;
    const dx = aim.x - p.pos.x;
    const dz = aim.z - p.pos.z;
    input.yaw = Math.atan2(-dx, -dz);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    // A grenade for a waypoint ahead: throw once the way there takes as long as it does to go off,
    // then ease off if early, to arrive as it does.
    let limit = wp.maxSpeed;
    const next = route.findIndex((w, i) => i >= target && w.bomb);
    const grenade = session.find(ShockwaveGadget)?.grenade;
    if (next >= 0 && (next > bombed || grenade)) {
      let way = Math.hypot(dx, dz);
      for (let i = route.indexOf(aim); i < next; i++) way += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
      handPosition(p, hand);
      const throwAt = new Vector3(...route[next].bomb!).sub(hand);
      const dist = throwAt.length();
      throwAt.divideScalar(dist);
      const flight = dist / SHOCKWAVE_CONFIG.throwSpeed;
      if (next > bombed) {
        const clear = (raycast(session.boxes, hand, throwAt, dist + 2)?.distance ?? 0) > dist - 0.5;
        if (clear && way / Math.max(speed, 10) <= SHOCKWAVE_CONFIG.fuse + flight) {
          input.aimOrigin = hand.clone();
          input.aimDir = throwAt;
          use(input, session.loadout.indexOf(GadgetId.Shockwave), true);
          bombed = next;
        }
      } else if (grenade) {
        const left = grenade.normal ? grenade.fuse : SHOCKWAVE_CONFIG.fuse + flight;
        limit = Math.min(limit ?? Infinity, way / Math.max(left, 0.05));
      }
    }
    // Over the speed limit: brake on the ground, stop steering forward in the air.
    input.forward = 1;
    if (limit !== undefined && speed > limit + 0.5) {
      if (!p.grounded) input.forward = 0;
      else {
        // Brake and steer at once: pull back against the travel, plus toward the target.
        const d = Math.hypot(dx, dz) || 1;
        const wx = dx / d - (1.5 * p.vel.x) / speed;
        const wz = dz / d - (1.5 * p.vel.z) / speed;
        input.yaw = Math.atan2(-wx, -wz);
      }
    }

    // Fresh target: fire whatever it asks for.
    if (entered !== target) {
      entered = target;
      if (wp.select) slot = Math.max(0, session.loadout.indexOf(wp.select));
      if (wp.jump && p.grounded) input.jump = true;
      if (wp.kick) input.jump = true;
      if (wp.press) use(input, slot, true);
      if (wp.grapple || wp.pad) {
        const aimAt = new Vector3(...(wp.grapple ? wp.grapple.at : wp.pad!));
        handPosition(p, hand);
        input.aimOrigin = hand.clone();
        input.aimDir = aimAt.clone().sub(hand).normalize();
        use(input, slot, true);
        if (wp.grapple) holding = { releaseZ: wp.grapple.releaseZ, releaseY: wp.grapple.releaseY ?? Infinity, from: wp.grapple.from, slot };
      }
    }
    if (holding) {
      if ((holding.from ? toLocalZ(holding.from, p.pos) : p.pos.z) > holding.releaseZ && p.pos.y < holding.releaseY) use(input, holding.slot, false);
      else {
        // Let go: on to the next waypoint.
        holding = null;
        target = Math.min(target + 1, route.length - 1);
      }
    }
    if (wp.hold) use(input, slot, false);
    if (wp.crouch) input.crouch = true;
    if (wp.holdJump && !p.grounded) input.jump = true;
    // Climbing: a ledge right ahead, on the ground. Pulse jump (it fires on the press), then hold.
    if (wp.holdJump && p.grounded && speed > 1) {
      probe.set(p.pos.x, p.pos.y + 0.5, p.pos.z);
      ahead.set(p.vel.x / speed, 0, p.vel.z / speed);
      if (raycast(session.boxes, probe, ahead, 1.6)) input.jump = !p.jumpHeld;
    }

    // Jump at the edge of whatever we're running on.
    if (!wp.noJump && !holding && p.grounded && speed > 1) {
      const ahead = 0.5 + speed * 0.07;
      probe.set(p.pos.x + (p.vel.x / speed) * ahead, p.pos.y + 1, p.pos.z + (p.vel.z / speed) * ahead);
      if (!raycast(session.boxes, probe, down, 3.5)) input.jump = true;
    }

    before.copy(p.pos);
    const ev = session.step(input);
    events.push(...ev);
    if (ev.includes(SessionEvent.Fell)) {
      falls++;
      fellAt ??= before.clone();
      holding = null;
      // Back to the nearest waypoint at or before where we respawned.
      target = nearestWaypoint(route, p.pos);
      entered = -1;
      bombed = -1;
      if (falls > maxFalls) break;
      continue;
    }
    // Stay on a grapple waypoint until the rope is let go, and on a grenade's until it goes off.
    const waiting = wp.bomb && session.find(ShockwaveGadget)?.grenade;
    if (!holding && !waiting && Math.hypot(dx, dz) < 2.5) target = Math.min(target + 1, route.length - 1);
  }
  return {
    finished: session.state === AttemptState.Finished,
    seconds: session.result?.seconds ?? session.elapsed,
    falls,
    last: fellAt ?? p.pos.clone(),
    waypoint: target,
    events,
  };
}

function nearestWaypoint(route: Waypoint[], pos: Vector3): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(route[i].x - pos.x, route[i].z - pos.z);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
