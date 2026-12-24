import { BackSide, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { SHOCKWAVE_CONFIG } from '../config';
import type { Grenade, ShockPreview } from '../gadgets/shockwave';

const COLOR = '#b06bff';
const HOT = '#ff8a3d';
const UP = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
/** The blast effect lasts this long, s. */
const BLAST_SECONDS = 0.45;

export interface ShockFrame {
  grenade: Grenade | null;
  /** Where the last one went off, and how long ago. */
  blast: Vector3 | null;
  sinceBlast: number;
  /** Where a throw would land and launch you, or what the landed one would do right now. */
  preview: ShockPreview | null;
}

/** The shockwave grenade, its blast, and the aim preview: a ring, with an arrow the way it would throw you. */
export class ShockView {
  readonly group = new Group();
  private readonly grenade = new Group();
  private readonly core = new MeshBasicMaterial({ color: COLOR });
  private readonly shellMat = new MeshBasicMaterial({ color: COLOR, transparent: true, depthWrite: false, side: BackSide });
  private readonly shell = new Mesh(new SphereGeometry(1, 32, 20), this.shellMat);
  private readonly waveMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: DoubleSide });
  private readonly wave = new Mesh(new RingGeometry(0.86, 1, 48), this.waveMat);
  private readonly ringMat = new MeshBasicMaterial({ color: HOT, transparent: true, depthWrite: false, side: DoubleSide });
  private readonly ring = new Mesh(new RingGeometry(0.5, 0.68, 32), this.ringMat);
  private readonly arrow = new Group();
  private readonly dir = new Vector3();

  constructor() {
    const ball = new Mesh(new SphereGeometry(SHOCKWAVE_CONFIG.size, 16, 12), new MeshStandardMaterial({ color: '#2a2f55', roughness: 0.4, metalness: 0.5 }));
    ball.castShadow = true;
    const band = new Mesh(new CylinderGeometry(SHOCKWAVE_CONFIG.size * 1.06, SHOCKWAVE_CONFIG.size * 1.06, SHOCKWAVE_CONFIG.size * 0.6, 16), this.core);
    this.grenade.add(ball, band);
    const arrowMat = new MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.9, depthWrite: false });
    const shaft = new Mesh(new CylinderGeometry(0.07, 0.07, 1, 8), arrowMat);
    shaft.position.y = 0.5;
    const tip = new Mesh(new ConeGeometry(0.24, 0.5, 12), arrowMat);
    tip.position.y = 1.2;
    this.arrow.add(shaft, tip);
    this.group.add(this.grenade, this.shell, this.wave, this.ring, this.arrow);
  }

  update(f: ShockFrame | null): void {
    const g = f?.grenade ?? null;
    this.grenade.visible = !!g;
    if (g) {
      this.grenade.position.copy(g.pos);
      if (g.normal) this.grenade.quaternion.setFromUnitVectors(UP, g.normal);
      else this.grenade.rotation.set(g.t * 14, 0, g.t * 9);
      // Swells and flashes as the fuse runs down.
      const lit = g.normal ? 1 - g.fuse / SHOCKWAVE_CONFIG.fuse : 0;
      this.grenade.scale.setScalar(1.4 + lit);
      this.core.color.set(lit > 0.5 ? '#ffffff' : COLOR);
    }

    const k = f?.blast ? f.sinceBlast / BLAST_SECONDS : 1;
    this.shell.visible = this.wave.visible = k < 1;
    if (k < 1) {
      const out = 1 - (1 - k) ** 3;
      this.shell.position.copy(f!.blast!);
      this.shell.scale.setScalar(0.3 + out * SHOCKWAVE_CONFIG.radius);
      this.shellMat.opacity = 0.4 * (1 - k);
      this.wave.position.copy(f!.blast!);
      this.wave.quaternion.setFromUnitVectors(Z, UP);
      this.wave.scale.setScalar(0.3 + out * SHOCKWAVE_CONFIG.radius * 1.25);
      this.waveMat.opacity = 0.8 * (1 - k);
    }

    const p = f?.preview ?? null;
    this.ring.visible = !!p;
    this.arrow.visible = !!p?.launch;
    if (!p) return;
    this.ring.position.copy(p.pos).addScaledVector(p.normal, 0.03 - SHOCKWAVE_CONFIG.size);
    this.ring.quaternion.setFromUnitVectors(Z, p.normal);
    this.ringMat.color.set(p.launch ? HOT : '#ffffff');
    this.ringMat.opacity = p.launch ? 0.9 : 0.35;
    if (!p.launch) return;
    this.arrow.position.copy(p.pos);
    this.arrow.quaternion.setFromUnitVectors(UP, this.dir.copy(p.launch).normalize());
    this.arrow.scale.setScalar(1.3);
  }
}
