/** Reads a real ClinVar record: HBB c.380T>G (haemoglobin Dhonburi), version 32 of 7 December 2026. */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { periodsOf, readingOn } from "@/genome/history";
import { parseRecord, shortLab } from "@/sources/clinvar";

const record = parseRecord(readFileSync(path.resolve(import.meta.dirname, "fixtures/VCV000015483.32.xml"), "utf8"))!;

describe("a ClinVar record", () => {
  it("knows which variant it is about", () => {
    expect(record).toMatchObject({
      id: "15483",
      accession: "VCV000015483",
      version: 32,
      gene: "HBB",
      strand: -1,
      transcript: "NM_000518.5",
      coding: "c.380T>G",
      protein: "p.Val127Gly",
      rsid: "rs33925391",
      place: { chr: "11", position: 5225662, ref: "A", alt: "C" },
    });
  });

  it("reads today's reading, its review and its past", () => {
    expect(record).toMatchObject({ band: "uncertain", stars: 3, evaluated: "2026-04-30", created: "2018-03-26" });
    expect(record.past).toEqual([
      { description: "Pathogenic", until: "2019-02-17" },
      { description: "Pathogenic/Likely pathogenic", until: "2026-05-07" },
    ]);
    expect(readingOn(periodsOf(record), "2023-01-05")?.band).toBe("pathogenic");
  });

  it("reads every filing, and which of them count", () => {
    expect(record.submissions).toHaveLength(10);
    const panel = record.submissions.find((item) => item.stars === 3)!;
    expect(panel).toMatchObject({ id: "SCV007592673", lab: "Hemoglobinopathy expert panel", counted: true, band: "uncertain" });
    expect(panel.comment).toContain("c.380T>G");
    expect(record.submissions.filter((item) => item.counted)).toHaveLength(1);
  });

  it("writes a deletion the way the record's title does", () => {
    // As in the record of CFTR F508del, whose title still names an older version of the transcript.
    const spelling = (version: number, change: string) =>
      `<HGVS><NucleotideExpression sequenceAccessionVersion="NM_000492.${version}" change="${change}"${version === 4 ? ' MANESelect="true"' : ""}/></HGVS>`;
    const f508del = parseRecord(
      `<ClinVarResult-Set><VariationArchive VariationID="7105" VariationName="NM_000492.3(CFTR):c.1521_1523del (p.Phe508del)" Accession="VCV000007105" Version="217">
        <ClassifiedRecord><SimpleAllele><HGVSlist>${spelling(3, "c.1521_1523del")}${spelling(4, "c.1520_1522delTCT")}${spelling(4, "c.1521_1523del")}</HGVSlist></SimpleAllele></ClassifiedRecord>
      </VariationArchive></ClinVarResult-Set>`,
    )!;
    expect(f508del).toMatchObject({ transcript: "NM_000492.4", coding: "c.1521_1523del" });
  });

  it("keeps to the transcript in the title when none is marked as the main one", () => {
    // As in the record of MLH1 c.350C>T, which lists a newer version of the transcript than its title.
    const spelling = (transcript: string, change: string, protein: string) =>
      `<HGVS><NucleotideExpression sequenceAccessionVersion="${transcript}" change="${change}"/><ProteinExpression change="${protein}"/></HGVS>`;
    const mlh1 = parseRecord(
      `<ClinVarResult-Set><VariationArchive VariationID="17094" VariationName="NM_000249.4(MLH1):c.350C&gt;T (p.Thr117Met)" Accession="VCV000017094" Version="60">
        <ClassifiedRecord><SimpleAllele><HGVSlist>${spelling("NM_001167617.3", "c.56C&gt;T", "p.Thr19Met")}${spelling("NM_000249.5", "c.350C&gt;T", "p.Thr117Met")}</HGVSlist></SimpleAllele></ClassifiedRecord>
      </VariationArchive></ClinVarResult-Set>`,
    )!;
    expect(mlh1).toMatchObject({ transcript: "NM_000249.4", coding: "c.350C>T", protein: "p.Thr117Met" });
  });

  it("keeps what is said about tumours apart from what is said about people", () => {
    // As in the record of ERBB2 c.2264T>C, which no lab has read as an inherited change.
    const erbb2 = parseRecord(
      `<ClinVarResult-Set><VariationArchive VariationID="376035" VariationName="NM_004448.4(ERBB2):c.2264T&gt;C (p.Leu755Ser)" Accession="VCV000376035" Version="3">
        <ClassifiedRecord><Classifications><OncogenicityClassification><ReviewStatus>criteria provided, single submitter</ReviewStatus><Description>Oncogenic</Description></OncogenicityClassification></Classifications></ClassifiedRecord>
      </VariationArchive></ClinVarResult-Set>`,
    )!;
    expect(erbb2).toMatchObject({ description: "", band: "none", stars: 0, tumour: "Oncogenic", submissions: [] });
    expect(record.tumour).toBeNull();
  });

  it("returns nothing for an empty answer", () => {
    expect(parseRecord("<ClinVarResult-Set></ClinVarResult-Set>")).toBeNull();
  });
});

describe("names of labs", () => {
  it.each([
    ["ARUP Laboratories, Molecular Genetics and Genomics, ARUP Laboratories", "ARUP Laboratories"],
    ["ClinGen TP53 Variant Curation Expert Panel, ClinGen", "TP53 expert panel"],
    ["Ambry Genetics", "Ambry Genetics"],
  ])("%s", (full, short) => expect(shortLab(full)).toBe(short));
});

describe("the day a version came out", () => {
  const version = (stamp: string, newest: string | null) =>
    parseRecord(
      `<ClinVarResult-Set><VariationArchive VariationID="3690" VariationName="a variant" Version="4" DateLastUpdated="${stamp}" DateCreated="2016-05-21"${newest ? ` MostRecentSubmission="${newest}"` : ""}><ClassifiedRecord/></VariationArchive></ClinVarResult-Set>`,
    )!.updated;

  it("is the day of its newest filing when ClinVar has dated the version anew", () => {
    // Version 4 of VCV000003690, LDLR c.681C>G.
    expect(version("2022-03-17", "2019-08-14")).toBe("2019-08-14");
    expect(version("2021-07-22", "2020-06-22")).toBe("2020-06-22");
  });

  it("is ClinVar's own date for every version since", () => {
    expect(version("2022-04-12", "2022-03-12")).toBe("2022-04-12");
    expect(record.updated).toBe("2026-12-07");
  });

  it("is ClinVar's own date when nothing else is known", () => {
    expect(version("2022-03-17", null)).toBe("2022-03-17");
  });
});
