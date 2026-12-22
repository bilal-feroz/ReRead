/**
 * What changes do to proteins, checked against names that are in every
 * textbook, and places checked against published genome coordinates.
 */
import { describe, expect, it } from "vitest";

import { nameFrameshift, rereadCodon, rereadFrame } from "@/genome/effect";
import { placeChange, positionAt } from "@/genome/locus";
import { describeLetter, messageDecays, nearestJunction, positionOf } from "@/genome/model";

import { loadReference } from "./helpers";

const reference = loadReference();
const coding = (gene: string) => reference.coding(reference.gene(gene)!);

describe("a changed codon", () => {
  it.each([
    ["HBB", 20, "T", "E", 7, "V"],
    ["BRCA1", 5056, "T", "H", 1686, "Y"],
    ["TP53", 742, "T", "R", 248, "W"],
  ])("%s, letter %i", (gene, letter, to, from, number, becomes) => {
    const codon = rereadCodon(coding(gene), letter - 1, to)!;
    expect([codon.from, codon.number, codon.to]).toEqual([from, number, becomes]);
  });
});

describe("a shifted reading frame", () => {
  it("BRCA1 c.5266dup is p.Gln1756ProfsTer74", () => {
    const frame = rereadFrame(coding("BRCA1"), 5266, "", "C")!;
    expect(nameFrameshift(frame)).toBe("p.Gln1756ProfsTer74");
    expect([frame.removed, frame.added]).toEqual([0, 1]);
  });

  it("BRCA1 c.68_69del is p.Glu23ValfsTer17", () => {
    expect(nameFrameshift(rereadFrame(coding("BRCA1"), 67, "AG", "")!)).toBe("p.Glu23ValfsTer17");
  });

  it("BRCA2 c.5946del is p.Ser1982ArgfsTer22", () => {
    expect(nameFrameshift(rereadFrame(coding("BRCA2"), 5945, "T", "")!)).toBe("p.Ser1982ArgfsTer22");
  });

  it("tells what is lost and what takes its place when the rest stays in step", () => {
    const swap = (gene: string, at: number, reference: string, observed: string) => {
      const frame = rereadFrame(coding(gene), at - 1, reference, observed)!;
      return [frame.residue, frame.swap?.lost, frame.swap?.gained];
    };
    expect(swap("CFTR", 1521, "CTT", "")).toEqual([508, "F", ""]);
    expect(swap("CDH1", 482, "TC", "GA")).toEqual([161, "I", "R"]);
    expect(swap("BRCA1", 5056, "", "CTG")).toEqual([1686, "", "L"]);
    // GAG and GAA are both glutamate.
    expect(swap("HBB", 19, "GAG", "GAA")).toEqual([7, "", ""]);
    expect(rereadFrame(coding("BRCA1"), 5266, "", "C")!.swap).toBeUndefined();
  });

  it("refuses a change whose letter is not the one in the gene", () => {
    expect(rereadFrame(coding("BRCA1"), 5055, "G", "")).toBeNull();
  });
});

describe("whether the message is destroyed", () => {
  const model = reference.gene("BRCA1")!;
  it("an early stop is, the one of c.5266dup in the last exon is not", () => {
    expect(messageDecays(model, 39 * 3)).toBe(true);
    expect(messageDecays(model, 1828 * 3)).toBe(false);
  });
});

describe("places in the genome", () => {
  it.each([
    ["TP53", "524", 7675088],
    ["TP53", "742", 7674221],
    ["TP53", "818", 7673802],
    ["HBB", "20", 5227002],
    ["CFTR", "1521", 117559592],
  ])("%s c.%s", (gene, label, position) => {
    const model = reference.gene(gene)!;
    expect(positionOf(model, label)).toBe(position);
    expect(describeLetter(model, position).label).toBe(`c.${label}`);
  });

  it("names letters beside an exon from the exon", () => {
    const model = reference.gene("MYBPC3")!;
    const position = positionOf(model, "26-2")!;
    expect(describeLetter(model, position).label).toBe("c.26-2");
    expect(nearestJunction(model, position)).toMatchObject({ exon: 2, side: "start", distance: 2 });
  });

  it("has no place for a letter past the end of the protein", () => {
    expect(positionOf(reference.gene("HBB")!, "5000")).toBeNull();
  });
});

describe("a change as a genome file writes it", () => {
  const around = (gene: string, position: number) => {
    const model = reference.gene(gene)!;
    const first = position - 40 * model.strand;
    return { model, first, letters: reference.between(model, first, position + 40 * model.strand)! };
  };

  it("is read the way the gene is read when the gene lies on the reverse strand", () => {
    const { first, letters } = around("TP53", 7674221);
    const change = placeChange(letters, first, -1, { position: 7674221, ref: "G", alt: "A" })!;
    expect([change.reference, change.observed]).toEqual(["C", "T"]);
    expect(positionAt({ start: first, strand: -1 }, change.at)).toBe(7674221);
  });

  it("drops the anchoring letter of a deletion and moves it as far as it goes", () => {
    const { model, first, letters } = around("CFTR", 117559590);
    const change = placeChange(letters, first, 1, { position: 117559590, ref: "ATCT", alt: "A" })!;
    expect(change).toMatchObject({ reference: "CTT", observed: "" });
    expect(describeLetter(model, positionAt({ start: first, strand: 1 }, change.at)).label).toBe("c.1521");
  });

  it("is refused when the genome has another letter there", () => {
    const { first, letters } = around("TP53", 7674221);
    expect(placeChange(letters, first, -1, { position: 7674221, ref: "T", alt: "A" })).toBeNull();
  });
});
