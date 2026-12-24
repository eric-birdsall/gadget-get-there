import { GadgetId } from '../gadgets/types';

// Futuristic line icons on a 24×24 grid: thin strokes, angular shapes, small glowing cores.
// They inherit `currentColor`; the CSS adds the glow.

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const GADGET_ICONS: Record<GadgetId, string> = {
  // An angular three-pronged claw on a dashed energy cable, hanging from a glowing anchor.
  [GadgetId.Grapple]: svg(
    '<path d="M12 1.8l1.6 1.6L12 5 10.4 3.4z" fill="currentColor" fill-opacity="0.5"/>' +
      '<path d="M12 5.5v4.5" stroke-dasharray="1.2 1.3"/>' +
      '<rect x="10" y="10.2" width="4" height="3" rx="0.6"/>' +
      '<path d="M12 13.2v6.8l-1 1.2M12 20l1 1.2"/>' +
      '<path d="M10.6 14.5L6 17.5l-.6 3.2 2.3-1.6"/>' +
      '<path d="M13.4 14.5l4.6 3 .6 3.2-2.3-1.6"/>' +
      '<circle cx="12" cy="11.7" r="0.6" fill="currentColor" stroke="none"/>',
  ),
  // A twin-tank thruster pack with flames at the nozzles.
  [GadgetId.Jetpack]: svg(
    '<rect x="8" y="3" width="8" height="11" rx="1.6"/>' +
      '<rect x="4.5" y="4.5" width="3.5" height="10" rx="1.6"/><rect x="16" y="4.5" width="3.5" height="10" rx="1.6"/>' +
      '<path d="M5.2 14.5l.5 1.8h1.6l.5-1.8M16.7 14.5l.5 1.8h1.6l.5-1.8"/>' +
      '<path d="M6.5 17.6c-1 1.4-.6 3 0 4 .7-1 1.3-2.4 0-4zM18 17.6c-1 1.4-.6 3 0 4 .7-1 1.3-2.4 0-4z" fill="currentColor" fill-opacity="0.6"/>' +
      '<circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none"/><path d="M10 11h4"/>',
  ),
  // Stacked chevrons with speed lines: a burst forward.
  [GadgetId.Dash]: svg(
    '<path d="M9 5.5l6.5 6.5L9 18.5"/><path d="M14 5.5l6.5 6.5-6.5 6.5" opacity="0.55"/>' +
      '<path d="M1.5 8.5h5M1 12h6M1.5 15.5h5"/>' +
      '<circle cx="9" cy="12" r="0.9" fill="currentColor" stroke="none"/>',
  ),
  // A figure spread-eagled, with wing membranes from wrists to hips and wind lines.
  [GadgetId.Wingsuit]: svg(
    '<circle cx="12" cy="5" r="1.7"/>' +
      '<path d="M12 7v7"/>' +
      '<path d="M12 8L2.5 11.5 12 14.5z" fill="currentColor" fill-opacity="0.3"/><path d="M12 8l9.5 3.5-9.5 3z" fill="currentColor" fill-opacity="0.3"/>' +
      '<path d="M12 14.5l-2.5 5.5M12 14.5l2.5 5.5"/>' +
      '<path d="M3 18h3M18 18h3M5 21h2.5M16.5 21H19" opacity="0.6"/>',
  ),
  // A round grenade with a glowing core, throwing off shock rings.
  [GadgetId.Shockwave]: svg(
    '<circle cx="12" cy="13" r="4.2"/><circle cx="12" cy="13" r="1.5" fill="currentColor" stroke="none"/>' +
      '<path d="M10.6 8.8V7h2.8v1.8M13.4 7.4l2 1"/>' +
      '<path d="M5.6 8.6a7.8 7.8 0 0 0 0 8.8M18.4 8.6a7.8 7.8 0 0 1 0 8.8" opacity="0.75"/>' +
      '<path d="M2.8 6.6a11.3 11.3 0 0 0 0 12.8M21.2 6.6a11.3 11.3 0 0 1 0 12.8" opacity="0.45"/>',
  ),
  // A hexagonal launch plate with an energy ring and stacked thrust chevrons.
  [GadgetId.LaunchPad]: svg(
    '<path d="M4 18.5l3-2.5h10l3 2.5-3 2.5H7z"/>' +
      '<ellipse cx="12" cy="18.5" rx="3.2" ry="1" fill="currentColor" fill-opacity="0.35"/>' +
      '<path d="M8 12.5l4-3.5 4 3.5"/><path d="M8.5 8l3.5-3 3.5 3" opacity="0.7"/><path d="M9.5 3.8l2.5-2 2.5 2" opacity="0.45"/>' +
      '<path d="M12 9v5" stroke-dasharray="1 1.4"/>',
  ),
};
