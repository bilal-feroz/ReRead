"use client";

/** Shows what someone is typing on the molecule before they ask, using the bundled genome. */

import { useEffect, useState } from "react";

import { Reference, shiftToThreePrime, type ReferenceGene, type ReferenceIndex } from "@/genome/align";
import type { Locus } from "@/genome/locus";
import { positionOf } from "@/genome/model";
import type { Query } from "@/genome/query";

let loading: Promise<Reference> | null = null;

/** The bundled genes: 157 of them, fetched once and kept. */
export function loadReference(): Promise<Reference> {
  loading ??= (async () => {
    const [index, packed] = await Promise.all([
      fetch("/data/reference.json").then((response) => response.json() as Promise<ReferenceIndex>),
      fetch("/data/reference.bin").then((response) => response.arrayBuffer()),
    ]);
    return new Reference(index, new Uint8Array(packed));
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

export function useReference(wanted: boolean): Reference | null {
  const [reference, setReference] = useState<Reference | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    loadReference().then(
      (loaded) => current && setReference(loaded),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [wanted]);
  return reference;
}

/** The same reach as the server uses, so that nothing moves when its answer replaces the preview. */
const REACH = 66;

/** The stretch of genome a query points at, if it lies in a bundled gene. */
export function previewLocus(reference: Reference, query: Query): Locus | null {
  if (query.kind === "change") {
    const base = query.transcript?.split(".")[0];
    const gene =
      (query.gene ? reference.gene(query.gene) : null) ??
      reference.index.genes.find((item) => base && item.transcript.split(".")[0] === base) ??
      null;
    if (!gene) return null;
    const protein = /^p\.[A-Z][a-z]{2}(\d+)/.exec(query.change);
    if (protein) return stretch(reference, gene, positionOf(gene, String((Number(protein[1]) - 1) * 3 + 2)), 0, "", "");
    return changeIn(reference, gene, query.change);
  }
  if (query.kind === "gene") {
    const gene = reference.gene(query.symbol);
    return gene?.cds ? stretch(reference, gene, positionOf(gene, "2"), 0, "", "") : null;
  }
  if (query.kind === "position") {
    for (const gene of reference.index.genes) {
      if (gene.chr !== query.chr) continue;
      if (!gene.segments.some(([start, end]) => query.start >= start && query.start <= end)) continue;
      const snv = query.ref?.length === 1 && query.alt?.length === 1;
      const flip = (letter: string) => (gene.strand === 1 ? letter : ({ A: "T", T: "A", C: "G", G: "C" }[letter] ?? "N"));
      return stretch(reference, gene, query.start, snv ? 1 : 0, "", snv ? flip(query.alt!) : "");
    }
  }
  return null;
}

function changeIn(reference: Reference, gene: ReferenceGene, change: string): Locus | null {
  const parts = /^[cn]\.([*-]?\d+(?:[+-]\d+)?)(?:_([*-]?\d+(?:[+-]\d+)?))?(.*)$/.exec(change);
  if (!parts) return null;
  const first = positionOf(gene, parts[1]!);
  const last = parts[2] ? positionOf(gene, parts[2]) : first;
  if (first === null || last === null) return null;
  const length = Math.abs(last - first) + 1;
  if (length > 24) return null;
  const what = parts[3]!;
  const swap = /^([ACGT])>([ACGT])$/.exec(what);
  if (swap) return stretch(reference, gene, first, 1, swap[1]!, swap[2]!);
  if (what === "del") return stretch(reference, gene, first, length, "", "");
  if (what === "dup") {
    const copied = reference.between(gene, first, last);
    return copied ? stretch(reference, gene, last + gene.strand, 0, "", copied) : null;
  }
  const inserted = /^(delins|ins)([ACGT]+)$/.exec(what);
  if (inserted) {
    return inserted[1] === "ins"
      ? stretch(reference, gene, last, 0, "", inserted[2]!)
      : stretch(reference, gene, first, length, "", inserted[2]!);
  }
  return null;
}

/** Letters around a position, with a change of `length` letters that starts there. */
function stretch(
  reference: Reference,
  gene: ReferenceGene,
  position: number | null,
  length: number,
  expected: string,
  observed: string,
): Locus | null {
  if (position === null) return null;
  for (let reach = REACH; reach >= 14; reach -= 4) {
    const start = position - reach * gene.strand;
    const letters = reference.between(gene, start, position + (reach + length) * gene.strand);
    if (!letters) continue;
    const gone = letters.slice(reach, reach + length);
    // A letter that is not the one in the genome means a typing slip: show the place, not the change.
    if (expected && gone !== expected) return { chr: gene.chr, strand: gene.strand, start, letters, at: reach, reference: "", observed: "", model: gene };
    const placed = gone.length > 0 && observed.length > 0 ? { at: reach, reference: gone, observed } : shiftToThreePrime(letters, reach, gone, observed);
    return { chr: gene.chr, strand: gene.strand, start, letters, ...placed, model: gene };
  }
  return null;
}
