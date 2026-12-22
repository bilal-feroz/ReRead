/**
 * Letters and exons of the reference genome, from whoever has them: the
 * bundled genes answer at once, NCBI knows all the others, and Ensembl stands
 * in when NCBI does not deliver.
 */

import type { KnownModel } from "@/genome/model";
import type { Letters } from "@/genome/place";
import { chromosome, number } from "@/genome/say";
import * as ensembl from "@/sources/ensembl";
import type { SourceName } from "@/sources/http";
import { bundledCoding, bundledLetters, bundledModel, type Stretch } from "@/sources/reference";
import * as refseq from "@/sources/refseq";

/** Reports each request to a source while it runs. */
export type Call = <T>(source: SourceName, what: string, work: () => Promise<T>, url?: string | null) => Promise<T>;

interface Way<T> {
  work: () => Promise<T>;
  url?: string;
}

async function either<T>(what: string, ncbi: Way<T>, spare: Way<T>, call: Call, signal?: AbortSignal): Promise<T> {
  try {
    return await call("RefSeq", what, ncbi.work, ncbi.url);
  } catch (error) {
    if (signal?.aborted) throw error;
    return call("Ensembl", what, spare.work, spare.url);
  }
}

/** The gene's exons on the transcript everyone has agreed on. Null for a gene that has none, or that nobody knows. */
export async function geneNamed(gene: string, call: Call, signal?: AbortSignal): Promise<KnownModel | null> {
  return (
    bundledModel(gene) ??
    either(
      `exons of ${gene}`,
      { work: () => refseq.geneModel(gene, signal), url: `https://www.ncbi.nlm.nih.gov/gene/?term=${encodeURIComponent(`${gene}[sym] AND human[orgn]`)}` },
      { work: () => ensembl.geneModel(gene, signal), url: `https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${encodeURIComponent(gene)}` },
      call,
      signal,
    )
  );
}

/** Letters from one position to a higher one, both included, in reading order. */
export async function lettersOf(stretch: Stretch, low: number, high: number, call: Call, signal?: AbortSignal): Promise<string> {
  const { chr, strand } = stretch;
  return (
    (await bundledLetters(stretch, low, high)) ??
    either(
      `${number(high - low + 1)} letters of ${chromosome(chr)}`,
      { work: () => refseq.letters(chr, low, high, strand, signal), url: refseq.lettersUrl(chr, low, high) },
      { work: () => ensembl.letters(chr, low, high, strand, signal), url: `https://www.ensembl.org/Homo_sapiens/Location/View?r=${chr}:${low}-${high}` },
      call,
      signal,
    )
  );
}

/** Letters of the forward strand, for placing a change. */
export function forwardLetters(chr: string, call: Call, signal?: AbortSignal): Letters {
  return (low, high) => lettersOf({ chr, strand: 1 }, low, high, call, signal);
}

/** The protein's message, from start to stop. Null if nobody could give it. */
export async function messageOf(model: KnownModel, call: Call, signal?: AbortSignal): Promise<string | null> {
  if (!model.cds) return null;
  return (
    (await bundledCoding(model)) ??
    either(
      `coding letters of ${model.gene}`,
      { work: () => refseq.codingSequence(model.transcript, signal), url: `https://www.ncbi.nlm.nih.gov/nuccore/${model.transcript}` },
      { work: () => ensembl.codingSequence(model.ensembl, signal) },
      call,
      signal,
    ).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return null;
    })
  );
}
