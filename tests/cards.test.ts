/** What the cards say about the parts of a reading that are easy to get wrong. */
import { describe, expect, it } from "vitest";

import { cautionsFor, compose, letterFor, verdictOf } from "@/agents/compose";
import type { Effect, Facts, History, Subject } from "@/agents/facts";
import { rereadFrame } from "@/genome/effect";
import { periodsOf } from "@/genome/history";
import type { Locus } from "@/genome/locus";
import type { Band } from "@/genome/reading";
import type { Predictions } from "@/sources/ensembl";
import { bundledModel } from "@/sources/reference";

import { loadReference } from "./helpers";

const genes = loadReference();
const TODAY = "2026-12-22";
const subject = (more: Partial<Subject> = {}): Subject => ({
  id: null, accession: null, name: "a variant", gene: "TP53", geneName: null, transcript: "NM_000546.6", coding: "c.524G>A",
  protein: null, type: "single nucleotide variant", consequence: null, rsid: null,
  place: { chr: "17", position: 7675088, ref: "C", alt: "T" }, span: { chr: "17", start: 7675088, stop: 7675088 }, ...more,
});
const predicted = (more: Partial<Predictions>) =>
  ({ alphaMissense: null, sift: null, polyphen: null, cadd: null, splice: null, consequence: null, ...more }) as Predictions;
const effect = (more: Partial<Effect> = {}): Effect => ({ predictions: null, protein: null, codon: null, frame: null, decays: null, ...more });
const say = (facts: Partial<Facts>, card: "locate" | "effect" | "population") => compose(facts, "2022-03-31", TODAY).cards[card]?.lede;
const warn = (facts: Partial<Facts>) => cautionsFor(facts, [], verdictOf(facts, "2022-03-31")!, "2022-03-31", TODAY).map((item) => `${item.title}. ${item.text}`);

/** One letter in a gene, at a position on its chromosome. */
function locusAt(gene: string, position: number, more: Partial<Locus> = {}): Locus {
  const model = bundledModel(gene)!;
  return { chr: model.chr, strand: model.strand, start: position, letters: "A", at: 0, reference: "A", observed: "G", model, ...more };
}

describe("where it is", () => {
  it("is left open while the letters are on their way, instead of called unknown", () => {
    expect(say({ subject: subject() }, "locate")).toBeUndefined();
    expect(say({ subject: subject({ place: null, span: null }) }, "locate")).toContain("gives no exact position");
  });

  it("tells the reader when their name counts along another transcript, or the gene is called otherwise today", () => {
    const facts = {
      subject: subject({ gene: "SCN5A", transcript: "NM_001099404.2", coding: "c.5347G>A", alias: { coding: "c.5350G>A", transcript: "NM_198056.3" }, geneAsked: "LQT3" }),
      locus: locusAt("SCN5A", bundledModel("SCN5A")!.exons[1]![0]),
    };
    expect(say(facts, "locate")).toContain("LQT3 is officially called SCN5A.");
    expect(say(facts, "locate")).toContain(
      "The name c.5350G>A counts along NM_198056.3; on NM_001099404.2, the transcript used here, the same change is c.5347G>A.",
    );
    const letter = letterFor(facts, verdictOf(facts, "2022-03-31")!, [], null, TODAY).join("\n");
    expect(letter).toContain("lists the variant LQT3 (officially SCN5A) c.5350G>A. On transcript NM_001099404.2 the same change is c.5347G>A.");
  });

  it("does not call the mitochondria's DNA a chromosome", () => {
    const facts = { subject: subject({ gene: "MT-TL1" }), locus: { ...locusAt("TP53", 1), chr: "MT", model: null } };
    expect(say(facts, "locate")).toBe("One letter, in MT-TL1, part of the mitochondrial DNA. The reference genome has A there; this change makes it G.");
    expect(warn({ subject: subject({ place: { chr: "MT", position: 3243, ref: "A", alt: "G" } }) }).join()).toContain("how many mitochondria carry it");
  });

  it("counts the letters to a gene it lies outside of", () => {
    const gene = bundledModel("MLH1")!;
    expect(say({ subject: subject({ gene: "MLH1" }), locus: locusAt("MLH1", gene.exons[0]![0] - 20) }, "locate")).toContain("20 letters before the start of MLH1");
  });
});

describe("what it does", () => {
  const swap = (from: string, to: string) => say({ subject: subject(), effect: effect({ codon: { number: 175, place: 1, before: "CGC", after: "CAC", from, to } }) }, "effect");

  it("does not treat histidine as if it always carried a charge", () => {
    expect(swap("R", "H")).toContain("Histidine is smaller, and only sometimes carries the positive charge that arginine always has.");
    expect(swap("H", "R")).toContain("Arginine is bigger, and always carries the positive charge that histidine has only sometimes.");
    expect(swap("D", "H")).toContain("can carry a positive charge where aspartate carries a negative one");
    expect(swap("R", "K")).toContain("has the same charge");
    expect(swap("E", "K")).toContain("turns a negative charge into a positive one");
  });

  it("says once what is special about an amino acid", () => {
    expect(swap("V", "G")).toContain("Glycine is much smaller. It is the smallest of all and lets the chain bend freely.");
    expect(swap("C", "R")).toContain("Cysteine can bond to another cysteine and hold the protein in shape.");
  });

  it("explains a change of several letters that leaves the rest in step", () => {
    const inFrame = (gene: string, at: number, reference: string, observed: string) =>
      say({ subject: subject({ gene }), effect: effect({ frame: rereadFrame(genes.coding(genes.gene(gene)!), at - 1, reference, observed) }) }, "effect");
    expect(inFrame("CFTR", 1521, "CTT", "")).toBe(
      "The missing letters come in threes, so the rest of the protein is still read correctly. It loses phenylalanine at residue 508.",
    );
    expect(inFrame("CDH1", 482, "TC", "GA")).toContain("Only one amino acid changes: the protein gets arginine at residue 161, where it usually has isoleucine. Arginine is");
    expect(inFrame("HBB", 19, "GAG", "TAA")).toBe("The new letters spell a stop at codon 7. The protein ends there, 141 residues short of its usual 147.");
    expect(inFrame("HBB", 19, "GAG", "GAA")).toBe("The new letters spell the same amino acids, so the protein stays the same.");
  });

  it("names parts of a protein as a sentence would", () => {
    const home = (name: string) => {
      const parts = [{ name, kind: "domain" as const, start: 1, end: 300 }];
      const codon = { number: 175, place: 1, before: "CGC", after: "CAC", from: "R", to: "H" };
      return say({ subject: subject(), effect: effect({ codon, protein: { accession: "", name: "", length: 393, parts } }) }, "effect")!.split("lies in ")[1];
    };
    expect(home("Protein kinase")).toBe("the protein kinase domain.");
    expect(home("FAT")).toBe("the FAT domain.");
    expect(home("Ig-like V-type")).toBe("the Ig-like V-type domain.");
    expect(home("8 X 22 AA approximate tandem repeats")).toBe("a stretch of 8 approximate tandem repeats, each 22 residues long.");
  });

  it("names the folded part a residue lies in before a stretch that binds something", () => {
    const parts = [
      { name: "Interaction with CCAR2", kind: "region" as const, start: 1, end: 320 },
      { name: "Required for interaction with FBXO42", kind: "region" as const, start: 113, end: 236 },
      { name: "DNA binding", kind: "region" as const, start: 102, end: 292 },
    ];
    const facts = {
      subject: subject(),
      effect: effect({ protein: { accession: "P04637", name: "p53", length: 393, parts }, codon: { number: 175, place: 1, before: "CGC", after: "CAC", from: "R", to: "H" } }),
    };
    expect(say(facts, "effect")).toContain("The spot lies in the DNA binding domain.");
  });

  it("claims a change is outside the protein's code only when the gene shows it", () => {
    const predictions = predicted({ consequence: "intron variant" });
    const { exons } = bundledModel("MLH1")!;
    const inGene = (position: number, more: Partial<Locus> = {}) => say({ subject: subject({ gene: "MLH1" }), locus: locusAt("MLH1", position, more), effect: effect({ predictions }) }, "effect");
    expect(inGene(exons[1]![0] - 40)).toBe("The change lies outside the part of MLH1 that spells the protein. Ensembl calls it an intron variant.");
    expect(inGene(exons[1]![0] + 5)).toContain("the letters of the protein's code could not be read");
    expect(inGene(exons[1]![0] - 5, { letters: "ACGTACGTAC", reference: "ACGTACGTAC", observed: "" })).toContain("crosses the edge of exon 2 of MLH1");
    const alone = say({ subject: subject({ consequence: "missense variant" }), effect: effect() }, "effect");
    expect(alone).toBe("The gene's own letters could not be read, so this rests on others. ClinVar lists it as a missense variant.");
    const rna = { ...bundledModel("MLH1")!, gene: "RMRP", cds: null };
    expect(say({ subject: subject({ gene: "RMRP" }), locus: locusAt("MLH1", exons[0]![0], { model: rna }), effect: effect() }, "effect")).toContain("RMRP does not spell a protein.");
  });

  it("speaks of splicing without calling a stop a swapped amino acid", () => {
    const predictions = predicted({ splice: { score: 0.31, effect: "acceptor loss", distance: -4 } });
    const [warning] = warn({ subject: subject(), effect: effect({ predictions, codon: { number: 9, place: 0, before: "CGA", after: "TGA", from: "R", to: "*" } }) });
    expect(warning).toBe(
      "It may also disturb splicing. SpliceAI gives an acceptor loss score of 0.31, 4 letters away. Scores from 0.2 up are worth a closer look, so what it does to the protein may not be the whole story.",
    );
  });
});

describe("what the record and its neighbours say", () => {
  it("counts in words that hold for none and for one", () => {
    const near = (...bands: Band[]) => {
      const items = bands.map((band, index) => ({ id: `${index}`, name: "", coding: null, protein: "p.Arg175Cys", band, stars: 1, first: 0, last: 0 }));
      const codon = { number: 175, place: 1, before: "CGC", after: "CAC", from: "R", to: "H" };
      return compose({ subject: subject(), effect: effect({ codon }), neighbours: { from: 0, to: 66, total: items.length, items } }, "2022-03-31", TODAY).cards.neighbours!.lede;
    };
    expect(near("benign")).toBe(
      "ClinVar lists 1 other change in the 67 letters around it. None is read as harmful and none is still unsettled. 1 of them hits the same amino acid, and it is not read as harmful.",
    );
    expect(near("pathogenic", "uncertain", "uncertain")).toContain("1 is read as harmful and 2 are still unsettled. 3 of them hit the same amino acid, 1 read as harmful.");
  });

  it("does not call a single change the most recent of several", () => {
    const told = (...past: [string, string][]) => {
      const periods = periodsOf({ created: "2016-05-01", description: "Benign", past: past.map(([description, until]) => ({ description, until })) });
      const now = { description: "Benign", band: "benign", submissions: [] } as unknown as History["now"];
      return compose({ history: { created: "2016-05-01", periods, now } }, "2022-03-31", TODAY).cards.history!.lede;
    };
    expect(told(["Uncertain significance", "2021-12-18"])).toContain("Its reading has changed once, on 19 December 2021.");
    expect(told(["Uncertain significance", "2019-12-18"], ["Pathogenic", "2021-12-18"])).toContain("has changed twice, most recently on 19 December 2021.");
  });
});

describe("who carries it", () => {
  const seen = (count: number, total: number, more = {}) => ({ count, total, homozygotes: 0, ancestries: [{ id: "nfe", label: "European", count, total: total * 0.7 }], ...more });

  it("does not trust a count from a spot that could hardly be read", () => {
    const facts: Partial<Facts> = { subject: subject(), population: seen(31, 11_582) as Facts["population"] };
    expect(say(facts, "population")).toContain("this spot is hard to read and the number says little");
    expect(warn(facts).join()).toContain("gnomAD could hardly read this spot");
    expect(warn(facts).join()).not.toMatch(/common for a harmful change|Rarity is less certain/);
    const usual: Partial<Facts> = { subject: subject(), population: seen(31, 1_611_582) as Facts["population"] };
    expect(say(usual, "population")).not.toContain("hard to read");
    expect(warn(usual).join()).toContain("Rarity is less certain outside Europe");
  });

  it("counts people whose only X chromosome carries it", () => {
    const population = seen(1705, 1_209_752, { homozygotes: 23, hemizygotes: 859 }) as Facts["population"];
    const onX = subject({ place: { chr: "X", position: 154534419, ref: "G", alt: "A" } });
    expect(say({ subject: onX, population }, "population")).toContain("23 people carry two copies. 859 people with only one X chromosome have it on that one.");
    expect(say({ subject: subject(), population }, "population")).not.toContain("only one X");
  });
});
