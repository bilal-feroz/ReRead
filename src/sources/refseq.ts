/** RefSeq, at NCBI: the reference genome itself, and where the exons of each gene lie in it. */

import type { KnownModel } from "@/genome/model";

import { ask, askJson, SourceError } from "./http";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const DATASETS = "https://api.ncbi.nlm.nih.gov/datasets/v2";
const FASTA = "rettype=fasta&retmode=text&tool=reread";

/** The version of each chromosome's record that holds GRCh38. */
const GRCH38: Readonly<Record<string, string>> = Object.fromEntries(
  [11, 12, 12, 12, 10, 12, 14, 11, 12, 11, 10, 12, 11, 9, 10, 10, 11, 10, 10, 11, 9, 11, 11, 10]
    .map((version, index) => [index < 22 ? `${index + 1}` : index === 22 ? "X" : "Y", `NC_${`${index + 1}`.padStart(6, "0")}.${version}`])
    .concat([["MT", "NC_012920.1"]]),
);

/** A page that shows a stretch of the genome. */
export function lettersUrl(chr: string, low: number, high: number): string {
  return `https://www.ncbi.nlm.nih.gov/nuccore/${GRCH38[chr]}?report=fasta&from=${low}&to=${high}`;
}

/** Reference letters between two positions (both included), read along the given strand. */
export async function letters(chr: string, low: number, high: number, strand: 1 | -1, signal?: AbortSignal): Promise<string> {
  const accession = GRCH38[chr];
  if (!accession) throw new SourceError("RefSeq", "refused");
  const found = sequenceIn(
    await ask({
      source: "RefSeq",
      url: `${EUTILS}/efetch.fcgi?db=nuccore&id=${accession}&seq_start=${low}&seq_stop=${high}&strand=${strand === 1 ? 1 : 2}&${FASTA}`,
      keep: 86_400,
      signal,
    }),
  );
  if (found.length !== high - low + 1) throw new SourceError("RefSeq", "unreadable");
  return found;
}

/** The coding sequence of a transcript, start codon to stop codon. */
export async function codingSequence(transcript: string, signal?: AbortSignal): Promise<string> {
  const found = await ask({
    source: "RefSeq",
    url: `${EUTILS}/efetch.fcgi?db=nuccore&id=${transcript}&rettype=fasta_cds_na&retmode=text&tool=reread`,
    keep: 86_400,
    signal,
  });
  return sequenceIn(found);
}

function sequenceIn(fasta: string): string {
  const [title = "", ...lines] = fasta.trim().split("\n");
  const found = lines.join("").replace(/\s/g, "").toUpperCase();
  if (!title.startsWith(">") || !found || /[^ACGTN]/.test(found)) throw new SourceError("RefSeq", "unreadable");
  return found;
}

interface RawRange {
  begin: string;
  end: string;
  orientation?: "plus" | "minus";
}

interface RawTranscript {
  accession_version: string;
  select_category?: string;
  ensembl_transcript?: string;
  cds?: { range?: RawRange[] };
  genomic_locations?: { genomic_accession_version: string; genomic_range: RawRange; exons?: (RawRange & { order: number })[] }[];
}

interface RawGene {
  symbol: string;
  description?: string;
  transcripts?: RawTranscript[];
}

/** The gene that has this name today or, if none has, the only one that ever had it: HTT was once a name for SLC6A4 too. */
function called(gene: string, products: readonly RawGene[]): RawGene | undefined {
  return products.find((product) => product.symbol === gene) ?? (products.length === 1 ? products[0] : undefined);
}

/**
 * A gene on its MANE Select transcript, the one Ensembl and RefSeq agree on.
 * While RefSeq is ahead with a new version of it, only its own mark is there.
 */
export async function geneModel(gene: string, signal?: AbortSignal): Promise<KnownModel | null> {
  const answer = await askJson<{ reports?: { product?: RawGene }[] }>({
    source: "RefSeq",
    url: `${DATASETS}/gene/symbol/${encodeURIComponent(gene)}/taxon/9606/product_report`,
    keep: 86_400,
    signal,
  });
  const product = called(gene, (answer.reports ?? []).flatMap((report) => report.product ?? []));
  const marked = (mark: string) => product?.transcripts?.find((transcript) => transcript.select_category === mark);
  const select = marked("MANE_SELECT") ?? marked("REFSEQ_SELECT");
  const chromosomes = new Map(Object.entries(GRCH38).map(([chr, accession]) => [accession, chr]));
  const here = select?.genomic_locations?.find((location) => chromosomes.has(location.genomic_accession_version));
  if (!product || !select || !here?.exons?.length) return null;

  const strand = here.genomic_range.orientation === "minus" ? -1 : 1;
  const exons = [...here.exons].sort((a, b) => a.order - b.order).map((exon) => [Number(exon.begin), Number(exon.end)] as const);
  /** From a letter of the transcript, counted from 1, to its place in the genome. */
  const placed = (letter: number): number => {
    let left = letter - 1;
    for (const [start, end] of exons) {
      if (left <= end - start) return strand === 1 ? start + left : end - left;
      left -= end - start + 1;
    }
    throw new SourceError("RefSeq", "unreadable");
  };
  const coding = select.cds?.range?.[0];
  const ends = coding ? [placed(Number(coding.begin)), placed(Number(coding.end))].sort((a, b) => a - b) : null;
  return {
    gene: product.symbol,
    name: product.description,
    ensembl: select.ensembl_transcript ?? "",
    transcript: select.accession_version,
    chr: chromosomes.get(here.genomic_accession_version)!,
    strand,
    exons,
    cds: ends && [ends[0]!, ends[1]!],
  };
}
