/** From facts to the molecule: which letters stand where, and what colour they are fired in. */

import type { Neighbours } from "@/agents/facts";
import { CODONS } from "@/genome/dna";
import { positionAt, type Locus } from "@/genome/locus";
import { describeLetter, type GeneModel } from "@/genome/model";
import type { Band } from "@/genome/reading";
import type { Base } from "@/scene/bdna";
import type { Glaze, StagePair } from "@/scene/stage";

/** Glazes are a touch brighter than the flat colours, because the light takes some away. */
const GLAZE: Partial<Record<Band, string>> = {
  pathogenic: "#b5402a",
  benign: "#2f58c4",
  conflicting: "#3a3d40",
};

export interface Letter {
  /** The same for as long as it is the same physical letter. */
  id: string;
  base: Base;
  /** Place along the molecule, counted from the change. */
  at: number;
  /** Place among the reference letters, or null for a letter the reference does not have. */
  index: number | null;
  /** Which edit put this letter here or takes it away, or null for letters that stay as they are. */
  edit: number | null;
  /** The reference letter this one stands in for. */
  was: string | null;
  /** Edit that took letters out right next to this one. */
  beside: number | null;
  /** "c.5056", or null for a letter that only this copy has. */
  label: string | null;
  exon: number | null;
  /** Part of the protein-coding sequence. */
  coding: boolean;
}

export interface Codon {
  id: string;
  number: number;
  letters: readonly [string, string, string];
  codon: string;
  /** One-letter residue, "*" for stop. */
  residue: string;
  /** True when the reference reads something else here. */
  altered: boolean;
}

/** A place where letters are missing, between two that now touch. */
export interface Gap {
  id: string;
  edit: number;
  /** The letters that were there. */
  was: string;
  before: string;
  after: string;
}

export interface Stretch {
  letters: Letter[];
  codons: Codon[];
  gaps: Gap[];
  /** Middle of the change, in places along the molecule. */
  middle: number;
}

export interface Edit {
  at: number;
  reference: string;
  observed: string;
}

/** Reference letters with changes to be made in them. */
export interface Track {
  chr: string;
  model: GeneModel | null;
  letters: string;
  /** Genomic position of one of the letters. */
  position: (index: number) => number;
  /** In order, and never overlapping. */
  edits: readonly Edit[];
  /** The edit the molecule is centred on, or the letter, when there is no edit. */
  main: number;
  centre?: number;
}

const BASES = new Set(["A", "C", "G", "T"]);

/** Lays out the letters around a change, with or without the change in them. */
export function layOut(locus: Locus, withChange: boolean): Stretch {
  const { chr, model, letters, at, reference, observed } = locus;
  return layOutTrack(
    { chr, model, letters, position: (index) => positionAt(locus, index), edits: [{ at, reference, observed }], main: 0 },
    withChange,
  );
}

export function layOutTrack({ chr, model, letters, position, edits, main, centre = 0 }: Track, withChanges: boolean): Stretch {
  const placed: Letter[] = [];
  const gaps: Gap[] = [];
  let place = 0;
  let origin = edits[main] ? 0 : centre;
  /** Letters have been taken out after the last one placed. */
  let cut: { edit: number; was: string } | null = null;
  const put = (id: string, base: string, index: number | null, edit: number | null, was: string | null = null) => {
    if (BASES.has(base)) {
      const named = model && index !== null ? describeLetter(model, position(index)) : null;
      placed.push({
        id,
        base: base as Base,
        at: place,
        index,
        edit,
        was,
        beside: null,
        label: named?.label ?? null,
        exon: named?.exon ?? null,
        coding: named ? named.codon !== null : false,
      });
      const [before, after] = placed.slice(-2);
      if (cut && before && after) {
        before.beside = after.beside = cut.edit;
        gaps.push({ id: `cut:${after.id}`, edit: cut.edit, was: cut.was, before: before.id, after: after.id });
      }
      cut = null;
    }
    place += 1;
  };

  let next = 0;
  for (let index = 0; index <= letters.length; ) {
    const change = edits[next];
    if (change && change.at === index) {
      const { reference, observed } = change;
      if (next === main) origin = place;
      if (withChanges) {
        for (let j = 0; j < observed.length; j += 1) {
          // A swapped letter stands exactly where the old one stood.
          const same = j < reference.length;
          put(`new:${chr}:${position(index)}:${j}:${observed[j]}`, observed[j]!, same ? index + j : null, next, same ? reference[j]! : null);
        }
        const gone = reference.slice(observed.length);
        // Still open: nothing has been placed since the last cut, so the two are one seam.
        if (gone) cut = cut ? { edit: cut.edit, was: cut.was + gone } : { edit: next, was: gone };
      } else {
        for (let j = 0; j < reference.length; j += 1) put(`${chr}:${position(index + j)}`, reference[j]!, index + j, next);
      }
      index += reference.length;
      next += 1;
      continue;
    }
    if (index === letters.length) break;
    put(`${chr}:${position(index)}`, letters[index]!, index, null);
    index += 1;
  }
  for (const letter of placed) letter.at -= origin;

  // A letter that only this copy has is read as part of the exon it was put into.
  placed.forEach((letter, i) => {
    if (letter.index !== null) return;
    const before = placed[i - 1];
    const after = placed.slice(i).find((item) => item.index !== null);
    letter.coding = Boolean(before?.coding && (after?.coding ?? true));
    letter.exon = letter.coding ? (before?.exon ?? null) : null;
  });
  const shown = edits[main];
  // Where letters are missing, the middle is the seam between the two that now touch.
  const width = shown ? (withChanges ? shown.observed.length : shown.reference.length) : 1;
  return { letters: placed, codons: readCodons(model, letters, position, placed), gaps, middle: (width - 1) / 2 };
}

/** Reads the coding letters three at a time, in the frame the gene is read in. */
function readCodons(
  model: GeneModel | null,
  reference: string,
  position: (index: number) => number,
  placed: readonly Letter[],
): Codon[] {
  if (!model) return [];
  const coding = placed.filter((letter) => letter.coding);
  const first = coding.find((letter) => letter.index !== null);
  const start = first ? describeLetter(model, position(first.index!)).codon : null;
  if (!first || !start) return [];
  const skip = coding.indexOf(first) + ((3 - start.phase) % 3);
  let number = start.number + (start.phase === 0 ? 0 : 1);
  const usual = new Map<number, string>();
  for (let index = 0; index + 3 <= reference.length; index += 1) {
    const here = describeLetter(model, position(index)).codon;
    if (here?.phase === 0) usual.set(here.number, CODONS[reference.slice(index, index + 3)] ?? "X");
  }
  const codons: Codon[] = [];
  for (let i = skip; i + 3 <= coding.length; i += 3, number += 1) {
    const [a, b, c] = [coding[i]!, coding[i + 1]!, coding[i + 2]!];
    const codon = a.base + b.base + c.base;
    const residue = CODONS[codon] ?? "X";
    // Letters that are still read in step are held against their own codon, even when the count has shifted.
    const home = a.index === null ? null : describeLetter(model, position(a.index)).codon;
    const there = usual.get(home?.phase === 0 ? home.number : number);
    // A codon that an intron cuts in two is read, but cannot be shown as one group.
    if (c.at - a.at === 2) {
      codons.push({
        id: `${a.id}/${codon}`,
        number,
        letters: [a.id, b.id, c.id],
        codon,
        residue,
        altered: there !== undefined && there !== residue,
      });
    }
    if (residue === "*") break;
  }
  return codons;
}

const RANK: readonly Band[] = ["pathogenic", "conflicting", "benign"];

/** The most telling reading among the known changes at each letter. */
export function bandsByLetter(neighbours: Neighbours | null | undefined): Map<number, Band> {
  const bands = new Map<number, Band>();
  for (const item of neighbours?.items ?? []) {
    if (!RANK.includes(item.band)) continue;
    for (let index = item.first; index <= item.last; index += 1) {
      const known = bands.get(index);
      if (!known || RANK.indexOf(item.band) < RANK.indexOf(known)) bands.set(index, item.band);
    }
  }
  return bands;
}

function glazeFor(band: Band, amount: number): Pick<StagePair, "glaze" | "partnerGlaze"> {
  const color = GLAZE[band];
  if (!color) return {};
  const glaze: Glaze = { color, amount };
  // Labs that disagree: one letter of the pair is fired, its partner is not.
  return band === "conflicting" ? { glaze, partnerGlaze: { color, amount: 0 } } : { glaze };
}

/**
 * The pairs to put on stage. `bands` gives the reading of each edit; `nearby`
 * tints letters where other changes are known. Where letters are missing, the
 * two that now touch carry the colour, more lightly.
 */
export function paint(letters: readonly Letter[], bands: readonly Band[], nearby: Map<number, Band> | null): StagePair[] {
  return letters.map(({ id, base, at, index, edit, beside }) => {
    if (edit !== null) return { id, at, base, ...glazeFor(bands[edit] ?? "none", 1) };
    if (beside !== null) return { id, at, base, ...glazeFor(bands[beside] ?? "none", 0.7) };
    const known = index === null ? undefined : nearby?.get(index);
    return known ? { id, at, base, ...glazeFor(known, 0.62) } : { id, at, base };
  });
}
