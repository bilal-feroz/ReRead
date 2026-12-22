/** Ensembl: gene models, reference letters, and predictions of what a change does. */

import type { GeneModel } from "@/genome/model";

import { ask, askJson, SourceError } from "./http";

const API = "https://rest.ensembl.org";
const JSON_ONLY = "content-type=application/json";

interface RawTranscript {
  id: string;
  version: number;
  strand: 1 | -1;
  seq_region_name: string;
  Exon?: { start: number; end: number }[];
  Translation?: { start: number; end: number };
  MANE?: { type: string; refseq_match: string }[];
}

/** The MANE Select transcript of a gene, the one Ensembl and RefSeq agree on. */
export async function geneModel(
  gene: string,
  signal?: AbortSignal,
): Promise<(GeneModel & { ensembl: string }) | null> {
  const answer = await askJson<{ Transcript?: RawTranscript[] }>({
    source: "Ensembl",
    url: `${API}/lookup/symbol/homo_sapiens/${encodeURIComponent(gene)}?expand=1;mane=1;${JSON_ONLY}`,
    keep: 86_400,
    signal,
  });
  const select = answer.Transcript?.find((t) => t.MANE?.some((m) => m.type === "MANE_Select"));
  if (!select?.Exon) return null;
  return {
    gene,
    ensembl: `${select.id}.${select.version}`,
    transcript: select.MANE!.find((m) => m.type === "MANE_Select")!.refseq_match,
    chr: select.seq_region_name,
    strand: select.strand,
    exons: [...select.Exon]
      .sort((a, b) => (a.start - b.start) * select.strand)
      .map((exon) => [exon.start, exon.end] as const),
    cds: select.Translation ? [select.Translation.start, select.Translation.end] : null,
  };
}

/** Reference letters between two positions (both included), read along the given strand. */
export async function letters(
  chr: string,
  start: number,
  end: number,
  strand: 1 | -1,
  signal?: AbortSignal,
): Promise<string> {
  const text = await ask({
    source: "Ensembl",
    url: `${API}/sequence/region/human/${chr}:${start}..${end}:${strand}?content-type=text/plain`,
    keep: 86_400,
    signal,
  });
  const found = text.trim().toUpperCase();
  if (found.length !== end - start + 1 || /[^ACGTN]/.test(found)) throw new SourceError("Ensembl", "unreadable");
  return found;
}

/** The coding sequence of a transcript, start codon to stop codon. */
export async function codingSequence(ensembl: string, signal?: AbortSignal): Promise<string> {
  const text = await ask({
    source: "Ensembl",
    url: `${API}/sequence/id/${ensembl.split(".")[0]}?type=cds;content-type=text/plain`,
    keep: 86_400,
    signal,
  });
  return text.trim().toUpperCase();
}

export interface Predictions {
  transcript: string;
  gene: string | null;
  /** Coding and protein names as Ensembl writes them. */
  coding: string | null;
  protein: string | null;
  /** Where the change is, on the forward strand. */
  span: { chr: string; start: number; stop: number; alleles: string } | null;
  consequence: string | null;
  /** Codon before and after, the changed letter in capitals as Ensembl marks it. */
  codons: { before: string; after: string } | null;
  residue: { before: string; after: string; number: number } | null;
  alphaMissense: { score: number; call: string } | null;
  sift: { score: number; call: string } | null;
  polyphen: { score: number; call: string } | null;
  cadd: number | null;
  /** Largest change SpliceAI expects in any splice site nearby, 0 to 1. */
  splice: { score: number; effect: "acceptor gain" | "acceptor loss" | "donor gain" | "donor loss"; distance: number } | null;
}

interface RawPrediction {
  seq_region_name?: string;
  start?: number;
  end?: number;
  allele_string?: string;
  transcript_consequences?: RawConsequence[];
}

interface RawConsequence {
  transcript_id?: string;
  gene_symbol?: string;
  hgvsc?: string;
  hgvsp?: string;
  mane_select?: string;
  canonical?: number;
  consequence_terms?: string[];
  codons?: string;
  amino_acids?: string;
  protein_start?: number;
  alphamissense?: { am_class: string; am_pathogenicity: number };
  sift_score?: number;
  sift_prediction?: string;
  polyphen_score?: number;
  polyphen_prediction?: string;
  cadd_phred?: number;
  spliceai?: Record<string, number | string>;
}

/** Asks the Variant Effect Predictor about one change, given in HGVS on a RefSeq transcript. */
export async function predict(hgvs: string, signal?: AbortSignal): Promise<Predictions | null> {
  const options = "refseq=1;mane=1;canonical=1;hgvs=1;AlphaMissense=1;CADD=1;SpliceAI=1";
  const answer = await askJson<RawPrediction[]>({
    source: "Ensembl",
    url: `${API}/vep/human/hgvs/${encodeURIComponent(hgvs)}?${JSON_ONLY};${options}`,
    timeout: 20_000,
    keep: 86_400,
    signal,
  });
  const all = answer[0]?.transcript_consequences ?? [];
  const wanted = hgvs.split(":")[0]!;
  const chosen =
    all.find((c) => c.transcript_id === wanted) ??
    all.find((c) => c.mane_select && c.transcript_id?.startsWith("NM_")) ??
    all.find((c) => c.canonical) ??
    all[0];
  if (!chosen) return null;
  const where = answer[0]!;
  const [before, after] = (chosen.codons ?? "").split("/");
  const [from, to] = (chosen.amino_acids ?? "").split("/");
  return {
    transcript: chosen.transcript_id ?? wanted,
    gene: chosen.gene_symbol ?? null,
    coding: chosen.hgvsc?.split(":")[1] ?? null,
    protein: chosen.hgvsp ? decodeURIComponent(chosen.hgvsp.split(":")[1] ?? "") || null : null,
    span:
      where.seq_region_name && where.start && where.allele_string
        ? {
            chr: where.seq_region_name,
            start: Math.min(where.start, where.end ?? where.start),
            stop: Math.max(where.start, where.end ?? where.start),
            alleles: where.allele_string,
          }
        : null,
    consequence: chosen.consequence_terms?.[0]?.replace(/_/g, " ") ?? null,
    codons: before && after ? { before, after } : null,
    residue: from && to && chosen.protein_start ? { before: from, after: to, number: chosen.protein_start } : null,
    alphaMissense: chosen.alphamissense
      ? { score: chosen.alphamissense.am_pathogenicity, call: chosen.alphamissense.am_class.replace(/_/g, " ") }
      : null,
    sift:
      chosen.sift_score !== undefined
        ? { score: chosen.sift_score, call: (chosen.sift_prediction ?? "").replace(/_/g, " ") }
        : null,
    polyphen:
      chosen.polyphen_score !== undefined
        ? { score: chosen.polyphen_score, call: (chosen.polyphen_prediction ?? "").replace(/_/g, " ") }
        : null,
    cadd: chosen.cadd_phred ?? null,
    splice: spliceFrom(chosen.spliceai),
  };
}

function spliceFrom(raw: Record<string, number | string> | undefined): Predictions["splice"] {
  if (!raw) return null;
  const effects = [
    ["AG", "acceptor gain"],
    ["AL", "acceptor loss"],
    ["DG", "donor gain"],
    ["DL", "donor loss"],
  ] as const;
  let best: Predictions["splice"] = null;
  for (const [key, effect] of effects) {
    const score = Number(raw[`DS_${key}`] ?? 0);
    if (!best || score > best.score) best = { score, effect, distance: Number(raw[`DP_${key}`] ?? 0) };
  }
  return best;
}
