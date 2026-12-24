import { Vector3 } from 'three';
import { CAMERA_CONFIG, DT, MOVEMENT_CONFIG, PLAYER_SHAPE, WORLD_CONFIG } from '../config';
import { rooftopBuildings } from '../course/buildings';
import type { CourseDefinition, TriggerVolume } from '../course/types';
import { GrappleGadget } from '../gadgets/grapple';
import { LaunchPadGadget } from '../gadgets/launchPad';
import { ShockwaveGadget } from '../gadgets/shockwave';
import { gadgetDefinition } from '../gadgets/registry';
import { type GadgetContext, GadgetEvent, GadgetId, type GadgetRuntime } from '../gadgets/types';
import { type Box, makeBox } from '../sim/collision';
import { type MovementConfig, type PlayerInput, type PlayerState, createPlayer, resetPlayer, stepPlayer } from '../sim/player';
import { type GhostData, GhostRecorder } from './ghost';
import { type PracticeSpot, legAt } from './practice';

export enum AttemptState {
  /** At the start line; the clock starts on the first movement or gadget input. */
  Ready = 'ready',
  Running = 'running',
  Finished = 'finished',
}

export enum SessionEvent {
  AttemptStarted = 'attempt-started',
  Jumped = 'jumped',
  Landed = 'landed',
  Fell = 'fell',
  SlideStarted = 'slide-started',
  WallRunStarted = 'wall-run-started',
  WallJumped = 'wall-jumped',
  /** A slide has gone on long enough that jumping now gives the speed burst. */
  SlideReady = 'slide-ready',
  /** A jump out of a long slide gave its speed burst. */
  SlideBurst = 'slide-burst',
  Mantled = 'mantled',
  GatePassed = 'gate-passed',
  /** Went through a later gate (or the finish) without the next one. */
  GateMissed = 'gate-missed',
  Finished = 'finished',
  /** The player was placed at a spawn point; views should snap rather than glide there. */
  Spawned = 'spawned',
}

export type AnyEvent = SessionEvent | GadgetEvent;

export interface SessionInput extends PlayerInput {
  /** Each slot's use key held (E, Q, F by default), by slot index. */
  use: boolean[];
  /** Each slot's use key went down since the last tick. */
  usePressed: boolean[];
  aimOrigin: Vector3;
  aimDir: Vector3;
  /** The grapple's own aim, when aim assist moved it (the controller); other gadgets use the crosshair. */
  grappleAim?: { origin: Vector3; dir: Vector3 };
}

export interface RunResult {
  seconds: number;
  /** Run time at each gate. */
  splits: number[];
  ghost: GhostData;
}

/** A crosshair ray as the default camera would see it, for tests and tools without a renderer. */
export function aimFromView(feet: Vector3, yaw: number, pitch: number): { aimOrigin: Vector3; aimDir: Vector3 } {
  const back = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const pivot = new Vector3(feet.x, feet.y + CAMERA_CONFIG.height, feet.z);
  return { aimOrigin: pivot.clone().addScaledVector(back, CAMERA_CONFIG.distance), aimDir: back.negate() };
}

export function idleInput(yaw = 0): SessionInput {
  return {
    forward: 0,
    right: 0,
    yaw,
    jump: false,
    crouch: false,
    use: [],
    usePressed: [],
    aimOrigin: new Vector3(),
    aimDir: new Vector3(0, 0, -1),
  };
}

/** True for any input that counts as starting a run. Mouse look alone doesn't. */
export function isMovementInput(input: SessionInput): boolean {
  return input.forward !== 0 || input.right !== 0 || input.jump || input.usePressed.some(Boolean);
}

/** The lowest point of any piece, minus a margin: below this you've fallen. */
export function killPlaneY(boxes: readonly Box[]): number {
  let lowest = Infinity;
  const axis = new Vector3();
  for (const b of boxes) {
    // How far the box reaches down from its centre: each of its axes' vertical share.
    let reach = 0;
    for (const [i, h] of [b.half.x, b.half.y, b.half.z].entries()) {
      axis.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(b.rot);
      reach += Math.abs(axis.y) * h;
    }
    lowest = Math.min(lowest, b.center.y - reach);
  }
  return lowest - WORLD_CONFIG.killDepth;
}

/** Whether the player's capsule (as an upright box) overlaps an axis-aligned trigger. */
export function inVolume(p: PlayerState, v: TriggerVolume): boolean {
  const r = PLAYER_SHAPE.radius;
  return (
    Math.abs(p.pos.x - v.center[0]) <= v.size[0] / 2 + r &&
    Math.abs(p.pos.z - v.center[2]) <= v.size[2] / 2 + r &&
    p.pos.y + PLAYER_SHAPE.height >= v.center[1] - v.size[1] / 2 &&
    p.pos.y <= v.center[1] + v.size[1] / 2
  );
}

export interface SessionOptions {
  /** Tests and training: these gadgets, with their default charges, instead of the level's kit. */
  loadout?: GadgetId[];
  /** Tests and training: gadgets never run out. */
  unlimited?: boolean;
  movement?: MovementConfig;
}

/**
 * One course being played: the player, the level's gadgets, the attempt state machine, the
 * clock, gates and the ghost recording.
 */
export class RunSession {
  /** The course's own pieces. */
  readonly pieces: Box[];
  /** Everything solid: the pieces, and the buildings under them. */
  readonly boxes: Box[];
  readonly killY: number;
  readonly player: PlayerState;
  state = AttemptState.Ready;
  /** Seconds since the attempt started, accumulated from sim ticks (never wall clock). */
  elapsed = 0;
  attempt = 0;
  /** Index of the last gate passed this attempt, or -1. */
  gate = -1;
  /** Run time at each gate passed this attempt. */
  splits: number[] = [];
  /** Inside a gate out of order right now, so it's reported once per pass. */
  private atWrongGate = false;
  /** Gadgets in slot order (0 to MAX_SLOTS, each once). */
  readonly loadout: readonly GadgetId[];
  /** One runtime per gadget, alive for the whole run so budgets and thrown pads persist. */
  gadgets: GadgetRuntime[] = [];
  private readonly unlimited: boolean;
  /** Charges by slot from the level's kit; null for each gadget's default. */
  private readonly charges: number[] | null;
  /** Practising: every restart and fall starts here with full charges, and nothing is timed. Set it, then restart(). */
  practice: PracticeSpot | null = null;
  /** Set on finishing. */
  result: RunResult | null = null;
  /** Direction the body faces, for the ghost: follows horizontal velocity. */
  facing = 0;
  /** Camera heading to use after the latest spawn. */
  spawnYaw = 0;
  private readonly movement: MovementConfig;
  private readonly startPos: Vector3;
  private readonly recorder = new GhostRecorder();
  private events: AnyEvent[] = [];
  private readonly emit = (e: GadgetEvent) => this.events.push(e);

  constructor(
    readonly course: CourseDefinition,
    options: SessionOptions = {},
  ) {
    this.movement = options.movement ?? MOVEMENT_CONFIG;
    this.pieces = course.pieces.map(makeBox);
    this.boxes = [...this.pieces, ...rooftopBuildings(this.pieces)];
    this.killY = killPlaneY(this.pieces);
    this.startPos = new Vector3(...course.start.pos);
    this.player = createPlayer(this.startPos);
    this.unlimited = options.unlimited ?? false;
    this.charges = options.loadout ? null : course.kit.map((k) => k.charges);
    this.loadout = [...new Set(options.loadout ?? course.kit.map((k) => k.gadget))].slice(0, MAX_SLOTS);
    this.restart();
  }

  /** The runtime for one gadget, by type, or null if this run doesn't have it. */
  find<T extends GadgetRuntime>(type: new () => T): T | null {
    return (this.gadgets.find((g) => g instanceof type) as T | undefined) ?? null;
  }

  /** Gadget use as of the last gate (or the start). */
  private savedUse: number[] = [];

  private saveGadgets(): void {
    this.savedUse = this.gadgets.map((g) => g.used);
  }

  /** Fresh runtimes (full charges) for every gadget. */
  private refill(): void {
    for (const g of this.gadgets) g.resetTransientState(this.player);
    this.gadgets = this.loadout.map((id, i) => {
      const g = gadgetDefinition(id).create();
      g.limited = !this.unlimited;
      if (this.charges) g.budget = this.charges[i];
      return g;
    });
    this.saveGadgets();
  }

  /** Events raised since the last tick. */
  takeEvents(): AnyEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** A fresh attempt from the start line (or the practice spot): clock zeroed, gates cleared, every charge back. */
  restart(): AnyEvent[] {
    // A full retry refills every gadget.
    this.refill();
    resetPlayer(this.player, this.practice?.pos ?? this.startPos);
    this.state = AttemptState.Ready;
    this.elapsed = 0;
    // Practising part-way round, the gates before the spot count as passed.
    this.gate = this.practice ? legAt(this.course, this.practice.pos) - 1 : -1;
    this.splits = [];
    this.atWrongGate = false;
    this.result = null;
    this.facing = this.spawnYaw = this.practice?.yaw ?? this.course.start.yaw;
    this.recorder.reset();
    this.attempt++;
    return [SessionEvent.Spawned];
  }

  /** Back to the last gate (or the start) with the clock still running; practising, a fresh start from the spot. */
  private respawn(): void {
    if (this.practice) {
      this.events.push(...this.restart());
      return;
    }
    // Gadgets go back to how they were at that gate (or the start).
    this.gadgets.forEach((g, i) => {
      g.resetTransientState(this.player);
      g.used = this.savedUse[i] ?? 0;
    });
    const at = this.gate >= 0 ? this.course.gates[this.gate].respawn : null;
    const pos = at ? new Vector3(...at.pos) : this.startPos;
    resetPlayer(this.player, pos);
    this.facing = this.spawnYaw = at ? at.yaw : this.course.start.yaw;
    this.events.push(SessionEvent.Spawned);
  }

  /** Coasting off the edge after the finish keeps the result: you're put back at the gate. */
  private respawnAtFinish(): void {
    const f = this.course.finish;
    resetPlayer(this.player, new Vector3(f.center[0], f.center[1] - f.size[1] / 2, f.center[2]));
    this.spawnYaw = this.facing;
    this.events.push(SessionEvent.Spawned);
  }

  /** Advances one fixed tick. */
  step(input: SessionInput): AnyEvent[] {
    // Events from switching gadgets since the last tick are delivered with this one.
    if (this.state === AttemptState.Ready && isMovementInput(input)) {
      this.state = AttemptState.Running;
      this.events.push(SessionEvent.AttemptStarted);
    }
    // After the finish line the run is over: coast to a stop with the gadgets off.
    const live = this.state !== AttemptState.Finished;
    const ctxs = new Map<GadgetRuntime, GadgetContext>();
    this.gadgets.forEach((g, i) => {
      ctxs.set(g, {
        player: this.player,
        boxes: this.boxes,
        input: {
          held: live && !!input.use[i],
          pressed: live && !!input.usePressed[i],
          yaw: input.yaw,
          aimOrigin: g instanceof GrappleGadget && input.grappleAim ? input.grappleAim.origin : input.aimOrigin,
          aimDir: g instanceof GrappleGadget && input.grappleAim ? input.grappleAim.dir : input.aimDir,
        },
        emit: this.emit,
      });
    });
    const moveInput = live ? input : { ...input, forward: 0, right: 0, jump: false };
    const grapple = this.find(GrappleGadget);
    // A fresh press of another gadget cuts the rope (no release boost). Throwing a pad or a
    // grenade doesn't: it doesn't move you.
    if (grapple?.attached) {
      const cut = this.gadgets.some(
        (g) => g !== grapple && !(g instanceof LaunchPadGadget || g instanceof ShockwaveGadget) && g.remaining > 0 && ctxs.get(g)!.input.pressed,
      );
      if (cut) this.cutRope(grapple);
    }
    const order = [...this.gadgets].sort((a, b) => TICK_ORDER.indexOf(a.id) - TICK_ORDER.indexOf(b.id));
    let cfg = this.movement;
    for (const g of order) cfg = g.movement(cfg, ctxs.get(g)!);
    for (const g of order) g.beforeMove(ctxs.get(g)!);
    stepPlayer(this.player, moveInput, this.boxes, cfg);
    // Pulling up onto a ledge ends the swing.
    if (this.player.justMantled && grapple?.attached) this.cutRope(grapple);
    for (const g of order) {
      g.afterMove(ctxs.get(g)!);
      // A pad launch or blast while hooked cuts the rope, which would otherwise fight the launch.
      if ((g instanceof LaunchPadGadget || g instanceof ShockwaveGadget) && g.launchedThisTick && grapple?.attached) this.cutRope(grapple);
    }

    const p = this.player;
    if (Math.hypot(p.vel.x, p.vel.z) > 0.5) this.facing = Math.atan2(-p.vel.x, -p.vel.z);
    if (this.state === AttemptState.Running && !this.practice) this.elapsed += DT;
    if (p.justJumped) this.events.push(SessionEvent.Jumped);
    if (p.justLanded) this.events.push(SessionEvent.Landed);
    if (p.justSlid) this.events.push(SessionEvent.SlideStarted);
    if (p.justSlideReady) this.events.push(SessionEvent.SlideReady);
    if (p.justSlideBurst) this.events.push(SessionEvent.SlideBurst);
    if (p.justMantled) this.events.push(SessionEvent.Mantled);
    if (p.justWallRun) this.events.push(SessionEvent.WallRunStarted);
    if (p.justWallJumped) this.events.push(SessionEvent.WallJumped);

    if (this.practice) this.practiseGates();
    else if (this.state === AttemptState.Running) {
      this.recorder.sample(this.elapsed, p.pos, this.facing, this.ropePoint);
      this.checkTriggers();
    }

    if (this.hasFallen()) {
      this.events.push(SessionEvent.Fell);
      if (this.state === AttemptState.Finished) this.respawnAtFinish();
      else this.respawn();
    }
    return this.takeEvents();
  }

  /** Where the grapple rope is fixed right now, for the ghost; null when not swinging. */
  get ropePoint(): Vector3 | null {
    return this.find(GrappleGadget)?.point ?? null;
  }

  /** Lets go of the rope with no boost; the swing counts. */
  private cutRope(grapple: GrappleGadget): void {
    grapple.unequip(this.player);
    this.events.push(GadgetEvent.GrappleReleased);
  }

  /** Practising: gates still light up as you pass them, but there are no splits, misses or finish. */
  private practiseGates(): void {
    const next = this.course.gates[this.gate + 1];
    if (!next || !inVolume(this.player, next)) return;
    this.gate++;
    this.events.push(SessionEvent.GatePassed);
  }

  private checkTriggers(): void {
    const p = this.player;
    const { gates, finish } = this.course;
    // Fast enough to go through two in one tick is impossible, but overlapping gates aren't.
    while (this.gate + 1 < gates.length && inVolume(p, gates[this.gate + 1])) {
      this.gate++;
      this.splits.push(this.elapsed);
      this.saveGadgets();
      this.events.push(SessionEvent.GatePassed);
    }
    const allPassed = this.gate === gates.length - 1;
    const wrong = gates.some((g, i) => i > this.gate && inVolume(p, g)) || (!allPassed && inVolume(p, finish));
    if (wrong && !this.atWrongGate) this.events.push(SessionEvent.GateMissed);
    this.atWrongGate = wrong;
    if (allPassed && inVolume(p, finish)) {
      this.state = AttemptState.Finished;
      this.recorder.sample(this.elapsed, p.pos, this.facing, this.ropePoint, true);
      for (const g of this.gadgets) g.resetTransientState(p);
      this.result = {
        seconds: this.elapsed,
        splits: this.splits,
        ghost: this.recorder.finish(),
      };
      this.events.push(SessionEvent.Finished);
    }
  }

  /** Below the kill boundary (drawn under the course): the only way to fall. Above it you can dip as far as you like. */
  private hasFallen(): boolean {
    return this.player.pos.y < this.killY;
  }

}

/** Gadget slots per run. */
export const MAX_SLOTS = 3;

/**
 * Gadgets act each tick in this order, whatever their slots: the grapple hooks before the others
 * check for a rope, the pad and grenade launch before the grapple constrains, and the jetpack decides
 * whether it's thrusting before the wingsuit (which pauses for it).
 */
const TICK_ORDER: readonly GadgetId[] = [GadgetId.LaunchPad, GadgetId.Shockwave, GadgetId.Grapple, GadgetId.Dash, GadgetId.Jetpack, GadgetId.Wingsuit];

