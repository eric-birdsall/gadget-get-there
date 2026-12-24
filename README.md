# Gadget Get There

A third-person, physics-based time-trial platformer for the browser: run, jump and spend a few gadget charges to get from start to finish as fast as possible. It's becoming a routing game: see the Identity section at the top of [DECISIONS.md](DECISIONS.md) for where it's heading and what's built so far.

**Play:** https://eric-birdsall.github.io/gadget-get-there/

- Design spec: `~/Documents/gadget_speedrun_game_spec.md`
- Decisions that resolve the spec's open questions: [DECISIONS.md](DECISIONS.md)

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest: collision, movement, attempt state machine
npm run build      # typecheck + static build into dist/
```

Pushing to `main` runs the tests, builds, and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

Click **Play** to go fullscreen and capture the mouse. Esc pauses (the run clock freezes too) and a second Esc leaves fullscreen; Resume goes back in. In Chrome/Edge holding Esc also exits; Safari and Firefox exit fullscreen on the first Esc.

Every level gives everyone the same few gadget charges: on Crosstown, 2 zips, 1 dash and 1 shockwave grenade. Charges only save time (you can always finish on foot), and there are more good places to spend them than charges. Each gadget has its own key: E for slot 1, Q for slot 2, F for slot 3, so they can be combined. Gates must be passed in order; between them, any route goes. A fall puts you back at the last gate with the clock running and the charges you had there.

| Action | Keys |
|---|---|
| Move | W A S D (or arrows) |
| Look | Mouse, or I J K L (a tap nudges, holding turns faster; after looking up/down with keys the view eases back to level, which Settings can turn off) |
| Jump | Space |
| Slide (from a full run) / crouch-walk (slower) | Press C (a toggle: press again to stand; a jump lets go; Settings → Crouch / slide can make it Hold). Pressed in the air, you tuck, then land straight into a slide (or stand, if too slow to slide). A slide starts only from about full running speed (13 m/s). A slide keeps most of its speed on the flat, gains a little downhill, and uphill slows steadily to a stop (then you're crouching); jump out of a slide keeps its speed. Slide 1 s (the crosshair ring glows) and the slide ends with a burst of up to +4.5 m/s the way you're steering, never past 17.5 m/s: jump out, let go, or slide off an edge. A slide that slows into a crouch-walk loses it |
| Tuck | C in the air: legs up, head where it was, so you clear 0.5 m more than a plain jump; land still holding it and you're crouched |
| Wall run | Jump at a wall beside you while moving fast along it; you run along it for up to 1.4 s |
| Wall jump | Space while wall running (or touching a wall at your side in the air): kick off away and up |
| Mantle a ledge | Hold Space in the air while moving into a ledge up to ~1 m above your head |
| Use gadgets | E (slot 1), Q (slot 2), F (slot 3). Grapple: hold to zip straight to any surface under the crosshair (above, level or below; let go any time to fly on) · dash thruster: press to dash · shockwave grenade: press to throw at any surface; a moment after it lands it blasts you directly away from it (the arrow shows where) |
| Rebind keys | Settings → Key bindings |
| Retry from start (or your practice spot) | R (or Enter) |
| Switch ghost (your best / developer / off) | G |
| Debug readout (speed, grounded…) | ` |
| Falling | A red hazard grid under each course marks where a fall ends the attempt; above it you can dip as low as you like |
| Pause | Esc (a second Esc leaves fullscreen) |
| Play with | The toggle at the top of the menu: Mouse & keyboard or Controller. In the menus both work, and using one switches to it (a controller button picks Controller, a keyboard key picks Mouse & keyboard; mouse clicks don't switch). In play, the other is ignored. |
| Controller (Xbox layout) | Left stick move · right stick look · A jump · B slide/crouch · RT / LT / RB use slots 1 / 2 / 3 · Menu pause/resume · View retry. The buttons (not the sticks or Menu) can be rebound in Settings → Key bindings. The grapple has aim assist: it catches the nearest hook point within a few degrees of the crosshair (the marker shows where). In the menus: D-pad or left stick to move, A to press, B to go back (left/right adjusts sliders). With the controller chosen, on-screen labels show its buttons. Click Play once for fullscreen (the mouse isn't captured); starting from the controller plays on in the window. |
| Settings | Settings button on the menu (Esc or Back returns); Tuning is in there |

If the browser refuses to capture the mouse (embedded panes do), the game plays with a visible cursor instead: mouse look works inside the window, and holding the cursor at or past the left/right edge keeps turning. A normal browser tab gives full mouse look.

URL flags: `?nolock` forces that free-cursor mode; `?dev` exposes `window.game` in the console.

## Tuning

Esc → **Settings** → **Tuning** opens a live panel over the movement, gadget and camera configs in [src/config.ts](src/config.ts). Changes are kept in this browser's local storage. **Copy changed values** puts the edits on the clipboard so they can go back into `config.ts`. **Reset to defaults** clears them.

## Layout

```
src/
  config.ts            every tunable number (movement, camera, world)
  sim/                 pure simulation, no DOM: unit-tested
    collision.ts       oriented boxes, capsule-vs-box contacts, raycasts
    player.ts          kinematic character controller (fixed 120 Hz tick)
  gadgets/             grappling hook, dash, shockwave grenade, and the benched launch pad, jetpack and wingsuit (one runtime per attempt)
  game/session.ts      attempt state machine, clock, gates, finish, falls/respawn
  game/practice.ts     practice spots: standing room, and the way the course runs (map: ui/practiceMap.ts)
  game/ghost.ts        PB ghost recording (20 Hz) and interpolated playback
  game/medals.ts       medals, and medal times from the developer's
  course/crosstown.ts  "Crosstown", the first routing level
  course/buildings.ts  the solid buildings under the rooftops
  course/crossing.ts   "The Crossing" (downhill)
  course/ascent.ts     "Ascent" (uphill: cliffs to climb)
  course/gauntlet.ts   "Gauntlet" (fast and flat: barriers, gaps, a wall corridor)
  course/courses.ts    the level list for the selector
  course/routeBot.ts   scripted player used by tests to prove every gadget can finish
  render/              Three.js scene, the courier (courier.ts), camera, anchors/rope/pads/ghost/gate
  audio/audio.ts       Web Audio: synthesized SFX, and the music
  audio/music/         the tracks, played in a shuffled order (start and end beats in audio.ts)
  input/input.ts       remappable keyboard + pointer-lock mouse (free-cursor fallback)
  ui/                  HUD, finish card, pause menu, tuning panel
  storage/             versioned settings and personal bests that fail safe
```

## Status

One level is live: **Crosstown**, in plain blocks, waiting for playtests. Its test (`src/course/crosstown.test.ts`) runs a bot over every way of spending the kit and prints the fastest routes.

To set a level's developer run, which sets its medals and is the ghost gold unlocks: `npm run dev`, set your best, then press "Set as developer run" in the menu and commit `src/course/developer/<level>.json`.

The Crossing, Ascent and Gauntlet are hidden until they're reworked around kits of their own, and the jetpack and wingsuit are benched. Their code and tests are still here.

## Future ideas

- **Training mode:** today's free play, one gadget with unlimited use, for practising and testing each gadget.
- **Platform gadget (idea):** creates a temporary platform directly in front of the character that you can run, slide and jump on.
- **Rail boots (idea, name TBD):** boots that let you grind thin rails you couldn't otherwise stand on.
