/** A change too long to spell out letter by letter: how far it reaches, and which exons it touches. */

import type { GeneModel } from "./model";
import { capital, count, onChromosome } from "./say";

export interface Extent {
  chr: string;
  start: number;
  stop: number;
  /** Many large changes are measured with probes, so only a shortest or a longest size is known. */
  bound: "exact" | "least" | "most";
  kind: "lost" | "copied" | "other";
  model: GeneModel | null;
}

export function kindOf(type: string): Extent["kind"] {
  if (/loss|deletion/i.test(type)) return "lost";
  return /gain|duplication/i.test(type) ? "copied" : "other";
}

/** First and last exon it touches, counted from 1 in reading order. Null when it touches none. */
export function exonsIn({ model, start, stop }: Extent): [number, number] | null {
  if (!model) return null;
  const touched = model.exons.flatMap(([from, to], index) => (from <= stop && to >= start ? [index + 1] : []));
  return touched.length > 0 ? [touched[0]!, touched.at(-1)!] : null;
}

/** "12,642 letters", with "at least" or "at most" when that is all anyone knows. */
export function sizeOf({ start, stop, bound }: Extent): string {
  const letters = count(stop - start + 1, "letter");
  return bound === "exact" ? letters : `at ${bound} ${letters}`;
}

export function describeExtent(extent: Extent): string {
  const size = sizeOf(extent);
  const what =
    extent.kind === "lost"
      ? `${capital(size)} are missing`
      : extent.kind === "copied"
        ? `${capital(size)} are there an extra time`
        : `The change covers ${size}`;
  return `${what}, ${whereIs(extent)}. That is too many to draw one by one.`;
}

function whereIs(extent: Extent): string {
  const { model, start, stop } = extent;
  if (!model) return onChromosome(extent.chr);
  const touched = exonsIn(extent);
  const total = model.exons.length;
  if (!touched) {
    const ends = model.exons.flat();
    return start > Math.min(...ends) && stop < Math.max(...ends) ? `between the exons of ${model.gene}` : `next to ${model.gene}`;
  }
  const [first, last] = touched;
  if (first === 1 && last === total) return `reaching across all ${count(total, "exon")} of ${model.gene}`;
  if (first !== last) return `reaching from exon ${first} to exon ${last} of ${total} in ${model.gene}`;
  const [from, to] = model.exons[first - 1]!;
  return `${start >= from && stop <= to ? "inside" : "reaching across"} exon ${first} of ${total} in ${model.gene}`;
}
