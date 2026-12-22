import { describe, expect, it } from "vitest";

import { describeExtent, exonsIn, kindOf, sizeOf, type Extent } from "@/genome/extent";
import { parseRecord } from "@/sources/clinvar";

import { loadReference } from "./helpers";

const brca1 = loadReference().gene("BRCA1")!;
const extent = (change: Partial<Extent>): Extent => ({
  chr: "17",
  start: 43_084_625,
  stop: 43_097_266,
  bound: "least",
  kind: "lost",
  model: brca1,
  ...change,
});

describe("a change too long to draw", () => {
  it("touches the exons its lab says it does", () => {
    // VCV004755381: "at least 12.6 kb", part of exon 8 and all of exons 9, 10 and 11.
    expect(exonsIn(extent({}))).toEqual([8, 11]);
    expect(describeExtent(extent({}))).toBe(
      "At least 12,642 letters are missing, reaching from exon 8 to exon 11 of 23 in BRCA1. That is too many to draw one by one.",
    );
  });

  it("says when it stays inside one exon, spans one, or misses them all", () => {
    const [low, high] = brca1.exons[12]!;
    expect(describeExtent(extent({ start: low + 10, stop: high - 10 }))).toContain("inside exon 13 of 23");
    expect(describeExtent(extent({ start: low - 90, stop: high + 90 }))).toContain("reaching across exon 13 of 23");
    expect(describeExtent(extent({ start: high + 60, stop: high + 160 }))).toContain("between the exons of BRCA1");
    expect(describeExtent(extent({ start: 1, stop: 81_000_000 }))).toContain("reaching across all 23 exons of BRCA1");
    expect(describeExtent(extent({ model: null }))).toContain("on chromosome 17");
  });

  it("tells lost letters from copied ones, and known sizes from estimates", () => {
    expect(kindOf("copy number loss")).toBe("lost");
    expect(kindOf("Deletion")).toBe("lost");
    expect(kindOf("copy number gain")).toBe("copied");
    expect(kindOf("Duplication")).toBe("copied");
    expect(kindOf("Inversion")).toBe("other");
    expect(sizeOf(extent({ bound: "exact" }))).toBe("12,642 letters");
    expect(sizeOf(extent({ bound: "most" }))).toBe("at most 12,642 letters");
  });
});

describe("the place of a large change in a ClinVar record", () => {
  const record = (location: string, genes: string) =>
    parseRecord(
      `<ClinVarResult-Set><VariationArchive VariationID="1" VariationName="GRCh38/hg38 17q21.31x1"><ClassifiedRecord><SimpleAllele>
        <GeneList>${genes}</GeneList><Location>${location}</Location></SimpleAllele></ClassifiedRecord></VariationArchive></ClinVarResult-Set>`,
    )!;
  const at = (ends: string) => `<SequenceLocation Assembly="GRCh38" Chr="17" ${ends}/>`;

  it("reads exact ends, inner ends and outer ends", () => {
    expect(record(at('start="10" stop="90"'), "").span).toEqual({ chr: "17", start: 10, stop: 90 });
    expect(record(at('innerStart="20" innerStop="80"'), "").span).toEqual({ chr: "17", start: 20, stop: 80, bound: "least" });
    expect(record(at('outerStart="5" outerStop="95"'), "").span).toEqual({ chr: "17", start: 5, stop: 95, bound: "most" });
    expect(record(at('outerStart="5" innerStart="20" innerStop="80" outerStop="95"'), "").span?.bound).toBe("least");
    expect(record(at(""), "").span).toBeNull();
  });

  it("names a gene only when there is one to name", () => {
    const [here, element, other] = ["BRCA1", "LOC126862571", "NBR2"].map((symbol) => `<Gene Symbol="${symbol}"/>`);
    expect(record(at('start="10" stop="90"'), `${here}${element}`).gene).toBe("BRCA1");
    expect(record(at('start="10" stop="90"'), `${here}${other}`).gene).toBeNull();
  });
});
