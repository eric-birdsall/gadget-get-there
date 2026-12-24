import { chargesLabel, gadgetDefinition } from '../gadgets/registry';
import type { GadgetId, KitItem } from '../gadgets/types';
import { type Settings, saveSettings } from '../storage/settings';
import { Action, type Bindings, MAX_KEYS_PER_ACTION, USE_ACTIONS, device, keyName, useKeysName } from '../input/input';
import { keyLabel } from '../input/keyNames';
import { PAD_BINDABLE, PAD_BUTTON_NAMES, PAD_RESERVED, type PadBindings, type PadButton } from '../input/gamepad';
import { bindKey, bindPadButton, clearKey, clearPadButton, defaultBindings, defaultPadBindings, saveBindings, savePadBindings } from '../storage/bindings';
import type { CourseDefinition, MedalThresholds } from '../course/types';
import type { Medal } from '../game/medals';
import type { PracticeSpot } from '../game/practice';
import type { Box } from '../sim/collision';
import { formatTime } from './hud';
import { GADGET_ICONS } from './icons';
import { PracticeMap } from './practiceMap';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export interface MenuHandlers {
  play: () => void;
  restart: () => void;
  /** Practise from a spot, or go back to timed runs (null). */
  practice: (spot: PracticeSpot | null) => void;
  /** The level being played, for the practice map. */
  practiceCourse: () => { course: CourseDefinition; pieces: readonly Box[] };
  tuning: () => void;
  settingsChanged: () => void;
  bindingsChanged: () => void;
  /** Switch to another level (mid-run this abandons the run). */
  selectLevel: (id: string) => void;
  /** A preview picture of each level, by id (drawn on first use). */
  levelPreviews: () => Map<string, string>;
  /** A live fly-through player for the levels (made when the picker opens, freed when it closes). */
  createFlyThrough: () => LevelFlyThrough;
}

/** Plays a level's fly-through in a host element. */
export interface LevelFlyThrough {
  play(levelId: string, host: HTMLElement): void;
  stop(): void;
  dispose(): void;
}

/** A level in the selector. */
export interface LevelEntry {
  id: string;
  name: string;
  best: number | null;
  medal: Medal | null;
  thresholds: MedalThresholds;
  /** The developer's time, if there is one; shown once gold unlocks it. */
  developer: number | null;
  developerUnlocked: boolean;
  /** What every run gets. */
  kit: readonly KitItem[];
  /** When the personal best was set (epoch ms), if there is one. */
  bestDate: number | null;
}

/** The Controls page, in groups. Debug keys stay off it. */
const CONTROL_GROUPS: { title: string; rows: [Action, string][] }[] = [
  {
    title: 'Movement',
    rows: [
      [Action.Forward, 'Forward'],
      [Action.Back, 'Back'],
      [Action.Left, 'Left'],
      [Action.Right, 'Right'],
      [Action.Jump, 'Jump · mantle · wall run'],
      [Action.Crouch, 'Slide / crouch'],
    ],
  },
  {
    title: 'Look',
    rows: [
      [Action.LookLeft, 'Look left'],
      [Action.LookRight, 'Look right'],
      [Action.LookUp, 'Look up'],
      [Action.LookDown, 'Look down'],
    ],
  },
  {
    title: 'Gadgets',
    rows: [
      [Action.UseSlot1, 'Use slot 1'],
      [Action.UseSlot2, 'Use slot 2'],
      [Action.UseSlot3, 'Use slot 3'],
    ],
  },
  {
    title: 'Run',
    rows: [
      [Action.Retry, 'Retry'],
      [Action.ToggleGhost, 'Switch ghost'],
    ],
  },
];

/** The controller column for rows the sticks handle. */
const STICK_ROWS: Partial<Record<Action, string>> = {
  [Action.Forward]: 'Left stick',
  [Action.Back]: 'Left stick',
  [Action.Left]: 'Left stick',
  [Action.Right]: 'Left stick',
  [Action.LookLeft]: 'Right stick',
  [Action.LookRight]: 'Right stick',
  [Action.LookUp]: 'Right stick',
  [Action.LookDown]: 'Right stick',
};

const actionLabel = (a: Action) => CONTROL_GROUPS.flatMap((g) => g.rows).find(([x]) => x === a)?.[1] ?? a;

type NumberKey = 'sensitivity' | 'keyLookSpeed' | 'padLookSpeed' | 'fov' | 'musicVolume' | 'sfxVolume';
type BoolKey = 'invertY' | 'autoLevel' | 'shadows';

const times = (v: number) => `${v.toFixed(2)}×`;
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** The pause/start overlay: shown whenever the mouse isn't captured. */
export class Menu {
  private readonly overlay = el('overlay');
  private readonly note = el('menu-note');
  private readonly playButton = el<HTMLButtonElement>('play');
  private levels: LevelEntry[] = [];
  private currentLevel = '';
  private previews: Map<string, string> | null = null;
  private flyThrough: LevelFlyThrough | null = null;
  private kit: readonly KitItem[] = [];
  private kitKey = '';
  /** Each action's key buttons on the Controls page. */
  private readonly bindEls = new Map<Action, HTMLButtonElement[]>();
  /** Each bindable action's controller button on the Controls page. */
  private readonly padEls = new Map<Action, HTMLButtonElement>();
  /** The binding button waiting for a key (or, `pad`, a controller button), if any. */
  private capture: { action: Action; index: number; pad: boolean } | null = null;
  private takenTimer = 0;
  private readonly practiceMap = new PracticeMap(el('practice-map'), () => (el<HTMLButtonElement>('practice-start').disabled = false));

  constructor(
    private readonly settings: Settings,
    private readonly bindings: Bindings,
    private readonly padBindings: PadBindings,
    private readonly handlers: MenuHandlers,
  ) {
    this.playButton.addEventListener('click', handlers.play);
    el('restart').addEventListener('click', handlers.restart);
    el('practice').addEventListener('click', () => this.openPractice());
    el('practice-end').addEventListener('click', () => handlers.practice(null));
    el('practice-close').addEventListener('click', () => this.closePractice());
    el('practice-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closePractice();
    });
    el('practice-start').addEventListener('click', () => {
      const spot = this.practiceMap.spot;
      if (!spot) return;
      this.closePractice();
      // A copy: moving the marker later mustn't move the spot being practised.
      handlers.practice({ pos: spot.pos.clone(), yaw: spot.yaw });
    });
    el('tuning').addEventListener('click', handlers.tuning);
    el('open-settings').addEventListener('click', () => this.showSettings(true));
    el('menu-level').addEventListener('click', () => this.openLevels());
    el('level-close').addEventListener('click', () => this.closeLevels());
    el('level-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeLevels();
    });
    el('close-settings').addEventListener('click', () => this.showSettings(false));
    el('open-controls').addEventListener('click', () => this.showControls(true));
    el('close-controls').addEventListener('click', () => this.showControls(false));
    this.buildControls();

    el('info-close').addEventListener('click', () => this.closeInfo());
    // A click on the dimmed backdrop (outside the card) closes it too.
    el('info-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeInfo();
    });

    this.slider('set-sensitivity', 'sensitivity', times);
    this.slider('set-key-look', 'keyLookSpeed', times);
    this.slider('set-pad-look', 'padLookSpeed', times);
    this.checkbox('set-auto-level', 'autoLevel');
    this.slider('set-fov', 'fov', (v) => `${v}°`);
    this.slider('set-music', 'musicVolume', percent);
    this.slider('set-sfx', 'sfxVolume', percent);
    this.checkbox('set-invert', 'invertY');
    this.checkbox('set-shadows', 'shadows');
    const ghost = el<HTMLSelectElement>('set-ghost');
    ghost.addEventListener('change', () => {
      this.settings.ghost = ghost.value;
      this.changed();
    });
    const theme = el<HTMLSelectElement>('set-theme');
    theme.value = settings.theme;
    theme.addEventListener('change', () => {
      this.settings.theme = theme.value;
      this.changed();
    });
    const crouchMode = el<HTMLSelectElement>('set-crouch');
    crouchMode.value = settings.crouchMode;
    crouchMode.addEventListener('change', () => {
      this.settings.crouchMode = crouchMode.value;
      this.changed();
    });
    // Play with: two buttons, one lit.
    for (const b of el('input-toggle').querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('click', () => {
        if (this.settings.inputMode === b.dataset.mode) return;
        this.settings.inputMode = b.dataset.mode!;
        this.syncInputToggle();
        this.changed();
      });
    }
    this.syncInputToggle();
  }

  private changed(): void {
    saveSettings(this.settings);
    this.handlers.settingsChanged();
  }

  private slider(id: string, key: NumberKey, format: (v: number) => string): void {
    const input = el<HTMLInputElement>(id);
    const output = input.nextElementSibling as HTMLOutputElement;
    input.value = String(this.settings[key]);
    output.textContent = format(this.settings[key]);
    input.addEventListener('input', () => {
      this.settings[key] = Number(input.value);
      output.textContent = format(this.settings[key]);
      this.changed();
    });
  }

  private checkbox(id: string, key: BoolKey): void {
    const input = el<HTMLInputElement>(id);
    input.checked = this.settings[key];
    input.addEventListener('change', () => {
      this.settings[key] = input.checked;
      this.changed();
    });
  }

  /** The ghosts there are to race on this level, and the one picked (also after the G key). */
  setGhosts(modes: readonly string[], current: string): void {
    const names: Record<string, string> = { best: 'Your best', dev: 'Developer', off: 'Off' };
    const select = el<HTMLSelectElement>('set-ghost');
    select.replaceChildren(...modes.map((m) => new Option(names[m], m)));
    select.value = current;
  }

  /** Dev server only: a button that makes your best the developer's run; null hides it. */
  setDeveloperButton(label: string | null, save: () => void): void {
    let b = document.getElementById('save-developer') as HTMLButtonElement | null;
    if (!b) {
      b = document.createElement('button');
      b.id = 'save-developer';
      b.className = 'small';
      el('pbs').after(b);
    }
    b.classList.toggle('hidden', label === null);
    b.textContent = label ?? '';
    b.onclick = save;
  }

  /** The level's kit: a card per gadget with its key and charges; pressing one opens its info. */
  setKit(kit: readonly KitItem[]): void {
    const key = kit.map((k) => `${k.gadget}${k.charges}`).join() + useKeysName(this.bindings);
    if (key === this.kitKey) return;
    this.kitKey = key;
    this.kit = kit;
    el('menu-gadgets').replaceChildren(
      ...kit.map((item, i) => {
        const g = gadgetDefinition(item.gadget);
        const card = document.createElement('button');
        card.className = 'kit-card';
        card.innerHTML =
          `<span class="n"></span><span class="icon-square">${GADGET_ICONS[g.id]}</span>` +
          `<span class="name"></span><span class="charges"></span>`;
        card.querySelector('.n')!.textContent = keyName(this.bindings, USE_ACTIONS[i]);
        card.querySelector('.name')!.textContent = g.displayName;
        card.querySelector('.charges')!.textContent = chargesLabel(item);
        card.title = `About the ${g.displayName}`;
        card.addEventListener('click', () => this.openInfo(g.id));
        return card;
      }),
    );
  }

  get infoOpen(): boolean {
    return !el('info-modal').classList.contains('hidden');
  }

  /** The info modal: name and charges, a summary, then its stats. */
  openInfo(id: GadgetId): void {
    const g = gadgetDefinition(id);
    const body = el('info-body');
    body.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'icon-square';
    icon.innerHTML = GADGET_ICONS[id];
    const title = document.createElement('h2');
    title.textContent = g.displayName;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const item = this.kit.find((k) => k.gadget === id);
    meta.textContent = item ? `${chargesLabel(item)} on this level` : '';
    const summary = document.createElement('p');
    summary.textContent = g.summary;
    const stats = document.createElement('dl');
    for (const [label, value] of g.stats) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      stats.append(dt, dd);
    }
    body.append(icon, title, meta, summary, stats);
    el('info-modal').classList.remove('hidden');
    el('info-close').focus({ preventScroll: true });
  }

  closeInfo(): void {
    el('info-modal').classList.add('hidden');
  }

  /** Lights the Play-with button for the current choice (also after it changes by use), and shows its turn speeds. */
  syncInputToggle(): void {
    for (const b of el('input-toggle').querySelectorAll<HTMLButtonElement>('button')) {
      b.setAttribute('aria-checked', String(b.dataset.mode === this.settings.inputMode));
    }
    for (const l of el('turn-speed').querySelectorAll<HTMLElement>('label')) l.classList.toggle('hidden', l.dataset.for !== this.settings.inputMode);
  }

  /** The levels, each with its record, and which is being played: the Level button and the picker. */
  setLevels(levels: readonly LevelEntry[], current: string): void {
    this.levels = [...levels];
    this.currentLevel = current;
    const l = levels.find((x) => x.id === current);
    const button = el('menu-level');
    button.querySelector('.lv-name')!.textContent = l?.name ?? '';
    button.querySelector('.lv-best')!.textContent = l?.best != null ? `Best ${formatTime(l.best)}` : 'Not finished yet';
    if (this.levelsOpen) this.renderLevels();
  }

  get levelsOpen(): boolean {
    return !el('level-modal').classList.contains('hidden');
  }

  /** The level picker: a card per level with its preview, your record and the medal times. */
  openLevels(): void {
    this.previews ??= this.handlers.levelPreviews();
    this.flyThrough ??= this.handlers.createFlyThrough();
    this.renderLevels();
    el('level-modal').classList.remove('hidden');
    // With the controller, start on the current level (its highlight flies it, like a hover).
    if (device.current === 'pad') el<HTMLElement>('level-list').querySelector<HTMLElement>('.current')?.focus({ preventScroll: true });
  }

  get practiceOpen(): boolean {
    return !el('practice-modal').classList.contains('hidden');
  }

  /** The practice map, with the last spot picked on this level still marked. */
  openPractice(): void {
    const { course, pieces } = this.handlers.practiceCourse();
    this.practiceMap.setCourse(course, pieces);
    el<HTMLButtonElement>('practice-start').disabled = !this.practiceMap.spot;
    el('practice-modal').classList.remove('hidden');
    if (device.current === 'pad') el('practice-map').querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  closePractice(): void {
    el('practice-modal').classList.add('hidden');
  }

  /** Whether you're practising: Restart says so, and there's a way back to timed runs. */
  setPractice(on: boolean): void {
    el('restart').textContent = on ? 'Restart at spot' : 'Restart run';
    el('practice').textContent = on ? 'Move spot' : 'Practice';
    el('practice-end').classList.toggle('hidden', !on);
  }

  /** Forgets the level previews (the world look changed), so they're drawn again on next open. */
  resetLevelPreviews(): void {
    this.previews = null;
  }

  closeLevels(): void {
    el('level-modal').classList.add('hidden');
    // The fly-through's renderer only lives while the picker is open.
    this.flyThrough?.dispose();
    this.flyThrough = null;
  }

  private renderLevels(): void {
    const list = el('level-list');
    list.replaceChildren(
      ...this.levels.map((l) => {
        const b = document.createElement('button');
        b.className = 'level-pick';
        b.classList.toggle('current', l.id === this.currentLevel);
        // The still picture; hovering (or the controller's highlight) flies the course over it.
        const wrap = document.createElement('div');
        wrap.className = 'preview-wrap';
        const img = document.createElement('img');
        img.className = 'preview';
        img.alt = `${l.name} preview`;
        const src = this.previews?.get(l.id);
        if (src) img.src = src;
        wrap.append(img);
        const fly = () => this.flyThrough?.play(l.id, wrap);
        const land = () => this.flyThrough?.stop();
        b.addEventListener('mouseenter', fly);
        b.addEventListener('focus', fly);
        b.addEventListener('mouseleave', land);
        b.addEventListener('blur', land);
        const name = document.createElement('h3');
        name.textContent = l.name;
        const pr = document.createElement('div');
        pr.className = 'pr';
        const detail = document.createElement('div');
        detail.className = 'detail';
        if (l.best === null) {
          pr.classList.add('none');
          pr.textContent = 'No record yet';
        } else {
          const dot = document.createElement('span');
          dot.className = `medal-dot ${l.medal ?? 'none'}`;
          pr.append(dot, formatTime(l.best));
          const medal = l.medal && l.medal !== 'none' ? `${l.medal[0].toUpperCase()}${l.medal.slice(1)}` : 'No medal';
          const date = l.bestDate ? new Date(l.bestDate).toLocaleDateString() : '';
          detail.textContent = `${medal}${date ? ` · ${date}` : ''}`;
        }
        const kit = document.createElement('div');
        kit.className = 'detail';
        kit.innerHTML = l.kit
          .map((k) => `<span class="mini-icon" title="${gadgetDefinition(k.gadget).displayName}">${GADGET_ICONS[k.gadget]}</span>${chargesLabel(k)}`)
          .join(' &nbsp; ');
        const targets = document.createElement('div');
        targets.className = 'targets';
        const t = l.thresholds;
        targets.innerHTML =
          `<span><span class="medal-dot gold"></span> ${t.goldSeconds} s</span>` +
          `<span><span class="medal-dot silver"></span> ${t.silverSeconds} s</span>` +
          `<span><span class="medal-dot bronze"></span> ${t.bronzeSeconds} s</span>`;
        const developer = document.createElement('div');
        developer.className = 'detail';
        if (l.developer !== null) {
          developer.textContent = l.developerUnlocked ? `Developer ${formatTime(l.developer)}` : "Gold unlocks the developer's ghost";
        }
        b.append(wrap, name, kit, pr, detail, targets, developer);
        b.addEventListener('click', () => {
          this.closeLevels();
          this.handlers.selectLevel(l.id);
        });
        return b;
      }),
    );
  }

  setBest(seconds: number | null): void {
    el('pbs').textContent = seconds === null ? 'No personal best yet' : `Personal best ${formatTime(seconds)}`;
  }

  get settingsOpen(): boolean {
    return el('card').classList.contains('settings-open');
  }

  /** Switches the panel between the main menu and the settings view. */
  showSettings(open: boolean, focus = true): void {
    this.showControls(false, false);
    el('card').classList.toggle('settings-open', open);
    el('settings').classList.toggle('hidden', !open);
    el('card').scrollTop = 0;
    if (focus) (open ? el('close-settings') : el('open-settings')).focus({ preventScroll: true });
  }

  get controlsOpen(): boolean {
    return el('card').classList.contains('controls-open');
  }

  /** The Controls page, reached from settings; closing it goes back to settings. */
  showControls(open: boolean, focus = true): void {
    this.endCapture();
    el('card').classList.toggle('controls-open', open);
    el('controls-view').classList.toggle('hidden', !open);
    el('card').scrollTop = 0;
    if (focus) (open ? el('close-controls') : el('open-controls')).focus({ preventScroll: true });
  }

  /** One row per action: its name, then a main and an alternate key button. */
  private buildControls(): void {
    const list = el('controls-list');
    for (const group of CONTROL_GROUPS) {
      const h = document.createElement('h3');
      h.textContent = group.title;
      list.append(h);
      for (const [action, label] of group.rows) {
        const row = document.createElement('div');
        row.className = 'bind-row';
        row.dataset.action = action;
        const name = document.createElement('span');
        name.className = 'bind-name';
        name.textContent = label;
        row.append(name);
        const buttons: HTMLButtonElement[] = [];
        for (let i = 0; i < MAX_KEYS_PER_ACTION; i++) {
          const b = document.createElement('button');
          b.className = 'bind small';
          b.addEventListener('click', () => this.startCapture(action, i));
          buttons.push(b);
          row.append(b);
        }
        this.bindEls.set(action, buttons);
        // The controller column: a button to rebind, or what the sticks do.
        if (PAD_BINDABLE.includes(action)) {
          const b = document.createElement('button');
          b.className = 'bind small pad';
          b.addEventListener('click', () => this.startCapture(action, 0, true));
          this.padEls.set(action, b);
          row.append(b);
        } else {
          const fixed = document.createElement('span');
          fixed.className = 'bind-fixed';
          fixed.textContent = STICK_ROWS[action] ?? '—';
          row.append(fixed);
        }
        list.append(row);
      }
    }
    el('reset-controls').addEventListener('click', () => {
      Object.assign(this.bindings, defaultBindings());
      for (const a of PAD_BINDABLE) delete this.padBindings[a];
      Object.assign(this.padBindings, defaultPadBindings());
      this.bindingsChanged();
      this.setControlsNote('Controls reset to the defaults.');
    });
    // Capture phase on window, ahead of the game's own Esc handling.
    window.addEventListener('keydown', (e) => this.onCaptureKey(e), true);
    window.addEventListener('mousedown', (e) => this.onCaptureMouse(e), true);
    this.renderBindings();
  }

  /** Stops waiting for a key (B on the controller). */
  cancelCapture(): void {
    this.endCapture();
    this.setControlsNote('');
  }

  /** Redraws key labels (the player switched between keys and the controller). */
  refreshKeys(): void {
    this.kitKey = '';
  }

  /** True while a key button waits for the new key. */
  get capturing(): boolean {
    return this.capture !== null;
  }

  private startCapture(action: Action, index: number, pad = false): void {
    this.endCapture();
    if (pad) {
      this.capture = { action, index: 0, pad: true };
      const button = this.padEls.get(action)!;
      button.classList.add('listening');
      button.textContent = 'Press a button…';
      this.setControlsNote('Press a controller button · Menu or Esc cancels · Backspace clears');
      return;
    }
    // Can't leave a gap: an empty main key fills before the alternate.
    this.capture = { action, index: Math.min(index, this.bindings[action].length), pad: false };
    const button = this.bindEls.get(action)![this.capture.index];
    button.classList.add('listening');
    button.textContent = 'Press a key…';
    this.setControlsNote('Press a key or mouse button · Backspace clears · Esc cancels');
  }

  /**
   * Controller buttons pressed this frame, while waiting for a binding: a controller button binds
   * (waiting for one), Menu cancels.
   */
  onPadEdges(edges: ReadonlySet<PadButton>): void {
    if (!this.capture || edges.size === 0) return;
    if ([...edges].some((b) => PAD_RESERVED.has(b))) return this.cancelCapture();
    if (!this.capture.pad) return;
    const { action } = this.capture;
    const button = [...edges][0];
    this.capture = null;
    const taken = bindPadButton(this.padBindings, action, button);
    this.bindingsChanged();
    this.noteTaken(PAD_BUTTON_NAMES[button], taken, (a) => this.padEls.get(a)!);
  }

  private endCapture(): void {
    if (!this.capture) return;
    this.capture = null;
    this.renderBindings();
  }

  private onCaptureKey(e: KeyboardEvent): void {
    if (!this.capture) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { action, index, pad } = this.capture;
    if (e.code === 'Escape') {
      this.endCapture();
      this.setControlsNote('');
    } else if (pad) {
      // Waiting for a controller button: Backspace clears it, other keys do nothing.
      if (e.code !== 'Backspace') return;
      clearPadButton(this.padBindings, action);
      this.capture = null;
      this.bindingsChanged();
      this.setControlsNote(`${actionLabel(action)} controller button cleared.`);
    } else if (e.code === 'Backspace') {
      clearKey(this.bindings, action, index);
      this.capture = null;
      this.bindingsChanged();
      this.setControlsNote(`${actionLabel(action)} key cleared.`);
    } else this.assign(e.code);
  }

  private onCaptureMouse(e: MouseEvent): void {
    if (!this.capture) return;
    // Left-clicking another binding button just moves the wait there; waiting for a controller
    // button, any click lets go.
    if (this.capture.pad || (e.button === 0 && (e.target as Element).closest?.('.bind'))) {
      this.endCapture();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    // Swallow the click a left press makes, so it doesn't also press whatever is under the cursor.
    // (Other buttons make no click, and a waiting listener would eat the next real one.)
    if (e.button === 0) window.addEventListener('click', (c) => c.stopImmediatePropagation(), { capture: true, once: true });
    this.assign(`Mouse${e.button}`);
  }

  private assign(code: string): void {
    const { action, index } = this.capture!;
    this.capture = null;
    const taken = bindKey(this.bindings, action, index, code);
    this.bindingsChanged();
    this.noteTaken(keyLabel(code), taken, (a) => this.bindEls.get(a)![0]);
  }

  /** One key or button does one thing: say where it came from, and mark those rows. */
  private noteTaken(name: string, taken: readonly Action[], cell: (a: Action) => HTMLElement): void {
    if (taken.length === 0) {
      this.setControlsNote('');
      return;
    }
    this.setControlsNote(`${name} moved from ${taken.map(actionLabel).join(', ')}.`);
    for (const a of taken) cell(a).parentElement!.classList.add('taken');
    clearTimeout(this.takenTimer);
    this.takenTimer = window.setTimeout(() => {
      for (const row of el('controls-list').querySelectorAll('.taken')) row.classList.remove('taken');
    }, 2000);
  }

  private bindingsChanged(): void {
    saveBindings(this.bindings);
    savePadBindings(this.padBindings);
    this.renderBindings();
    this.kitKey = '';
    this.handlers.bindingsChanged();
  }

  private setControlsNote(text: string): void {
    el('controls-note').textContent = text;
  }

  private renderBindings(): void {
    for (const [action, buttons] of this.bindEls) {
      const keys = this.bindings[action];
      buttons.forEach((b, i) => {
        b.classList.remove('listening');
        b.classList.toggle('unset', !keys[i]);
        b.textContent = keys[i] ? keyLabel(keys[i]) : '—';
        b.title = keys[i] ? 'Click, then press a new key' : 'Click, then press a key to add one';
      });
      // No key at all: the action can't be used.
      buttons[0].parentElement!.classList.toggle('unbound', keys.length === 0);
    }
    for (const [action, b] of this.padEls) {
      const button = this.padBindings[action];
      b.classList.remove('listening');
      b.classList.toggle('unset', button === undefined);
      b.textContent = button === undefined ? '—' : PAD_BUTTON_NAMES[button];
      b.title = 'Press, then press a controller button';
    }
  }

  /** A line under the title (e.g. a hint), until the menu next opens. */
  showNote(text: string): void {
    this.note.textContent = text;
  }

  /** `started` switches the button between "Play" and "Resume". */
  show(started: boolean, note = ''): void {
    this.overlay.classList.remove('hidden');
    this.playButton.textContent = started ? 'Resume' : 'Play';
    el('restart').classList.toggle('hidden', !started);
    this.note.textContent = note;
  }

  hide(): void {
    this.showSettings(false, false);
    this.closeLevels();
    this.closePractice();
    this.setControlsNote('');
    this.closeInfo();
    // Don't leave a menu button focused, or Space during play would press it.
    (document.activeElement as HTMLElement | null)?.blur();
    this.overlay.classList.add('hidden');
  }
}
