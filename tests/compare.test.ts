import { describe, expect, it } from "vitest";

import { locate } from "@/genome/align";
import { effectOf, exonsOf, sampleDna } from "@/genome/compare";
import { parseQuery } from "@/genome/query";

import { loadReference } from "./helpers";

const reference = loadReference();

/** Puts a change into a gene's cDNA, finds it again and says what it does. */
function effect(symbol: string, at: number, reach: number, gone: string, added: string) {
  const gene = reference.gene(symbol)!;
  const coding = reference.coding(gene);
  expect(coding.slice(at - 1, at - 1 + gone.length)).toBe(gone);
  const letters = coding.slice(Math.max(0, at - 1 - reach), at - 1) + added + coding.slice(at - 1 + gone.length, at - 1 + gone.length + reach);
  const [match] = locate(reference, letters);
  expect(match!.differences).toHaveLength(1);
  const [difference] = match!.differences;
  return { change: difference!.change, ...effectOf(reference, gene, difference!) };
}

describe("effectOf", () => {
  it("names a swapped amino acid", () => {
    expect(effect("BRCA1", 5056, 40, "C", "T")).toEqual({
      change: "c.5056C>T",
      protein: "p.His1686Tyr",
      words: "Histidine becomes tyrosine",
    });
  });

  it("knows when nothing changes in the protein", () => {
    // c.4308T>C is a common harmless spelling of serine 1436.
    expect(effect("BRCA1", 4308, 40, "T", "C")).toMatchObject({ protein: "p.Ser1436=", words: "Leaves the protein as it is" });
  });

  it("sees an early stop and a lost start", () => {
    expect(effect("BRCA1", 1687, 40, "C", "T")).toMatchObject({
      protein: "p.Gln563Ter",
      words: "Stops the protein at residue 563 of 1,863",
    });
    // A match cannot begin on a letter that differs, so the change is put on the third letter of the start codon.
    expect(effect("BRCA1", 3, 60, "G", "A")).toMatchObject({ protein: "p.Met1?" });
  });

  it("follows a shifted reading frame to its stop", () => {
    expect(effect("BRCA1", 5266, 45, "", "C")).toMatchObject({
      change: "c.5266dup",
      protein: "p.Gln1756ProfsTer74",
      words: "Shifts the reading frame of the protein, which then stops 73 residues later",
    });
  });

  it("counts amino acids taken out in step", () => {
    expect(effect("CFTR", 1521, 45, "CTT", "")).toMatchObject({
      change: "c.1521_1523del",
      words: "Takes 1 amino acid out of the protein",
    });
  });
});

describe("the sample", () => {
  it("is pasted DNA with exactly the two changes it claims", () => {
    const letters = sampleDna(reference);
    expect(parseQuery(letters).kind).toBe("dna");
    const matches = locate(reference, letters);
    expect(matches.map((match) => match.differences.map((d) => d.change))).toEqual([["c.4837A>G", "c.5056C>T"]]);
    expect(exonsOf(matches)).toEqual({ first: 15, last: 17 });
  });
});
