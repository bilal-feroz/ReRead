/**
 * Builds the pocket reference that pasted DNA is matched against.
 *
 *   npm run data:reference
 *
 * For each gene below it takes the MANE Select transcript, the one transcript
 * per gene that Ensembl and RefSeq agree on, and stores its exons with a margin
 * either side, two bits per letter. The result is small enough to send to the
 * browser, so matching happens there and pasted DNA is never uploaded.
 *
 * Source: Ensembl REST (GRCh38).
 */

import { mkdirSync, writeFileSync } from "node:fs";

/** Letters kept either side of each exon: enough for splice sites and sequencing reads. */
const MARGIN = 60;
const API = "https://rest.ensembl.org";

/** Genes on the ACMG secondary-findings list: labs are advised to report these whatever the test was for. */
const SECONDARY_FINDINGS = `
APC BMPR1A BRCA1 BRCA2 MAX MEN1 MLH1 MSH2 MSH6 MUTYH NF2 PALB2 PMS2 PTEN RB1 RET SDHAF2 SDHB SDHC SDHD
SMAD4 STK11 TMEM127 TP53 TSC1 TSC2 VHL WT1
ACTA2 ACTC1 APOB BAG3 CALM1 CALM2 CALM3 CASQ2 COL3A1 DES DSC2 DSG2 DSP FBN1 FLNC KCNH2 KCNQ1 LDLR LMNA
MYBPC3 MYH11 MYH7 MYL2 MYL3 PCSK9 PKP2 PLN PRKAG2 RBM20 RYR2 SCN5A SMAD3 TGFBR1 TGFBR2 TMEM43 TNNC1 TNNI3
TNNT2 TPM1 TRDN TTN
ABCD1 BTD CYP27A1 GAA GLA OTC
ACVRL1 ATP7B CACNA1S ENG HFE HNF1A RPE65 RYR1 TTR`;

/** Other genes that carrier screens, cancer panels and rare-disease tests report on most. */
const OFTEN_TESTED = `
HBB CFTR GJB2 F2 F5 F8 F9 G6PD DMD PAH SERPINA1 HEXA MEFV ACADM GALT ASPA FMR1 MECP2 APOE MTHFR
ATM CHEK2 CDH1 RAD51C RAD51D BARD1 BRIP1 NF1 CDKN2A CDK4 EPCAM POLE POLD1 HOXB13 BAP1 FH FLCN SDHA NBN
SCN1A SCN2A KCNQ2 CDKL5 STXBP1 SLC2A1 PTPN11 SOS1 RAF1 KRAS BRAF CTNNA1
PKD1 PKD2 PKHD1 COL1A1 COL1A2 COL2A1 COL4A5 COL5A1 USH2A ABCA4 RHO MYO7A SLC26A4 GCK HNF4A HNF1B
TYR IDUA NPC1 SMPD1 ALDOB BCKDHA`;

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const GENES = [...new Set([...words(SECONDARY_FINDINGS), ...words(OFTEN_TESTED)])];

interface Transcript {
  id: string;
  version: number;
  strand: 1 | -1;
  seq_region_name: string;
  Exon: { start: number; end: number }[];
  Translation?: { start: number; end: number };
  MANE?: { type: string; refseq_match: string }[];
}

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(API + path, {
      ...init,
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "reread-data/1.0" },
      signal: AbortSignal.timeout(20_000),
    }).catch((error: unknown) => (attempt < 4 ? null : Promise.reject(error)));
    if (response?.ok) return (await response.json()) as T;
    if (attempt >= 4 || (response && response.status < 429)) {
      throw new Error(`${path}: ${response?.status ?? "no answer"}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
  }
}

async function inParallel<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]!);
      }
    }),
  );
  return results;
}

async function transcriptOf(gene: string) {
  const found = await ask<{ description?: string; Transcript: Transcript[] }>(
    `/lookup/symbol/homo_sapiens/${gene}?expand=1;mane=1`,
  );
  const select = found.Transcript.find((t) => t.MANE?.some((m) => m.type === "MANE_Select"));
  if (!select) throw new Error(`${gene} has no MANE Select transcript`);
  const refseq = select.MANE!.find((m) => m.type === "MANE_Select")!.refseq_match;
  const exons = [...select.Exon]
    .sort((a, b) => (a.start - b.start) * select.strand)
    .map((exon) => [exon.start, exon.end] as [number, number]);
  return {
    gene,
    name: (found.description ?? "").replace(/\s*\[Source:.*$/, ""),
    transcript: refseq,
    ensembl: `${select.id}.${select.version}`,
    chr: select.seq_region_name,
    strand: select.strand,
    exons,
    cds: select.Translation ? ([select.Translation.start, select.Translation.end] as [number, number]) : null,
  };
}

/** Exons with their margins, merged where they touch, in reading order. */
function segmentsOf(exons: readonly [number, number][], strand: 1 | -1): [number, number][] {
  const ascending = [...exons].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of ascending) {
    const last = merged[merged.length - 1];
    if (last && start - MARGIN <= last[1] + 1) last[1] = end + MARGIN;
    else merged.push([start - MARGIN, end + MARGIN]);
  }
  return strand === 1 ? merged : merged.reverse();
}

const started = Date.now();
const genes = await inParallel(GENES, 8, transcriptOf);

const regions = genes.flatMap((gene) =>
  segmentsOf(gene.exons, gene.strand).map(([start, end]) => ({ gene: gene.gene, start, end, strand: gene.strand, chr: gene.chr })),
);
const batches = Array.from({ length: Math.ceil(regions.length / 50) }, (_, i) => regions.slice(i * 50, i * 50 + 50));
const answers = await inParallel(batches, 6, async (batch) => {
  const query = batch.map((r) => `${r.chr}:${r.start}..${r.end}:${r.strand}`);
  const found = await ask<{ query: string; seq: string }[]>("/sequence/region/human", {
    method: "POST",
    body: JSON.stringify({ regions: query }),
  });
  const byQuery = new Map(found.map((answer) => [answer.query, answer.seq]));
  return batch.map((region, i) => {
    const letters = byQuery.get(query[i]!)?.toUpperCase();
    if (!letters || letters.length !== region.end - region.start + 1 || /[^ACGT]/.test(letters)) {
      throw new Error(`Bad sequence for ${region.gene} ${query[i]}`);
    }
    return letters;
  });
});
const sequences = answers.flat();

const total = sequences.reduce((sum, letters) => sum + letters.length, 0);
const packed = new Uint8Array(Math.ceil(total / 4));
let cursor = 0;
const segments = new Map<string, [number, number, number][]>();
regions.forEach((region, i) => {
  const list = segments.get(region.gene) ?? [];
  list.push([region.start, region.end, cursor]);
  segments.set(region.gene, list);
  for (const letter of sequences[i]!) {
    packed[cursor >> 2]! |= "ACGT".indexOf(letter) << ((cursor & 3) * 2);
    cursor += 1;
  }
});

mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/reference.bin", packed);
writeFileSync(
  "public/data/reference.json",
  JSON.stringify({
    built: new Date().toISOString().slice(0, 10),
    assembly: "GRCh38",
    source: "Ensembl REST, MANE Select transcripts",
    letters: total,
    genes: genes.map((gene) => ({ ...gene, segments: segments.get(gene.gene) })),
  }),
);
// The server only needs to know where exons are, not their letters.
writeFileSync("src/data/genes.json", `${JSON.stringify(genes)}\n`);
console.log(
  `${genes.length} genes, ${regions.length} segments, ${total.toLocaleString("en-US")} letters, ${(packed.length / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
