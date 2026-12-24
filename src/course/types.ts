import type { KitItem } from '../gadgets/types';
import type { BoxSpec } from '../sim/collision';

export type Vec3Tuple = [number, number, number];

export interface MedalThresholds {
  goldSeconds: number;
  silverSeconds: number;
  bronzeSeconds: number;
}

export interface TriggerVolume {
  /** Axis-aligned box. */
  center: Vec3Tuple;
  size: Vec3Tuple;
}

/** A gate every run must pass, in order. A fall after it brings you back to `respawn`. */
export interface GateDefinition extends TriggerVolume {
  respawn: { pos: Vec3Tuple; yaw: number };
}

export interface CourseDefinition {
  id: string;
  name: string;
  environmentTheme: string;
  /** Feet position and facing (radians, 0 faces -Z) at the start of every attempt. */
  start: { pos: Vec3Tuple; yaw: number };
  pieces: BoxSpec[];
  /** Passed in this order; the finish only counts once every one is. Between them, any route goes. */
  gates: GateDefinition[];
  finish: TriggerVolume;
  /** Placeholders: a developer run replaces them (see developer.ts). */
  medalThresholds: MedalThresholds;
  /** The gadgets and charges every run gets, in slot order (at most three). */
  kit: KitItem[];
  referenceTargetDurationSeconds: number;
}
