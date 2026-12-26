import { buildLevel, placeBlocks } from './blocks';
import { checkSpeed } from './checkSpeed';
import { ringRoad } from './cityLevels';

checkSpeed(buildLevel(ringRoad), placeBlocks(ringRoad));
