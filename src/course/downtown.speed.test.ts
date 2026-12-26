import { buildLevel, placeBlocks } from './blocks';
import { checkSpeed } from './checkSpeed';
import { downtown } from './cityLevels';

checkSpeed(buildLevel(downtown), placeBlocks(downtown));
