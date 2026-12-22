/**
 * From the name of a change to its place in the genome, and to one spelling.
 * The same missing letter can be written in several ways, and a database only
 * finds it under its own, so every change is put the way VCF files have it:
 * on the forward strand, as far left as it goes, with the letter before it.
 */

import { reverseComplement } from "./dna";
import { positionOf, type GeneModel } from "./model";

export interface Change {
  position: number;
  ref: string;
  alt: string;
}

export interface Place extends Change {
  chr: string;
}

/** Gives the letters of the forward strand from one position to another, both included. */
export type Letters = (low: number, high: number) => Promise<string>;

const NAME =
  /^c\.([*-]?\d+(?:[+-]\d+)?)(?:_([*-]?\d+(?:[+-]\d+)?))?(?:([ACGT])>([ACGT])|(delins|del|dup|ins|inv)([ACGT]*))$/;

/** How far left a change is moved through a repeat, and the longest one that is placed by its name. */
const REACH = 60;
const LONGEST = 200;

/**
 * Where a coding name falls in the genome. Null when the gene has no such
 * letter, when the letter it starts from is not the one found there, or when
 * the name is of a kind that does not spell the change out.
 */
export async function placeOf(model: GeneModel, change: string, letters: Letters): Promise<Place | null> {
  const parts = NAME.exec(change);
  if (!parts) return null;
  const [, first, last = first, from, to, kind, added = ""] = parts;
  const [one, other] = [positionOf(model, first!), positionOf(model, last!)];
  if (one === null || other === null) return null;
  const [low, high] = one < other ? [one, other] : [other, one];
  if (high - low > LONGEST) return null;
  const forward = (text: string) => (model.strand === 1 ? text : reverseComplement(text));

  // A swap needs no letters but its own, and those are often at hand.
  const start = from ? low : Math.max(1, low - REACH);
  const around = await letters(start, high);
  const there = around.slice(low - start);
  const put = (position: number, ref: string, alt: string): Place | null => {
    const written = spell({ position, ref, alt }, around, start);
    return written && { chr: model.chr, ...written };
  };
  if (from) return there === forward(from) ? put(low, there, forward(to!)) : null;
  if (kind === "del") return put(low, there, "");
  if (kind === "dup") return put(low, "", there);
  if (kind === "inv") return put(low, there, reverseComplement(there));
  if (!added) return null;
  if (kind === "delins") return put(low, there, forward(added));
  return high - low === 1 ? put(high, "", forward(added)) : null;
}

/** Writes a change the VCF way, given how others wrote it and the letters before it. */
export async function placeAt(chr: string, change: Change, letters: Letters): Promise<Place | null> {
  if (change.ref.length === 1 && change.alt.length === 1) return { chr, ...change };
  const start = Math.max(1, change.position - REACH);
  const written = spell(change, await letters(start, change.position), start);
  return written && { chr, ...written };
}

/** `letters` run from `start` at least to the letter before the change. */
function spell({ position, ref, alt }: Change, letters: string, start: number): Change | null {
  if (ref === alt) return null;
  for (;;) {
    if (!ref || !alt) {
      const before = letters[position - 1 - start];
      if (!before) return null;
      [position, ref, alt] = [position - 1, before + ref, before + alt];
    }
    const stuck = position === start && (ref.length === 1 || alt.length === 1);
    if (stuck || ref.at(-1) !== alt.at(-1)) break;
    [ref, alt] = [ref.slice(0, -1), alt.slice(0, -1)];
  }
  while (ref.length > 1 && alt.length > 1 && ref[0] === alt[0]) {
    [position, ref, alt] = [position + 1, ref.slice(1), alt.slice(1)];
  }
  return { position, ref, alt };
}

/**
 * Whether two spellings on the forward strand mean the same change. ClinVar
 * gives a change inside a repeat with the whole repeat around it, so it is
 * enough that one, put into the letters of the other, has the same result.
 */
export function sameChange(a: Change, b: Change): boolean {
  const [x, y] = [bare(a), bare(b)];
  return (x.position === y.position && x.ref === y.ref && x.alt === y.alt) || gives(a, y) || gives(b, x);
}

function gives(whole: Change, part: Change): boolean {
  const at = part.position - whole.position;
  if (at < 0 || at + part.ref.length > whole.ref.length || !whole.ref.startsWith(part.ref, at)) return false;
  return whole.ref.slice(0, at) + part.alt + whole.ref.slice(at + part.ref.length) === whole.alt;
}

/** Without the letters both sides share at either end. */
function bare({ position, ref, alt }: Change): Change {
  let from = 0;
  while (from < ref.length && from < alt.length && ref[from] === alt[from]) from += 1;
  let end = 0;
  while (end < ref.length - from && end < alt.length - from && ref.at(-1 - end) === alt.at(-1 - end)) end += 1;
  return { position: position + from, ref: ref.slice(from, ref.length - end), alt: alt.slice(from, alt.length - end) };
}

/** The name of a change counted along its chromosome, which Ensembl can read. */
export function genomicName(chr: string, change: Change): string {
  const { position, ref, alt } = bare(change);
  const last = position + ref.length - 1;
  const span = ref.length > 1 ? `${position}_${last}` : `${position}`;
  if (!ref) return `${chr}:g.${position - 1}_${position}ins${alt}`;
  if (!alt) return `${chr}:g.${span}del`;
  return ref.length === 1 && alt.length === 1 ? `${chr}:g.${position}${ref}>${alt}` : `${chr}:g.${span}delins${alt}`;
}
