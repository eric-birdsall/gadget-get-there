import { CITY_COURSES } from './cityLevels';
import { crosstown } from './crosstown';
import type { CourseDefinition } from './types';

/**
 * Every level, in the order the level selector lists them. The Crossing, Ascent and Gauntlet are
 * left out until they're reworked around their own kits; their files and tests stay.
 */
export const COURSES: readonly CourseDefinition[] = [crosstown, ...CITY_COURSES];

/** The level with this id, or the first one. */
export function courseById(id: string): CourseDefinition {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}
