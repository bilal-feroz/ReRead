/** Ensembl: gene models, reference letters, and predictions of what a change does. */

import { CODONS, reverseComplement } from "@/genome/dna";
import type { CodonChange } from "@/genome/effect";
import type { KnownModel } from "@/genome/model";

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
export async function geneModel(gene: string, signal?: AbortSignal): Promise<KnownModel | null> {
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
  /** When one letter of a codon changes. */
  codon: CodonChange | null;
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
  /** The strand the letters below are written on: that of the transcript in the question. */
  strand?: 1 | -1;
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
  /** "cGc/cAc", with the changed letter in capitals. */
  codons?: string;
  protein_start?: number;
  alphamissense?: { am_class: string; am_pathogenicity: number };
  sift_score?: number;
  sift_prediction?: string;
  polyphen_score?: number;
  polyphen_prediction?: string;
  cadd_phred?: number;
  spliceai?: Record<string, number | string>;
}

/**
 * Asks the Variant Effect Predictor about one change, given in HGVS, usually on
 * a RefSeq transcript. The version of the transcript is left out: ClinVar moves
 * on to a new one before Ensembl does, and Ensembl turns down a version it does
 * not hold. For a change named by its place, `on` is the transcript of interest.
 */
export async function predict(hgvs: string, signal?: AbortSignal, on?: string): Promise<Predictions | null> {
  const name = hgvs.replace(/^([NX][MR]_\d+)\.\d+:/, "$1:");
  const options = "refseq=1;mane=1;canonical=1;hgvs=1;AlphaMissense=1;CADD=1;SpliceAI=1";
  const answer = await askJson<RawPrediction[]>({
    source: "Ensembl",
    url: `${API}/vep/human/hgvs/${encodeURIComponent(name)}?${JSON_ONLY};${options}`,
    // It reads several large tables for this, and often takes half a minute.
    timeout: 35_000,
    retries: 3,
    keep: 86_400,
    signal,
  });
  const all = answer[0]?.transcript_consequences ?? [];
  const wanted = (on ?? name).split(/[.:]/)[0]!;
  const chosen =
    all.find((c) => c.transcript_id?.split(".")[0] === wanted) ??
    all.find((c) => c.mane_select && c.transcript_id?.startsWith("NM_")) ??
    all.find((c) => c.canonical) ??
    all[0];
  if (!chosen) return null;
  const where = answer[0]!;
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
            alleles: where.strand === -1 ? forward(where.allele_string) : where.allele_string,
          }
        : null,
    consequence: chosen.consequence_terms?.[0]?.replace(/_/g, " ") ?? null,
    codon: codonFrom(chosen),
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

function codonFrom({ codons, protein_start: number }: RawConsequence): CodonChange | null {
  const parts = /^([acgt]*)([ACGT])[acgt]*\/[acgt]*[ACGT][acgt]*$/.exec(codons ?? "");
  const [before, after] = (codons ?? "").toUpperCase().split("/");
  if (!parts || !number || before?.length !== 3 || after?.length !== 3) return null;
  return { number, place: parts[1]!.length, before, after, from: CODONS[before]!, to: CODONS[after]! };
}

/** Turns "T/C" or "-/AG" over to the other strand. */
function forward(alleles: string): string {
  return alleles
    .split("/")
    .map((letters) => (letters === "-" ? letters : reverseComplement(letters)))
    .join("/");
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
