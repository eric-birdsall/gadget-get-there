import { buildLevel, placeBlocks } from './blocks';
import { checkSpeed } from './checkSpeed';
import { billboardRow } from './cityLevels';

checkSpeed(buildLevel(billboardRow), placeBlocks(billboardRow));
