import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix4,
  type MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';

// The city's player: a night courier. A hi-vis orange shell with its hood up over goggles and a
// neck gaiter, charcoal joggers, pale high-top trainers and a slim roll-top pack. One continuous
// body: every part is lofted from cross-sections and skinned to a skeleton with real knees,
// elbows, ankles and a spine, posed by targets for the feet (solved with two-bone IK) and angles
// for the arms. Heights are above the feet; it faces -Z.

type MaterialMaker = (color: string, extra?: MeshStandardMaterialParameters) => MeshStandardMaterial;

const HIP = { x: 0.092, y: 0.93 };
const THIGH = 0.445;
const SHIN = 0.4;
const ANKLE_Y = HIP.y - THIGH - SHIN;
const PELVIS_Y = 0.97;
const SPINE_Y = 1.08;
const CHEST_Y = 1.26;
const NECK_Y = 1.5;
const HEAD_Y = 1.57;
const SHOULDER = { x: 0.182, y: 1.425 };
/** Bind pose: arms a little out from the sides. */
const ELBOW = { x: 0.232, y: 1.14, z: 0.01 };
const WRIST = { x: 0.262, y: 0.895, z: -0.02 };

/** Bone indices. Limb bones are left then right. */
const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, thigh: [5, 6], shin: [7, 8], foot: [9, 10], upperArm: [11, 12], foreArm: [13, 14], hand: [15, 16] };

type Weights = [bone: number, weight: number][];

/** One cross-section of a loft: an ellipse-like outline, squarer as `square` rises above 2. */
interface Ring {
  c: [number, number, number];
  /** Half-width, and half-depth toward the front and the back. */
  w: number;
  front: number;
  back: number;
  square?: number;
}

const ring = (x: number, y: number, z: number, w: number, front: number, back = front, square = 2): Ring => ({ c: [x, y, z], w, front, back, square });

const smooth = (a: number, b: number, v: number) => MathUtils.smoothstep(v, a, b);

/** Collects lofted parts by material, then makes one skinned mesh of each. */
class Sculptor {
  private readonly parts = new Map<MeshStandardMaterial, { pos: number[]; idx: number[]; si: number[]; sw: number[] }>();

  private part(mat: MeshStandardMaterial) {
    let p = this.parts.get(mat);
    if (!p) this.parts.set(mat, (p = { pos: [], idx: [], si: [], sw: [] }));
    return p;
  }

  private vertex(p: { pos: number[]; si: number[]; sw: number[] }, v: Vector3, weights: Weights): void {
    p.pos.push(v.x, v.y, v.z);
    const total = weights.reduce((s, w) => s + w[1], 0) || 1;
    for (let i = 0; i < 4; i++) {
      p.si.push(weights[i]?.[0] ?? 0);
      p.sw.push((weights[i]?.[1] ?? 0) / total);
    }
  }

  /**
   * A closed tube through `rings`, smoothly interpolated, with rounded-over ends. `across` and
   * `deep` are the outline's axes (deep points to the back); `folds` puckers the cloth by this much, m.
   */
  loft(
    mat: MeshStandardMaterial,
    rings: Ring[],
    weights: (v: Vector3) => Weights,
    o: { across?: Vector3; deep?: Vector3; segments?: number; steps?: number; folds?: number; open?: boolean } = {},
  ): void {
    const p = this.part(mat);
    const seg = o.segments ?? 24;
    const steps = o.steps ?? 5;
    const across = o.across ?? new Vector3(1, 0, 0);
    const deep = o.deep ?? new Vector3(0, 0, 1);
    const start = p.pos.length / 3;
    const v = new Vector3();
    const rows: Ring[] = [];
    for (let i = 0; i < rings.length - 1; i++) {
      const [r0, r1, r2, r3] = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(rings.length - 1, i + 2)]];
      const n = i === rings.length - 2 ? steps + 1 : steps;
      for (let s = 0; s < n; s++) {
        const t = s / steps;
        const cr = (a: number, b: number, c: number, d: number) => {
          const m1 = (c - a) / 2;
          const m2 = (d - b) / 2;
          const t2 = t * t;
          const t3 = t2 * t;
          return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c + (t3 - t2) * m2;
        };
        const get = (f: (r: Ring) => number) => cr(f(r0), f(r1), f(r2), f(r3));
        rows.push(
          ring(get((r) => r.c[0]), get((r) => r.c[1]), get((r) => r.c[2]), Math.max(0.001, get((r) => r.w)), Math.max(0.001, get((r) => r.front)), Math.max(0.001, get((r) => r.back)), get((r) => r.square ?? 2)),
        );
      }
    }
    rows.forEach((r, row) => {
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const e = 2 / (r.square ?? 2);
        let x = Math.sign(ca) * Math.abs(ca) ** e * r.w;
        let z = Math.sign(sa) * Math.abs(sa) ** e * (sa > 0 ? r.back : r.front);
        if (o.folds) {
          // Soft diagonal creases.
          const f = 1 + (o.folds * Math.sin(row * 1.15 + Math.sin(a * 2 + row * 0.35) * 1.6) * (0.6 + 0.4 * Math.sin(a * 3 + row))) / Math.max(r.w, 0.03);
          x *= f;
          z *= f;
        }
        v.set(...r.c).addScaledVector(across, x).addScaledVector(deep, z);
        this.vertex(p, v, weights(v));
      }
    });
    // Which way round the rows run decides the winding.
    const dir = new Vector3(...rows[rows.length - 1].c).sub(new Vector3(...rows[0].c));
    const flip = new Vector3().crossVectors(across, deep).dot(dir) > 0;
    const tri = (a: number, b: number, c: number) => (flip ? p.idx.push(a, b, c) : p.idx.push(a, c, b));
    for (let i = 0; i < rows.length - 1; i++) {
      for (let k = 0; k < seg; k++) {
        const a = start + i * seg + k;
        const b = start + i * seg + ((k + 1) % seg);
        tri(a, b, b + seg);
        tri(a, b + seg, a + seg);
      }
    }
    if (o.open) return;
    for (const end of [0, rows.length - 1]) {
      const c = p.pos.length / 3;
      v.set(...rows[end].c);
      this.vertex(p, v, weights(v));
      for (let k = 0; k < seg; k++) {
        const a = start + end * seg + k;
        const b = start + end * seg + ((k + 1) % seg);
        if (end === 0) tri(c, b, a);
        else tri(c, a, b);
      }
    }
  }

  /** A flat strap through `points`, `width` wide and facing along `out` at each. */
  strap(mat: MeshStandardMaterial, points: { at: Vector3; out: Vector3 }[], width: number, thick: number, weights: (v: Vector3) => Weights): void {
    const p = this.part(mat);
    const start = p.pos.length / 3;
    const side = new Vector3();
    const along = new Vector3();
    const v = new Vector3();
    points.forEach((pt, i) => {
      along.subVectors(points[Math.min(points.length - 1, i + 1)].at, points[Math.max(0, i - 1)].at).normalize();
      side.crossVectors(along, pt.out).normalize();
      for (const [s, h] of [[-1, 0], [-1, 1], [1, 1], [1, 0]]) {
        v.copy(pt.at).addScaledVector(side, (s * width) / 2).addScaledVector(pt.out, h * thick);
        this.vertex(p, v, weights(v));
      }
    });
    for (let i = 0; i < points.length - 1; i++) {
      for (let k = 0; k < 4; k++) {
        const a = start + i * 4 + k;
        const b = start + i * 4 + ((k + 1) % 4);
        p.idx.push(a, b, b + 4, a, b + 4, a + 4);
      }
    }
  }

  build(skeleton: Skeleton, shadow: boolean): SkinnedMesh[] {
    return [...this.parts].map(([mat, p]) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(p.pos, 3));
      g.setAttribute('skinIndex', new Uint16BufferAttribute(p.si, 4));
      g.setAttribute('skinWeight', new Float32BufferAttribute(p.sw, 4));
      g.setIndex(p.idx);
      g.computeVertexNormals();
      const m = new SkinnedMesh(g, mat);
      m.castShadow = shadow;
      // Its bounds are the standing pose's; it's always on screen anyway.
      m.frustumCulled = false;
      m.bind(skeleton, new Matrix4());
      return m;
    });
  }
}

/** Joint angles and foot targets for one pose. Forward is +; angles in radians. */
interface Pose {
  /** Hip height above the feet, and how far forward the hips sit, m. */
  hipY: number;
  hipF: number;
  /** Forward lean of the pelvis, of the back on top of it, and the head's look up. */
  pelvis: number;
  back: number;
  look: number;
  /** Twist of the shoulders to the left. */
  twist: number;
  /** Per leg (left, right): ankle forward and up from the ground, toe-up pitch, and sideways spread. */
  footF: [number, number];
  footY: [number, number];
  toe: [number, number];
  spread: [number, number];
  /** Per arm: upper arm raised forward, out to the side, and elbow bend. */
  armF: [number, number];
  armOut: [number, number];
  elbow: [number, number];
}

const POSES = {
  stand: { hipY: 0.915, hipF: 0, pelvis: 0.03, back: 0.04, look: 0.05, twist: 0, footF: [0.05, -0.05], footY: [0, 0], toe: [0, 0], spread: [0.03, 0.03], armF: [0.02, -0.04], armOut: [0.04, 0.04], elbow: [0.3, 0.25] },
  crouch: { hipY: 0.44, hipF: -0.12, pelvis: 0.75, back: 0.4, look: 0.95, twist: 0, footF: [0.2, -0.16], footY: [0, 0.05], toe: [0, -0.5], spread: [0.06, 0.04], armF: [0.75, 0.55], armOut: [0.15, 0.2], elbow: [1.2, 1.3] },
  /** Feet first on one hip: front leg long, back leg folded, a hand trailing on the ground. */
  slide: { hipY: 0.24, hipF: -0.05, pelvis: -0.75, back: 0.25, look: 0.35, twist: 0.25, footF: [0.72, 0.36], footY: [0.06, 0.02], toe: [0.75, 0.2], spread: [0.02, 0.05], armF: [0.75, -0.75], armOut: [0.25, 0.5], elbow: [0.9, 0.35] },
  /** A long bounding leap. */
  air: { hipY: 0.98, hipF: 0, pelvis: 0.18, back: 0.12, look: 0.2, twist: -0.18, footF: [0.38, -0.46], footY: [0.44, 0.34], toe: [-0.1, -0.95], spread: [0.02, 0.04], armF: [-0.45, 0.95], armOut: [0.6, 0.45], elbow: [0.85, 1.0] },
  tuck: { hipY: 0.5, hipF: -0.1, pelvis: 0.35, back: 0.6, look: 0.6, twist: 0, footF: [0.14, 0.04], footY: [0.08, 0.04], toe: [-0.2, -0.3], spread: [0.03, 0.03], armF: [0.95, 0.95], armOut: [0.3, 0.3], elbow: [1.0, 1.0] },
  /** Hands on the lip, pushing down through it with a knee coming up. */
  mantle: { hipY: 0.86, hipF: -0.06, pelvis: 0.45, back: 0.35, look: 0.5, twist: 0, footF: [0.34, -0.3], footY: [0.46, 0.1], toe: [0, -0.8], spread: [0.05, 0.04], armF: [1.15, 1.15], armOut: [0.16, 0.16], elbow: [0.5, 0.5] },
  glide: { hipY: 0.95, hipF: 0, pelvis: 0, back: -0.15, look: 0.75, twist: 0, footF: [-0.06, -0.06], footY: [0.06, 0.06], toe: [-1.1, -1.1], spread: [0.14, 0.14], armF: [0.1, 0.1], armOut: [1.05, 1.05], elbow: [0.1, 0.1] },
} satisfies Record<string, Pose>;

/**
 * One sprint cycle of a foot: [phase, forward, height, toe pitch]. Down in front, back under the
 * body, off the toe, heel up behind, knee through.
 */
const SPRINT: [number, number, number, number][] = [
  [0, 0.36, 0.0, 0.05],
  [0.11, 0.02, 0.0, 0],
  [0.24, -0.42, 0.1, -0.75],
  [0.37, -0.66, 0.38, -1.25],
  [0.52, -0.42, 0.56, -1.1],
  [0.68, 0.12, 0.5, -0.45],
  [0.82, 0.5, 0.36, 0.0],
  [0.93, 0.5, 0.12, 0.15],
];

function sprintFoot(phase: number): [number, number, number] {
  const u = phase - Math.floor(phase);
  const n = SPRINT.length;
  let i = n - 1;
  while (SPRINT[i][0] > u) i--;
  const at = (k: number, c: number) => {
    const w = ((k % n) + n) % n;
    return c === 0 ? SPRINT[w][0] + Math.floor(k / n) : SPRINT[w][c];
  };
  const span = at(i + 1, 0) - at(i, 0);
  const t = (u - at(i, 0)) / span;
  return [1, 2, 3].map((c) => {
    const m1 = ((at(i + 1, c) - at(i - 1, c)) / (at(i + 1, 0) - at(i - 1, 0))) * span;
    const m2 = ((at(i + 2, c) - at(i, c)) / (at(i + 2, 0) - at(i, 0))) * span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * at(i, c) + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * at(i + 1, c) + (t3 - t2) * m2;
  }) as [number, number, number];
}

const copyPose = (p: Pose): Pose => ({ ...p, footF: [...p.footF], footY: [...p.footY], toe: [...p.toe], spread: [...p.spread], armF: [...p.armF], armOut: [...p.armOut], elbow: [...p.elbow] });

function mix(a: Pose, b: Pose, t: number): void {
  if (t <= 0.001) return;
  const rec = a as unknown as Record<string, number | number[]>;
  for (const [key, to] of Object.entries(b)) {
    const from = rec[key];
    if (Array.isArray(from)) for (const i of [0, 1]) from[i] += ((to as number[])[i] - from[i]) * t;
    else rec[key] = from + ((to as number) - from) * t;
  }
}

/** What the model is doing right now, each 0 … 1 unless noted. */
export interface CourierMotion {
  /** Run cycle angle, radians (one leg's full cycle is 2π). */
  stride: number;
  gait: number;
  /** Horizontal speed, m/s. */
  speed: number;
  /** Forward lean, radians. */
  lean: number;
  low: number;
  slide: number;
  tuck: number;
  air: number;
  glide: number;
  /** Mantle progress, or -1. */
  mantle: number;
  /** Landing squash (−) or take-off stretch (+). */
  squash: number;
  /** Where a rope pulls, relative to the body and its facing (x right, y up, z back), or null. */
  rope: Vector3 | null;
  dt: number;
}

export class Courier {
  /** Holds the skeleton and the skinned meshes. */
  readonly root = new Group();
  /** Rides on the back; children placed in standing body coordinates (flames, wings). */
  readonly mount = new Group();
  private readonly bones: Bone[] = [];
  private readonly skeleton: Skeleton;
  private readonly bindQuat = new Quaternion();
  private ropeHold = 0;
  private readonly ropeDir = new Vector3(0, 1, 0);

  constructor(mat: MaterialMaker, ghost: boolean) {
    this.makeBones();
    this.root.updateMatrixWorld(true);
    this.skeleton = new Skeleton(this.bones);
    const s = new Sculptor();
    this.sculpt(s, mat);
    this.root.add(...s.build(this.skeleton, !ghost));
    this.mount.position.set(0, -CHEST_Y, 0);
    this.bones[B.chest].add(this.mount);
  }

  dispose(): void {
    this.skeleton.dispose();
  }

  /** The right hand in world space, for the rope. */
  hand(out: Vector3): Vector3 {
    return this.bones[B.hand[1]].localToWorld(out.set(0, -0.08, 0));
  }

  private makeBones(): void {
    const at: Vector3[] = [];
    const bone = (i: number, parent: number, x: number, y: number, z = 0) => {
      const b = new Bone();
      at[i] = new Vector3(x, y, z);
      b.position.copy(at[i]);
      if (parent >= 0) {
        b.position.sub(at[parent]);
        this.bones[parent].add(b);
      } else this.root.add(b);
      this.bones[i] = b;
    };
    bone(B.pelvis, -1, 0, PELVIS_Y);
    bone(B.spine, B.pelvis, 0, SPINE_Y);
    bone(B.chest, B.spine, 0, CHEST_Y);
    bone(B.neck, B.chest, 0, NECK_Y, 0.01);
    bone(B.head, B.neck, 0, HEAD_Y);
    for (const i of [0, 1]) {
      const side = i === 0 ? -1 : 1;
      bone(B.thigh[i], B.pelvis, side * HIP.x, HIP.y);
      bone(B.shin[i], B.thigh[i], side * HIP.x, HIP.y - THIGH);
      bone(B.foot[i], B.shin[i], side * HIP.x, ANKLE_Y);
      bone(B.upperArm[i], B.chest, side * SHOULDER.x, SHOULDER.y);
      bone(B.foreArm[i], B.upperArm[i], side * ELBOW.x, ELBOW.y, ELBOW.z);
      bone(B.hand[i], B.foreArm[i], side * WRIST.x, WRIST.y, WRIST.z);
    }
  }

  private sculpt(s: Sculptor, mat: MaterialMaker): void {
    const shell = mat('#ff6a1f', { roughness: 0.62, emissive: '#ff5a14', emissiveIntensity: 0.2 });
    const shellDark = mat('#b8430f', { roughness: 0.75, emissive: '#b8430f', emissiveIntensity: 0.12 });
    const cloth = mat('#4a4f5e', { roughness: 0.9 });
    const black = mat('#23262f', { roughness: 0.65 });
    const pack = mat('#6b7284', { roughness: 0.8 });
    const shoe = mat('#e9e6de', { roughness: 0.6 });
    const skin = mat('#a86f4e', { roughness: 0.55, emissive: '#7a3f22', emissiveIntensity: 0.15 });
    const silver = mat('#dfe7ee', { roughness: 0.35, metalness: 0.3, emissive: '#cfe0ee', emissiveIntensity: 0.35 });
    const lens = mat('#1c5c70', { roughness: 0.06, metalness: 0.85, emissive: '#1fb6d8', emissiveIntensity: 0.35 });
    const light = mat('#ff4a3d', { emissive: '#ff2a1c', emissiveIntensity: 1.6 });

    const torso = (v: Vector3): Weights => {
      const chest = smooth(SPINE_Y + 0.02, CHEST_Y + 0.02, v.y);
      const pelvis = 1 - smooth(PELVIS_Y, SPINE_Y + 0.06, v.y);
      const neck = 0.7 * smooth(NECK_Y - 0.04, NECK_Y + 0.06, v.y);
      const spine = Math.max(0, 1 - chest - pelvis);
      return [[B.pelvis, pelvis], [B.spine, spine], [B.chest, chest * (1 - neck)], [B.neck, chest * neck]];
    };
    const only = (bone: number) => (): Weights => [[bone, 1]];

    // The jacket: a boxy, slightly cropped shell, broad at the shoulders.
    s.loft(shell, [
      ring(0, 0.915, 0.0, 0.166, 0.118, 0.134, 2.3),
      ring(0, 0.945, 0.0, 0.174, 0.124, 0.138, 2.3),
      ring(0, 1.02, 0.0, 0.17, 0.122, 0.126, 2.35),
      ring(0, 1.12, 0.0, 0.165, 0.12, 0.115, 2.4),
      ring(0, 1.24, 0.0, 0.18, 0.13, 0.122, 2.45),
      ring(0, 1.34, 0.005, 0.194, 0.128, 0.125, 2.4),
      ring(0, 1.405, 0.01, 0.196, 0.11, 0.114, 2.2),
      ring(0, 1.455, 0.012, 0.168, 0.09, 0.098, 2.05),
      ring(0, 1.495, 0.012, 0.115, 0.08, 0.088),
      ring(0, 1.545, 0.0, 0.076, 0.074, 0.074),
    ], torso, { segments: 40, steps: 6, folds: 0.0022 });
    // Hem and a reflective band round the chest.
    s.loft(shellDark, [ring(0, 0.9, 0, 0.166, 0.118, 0.134, 2.3), ring(0, 0.908, 0, 0.176, 0.127, 0.143, 2.3), ring(0, 0.938, 0, 0.178, 0.128, 0.144, 2.3), ring(0, 0.95, 0, 0.17, 0.12, 0.135, 2.3)], torso, { segments: 40, steps: 2 });
    s.loft(silver, [ring(0, 1.205, 0, 0.17, 0.12, 0.112, 2.45), ring(0, 1.207, 0, 0.181, 0.132, 0.124, 2.45), ring(0, 1.243, 0, 0.1855, 0.1355, 0.1275, 2.45), ring(0, 1.245, 0, 0.17, 0.12, 0.112, 2.45)], torso, { segments: 40, steps: 1 });
    // The zip.
    s.loft(shellDark, [ring(0, 0.96, -0.121, 0.007, 0.004), ring(0, 1.12, -0.121, 0.007, 0.004), ring(0, 1.24, -0.133, 0.007, 0.006), ring(0, 1.35, -0.124, 0.007, 0.004), ring(0, 1.44, -0.088, 0.007, 0.004)], torso, { segments: 8, steps: 4 });

    for (const i of [0, 1]) {
      const side = i === 0 ? -1 : 1;

      // Sleeves: from inside the shoulder, over the deltoid and down to a snug cuff.
      const arm = (v: Vector3): Weights => {
        const fore = 1 - smooth(ELBOW.y - 0.045, ELBOW.y + 0.045, v.y);
        const chest = 0.85 * (1 - smooth(SHOULDER.x - 0.045, SHOULDER.x + 0.025, Math.abs(v.x))) * smooth(ELBOW.y + 0.1, SHOULDER.y - 0.06, v.y);
        return [[B.chest, chest], [B.upperArm[i], (1 - fore) * (1 - chest)], [B.foreArm[i], fore]];
      };
      const armAxis = new Vector3(1, side * 0.17, 0).normalize();
      s.loft(shell, [
        ring(side * 0.146, 1.462, 0.01, 0.012, 0.03, 0.03),
        ring(side * 0.158, 1.452, 0.01, 0.036, 0.058, 0.06),
        ring(side * 0.176, 1.424, 0.008, 0.057, 0.073, 0.074),
        ring(side * 0.192, 1.38, 0.005, 0.063, 0.074, 0.073),
        ring(side * 0.205, 1.31, 0.004, 0.058, 0.066, 0.066),
        ring(side * 0.222, 1.21, 0.008, 0.052, 0.058, 0.06),
        ring(side * ELBOW.x, ELBOW.y, 0.012, 0.05, 0.052, 0.058),
        ring(side * 0.243, 1.06, 0.004, 0.051, 0.055, 0.054),
        ring(side * 0.253, 0.975, -0.008, 0.044, 0.047, 0.047),
        ring(side * 0.258, 0.93, -0.015, 0.042, 0.045, 0.045),
        ring(side * 0.26, 0.918, -0.017, 0.034, 0.037, 0.037),
      ], arm, { across: armAxis, segments: 22, steps: 5, folds: 0.0026 });
      s.loft(silver, [ring(side * 0.246, 1.03, 0.0, 0.046, 0.049, 0.049), ring(side * 0.2462, 1.029, 0.0, 0.0525, 0.056, 0.0555), ring(side * 0.249, 1.002, -0.004, 0.05, 0.0535, 0.053), ring(side * 0.2492, 1.001, -0.004, 0.044, 0.047, 0.047)], arm, { across: armAxis, segments: 22, steps: 1 });

      // Gloves: palm, four curled fingers and a thumb.
      const hand = only(B.hand[i]);
      const hx = side * WRIST.x;
      s.loft(black, [
        ring(hx, 0.935, -0.016, 0.025, 0.031, 0.031),
        ring(hx, 0.9, -0.02, 0.026, 0.032, 0.031),
        ring(hx + side * 0.004, 0.86, -0.024, 0.021, 0.042, 0.038, 2.6),
        ring(hx + side * 0.004, 0.82, -0.027, 0.018, 0.045, 0.039, 2.8),
        ring(hx + side * 0.002, 0.8, -0.028, 0.015, 0.042, 0.036, 2.6),
      ], hand, { segments: 16, steps: 3 });
      for (let f = 0; f < 4; f++) {
        const z = -0.06 + f * 0.0212;
        const len = [0.92, 1.05, 1, 0.8][f];
        const r = 0.0105 - (f === 3 ? 0.001 : 0);
        s.loft(black, [
          ring(hx + side * 0.004, 0.812, z, r, r),
          ring(hx + side * 0.002, 0.812 - 0.03 * len, z, r, r),
          ring(hx - side * 0.012, 0.812 - 0.05 * len, z, r, r),
          ring(hx - side * 0.034, 0.812 - 0.048 * len, z, r, r),
          ring(hx - side * 0.044, 0.812 - 0.036 * len, z, r * 0.9, r * 0.9),
        ], hand, { segments: 8, steps: 3, across: new Vector3(0.75, -side * 0.66, 0) });
      }
      s.loft(black, [ring(hx - side * 0.002, 0.872, -0.052, 0.013, 0.012), ring(hx - side * 0.012, 0.845, -0.074, 0.0125, 0.0115), ring(hx - side * 0.022, 0.815, -0.08, 0.0105, 0.01)], hand, { segments: 10, steps: 4 });

      // Joggers: roomy thigh, tapered knee, calf, gathered at the ankle.
      const x = side * HIP.x;
      const kneeY = HIP.y - THIGH;
      const leg = (v: Vector3): Weights => {
        const shin = 1 - smooth(kneeY - 0.055, kneeY + 0.055, v.y);
        const pelvis = smooth(HIP.y - 0.05, HIP.y + 0.05, v.y);
        return [[B.pelvis, pelvis], [B.thigh[i], (1 - shin) * (1 - pelvis)], [B.shin[i], shin]];
      };
      s.loft(cloth, [
        ring(side * 0.066, 0.99, 0.004, 0.066, 0.078, 0.085),
        ring(side * 0.076, 0.925, 0.004, 0.082, 0.094, 0.11),
        ring(side * 0.088, 0.85, 0.0, 0.089, 0.1, 0.108),
        ring(x, 0.74, -0.004, 0.083, 0.094, 0.092),
        ring(x, 0.6, -0.006, 0.071, 0.08, 0.075),
        ring(x, kneeY, -0.008, 0.061, 0.068, 0.062),
        ring(x, 0.39, 0.004, 0.06, 0.06, 0.07),
        ring(x, 0.29, 0.01, 0.056, 0.055, 0.069),
        ring(x, 0.19, 0.008, 0.047, 0.048, 0.054),
        ring(x, 0.145, 0.004, 0.047, 0.05, 0.052),
        ring(x, 0.128, 0.004, 0.037, 0.04, 0.042),
      ], leg, { segments: 26, steps: 6, folds: 0.0032 });
      // Cargo pocket and a reflective band on the calf.
      s.loft(cloth, [ring(x + side * 0.072, 0.755, 0, 0.01, 0.045, 0.045, 4), ring(x + side * 0.076, 0.75, 0, 0.018, 0.052, 0.052, 4), ring(x + side * 0.066, 0.64, 0, 0.018, 0.05, 0.05, 4), ring(x + side * 0.062, 0.632, 0, 0.01, 0.045, 0.045, 4)], leg, { segments: 20, steps: 2 });
      s.loft(silver, [ring(x, 0.315, 0.009, 0.05, 0.05, 0.062), ring(x, 0.314, 0.009, 0.061, 0.06, 0.0745), ring(x, 0.288, 0.01, 0.06, 0.059, 0.0735), ring(x, 0.287, 0.01, 0.05, 0.05, 0.062)], leg, { segments: 26, steps: 1 });

      // High-top trainers, lofted heel to toe: pale upper, orange collar, a thick pale sole.
      const foot = only(B.foot[i]);
      const along = { across: new Vector3(1, 0, 0), deep: new Vector3(0, 1, 0), segments: 22, steps: 4 };
      const out = side * 0.006;
      s.loft(shoe, [
        ring(x, 0.062, 0.082, 0.018, 0.02, 0.02),
        ring(x, 0.064, 0.072, 0.034, 0.036, 0.05, 2.4),
        ring(x, 0.064, 0.03, 0.041, 0.038, 0.062, 2.4),
        ring(x, 0.06, -0.03, 0.043, 0.036, 0.056, 2.4),
        ring(x + out, 0.054, -0.09, 0.047, 0.032, 0.036, 2.4),
        ring(x + out, 0.048, -0.145, 0.046, 0.026, 0.026, 2.4),
        ring(x + out * 0.6, 0.044, -0.182, 0.032, 0.02, 0.017, 2.2),
        ring(x + out * 0.4, 0.042, -0.194, 0.014, 0.01, 0.009),
      ], foot, along);
      s.loft(shoe, [ring(x, 0.085, 0.02, 0.042, 0.052, 0.05), ring(x, 0.125, 0.018, 0.043, 0.047, 0.05), ring(x, 0.15, 0.014, 0.045, 0.047, 0.051)], foot, { segments: 22 });
      s.loft(shellDark, [ring(x, 0.138, 0.016, 0.0455, 0.049, 0.0525), ring(x, 0.146, 0.015, 0.049, 0.052, 0.056), ring(x, 0.158, 0.014, 0.0485, 0.0515, 0.055), ring(x, 0.162, 0.014, 0.043, 0.046, 0.049)], foot, { segments: 22, steps: 2 });
      // Tongue and laces.
      for (let l = 0; l < 4; l++) {
        const t = l / 3;
        s.loft(black, [ring(x - 0.026, 0.092 + 0.03 * t, -0.076 + 0.046 * t, 0.003, 0.004), ring(x, 0.1 + 0.03 * t, -0.08 + 0.046 * t, 0.003, 0.004), ring(x + 0.026, 0.092 + 0.03 * t, -0.076 + 0.046 * t, 0.003, 0.004)], foot, { across: new Vector3(0, 0, 1), deep: new Vector3(0, 1, 0), segments: 6, steps: 3 });
      }
      s.loft(silver, [
        ring(x, 0.018, 0.092, 0.024, 0.017, 0.014, 3),
        ring(x, 0.018, 0.08, 0.042, 0.018, 0.018, 3),
        ring(x, 0.018, 0.0, 0.045, 0.018, 0.018, 3),
        ring(x + out, 0.018, -0.1, 0.053, 0.018, 0.015, 3),
        ring(x + out, 0.02, -0.16, 0.047, 0.018, 0.013, 3),
        ring(x + out * 0.5, 0.025, -0.2, 0.024, 0.014, 0.011, 2.6),
      ], foot, along);

      // Pack straps, over the shoulder and down the front to under the arm.
      const sx = side * 0.098;
      const v3 = (a: number, b: number, c: number) => new Vector3(a, b, c);
      s.strap(black, [
        { at: v3(sx, 1.36, 0.128), out: v3(0, 0.2, 1).normalize() },
        { at: v3(sx, 1.43, 0.112), out: v3(0, 0.7, 0.7).normalize() },
        { at: v3(sx, 1.472, 0.06), out: v3(side * 0.2, 0.95, 0.3).normalize() },
        { at: v3(sx, 1.482, 0.01), out: v3(side * 0.2, 1, 0).normalize() },
        { at: v3(sx, 1.462, -0.05), out: v3(side * 0.2, 0.9, -0.5).normalize() },
        { at: v3(sx, 1.415, -0.1), out: v3(side * 0.1, 0.5, -0.9).normalize() },
        { at: v3(sx * 1.05, 1.34, -0.124), out: v3(side * 0.1, 0.1, -1).normalize() },
        { at: v3(sx * 1.15, 1.24, -0.126), out: v3(side * 0.2, 0, -1).normalize() },
        { at: v3(sx * 1.45, 1.15, -0.1), out: v3(side * 0.6, 0, -0.8).normalize() },
        { at: v3(side * 0.172, 1.1, -0.02), out: v3(side, 0, 0) },
        { at: v3(side * 0.158, 1.08, 0.07), out: v3(side * 0.8, 0, 0.6).normalize() },
        { at: v3(side * 0.12, 1.075, 0.125), out: v3(side * 0.3, 0, 1).normalize() },
      ], 0.036, 0.008, torso);

      // Thruster nozzles under the pack.
      s.loft(black, [ring(side * 0.07, 1.06, 0.195, 0.028, 0.028), ring(side * 0.07, 1.03, 0.195, 0.026, 0.026), ring(side * 0.07, 1.005, 0.195, 0.035, 0.035), ring(side * 0.07, 1.0, 0.195, 0.026, 0.026)], only(B.chest), { segments: 16, steps: 2 });
    }

    // Chest strap.
    s.strap(black, [-0.1, -0.05, 0, 0.05, 0.1].map((x) => ({ at: new Vector3(x, 1.32, -0.127 - 0.004 * (1 - Math.abs(x) * 10)), out: new Vector3(0, 0, -1) })), 0.018, 0.009, torso);

    // The pack: slim roll-top, a front pocket, a reflective strip and a red tail light.
    const back = only(B.chest);
    s.loft(pack, [
      ring(0, 1.05, 0.185, 0.1, 0.045, 0.045, 3.2),
      ring(0, 1.065, 0.187, 0.122, 0.062, 0.058, 3.6),
      ring(0, 1.18, 0.19, 0.13, 0.066, 0.068, 3.6),
      ring(0, 1.32, 0.187, 0.127, 0.062, 0.062, 3.6),
      ring(0, 1.41, 0.18, 0.118, 0.05, 0.05, 3.2),
      ring(0, 1.435, 0.178, 0.112, 0.03, 0.03, 3),
    ], back, { segments: 36, steps: 5, folds: 0.0012 });
    s.loft(pack, [ring(-0.122, 1.45, 0.178, 0.018, 0.022), ring(-0.115, 1.45, 0.178, 0.025, 0.031), ring(0, 1.455, 0.178, 0.026, 0.032), ring(0.115, 1.45, 0.178, 0.025, 0.031), ring(0.122, 1.45, 0.178, 0.018, 0.022)], back, { across: new Vector3(0, 1, 0), segments: 18, steps: 2 });
    s.loft(pack, [ring(0, 1.09, 0.25, 0.08, 0.02, 0.008, 4), ring(0, 1.1, 0.25, 0.092, 0.02, 0.02, 4), ring(0, 1.23, 0.25, 0.092, 0.02, 0.022, 4), ring(0, 1.245, 0.25, 0.082, 0.02, 0.01, 4)], back, { segments: 28, steps: 3 });
    s.loft(silver, [ring(0, 1.275, 0.187, 0.12, 0.05, 0.055, 3.6), ring(0, 1.276, 0.188, 0.1305, 0.0655, 0.0675, 3.6), ring(0, 1.3, 0.188, 0.1295, 0.0645, 0.0665, 3.6), ring(0, 1.301, 0.187, 0.12, 0.05, 0.055, 3.6)], back, { segments: 36, steps: 1 });
    s.loft(light, [ring(0, 1.333, 0.25, 0.024, 0.006, 0.003, 4), ring(0, 1.336, 0.25, 0.027, 0.006, 0.006, 4), ring(0, 1.35, 0.249, 0.027, 0.006, 0.006, 4), ring(0, 1.353, 0.249, 0.024, 0.006, 0.003, 4)], back, { segments: 12, steps: 1 });

    // Head: skin where it shows, a gaiter over the nose and mouth, wraparound goggles.
    const head = (v: Vector3): Weights => {
      const h = smooth(NECK_Y + 0.02, HEAD_Y + 0.02, v.y);
      return [[B.neck, 1 - h], [B.head, h]];
    };
    s.loft(skin, [
      ring(0, 1.585, -0.012, 0.045, 0.06, 0.05),
      ring(0, 1.62, -0.006, 0.066, 0.082, 0.07),
      ring(0, 1.68, 0.0, 0.074, 0.088, 0.088),
      ring(0, 1.74, 0.004, 0.073, 0.082, 0.09),
      ring(0, 1.785, 0.008, 0.052, 0.056, 0.066),
      ring(0, 1.8, 0.01, 0.015, 0.015, 0.02),
    ], head, { segments: 28 });
    s.loft(black, [
      ring(0, 1.48, 0.0, 0.068, 0.066, 0.068),
      ring(0, 1.54, -0.004, 0.06, 0.062, 0.062),
      ring(0, 1.578, -0.012, 0.058, 0.075, 0.062),
      ring(0, 1.61, -0.012, 0.068, 0.088, 0.075),
      ring(0, 1.645, -0.007, 0.076, 0.1, 0.085),
      ring(0, 1.666, -0.003, 0.0765, 0.099, 0.088),
      ring(0, 1.674, 0, 0.07, 0.085, 0.082),
    ], head, { segments: 30, folds: 0.0012 });
    s.loft(black, [ring(0, 1.664, 0, 0.07, 0.085, 0.085, 2.3), ring(0, 1.668, 0, 0.081, 0.102, 0.092, 2.3), ring(0, 1.722, 0, 0.081, 0.099, 0.093, 2.3), ring(0, 1.728, 0, 0.07, 0.084, 0.085, 2.3)], head, { segments: 32, steps: 2 });
    s.loft(lens, [ring(0, 1.671, -0.012, 0.06, 0.08, 0.02, 2.5), ring(0, 1.675, -0.012, 0.0755, 0.0975, 0.03, 2.5), ring(0, 1.697, -0.012, 0.077, 0.101, 0.03, 2.5), ring(0, 1.716, -0.012, 0.0755, 0.095, 0.03, 2.5), ring(0, 1.72, -0.012, 0.06, 0.08, 0.02, 2.5)], head, { segments: 32, steps: 3 });

    // The hood, lofted from inside its opening, out round the rim and over the back of the head.
    const hoodUp = { across: new Vector3(1, 0, 0), deep: new Vector3(0, 1, 0), segments: 36, steps: 5 };
    s.loft(shellDark, [ring(0, 1.68, 0.03, 0.08, 0.1, 0.112, 2.15), ring(0, 1.68, -0.03, 0.086, 0.11, 0.112, 2.15), ring(0, 1.68, -0.07, 0.088, 0.118, 0.106, 2.15)], head, { ...hoodUp, open: true });
    s.loft(shell, [
      ring(0, 1.68, -0.064, 0.086, 0.116, 0.104, 2.15),
      ring(0, 1.68, -0.086, 0.09, 0.122, 0.109, 2.15),
      ring(0, 1.68, -0.08, 0.097, 0.13, 0.117, 2.15),
      ring(0, 1.68, -0.035, 0.105, 0.15, 0.126, 2.2),
      ring(0, 1.68, 0.02, 0.11, 0.17, 0.128, 2.2),
      ring(0, 1.67, 0.07, 0.109, 0.185, 0.127, 2.15),
      ring(0, 1.64, 0.112, 0.099, 0.17, 0.122, 2.1),
      ring(0, 1.6, 0.142, 0.075, 0.13, 0.1, 2),
      ring(0, 1.565, 0.158, 0.025, 0.055, 0.045),
    ], head, { ...hoodUp, folds: 0.0022 });
    // Its seam, front to back over the crown.
    const seam: [number, number][] = [[1.792, -0.084], [1.799, -0.07], [1.807, -0.03], [1.809, 0.02], [1.798, 0.07], [1.763, 0.113], [1.703, 0.143], [1.62, 0.16]];
    s.strap(shellDark, seam.map(([y, z], i) => {
      const [a, b] = [seam[Math.max(0, i - 1)], seam[Math.min(seam.length - 1, i + 1)]];
      return { at: new Vector3(0, y - 0.003, z), out: new Vector3(0, b[1] - a[1], a[0] - b[0]).normalize() };
    }), 0.009, 0.006, head);
    // The cowl the hood gathers into round the neck.
    s.loft(shell, [
      ring(0, 1.44, 0.014, 0.15, 0.092, 0.108),
      ring(0, 1.475, 0.014, 0.142, 0.104, 0.122),
      ring(0, 1.51, 0.014, 0.12, 0.108, 0.13),
      ring(0, 1.55, 0.016, 0.104, 0.1, 0.13),
      ring(0, 1.59, 0.022, 0.096, 0.078, 0.12),
      ring(0, 1.615, 0.03, 0.08, 0.05, 0.1),
    ], (v) => {
      const h = smooth(NECK_Y - 0.02, HEAD_Y + 0.02, v.y);
      return [[B.chest, (1 - h) * 0.7], [B.neck, (1 - h) * 0.3], [B.head, h]];
    }, { segments: 32, folds: 0.0035 });
  }

  /** Poses the skeleton for this frame. */
  update(m: CourierMotion): void {
    const p = copyPose(POSES.stand);
    const slide = m.slide;
    mix(p, POSES.crouch, m.low * (1 - slide) * (1 - m.tuck));
    this.run(p, m);
    mix(p, POSES.air, m.air * (1 - m.tuck) * (1 - m.low * 0.5));
    mix(p, POSES.tuck, m.tuck);
    mix(p, POSES.slide, slide);
    mix(p, POSES.glide, m.glide);
    if (m.mantle >= 0) mix(p, POSES.mantle, Math.sin(Math.PI * Math.min(1, m.mantle * 0.8 + 0.2)));
    // Landings sink into the knees; take-offs stretch.
    p.hipY = Math.max(0.2, p.hipY + m.squash * 0.8);
    p.pelvis -= Math.min(0, m.squash) * 0.8;
    this.aimRope(m);
    this.apply(p);
  }

  /** Layers the run cycle on: a jog when slow, a full sprint with a hard arm drive at speed. */
  private run(p: Pose, m: CourierMotion): void {
    const g = m.gait;
    if (g < 0.001) {
      p.pelvis += m.lean * 0.4;
      p.back += m.lean * 0.4;
      return;
    }
    const drive = MathUtils.clamp(0.35 + m.speed / 20, 0, 1);
    const phase = m.stride / (Math.PI * 2);
    const upright = 1 - m.low;
    for (const i of [0, 1]) {
      const u = phase + i * 0.5;
      const [f, y, toe] = sprintFoot(u);
      p.footF[i] += (f * drive - p.footF[i]) * g;
      p.footY[i] += (y * drive * (0.4 + 0.6 * upright) - p.footY[i]) * g;
      p.toe[i] += (toe * drive - p.toe[i]) * g;
      p.spread[i] += (-0.035 - p.spread[i]) * g * upright;
      // Each arm swings with the opposite leg.
      const swing = -Math.cos((u - 0.9) * Math.PI * 2);
      p.armF[i] += (-0.05 + 0.95 * swing * drive - p.armF[i]) * g * upright;
      p.elbow[i] += (1.45 + 0.35 * swing - p.elbow[i]) * g * upright;
      p.armOut[i] += (0.14 - p.armOut[i]) * g * upright;
    }
    // Lowest at mid-stance, floating between steps.
    const float = Math.cos((phase - 0.36) * Math.PI * 4);
    p.hipY += (0.875 + 0.035 * float * drive - p.hipY) * g * upright;
    p.twist += Math.cos((phase - 0.9) * Math.PI * 2) * 0.28 * drive * g * upright;
    p.pelvis += m.lean * 0.45;
    p.back += m.lean * 0.45;
    p.look += m.lean * 0.75;
  }

  private aimRope(m: CourierMotion): void {
    this.ropeHold += ((m.rope ? 1 : 0) - this.ropeHold) * (1 - Math.exp(-18 * m.dt));
    if (m.rope) this.ropeDir.copy(m.rope).normalize();
  }

  private apply(p: Pose): void {
    const b = this.bones;
    // Facing -Z, tipping forward is a negative turn about X; raising a limb forward is a positive one.
    b[B.pelvis].position.set(0, p.hipY + (PELVIS_Y - HIP.y) * Math.cos(p.pelvis), -p.hipF - (PELVIS_Y - HIP.y) * Math.sin(p.pelvis));
    b[B.pelvis].rotation.set(-p.pelvis, -p.twist * 0.35, 0);
    b[B.spine].rotation.set(-p.back * 0.5, p.twist * 0.55, 0);
    b[B.chest].rotation.set(-p.back * 0.5, p.twist * 0.8, 0);
    b[B.neck].rotation.set(p.look * 0.45, -p.twist * 0.5, 0);
    b[B.head].rotation.set(p.look * 0.55, -p.twist * 0.5, 0);
    for (const i of [0, 1]) {
      const side = i === 0 ? -1 : 1;
      this.leg(i, p, side);
      b[B.upperArm[i]].rotation.set(p.armF[i], side * -0.12 * Math.max(0, p.armF[i]), side * p.armOut[i], 'ZXY');
      b[B.foreArm[i]].rotation.set(p.elbow[i], 0, side * -0.12 * Math.min(1, p.elbow[i]));
      b[B.hand[i]].rotation.set(0.1, 0, 0);
    }
    if (this.ropeHold > 0.01) this.reachRope();
  }

  /** Two-bone IK: hip and knee angles that put the ankle on its target, and the foot at its pitch. */
  private leg(i: number, p: Pose, side: number): void {
    const forward = p.footF[i] - p.hipF;
    const down = p.hipY - (p.footY[i] + ANKLE_Y);
    const d = MathUtils.clamp(Math.hypot(forward, down), 0.12, (THIGH + SHIN) * 0.998);
    const toTarget = Math.atan2(forward, down);
    const atHip = Math.acos(MathUtils.clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
    const atKnee = Math.acos(MathUtils.clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
    const thigh = toTarget + atHip;
    const knee = atKnee - Math.PI;
    const out = Math.atan2(p.spread[i], 0.85) * side;
    const b = this.bones;
    b[B.thigh[i]].rotation.set(thigh + p.pelvis, p.twist * 0.35, out);
    b[B.shin[i]].rotation.set(knee, 0, 0);
    b[B.foot[i]].rotation.set(MathUtils.clamp(p.toe[i] - thigh - knee, -0.9, 0.7), 0, -out);
  }

  /** The right arm out along the rope. */
  private reachRope(): void {
    const arm = this.bones[B.upperArm[1]];
    const chest = this.bones[B.chest];
    // The rope's direction in the chest's own frame.
    const inv = new Quaternion().multiplyQuaternions(this.bones[B.pelvis].quaternion, this.bones[B.spine].quaternion).multiply(chest.quaternion).invert();
    const dir = this.ropeDir.clone().applyQuaternion(inv);
    const rest = new Vector3(WRIST.x - SHOULDER.x, WRIST.y - SHOULDER.y, WRIST.z).normalize();
    this.bindQuat.setFromUnitVectors(rest, dir);
    arm.quaternion.slerp(this.bindQuat, this.ropeHold);
    this.bones[B.foreArm[1]].quaternion.slerp(new Quaternion(), this.ropeHold);
  }
}
