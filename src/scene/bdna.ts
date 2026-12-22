/**
 * B-form DNA, atom by atom.
 *
 * The positions are the fibre-diffraction model of Arnott, Campbell-Smith and
 * Chandrasekaran (CRC Handbook of Biochemistry and Molecular Biology, 3rd ed.,
 * 1976), the same table the AMBER molecular-modelling suite builds ideal DNA
 * from. Each atom is given in cylindrical coordinates around the helix axis:
 * radius (Å), angle (degrees) and height (Å). Turning by 36° and rising 3.38 Å
 * gives the next base pair; the partner strand is the same table with the angle
 * and the height negated.
 *
 * Nothing here is drawn by eye. The grooves, the ten base pairs per turn and
 * the hydrogen-bond lengths all follow from these numbers, and
 * `tests/bdna.test.ts` measures them.
 */

export type Base = "A" | "C" | "G" | "T";
export type Element = "C" | "N" | "O" | "P";

/** Degrees of turn from one base pair to the next. */
export const TWIST = 36;
/** Ångström along the axis from one base pair to the next. */
export const RISE = 3.38;

export interface Atom {
  name: string;
  element: Element;
  /** Å, with the helix axis along z. */
  position: readonly [number, number, number];
}

type Row = readonly [name: string, radius: number, angle: number, height: number];

/** Phosphate and sugar: identical for all four nucleotides. */
const BACKBONE: readonly Row[] = [
  ["P", 8.973, 94.2, 2.141],
  ["OP1", 10.292, 90.28, 2.0],
  ["OP2", 8.919, 102.25, 1.359],
  ["O5'", 7.838, 86.88, 1.788],
  ["C5'", 7.647, 79.12, 2.756],
  ["C4'", 7.519, 69.0, 2.053],
  ["O4'", 6.151, 66.25, 1.823],
  ["C3'", 8.159, 68.8, 0.665],
  ["O3'", 8.696, 60.18, 0.307],
  ["C2'", 7.016, 72.17, -0.247],
  ["C1'", 5.811, 66.6, 0.452],
];

const BASES: Record<Base, readonly Row[]> = {
  A: [
    ["N9", 4.601, 76.19, 0.37],
    ["C8", 4.836, 92.72, 0.385],
    ["N7", 3.971, 105.33, 0.296],
    ["C5", 2.73, 94.61, 0.217],
    ["C6", 1.43, 109.71, 0.105],
    ["N6", 1.91, 154.18, 0.051],
    ["N1", 0.773, 41.89, 0.051],
    ["C2", 2.077, 29.84, 0.105],
    ["N3", 3.155, 46.59, 0.209],
    ["C4", 3.288, 70.63, 0.262],
  ],
  G: [
    ["N9", 4.601, 76.19, 0.37],
    ["C8", 4.833, 92.75, 0.384],
    ["N7", 3.958, 105.52, 0.295],
    ["C5", 2.714, 94.6, 0.216],
    ["C6", 1.429, 111.85, 0.103],
    ["O6", 1.816, 154.21, 0.047],
    ["N1", 0.828, 40.69, 0.053],
    ["C2", 2.176, 28.04, 0.106],
    ["N2", 2.893, 2.14, 0.043],
    ["N3", 3.205, 46.3, 0.212],
    ["C4", 3.284, 70.42, 0.261],
  ],
  T: [
    ["N1", 4.601, 76.19, 0.37],
    ["C2", 3.375, 67.28, 0.265],
    ["O2", 3.557, 47.25, 0.237],
    ["N3", 2.349, 86.11, 0.191],
    ["C4", 3.029, 112.13, 0.214],
    ["O4", 2.903, 135.96, 0.141],
    ["C5", 4.422, 106.49, 0.327],
    ["C7", 5.499, 118.64, 0.358],
    ["C6", 5.015, 91.81, 0.4],
  ],
  C: [
    ["N1", 4.601, 76.19, 0.37],
    ["C2", 3.351, 67.37, 0.263],
    ["O2", 3.606, 47.32, 0.241],
    ["N3", 2.296, 85.02, 0.187],
    ["C4", 2.99, 110.26, 0.215],
    ["N4", 2.859, 136.26, 0.138],
    ["C5", 4.399, 106.56, 0.325],
    ["C6", 5.007, 91.73, 0.399],
  ],
};

function toAtom([name, radius, angle, height]: Row): Atom {
  const phi = (angle * Math.PI) / 180;
  return {
    name,
    element: name.charAt(0) as Element,
    position: [radius * Math.cos(phi), radius * Math.sin(phi), height],
  };
}

export const BACKBONE_ATOMS: readonly Atom[] = BACKBONE.map(toAtom);

export const BASE_ATOMS: Readonly<Record<Base, readonly Atom[]>> = {
  A: BASES.A.map(toAtom),
  C: BASES.C.map(toAtom),
  G: BASES.G.map(toAtom),
  T: BASES.T.map(toAtom),
};

export const COMPLEMENT: Readonly<Record<Base, Base>> = { A: "T", T: "A", G: "C", C: "G" };

/** Donor–acceptor pairs that hold each base pair together, seen from the first base. */
export const HYDROGEN_BONDS: Readonly<Record<Base, readonly (readonly [string, string])[]>> = {
  A: [["N6", "O4"], ["N1", "N3"]],
  T: [["O4", "N6"], ["N3", "N1"]],
  G: [["O6", "N4"], ["N1", "N3"], ["N2", "O2"]],
  C: [["N4", "O6"], ["N3", "N1"], ["O2", "N2"]],
};

/** Longest covalent bond between the atoms of DNA is 1.60 Å; the shortest non-bonded pair is far longer. */
const BOND_LIMIT = 1.75;

export function distance(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Every covalent bond within a set of atoms, as index pairs. */
export function bondsOf(atoms: readonly Atom[]): [number, number][] {
  const bonds: [number, number][] = [];
  for (let i = 0; i < atoms.length; i += 1) {
    for (let j = i + 1; j < atoms.length; j += 1) {
      if (distance(atoms[i]!.position, atoms[j]!.position) < BOND_LIMIT) bonds.push([i, j]);
    }
  }
  return bonds;
}

/**
 * Moves a point from the first nucleotide of a strand to nucleotide `step`.
 *
 * In this table the chain runs 5′→3′ towards lower z, so `step` counts along
 * the 5′→3′ direction of strand I and the position along the axis falls as it
 * grows. The scene turns the axis so that this direction reads left to right.
 */
export function place(
  point: readonly [number, number, number],
  step: number,
  strand: 1 | 2,
): [number, number, number] {
  const [x, y0, z0] = point;
  const y = strand === 1 ? y0 : -y0;
  const z = strand === 1 ? z0 : -z0;
  const phi = (-step * TWIST * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  return [x * cos - y * sin, x * sin + y * cos, z - step * RISE];
}
