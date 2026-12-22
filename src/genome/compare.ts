/** What a difference in pasted DNA does, worked out from the gene alone, before any database is asked. */

import type { Difference, Match, Reference, ReferenceGene } from "./align";
import { AMINO_ACIDS, code3 } from "./dna";
import { nameCodon, nameFrameshift, rereadCodon, rereadFrame } from "./effect";
import { describeLetter, nearestJunction, outsideBy } from "./model";
import { capital, count, number } from "./say";

export interface Effect {
  /** "p.His1686Tyr", where the change has a name at that level. */
  protein: string | null;
  words: string;
}

export function effectOf(reference: Reference, gene: ReferenceGene, difference: Difference): Effect {
  const { label, exon, codon } = describeLetter(gene, difference.position);
  if (!codon) return { protein: null, words: outside(gene, difference.position, label, exon) };

  const coding = reference.coding(gene);
  const at = (codon.number - 1) * 3 + codon.phase;
  if (coding.slice(at, at + difference.reference.length) !== difference.reference) {
    return { protein: null, words: "Crosses the edge of an exon" };
  }
  if (difference.reference.length === 1 && difference.observed.length === 1) {
    return swapped(coding, at, difference.observed);
  }
  return reframed(coding, at, difference);
}

function outside(gene: ReferenceGene, position: number, label: string, exon: number | null): string {
  if (exon !== null) {
    if (!gene.cds) return `In exon ${exon}, in a gene that makes no protein`;
    return label.startsWith("c.-") ? "Before the start of the protein" : "After the end of the protein";
  }
  const beyond = outsideBy(gene, position);
  if (beyond !== 0) return beyond < 0 ? "Before the start of the gene" : "After the end of the gene";
  const edge = nearestJunction(gene, position);
  if (!edge) return "Between exons";
  const away = Math.abs(edge.distance);
  if (away <= 2) return `Breaks the mark where the cell cuts, beside exon ${edge.exon}`;
  return `Between exons, ${number(away)} letters from exon ${edge.exon}`;
}

function swapped(coding: string, at: number, observed: string): Effect {
  const change = rereadCodon(coding, at, observed);
  if (!change) return { protein: null, words: "In the last, incomplete codon" };
  const place = change.number;
  const protein = nameCodon(change);
  if (change.from === change.to) return { protein, words: "Leaves the protein as it is" };
  if (place === 1) return { protein, words: "Takes away the start of the protein" };
  if (change.from === "*") return { protein, words: "Takes away the stop at the end of the protein" };
  if (change.to === "*") {
    return { protein, words: `Stops the protein at residue ${number(place)} of ${number(coding.length / 3 - 1)}` };
  }
  return { protein, words: `${capital(AMINO_ACIDS[change.from]!.name)} becomes ${AMINO_ACIDS[change.to]!.name}` };
}

function reframed(coding: string, at: number, { reference, observed }: Difference): Effect {
  const frame = rereadFrame(coding, at, reference, observed);
  if (!frame) return { protein: null, words: "Leaves the protein as it is" };
  const net = observed.length - reference.length;
  if (net % 3 !== 0) {
    const end = frame.untilStop === null ? "with no stop in sight" : `which then stops ${count(frame.untilStop, "residue")} later`;
    return { protein: nameFrameshift(frame), words: `Shifts the reading frame of the protein, ${end}` };
  }
  const length = frame.untilStop === null ? Infinity : frame.residue - 1 + frame.untilStop;
  if (length < frame.total + net / 3) {
    return { protein: `p.${code3(frame.from)}${frame.residue}Ter`, words: `Stops the protein at residue ${number(length + 1)} of ${number(frame.total)}` };
  }
  if (net < 0) return { protein: null, words: `Takes ${count(-net / 3, "amino acid")} out of the protein` };
  if (net > 0) return { protein: null, words: `Puts ${count(net / 3, "amino acid")} into the protein` };
  return { protein: null, words: "Swaps neighbouring letters together" };
}

/** The exons a set of matches touches, first and last, counted from 1. */
export function exonsOf(matches: readonly Match[]): { first: number; last: number } | null {
  const touched = matches.flatMap(({ gene, runs }) =>
    runs.flatMap((run) => {
      const [low, high] = [run.position, run.position + (run.length - 1) * gene.strand].sort((a, b) => a - b) as [number, number];
      return gene.exons.flatMap(([start, end], index) => (start <= high && end >= low ? [index + 1] : []));
    }),
  );
  return touched.length > 0 ? { first: Math.min(...touched), last: Math.max(...touched) } : null;
}

/** A made-up piece of cDNA: the reference of BRCA1 with two real, well-studied changes put in. */
export function sampleDna(reference: Reference): string {
  const letters = [...reference.coding(reference.gene("BRCA1")!)];
  letters[4837 - 1] = "G";
  letters[5056 - 1] = "T";
  return letters.slice(4800 - 1, 5110).join("");
}
