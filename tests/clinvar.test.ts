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
