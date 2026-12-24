import { DASH_CONFIG, GRAPPLE_CONFIG, JETPACK_CONFIG, LAUNCH_PAD_CONFIG, SHOCKWAVE_CONFIG, WINGSUIT_CONFIG } from '../config';
import { GrappleGadget } from './grapple';
import { LaunchPadGadget } from './launchPad';
import { DashGadget } from './dash';
import { JetpackGadget } from './jetpack';
import { ShockwaveGadget } from './shockwave';
import { WingsuitGadget } from './wingsuit';
import { type GadgetDefinition, GadgetId, type KitItem } from './types';

export const GADGETS: readonly GadgetDefinition[] = [
  {
    id: GadgetId.Grapple,
    displayName: 'Grappling Hook',
    unit: 'uses',
    summary: 'Fire a zipline at any surface under the crosshair, above, level or below. Hold to zip straight to it; let go any time to fly on with a boost. Misses are free.',
    stats: [
      ['Range', `${GRAPPLE_CONFIG.range} m`],
      ['Zip speed', `${GRAPPLE_CONFIG.zipSpeed} m/s`],
      ['Release boost', `+${GRAPPLE_CONFIG.releaseBoost} m/s`],
    ],
    create: () => new GrappleGadget(),
  },
  {
    id: GadgetId.Jetpack,
    displayName: 'Jetpack',
    unit: 'seconds',
    summary: 'Hold to thrust straight up, from the ground or mid-air. Steer as normal while you climb.',
    stats: [
      ['Climb speed', `up to ${JETPACK_CONFIG.maxRiseSpeed} m/s`],
    ],
    create: () => new JetpackGadget(),
  },
  {
    id: GadgetId.LaunchPad,
    displayName: 'Launch Pad',
    unit: 'uses',
    summary: 'Throw a pad onto flat ground. Step on it to launch up and along the way you faced when you threw it. Throwing it again before you launch is free.',
    stats: [
      ['Throw range', `${LAUNCH_PAD_CONFIG.throwRange} m`],
      ['Launch', `${LAUNCH_PAD_CONFIG.launchHorizontal} m/s forward, ${LAUNCH_PAD_CONFIG.launchVertical} m/s up`],
    ],
    create: () => new LaunchPadGadget(),
  },
  {
    id: GadgetId.Shockwave,
    displayName: 'Shockwave Grenade',
    unit: 'uses',
    summary: 'Throw it at any surface. Half a second after it lands it blasts you directly away from it: underfoot sends you up, behind you sends you forward. The arrow shows where you would go. A blast that misses you is free.',
    stats: [
      ['Blast', `${SHOCKWAVE_CONFIG.power} m/s, on top of your speed`],
      ['Reach', `${SHOCKWAVE_CONFIG.radius} m`],
      ['Fuse', `${SHOCKWAVE_CONFIG.fuse} s after landing`],
    ],
    create: () => new ShockwaveGadget(),
  },
  {
    id: GadgetId.Dash,
    displayName: 'Dash Thruster',
    unit: 'uses',
    summary: 'A quick, level burst the way you are moving (or looking), on the ground or in the air.',
    stats: [
      ['Burst', `${DASH_CONFIG.speed} m/s, or +${DASH_CONFIG.boostOverCurrent} m/s if faster`],
      ['Cooldown', `${DASH_CONFIG.cooldown} s`],
    ],
    create: () => new DashGadget(),
  },
  {
    id: GadgetId.Wingsuit,
    displayName: 'Wingsuit',
    unit: 'seconds',
    summary: 'Hold in the air to glide where you look. Look down to dive and gain speed, up to float.',
    stats: [
      ['Glide speed', `${WINGSUIT_CONFIG.speed} m/s level, faster diving`],
      ['Sink', `${WINGSUIT_CONFIG.sink} m/s level`],
    ],
    create: () => new WingsuitGadget(),
  },
];

export function gadgetDefinition(id: GadgetId): GadgetDefinition {
  return GADGETS.find((g) => g.id === id) ?? GADGETS[0];
}

export function isGadgetId(v: unknown): v is GadgetId {
  return GADGETS.some((g) => g.id === v);
}

/** A kit item's charges, for the menu: 'x2', '3s'. */
export function chargesLabel(item: KitItem): string {
  return gadgetDefinition(item.gadget).unit === 'seconds' ? `${item.charges}s` : `x${item.charges}`;
}
