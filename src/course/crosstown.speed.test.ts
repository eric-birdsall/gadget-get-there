import { expect, it } from 'vitest';
import { checkSpeed } from './checkSpeed';
import { crosstown } from './crosstown';
import { crosstownBlocks } from './crosstownBlocks';

// Uneven on purpose: at speed, dashing the hop and crossing the canyon on one zip beats everything else by about
// 2 s (see DECISIONS.md).
const runs = checkSpeed(crosstown, crosstownBlocks(), true);

it('keeps its shortcut: dash the hop, then one zip over the canyon', () => {
  expect(runs[0].name).toContain('3hop:dash 4canyon:zip 5drop:jump');
  expect(runs[0].seconds).toBeLessThan(12.5);
});

it("runs the player's 13.141 s line at about their pace", () => {
  const line = runs.find((r) => r.name === '1climb:pad 2gap:zip 3hop:jump 4canyon:dash+zip 5drop:jump');
  expect(line?.seconds).toBeLessThan(14.2);
});
