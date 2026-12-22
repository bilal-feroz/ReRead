/** Databases name the same variant differently. These lookups must find it all the same, and nothing else. */
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Call } from "@/agents/genome";
import { resolve } from "@/agents/resolve";
import { parseQuery } from "@/genome/query";
import { panelReviews } from "@/sources/clingen";
import { predict } from "@/sources/ensembl";

const call: Call = async (_source, _what, work) => work();

/** Answers are kept, so every question here needs a name of its own. */
let asked = 0;
const another = () => `NM_1.1:c.${(asked += 1)}A>G`;

/** Answers every request with the same thing, and keeps what was asked. */
function answering(body: unknown, status = 200): string[] {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(decodeURIComponent(String(url)));
    return new Response(JSON.stringify(body), { status });
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

describe("asking Ensembl", () => {
  it("leaves out the version of the transcript, which ClinVar may have before Ensembl", async () => {
    const consequence = (transcript_id: string, cadd_phred: number) => ({ transcript_id, cadd_phred, consequence_terms: ["missense_variant"] });
    const asked = answering([{ transcript_consequences: [consequence("NM_001167617.3", 1), consequence("NM_000249.4", 31)] }]);
    const answer = await predict("NM_000249.5:c.350C>T");
    expect(asked[0]).toContain("/NM_000249:c.350C>T?");
    expect(answer).toMatchObject({ transcript: "NM_000249.4", cadd: 31 });
  });

  it("keeps to the transcript in question when it is asked by place", async () => {
    const near = (transcript_id: string, mane_select?: string) => ({ transcript_id, mane_select, consequence_terms: ["upstream_gene_variant"] });
    const asked = answering([{ transcript_consequences: [near("NM_9.1", "ENST9.1"), near("NM_198253.2")] }]);
    expect(await predict("5:g.1295113G>A", undefined, "NM_198253.3")).toMatchObject({ transcript: "NM_198253.2", consequence: "upstream gene variant" });
    expect(asked[0]).toContain("/5:g.1295113G>A?");
  });

  it("puts letters it reads along a gene on the reverse strand back on the forward one", async () => {
    const allele = async (allele_string: string, strand?: number) => {
      answering([{ seq_region_name: "13", start: 5, end: 5, strand, allele_string, transcript_consequences: [{ transcript_id: "NM_1.1", consequence_terms: [] }] }]);
      return (await predict(another()))!.span!.alleles;
    };
    expect(await allele("T/C", -1)).toBe("A/G");
    expect(await allele("-/AG", -1)).toBe("-/CT");
    expect(await allele("T/C", 1)).toBe("T/C");
  });

  it("reads the changed codon from it, for genes whose letters nobody else could give", async () => {
    const codon = async (codons: string) => {
      answering([{ transcript_consequences: [{ transcript_id: "NM_1.1", consequence_terms: [], codons, protein_start: 175 }] }]);
      return (await predict(another()))!.codon;
    };
    expect(await codon("cGc/cAc")).toEqual({ number: 175, place: 1, before: "CGC", after: "CAC", from: "R", to: "H" });
    expect(await codon("Cga/Tga")).toMatchObject({ place: 0, from: "R", to: "*" });
    expect(await codon("cgc/")).toBeNull();
    expect(await codon("CGC/CGCA")).toBeNull();
  });

  it("tells a name that does not fit from one that cannot be placed", async () => {
    const message = async (error: string, name: string) => {
      vi.stubGlobal("fetch", async (url: URL) =>
        String(url).includes("ensembl") ? new Response(JSON.stringify({ error }), { status: 400 }) : new Response(JSON.stringify({ esearchresult: { idlist: [] } })),
      );
      const answer = await resolve(parseQuery(name), call);
      return answer.kind === "none" ? answer.message : answer.kind;
    };
    expect(await message("Reference allele extracted from NM_9:1-1 (C) does not match reference allele given by HGVS notation", "NM_999999.1:c.10G>T")).toContain(
      "does not match the reference genome",
    );
    expect(await message("Could not get a Transcript object for 'NM_999998'", "NM_999998.1:c.10G>T")).toBe(
      "ReRead could not find the place of NM_999998.1 c.10G>T. Check the name against the report.",
    );
    // A position that does not fit was most likely counted along the older genome.
    expect(await message("Reference allele extracted from 17:41215968-41215968 (A) does not match reference allele given by HGVS notation", "17-41215968-G-T")).toMatch(
      /does not match the reference genome.*Older reports often count on GRCh37/,
    );
  });
});

describe("asking ClinGen", () => {
  const review = (variationId: string | null, name: string) => ({
    uuid: name,
    variationId,
    hgvs: [name],
    guidelines: [{ outcome: { label: "Pathogenic" }, agents: [{ affiliation: "A VCEP", evidenceCodes: [] }] }],
  });

  it("keeps only the review of the variant it asked for, although ClinGen returns numbers that contain it", async () => {
    const asked = answering({ variantInterpretations: [review("12586", "a"), review("586", "b"), review("44586", "c")] });
    const found = await panelReviews({ variation: "586" });
    expect(asked[0]).toContain("variationId=586");
    expect(found.map((item) => item.url.split("/").pop())).toEqual(["b"]);
  });

  it("does the same with names", async () => {
    answering({ variantInterpretations: [review(null, "NM_1.1:c.10delinsAT"), review(null, "NM_1.1:c.10del")] });
    expect(await panelReviews({ hgvs: "NM_1.1:c.10del" })).toHaveLength(1);
  });
});
