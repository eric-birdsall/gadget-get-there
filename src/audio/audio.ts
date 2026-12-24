import canopyUrl from './music/above-the-canopy.mp3';
import gravityUrl from './music/gravity-let-go.mp3';
import indigoUrl from './music/indigo-rooftops.mp3';
import midnightUrl from './music/midnight-ascent.mp3';
import gambitUrl from './music/the-rooftop-gambit.mp3';
import lineUrl from './music/the-rooftop-line.mp3';
import swingUrl from './music/the-rooftop-swing.mp3';
import { shuffler } from './shuffle';

// Sound effects are synthesized with Web Audio; the music is tracks (music/).
// Nothing plays until start() is called from a click, as browsers require.

export enum Sfx {
  Jump = 'jump',
  Land = 'land',
  GrappleFire = 'grapple-fire',
  GrappleAttach = 'grapple-attach',
  GrappleMiss = 'grapple-miss',
  GrappleRelease = 'grapple-release',
  PadThrow = 'pad-throw',
  PadInvalid = 'pad-invalid',
  PadLaunch = 'pad-launch',
  ShockThrow = 'shock-throw',
  ShockBlast = 'shock-blast',
  Checkpoint = 'checkpoint',
  Finish = 'finish',
  PersonalBest = 'personal-best',
  Respawn = 'respawn',
  Slide = 'slide',
  Mantle = 'mantle',
  Dash = 'dash',
  Glide = 'glide',
  SlideBurst = 'slide-burst',
  SlideReady = 'slide-ready',
  WallRun = 'wall-run',
  WallJump = 'wall-jump',
  Select = 'select',
}

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/**
 * The music, played in a shuffled order. Each runs from `start` (its first beat) to `end`
 * (the beat after its last), where the next comes in on the beat while this one rings out, s.
 */
const TRACKS = [
  { url: canopyUrl, start: 0.07, end: 179.38 },
  { url: gravityUrl, start: 0, end: 167.864 },
  { url: indigoUrl, start: 0.236, end: 173.34 },
  { url: midnightUrl, start: 0.07, end: 179.36 },
  { url: gambitUrl, start: 0.045, end: 176.55 },
  { url: lineUrl, start: 0.745, end: 180.05 },
  { url: swingUrl, start: 0.07, end: 179.37 },
];
/** Loudness at full volume: the tracks are mastered loud, and have to sit under the effects. */
const MUSIC_GAIN = 0.3;
/** The next track is fetched this long before it's due (and a failed one tried again after as long), s. */
const TRACK_LEAD = 25;

/** After pausing, the sound fades out and then the clock stops, so the music carries on where it was, ms. */
const PAUSE_FADE_MS = 500;

/** A track's file, or null if it couldn't be fetched. */
function fetchTrack(i: number): Promise<ArrayBuffer | null> {
  return fetch(TRACKS[i].url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private jet!: { gain: GainNode; filter: BiquadFilterNode };
  private sfxVolume = 0.8;
  private musicVolume = 0.5;
  private paused = false;
  private suspendTimer = 0;
  private readonly nextTrack = shuffler(TRACKS.length);
  /** Which track comes next. */
  private track = this.nextTrack();
  /** The first track, fetched as the page loads so it's ready by the first Play. */
  private nextFile: Promise<ArrayBuffer | null> | null = fetchTrack(this.track);
  /** When (audio clock) the next track is due, and when to start getting it ready. */
  private nextDue = 0;
  private nextLoadAt = 0;

  /** Creates the audio graph; call from a user gesture. Safe to call again. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createDynamicsCompressor();
    master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(master);
    this.musicBus.connect(master);
    this.applyVolumes();

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.wind = this.loopNoise('bandpass', 600);
    this.jet = this.loopNoise('lowpass', 420);
  }

  /**
   * Gets the next track ready and sets it to start when the current one ends. The music plays on
   * through retries; if a track can't be had, there's quiet until another is tried.
   */
  private async queueTrack(ctx: AudioContext): Promise<void> {
    const track = TRACKS[this.track];
    const file = this.nextFile ?? fetchTrack(this.track);
    this.nextFile = null;
    this.track = this.nextTrack();
    this.nextLoadAt = Infinity;
    try {
      const data = await file;
      if (!data) throw new Error('not loaded');
      const src = ctx.createBufferSource();
      src.buffer = await ctx.decodeAudioData(data);
      src.connect(this.musicBus);
      const at = Math.max(this.nextDue, ctx.currentTime + 0.05);
      src.start(at, track.start);
      this.nextDue = at + track.end - track.start;
      this.nextLoadAt = this.nextDue - TRACK_LEAD;
    } catch {
      this.nextLoadAt = ctx.currentTime + TRACK_LEAD;
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.applyVolumes();
  }

  /** Fades everything out and holds the music in place while the game is paused. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(paused ? 0 : this.musicVolume * MUSIC_GAIN, t, 0.1);
    clearTimeout(this.suspendTimer);
    if (paused) this.suspendTimer = window.setTimeout(() => void this.ctx?.suspend(), PAUSE_FADE_MS);
    else void this.ctx.resume();
    if (paused) {
      this.wind.gain.gain.setTargetAtTime(0, t, 0.05);
      this.jet.gain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(this.sfxVolume, t, 0.02);
    this.musicBus.gain.setTargetAtTime(this.paused ? 0 : this.musicVolume * MUSIC_GAIN, t, 0.02);
  }

  private loopNoise(type: BiquadFilterType, freq: number): { gain: GainNode; filter: BiquadFilterNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.sfxBus);
    src.start();
    return { gain, filter };
  }

  /**
   * Per frame: wind rises with speed; the jetpack roars while it burns. Also keeps the music going.
   */
  update(speed: number, jetpack: boolean): void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    const t = ctx.currentTime;
    if (t >= this.nextLoadAt) void this.queueTrack(ctx);
    const w = Math.min(1, Math.max(0, (speed - 8) / 30));
    this.wind.gain.gain.setTargetAtTime(w * w * 0.35, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(400 + w * 1400, t, 0.15);
    this.jet.gain.gain.setTargetAtTime(jetpack ? 0.22 : 0, t, jetpack ? 0.04 : 0.12);
  }

  private tone(
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    bus: AudioNode = this.sfxBus,
    attack = 0.005,
    release = dur * 0.8,
    endFreq?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setTargetAtTime(0, t + Math.max(attack, dur - release), release / 3 + 0.001);
    osc.connect(g).connect(bus);
    osc.start(t);
    osc.stop(t + dur + release + 0.1);
  }

  private burst(t: number, dur: number, type: BiquadFilterType, freq: number, vol: number, bus: AudioNode = this.sfxBus, endFreq?: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  play(sfx: Sfx, intensity = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    const t = ctx.currentTime + 0.005;
    switch (sfx) {
      case Sfx.Jump:
        this.tone(330, t, 0.12, 'square', 0.06, undefined, 0.003, 0.08, 620);
        break;
      case Sfx.Land:
        this.burst(t, 0.12, 'lowpass', 500 + 800 * Math.min(1, intensity / 20), 0.12 + 0.2 * Math.min(1, intensity / 25));
        break;
      case Sfx.GrappleFire:
        this.burst(t, 0.14, 'bandpass', 3000, 0.15, undefined, 900);
        break;
      case Sfx.GrappleAttach:
        this.tone(880, t, 0.06, 'square', 0.08);
        this.burst(t, 0.05, 'highpass', 4000, 0.1);
        break;
      case Sfx.GrappleMiss:
        this.tone(300, t, 0.12, 'triangle', 0.06, undefined, 0.003, 0.1, 200);
        break;
      case Sfx.GrappleRelease:
        this.burst(t, 0.25, 'bandpass', 800, 0.12, undefined, 2400);
        break;
      case Sfx.PadThrow:
        this.tone(500, t, 0.1, 'sine', 0.1, undefined, 0.003, 0.08, 900);
        this.burst(t + 0.08, 0.06, 'lowpass', 1200, 0.12);
        break;
      case Sfx.PadInvalid:
        this.tone(220, t, 0.15, 'triangle', 0.08, undefined, 0.003, 0.1, 160);
        break;
      case Sfx.PadLaunch:
        this.tone(160, t, 0.35, 'sine', 0.3, undefined, 0.003, 0.2, 720);
        this.burst(t, 0.3, 'bandpass', 600, 0.15, undefined, 3000);
        break;
      case Sfx.ShockThrow:
        this.burst(t, 0.12, 'bandpass', 1400, 0.14, undefined, 2600);
        this.tone(740, t + 0.05, 0.07, 'sine', 0.07);
        break;
      case Sfx.ShockBlast:
        // A deep thump, a rush of air, and a falling zap. Quieter (intensity) when it misses you.
        this.tone(150, t, 0.45, 'sine', 0.45 * intensity, undefined, 0.002, 0.35, 38);
        this.burst(t, 0.4, 'lowpass', 2600, 0.35 * intensity, undefined, 220);
        this.tone(980, t, 0.22, 'sawtooth', 0.05 * intensity, undefined, 0.002, 0.16, 180);
        break;
      case Sfx.Checkpoint:
        this.tone(midi(76), t, 0.15, 'triangle', 0.12);
        this.tone(midi(83), t + 0.1, 0.25, 'triangle', 0.12);
        break;
      case Sfx.Finish:
        [72, 76, 79, 84].forEach((n, i) => this.tone(midi(n), t + i * 0.09, 0.4, 'triangle', 0.13));
        break;
      case Sfx.PersonalBest:
        [72, 76, 79, 84, 88, 91].forEach((n, i) => this.tone(midi(n), t + i * 0.07, 0.5, 'square', 0.06));
        this.tone(midi(96), t + 0.45, 0.8, 'triangle', 0.1);
        break;
      case Sfx.Slide:
        this.burst(t, 0.45, 'bandpass', 2600, 0.14, undefined, 900);
        break;
      case Sfx.Mantle:
        this.burst(t, 0.08, 'lowpass', 700, 0.25);
        this.tone(180, t + 0.05, 0.15, 'triangle', 0.08, undefined, 0.01, 0.1, 260);
        break;
      case Sfx.WallRun:
        this.burst(t, 0.35, 'bandpass', 1800, 0.12, undefined, 700);
        break;
      case Sfx.WallJump:
        this.burst(t, 0.06, 'lowpass', 900, 0.2);
        this.tone(392, t, 0.14, 'square', 0.06, undefined, 0.003, 0.1, 784);
        break;
      case Sfx.SlideReady:
        this.tone(midi(84), t, 0.12, 'sine', 0.09);
        this.tone(midi(91), t + 0.06, 0.18, 'sine', 0.07);
        break;
      case Sfx.SlideBurst:
        this.tone(440, t, 0.18, 'sawtooth', 0.05, undefined, 0.003, 0.12, 880);
        this.burst(t, 0.25, 'bandpass', 1500, 0.12, undefined, 4000);
        break;
      case Sfx.Glide:
        this.burst(t, 0.5, 'bandpass', 500, 0.18, undefined, 1600);
        break;
      case Sfx.Dash:
        this.burst(t, 0.3, 'bandpass', 900, 0.22, undefined, 4200);
        this.tone(220, t, 0.18, 'sawtooth', 0.05, undefined, 0.003, 0.12, 660);
        break;
      case Sfx.Respawn:
        this.tone(600, t, 0.2, 'sine', 0.1, undefined, 0.003, 0.15, 300);
        break;
      case Sfx.Select:
        this.tone(midi(79), t, 0.06, 'square', 0.05);
        break;
    }
  }
}
