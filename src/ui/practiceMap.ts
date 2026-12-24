import type { Vector3 } from 'three';
import type { CourseDefinition, Vec3Tuple } from '../course/types';
import { type PracticeSpot, courseYaw, footprint, isStandable, standingSpot } from '../game/practice';
import { type Box, SurfaceKind } from '../sim/collision';

/** Space left round the course, m. */
const MARGIN = 6;
/** Dragging at least this far from the spot turns it, px. */
const DRAG_PX = 10;

/**
 * The level from above, on its side: the start at the left, the finish at the right. Each surface
 * you can stand on is a button (so the controller can reach them too): clicking one puts the
 * practice spot there, and dragging away from it sets the way you'll face.
 */
export class PracticeMap {
  private course: CourseDefinition | null = null;
  private pieces: readonly Box[] = [];
  private left = 0;
  private top = 0;
  private width = 1;
  private height = 1;
  private readonly marker = document.createElement('div');
  spot: PracticeSpot | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly picked: () => void,
  ) {
    this.marker.className = 'pm-spot';
  }

  /** Draws a level, forgetting the spot if it's a different one. */
  setCourse(course: CourseDefinition, pieces: readonly Box[]): void {
    if (course === this.course) return;
    this.course = course;
    this.pieces = pieces;
    this.spot = null;
    const prints = pieces.map(footprint);
    const xs = pieces.flatMap((b, i) => [b.center.x - prints[i].x, b.center.x + prints[i].x]);
    const zs = pieces.flatMap((b, i) => [b.center.z - prints[i].z, b.center.z + prints[i].z]);
    // Right on the map is forward (-Z); down is the course's right (+X).
    this.left = -Math.max(...zs) - MARGIN;
    this.top = Math.min(...xs) - MARGIN;
    this.width = -Math.min(...zs) + MARGIN - this.left;
    this.height = Math.max(...xs) + MARGIN - this.top;
    this.host.style.aspectRatio = `${this.width} / ${this.height}`;
    // Levels that turn are nearly square: keep the whole map on screen.
    this.host.style.maxWidth = `${(60 * this.width) / this.height}vh`;
    this.host.replaceChildren();

    // Lowest first, so where surfaces cross the upper one is on top.
    const order = pieces.map((_, i) => i).sort((a, b) => pieces[a].center.y - pieces[b].center.y);
    for (const i of order) {
      const b = pieces[i];
      if (b.kind === SurfaceKind.Overhead) continue;
      const standable = isStandable(b);
      const e = document.createElement(standable ? 'button' : 'div');
      e.className = `pm-piece ${b.kind}`;
      this.place(e, b.center.x, b.center.z, prints[i].x * 2, prints[i].z * 2);
      if (standable) {
        e.setAttribute('aria-label', 'Practise from here');
        this.wire(e as HTMLButtonElement, b);
      }
      this.host.append(e);
    }
    course.gates.forEach((g, i) => this.line(g.center, g.size, `Gate ${i + 1}`));
    this.line(course.finish.center, course.finish.size, 'Finish');
    this.line(course.start.pos, [14, 0, 0], 'Start');
    this.host.append(this.marker);
    this.showSpot();
  }

  /** Centres an element on (x, z), `sx` by `sz` metres. */
  private place(e: HTMLElement, x: number, z: number, sx: number, sz: number): void {
    e.style.left = `${((-z - sz / 2 - this.left) / this.width) * 100}%`;
    e.style.top = `${((x - sx / 2 - this.top) / this.height) * 100}%`;
    e.style.width = `${(sz / this.width) * 100}%`;
    e.style.height = `${(sx / this.height) * 100}%`;
  }

  /** A line across the way through a gate: along whichever of its sides is wider. */
  private line([x, , z]: Vec3Tuple, [sx, , sz]: Vec3Tuple, label: string): void {
    const e = document.createElement('div');
    e.className = sz > sx ? 'pm-line along' : 'pm-line';
    e.dataset.label = label;
    if (sz > sx) this.place(e, x, z, 0, sz);
    else this.place(e, x, z, sx, 0);
    this.host.append(e);
  }

  private wire(button: HTMLButtonElement, piece: Box): void {
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const r = this.host.getBoundingClientRect();
      const z = -(((e.clientX - r.left) / r.width) * this.width + this.left);
      const x = ((e.clientY - r.top) / r.height) * this.height + this.top;
      this.put(piece, x, z);
      const { clientX, clientY } = e;
      button.setPointerCapture(e.pointerId);
      button.onpointermove = (m) => {
        const dx = m.clientX - clientX;
        const dy = m.clientY - clientY;
        if (!this.spot || Math.hypot(dx, dy) < DRAG_PX) return;
        this.spot.yaw = Math.atan2(-dy, dx);
        this.showSpot();
      };
      button.onpointerup = button.onpointercancel = () => (button.onpointermove = null);
    });
    // Pressed by the keyboard or controller, with no pointer to say where: its middle.
    button.addEventListener('click', (e) => {
      if (e.detail === 0) this.put(piece, piece.center.x, piece.center.z);
    });
  }

  private put(piece: Box, x: number, z: number): void {
    const pos: Vector3 = standingSpot(this.pieces, piece, x, z);
    this.spot = { pos, yaw: courseYaw(this.course!, pos) };
    this.showSpot();
    this.picked();
  }

  private showSpot(): void {
    this.marker.classList.toggle('hidden', !this.spot);
    if (!this.spot) return;
    this.place(this.marker, this.spot.pos.x, this.spot.pos.z, 0, 0);
    this.marker.style.transform = `rotate(${-this.spot.yaw}rad)`;
  }
}
