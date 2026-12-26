import { type GhostData, isValidGhost } from '../game/ghost';
import { readJson, writeJson } from './settings';

// Personal bests: one per level, with its ghost.

// Saves keep the game's first name (Gadget Get There) in their keys: renaming them would lose everyone's times.
const RECORDS_KEY = 'gadget-get-there.records';
/**
 * Up to v2, runs had other movement, chosen gadgets and optional checkpoints: not comparable, so they're dropped.
 * v3 bests were on Crosstown's shorter canyon: dropped too. v5's had
 * the shockwave grenade instead of the launch pad, and v6's a wider canyon as well (v6 was never released).
 * Raise this whenever a level's layout or kit changes.
 */
const RECORDS_VERSION = 7;

export interface PersonalBest {
  seconds: number;
  /** Epoch ms. */
  date: number;
  /** Run time at each gate; empty for bests from before splits. */
  splits: number[];
  ghost: GhostData | null;
}

type RecordTable = Record<string, PersonalBest>;

function isValidBest(v: unknown): v is PersonalBest {
  if (!v || typeof v !== 'object') return false;
  const b = v as PersonalBest;
  return (
    typeof b.seconds === 'number' &&
    Number.isFinite(b.seconds) &&
    b.seconds > 0
  );
}

/** Loads and validates every record; anything corrupt is dropped, not fatal. */
function load(): RecordTable {
  const saved = readJson(RECORDS_KEY) as { version?: number; levels?: unknown } | null;
  if (!saved || saved.version !== RECORDS_VERSION || !saved.levels || typeof saved.levels !== 'object') return {};
  const out: RecordTable = {};
  for (const [level, best] of Object.entries(saved.levels as Record<string, unknown>)) {
    if (!isValidBest(best)) continue;
    out[level] = {
      seconds: best.seconds,
      splits: Array.isArray(best.splits) && best.splits.every((s) => Number.isFinite(s)) ? best.splits : [],
      date: typeof best.date === 'number' ? best.date : 0,
      ghost: isValidGhost(best.ghost) ? best.ghost : null,
    };
  }
  return out;
}

export class RecordStore {
  private table: RecordTable = load();

  best(levelId: string): PersonalBest | null {
    return this.table[levelId] ?? null;
  }

  /**
   * Saves `run` if it beats the stored best (or there is none). Slower runs change nothing,
   * ghost included. Returns whether it was a new best.
   */
  submit(levelId: string, run: PersonalBest): boolean {
    const prev = this.best(levelId);
    if (prev && run.seconds >= prev.seconds) return false;
    // Write the whole table at once so the time and its ghost always match.
    this.table = { ...this.table, [levelId]: run };
    writeJson(RECORDS_KEY, { version: RECORDS_VERSION, levels: this.table });
    return true;
  }
}
