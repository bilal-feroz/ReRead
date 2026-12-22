/** The stretch of DNA around a change, read the way its gene is read. */

import { shiftToThreePrime } from "./align";
import { reverseComplement } from "./dna";
import type { GeneModel } from "./model";

export interface Locus {
  chr: string;
  strand: 1 | -1;
  /** Genomic position of the first letter below. */
  start: number;
  /** Reference letters, in the direction the gene is read. */
  letters: string;
  /** Where the change starts in those letters, and what it is, read the same way. */
  at: number;
  reference: string;
  observed: string;
  model: GeneModel | null;
}

/** Changes longer than this are described, not drawn letter by letter. */
export const LONGEST_DRAWN = 24;

/**
 * Turns a change written the VCF way (forward strand, with an anchoring letter)
 * into a place among letters written the way the gene is read.
 */
export function placeChange(
  letters: string,
  start: number,
  strand: 1 | -1,
  place: { position: number; ref: string; alt: string },
): { at: number; reference: string; observed: string } | null {
  let { position, ref, alt } = place;
  while (ref.length > 0 && alt.length > 0 && ref[0] === alt[0]) {
    ref = ref.slice(1);
    alt = alt.slice(1);
    position += 1;
  }
  while (ref.length > 0 && alt.length > 0 && ref[ref.length - 1] === alt[alt.length - 1]) {
    ref = ref.slice(0, -1);
    alt = alt.slice(0, -1);
  }
  let at: number;
  if (strand === 1) at = position - start;
  else at = ref.length > 0 ? start - (position + ref.length - 1) : start - position + 1;
  const reference = strand === 1 ? ref : reverseComplement(ref);
  const observed = strand === 1 ? alt : reverseComplement(alt);
  if (at < 0 || at + reference.length > letters.length) return null;
  // The letters must agree with the genome, or everything after this would be wrong.
  if (letters.slice(at, at + reference.length) !== reference) return null;
  return shiftToThreePrime(letters, at, reference, observed);
}

/** Genomic position of a letter in the locus. */
export function positionAt(locus: { start: number; strand: 1 | -1 }, index: number): number {
  return locus.start + index * locus.strand;
}

/** Index in the locus of a genomic position; may fall outside it. */
export function indexOf(locus: { start: number; strand: 1 | -1 }, position: number): number {
  return (position - locus.start) * locus.strand;
}

/** The letters with the change in them. */
export function withChange(locus: Locus): string {
  return locus.letters.slice(0, locus.at) + locus.observed + locus.letters.slice(locus.at + locus.reference.length);
}
