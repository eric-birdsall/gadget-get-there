import type { Vector3 } from 'three';
import type { Box } from '../sim/collision';
import type { MovementConfig, PlayerState } from '../sim/player';

export enum GadgetId {
  Grapple = 'grapple',
  Jetpack = 'jetpack',
  Dash = 'dash',
  Wingsuit = 'wingsuit',
  LaunchPad = 'launch-pad',
  Shockwave = 'shockwave',
}

export enum GadgetEvent {
  GrappleAttached = 'grapple-attached',
  GrappleMissed = 'grapple-missed',
  GrappleReleased = 'grapple-released',
  PadPlaced = 'pad-placed',
  PadInvalid = 'pad-invalid',
  PadLaunched = 'pad-launched',
  ShockThrown = 'shock-thrown',
  /** Went off and threw the player. */
  ShockLaunched = 'shock-launched',
  /** Went off (or was lost) without reaching the player: costs nothing. */
  ShockMissed = 'shock-missed',
  JetpackOn = 'jetpack-on',
  JetpackOff = 'jetpack-off',
  Dashed = 'dashed',
  GlideStarted = 'glide-started',
  GlideEnded = 'glide-ended',
}

/** The gadget button and the crosshair ray for one tick. */
export interface GadgetInput {
  held: boolean;
  pressed: boolean;
  /** Camera heading, radians; 0 faces -Z. */
  yaw: number;
  aimOrigin: Vector3;
  /** Unit vector through the crosshair. */
  aimDir: Vector3;
}

export interface GadgetContext {
  player: PlayerState;
  boxes: readonly Box[];
  input: GadgetInput;
  emit: (event: GadgetEvent) => void;
}

/**
 * One gadget for one attempt. Gadgets act only through the player's movement: they may change
 * the movement config, push velocity before the move, and constrain position after it.
 */
export interface GadgetRuntime {
  readonly id: GadgetId;
  /** False in training: the gadget never runs out. */
  limited: boolean;
  /** Charges (or seconds) for the run; the session sets it from the level's kit. */
  budget: number;
  /** Share of this gadget's budget left, 1 … 0. */
  readonly remaining: number;
  /** Working right now (or just fired), for the HUD glow. */
  readonly active: boolean;
  /** Budget left, for the HUD: '3.2s', 'x1'. */
  readonly usageLabel: string;
  /** The movement config to use this tick (the base, or a modified copy). */
  movement(base: MovementConfig, ctx: GadgetContext): MovementConfig;
  beforeMove(ctx: GadgetContext): void;
  afterMove(ctx: GadgetContext): void;
  /** Clears tethers, pads and timers: on retry, respawn, and finish. */
  resetTransientState(player: PlayerState): void;
  /** Stop whatever this gadget is doing right now (the grapple lets go of its rope). */
  unequip(player: PlayerState): void;
  /** How much has been used (swings, launches, seconds…): saved at gates, restored on respawn. */
  used: number;
}

/** One gadget in a level's kit: everyone gets the same ones. */
export interface KitItem {
  gadget: GadgetId;
  /** Uses (zips, dashes, launches), or seconds for the jetpack and wingsuit. */
  charges: number;
}

export interface GadgetDefinition {
  id: GadgetId;
  displayName: string;
  /** What a kit's `charges` count for this gadget: uses, or seconds. */
  unit: 'uses' | 'seconds';
  /** One sentence on what it does, for the menu's info modal. */
  summary: string;
  /** Label/value pairs for the menu's info modal. */
  stats: [string, string][];
  create(): GadgetRuntime;
}
