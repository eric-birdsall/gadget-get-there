import { describe, expect, it } from 'vitest';
import type { PlacedBlock } from './blocks';
import { type SpeedRun, replay, searchLevel } from './speedBot';
import type { CourseDefinition } from './types';

export const describeRun = (r: SpeedRun) =>
  `${r.seconds.toFixed(2)}  ${r.name}  (${r.marks.map((m) => `${m.speed.toFixed(0)}`).join(' ')} m/s)`;

/**
 * The tests for a level at a good player's pace: the speed bot searches for the fastest way of
 * spending the kit, and the best five have to be close, unless the level is `uneven` on purpose.
 * One test file per level, so they run side by side.
 */
export function checkSpeed(course: CourseDefinition, blocks: PlacedBlock[], uneven = false): SpeedRun[] {
  const runs = searchLevel(course, blocks);
  describe(`${course.name} at speed`, () => {
    it('has a fast line that holds up from start to finish', () => {
      console.info(`${course.name} at speed:\n${runs.slice(0, 5).map(describeRun).join('\n')}`);
      expect(replay(course, blocks, runs[0])?.result?.seconds).toBeCloseTo(runs[0].seconds, 5);
      expect(runs[0].seconds).toBeLessThan(course.medalThresholds.goldSeconds);
    });

    it.skipIf(uneven)('leaves a choice: the best five ways to spend the charges are close', () => {
      expect(runs[4].seconds - runs[0].seconds).toBeLessThan(1.5);
    });
  });
  return runs;
}
