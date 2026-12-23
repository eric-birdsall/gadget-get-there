import { GadgetId, type KitItem } from '../gadgets/types';

/** For the levels from before kits, hidden until they're reworked around one of their own. */
export const INTERIM_KIT: KitItem[] = [
  { gadget: GadgetId.Grapple, charges: 2 },
  { gadget: GadgetId.Dash, charges: 1 },
  { gadget: GadgetId.LaunchPad, charges: 1 },
];
