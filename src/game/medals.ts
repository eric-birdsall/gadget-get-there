import type { MedalThresholds } from '../course/types';

export enum Medal {
  Gold = 'gold',
  Silver = 'silver',
  Bronze = 'bronze',
  /** Finished, slower than bronze. */
  None = 'none',
}

/**
 * Medal times from the developer's: gold is close behind it, bronze about a clean run on foot.
 * Rounded up to the half second.
 */
export function medalTimes(developerSeconds: number): MedalThresholds {
  const at = (factor: number) => Math.ceil(developerSeconds * factor * 2) / 2;
  return { goldSeconds: at(1.1), silverSeconds: at(1.3), bronzeSeconds: at(1.7) };
}

/** Inclusive: a time exactly on a threshold earns that medal. */
export function medalFor(seconds: number, t: MedalThresholds): Medal {
  if (seconds <= t.goldSeconds) return Medal.Gold;
  if (seconds <= t.silverSeconds) return Medal.Silver;
  if (seconds <= t.bronzeSeconds) return Medal.Bronze;
  return Medal.None;
}
