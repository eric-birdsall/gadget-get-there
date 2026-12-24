import { type GhostData, isValidGhost } from '../game/ghost';
import { medalTimes } from '../game/medals';
import type { CourseDefinition, MedalThresholds } from './types';

// The developer's run on each level, from developer/<level id>.json. It sets the medal times and
// is the ghost that gold unlocks. A level without one uses its placeholder medal times.

export interface DeveloperRun {
  seconds: number;
  /** Run time at each gate. */
  splits: number[];
  ghost: GhostData;
}

/** A saved run if it's whole and fits the level's gates; otherwise null, as if there were none. */
export function parseDeveloperRun(raw: unknown, course: CourseDefinition): DeveloperRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const { seconds, splits, ghost } = raw as DeveloperRun;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (!Array.isArray(splits) || splits.length !== course.gates.length) return null;
  if (!splits.every((s, i) => Number.isFinite(s) && s > (splits[i - 1] ?? 0) && s < seconds)) return null;
  return isValidGhost(ghost) ? { seconds, splits, ghost } : null;
}

const files = import.meta.glob<unknown>('./developer/*.json', { eager: true, import: 'default' });

export function developerRun(course: CourseDefinition): DeveloperRun | null {
  return parseDeveloperRun(files[`./developer/${course.id}.json`], course);
}

/** The level's medal times: from the developer's run once there is one. */
export function medalThresholds(course: CourseDefinition): MedalThresholds {
  const dev = developerRun(course);
  return dev ? medalTimes(dev.seconds) : course.medalThresholds;
}
