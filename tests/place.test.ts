/** Places of real changes, as ClinVar's own records give them. */
import { describe, expect, it } from "vitest";

import { describeLetter, positionOf } from "@/genome/model";
import { genomicName, placeAt, placeOf, sameChange, type Letters } from "@/genome/place";
import { bundledLetters, bundledModel } from "@/sources/reference";

const find = (symbol: string, change: string) => {
  const gene = bundledModel(symbol)!;
  return placeOf(gene, change, async (low, high) => (await bundledLetters({ chr: gene.chr, strand: 1 }, low, high))!);
};

describe("the place of a change", () => {
  it.each([
    // On the forward strand, then on the reverse one.
    ["CFTR", "c.1521_1523del", "7-117559590-ATCT-A"],
    ["BRCA2", "c.5946del", "13-32340300-GT-G"],
    ["PTEN", "c.737C>T", "10-87957955-C-T"],
    ["MSH2", "c.942+3A>T", "2-47414421-A-T"],
    ["BRCA1", "c.5056C>T", "17-43067626-G-A"],
    ["BRCA1", "c.68_69del", "17-43124027-ACT-A"],
    ["BRCA1", "c.5266dup", "17-43057062-T-TG"],
    ["MYBPC3", "c.26-2A>G", "11-47351507-T-C"],
    ["G6PD", "c.563C>T", "X-154534419-G-A"],
    ["RET", "c.2001_2003inv", "10-43114601-ACC-GGT"],
    ["SOS1", "c.268_272inv", "2-39058746-TGGGC-GCCCA"],
  ])("%s %s is %s", async (gene, change, expected) => {
    const place = (await find(gene, change))!;
    expect([place.chr, place.position, place.ref, place.alt].join("-")).toBe(expected);
  });

  it("is the same for every letter of a repeat", async () => {
    // CFTR c.1521_1523 is CTT, and so is the reading one letter further left.
    expect(await find("CFTR", "c.1520_1522del")).toEqual(await find("CFTR", "c.1521_1523del"));
    expect(await find("BRCA1", "c.5265_5266insC")).toEqual(await find("BRCA1", "c.5266dup"));
  });

  it("does not exist when the gene has another letter there, or no such letter", async () => {
    expect(await find("BRCA1", "c.5056A>G")).toBeNull();
    expect(await find("BRCA1", "c.99999A>G")).toBeNull();
  });

  it("is not guessed when the name does not spell the change out", async () => {
    expect(await find("BRCA1", "c.5056_5060con")).toBeNull();
    expect(await find("BRCA1", "c.5265_5266ins20")).toBeNull();
    expect(await find("BRCA1", "c.5265_5268insC")).toBeNull();
  });
});

describe("how others spell a place", () => {
  // From position 101 there is a run of A, and CAG three times.
  const row = `${"N".repeat(100)}GTAAAACTCAGCAGCAGTT`;
  const letters: Letters = async (low, high) => row.slice(low - 1, high);

  it.each([
    ["a missing letter without its neighbour", { position: 106, ref: "A", alt: "" }, "102 TA>T"],
    ["an extra letter at the end of a run", { position: 107, ref: "", alt: "A" }, "102 T>TA"],
    ["one of three equal groups", { position: 115, ref: "CAG", alt: "" }, "108 TCAG>T"],
    ["letters shared on both sides", { position: 107, ref: "CTC", alt: "CGC" }, "108 T>G"],
  ])("puts %s the one way", async (_what, change, expected) => {
    const place = (await placeAt("1", change, letters))!;
    expect(`${place.position} ${place.ref}>${place.alt}`).toBe(expected);
  });

  it("knows nothing to place when nothing changes", async () => {
    expect(await placeAt("1", { position: 103, ref: "AA", alt: "AA" }, letters)).toBeNull();
  });

  it("recognises the same change in ClinVar's spelling, which writes the whole repeat", () => {
    const deleted = { position: 102, ref: "TA", alt: "T" };
    expect(sameChange({ position: 103, ref: "AAAA", alt: "AAA" }, deleted)).toBe(true);
    expect(sameChange(deleted, { position: 103, ref: "AAAA", alt: "AA" })).toBe(false);
    expect(sameChange(deleted, { position: 102, ref: "T", alt: "A" })).toBe(false);
    expect(sameChange({ position: 5, ref: "C", alt: "T" }, { position: 5, ref: "C", alt: "G" })).toBe(false);
  });

  it.each([
    [{ position: 5, ref: "C", alt: "T" }, "7:g.5C>T"],
    [{ position: 5, ref: "CA", alt: "C" }, "7:g.6del"],
    [{ position: 5, ref: "CAG", alt: "C" }, "7:g.6_7del"],
    [{ position: 5, ref: "C", alt: "CTT" }, "7:g.5_6insTT"],
    [{ position: 5, ref: "CAG", alt: "TT" }, "7:g.5_7delinsTT"],
  ])("can name %j for Ensembl", (change, name) => {
    expect(genomicName("7", change)).toBe(name);
  });
});

describe("letters that ship with the app", () => {
  it("are read along either strand, wherever the question comes from", async () => {
    // BRCA1 lies on the reverse strand; c.68_69 is AG.
    expect(await bundledLetters({ chr: "17", strand: 1 }, 43124027, 43124029)).toBe("ACT");
    expect(await bundledLetters({ chr: "17", strand: -1 }, 43124027, 43124029)).toBe("AGT");
    expect(await bundledLetters({ chr: "17", strand: 1 }, 1, 9)).toBeNull();
  });
});

describe("letters outside a gene", () => {
  it.each(["MLH1", "BRCA1"])("%s: they are counted on from its first and last letter", (symbol) => {
    const gene = bundledModel(symbol)!;
    const [first, last] = [gene.exons[0]!, gene.exons.at(-1)!];
    const [start, end] = gene.strand === 1 ? [first[0], last[1]] : [first[1], last[0]];
    for (const [edge, away] of [[start, -7], [end, 7]] as const) {
      const [inside, outside] = [edge, edge + away * gene.strand].map((position) => describeLetter(gene, position));
      const number = (label: string) => Number(/\d+$/.exec(label)![0]);
      expect(number(outside!.label) - number(inside!.label)).toBe(7);
      expect(outside!.exon).toBeNull();
      expect(positionOf(gene, outside!.label.slice(2))).toBe(edge + away * gene.strand);
    }
  });

  it("an intron still needs an exon to count from", () => {
    expect(positionOf(bundledModel("MLH1")!, "-9999+5")).toBeNull();
  });
});
