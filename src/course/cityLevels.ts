import { GadgetId } from '../gadgets/types';
import { type LevelSpec, buildLevel } from './blocks';

// Five more routing levels in Crosstown's style, each with its own shape and kit. The ways round on
// foot swap sides at every block, and are on the outside of every turn (see blocks.ts).
// Medal times are placeholders until there are developer runs, set from the bot's times.

const kit = (zips: number, dashes: number, pads: number) => [
  { gadget: GadgetId.Grapple, charges: zips },
  { gadget: GadgetId.Dash, charges: dashes },
  { gadget: GadgetId.LaunchPad, charges: pads },
];

/** Zigzags: a corner after every other jump, so speed has to be spent before the turn. */
export const switchback: LevelSpec = {
  id: 'switchback',
  name: 'Switchback',
  startY: 24,
  kit: kit(2, 1, 1),
  medals: { goldSeconds: 19, silverSeconds: 23, bronzeSeconds: 30 },
  referenceSeconds: 28,
  blocks: [
    { kind: 'gap', side: 1, turn: 1 },
    { kind: 'hop', side: 1 },
    { kind: 'gap', side: -1, across: 24, turn: -1 },
    { kind: 'drop', side: -1 },
    { kind: 'hop', side: 1 },
  ],
};

/** Uphill all the way, with three walls to get up and two pads to do it with. */
export const uptown: LevelSpec = {
  id: 'uptown',
  name: 'Uptown',
  startY: 6,
  kit: kit(1, 1, 2),
  medals: { goldSeconds: 23, silverSeconds: 27, bronzeSeconds: 33 },
  referenceSeconds: 28,
  blocks: [
    { kind: 'climb', side: 1 },
    { kind: 'gap', side: -1 },
    { kind: 'climb', side: 1, turn: 1 },
    { kind: 'hop', side: 1 },
    { kind: 'climb', side: -1, gate: true },
    { kind: 'gap', side: 1 },
  ],
};

/** From the top of the city to the bottom: three big drops, and two dashes to fly them. */
export const downtown: LevelSpec = {
  id: 'downtown',
  name: 'Downtown',
  startY: 48,
  kit: kit(1, 2, 1),
  medals: { goldSeconds: 25, silverSeconds: 30, bronzeSeconds: 38 },
  referenceSeconds: 28,
  blocks: [
    { kind: 'drop', side: 1 },
    { kind: 'hop', side: -1 },
    { kind: 'drop', side: 1, turn: 1 },
    { kind: 'gap', side: 1 },
    { kind: 'drop', side: -1, turn: -1 },
    { kind: 'hop', side: -1 },
  ],
};

/** Billboards along two of the gaps: a clean wall run is free, and saves a charge for one of the other four spots. */
export const billboardRow: LevelSpec = {
  id: 'billboard-row',
  name: 'Billboard Row',
  startY: 24,
  kit: kit(1, 1, 1),
  medals: { goldSeconds: 24, silverSeconds: 28, bronzeSeconds: 36 },
  referenceSeconds: 28,
  blocks: [
    { kind: 'wall', side: 1 },
    { kind: 'hop', side: -1 },
    { kind: 'gap', side: 1, turn: 1 },
    { kind: 'climb', side: 1 },
    { kind: 'wall', side: -1, turn: -1 },
    { kind: 'drop', side: -1 },
  ],
};

/** The long one: round three sides of a city block, with a canyon down the far side. */
export const ringRoad: LevelSpec = {
  id: 'ring-road',
  name: 'Ring Road',
  startY: 30,
  kit: kit(3, 1, 1),
  medals: { goldSeconds: 32, silverSeconds: 38, bronzeSeconds: 47 },
  referenceSeconds: 40,
  blocks: [
    { kind: 'climb', side: -1 },
    { kind: 'gap', side: 1, turn: 1 },
    { kind: 'hop', side: 1 },
    { kind: 'drop', side: -1 },
    { kind: 'canyon', side: 1, turn: 1 },
    { kind: 'gap', side: 1 },
    { kind: 'hop', side: -1 },
  ],
};

export const CITY_LEVELS: readonly LevelSpec[] = [switchback, uptown, downtown, billboardRow, ringRoad];
export const CITY_COURSES = CITY_LEVELS.map(buildLevel);
