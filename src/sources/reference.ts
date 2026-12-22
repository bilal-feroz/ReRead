/**
 * Gene models and reference letters. Genes in the bundle answer at once from
 * disk; every other gene is looked up at Ensembl.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import genes from "@/data/genes.json";
import { Reference, type ReferenceIndex } from "@/genome/align";
import type { GeneModel } from "@/genome/model";

import { geneModel } from "./ensembl";

export type KnownModel = GeneModel & { ensembl: string };

const BY_SYMBOL = new Map((genes as unknown as KnownModel[]).map((gene) => [gene.gene, gene]));
const BY_TRANSCRIPT = new Map([...BY_SYMBOL.values()].map((gene) => [gene.transcript.split(".")[0]!, gene]));

let bundle: Promise<Reference | null> | null = null;

function bundled(): Promise<Reference | null> {
  bundle ??= (async () => {
    try {
      const folder = path.join(process.cwd(), "public", "data");
      const [index, packed] = await Promise.all([
        readFile(path.join(folder, "reference.json"), "utf8"),
        readFile(path.join(folder, "reference.bin")),
      ]);
      return new Reference(JSON.parse(index) as ReferenceIndex, new Uint8Array(packed));
    } catch {
      return null;
    }
  })();
  return bundle;
}

export function bundledModel(gene: string | null, transcript?: string | null): KnownModel | null {
  return (gene && BY_SYMBOL.get(gene)) || (transcript && BY_TRANSCRIPT.get(transcript.split(".")[0]!)) || null;
}

export async function modelOf(gene: string, signal?: AbortSignal): Promise<KnownModel | null> {
  return bundledModel(gene) ?? (await geneModel(gene, signal));
}

/** Letters in reading order from one genomic position to another, if the bundle has them. */
export async function bundledLetters(place: { gene: string | null; strand: 1 | -1; first: number; last: number }): Promise<string | null> {
  const reference = await bundled();
  const known = place.gene ? reference?.gene(place.gene) : null;
  return known && known.strand === place.strand ? reference!.between(known, place.first, place.last) : null;
}

/** The protein's message from start to stop, if the bundle has the gene. */
export async function bundledCoding(model: KnownModel): Promise<string | null> {
  const reference = await bundled();
  const known = reference?.gene(model.gene);
  return known ? reference!.coding(known) : null;
}
