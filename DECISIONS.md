# Gadget Get There — Design Decisions

Resolves the OPEN and PROPOSED items in `~/Documents/gadget_speedrun_game_spec.md` (v1.0). The spec stays the source of truth for everything not listed here.

## Identity (decided 2026-12-23; overrides anything below or in the spec that disagrees)

**Gadget Get There is a routing game for speedrunners.** Everyone gets the same few gadget charges, and there are more good places to use them than charges to spend. The best route, run well, wins.

**Test for new ideas:** does it create a new decision about where to spend a charge? If not, leave it out.

- **Mastery:** routing first, execution second.
- **Gadgets:** Grapple, Dash Thruster and Launch Pad. Jetpack and Wingsuit are benched: no level hands them out, but their code and tests stay so they can come back once the first three are right.
- **Kit:** each level sets its gadgets and how many charges of each. No loadout picking.
- **Charges only save time.** Every level can be finished on foot, on a line that's fun in its own right.
- **Balance:** a gadget behaves the same on every level. If it's too strong on a level, change its charges or the geometry; change the gadget only if it's a problem everywhere.
- **Movement:** running is fast by default (13 m/s). No sprint and no stamina: charges are the only thing to budget. Slides, wall runs, wall jumps, mantles and tucks stay as they are until the new level shows what needs changing.
- **Skips:** 2-3 gates per level, passed in order. Between gates, anything goes. Gates give split times.
- **Falls:** back to the last gate (or the start) with the clock running and the charges you had there. No checkpoint setting. R restarts instantly.
- **Goals:** medals, your own ghost, and a developer ghost unlocked at gold. Shareable ghosts later. No online leaderboards.
- **Old records** are retired: they were set with movement that's gone.

**First level:** one new 20-30 s level. Kit: 2 zips, 1 dash, 1 pad. Two gates, about 7 spots where a charge clearly saves time, and at least one spot where two charges together save more than apart. The Crossing, Ascent and Gauntlet are hidden until reworked.

**It works if** after an hour of play two people have different best routes within about half a second of each other.

**Build order**
1. Movement: no sprint or stamina, 13 m/s running. **(built)** Then stop for a feel check.
2. Rules: level-set kits, ordered gates, one fall rule. **(built)**
3. The new level in plain blocks, played for an hour before any art. **(built, waiting for that hour)**
4. Splits, medals and the developer ghost. **(built; the developer run itself still to be set)**

## Platform & tech
- **Stack:** Vite + TypeScript + Three.js + Vitest, mirroring `../fps-go`. `npm run dev` locally; `npm run build` → static `dist/`.
- **Physics:** custom kinematic character controller with a fixed-tick sim (no physics library). Swept capsule vs. boxes, ramps, wedges. Banked curves are built from angled segments.
- **Input:** keyboard + mouse only (pointer lock). Gamepad and touch are out of scope.
- **Audience:** older kids / adults. The kids'-learning-game rules in `../CLAUDE.md` do not apply.

## Gadgets
- **Grappling hook:** attaches only to **predefined anchor nodes**, with aim assist (nearest anchor in a crosshair cone, within range, line of sight required; reticle highlight). **Pull + swing hybrid:** rope-length constraint plus a moderate reel-in. Release keeps velocity, plus a small capped boost. Hold LMB to stay attached; release LMB to detach. A miss fails softly.
- **Rollerblades:** **passive** low friction, extra slope acceleration, higher top speed, reduced turning grip; capped so there's no infinite gain on flat ground. **Hold LMB to tuck:** less drag and more downhill gain, very little steering.
- **Launch pad:** LMB **throws** a pad onto the ground surface under the crosshair (range-limited). **One active pad**; a new throw replaces it. The pad locks the camera's horizontal heading at throw time and launches along that heading at a fixed angle, keeping part of the player's horizontal speed. An invalid spot gives subtle feedback and no penalty.

## Run rules
- **Timer starts on first movement input** (WASD / Space / LMB). Mouse look does not start it.
- **Pause:** losing pointer lock (Esc, blur, tab hidden) is a **true pause**: sim and timer frozen, settings overlay shown, click to resume.
- **Medals:** shared gold/silver/bronze thresholds across checkpoint modes (placeholder 35/45/60 s, tune after playtesting).
- **PBs and ghosts:** stored separately per course + checkpoint mode. Each records the gadget used, and results label the mode.
- **Ghost:** one overall PB ghost per course + mode (not per gadget), labeled with its gadget.
- **Gadget switch while running:** 1–3 / Q / E queue the gadget for the next attempt (HUD shows "next: X"). `R` restarts immediately with the queued gadget.

## Presentation
- **Character:** abstract capsule-bot with a visor, procedural lean and squash/stretch.
- **Audio:** procedural Web Audio SFX (jump, land, grapple fire/attach, pad launch, checkpoint, finish, speed-scaled wind) **plus a simple procedural music loop**, with volume sliders for music and SFX.

## Build pacing
1. Phases 0–1 (skeleton, movement, camera, fall/respawn) → **check in for feel review**.
2. Phases 2–5 in one pass (course, run loop, gadgets, medals/PB/ghost, polish), verified in the browser and with Vitest.

## Made during the build
- **Course:** "The Crossing" drops from y 40 to y 10 over about 420 m, so downhill lines suit rollerblades. Big gaps are followed by long landings, so swing and launch speed carries.
- **Grapple feel:** reel 9 m/s with a 13 m/s² pull; release adds 2.5 m/s (capped at 30). The rope snaps if the course blocks the line.
- **Rollerblades:** push to 13 m/s on the flat. Pulling back brakes (14 m/s²), so speed stays controllable on narrow stones.
- **Falls:** besides the kill plane, a fall counts once you're 8 m below your last footing with nothing below and nothing along your arc. Never while on a rope.
- **After the finish:** the clock is frozen and the gadget is off. Coasting off an edge puts you back at the gate rather than discarding the result.
- **Gadget choice** is remembered between visits.

## Character abilities (built)
Separate from gadgets: they work whichever gadget is equipped.

**Slide (hold Shift)**
- At running speed (6 m/s or more), Shift starts a slide with a +3 m/s burst, at most once per ~1 s so it can't be spammed. Then low friction: momentum holds on the flat and grows downhill. Turning is limited.
- The slide ends when you let go of Shift or slow below 6 m/s. Below 6 m/s, Shift is a **crouch-walk** at 4 m/s.
- Sliding and crouching shrink the collision capsule to ~0.9 m, so you fit under low gaps. If there's no headroom you stay low until there is room to stand.
- Holding Shift in the air starts the slide on landing.
- **Jump out of a slide:** a normal jump that keeps full slide speed. No extra height.
- With rollerblades, a slide uses whichever friction is lower (slide or tuck). You can't slide while on a grapple rope.

**Mantle (hold Space)**
- Airborne, Space held, moving toward a ledge whose top is between waist height and about 1 m above your head: grab it and pull up in ~0.25 s.
- After the pull-up you keep ~60% of your horizontal speed, never less than running speed.
- Works on a grapple rope: a mantle ends the swing on the ledge.

**Course and feedback**
- The Crossing gets optional slide-under shortcuts and mantle-height ledges as faster lines. The existing routes stay possible without abilities, and the route-bot tests cover the new lines.
- Slide pose (leaning back, low) and a reach-and-pull-up mantle pose, plus slide hiss and grab-thud sounds. No new HUD elements.

## Fullscreen, gadget icons and 3-slot runs (built)

**Fullscreen**
- Play enters fullscreen as well as capturing the mouse.
- **First Esc pauses** (still fullscreen). **Second Esc** on the pause menu leaves fullscreen.
- Chrome/Edge: the Keyboard Lock API lets single Esc presses reach the game. Holding Esc ~2 s is the browser's own way out and always works.
- Safari/Firefox can't lock Esc: one press exits fullscreen. The game pauses and offers "Click to go fullscreen".
- If fullscreen is refused (e.g. embedded panes), play windowed with a small note.

**Gadget icons**
- Simple white line SVG icons: a hook on a rope, a skate, a pad with an up arrow. They replace gadget names in the HUD; names stay as tooltips and in menus.
- The current slot is highlighted, used slots are greyed and crossed out, and the rollerblade slot shows a countdown ring.

**3-slot runs on The Crossing** (replaces one gadget per run here; a one-gadget training mode can come back with the main mode)
- Each run has all three gadgets in a chosen order, each gadget exactly once.
- **Choosing the order:** at the start line, 1/2/3 puts that gadget in the first slot, swapping places with whatever was there. The pause menu has the same slots for clicking. The order locks when the clock starts.
- **One use each, then switch automatically** to the next slot:
  - **Grapple:** one swing, spent on release. Misses are free.
  - **Launch pad:** one launch. Re-throwing to adjust is free until it launches you.
  - **Rollerblades:** 5 s of rolling while on the ground. Air time doesn't count.
- When all three are used, finish on foot (abilities still work).
- A checkpoint respawn keeps the clock running and gadgets stay spent. R (a full retry) refills all three.
- **Personal best:** one PB (and one ghost) per level, whatever the checkpoint setting. The order used is saved with it and shown on the finish card. Existing one-gadget PBs are cleared.

## Picking gadgets (built)
- Click a gadget to put it in the next free slot; click it again, or click its slot, to take it out. Later slots move up. (This replaced drag and drop.)
- A run can carry 0–3 gadgets; with none you play on foot.
- At the start line, 1 2 3 add or remove gadgets the same way (Q / E no longer do anything).

## Rollerblades start on click (built)
- Rollerblades are off when they come up: you run normally and their 5 s doesn't count.
- The first click puts the skates on and starts the countdown. After letting go, holding click tucks as before.

## Gadget button is E (built)
- The gadget action moved from left click to **E**. (E no longer cycles gadgets; 1 2 3 add/remove them at the start line.)

## Gadget budgets with free switching (built)
Replaces "one use each, auto-switch in order".
- **Fixed budgets, the same on every level:** Rollerblades **5 s**, Grapple **x2** swings, Launch Pad **x1** launch.
  - Grapple misses are free; a swing counts on release.
  - Pad re-throws are free; the launch counts.
  - Blade seconds only run while the skates are on and you're on the ground.
- **Pick up to 3 gadgets before the run** (click to fill slots, Clear slots), as now. Slot 1 is in your hand at the start; slot order is the scroll order.
- **Switch freely mid-run, instantly:** the scroll wheel steps through the slots in order, wrapping and skipping used-up gadgets. 1/2/3 pick a gadget directly mid-run, and still add/remove gadgets at the start line.
- **Switching mid-action:**
  - Mid-swing: lets go of the rope, and the swing counts.
  - A thrown, unlaunched pad stays and still launches you, using its charge. Throw a pad, switch to blades, skate onto it.
  - Blades come off when you switch away. Switching back needs E again to put them on.
- **Running out:** the gadget stays in your hand, greyed, until you scroll. No auto-switch.
- **Checkpoint respawn:** budgets and the gadget in hand stay as they were; R refills everything.
- **Display:**
  - Menu gadget tiles show their budget ("5s", "x2", "x1").
  - The HUD shows remaining budget under each square ("3.2s", "x1", "x0"). The gadget in hand is highlighted, and its outline counts down.

## Slide jump burst and indicator (built)
- Jumping out of a slide that has lasted at least **1.0 s** adds **+2.5 m/s**.
- While sliding, a thin ring around the crosshair fills over that second. When full it turns bright cyan and glows, with a short chime.

## Grapple any surface (built)
- No more dedicated anchors. Hold E and the hook fixes to whatever surface is under the crosshair, if it's within **42 m** and the rope's path is clear. Floors, walls, undersides: anything. There's no aim assist.
- A glowing cyan ring marks where the hook would land, and the crosshair lights up, whenever the grapple is in hand with swings left.
- The Crossing floats gold **overhead beams, blocks and a ceiling** well above the path (out of jump reach) to swing from:
  - over the runway, the hops, the big gap, the left downhill and hub A;
  - across the central gap, over both bypass routes and the final ramp;
  - above the final corner.
- Ghost format v2 records where the rope is fixed; older ghosts are dropped (best times are kept).

## Space look (built)
- **Character:** an astronaut: white suit, gold mirrored visor, life-support backpack with twin tanks, orange suit stripe, glowing chest-panel lights.
- **Setting:** deep space instead of a blue sky. A galaxy band with dust lanes, purple and teal nebulae, about 6,000 twinkling stars, a ringed gas giant and a moon.
- **Space rocks:** about 160 tumbling asteroids around and below the course. They're kept at least 18 m from anything you can touch and are decoration only.
- **Meteors:** one streaks across the sky every few seconds.
- **Lighting and fog:** dark navy fog and a brighter, cooler light. Gameplay is unchanged.

## Auto-switch when used up (built)
- When the gadget in hand runs out, the next gadget (in slot order) with budget left takes over automatically. If none is left, you're on foot.
- Used-up gadgets can't be picked again: the scroll wheel skips them and 1/2/3 ignore them.

## Wall run and wall jump (built; a character ability, not a gadget)
- **Wall run:** airborne, moving at 7 m/s or more mostly along a near-vertical wall at your side, at least 0.8 m above any floor.
  - You run along the wall for up to **1.4 s**, at the speed you came in with.
  - Gravity drops to 15%, so you hold height. The body leans into the wall.
  - It ends when the wall runs out, time's up, you slow below 5 m/s, or you land.
- **Wall jump:** jump while wall running, or while touching a wall at your side in the air.
  - You kick off at 8 m/s away and 9.5 m/s up, keeping your speed along the wall.
  - Air steering pauses for 0.3 s so the kick carries you clear.
  - You can't run on or kick off the same wall twice in a row without landing or touching another wall.
  - Walls straight ahead are for mantling, not kicking.
- **Course walls:**
  - a test wall along the start runway's right edge;
  - one beside the big gap in section 2;
  - five overlapping walls zigzagging across the bypass void. The bot crosses it in about 43 s overall, against about 46 s for plain running.

## Jetpack and Dash Thruster in; rollerblades out (built)
- **Rollerblades removed** completely. Saved bests and gadget orders that included them keep everything else.
- **Jetpack: 3 s of fuel.**
  - Hold E to thrust upward: 40 m/s² before gravity, climbing at up to 8 m/s. It lifts off from the ground too, and you steer as normal.
  - Fuel only burns while thrusting. Flames show under the backpack tanks, with a roar.
- **Dash Thruster: x3.**
  - Press E for a burst the way you're going (or looking, if standing still): 22 m/s, or your speed plus 8 if that's faster.
  - A dash never starts by dropping. There's a 0.35 s cooldown between dashes, and the flames flash blue.
- **Keys:** 1 Grapple, 2 Jetpack, 3 Launch Pad, 4 Dash; still up to 3 per run. Default loadout: Grapple, Jetpack, Dash.

## Checkpoint respawns restore gadgets (built)
- Reaching a checkpoint saves each gadget's use and which gadget is in hand. A respawn there restores exactly that (replacing "spent stays spent").
- A respawn before any checkpoint restores the full starting loadout, with the clock still running.

## Wingsuit (built): the fifth and final gadget
- **Budget: 6 s of glide**, counted only while gliding. Key 5.
- **Controls:** hold E in the air to glide. It does nothing on the ground: jump first, or hold it as you run off an edge.
- **Steering:** you glide where you look.
  - Level: sink 2.2 m/s at 15 m/s.
  - Looking down dives: up to about 13 m/s more sink and 11 m/s more speed.
  - Looking up flares: slower and floatier. It turns toward the camera heading at 1.8 rad/s.
- Gliding never counts as a fall.
- **Look:** orange wing membranes spread wrist to hip, and the body pitches belly-down about its middle, with a whoosh.
- **Gadget set:** Grapple, Jetpack, Launch Pad, Dash Thruster, Wingsuit. You pick 3 of 5.

## F cycles gadgets (built)
- **F** steps to the next gadget in slot order, skipping used-up ones, the same as one scroll down. WASD stays for movement; R stays as retry.

## Wall run: lean away, hold height (built)
- The body leans **away** from the wall (feet on it, top tilted out), so it never sinks into the wall.
- At **9 m/s or more** along the wall, a wall run loses no height at all. The small rise at the start eases to level. Slower runs still sink gently.
- The bypass zigzag walls are taller (top +6 m, bottom −2 m), since chained kicks on fast runs now gain height.

## One use key per slot (built)
Replaces the gadget in hand, switching (scroll, F, 1–5 mid-run) and auto-switch.
- **E uses slot 1, Q slot 2, F slot 3** (rebindable). Slot order now decides which key a gadget is on.
- **1–5 add/remove gadgets at the start line only;** mid-run they do nothing, so a stray press can't wreck a run. The scroll wheel does nothing.
- **Using gadgets together:**
  - A **fresh press** of another gadget (with budget left) cuts the grapple rope: no release boost, the swing counts. Swing → dash, swing → glide, swing → jetpack in one press.
  - **Throwing a pad keeps the rope** (a throw doesn't move you). **Touching a pad while hooked** launches you and cuts the rope, no boost.
  - **Jetpack + wingsuit held:** the jetpack wins; the glide pauses without spending seconds and carries on when you let go of the jetpack.
  - **Hooking while the jetpack/wingsuit is held:** the hook takes and the held gadget pauses on the rope (held isn't a fresh press); it carries on once the rope comes off.
  - A dash during a glide fades back to glide speed (no special rule).
  - Gadgets tick in a fixed order (pad, grapple, dash, jetpack, wingsuit), whatever their slots, so the result never depends on slot order.
- **Aim previews** (hook marker, pad ghost) show for every gadget with budget left.
- **HUD:** each slot always shows its use key; a slot glows while its gadget works (hooked, thrusting, gliding, or just dashed/thrown). The start-line hint reads "1–5 add or remove gadgets · E / Q / F use them"; no hint mid-run. Menu slot cards are labelled E / Q / F.
- Saved bindings: an old custom "use gadget" key moves to slot 1; a key the player put elsewhere stays there, even if it's now a default.

## Keyboard look (built)
- **I J K L look up, left, down, right** (rebindable), alongside the mouse, so the game plays without a mouse.
- **Ramped:** a fresh press starts at a quarter of the full rate for fine aim and reaches the full rate (about 180°/s turning, 100°/s tilting) after 0.35 s.
- **Auto-level (on by default):** 0.6 s after letting go of up/down, the view eases back to the usual slight downward tilt. It never touches a tilt the mouse set.
- **Settings:** keyboard look speed (0.4–2×) and the auto-level toggle; invert look applies to keys too.
- Grapple aim assist only if playtesting shows keyboard aiming is too hard.

## Xbox controller (built)
- Through the browser's Gamepad API, alongside keyboard and mouse. Fixed mapping, not rebindable:
  - Left stick move (analog; the outer 8% counts as full), right stick look (squared response, then the keyboard-look ramp and auto-level).
  - A jump · B (hold) slide/crouch · RT slot 1 · LT slot 2 · RB slot 3 · View retry · Menu pause/resume.
- Triggers count past 30% travel; sticks have an 18% round deadzone.
- Browsers only allow fullscreen and mouse capture from a click or key, so Play is clicked once. Resuming with Menu plays on without capturing the mouse; the mouse then doesn't look.
- The browser only reports the controller after a button press on the page.
- Menus stay mouse/keyboard for now. Grapple aim assist only if stick aiming proves hard.

## Gadgets are chosen in the menu only (built)
- The 1–5 add/remove keys at the start line are gone, with their hint and Controls rows. Pick gadgets in the menu (Esc).
- Start-line hint: "E / Q / F use your gadgets"; with none chosen, "No gadgets · Esc to pick some". The info modal shows just the budget.

## Three levels and a level selector (built)
- **The Crossing** (downhill), **Ascent** (uphill) and **Gauntlet** (fast and flat). Each favours different gadgets; every level has a plain line any loadout can finish.
- **Ascent:** stair hops; an 8 m cliff (ramp round the right, three ledges to mantle, jetpack, or swing from a beam hung just out from the face so the rope clears the edge); a 12 m cliff (long ramp with a wall to run, or jetpack, or the grapple hauling you up the face); a last ramp to the finish. No wingsuit or pad shortcut: it's uphill.
- **Gauntlet:** two slide barriers (or round the ends); a 14 m gap down to an island (stones round the right, or dash/glide/pad/swing/wall-run); the plunge, a 14 m gap after a short kicker (ramp round the left, or a slide down the kicker into a slide-jump, or any gadget); a 24 m corridor between two walls (narrow bridge, or wall-run and kick across, swing, jetpack).
- **Selector:** a row of level cards above the gadgets in the menu, each with its best time and medal dot. Switching keeps the gadgets and puts you at the new start line (mid-run, it abandons the run). The last level played is remembered.
- Medal times scale from the bot's running time as on The Crossing (gold ≈ 0.69×, silver ≈ 0.86×, bronze ≈ 1.18×); placeholders until playtests.

## Controller: button labels and menu navigation (built)
- The game tracks the last device used (a key, a mouse click or a real mouse move vs. a controller button or stick). With the controller, every on-screen key label shows its button: RT / LT / RB on the gadget slots and hints, View for retry, Menu for pause/change gadgets. Actions with no button (ghost toggle) keep their key.
- Menus: D-pad or left stick moves to the next control that way, preferring ones in the same row (left/right) or column (up/down) and only then the nearest off to the side, so moves are predictable whatever the window size. Held, it repeats. Left/right adjusts a focused slider or dropdown; A presses; B goes back (gadget info → Controls → Settings), the same as Esc; Y opens a gadget's info. Each gadget is one stop: its small "i" button is skipped. A highlight ring marks the control (a class, so it shows even when the window isn't focused), and it returns to where it was when a pop-up closes.
- Play / Resume / Restart pressed with A resume like the Menu button (no fullscreen or mouse capture from a controller). Buttons held at that moment are ignored until let go, so A on Resume doesn't jump.

## Rebindable controller buttons (built)
- The Controls page has a **Controller** column. Jump, slide, the three slot buttons, retry and the ghost toggle each take one controller button; the movement and look rows show "Left stick" / "Right stick" (fixed). Menu always pauses and can't be bound (like Esc).
- Rebinding: press the cell (click, or A on the controller), then the button. Menu or Esc cancels, Backspace clears. A button already in use moves over, with the same note and row flash as keys. Saved apart from the keys (`gadget-get-there.pad-bindings`); Reset to defaults restores both.
- On-screen controller labels (RT / LT / RB…) follow the bindings. Menu navigation (D-pad/stick, A, B, Y) stays fixed.

## Choose your input; tuck; slide burst only on the jump (built)
- **Play with** (Settings → Controls): Mouse & keyboard, or Controller. The one not chosen is ignored in play (keys and mouse look don't act with the controller chosen; the controller does nothing, menus included, with keyboard chosen). Labels follow the choice. Esc still pauses, and the mouse still clicks menus (Play needs a click for fullscreen; with the controller chosen it doesn't capture the mouse). Pressing a controller button while set to keyboard shows a hint where to switch. Replaces automatic switching by last device used.
- **Tuck:** crouch held in the air pulls the legs up 0.5 m with the head where it was, so you clear 0.5 m more than a plain jump (the jump itself is no stronger). Letting go drops the legs back if there's room. Landing still holding crouch goes straight into a crouch or slide. Holding slide through a slide-jump tucks automatically. No mantle, wall run or wall jump while tucked.
- **Slide burst:** a slide no longer adds speed when it starts. Sliding 1 s stores a burst (+2.5 m/s, ring glows) used only by jumping out of that slide; standing up or dropping to a crouch loses it.
- Gauntlet's kicker before the plunge is steeper (18°, 4 m down over 12 m) so a slide down it carries a slide-jump across; a plain running jump still falls short (tested).

## Sprint (built): an ability, not a gadget
- **Toggle:** a press switches it on (with at least 20% stamina) and another switches it off. Top running speed 13 m/s instead of 10. It also switches off when stamina runs out, when you stop moving on the ground, and when you crouch or slide. It stays on through jumps.
- **Stamina:** 4 s of sprinting when full, drained only while sprint-running on the ground; refills from 0.6 s after sprint stops, empty to full in 3 s. A thin upright bar just right of the crosshair shows it while sprinting or refilling, filling from the bottom (cyan while sprinting, red below 20%).
- **Sprint jumps cost stamina:** stamina doesn't drain in the air (so gliding, jetpack and falls don't burn it), so each jump while sprinting costs 0.18 of the bar up front, about what running through its ~0.73 s airtime would. Hopping on every landing drains it like running. A jump out of a full slide has already paid for its burst and costs nothing more.
- **Defaults:** Shift sprints and C crouches/slides on the keyboard; clicking the left stick sprints on the controller. A saved crouch still on the old Shift default moves to C; one the player changed stays. A controller save from before sprint gets L3 for it if that's free.
- A sprint press waits for the next sim tick, so on fast displays a toggle is never dropped.

## Slides: flat or downhill only (built)
- A slide only starts on flat or downhill ground; heading up anything steeper than about 2° along your travel, crouch is a crouch-walk. A slide that runs onto a climb ends in a crouch. Banked curves count as flat (their tilt is sideways).
- Flat: friction 1.2 m/s² (was 2.5), so a slide keeps most of its speed (10 m/s is still ~8.8 after a second).
- Downhill: a slide gets 0.35 of gravity along the slope (was 0.9): a slight gain, about +0.6 m/s² on 12°.
- Gauntlet's plunge is now crossed by sprinting in, sliding the kicker and slide-jumping (the route bot learned to sprint); a running jump, even sprinting, still falls short.

## Uphill slides; sprint you can see (built)
- Slides work uphill again: the slope pulls 0.9 of gravity against you (plus friction), so the slide slows steadily and keeps going right down to 1 m/s, then you're crouching (it never slides back down). Flat and downhill stay as before (1.2 m/s² friction; 0.35 of gravity downhill).
- Sprinting shows: the view widens 7°, the astronaut leans further forward and pumps its arms, faint cyan streaks flicker at the screen edges, and a » marker by the stamina bar lights up. All ease in and out; the effects rest while paused.

## Slides start from a sprint; a bigger, forward slide-jump (built)
- A slide only starts at sprint speed (12.5 m/s or more); slower, crouch is a crouch-walk. Once going it lasts down to 6 m/s (uphill, down to a stop).
- Sprint stays on through a slide: no stamina spent or refilled, so you come out of a slide still sprinting. Crouch-walking still ends sprint.
- Slide-jump burst: +4.5 m/s (was 2.5), added the way you're steering (straight on with no steer). Letting go of slide up to 0.15 s before the jump still gets it. The view punches 8° wider for the burst.
- Speed streaks toned down (fainter, nearer the edges).
- The Crossing's slide line sprints down the last ramp first.

## The slide burst comes when the slide ends (built)
- A slide of 1 s or more ends with its burst (+4.5 m/s the way you're steering) however it ends: jumping out, letting go and standing up, or sliding off an edge. Only a slide that slows into a crouch-walk loses it. One burst per slide.
- Replaces "only a jump out of the slide uses it" and the 0.15 s let-go grace (no longer needed). Renamed slide-jump → slide burst in the code (config `slideBurstMinSeconds`, `slideBurstSpeed`).

## Slide bursts are capped and cost stamina (built)
- Chaining slides could add ~3 m/s every second, without limit. Now a burst lifts you to at most 17.5 m/s (sprint speed + the burst), so chains level off.
- Each burst costs 25% of sprint stamina and needs that much in the bar; refilling pauses briefly after it. Already at the ceiling or short of stamina: no burst, nothing spent.
- The ready ring only glows, and the chime only plays, when a burst is actually available.

## Crouch is a toggle (built)
- Press crouch/slide once to crouch or slide, again to stand, so a finger is free for jump mid-slide. A jump lets go (you come out of a slide standing; the burst still fires), as does landing after a tuck switched on in the air, and a respawn. Sliding off an edge keeps it on, so you land still sliding.
- Settings → Controls → Crouch / slide: Toggle (default) or Hold (the old way). Both devices.
- The toggle lives in the input layer (`src/input/crouchToggle.ts`); the sim still takes crouch as held, so tests and route bots are unchanged.

## Menu layout (built)
- Top to bottom: **Play with** dropdown (Mouse & keyboard / Controller, moved out of Settings), **Level** dropdown (each option shows the level's best and medal; replaces the level cards), then the loadout: the five gadgets in a panel on the left (about three quarters of the width) and the three slots stacked on the right with Clear slots under them (one column on narrow screens). Then the hint, the personal best, Play, and Settings.
- Controller moves: among controls about as near as the nearest in that direction (within 90 px, the next row or column), the one most directly in line wins, so moves land sensibly across the two-column layout.

## Play-with toggle; level picker with previews (built)
- Play with is a two-button toggle (Mouse & keyboard | Controller), the active one lit.
- Level is a button showing the current level and best; it opens a picker with a card per level: a rendered preview (drawn once on first open, in a throwaway renderer, from up behind the start looking down the course, with the finish gate), your record (time, medal, date, gadgets, checkpoints off if so) and the gold/silver/bronze times. Pick a card to switch; ×, the backdrop, Esc or B closes. Controller: the picker is navigated like any menu.

## Level fly-throughs (built)
- Hovering a level card (or the controller's highlight on it) plays a live fly-through over its still picture: the camera flies 7 m above a smooth path from the start through each checkpoint to the finish, eased, in 9 s, on a loop, looking a little ahead. Leaving the card shows the still again.
- One small renderer (480×270) holds every course while the picker is open and is freed when it closes, so play isn't slowed.

## City at night (built; the default world)
- Settings → Graphics → World: City at night (the default) or Space. Same courses and physics; only the look changes. Built on the city-reskin branch and merged into main; the notes below follow it as it grew.
- **Sky:** near black overhead, violet, a magenta-orange dusk glow at the horizon, faint stars. Purple haze.
- **Skyline:** ~500 towers around and below the course (kept 24 m clear of it), muted so it sits back: about 1 in 7 windows lit, dim and desaturated, dark windows close to the wall colour, and fewer, dimmer neon crowns. Glowing orange streets in a 46 m grid 160 m down. The buildings under the course keep the livelier windows.
- **Buildings under the course:** every flat platform and stepping stone gets a window-lit building down to the street. First for looks only; solid since "Solid buildings" below.
- **Course pieces:** first neon (glowing cyan grid roofs, teal glass ramps, magenta-edged glass walls); now a real city, see "City: billboards, brick and concrete" below.
## Grapple aim assist with the controller (built)
- Playing with the controller: with nothing to hook under the crosshair, the grapple takes the hook point nearest to it within 7°; with a wall or floor under it, a grapple beam within 4° still wins (beams are almost always what you meant). Searched in rings of directions round the crosshair; the innermost ring with a hit wins, beams counting as a little nearer.
- The hook marker shows the assisted point, so you see exactly where it will catch.
- Only the grapple is assisted (its own aim in the session input); the launch pad throws where you point. Mouse and keyboard are unchanged.

## Crouch pressed in the air slides on landing (built)
- Toggle mode: a crouch press in the air tucks (as before), then stays on through the landing, so you land straight into a slide, if you're at slide speed (12.5 m/s); slower, it lets go and you land standing. Replaces "landing after an in-air tuck lets go". Decided once per press: a later landing (sliding off an edge) doesn't let go.

## Menus take both devices (built)
- In the menus the controller always works (navigate, A, B, Y), whatever Play with says, and so does the mouse. Using one picks it: a controller button switches to Controller, a keyboard key (not Esc, not one being captured for rebinding) to Mouse & keyboard; mouse clicks don't switch, so a controller player can still click Play for fullscreen. The toggle shows the result and it's saved.
- In play, the device not chosen is still ignored. Replaces the "Controller detected" hint.

## Grapple is a zipline; one visible kill boundary (built)
- **Zipline, any direction:** hooking any surface (above, level or below) pulls you straight at it while held: up to 22 m/s, reaching it quickly (70 m/s²), gravity held off. Let go any time to fly on with your speed plus the release boost; arriving (within 2.2 m) or being blocked for 0.15 s ends the zip with your speed carrying on. The zip aims 1.2 m out from the surface (under a beam you arrive below it; at a wall, just short; on a floor, onto it). Hook points nearer than 3 m (the floor at your feet) are looked past. Replaces the reeling pendulum swing.
- **Falls:** the hidden early check (8 m below your last footing over nothing) is gone; the only fall is the kill boundary, 25 m below the course's lowest point (now its true lowest point, not a bounding sphere). So you can dip far below platforms and recover (jetpack, zip, glide).
- **Kill boundary drawn:** a red hazard grid at that height, following the player, faint from high up and brighter as you near it, pulsing slightly, fading out at its edges.
- The Crossing's second bypass beam moved up and on (y 47, z −268) so a zip to it, let go just before, carries onto the next platform. Route tests retuned.

### City backdrop calmed further
- ~220 skyline towers (was ~500), at least 45 m from the course unless far below it. Near the course, towers stay at least 14 m below the nearest rooftop, so the course looks out over open sky; only towers 200 m+ away may rise above it.
- Windows: background ~1 in 12 lit, dim and grey; the buildings under the course ~1 in 6, softer than before. Haze starts sooner (90–560 m), so distant towers fade into the purple.

### City dressing and life (built, city-reskin)
- **Tower cranes:** each grapple beam is a crane jib: a yellow lattice mast down to the street at whichever end has nothing of the course below it (neither: the jib floats), an operator's cab with a lit window, and a counter-jib with its weight. Look only.
- **Helipads:** a yellow-ringed H painted on each checkpoint rooftop, just ahead of the respawn spot.
- **Flying traffic:** 18 lanes of cars along the street lines, 25–110 m below the streets of the courses' area, white headlights and red tail-lights, 18–40 m/s, wrapping round.
- **Aircraft lights:** red lights blinking together on the tallest skyline towers and on crane tops.
- **Level picker:** previews and fly-throughs draw the current world (city: colours, light, haze, dusk sky, buildings, cranes and helipads); changing the world redraws them.

### City runner (built; replaced by "The courier" below)
- In the city the player is a courier in a fitted navy tech suit with cyan and magenta trim, a close helmet with a glowing visor band, and a slim pack with twin nozzles; the astronaut stays for Space. Same pivots and run cycle, so every pose (run, tuck, slide, wall-run lean, mantle, glide) works on both; the jetpack flames and wingsuit attach to each body's own mounts. The ghost follows the world too. Changing the world swaps the body without a reload. Look only: the capsule is unchanged.

### City: billboards, brick and concrete (built)
- Nothing on the course glows in the city; the neon is in the skyline. Roofs are weathered concrete with faint paving seams and pale parapet edges, ramps steel, water-tower stones brick, crane beams yellow.
- **Thin walls are billboards:** a made-up advert on each face (noodles, soda, metro, pizza, radio, coffee; neighbouring boards differ), a steel frame, lamps along the top, and poles down to the street where nothing of the course is below. **Thick walls are brick.**
- The streets far below are dimmer and patchier, with some blocks run together, so they don't read as a grid.
- The game and the level previews build course pieces the same way (`PieceKit`). Look only: every piece keeps its box.

### Controller in the settings (built)
- Up and down move row by row through every setting: a control inside a label counts as its whole row, so checkboxes and dropdowns at the right of their rows are reached and A toggles them.

### GitHub Pages
- Pushing main deploys it to https://eric-birdsall.github.io/gadget-get-there/. While the city reskin lived on its own branch it was also published under /city/; that ended with the merge.

## No sprint, no stamina (built)
- Running speed is 13 m/s (was 10, or 13 sprinting). The sprint key and button, the stamina bar and all its costs are gone. Replaces every sprint and stamina rule above.
- A slide still starts at 12.5 m/s, so from a full run. Its burst is limited only by the 1 s of sliding and the 17.5 m/s ceiling.
- The old sprint lean, arm pump and wider view now come with a full-speed run. The speed streaks show only when you're going faster than you can run (burst, dash, zip, launch).

## Kits, gates and one fall rule (built)
Replaces picking gadgets, fixed budgets and the checkpoint setting.
- **Kit:** each course lists its gadgets and charges (`kit`), in slot order. The menu shows them; pressing one opens its info. `USAGE_CONFIG` is now only the default for tests.
- **Gates** (`gates`, once checkpoints) count only in order, and the finish only counts after all of them. Going through a later one says which gate was missed. Frames are cyan for the next gate, green once passed.
- **Falls** always go back to the last gate (or the start) with the clock running and the charges you had there.
- Records are version 3, so older bests and ghosts are dropped. Saved tunings are dropped too: they stored every number, so an old one would put running back to 10 m/s.
- The Crossing, Ascent and Gauntlet are out of `COURSES`; their files and route tests stay, on an interim kit.

## Crosstown, the first routing level (built in plain blocks)
- Kit: 2 zips, 1 dash, 1 pad. Five spots, needing six charges to do them all, so at least two go unspent on:

| Spot | On foot | With charges |
|---|---|---|
| The climb, 6.5 m up | ramp round the right | zip, or pad and mantle |
| The gap, 26 m | round the left | zip or pad |
| The hop, 19 m | round the right | dash, zip or pad |
| The canyon, 75 m (first 55) and 17 m down | a long way round the left | a zip and one other charge |
| The drop, 28 m and 11.5 m down | ramp down the right | dash, zip or pad |

- `crosstown.test.ts` runs a bot over every way of spending the kit (first version, before "Canyon widened" below): about 32 s on foot, each single charge saves roughly 2.2-3.7 s, and the best five routes land within about 0.9 s of each other (17.3-18.2 s). The bot is a guide to balance, not proof of it: people take corners and skips it never tries.
- Medal times are placeholders until there's a developer run.

## Splits, medals and the developer ghost (built)
- **Splits:** each gate shows the time there and how far ahead (green) or behind (red) of the run being raced; the finish card lists them. A fall keeps them, a retry clears them. Bests save theirs; bests from before splits show times without a comparison until they're beaten.
- **Developer run:** `src/course/developer/<level>.json` (time, splits, ghost). Under `npm run dev` the menu has "Set as developer run", which saves your best there; commit it to ship it. It refuses while the physics tuning is changed. A test fails if the level's gates or finish no longer match the saved run.
- **Medals** come from it: gold 1.1x the developer's time, silver 1.3x, bronze 1.7x, rounded up to the half second. At a 19 s developer time that's 21 / 25 / 32.5, about the placeholders, with bronze near a clean run on foot. No medal times to set by hand.
- **Developer ghost** (gold-tinted) unlocks with a gold on that level. The ghost key and Settings step through your best, developer and off; only one shows at a time, and splits compare with that one (with the ghost off, your best).
- If a faster developer run is set later, the medal times tighten, so a gold can become a silver and lock the ghost again.

## Solid buildings (built)
- The building under each rooftop is solid (`src/course/buildings.ts`): the same boxes are drawn and collided with. Fall short of a gap and you hit the wall and slide down it, instead of dropping through. You can wall-run, wall-jump and zip on them like any wall.
- Same physics in both worlds, so in Space they're drawn as plain dark pillars.
- The kill boundary is still measured from the course pieces, not the buildings.
- Skyline towers stay for looks only. Any within 110 m of the course now stop 3 m below the kill boundary, so a fall ends before you could pass through one. Not made solid: landing on a low roof would strand you.
- Checked with the bot: the same 110 Crosstown routes run clean, none changed by more than 0.01 s.
- Found on the way, and true before this too: one zip at the edge of the canyon's far roof crossed it alone. Closed below.

## Canyon widened (built)
- 55 m became 75 m; everything after it moved 20 m on, and the way round is longer to match. That's the narrowest (to about 2 m) that stops one zip even off a slide burst; a test tries it from a run and a burst, at many moments and aim points.
- Crossing now takes a zip plus the dash or the pad. Pad + dash alone no longer reaches.
- Bot times: 34 s on foot, best five 18.7-20.1 s. One of those five skips the canyon altogether, which none did before.
- Placeholder medals moved to 22 / 26 / 34 s.
- Best times and ghosts from the shorter canyon aren't comparable, so they're dropped (records v4).

## The courier (built): the city's player
- Replaces the navy runner, whose limbs were single rigid rods. Now a night courier: hi-vis orange shell with the hood up, goggles and a neck gaiter, charcoal joggers, pale trainers and a slim roll-top pack with the thruster nozzles. Orange because it stands out against the dark blue city; no visible face, so it's anybody.
- Made in code (`src/render/courier.ts`), no model files: parts are lofted from cross-sections and skinned to a 17-bone skeleton. Feet follow targets solved with two-bone IK, so knees and ankles bend properly.
- Own poses for sprint, leap, tuck, slide, crouch, mantle, wall run and glide. On a zip the right arm reaches along the rope, and the rope comes from the hand.
- Look only: the capsule and physics are unchanged. The ghosts wear it too. Space keeps the astronaut.

## Turn speed on the pause screen (built)
- The sliders sit on the pause menu itself, not in Settings, so they're quick to change between runs (or mid-run: Esc, adjust, Resume). Saved per player.
- Only the ones for the device being played with show: Mouse and Look keys, or Right stick. The controller has its own speed now; it starts from the keyboard's, which it used to share.
- They go slower than before (mouse from 0.1×, keys and stick from 0.2×). Defaults are still 1× until playtesting picks better ones.

## Music (built; replaces the procedural loop)
- Seven tracks in `src/audio/music/`: Above the Canopy, Gravity Let Go, Indigo Rooftops, Midnight Ascent, The Rooftop Gambit, The Rooftop Line and The Rooftop Swing. They're shuffled: all seven play before any repeats. To add one, put it there and give its first and last beats in `audio.ts`.
- Each comes in on the beat the last one ends, over its ring-out.
- It plays on through retries and falls, and holds its place while paused. The Music slider sets its volume.
- Each file is about 4 MB: the first is fetched as the page loads, each other one shortly before it's due. If one can't load, the game plays on without it.

## Practice (built)
- Practice, on the pause menu, opens the level from above. Click any surface to start there; drag from it to choose the way you face (otherwise, along the course). The controller picks a surface and starts at its middle.
- Restart (R, or the menu) and falls both go back to that spot, facing the same way, with every charge. Falls don't use the gates: the point is to repeat one bit.
- Nothing is timed: no clock, splits, ghost, finish or records. "Back to timed runs" leaves it, and so does changing level. The spot isn't saved between visits.

## Five more routing levels (built in plain blocks)
- Switchback (zigzags), Uptown (three climbs, two pads), Downtown (three drops, two dashes), Billboard Row (two free wall runs, one of each charge) and Ring Road (the long one, round three sides of a block, three zips and a canyon). They follow Crosstown in the level picker; Crosstown is unchanged.
- They're made from Crosstown's spots, turned into blocks (`blocks.ts`): climb, gap, hop, canyon, drop, and a new one, the wall: a gap with a billboard along it, which a clean wall run crosses for free. A level is a list of blocks in `cityLevels.ts`, so another is quick to add.
- The course can turn a quarter at any island. Every corner has a gate, so a corner can't be cut past.
- The way round on foot swaps sides at each block, and is on the outside of every turn, so it never blocks a flight.
- Each level's test runs every way of spending its kit: each charge has to work wherever it's meant to and save 1.5-4.5 s (the canyon's two, up to 8), and the best five routes have to be within 1.5 s of each other.
- Medal times are placeholders from the bot's times until there are developer runs.

## The speed bot (built)
- The first route bot runs at 13 m/s between charges. A player then did Crosstown in 13.141 s, against its best of about 18.7, by carrying speed: sliding on landing instead of running, and jumping the hop and the drop for free. That takes about 21 m/s off the edge, which a zip, dash or pad gives you.
- The speed bot (`speedBot.ts`) plays that way, and searches: at each block it tries every way past at many timings, from the best few ways of getting there. It does that player's line in 13.67 s. The old bot stays, for the ways round on foot and what each charge is worth at running pace.
- Best times it found: Crosstown 11.62, Switchback 10.48, Uptown 17.31, Downtown 13.84, Billboard Row 17.46, Ring Road 18.58. It only tries a grid of timings along the middle of the course, so a player can still beat it.
- **Five of the six hold up at speed:** the best five ways of spending the kit are within 1.5 s. The `*.speed.test.ts` files check this.
- **Crosstown doesn't, and that's kept on purpose** (the player's call, December 2026): a fast line to discover. Dash the hop at speed, and one zip crosses the canyon (it was meant to take two charges), which leaves a zip and a pad for the climb and the gap: 11.6-11.8 s, and nearly 2 s better than anything else. Its test checks that the shortcut still works, instead of that the routes are close.
- Every gold time is far slower than these, so the placeholder medals are too easy for this kind of play. Developer runs will fix that.

## Shockwave grenade (tried, benched; the launch pad is back)
It replaced the launch pad on Crosstown for a while. The launch pad has its place in the kit back, and Crosstown its 75 m canyon and 22/26/34 s medals. The grenade's code, visuals, sounds, tests and the route bot's grenade throws (`bomb` waypoints) are kept, like the jetpack's and wingsuit's, but no level uses it.

**How it works.** Throw it at any surface, walls included. It sticks, and after a fuse pushes you directly away from it, on top of your speed: underfoot is up, behind you is on, ahead of you is back. An arrow shows the launch you'd get. A blast that misses you is free.

**Where the numbers ended up** (`SHOCKWAVE_CONFIG`): 27 m/s anywhere within 5.5 m (about 14 m up from underfoot), at most 34 m/s sideways, 0.5 s fuse.

**What was learned**
- Power: 19 m/s (about 7 m up) felt weak. Doubling the height and distance means multiplying the speeds by the square root of 2, not by 2.
- Height: pushing as if from 1.5 m below the surface (`depth`) sends you more up than along. With it, a blast within 2 m of your feet gets you up the 6.5 m starting wall; without it, it had to be almost exactly underfoot.
- Fuse: Fortnite's goes off on landing, but at 13 m/s that's nearly always in front of you, throwing you back. 0.3 s, 1 s and 0.5 s were tried; no delay was settled on. At 0.5 s you throw about 9 m ahead at a full run.
- Long throws have to be lobbed to land at the crosshair, or they fall well short.

**The unsolved problem: grenade plus dash.** At full power, that pair crosses the canyon and lands at about 40 m/s, and a plain jump then clears the final drop too. That's about 5 s better than the bot's usual grenade-and-dash crossing, so it would probably be the only route worth running.
- Widening the canyon to 89 m (with the way round moved in to x -28) didn't stop it: the speed carries over the landing.
- 75% of the height and distance made it rare, only after a fast approach (13 of about 1,900 tries, from 212). 75% of the launch speed ended it, but also ended grenade plus dash as a way across, with little more height than the original.
- Not tried: an obstacle on the roof after the canyon, or a lower sideways limit with the height kept.

**Before bringing it back:** solve that and test for it (carry on after the landing, from approaches up to 24 m/s; checking only where you land misses it), settle the fuse, re-time Crosstown's routes, and raise the records version.

## Grayscale menu and courier (built)
- The menu, its pop-ups and the finish card are black, white and grays only: no gradients, glows or panels, one typeface, thin lines, and one solid white button per screen. The city behind goes gray too while the menu is open.
- Without color, medals are named in words, and the finish card's splits are bright when ahead and dim when behind, with their signs.
- In play nothing changes color: the HUD, the ahead/behind splits, the gadget markers and the city keep theirs, because there they tell you something.
- The courier is the same model in grays: a pale jacket (it has to stand out against the dark city, as the orange did), charcoal joggers, a near-black pack, white trainers and reflective bands. Ghosts keep their blue and gold.
