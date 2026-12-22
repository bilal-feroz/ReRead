import { describe, expect, it } from "vitest";

import { locate, shiftToThreePrime } from "@/genome/align";
import { reverseComplement, translate } from "@/genome/dna";
import { describeLetter, nearestJunction } from "@/genome/model";

import { loadReference } from "./helpers";

const reference = loadReference();

const labels = new Map<string, Map<string, number>>();

/** Reference letters around a coding position, straight from the bundled genome. */
function around(symbol: string, label: string, before: number, after: number) {
  const gene = reference.gene(symbol)!;
  let places = labels.get(symbol);
  if (!places) {
    places = new Map();
    for (const [start, end] of gene.segments) {
      for (let position = start; position <= end; position += 1) {
        places.set(describeLetter(gene, position).label, position);
      }
    }
    labels.set(symbol, places);
  }
  const position = places.get(label)!;
  const letters = reference.between(gene, position - before * gene.strand, position + after * gene.strand);
  return { letters: letters!, position };
}

describe("the bundled genome", () => {
  it("holds the right letters: the start of beta-globin reads as the known protein", () => {
    const { letters } = around("HBB", "c.1", 0, 29);
    expect(translate(letters)).toBe("MVHLTPEEKS");
  });

  it("names genomic positions as reports do", () => {
    const brca1 = reference.gene("BRCA1")!;
    expect(describeLetter(brca1, 43067626)).toMatchObject({ label: "c.5056", codon: { number: 1686, phase: 0 } });
    const mybpc3 = reference.gene("MYBPC3")!;
    const { position } = around("MYBPC3", "c.26-2", 0, 0);
    expect(describeLetter(mybpc3, position)).toMatchObject({ label: "c.26-2", exon: null, codon: null });
    expect(nearestJunction(mybpc3, position)).toEqual({ exon: 2, side: "start", distance: 2 });
  });

  it("reads every protein from its start to its stop without a break", () => {
    const odd: string[] = [];
    for (const gene of reference.index.genes) {
      if (!gene.cds) continue;
      const protein = translate(reference.coding(gene));
      if (!protein.startsWith("M") || protein.indexOf("*") !== protein.length - 1) odd.push(gene.gene);
    }
    // WT1 is the genuine exception: its reference transcript starts at a CTG codon.
    expect(odd).toEqual(["WT1"]);
  });
});

describe("locate", () => {
  const substitute = (letters: string, at: number, letter: string) => letters.slice(0, at) + letter + letters.slice(at + 1);

  it("finds the sickle-cell letter in beta-globin", () => {
    const { letters } = around("HBB", "c.20", 30, 40);
    expect(letters[30]).toBe("A");
    const [match] = locate(reference, substitute(letters, 30, "T"));
    expect(match?.gene.gene).toBe("HBB");
    expect(match?.differences.map((d) => d.change)).toEqual(["c.20A>T"]);
  });

  it("finds the same change when the other strand is pasted", () => {
    const { letters, position } = around("BRCA1", "c.5056", 60, 60);
    const [match] = locate(reference, reverseComplement(substitute(letters, 60, "T")));
    expect(match?.flipped).toBe(true);
    expect(match?.differences).toMatchObject([{ change: "c.5056C>T", position, mixed: false }]);
  });

  it("reports a match with no differences as clean", () => {
    const { letters } = around("LDLR", "c.1381", 40, 60);
    const [match] = locate(reference, letters);
    expect(match).toMatchObject({ identity: 1, differences: [], from: 0, to: letters.length });
    expect(match?.gene.gene).toBe("LDLR");
  });

  it("names a deletion inside a repeat at its last possible place", () => {
    // BRCA1 185delAG: the older name counts from the wrong end of an AG repeat.
    const { letters } = around("BRCA1", "c.68", 40, 40);
    const [match] = locate(reference, letters.slice(0, 40) + letters.slice(42));
    expect(match?.differences.map((d) => d.change)).toEqual(["c.68_69del"]);
  });

  it("names an inserted repeat letter as a duplication", () => {
    const { letters } = around("BRCA1", "c.5266", 40, 40);
    const [match] = locate(reference, `${letters.slice(0, 41)}C${letters.slice(41)}`);
    expect(match?.differences.map((d) => d.change)).toEqual(["c.5266dup"]);
  });

  it("finds the three letters missing in most cystic fibrosis", () => {
    const { letters } = around("CFTR", "c.1521", 45, 45);
    const [match] = locate(reference, letters.slice(0, 45) + letters.slice(48));
    expect(match?.gene.gene).toBe("CFTR");
    expect(match?.differences.map((d) => d.change)).toEqual(["c.1521_1523del"]);
  });

  it("reads a mixed letter as one copy of each", () => {
    const { letters } = around("BRCA2", "c.7847", 30, 30);
    const [match] = locate(reference, substitute(letters, 30, "Y"));
    expect(match?.differences).toMatchObject([{ change: "c.7847C>T", mixed: true }]);
  });

  it("places cDNA in one piece, whatever the gene", () => {
    // Every sixth gene keeps this quick and still covers both strands, long genes and short exons.
    const wrong = reference.index.genes
      .filter((gene, index) => index % 6 === 0 && gene.cds && gene.exons.length > 1)
      .flatMap((gene) => {
        const coding = reference.coding(gene).slice(0, 3000);
        const matches = locate(reference, coding);
        const [first] = matches;
        const good = matches.length === 1 && first!.gene === gene && first!.identity === 1 && first!.to === coding.length;
        return good ? [] : [`${gene.gene}: ${matches.map((match) => `${match.gene.gene} ${match.from}-${match.to}`).join(", ")}`];
      });
    expect(wrong).toEqual([]);
  });

  it("finds changes on both sides of a place where exons were joined", () => {
    // c.4986 ends exon 15 of BRCA1. Read as genome, its neighbour would look like the splice change c.4986+1.
    const gene = reference.gene("BRCA1")!;
    const coding = reference.coding(gene);
    const at = (place: number) => place - 4801;
    const other = (place: number) => (coding[place - 1] === "A" ? "C" : "A");
    const letters = substitute(substitute(coding.slice(4800, 5110), at(4984), other(4984)), at(4989), other(4989));
    const matches = locate(reference, letters);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ kind: "message", from: 0, to: letters.length });
    expect(matches[0]!.differences.map((d) => d.change)).toEqual([
      `c.4984${coding[4983]}>${other(4984)}`,
      `c.4989${coding[4988]}>${other(4989)}`,
    ]);
    const flipped = locate(reference, reverseComplement(letters));
    expect(flipped[0]!.differences.map((d) => d.change)).toEqual(matches[0]!.differences.map((d) => d.change));
  });

  it("still finds a real splice change in DNA that has its introns", () => {
    const { letters } = around("BRCA1", "c.4986+1", 50, 30);
    expect(letters[50]).toBe("G");
    const [match] = locate(reference, substitute(letters, 50, "A"));
    expect(match).toMatchObject({ kind: "genome" });
    expect(match!.differences.map((d) => d.change)).toEqual(["c.4986+1G>A"]);
  });

  it("does not take the letters around a match for differences", () => {
    const { letters } = around("LDLR", "c.1381", 40, 60);
    const junk = "GTTGACTCCAGAACTGTAGCATTAGCCTGA";
    for (const text of [junk + letters, letters + junk, junk + letters + junk]) {
      const [match] = locate(reference, text);
      expect(match!.differences).toEqual([]);
      expect(match!.to - match!.from).toBeGreaterThanOrEqual(letters.length);
    }
  });

  it("says nothing about DNA it does not know", () => {
    // Random letters from a fixed recipe, so the test never flickers.
    let seed = 7;
    const letters = Array.from({ length: 160 }, () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return "ACGT"[Math.floor((seed / 2_147_483_648) * 4)];
    }).join("");
    expect(locate(reference, letters)).toEqual([]);
  });

  it("answers fast enough to run while someone waits", () => {
    const { letters } = around("BRCA1", "c.2000", 1000, 1000);
    const started = performance.now();
    const [match] = locate(reference, substitute(letters, 700, letters[700] === "A" ? "C" : "A"));
    expect(match?.differences).toHaveLength(1);
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("shiftToThreePrime", () => {
  it("moves a change to the far end of a repeat and leaves others alone", () => {
    expect(shiftToThreePrime("GGCACACATT", 2, "CA", "")).toEqual({ at: 6, reference: "CA", observed: "" });
    expect(shiftToThreePrime("GGAAATT", 2, "", "A")).toEqual({ at: 5, reference: "", observed: "A" });
    expect(shiftToThreePrime("GGCTT", 2, "C", "")).toEqual({ at: 2, reference: "C", observed: "" });
    expect(shiftToThreePrime("GGCTT", 2, "C", "A")).toEqual({ at: 2, reference: "C", observed: "A" });
  });
});
