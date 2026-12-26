import { buildLevel, placeBlocks } from './blocks';
import { checkSpeed } from './checkSpeed';
import { uptown } from './cityLevels';

checkSpeed(buildLevel(uptown), placeBlocks(uptown));
