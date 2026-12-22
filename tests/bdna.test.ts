import { describe, expect, it } from "vitest";

import {
  BACKBONE_ATOMS,
  BASE_ATOMS,
  bondsOf,
  COMPLEMENT,
  distance,
  HYDROGEN_BONDS,
  place,
  RISE,
  type Base,
} from "@/scene/bdna";

const backbone = (name: string) => BACKBONE_ATOMS.find((atom) => atom.name === name)!.position;
const inBase = (base: Base, name: string) => BASE_ATOMS[base].find((atom) => atom.name === name)!.position;

describe("the DNA model", () => {
  it("joins each sugar to the next phosphate with a real covalent bond", () => {
    const length = distance(place(backbone("O3'"), 0, 1), place(backbone("P"), 1, 1));
    expect(length).toBeCloseTo(1.6, 1);
  });

  it("has covalent bonds of believable length", () => {
    for (const base of ["A", "C", "G", "T"] as const) {
      const atoms = [...BACKBONE_ATOMS, ...BASE_ATOMS[base]];
      const bonds = bondsOf(atoms);
      expect(bonds.length).toBeGreaterThanOrEqual(atoms.length);
      for (const [i, j] of bonds) {
        const length = distance(atoms[i]!.position, atoms[j]!.position);
        expect(length).toBeGreaterThan(1.18);
        expect(length).toBeLessThan(1.65);
      }
    }
  });

  it("pairs the letters with hydrogen bonds: two for A and T, three for G and C", () => {
    for (const base of ["A", "C", "G", "T"] as const) {
      const pairs = HYDROGEN_BONDS[base];
      expect(pairs).toHaveLength(base === "A" || base === "T" ? 2 : 3);
      for (const [from, to] of pairs) {
        const length = distance(place(inBase(base, from), 0, 1), place(inBase(COMPLEMENT[base], to), 0, 2));
        expect(length).toBeGreaterThan(2.7);
        expect(length).toBeLessThan(3.0);
      }
    }
  });

  it("turns once every ten letters and rises 33.8 Å as it does", () => {
    const start = place(backbone("P"), 0, 1);
    const turn = place(backbone("P"), 10, 1);
    expect(turn[0]).toBeCloseTo(start[0], 6);
    expect(turn[1]).toBeCloseTo(start[1], 6);
    expect(Math.abs(turn[2] - start[2])).toBeCloseTo(10 * RISE, 6);
  });

  it("is right-handed", () => {
    const [x0, y0, z0] = place(backbone("P"), 0, 1);
    const [x1, y1, z1] = place(backbone("P"), 1, 1);
    // Moving along the axis, a right-handed screw turns counter-clockwise.
    expect(Math.sign(x0 * y1 - y0 * x1)).toBe(Math.sign(z1 - z0));
  });

  it("has one wide groove and one narrow one", () => {
    const from = place(backbone("P"), 0, 1);
    const gaps = Array.from({ length: 21 }, (_, i) => i - 10).map((step) => ({
      step,
      gap: distance(from, place(backbone("P"), step, 2)),
    }));
    const nearest = (side: typeof gaps) => Math.min(...side.map(({ gap }) => gap));
    const narrow = nearest(gaps.filter(({ step }) => step > 0));
    const wide = nearest(gaps.filter(({ step }) => step < 0));
    const [small, large] = [Math.min(narrow, wide), Math.max(narrow, wide)];
    expect(small).toBeLessThan(12.5);
    expect(large).toBeGreaterThan(16);
  });
});
