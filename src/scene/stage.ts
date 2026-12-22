/**
 * The stage: one helix, one camera, one light, no framework.
 *
 * While something moves, every frame is drawn once and shown. When the view
 * comes to rest, frames are averaged: each one is taken from a slightly
 * different point on the lens and with the light in a slightly different place,
 * so after about a second the picture has true depth of field, soft shadows and
 * clean edges. Then drawing stops altogether, and the graphics card is idle
 * until something changes.
 */

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  FloatType,
  Group,
  HalfFloatType,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type MeshPhysicalMaterial,
  type ShaderMaterial,
  type ShadowMaterial,
} from "three";

import { BASE_ATOMS, COMPLEMENT, HYDROGEN_BONDS, place, RISE, TWIST, type Base } from "./bdna";
import { EXTENT, unpack, type PackedPiece } from "./pack";
import { averagePass, developPass, KEY_DIRECTION, porcelain, studio, tabletop } from "./porcelain";

/** Colour of a glaze, as display RGB hex, and how much of it (0 to 1). */
export interface Glaze {
  color: string;
  amount: number;
}

export interface StagePair {
  /** Stays the same for as long as it is the same physical base pair. */
  id: string;
  /** Place along the sequence. */
  at: number;
  /** The letter on the strand that is read left to right. */
  base: Base;
  glaze?: Glaze;
  /** Glaze for the partner letter, when it should differ. */
  partnerGlaze?: Glaze;
}

export interface StageView {
  /** Position along the sequence that sits at the anchor. Fractions are fine. */
  focus: number;
  /** How many base pairs fit across the canvas. */
  span: number;
  /** Turn of the helix axis away from the picture plane, in degrees. */
  yaw: number;
  /** Look down on the helix, in degrees. */
  pitch: number;
  /** Tilt of the helix axis on screen, in degrees. */
  roll: number;
  /** Turn around the helix axis, in degrees. 180 looks into the major groove. */
  spin: number;
  /** Where the focus sits on the canvas, as fractions of its size. */
  anchorX: number;
  anchorY: number;
  /** Lens radius as a percentage of the distance: 0 keeps everything sharp. */
  aperture: number;
}

const DEFAULT_VIEW: StageView = {
  focus: 0,
  span: 26,
  yaw: 26,
  pitch: 12,
  roll: 0,
  spin: 172,
  anchorX: 0.5,
  anchorY: 0.5,
  aperture: 1.6,
};

/** Seconds for each part of the view to settle. */
const SETTLE: Record<keyof StageView, number> = {
  focus: 0.62,
  span: 0.7,
  yaw: 0.7,
  pitch: 0.7,
  roll: 0.7,
  spin: 0.55,
  anchorX: 0.7,
  anchorY: 0.7,
  aperture: 0.7,
};

/**
 * What is given up, one step after another, on a machine that cannot keep up.
 * Detail in motion goes first, because nobody can see it there. `moving` and
 * `still` say how many levels coarser the pieces are, `samples` how many
 * pictures are averaged once everything rests.
 */
const STEPS = [
  { moving: 0, still: 0, samples: 144, pixels: 3_400_000, shadow: 3072 },
  { moving: 1, still: 0, samples: 144, pixels: 3_400_000, shadow: 3072 },
  { moving: 2, still: 0, samples: 96, pixels: 1_900_000, shadow: 2048 },
  { moving: 2, still: 1, samples: 64, pixels: 1_000_000, shadow: 1024 },
  { moving: 2, still: 2, samples: 24, pixels: 500_000, shadow: 1024 },
  { moving: 2, still: 2, samples: 6, pixels: 180_000, shadow: 512 },
] as const;

/** Phones start lower: their screens are small and their batteries too. */
function firstStep(renderer: WebGLRenderer): number {
  const context = renderer.getContext();
  const names = context.getExtension("WEBGL_debug_renderer_info");
  const name = String(context.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  // Without a graphics card, the processor has to draw everything.
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return STEPS.length - 1;
  return window.matchMedia("(pointer: coarse)").matches ? 2 : 0;
}

/** Å from the helix axis to the table behind it. */
const WALL = 13.5;
const REACH = 46;
const CAPACITY = REACH * 4 + 8;

interface LivePair {
  id: string;
  base: Base;
  at: Spring;
  /** 0 absent, 1 in place. */
  presence: Spring;
  leaving: boolean;
  tint: Tint;
  partner: Tint;
}

/** Critically damped motion: eases in and out, never overshoots, can be redirected mid-way. */
class Spring {
  velocity = 0;
  constructor(
    public value: number,
    public target = value,
  ) {}

  step(dt: number, settle: number): boolean {
    if (this.value === this.target && this.velocity === 0) return false;
    const omega = 4.6 / settle;
    const x = this.value - this.target;
    const decay = Math.exp(-omega * dt);
    const drift = this.velocity + omega * x;
    this.value = this.target + (x + drift * dt) * decay;
    this.velocity = (this.velocity - omega * drift * dt) * decay;
    if (Math.abs(this.value - this.target) < 5e-4 && Math.abs(this.velocity) < 4e-3) {
      this.value = this.target;
      this.velocity = 0;
    }
    return true;
  }

  jump(to: number): void {
    this.value = to;
    this.target = to;
    this.velocity = 0;
  }
}

class Tint {
  readonly now = new Float32Array(4);
  readonly goal = new Float32Array(4);

  aim(glaze: Glaze | undefined): void {
    const amount = glaze?.amount ?? 0;
    if (glaze && amount > 0) {
      const color = new Color(glaze.color);
      // A bare piece takes the new colour at once and only the amount fades in.
      if (this.now[3]! < 0.01) this.now.set([color.r, color.g, color.b, this.now[3]!]);
      this.goal.set([color.r, color.g, color.b, amount]);
    } else {
      this.goal.set([this.now[0]!, this.now[1]!, this.now[2]!, 0]);
    }
  }

  step(dt: number): boolean {
    const share = 1 - Math.exp(-dt / 0.13);
    let moving = false;
    for (let i = 0; i < 4; i += 1) {
      const gap = this.goal[i]! - this.now[i]!;
      if (Math.abs(gap) < 0.002) this.now[i] = this.goal[i]!;
      else {
        this.now[i] = this.now[i]! + gap * share;
        moving = true;
      }
    }
    return moving;
  }

  finish(): void {
    this.now.set(this.goal);
  }
}

class PieceMesh {
  readonly mesh: InstancedMesh;
  private readonly tint: InstancedBufferAttribute;
  private readonly fade: InstancedBufferAttribute;
  private count = 0;

  constructor(piece: PackedPiece, material: MeshPhysicalMaterial) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(piece.position, 3, true));
    geometry.setAttribute("normal", new BufferAttribute(piece.normal, 3, true));
    geometry.setAttribute("surface", new BufferAttribute(piece.surface, 2, true));
    geometry.setIndex(new BufferAttribute(piece.index, 1));
    this.tint = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
    this.fade = new InstancedBufferAttribute(new Float32Array(CAPACITY), 1);
    this.tint.setUsage(DynamicDrawUsage);
    this.fade.setUsage(DynamicDrawUsage);
    geometry.setAttribute("aTint", this.tint);
    geometry.setAttribute("aFade", this.fade);
    this.mesh = new InstancedMesh(geometry, material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  begin(): void {
    this.count = 0;
  }

  add(matrix: Matrix4, tint: Float32Array, fade: number): void {
    if (this.count >= CAPACITY) return;
    this.mesh.setMatrixAt(this.count, matrix);
    this.tint.array.set(tint, this.count * 4);
    this.fade.array[this.count] = fade;
    this.count += 1;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}

/** Low-discrepancy points in six dimensions, so that few samples already look even. */
const PHI6 = 1.1347241384015194;
const STEPS6 = Array.from({ length: 6 }, (_, i) => (1 / PHI6 ** (i + 1)) % 1);
function sample(n: number, dimension: number): number {
  return (0.5 + STEPS6[dimension]! * (n + 1)) % 1;
}

/** Uniform point on a disc from two numbers in 0…1. */
function disc(u: number, v: number): [number, number] {
  const r = Math.sqrt(u);
  const phi = 2 * Math.PI * v;
  return [r * Math.cos(phi), r * Math.sin(phi)];
}

/** Turns the helix axis (z in `bdna.ts`) to run left to right without mirroring it. */
const LAY_DOWN = new Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
const FLIP = new Matrix4().makeScale(1, -1, -1);
const SIZE = new Matrix4().makeScale(EXTENT, EXTENT, EXTENT);
const NO_TINT = new Float32Array(4);
/** The two strands are fired darker than the letters between them, so the twisted ladder reads at a glance. A neutral grey: colour is kept for evidence. */
const SPINE = new Float32Array([0.05, 0.056, 0.064, 0.9]);

export class HelixStage {
  /** Called after each drawn frame, so labels can follow the molecule. */
  onFrame: (() => void) | null = null;
  /** Called once the graphics context is lost and the stage can no longer draw. */
  onLost: (() => void) | null = null;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(19, 1, 20, 900);
  private readonly molecule = new Group();
  private readonly key = new DirectionalLight(0xfffcf7, 2.9);
  /** The surface the molecule lies above: turned with it, and seen only where a shadow falls. */
  private readonly table = new Group();
  private readonly wall: Mesh<PlaneGeometry, ShadowMaterial>;
  private readonly shift = { value: 0 };
  private readonly atoms = { uAtoms: { value: 0 }, uShift: this.shift };
  private readonly tableEnds = { value: new Vector2(-1, 1) };
  private readonly material: MeshPhysicalMaterial;
  private readonly pieces = new Map<string, PieceMesh>();
  private beads: PieceMesh | null = null;

  private readonly screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly average = averagePass();
  private readonly develop = developPass();
  private readonly shot: WebGLRenderTarget;
  private readonly sums: [WebGLRenderTarget, WebGLRenderTarget];

  private readonly view: Record<keyof StageView, Spring>;
  private readonly atomsAmount = new Spring(0);
  private pairs: LivePair[] = [];
  private samples = 0;
  private frame = 0;
  private last = 0;
  private slow = 0;
  private perFrame = 1;
  /** Being turned by hand until this time. */
  private heldUntil = 0;
  private asleep = false;
  private disposed = false;
  private still: boolean;
  private width = 1;
  private height = 1;
  /** Place in the list of things to give up. */
  private step: number;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: { view?: Partial<StageView>; reducedMotion?: boolean } = {},
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
      stencil: false,
      depth: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.autoClear = false;
    this.still = options.reducedMotion ?? false;
    this.step = firstStep(this.renderer);

    const start = { ...DEFAULT_VIEW, ...options.view };
    this.view = Object.fromEntries(
      Object.entries(start).map(([key, value]) => [key, new Spring(value)]),
    ) as Record<keyof StageView, Spring>;

    this.material = porcelain(this.atoms);
    this.scene.environment = studio(this.renderer);
    this.scene.environmentIntensity = 0.62;
    this.scene.add(this.molecule, this.key, this.key.target);

    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(STEPS[this.step]!.shadow);
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.05;

    this.wall = new Mesh(
      new PlaneGeometry(420, 260, 1, 1),
      tabletop({ uShift: this.shift, uEnds: this.tableEnds }),
    );
    this.wall.position.z = -WALL;
    this.wall.receiveShadow = true;
    this.wall.renderOrder = -1;
    this.table.add(this.wall);
    this.scene.add(this.table);

    this.quad = new Mesh(new PlaneGeometry(2, 2), this.develop);
    this.quad.frustumCulled = false;

    const averageType = this.renderer.extensions.has("EXT_color_buffer_float") ? FloatType : HalfFloatType;
    this.shot = new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, samples: 4 });
    const sum = () =>
      new WebGLRenderTarget(1, 1, {
        type: averageType,
        format: RGBAFormat,
        depthBuffer: false,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      });
    this.sums = [sum(), sum()];

    canvas.addEventListener("webglcontextlost", this.lost);
  }

  /** Loads the sculpted pieces: a light set first, then the finest for the middle of the picture. */
  async load(base = "/scene"): Promise<void> {
    const add = async (file: string) => {
      const response = await fetch(`${base}/${file}`);
      if (!response.ok) throw new Error(`Could not load ${file} (${response.status})`);
      const packed = unpack(await response.arrayBuffer());
      if (this.disposed) return;
      for (const piece of packed) {
        const mesh = new PieceMesh(piece, this.material);
        this.pieces.set(`${piece.name}${piece.detail}`, mesh);
        this.molecule.add(mesh.mesh);
      }
      this.addBeads();
      this.changed();
    };
    await add("helix.bin");
    if (this.step < 2) void add("helix-fine.bin").catch(() => undefined);
  }

  /** Small pearls along each hydrogen bond. */
  private addBeads(): void {
    if (this.beads) return;
    const sphere = new IcosahedronGeometry(1, 4);
    const count = sphere.getAttribute("position").count;
    const position = new Int16Array(count * 3);
    const normal = new Int16Array(count * 3);
    const source = sphere.getAttribute("normal");
    for (let i = 0; i < count; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = source.getComponent(i, axis);
        normal[i * 3 + axis] = Math.round(value * 32_767);
        position[i * 3 + axis] = Math.round(((value * 0.17) / EXTENT) * 32_767);
      }
    }
    const surface = new Uint8Array(count * 2).map((_, i) => (i % 2 === 0 ? 178 : 0));
    const index = new Uint16Array(count).map((_, i) => i);
    this.beads = new PieceMesh({ name: "A", detail: 0, position, normal, surface, index }, this.material);
    this.molecule.add(this.beads.mesh);
    sphere.dispose();
  }

  /* -- What to show ------------------------------------------------------- */

  /**
   * Shows a sequence. Pairs whose id is already on stage move to their new
   * place; new ones slide in, missing ones slide out. With `arrive`, the old
   * helix is replaced and the new one threads through until the focus is reached.
   */
  setPairs(next: readonly StagePair[], options: { arrive?: number } = {}): void {
    if (options.arrive !== undefined) {
      this.pairs = [];
      this.view.focus.jump(options.arrive - (this.still ? 0 : 17));
      this.view.focus.target = options.arrive;
    }
    const known = new Map(this.pairs.map((pair) => [pair.id, pair]));
    const fresh = this.pairs.length === 0;
    const live: LivePair[] = next.map((pair) => {
      const existing = known.get(pair.id);
      known.delete(pair.id);
      const entry: LivePair = existing ?? {
        id: pair.id,
        base: pair.base,
        at: new Spring(pair.at),
        presence: new Spring(fresh || this.still ? 1 : 0, 1),
        leaving: false,
        tint: new Tint(),
        partner: new Tint(),
      };
      entry.base = pair.base;
      entry.leaving = false;
      entry.presence.target = 1;
      entry.at.target = pair.at;
      entry.tint.aim(pair.glaze);
      entry.partner.aim(pair.partnerGlaze ?? pair.glaze);
      if (fresh || this.still) {
        entry.at.jump(pair.at);
        entry.presence.jump(1);
        entry.tint.finish();
        entry.partner.finish();
      }
      return entry;
    });
    for (const gone of known.values()) {
      if (this.still) continue;
      gone.leaving = true;
      gone.presence.target = 0;
      live.push(gone);
    }
    this.pairs = live;
    this.changed();
  }

  /** Lets all colour go, for when the sequence on stage is no longer the one being talked about. */
  unglaze(): void {
    for (const pair of this.pairs) {
      pair.tint.aim(undefined);
      pair.partner.aim(undefined);
    }
    this.changed();
  }

  setView(next: Partial<StageView>, options: { jump?: boolean } = {}): void {
    let touched = false;
    for (const [key, value] of Object.entries(next) as [keyof StageView, number][]) {
      const spring = this.view[key];
      if (spring.target === value && !options.jump) continue;
      touched = true;
      if (options.jump || this.still) spring.jump(value);
      else spring.target = value;
    }
    if (touched) this.changed();
  }

  /** Direct manipulation: moves at once, without easing. */
  drag(by: { spin?: number; focus?: number }, limits: { focus: [number, number] }): void {
    if (by.spin) this.view.spin.jump(this.view.spin.value + by.spin);
    if (by.focus) {
      const to = Math.min(limits.focus[1], Math.max(limits.focus[0], this.view.focus.value + by.focus));
      this.view.focus.jump(to);
    }
    // A mouse reports less often than a fast screen draws; the gaps are not rest.
    this.heldUntil = performance.now() + 120;
    this.changed();
  }

  getView(): StageView {
    return Object.fromEntries(
      Object.entries(this.view).map(([key, spring]) => [key, spring.target]),
    ) as unknown as StageView;
  }

  setAtoms(on: boolean): void {
    if (this.still) this.atomsAmount.jump(on ? 1 : 0);
    else this.atomsAmount.target = on ? 1 : 0;
    this.changed();
  }

  setReducedMotion(still: boolean): void {
    this.still = still;
  }

  /** Stops drawing while the stage is out of sight. */
  sleep(asleep: boolean): void {
    if (this.asleep === asleep) return;
    this.asleep = asleep;
    if (!asleep) this.changed();
  }

  /* -- Where things are on screen ----------------------------------------- */

  /** Canvas position, in CSS pixels, of a point at `radius` Å above the axis at pair `k`. */
  project(k: number, lift = 0): { x: number; y: number; scale: number } {
    const point = new Vector3((k - this.view.focus.value) * RISE, 0, 0).applyQuaternion(this.molecule.quaternion);
    point.y += lift;
    const depth = this.camera.position.z - point.z;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const x = point.x / (half * this.camera.aspect * depth) + 2 * this.view.anchorX.value - 1;
    const y = point.y / (half * depth) + 1 - 2 * this.view.anchorY.value;
    return {
      x: ((x + 1) / 2) * this.width,
      y: ((1 - y) / 2) * this.height,
      scale: this.height / (2 * half * depth),
    };
  }

  /** Place along the sequence that is at the anchor right now, mid-movement included. */
  get centre(): number {
    return this.view.focus.value;
  }

  /** Where each pair sits now, including any that are still sliding. */
  positionOf(id: string): number | null {
    return this.pairs.find((pair) => pair.id === id)?.at.value ?? null;
  }

  /** Visits every pair with its present place along the sequence and how far it has slid in (0 to 1). */
  forEachPair(visit: (id: string, at: number, presence: number) => void): void {
    for (const pair of this.pairs) visit(pair.id, pair.at.value, pair.presence.value);
  }

  /** The pair closest to a horizontal position, for the row of letters below the molecule. */
  nearest(x: number): string | null {
    let best: { id: string; miss: number } | null = null;
    for (const pair of this.pairs) {
      if (pair.leaving) continue;
      const miss = Math.abs(this.project(pair.at.value).x - x);
      if (!best || miss < best.miss) best = { id: pair.id, miss };
    }
    const gap = Math.abs(this.project(this.view.focus.value + 1).x - this.project(this.view.focus.value).x);
    return best && best.miss <= gap ? best.id : null;
  }

  /** The pair under a point on the canvas, if any. */
  pick(x: number, y: number): string | null {
    let best: { id: string; miss: number } | null = null;
    for (const pair of this.pairs) {
      if (pair.leaving) continue;
      const here = this.project(pair.at.value);
      const next = this.project(pair.at.value + 1);
      const dx = next.x - here.x;
      const dy = next.y - here.y;
      const length = Math.hypot(dx, dy) || 1;
      const along = ((x - here.x) * dx + (y - here.y) * dy) / length;
      const across = Math.abs((x - here.x) * -dy + (y - here.y) * dx) / length;
      if (across > here.scale * 11) continue;
      const miss = Math.abs(along);
      if (miss <= length * 0.55 && (!best || miss < best.miss)) best = { id: pair.id, miss };
    }
    return best?.id ?? null;
  }

  /* -- Drawing ------------------------------------------------------------ */

  resize(width: number, height: number, ratio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const wanted = Math.min(ratio, 2);
    const limited = Math.min(wanted, Math.sqrt(STEPS[this.step]!.pixels / (this.width * this.height)));
    const pixels = new Vector2(
      Math.max(1, Math.round(this.width * limited)),
      Math.max(1, Math.round(this.height * limited)),
    );
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(pixels.x, pixels.y, false);
    this.shot.setSize(pixels.x, pixels.y);
    for (const target of this.sums) target.setSize(pixels.x, pixels.y);
    this.camera.aspect = this.width / this.height;
    this.changed();
  }

  /** True once the picture has settled and nothing is left to draw. */
  get settled(): boolean {
    return this.frame === 0 && this.samples >= STEPS[this.step]!.samples;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    for (const piece of [...this.pieces.values(), ...(this.beads ? [this.beads] : [])]) {
      piece.mesh.geometry.dispose();
      piece.mesh.dispose();
    }
    this.material.dispose();
    this.scene.environment?.dispose();
    this.shot.dispose();
    for (const target of this.sums) target.dispose();
    this.average.dispose();
    this.develop.dispose();
    this.renderer.dispose();
  }

  private readonly lost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.disposed = true;
    this.onLost?.();
  };

  private changed(): void {
    this.samples = 0;
    if (this.frame === 0 && !this.asleep && !this.disposed) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number) => {
    this.frame = 0;
    if (this.disposed || this.asleep) return;
    const elapsed = now - this.last;
    this.last = now;
    this.watchSpeed(elapsed);

    const moving = this.advance(Math.min(0.05, Math.max(0.001, elapsed / 1000))) || now < this.heldUntil;
    if (moving) this.samples = 0;
    const first = moving || this.samples === 0;
    const { samples } = STEPS[this.step]!;
    this.arrange(moving);
    this.expose(moving);
    if (first) this.onFrame?.();
    else for (let extra = 1; extra < this.perFrame && this.samples < samples; extra += 1) this.expose(false);
    if (moving || this.samples < samples) this.frame = requestAnimationFrame(this.tick);
  };

  /** Gives up detail, not smoothness, on a machine that cannot keep up. */
  private watchSpeed(elapsed: number): void {
    this.slow = Math.max(0, this.slow + (elapsed > 120 ? 3 : elapsed > 34 ? 1 : -0.5));
    // A machine with time to spare refines the still picture faster.
    if (elapsed < 19) this.perFrame = Math.min(3, this.perFrame + 0.1);
    else if (elapsed > 26) this.perFrame = Math.max(1, this.perFrame - 0.5);
    if (this.slow > 14 && this.step < STEPS.length - 1) {
      this.slow = 0;
      this.step += 1;
      this.key.shadow.mapSize.setScalar(STEPS[this.step]!.shadow);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
      this.resize(this.width, this.height, window.devicePixelRatio);
    }
  }

  private advance(dt: number): boolean {
    let moving = false;
    for (const [key, spring] of Object.entries(this.view) as [keyof StageView, Spring][]) {
      moving = spring.step(dt, SETTLE[key]) || moving;
    }
    if (this.atomsAmount.step(dt, 0.45)) moving = true;
    this.atoms.uAtoms.value = this.atomsAmount.value;
    for (const pair of this.pairs) {
      moving = pair.at.step(dt, 0.8) || moving;
      moving = pair.presence.step(dt, pair.leaving ? 0.42 : 0.6) || moving;
      moving = pair.tint.step(dt) || moving;
      moving = pair.partner.step(dt) || moving;
    }
    this.pairs = this.pairs.filter((pair) => !pair.leaving || pair.presence.value > 0.004);
    return moving;
  }

  /** Puts every nucleotide in its place for the current view. */
  private arrange(moving: boolean): void {
    const { focus, spin, yaw, pitch, roll } = this.view;
    const radians = Math.PI / 180;
    this.molecule.quaternion
      .setFromAxisAngle(AXIS_Z, roll.value * radians)
      .multiply(new Quaternion().setFromAxisAngle(AXIS_X, pitch.value * radians))
      .multiply(new Quaternion().setFromAxisAngle(AXIS_Y, yaw.value * radians));

    this.table.quaternion
      .setFromAxisAngle(AXIS_Z, roll.value * radians)
      .multiply(new Quaternion().setFromAxisAngle(AXIS_Y, yaw.value * radians));

    const all = [...this.pieces.values(), ...(this.beads ? [this.beads] : [])];
    for (const piece of all) piece.begin();
    if (this.pieces.size === 0) return;

    const coarser = STEPS[this.step]![moving ? "moving" : "still"];
    const turn = new Matrix4();
    const rise = new Matrix4();
    const matrix = new Matrix4();
    const partner = new Matrix4();
    const ends = this.pairs.reduce(
      (range, pair) => [Math.min(range[0]!, pair.at.value), Math.max(range[1]!, pair.at.value)],
      [Infinity, -Infinity],
    );

    this.tableEnds.value.set(
      Math.max(-REACH, ends[0]! - focus.value - 2) * RISE,
      Math.min(REACH, ends[1]! - focus.value + 2) * RISE,
    );

    for (const pair of this.pairs) {
      const u = pair.at.value - focus.value;
      if (Math.abs(u) > REACH) continue;
      const detail = this.detailAt(Math.abs(u), coarser);
      const away = 1 - pair.presence.value;
      // A leaving pair is drawn out through the major groove, towards the reader.
      rise.makeTranslation(-away * away * 15, 0, -u * RISE);
      turn.makeRotationZ((-TWIST * u + spin.value) * radians);
      matrix.copy(LAY_DOWN).multiply(turn).multiply(rise).multiply(SIZE);
      partner.copy(LAY_DOWN).multiply(turn).multiply(rise).multiply(FLIP).multiply(SIZE);

      // The ends of the known sequence, and of the picture, dissolve into the page.
      const edge = Math.min(pair.at.value - ends[0]!, ends[1]! - pair.at.value);
      const fade = Math.max(
        away,
        1 - smooth((edge + 0.5) / 7),
        smooth((Math.abs(u) - (REACH - 12)) / 11),
      );
      this.pieces.get(`backbone${detail}`)?.add(matrix, SPINE, fade);
      this.pieces.get(`backbone${detail}`)?.add(partner, SPINE, fade);
      this.pieces.get(`${pair.base}${detail}`)?.add(matrix, pair.tint.now, fade);
      this.pieces.get(`${COMPLEMENT[pair.base]}${detail}`)?.add(partner, pair.partner.now, fade);

      if (this.beads && Math.abs(u) < 14) {
        for (const bead of beadsOf(pair.base)) {
          matrix.copy(LAY_DOWN).multiply(turn).multiply(rise);
          matrix.multiply(new Matrix4().makeTranslation(...bead)).multiply(SIZE);
          this.beads.add(matrix, NO_TINT, fade);
        }
      }
    }
    for (const piece of all) piece.end();
  }

  private detailAt(distance: number, coarser: number): number {
    const level = Math.min(2, (distance < 11 ? 0 : distance < 24 ? 1 : 2) + coarser);
    // The finest pieces arrive last, or not at all.
    return level === 0 && !this.pieces.has("backbone0") ? 1 : level;
  }

  /** Takes one picture and folds it into the average. */
  private expose(moving: boolean): void {
    const n = this.samples;
    const { renderer, camera } = this;
    const { span, anchorX, anchorY, aperture } = this.view;

    const half = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max((span.value * RISE) / (2 * half * camera.aspect), 15 / half);
    const [lensX, lensY] = moving ? [0, 0] : disc(sample(n, 0), sample(n, 1));
    const lens = (aperture.value / 100) * distance;
    const offsetX = lensX * lens;
    const offsetY = lensY * lens;
    camera.near = Math.max(1, distance - 90);
    camera.far = distance + 90;
    camera.position.set(offsetX, offsetY, distance);
    camera.updateProjectionMatrix();
    const p = camera.projectionMatrix.elements;
    // Shift the picture so the focus sits at its anchor, keep the plane of focus
    // still while the lens position varies, and vary the pixel's sampling point.
    p[8]! += 1 - 2 * anchorX.value - (p[0]! * offsetX) / distance;
    p[9]! += 2 * anchorY.value - 1 - (p[5]! * offsetY) / distance;
    if (!moving) {
      p[8]! += (tent(sample(n, 2)) * 2) / this.shot.width;
      p[9]! += (tent(sample(n, 3)) * 2) / this.shot.height;
    }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();

    this.shift.value = moving ? 0 : (n % 64) * 5.588238;
    this.aimLight(moving ? [0, 0] : disc(sample(n, 4), sample(n, 5)), distance);

    renderer.setRenderTarget(this.shot);
    renderer.clear();
    renderer.render(this.scene, camera);

    const [previous, next] = this.sums;
    this.average.uniforms.uPrevious!.value = previous.texture;
    this.average.uniforms.uCurrent!.value = this.shot.texture;
    this.average.uniforms.uWeight!.value = 1 / (n + 1);
    this.quad.material = this.average;
    renderer.setRenderTarget(next);
    renderer.render(this.quad, this.screen);
    this.sums.reverse();

    this.develop.uniforms.uImage!.value = next.texture;
    this.quad.material = this.develop;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.quad, this.screen);
    this.samples = moving ? 0 : n + 1;
  }

  private aimLight([lx, ly]: [number, number], distance: number): void {
    const spread = 0.25;
    const direction = KEY_DIRECTION.clone()
      .addScaledVector(LIGHT_RIGHT, lx * spread)
      .addScaledVector(LIGHT_UP, ly * spread)
      .normalize();
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const reach = Math.min(REACH * RISE, half * this.camera.aspect * distance * 1.9);
    const centre = ((0.5 - this.view.anchorX.value) * 2 * half * this.camera.aspect * distance) / 1;
    this.key.target.position.set(centre * 0.6, 0, -8);
    this.key.position.copy(this.key.target.position).addScaledVector(direction, 150);
    this.key.shadow.radius = 4;
    const shadow = this.key.shadow.camera;
    shadow.left = -reach;
    shadow.right = reach;
    shadow.top = 62;
    shadow.bottom = -62;
    shadow.near = 40;
    shadow.far = 260;
    shadow.updateProjectionMatrix();
  }
}

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const LIGHT_RIGHT = new Vector3().crossVectors(AXIS_Y, KEY_DIRECTION).normalize();
const LIGHT_UP = new Vector3().crossVectors(KEY_DIRECTION, LIGHT_RIGHT).normalize();

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** A tent-shaped spread of one pixel either side gives clean, not jagged, edges. */
function tent(u: number): number {
  const t = 2 * u;
  return t < 1 ? Math.sqrt(t) - 1 : 1 - Math.sqrt(2 - t);
}

const beadCache = new Map<Base, [number, number, number][]>();
function beadsOf(base: Base): [number, number, number][] {
  const cached = beadCache.get(base);
  if (cached) return cached;
  const partner = COMPLEMENT[base];
  const beads = HYDROGEN_BONDS[base].flatMap(([from, to]) => {
    const a = BASE_ATOMS[base].find((atom) => atom.name === from)!.position;
    const b = place(BASE_ATOMS[partner].find((atom) => atom.name === to)!.position, 0, 2);
    return [0.36, 0.5, 0.64].map(
      (t) => [0, 1, 2].map((axis) => a[axis]! + (b[axis]! - a[axis]!) * t) as [number, number, number],
    );
  });
  beadCache.set(base, beads);
  return beads;
}
