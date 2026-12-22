/** The genes that ship with the app: their exons and reference letters, read from disk. */

import { readFile } from "node:fs/promises";
import path from "node:path";

import genes from "@/data/genes.json";
import { Reference, type ReferenceIndex } from "@/genome/align";
import { reverseComplement } from "@/genome/dna";
import type { KnownModel } from "@/genome/model";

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

export interface Stretch {
  chr: string;
  /** The direction in which the letters are read. */
  strand: 1 | -1;
}

/** Letters from one position to a higher one, both included, in reading order. Null if no bundled gene has them all. */
export async function bundledLetters({ chr, strand }: Stretch, low: number, high: number): Promise<string | null> {
  const reference = await bundled();
  for (const gene of reference?.index.genes ?? []) {
    const read = gene.chr === chr ? reference!.between(gene, low, high) : null;
    if (read) return gene.strand === strand ? read : reverseComplement(read);
  }
  return null;
}

/** The protein's message from start to stop, if the bundle has the gene. */
export async function bundledCoding(model: KnownModel): Promise<string | null> {
  const reference = await bundled();
  const known = reference?.gene(model.gene);
  return known ? reference!.coding(known) : null;
}
