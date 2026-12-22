/** Genes and letters from NCBI, and what happens when NCBI does not answer. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { geneNamed, lettersOf, type Call } from "@/agents/genome";
import { positionOf } from "@/genome/model";
import { codingSequence, geneModel, letters } from "@/sources/refseq";

afterEach(() => vi.unstubAllGlobals());

function answering(answer: (url: URL) => Response): URL[] {
  const asked: URL[] = [];
  vi.stubGlobal("fetch", async (url: URL | string) => {
    asked.push(new URL(url));
    return answer(new URL(url));
  });
  return asked;
}
const json = (body: unknown) => new Response(JSON.stringify(body));

/** Three exons of 100 letters each, on the reverse strand of chromosome 4. The protein's message runs from letter 51 to 260. */
const transcript = (accession: string, category?: string) => ({
  accession_version: accession,
  select_category: category,
  ensembl_transcript: "ENST00000000001.1",
  cds: { range: [{ begin: "51", end: "260" }] },
  genomic_locations: [
    { genomic_accession_version: "NG_000001.1", genomic_range: { begin: "1", end: "900" }, exons: [] },
    {
      genomic_accession_version: "NC_000004.12",
      genomic_range: { begin: "1001", end: "1900", orientation: "minus" },
      exons: [
        { begin: "1001", end: "1100", order: 3 },
        { begin: "1801", end: "1900", order: 1 },
        { begin: "1401", end: "1500", order: 2 },
      ],
    },
  ],
});
const report = (symbol: string, ...transcripts: unknown[]) => ({ product: { symbol, description: `${symbol} in full`, transcripts } });

describe("a gene from RefSeq", () => {
  it("is laid out exon by exon in reading order", async () => {
    answering(() => json({ reports: [report("GENE4", transcript("NM_1.1"), transcript("NM_2.3", "MANE_SELECT"))] }));
    const gene = (await geneModel("GENE4"))!;
    expect(gene).toMatchObject({ gene: "GENE4", name: "GENE4 in full", transcript: "NM_2.3", chr: "4", strand: -1 });
    expect(gene.exons).toEqual([[1801, 1900], [1401, 1500], [1001, 1100]]);
    expect(gene.cds).toEqual([1041, 1850]);
    expect(positionOf(gene, "1")).toBe(1850);
    expect(positionOf(gene, "51")).toBe(1500);
    expect(positionOf(gene, "210")).toBe(1041);
  });

  it("is the one that has the name today, not another that once had it", async () => {
    const reports = [report("SLC6A4", transcript("NM_1.1", "MANE_SELECT")), report("HTT", transcript("NM_2.1", "MANE_SELECT"))];
    answering(() => json({ reports }));
    expect((await geneModel("HTT"))!.transcript).toBe("NM_2.1");
    // An old name that two genes had could be either, so it is not guessed.
    expect(await geneModel("OLD")).toBeNull();
    answering(() => json({ reports: [report("GBA1", transcript("NM_3.1", "MANE_SELECT"))] }));
    expect((await geneModel("GBA"))!.gene).toBe("GBA1");
  });

  it("keeps to RefSeq's own choice while a new version waits for the shared mark", async () => {
    answering(() => json({ reports: [report("A", transcript("NM_1.1", "MANE_PLUS_CLINICAL"), transcript("NM_2.6", "REFSEQ_SELECT"))] }));
    expect((await geneModel("A"))!.transcript).toBe("NM_2.6");
  });

  it("is nothing when nobody knows it", async () => {
    answering(() => json({}));
    expect(await geneModel("NOTAGENE")).toBeNull();
  });
});

describe("letters from RefSeq", () => {
  it("are asked for on the right strand of the right chromosome", async () => {
    const asked = answering(() => new Response(">NC_000023.11:c12-3\nACGTA\nCGTAC\n"));
    expect(await letters("X", 3, 12, -1)).toBe("ACGTACGTAC");
    expect(Object.fromEntries(asked[0]!.searchParams)).toMatchObject({ id: "NC_000023.11", seq_start: "3", seq_stop: "12", strand: "2" });
  });

  it("are refused when there are too few of them, or when it is not DNA", async () => {
    answering(() => new Response(">NC_000023.11:3-12\nACGT\n"));
    await expect(letters("X", 3, 12, 1)).rejects.toThrow("RefSeq");
    answering(() => new Response("Error: temporarily unavailable"));
    await expect(codingSequence("NM_1.1")).rejects.toThrow("RefSeq");
  });
});

describe("when NCBI does not deliver", () => {
  const sources: string[] = [];
  const call: Call = async (source, _what, work) => {
    sources.push(source);
    return work();
  };

  it("Ensembl is asked for the letters instead", async () => {
    sources.length = 0;
    answering((url) => (url.host.includes("ncbi") ? new Response("no", { status: 404 }) : new Response("ACGTACGTAC\n")));
    expect(await lettersOf({ chr: "4", strand: 1 }, 3, 12, call)).toBe("ACGTACGTAC");
    expect(sources).toEqual(["RefSeq", "Ensembl"]);
  });

  it("nobody is asked about a gene that ships with the app", async () => {
    sources.length = 0;
    const asked = answering(() => json({}));
    expect((await geneNamed("BRCA1", call))!.transcript).toBe("NM_007294.4");
    expect([...sources, ...asked]).toEqual([]);
  });
});
