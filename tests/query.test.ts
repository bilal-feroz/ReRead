import { describe, expect, it } from "vitest";

import { normaliseChange, parseQuery } from "@/genome/query";

const change = (gene: string | null, text: string, transcript: string | null = null) => ({
  kind: "change",
  gene,
  transcript,
  change: text,
});

describe("parseQuery", () => {
  it.each([
    ["BRCA1 c.5056C>T", change("BRCA1", "c.5056C>T")],
    ["brca1 c.5056c>t", change("BRCA1", "c.5056C>T")],
    ["BRCA1: c.5056C>T (p.His1686Tyr)", change("BRCA1", "c.5056C>T")],
    ["c.5056C>T BRCA1", change("BRCA1", "c.5056C>T")],
    ["BRCA1 5056C>T", change("BRCA1", "c.5056C>T")],
    ["BRCA1 c. 5056 C > T", change("BRCA1", "c.5056C>T")],
    ["NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)", change("BRCA1", "c.5056C>T", "NM_007294.4")],
    ["NM_007294.4:c.5056C>T", change(null, "c.5056C>T", "NM_007294.4")],
    ["BRCA2 c.5946delT", change("BRCA2", "c.5946del")],
    ["BRCA1 c.68_69delAG", change("BRCA1", "c.68_69del")],
    ["BRCA1 c.5266dupC", change("BRCA1", "c.5266dup")],
    ["MYBPC3 c.26-2A>G", change("MYBPC3", "c.26-2A>G")],
    ["MYBPC3 c.776delinsTT", change("MYBPC3", "c.776delinsTT")],
    ["LDLR c.313+1G>A", change("LDLR", "c.313+1G>A")],
    ["F2 c.*97G>A", change("F2", "c.*97G>A")],
    ["BRCA1 p.His1686Tyr", change("BRCA1", "p.His1686Tyr")],
    ["BRCA1 H1686Y", change("BRCA1", "p.His1686Tyr")],
    ["HBB E7V", change("HBB", "p.Glu7Val")],
    ["TP53 R213*", change("TP53", "p.Arg213Ter")],
    ["185delAG", change("BRCA1", "c.68_69del")],
    ["F508del", change("CFTR", "c.1521_1523del")],
    ["ΔF508", change("CFTR", "c.1521_1523del")],
    ["Factor V Leiden", change("F5", "c.1601G>A")],
    ["VCV000531444", { kind: "variation", id: "531444" }],
    ["VCV000531444.5", { kind: "variation", id: "531444" }],
    ["531444", { kind: "variation", id: "531444" }],
    ["https://www.ncbi.nlm.nih.gov/clinvar/variation/531444/?oq=x", { kind: "variation", id: "531444" }],
    ["rs334", { kind: "rsid", id: "rs334" }],
    ["RS 80357146", { kind: "rsid", id: "rs80357146" }],
    ["chr17:43067626", { kind: "position", chr: "17", start: 43067626, stop: 43067626, ref: null, alt: null }],
    ["17-43067626-G-A", { kind: "position", chr: "17", start: 43067626, stop: 43067626, ref: "G", alt: "A" }],
    ["chr17:43,067,626 G>A", { kind: "position", chr: "17", start: 43067626, stop: 43067626, ref: "G", alt: "A" }],
    ["NC_000017.11:g.43067626G>A", { kind: "position", chr: "17", start: 43067626, stop: 43067626, ref: "G", alt: "A" }],
    ["m.3243A>G", { kind: "position", chr: "MT", start: 3243, stop: 3243, ref: "A", alt: "G" }],
    ["MT-TL1 m.3243a>g", { kind: "position", chr: "MT", start: 3243, stop: 3243, ref: "A", alt: "G" }],
    ["NC_012920.1(MT-TL1):m.3243A>G", { kind: "position", chr: "MT", start: 3243, stop: 3243, ref: "A", alt: "G" }],
    ["brca2", { kind: "gene", symbol: "BRCA2" }],
    ["BRCA2 gene", { kind: "gene", symbol: "BRCA2" }],
    ["HLA-B", { kind: "gene", symbol: "HLA-B" }],
    ["CAT", { kind: "gene", symbol: "CAT" }],
    ["", { kind: "empty" }],
    ["what does my report mean", { kind: "unclear", text: "what does my report mean" }],
  ])("understands %j", (input, expected) => {
    expect(parseQuery(input)).toEqual(expected);
  });

  it("recognises pasted DNA with a header, line numbers, lower case and RNA letters", () => {
    const query = parseQuery(">sample 1\n1 acggcuaagg\n11 CCTTACGGAT");
    expect(query.kind).toBe("dna");
    if (query.kind !== "dna") return;
    expect(query.dna.letters).toBe("ACGGCTAAGGCCTTACGGAT");
    expect(query.dna.name).toBe("sample 1");
    expect(query.dna.dropped).toBe(0);
  });

  it("keeps the ambiguity letters of a sequencing read", () => {
    const query = parseQuery("ACGGCTAAGGCCTTACGGATYACG");
    expect(query.kind === "dna" && query.dna.letters).toBe("ACGGCTAAGGCCTTACGGATYACG");
  });
});

describe("normaliseChange", () => {
  it.each([
    ["c.5056C→T", "c.5056C>T"],
    ["5382insC", "c.5382insC"],
    ["c.5074+1g>a", "c.5074+1G>A"],
    ["c.100_102delinsaa", "c.100_102delinsAA"],
    ["p.(Lys381fs)", "p.Lys381fs"],
    ["K381Efs*3", "p.Lys381fs"],
    ["nonsense", null],
  ])("turns %j into %j", (raw, expected) => {
    expect(normaliseChange(raw)).toBe(expected);
  });
});
