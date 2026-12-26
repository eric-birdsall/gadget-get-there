import { buildLevel, placeBlocks } from './blocks';
import { checkSpeed } from './checkSpeed';
import { switchback } from './cityLevels';

checkSpeed(buildLevel(switchback), placeBlocks(switchback));
