/** What a change does to the protein, worked out from the letters. */

import { CODONS, code3, translate } from "./dna";

export interface FrameChange {
  /** Number of the first residue that is different. */
  residue: number;
  from: string;
  to: string;
  /** Residues made after that one before the new stop, or null if no stop comes. */
  untilStop: number | null;
  /** Residues of the usual protein that are still made as they should be, and its full length. */
  kept: number;
  total: number;
  /** The coding letters around the change, starting on a codon, before and after. */
  before: string;
  after: string;
  /** Number of the first codon in those letters. */
  firstCodon: number;
  /** Where the change starts inside those letters, and how many it takes out and puts in. */
  at: number;
  removed: number;
  added: number;
  /**
   * The residues that are lost and those that stand in their place, when the
   * rest of the protein is read as usual. Missing when all that follows is different.
   */
  swap?: { lost: string; gained: string };
}

/**
 * Reads the coding sequence again with a change in it and finds where the
 * protein starts to differ and where it now stops.
 */
export function rereadFrame(coding: string, at: number, reference: string, observed: string): FrameChange | null {
  if (at < 0 || coding.slice(at, at + reference.length) !== reference) return null;
  const changed = coding.slice(0, at) + observed + coding.slice(at + reference.length);
  const usual = translate(coding);
  const altered = translate(changed);
  const inStep = (observed.length - reference.length) % 3 === 0;
  let index = 0;
  while (index < usual.length && usual[index] === altered[index]) index += 1;
  if (index >= usual.length) {
    if (!inStep) return null;
    // Other letters, same amino acids.
    index = Math.floor(at / 3);
  }
  let tail = 0;
  while (tail < Math.min(usual.length, altered.length) - index && usual.at(-1 - tail) === altered.at(-1 - tail)) tail += 1;
  const stop = altered.indexOf("*", index);
  const total = usual.endsWith("*") ? usual.length - 1 : usual.length;
  const firstCodon = Math.max(0, Math.floor(at / 3) - 3);
  const from = firstCodon * 3;
  const length = 54;
  return {
    residue: index + 1,
    from: usual[index]!,
    to: altered[index] ?? "*",
    untilStop: stop < 0 ? null : stop - index,
    kept: index,
    total,
    before: coding.slice(from, from + length),
    after: changed.slice(from, from + length + observed.length - reference.length),
    firstCodon: firstCodon + 1,
    at: at - from,
    removed: reference.length,
    added: observed.length,
    ...(inStep && { swap: { lost: usual.slice(index, usual.length - tail), gained: altered.slice(index, altered.length - tail) } }),
  };
}

/** "p.Lys381GlufsTer3", as current nomenclature writes it. */
export function nameFrameshift(frame: FrameChange): string {
  if (frame.to === "*") return `p.${code3(frame.from)}${frame.residue}Ter`;
  const end = frame.untilStop === null ? "?" : String(frame.untilStop + 1);
  return `p.${code3(frame.from)}${frame.residue}${code3(frame.to)}fsTer${end}`;
}

export interface CodonChange {
  /** Codon number, and which of its letters changed (0, 1 or 2). */
  number: number;
  place: number;
  before: string;
  after: string;
  from: string;
  to: string;
}

/** "p.His1686Tyr". Null when the change takes away the final stop, which has no short name. */
export function nameCodon({ number, from, to }: CodonChange): string | null {
  if (from === to) return `p.${code3(from)}${number}=`;
  if (number === 1) return "p.Met1?";
  return from === "*" ? null : `p.${code3(from)}${number}${code3(to)}`;
}

/** The codon a single-letter change falls in, before and after. */
export function rereadCodon(coding: string, at: number, observed: string): CodonChange | null {
  const start = Math.floor(at / 3) * 3;
  const before = coding.slice(start, start + 3);
  if (before.length < 3 || observed.length !== 1) return null;
  const place = at - start;
  const after = before.slice(0, place) + observed + before.slice(place + 1);
  return { number: start / 3 + 1, place, before, after, from: CODONS[before] ?? "X", to: CODONS[after] ?? "X" };
}
