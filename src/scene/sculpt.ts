/**
 * Turns atoms into smooth, dense surfaces.
 *
 * Every shape is a signed distance field built from the atom positions in
 * `bdna.ts`, meshed with surface nets and then pulled exactly onto the surface,
 * so normals come from the field itself and stay smooth at any distance. It
 * takes a while, so it is done once: `npm run data:sculptures` writes the
 * result to public/scene, and the page only loads it.
 *
 * Two kinds of piece are made. The sugar-phosphate backbone is one soft form,
 * cut where one nucleotide hands over to the next, so copies of it join without
 * a seam. Each base is a flat plate whose outline is its real ring structure,
 * holes included: two rings for A and G, one for C and T.
 */

import {
  BACKBONE_ATOMS,
  BASE_ATOMS,
  bondsOf,
  COMPLEMENT,
  place,
  type Atom,
  type Base,
  type Element,
} from "./bdna";

type Vec3 = readonly [number, number, number];
type Field = (x: number, y: number, z: number) => number;

export interface Sculpture {
  position: Float32Array;
  normal: Float32Array;
  /** Baked ambient occlusion, 0 (hidden) to 1 (open). */
  occlusion: Float32Array;
  /** Which element each point belongs to: weights for C, N, O, P. */
  element: Uint8Array;
  index: Uint32Array;
}

/* -- Meshing --------------------------------------------------------------- */

/** Cells per side of the blocks that are skipped when the surface cannot pass through them. */
const BLOCK = 4;

/**
 * Naive surface nets: one vertex per cell the surface crosses, one quad per
 * grid edge it crosses. `keep` decides which part of the surface belongs to
 * this piece.
 */
function surfaceNets(
  field: Field,
  min: Vec3,
  max: Vec3,
  step: number,
  keep?: (x: number, y: number, z: number) => boolean,
): { position: Float32Array; normal: Float32Array; index: Uint32Array } {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1;
  const ny = Math.ceil((max[1] - min[1]) / step) + 1;
  const nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const values = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);

  // The field never changes faster than distance does, so one sample at the
  // centre of a block tells whether the surface can reach any of its corners.
  const reach = (step * BLOCK * Math.sqrt(3)) / 2 + step;
  for (let bk = 0; bk < nz; bk += BLOCK) {
    for (let bj = 0; bj < ny; bj += BLOCK) {
      for (let bi = 0; bi < nx; bi += BLOCK) {
        const half = (BLOCK - 1) / 2;
        const centre = field(
          min[0] + (bi + half) * step,
          min[1] + (bj + half) * step,
          min[2] + (bk + half) * step,
        );
        const far = Math.abs(centre) > reach;
        for (let k = bk; k < Math.min(bk + BLOCK, nz); k += 1) {
          for (let j = bj; j < Math.min(bj + BLOCK, ny); j += 1) {
            for (let i = bi; i < Math.min(bi + BLOCK, nx); i += 1) {
              values[at(i, j, k)] = far
                ? centre
                : field(min[0] + i * step, min[1] + j * step, min[2] + k * step);
            }
          }
        }
      }
    }
  }

  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const kept: boolean[] = [];
  const corner = new Float32Array(8);
  const epsilon = step * 0.35;

  for (let k = 0; k < nz - 1; k += 1) {
    for (let j = 0; j < ny - 1; j += 1) {
      for (let i = 0; i < nx - 1; i += 1) {
        let inside = 0;
        for (let c = 0; c < 8; c += 1) {
          const value = values[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]!;
          corner[c] = value;
          if (value < 0) inside += 1;
        }
        if (inside === 0 || inside === 8) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let crossings = 0;
        for (let a = 0; a < 8; a += 1) {
          for (let axis = 0; axis < 3; axis += 1) {
            const b = a | (1 << axis);
            if (b === a) continue;
            const va = corner[a]!;
            const vb = corner[b]!;
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            sx += (a & 1) + (axis === 0 ? t : 0);
            sy += ((a >> 1) & 1) + (axis === 1 ? t : 0);
            sz += ((a >> 2) & 1) + (axis === 2 ? t : 0);
            crossings += 1;
          }
        }
        let x = min[0] + (i + sx / crossings) * step;
        let y = min[1] + (j + sy / crossings) * step;
        let z = min[2] + (k + sz / crossings) * step;

        // Slide along the gradient until the point sits on the surface.
        let gx = 0;
        let gy = 0;
        let gz = 0;
        for (let pass = 0; pass < 3; pass += 1) {
          gx = field(x + epsilon, y, z) - field(x - epsilon, y, z);
          gy = field(x, y + epsilon, z) - field(x, y - epsilon, z);
          gz = field(x, y, z + epsilon) - field(x, y, z - epsilon);
          const length = Math.hypot(gx, gy, gz) || 1;
          gx /= length;
          gy /= length;
          gz /= length;
          if (pass === 2) break;
          const d = Math.max(-step, Math.min(step, field(x, y, z)));
          x -= gx * d;
          y -= gy * d;
          z -= gz * d;
        }

        vertexOf[at(i, j, k)] = positions.length / 3;
        positions.push(x, y, z);
        normals.push(gx, gy, gz);
        kept.push(keep ? keep(x, y, z) : true);
      }
    }
  }

  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (!kept[a] && !kept[b] && !kept[c] && !kept[d]) return;
    if (flip) index.push(a, c, b, b, c, d);
    else index.push(a, b, c, b, d, c);
  };
  for (let k = 1; k < nz - 1; k += 1) {
    for (let j = 1; j < ny - 1; j += 1) {
      for (let i = 1; i < nx - 1; i += 1) {
        const here = values[at(i, j, k)]! < 0;
        if (here !== values[at(i + 1, j, k)]! < 0) {
          quad(
            vertexOf[at(i, j - 1, k - 1)]!,
            vertexOf[at(i, j, k - 1)]!,
            vertexOf[at(i, j - 1, k)]!,
            vertexOf[at(i, j, k)]!,
            !here,
          );
        }
        if (here !== values[at(i, j + 1, k)]! < 0) {
          quad(
            vertexOf[at(i - 1, j, k - 1)]!,
            vertexOf[at(i, j, k - 1)]!,
            vertexOf[at(i - 1, j, k)]!,
            vertexOf[at(i, j, k)]!,
            here,
          );
        }
        if (here !== values[at(i, j, k + 1)]! < 0) {
          quad(
            vertexOf[at(i - 1, j - 1, k)]!,
            vertexOf[at(i, j - 1, k)]!,
            vertexOf[at(i - 1, j, k)]!,
            vertexOf[at(i, j, k)]!,
            !here,
          );
        }
      }
    }
  }

  // Drop the vertices that only belonged to discarded quads.
  const remap = new Int32Array(kept.length).fill(-1);
  const position: number[] = [];
  const normal: number[] = [];
  const compact = new Uint32Array(index.length);
  index.forEach((old, n) => {
    let next = remap[old]!;
    if (next < 0) {
      next = position.length / 3;
      remap[old] = next;
      position.push(positions[old * 3]!, positions[old * 3 + 1]!, positions[old * 3 + 2]!);
      normal.push(normals[old * 3]!, normals[old * 3 + 1]!, normals[old * 3 + 2]!);
    }
    compact[n] = next;
  });
  return {
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    index: compact,
  };
}

/* -- Fields ---------------------------------------------------------------- */

interface Rod {
  a: Vec3;
  b: Vec3;
  /** Radius at each end; equal positions make a plain sphere. */
  ra: number;
  rb: number;
}

function rodDistance(rod: Rod, x: number, y: number, z: number): number {
  const [ax, ay, az] = rod.a;
  const bx = rod.b[0] - ax;
  const by = rod.b[1] - ay;
  const bz = rod.b[2] - az;
  const px = x - ax;
  const py = y - ay;
  const pz = z - az;
  const along = bx * bx + by * by + bz * bz;
  const t = along > 0 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / along)) : 0;
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (rod.ra + (rod.rb - rod.ra) * t);
}

/** Sculpted radii, in Å: fuller than sticks, slimmer than van der Waals spheres. */
const BACKBONE_RADIUS: Record<string, number> = {
  P: 1.16,
  OP1: 0.78,
  OP2: 0.78,
  "O5'": 0.74,
  "C5'": 0.76,
  "C4'": 0.78,
  "O4'": 0.68,
  "C3'": 0.78,
  "O3'": 0.76,
  "C2'": 0.74,
  "C1'": 0.72,
};
const BACKBONE_BLEND = 0.13;

function backboneRods(step: number): Rod[] {
  const atoms = BACKBONE_ATOMS.map((atom) => ({ ...atom, position: place(atom.position, step, 1) }));
  const rods: Rod[] = atoms.map((atom) => ({
    a: atom.position,
    b: atom.position,
    ra: BACKBONE_RADIUS[atom.name]!,
    rb: BACKBONE_RADIUS[atom.name]!,
  }));
  for (const [i, j] of bondsOf(BACKBONE_ATOMS)) {
    const first = atoms[i]!;
    const second = atoms[j]!;
    rods.push({
      a: first.position,
      b: second.position,
      ra: BACKBONE_RADIUS[first.name]! * 0.66,
      rb: BACKBONE_RADIUS[second.name]! * 0.66,
    });
  }
  // The phosphodiester bond: this sugar's O3′ to the next nucleotide's phosphate.
  const oxygen = atoms.find((atom) => atom.name === "O3'")!;
  const phosphorus = BACKBONE_ATOMS.find((atom) => atom.name === "P")!;
  rods.push({
    a: oxygen.position,
    b: place(phosphorus.position, step + 1, 1),
    ra: 0.56,
    rb: 0.72,
  });
  return rods;
}

/** Smooth union that does not depend on order, so neighbouring copies agree exactly. */
function smoothUnion(rods: readonly Rod[], blend: number): Field {
  return (x, y, z) => {
    let sum = 0;
    let nearest = Infinity;
    for (const rod of rods) {
      const d = rodDistance(rod, x, y, z);
      if (d < nearest) nearest = d;
      if (d < 2.4) sum += Math.exp(-d / blend);
    }
    return sum > 0 ? -blend * Math.log(sum) : nearest;
  };
}

function hardUnion(rods: readonly Rod[]): Field {
  return (x, y, z) => {
    let nearest = Infinity;
    for (const rod of rods) nearest = Math.min(nearest, rodDistance(rod, x, y, z));
    return nearest;
  };
}

/* -- Baked light ----------------------------------------------------------- */

interface Occluder {
  centre: Vec3;
  radius: number;
}

function occluders(atoms: readonly Atom[], step: number, strand: 1 | 2, radius: number): Occluder[] {
  return atoms.map((atom) => ({ centre: place(atom.position, step, strand), radius }));
}

/**
 * How much of the sky each point sees, from the analytic occlusion of a sphere
 * above a surface. The helix repeats, so what surrounds one nucleotide
 * surrounds them all, and this only has to be worked out once per piece.
 */
function bakeOcclusion(
  position: Float32Array,
  normal: Float32Array,
  around: readonly Occluder[],
  strength: number,
): Float32Array {
  const result = new Float32Array(position.length / 3);
  for (let v = 0; v < result.length; v += 1) {
    const x = position[v * 3]!;
    const y = position[v * 3 + 1]!;
    const z = position[v * 3 + 2]!;
    const nx = normal[v * 3]!;
    const ny = normal[v * 3 + 1]!;
    const nz = normal[v * 3 + 2]!;
    let open = 1;
    for (const { centre, radius } of around) {
      const dx = centre[0] - x;
      const dy = centre[1] - y;
      const dz = centre[2] - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 170) continue;
      const d = Math.sqrt(d2);
      const facing = (nx * dx + ny * dy + nz * dz) / Math.max(d, 1e-3);
      if (facing <= 0) continue;
      open *= 1 - Math.min(0.92, facing * Math.min(1, (radius * radius) / d2) * strength);
    }
    result[v] = open;
  }
  return result;
}

const ELEMENT_INDEX: Record<Element, number> = { C: 0, N: 1, O: 2, P: 3 };

function nearestElement(position: Float32Array, atoms: readonly { element: Element; position: Vec3 }[]): Uint8Array {
  const result = new Uint8Array((position.length / 3) * 4);
  for (let v = 0; v < position.length / 3; v += 1) {
    let best = Infinity;
    let element: Element = "C";
    for (const atom of atoms) {
      const d = Math.hypot(
        atom.position[0] - position[v * 3]!,
        atom.position[1] - position[v * 3 + 1]!,
        atom.position[2] - position[v * 3 + 2]!,
      );
      if (d < best) {
        best = d;
        element = atom.element;
      }
    }
    result[v * 4 + ELEMENT_INDEX[element]] = 255;
  }
  return result;
}

function boundsOf(points: readonly Vec3[], margin: number): [Vec3, Vec3] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis]!, point[axis]! - margin);
      max[axis] = Math.max(max[axis]!, point[axis]! + margin);
    }
  }
  return [min, max];
}

/* -- Pieces ---------------------------------------------------------------- */

/** One nucleotide's phosphate and sugar, cut to meet its neighbours. */
export function sculptBackbone(step: number): Sculpture {
  const own = backboneRods(0);
  const before = backboneRods(-1);
  const after = backboneRods(1);
  const field = smoothUnion([...own, ...before, ...after], BACKBONE_BLEND);
  const ownDistance = hardUnion(own);
  const otherDistance = hardUnion([...before, ...after]);

  const [min, max] = boundsOf([...own.map((rod) => rod.a), ...own.map((rod) => rod.b)], 2);
  const mesh = surfaceNets(
    field,
    min,
    max,
    step,
    // A sliver of overlap: both copies trace the same surface there.
    (x, y, z) => ownDistance(x, y, z) <= otherDistance(x, y, z) + 0.04,
  );

  const around: Occluder[] = [];
  for (let n = -3; n <= 3; n += 1) {
    around.push(...occluders(BACKBONE_ATOMS, n, 1, 1.15));
    around.push(...occluders(BASE_ATOMS.G, n, 1, 0.95));
    around.push(...occluders(BASE_ATOMS.C, n, 2, 0.95));
  }
  for (let n = -7; n <= 7; n += 1) around.push(...occluders(BACKBONE_ATOMS, n, 2, 1.15));

  const atoms = [-1, 0, 1].flatMap((n) =>
    BACKBONE_ATOMS.map((atom) => ({ element: atom.element, position: place(atom.position, n, 1) as Vec3 })),
  );
  return {
    ...mesh,
    occlusion: bakeOcclusion(mesh.position, mesh.normal, around, 0.62),
    element: nearestElement(mesh.position, atoms),
  };
}

/** Half the thickness of a base plate, and how round its edges are, in Å. */
const PLATE_HALF = 0.56;
const PLATE_ROUND = 0.24;
/** How softly the plate flows into its stem. */
const STEM_BLEND = 0.1;

/** One base as a plate cut to its ring structure, on a round stem that plugs into the sugar. */
export function sculptBase(base: Base, step: number): Sculpture {
  const sugar = BACKBONE_ATOMS.find((atom) => atom.name === "C1'")!;
  const atoms = BASE_ATOMS[base];
  const holder = atoms.find((atom) => atom.name === (base === "A" || base === "G" ? "N9" : "N1"))!;
  // Round and slimmer than the sugar atom, so the two meet in a clean ring.
  const stem: Rod = { a: holder.position, b: sugar.position, ra: 0.44, rb: 0.52 };

  // The plane the base lies in, through the average of its atoms.
  const centre = [0, 1, 2].map(
    (axis) => BASE_ATOMS[base].reduce((sum, atom) => sum + atom.position[axis]!, 0) / BASE_ATOMS[base].length,
  ) as unknown as Vec3;
  const up = planeNormal(BASE_ATOMS[base].map((atom) => atom.position), centre);
  const across = normalise(cross(up, [0, 1, 0]));
  const along = cross(up, across);
  const flat = atoms.map((atom) => {
    const d = subtract(atom.position, centre);
    return [dot(d, across), dot(d, along)] as const;
  });

  const bonds = bondsOf(atoms);
  const isRing = ringAtoms(atoms.length, bonds);
  const radius = atoms.map((_, i) => (isRing[i] ? 0.66 : 0.74));

  const outline = (u: number, v: number) => {
    let sum = 0;
    let nearest = Infinity;
    const add = (d: number) => {
      nearest = Math.min(nearest, d);
      if (d < 1.8) sum += Math.exp(-d / 0.13);
    };
    flat.forEach(([x, y], i) => add(Math.hypot(u - x, v - y) - radius[i]!));
    for (const [i, j] of bonds) {
      const [ax, ay] = flat[i]!;
      const [bx, by] = flat[j]!;
      const ex = bx - ax;
      const ey = by - ay;
      const t = Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey)));
      add(Math.hypot(u - ax - ex * t, v - ay - ey * t) - 0.52);
    }
    return sum > 0 ? -0.13 * Math.log(sum) : nearest;
  };

  const field: Field = (x, y, z) => {
    const d = subtract([x, y, z], centre);
    const side = outline(dot(d, across), dot(d, along)) + PLATE_ROUND;
    const face = Math.abs(dot(d, up)) - PLATE_HALF + PLATE_ROUND;
    const plate = Math.min(Math.max(side, face), 0) + Math.hypot(Math.max(side, 0), Math.max(face, 0)) - PLATE_ROUND;
    const rod = rodDistance(stem, x, y, z);
    const nearest = Math.min(plate, rod);
    return nearest - STEM_BLEND * Math.log(1 + Math.exp(-Math.abs(plate - rod) / STEM_BLEND));
  };

  const [min, max] = boundsOf([...atoms.map((atom) => atom.position), sugar.position], 1.5);
  const mesh = surfaceNets(field, min, max, step);

  const pair = COMPLEMENT[base];
  const around: Occluder[] = [
    ...occluders(BACKBONE_ATOMS, 0, 1, 1.1),
    ...occluders(BASE_ATOMS[pair], 0, 2, 0.9),
  ];
  for (const n of [-2, -1, 1, 2]) {
    around.push(...occluders(BACKBONE_ATOMS, n, 1, 1.1), ...occluders(BACKBONE_ATOMS, n, 2, 1.1));
    around.push(...occluders(BASE_ATOMS.G, n, 1, 1.0), ...occluders(BASE_ATOMS.C, n, 2, 1.0));
  }
  return {
    ...mesh,
    occlusion: bakeOcclusion(mesh.position, mesh.normal, around, 0.5),
    element: nearestElement(mesh.position, [...atoms, sugar]),
  };
}

/** Atoms that sit in a ring: what is left after peeling away every loose end. */
function ringAtoms(count: number, bonds: readonly (readonly [number, number])[]): boolean[] {
  const alive = Array.from({ length: count }, () => true);
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < count; i += 1) {
      if (!alive[i]) continue;
      const degree = bonds.filter(([a, b]) => (a === i && alive[b]) || (b === i && alive[a])).length;
      if (degree < 2) {
        alive[i] = false;
        changed = true;
      }
    }
  }
  return alive;
}

/* -- Small vector helpers -------------------------------------------------- */

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalise(a: Vec3): Vec3 {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
}

/** Best-fit plane normal of nearly flat points, pointing towards +z. */
function planeNormal(points: readonly Vec3[], centre: Vec3): Vec3 {
  let sum: Vec3 = [0, 0, 0];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const n = cross(subtract(points[i]!, centre), subtract(points[j]!, centre));
      const sign = n[2] < 0 ? -1 : 1;
      sum = [sum[0] + n[0] * sign, sum[1] + n[1] * sign, sum[2] + n[2] * sign];
    }
  }
  return normalise(sum);
}
