/** What ends up on the molecule, the strip and the page of letters. */
import { describe, expect, it } from "vitest";

import { sampleDna } from "@/genome/compare";
import { reverseComplement } from "@/genome/dna";
import type { Locus } from "@/genome/locus";
import { layOutExons } from "@/ui/exons";
import { linesOf } from "@/ui/lines";
import { layOut, layOutTrack, paint } from "@/ui/paint";
import { compareDna } from "@/ui/useComparison";

import { loadReference } from "./helpers";

const reference = loadReference();
const bare = (letters: string, at: number, ref: string, observed: string): Locus => ({
  chr: "1", strand: 1, start: 100, letters, at, reference: ref, observed, model: null,
});
const read = (stretch: ReturnType<typeof layOut>) => stretch.letters.map((letter) => letter.base).join("");

describe("laying out letters", () => {
  it("puts a swapped letter exactly where the old one stood", () => {
    const locus = bare("AACGTT", 2, "C", "T");
    const [before, after] = [layOut(locus, false), layOut(locus, true)];
    expect([read(before), read(after)]).toEqual(["AACGTT", "AATGTT"]);
    expect(before.letters.map((letter) => letter.at)).toEqual([-2, -1, 0, 1, 2, 3]);
    expect(after.letters[2]).toMatchObject({ at: 0, base: "T", was: "C", index: 2, edit: 0 });
    expect(after.middle).toBe(0);
  });

  it("closes the row where letters are missing and marks the seam", () => {
    const after = layOut(bare("AACTTGG", 2, "CTT", ""), true);
    expect(read(after)).toBe("AAGG");
    expect(after.letters.map((letter) => letter.at)).toEqual([-2, -1, 0, 1]);
    expect(after.gaps).toHaveLength(1);
    expect(after.gaps[0]).toMatchObject({ was: "CTT", before: after.letters[1]!.id, after: after.letters[2]!.id });
    expect(after.middle).toBe(-0.5);
  });

  it("makes room for letters that were added", () => {
    const after = layOut(bare("AACC", 2, "", "GT"), true);
    expect(read(after)).toBe("AAGTCC");
    expect(after.letters.filter((letter) => letter.index === null).map((letter) => letter.base)).toEqual(["G", "T"]);
    expect(after.middle).toBe(0.5);
  });

  it("keeps the names of letters that are only pushed along, so that they slide instead of being replaced", () => {
    const locus = bare("AACC", 2, "", "GT");
    const names = new Set(layOut(locus, true).letters.map((letter) => letter.id));
    expect(layOut(locus, false).letters.every((letter) => names.has(letter.id))).toBe(true);
  });

  it("joins the marks when two pieces are missing next to each other", () => {
    const track = {
      chr: "1", model: null, letters: "AACCGGTT", position: (index: number) => index, main: 0,
      edits: [{ at: 2, reference: "CC", observed: "" }, { at: 4, reference: "G", observed: "" }],
    };
    const { letters, gaps } = layOutTrack(track, true);
    expect(letters.map((letter) => letter.base).join("")).toBe("AAGTT");
    expect(gaps.map((gap) => gap.was).join("")).toBe("CCG");
  });

  it("does not mark a seam where the letters simply end", () => {
    expect(layOut(bare("AACC", 2, "CC", ""), true).gaps).toEqual([]);
  });

  it("reads the codons in the frame of the gene, and the changed one anew", () => {
    const gene = reference.gene("HBB")!;
    const start = 5227021; // the A of ATG
    const letters = reference.between(gene, start, start - 29)!;
    const locus: Locus = { chr: "11", strand: -1, start, letters, at: 19, reference: "A", observed: "T", model: gene };
    expect(layOut(locus, false).codons.map((codon) => codon.residue).join("")).toBe("MVHLTPEEKS");
    const changed = layOut(locus, true).codons;
    expect(changed.map((codon) => codon.residue).join("")).toBe("MVHLTPVEKS");
    expect(changed.filter((codon) => codon.altered).map((codon) => codon.number)).toEqual([7]);
  });

  it("marks what a change really alters, not what it only moves along", () => {
    const gene = reference.gene("HBB")!;
    const start = 5227021; // the A of ATG
    const letters = reference.between(gene, start, start - 29)!;
    const read = (at: number, was: string, now: string) => {
      const codons = layOut({ chr: "11", strand: -1, start, letters, at, reference: was, observed: now, model: gene }, true).codons;
      return codons.map((codon) => (codon.altered ? codon.residue.toLowerCase() : codon.residue)).join("");
    };
    expect(letters).toBe("ATGGTGCATCTGACTCCTGAGGAGAAGTCT");
    expect(read(12, "ACT", "")).toBe("MVHLPEEKS");
    expect(read(12, "", "AAA")).toBe("MVHLkTPEEKS");
    // Two letters fewer: read out of step, the next codon but one is a stop.
    expect(read(12, "AC", "")).toBe("MVHLs*");
  });

  it("colours only letters with a reading", () => {
    const pairs = paint(layOut(bare("AACGTT", 2, "C", "T"), true).letters, ["pathogenic"], new Map([[4, "benign"]]));
    expect(pairs.map((pair) => Boolean(pair.glaze))).toEqual([false, false, true, false, true, false]);
    const unsure = paint(layOut(bare("AACGTT", 2, "C", "T"), true).letters, ["uncertain"], null);
    expect(unsure.some((pair) => pair.glaze)).toBe(false);
  });
});

describe("pasted DNA on the page", () => {
  const letters = sampleDna(reference);

  it("gives the same answer for either strand", () => {
    const [one, other] = [compareDna(reference, letters), compareDna(reference, reverseComplement(letters))];
    expect(one.found.map((item) => item.name).length).toBeGreaterThan(0);
    expect(other.found.map((item) => item.name).sort()).toEqual(one.found.map((item) => item.name).sort());
    expect(other.matches[0]!.flipped).toBe(!one.matches[0]!.flipped);
  });

  it("counts every letter", () => {
    const { placed, same } = compareDna(reference, letters);
    expect(placed).toBe(letters.length);
    expect(same).toBeLessThan(placed);
  });

  it("shows every pasted letter once, in lines that fit", () => {
    const { matches } = compareDna(reference, letters);
    const lines = linesOf(matches[0]!, 60);
    const text = lines.flatMap((line) => line.pieces.map((piece) => (piece.kind === "same" ? piece.text : piece.now))).join("");
    expect([text, reverseComplement(text)]).toContain(letters);
    for (const line of lines) {
      const width = line.pieces.reduce((sum, piece) => sum + (piece.kind === "same" ? piece.text.length : Math.max(1, piece.now.length)), 0);
      expect(width).toBeLessThanOrEqual(60);
    }
  });

  it("finds nothing in DNA from elsewhere", () => {
    const { matches, found } = compareDna(reference, "ACGTTGCA".repeat(20));
    expect([matches.length, found.length]).toEqual([0, 0]);
  });
});

describe("a gene drawn exon by exon", () => {
  it.each(["BRCA1", "CFTR", "TTN", "HBB"])("%s fits its width and runs in reading order", (symbol) => {
    const gene = reference.gene(symbol)!;
    const { lefts, widths, place } = layOutExons(gene, 600);
    expect(lefts.at(-1)! + widths.at(-1)!).toBeCloseTo(600, 6);
    expect(Math.min(...widths)).toBeGreaterThan(0);
    const starts = gene.exons.map(([start, end]) => place(gene.strand === 1 ? start : end));
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });
});
