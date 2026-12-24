import { describe, expect, it } from 'vitest';
import { RunSession, SessionEvent } from '../game/session';
import { footprint, isStandable } from '../game/practice';
import { makeBox } from '../sim/collision';
import { plans } from './blockRoutes';
import { type LevelSpec, buildLevel } from './blocks';
import { runRoute } from './routeBot';

/**
 * The tests every level built from blocks has to pass, as a routing problem: the bot runs every way
 * of spending the kit. One test file per level, so they run side by side.
 */
export function checkLevel(level: LevelSpec): void {
  const course = buildLevel(level);
  describe(course.name, () => {
    // A route the bot falls on isn't timed, so it stops there.
    const results = plans(level).map((p) => ({ ...p, run: runRoute(new RunSession(course), p.route, 70, 0) }));
    const clean = results.filter((r) => r.run.finished && r.run.falls === 0).sort((a, b) => a.run.seconds - b.run.seconds);
    const onFoot = clean.find((r) => r.name === 'on foot')?.run.seconds ?? NaN;
    const alone = results.filter((r) => r.name !== 'on foot' && !r.name.includes(' '));

    it('can be finished on foot, for a bronze', () => {
      expect(onFoot).toBeLessThan(course.medalThresholds.bronzeSeconds);
      expect(onFoot).toBeGreaterThan(course.medalThresholds.silverSeconds);
    });

    it('every charge works at every spot it is meant for, and saves a similar, worthwhile time', () => {
      for (const r of alone) {
        expect(clean, `${r.name} fell near ${r.run.last.toArray().map((n) => n.toFixed(0))}`).toContain(r);
        const saved = onFoot - r.run.seconds;
        // A wall run costs nothing, so it needn't save as much.
        expect(saved, r.name).toBeGreaterThan(r.charges ? 1.5 : 1);
        // The canyon takes two.
        expect(saved, r.name).toBeLessThan(r.charges === 2 ? 8 : 4.5);
      }
    });

    it('most ways of spending the kit work', () => {
      expect(clean.length).toBeGreaterThan(results.length * 0.55);
    });

    it('no one route runs away with it: the best five are close, and gold leaves room to beat the bot', () => {
      const best = clean.slice(0, 5);
      console.info(`${course.name}: ${clean.length}/${results.length} clean, ${onFoot.toFixed(2)} on foot\n${best.map((r) => `${r.run.seconds.toFixed(2)}  ${r.name}`).join('\n')}`);
      expect(best[4].run.seconds - best[0].run.seconds).toBeLessThan(1.5);
      expect(best[0].run.seconds).toBeLessThan(course.medalThresholds.goldSeconds);
      expect(best.every((r) => !r.run.events.includes(SessionEvent.GateMissed))).toBe(true);
    });

    it('no part of it cuts through or runs over another', () => {
      const boxes = course.pieces.map(makeBox).filter(isStandable);
      const prints = boxes.map(footprint);
      const range = (i: number) => {
        const h = boxes[i].half;
        const flat = Math.abs(boxes[i].rot.w) > 0.9999 || Math.abs(boxes[i].rot.x) + Math.abs(boxes[i].rot.z) < 1e-6;
        const reach = flat ? 0 : Math.hypot(h.x, h.z);
        return [boxes[i].center.y + h.y - reach, boxes[i].center.y + h.y + reach];
      };
      for (let i = 0; i < boxes.length; i++) {
        for (let j = 0; j < i; j++) {
          const gap = Math.max(
            Math.abs(boxes[i].center.x - boxes[j].center.x) - prints[i].x - prints[j].x,
            Math.abs(boxes[i].center.z - boxes[j].center.z) - prints[i].z - prints[j].z,
          );
          if (gap > -0.7) continue;
          const [a, b] = [range(i), range(j)];
          expect(Math.max(a[0], b[0]) - Math.min(a[1], b[1]), `pieces ${j} and ${i}`).toBeLessThan(0.6);
        }
      }
    });
  });
}
