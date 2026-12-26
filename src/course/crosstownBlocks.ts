import { type PlacedBlock, placeBlocks } from './blocks';

/** Crosstown was laid out by hand before blocks.ts, which took its shapes from it. This is the same course as blocks, for the speed bot. */
export function crosstownBlocks(): PlacedBlock[] {
  const blocks = placeBlocks({
    startY: 20,
    blocks: [
      { kind: 'climb', side: 1 },
      { kind: 'gap', side: -1 },
      { kind: 'hop', side: 1 },
      { kind: 'canyon', side: -1 },
      { kind: 'drop', side: 1 },
    ],
  });
  // Its canyon's far roof is 2 m shorter than usual.
  blocks[3].island = 16;
  blocks[4].frame.origin[2] += 2;
  for (const b of blocks) b.frame.origin[2] -= 20;
  return blocks;
}
