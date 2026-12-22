/**
 * Finds where a pasted stretch of DNA belongs and how it differs from the
 * reference. Runs in the browser, so the DNA itself is never sent anywhere.
 *
 * Short exact matches vote for a place, then a banded local alignment with
 * affine gaps settles the letters. Every gene is offered in two forms: as it
 * stands in the genome, and as the message cells make from it, with the introns
 * cut out. DNA copied from a message (cDNA) only fits the second one whole.
 */

import { AMBIGUOUS, reverseComplement } from "./dna";
import { describeLetter, type GeneModel } from "./model";

export interface ReferenceGene extends GeneModel {
  name: string;
  ensembl: string;
  /** Genomic start, end, and where the letters begin in the packed file; in reading order. */
  segments: readonly (readonly [number, number, number])[];
}

export interface ReferenceIndex {
  built: string;
  assembly: string;
  source: string;
  letters: number;
  genes: readonly ReferenceGene[];
}

/** Letters that are neighbours in the genome. */
export interface Run {
  /** Where the run starts among the letters it is part of. */
  at: number;
  /** Genomic position of its first letter. */
  position: number;
  length: number;
}

/** A sequence that DNA can be laid against, in the direction its gene is read. */
interface Target {
  gene: ReferenceGene;
  kind: "genome" | "message";
  /** Letters as numbers 0 to 3. */
  codes: Uint8Array;
  runs: readonly Run[];
}

export class Reference {
  readonly codes: Uint8Array;
  private readonly messages = new Map<ReferenceGene, Target | null>();

  constructor(
    readonly index: ReferenceIndex,
    packed: Uint8Array,
  ) {
    this.codes = new Uint8Array(index.letters);
    for (let i = 0; i < index.letters; i += 1) this.codes[i] = (packed[i >> 2]! >> ((i & 3) * 2)) & 3;
  }

  gene(symbol: string): ReferenceGene | null {
    return this.index.genes.find((gene) => gene.gene === symbol) ?? null;
  }

  letters(offset: number, length: number): string {
    let text = "";
    for (let i = offset; i < offset + length; i += 1) text += "ACGT"[this.codes[i]!];
    return text;
  }

  /** The letters between two genomic positions in reading order, if they lie in one segment. */
  between(gene: ReferenceGene, first: number, last: number): string | null {
    const [low, high] = first <= last ? [first, last] : [last, first];
    for (const [start, end, offset] of gene.segments) {
      if (low < start || high > end) continue;
      return this.letters(offset + (gene.strand === 1 ? low - start : end - high), high - low + 1);
    }
    return null;
  }

  /** The message: the exons joined into one sequence. Null when a part of it is not bundled. */
  message(gene: ReferenceGene): Target | null {
    const known = this.messages.get(gene);
    if (known !== undefined) return known;
    const runs: Run[] = [];
    let length = 0;
    for (const [start, end] of gene.exons) {
      runs.push({ at: length, position: gene.strand === 1 ? start : end, length: end - start + 1 });
      length += end - start + 1;
    }
    const codes = new Uint8Array(length);
    const whole = gene.exons.every(([start, end], index) => {
      const segment = gene.segments.find(([from, to]) => start >= from && end <= to);
      if (!segment) return false;
      const offset = segment[2] + (gene.strand === 1 ? start - segment[0] : segment[1] - end);
      codes.set(this.codes.subarray(offset, offset + end - start + 1), runs[index]!.at);
      return true;
    });
    const message = whole ? { gene, kind: "message" as const, codes, runs } : null;
    this.messages.set(gene, message);
    return message;
  }

  /** The whole coding sequence, exon after exon, from the start codon to the stop. */
  coding(gene: ReferenceGene): string {
    if (!gene.cds) return "";
    let text = "";
    for (const [start, end] of gene.exons) {
      const from = Math.max(start, gene.cds[0]);
      const to = Math.min(end, gene.cds[1]);
      if (from <= to) text += this.between(gene, from, to) ?? "";
    }
    return text;
  }
}

/** One difference from the reference, on the strand the gene is read from. */
export interface Difference {
  /** Where the difference starts in the matched reference letters. */
  at: number;
  reference: string;
  observed: string;
  /** HGVS coding name, e.g. "c.5056C>T". */
  change: string;
  /** Genomic position of the first changed letter. */
  position: number;
  /** True when the read shows both letters, as it does for someone with one copy of each. */
  mixed: boolean;
}

export interface Match {
  gene: ReferenceGene;
  /** What the DNA was laid against: the genome, or the message without introns, as in cDNA. */
  kind: "genome" | "message";
  /** Whether the DNA was pasted on the gene's strand or the other one. */
  flipped: boolean;
  /** Part of the pasted DNA that this match accounts for, in pasted letters. */
  from: number;
  to: number;
  /** Reference letters covered, in reading order, and where they are in the genome. */
  reference: string;
  runs: readonly Run[];
  /** Both rows of the alignment, with "-" where one has nothing. */
  rows: { reference: string; observed: string };
  identity: number;
  differences: Difference[];
}

const BAND = 56;
const MATCH = 2;
const MISMATCH = -3;
const OPEN = -6;
const EXTEND = -1;

const CODE: Readonly<Record<string, number>> = { A: 0, C: 1, G: 2, T: 3 };

/** A place where short pieces of the DNA line up. */
interface Seat {
  target: Target;
  flipped: boolean;
  /** Reference index minus query index. */
  diagonal: number;
  votes: number;
}

/** Every short piece of the DNA that also stands somewhere in the reference. */
interface Hits {
  word: number;
  targets: Target[];
  target: number[];
  diagonal: number[];
  /** Where the piece starts, counted along the strand it was found on. */
  at: number[];
  flipped: boolean[];
}

/** Goes through the reference once and notes every short piece it shares with the DNA. */
function findHits(reference: Reference, forward: string, backward: string): Hits {
  const word = forward.length < 80 ? 9 : 12;
  const mask = 4 ** word - 1;
  const seen = new Uint8Array(4 ** word >> 3);
  const words = new Map<number, number[]>();
  [forward, backward].forEach((letters, strand) => {
    let rolling = 0;
    let run = 0;
    for (let i = 0; i < letters.length; i += 1) {
      const code = CODE[letters[i]!];
      if (code === undefined) {
        run = 0;
        continue;
      }
      rolling = ((rolling << 2) | code) & mask;
      run += 1;
      if (run < word) continue;
      const at = i - word + 1 + strand * forward.length;
      const list = words.get(rolling);
      seen[rolling >> 3]! |= 1 << (rolling & 7);
      if (!list) words.set(rolling, [at]);
      else if (list.length < 16) list.push(at);
    }
  });

  const hits: Hits = { word, targets: [], target: [], diagonal: [], at: [], flipped: [] };
  const note = (target: number, index: number, at: number) => {
    const flipped = at >= forward.length;
    const own = flipped ? at - forward.length : at;
    hits.target.push(target);
    hits.diagonal.push(index - own);
    hits.at.push(own);
    hits.flipped.push(flipped);
  };
  for (const gene of reference.index.genes) {
    let message = -1;
    for (const [start, end, offset] of gene.segments) {
      const codes = reference.codes.subarray(offset, offset + end - start + 1);
      const first = gene.strand === 1 ? start : end;
      let genome = -1;
      let rolling = 0;
      for (let i = 0; i < codes.length; i += 1) {
        rolling = ((rolling << 2) | codes[i]!) & mask;
        if (i < word - 1 || !(seen[rolling >> 3]! & (1 << (rolling & 7)))) continue;
        const index = i - word + 1;
        if (genome < 0) {
          genome = hits.targets.length;
          hits.targets.push({ gene, kind: "genome", codes, runs: [{ at: 0, position: first, length: codes.length }] });
        }
        const inMessage = gene.exons.length > 1 ? messageIndex(reference, gene, first + index * gene.strand, word) : null;
        if (inMessage !== null && message < 0) {
          message = hits.targets.length;
          hits.targets.push(reference.message(gene)!);
        }
        for (const at of words.get(rolling)!) {
          note(genome, index, at);
          if (inMessage !== null) note(message, inMessage, at);
        }
      }
    }
  }
  return hits;
}

/** Where a short piece of the genome stands in the message, if all of it is in one exon. */
function messageIndex(reference: Reference, gene: ReferenceGene, position: number, length: number): number | null {
  const last = position + (length - 1) * gene.strand;
  const [low, high] = gene.strand === 1 ? [position, last] : [last, position];
  const exon = gene.exons.findIndex(([start, end]) => low >= start && high <= end);
  if (exon < 0) return null;
  const run = reference.message(gene)?.runs[exon];
  return run ? run.at + Math.abs(position - run.position) : null;
}

/** The likeliest places for one piece of the DNA. */
function seats(hits: Hits, from: number, to: number, total: number): Seat[] {
  const votes = new Map<number, number>();
  const WIDE = 2 ** 21;
  for (let i = 0; i < hits.at.length; i += 1) {
    const flipped = hits.flipped[i]!;
    const at = flipped ? total - hits.at[i]! - hits.word : hits.at[i]!;
    if (at < from || at + hits.word > to) continue;
    const bucket = Math.floor(hits.diagonal[i]! / 16) + WIDE / 2;
    const key = (hits.target[i]! * 2 + (flipped ? 1 : 0)) * WIDE + bucket;
    votes.set(key, (votes.get(key) ?? 0) + 1);
  }
  const found = [...votes].map(([key, count]) => ({
    key,
    // An insertion or deletion splits the votes between neighbouring places.
    votes: count + (votes.get(key - 1) ?? 0) + (votes.get(key + 1) ?? 0),
    genome: hits.targets[Math.floor(key / WIDE / 2)]!.kind === "genome" ? 1 : 0,
  }));
  found.sort((a, b) => b.votes - a.votes || b.genome - a.genome || a.key - b.key);
  const chosen: typeof found = [];
  for (const seat of found) {
    if (seat.votes < 2 || chosen.length === 4) break;
    if (!chosen.some((other) => Math.abs(other.key - seat.key) <= 2)) chosen.push(seat);
  }
  return chosen.map(({ key, votes: count }) => {
    const strand = Math.floor(key / WIDE);
    return {
      target: hits.targets[strand >> 1]!,
      flipped: (strand & 1) === 1,
      diagonal: ((key % WIDE) - WIDE / 2) * 16 + 8,
      votes: count,
    };
  });
}

interface Alignment {
  score: number;
  queryFrom: number;
  queryTo: number;
  referenceFrom: number;
  rows: { reference: string; observed: string };
}

function scoreOf(query: string, code: number): number {
  const letter = "ACGT"[code]!;
  if (query === letter) return MATCH;
  if (query === "N") return 0;
  return AMBIGUOUS[query]?.includes(letter) ? 1 : MISMATCH;
}

/** Smith-Waterman-Gotoh, kept to a band around the expected diagonal. */
function align(query: string, codes: Uint8Array, diagonal: number): Alignment | null {
  const width = 2 * BAND + 1;
  const rows = query.length;
  const NONE = -1_000_000;
  // One spare cell on the right, so that the row above can always be asked.
  let best = new Int32Array(width + 1);
  let down = new Int32Array(width + 1).fill(NONE);
  let nextBest = new Int32Array(width + 1);
  let nextDown = new Int32Array(width + 1).fill(NONE);
  best[width] = NONE;
  nextBest[width] = NONE;
  const trace = new Uint8Array((rows + 1) * width);
  const score4 = new Int32Array(4);
  let topScore = 0;
  let topRow = 0;
  let topColumn = 0;

  for (let i = 1; i <= rows; i += 1) {
    const letter = query[i - 1]!;
    for (let code = 0; code < 4; code += 1) score4[code] = scoreOf(letter, code);
    let across = NONE;
    let left = NONE;
    const shift = i + diagonal - BAND;
    const row = i * width;
    for (let b = 0; b < width; b += 1) {
      const j = shift + b;
      if (j < 1 || j > codes.length) {
        nextBest[b] = 0;
        nextDown[b] = NONE;
        across = NONE;
        left = NONE;
        continue;
      }
      const straight = best[b]! + score4[codes[j - 1]!]!;
      // Moving down one row in the same column means one step right in the band.
      const above = best[b + 1]! + OPEN + EXTEND;
      const aboveLonger = down[b + 1]! + EXTEND;
      const fromAbove = above >= aboveLonger ? above : aboveLonger;
      nextDown[b] = fromAbove;
      const opened = left + OPEN + EXTEND;
      const longer = across + EXTEND;
      const acrossOpen = opened >= longer;
      across = acrossOpen ? opened : longer;

      let score = 0;
      let step = 0;
      if (straight > score) {
        score = straight;
        step = 1;
      }
      if (fromAbove > score) {
        score = fromAbove;
        step = 2;
      }
      if (across > score) {
        score = across;
        step = 3;
      }
      nextBest[b] = score;
      left = score;
      trace[row + b] = step | (above >= aboveLonger ? 4 : 0) | (acrossOpen ? 8 : 0);
      if (score > topScore) {
        topScore = score;
        topRow = i;
        topColumn = b;
      }
    }
    [best, nextBest] = [nextBest, best];
    [down, nextDown] = [nextDown, down];
  }
  if (topScore === 0) return null;

  let i = topRow;
  let b = topColumn;
  const reference: string[] = [];
  const observed: string[] = [];
  let state = 0;
  while (i > 0) {
    const cell = trace[i * width + b]!;
    const j = i + diagonal + b - BAND;
    if (state === 0) {
      const step = cell & 3;
      if (step === 0) break;
      if (step === 1) {
        reference.push("ACGT"[codes[j - 1]!]!);
        observed.push(query[i - 1]!);
        i -= 1;
        continue;
      }
      state = step;
      continue;
    }
    if (state === 2) {
      reference.push("-");
      observed.push(query[i - 1]!);
      if (cell & 4) state = 0;
      i -= 1;
      b += 1;
    } else {
      reference.push("ACGT"[codes[j - 1]!]!);
      observed.push("-");
      if (cell & 8) state = 0;
      b -= 1;
    }
  }
  return {
    score: topScore,
    queryFrom: i,
    queryTo: topRow,
    referenceFrom: i + diagonal + b - BAND,
    rows: { reference: reference.reverse().join(""), observed: observed.reverse().join("") },
  };
}

/** Letters that have to agree at an end of a match that is not also an end of the pasted DNA. */
const FIRM = 8;

/**
 * A local alignment runs on past the true end of a match for as long as chance
 * allows, and then reports differences that are not there. So an end that lies
 * inside the pasted DNA is cut back to letters that all agree.
 */
function trim(alignment: Alignment, length: number, ends: { start: boolean; end: boolean }): Alignment | null {
  const { reference, observed } = alignment.rows;
  const agreed = (from: number) => {
    for (let i = from; i < from + FIRM; i += 1) if (reference[i] !== observed[i]) return false;
    return true;
  };
  let first = 0;
  let last = reference.length;
  if (!(ends.start && alignment.queryFrom === 0)) while (first + FIRM <= last && !agreed(first)) first += 1;
  if (!(ends.end && alignment.queryTo === length)) while (last - FIRM >= first && !agreed(last - FIRM)) last -= 1;
  if (last - first < FIRM) return null;
  if (first === 0 && last === reference.length) return alignment;
  const letters = (row: string) => row.replace(/-/g, "").length;
  const rows = { reference: reference.slice(first, last), observed: observed.slice(first, last) };
  return {
    score: scoreRows(rows),
    queryFrom: alignment.queryFrom + letters(observed.slice(0, first)),
    queryTo: alignment.queryTo - letters(observed.slice(last)),
    referenceFrom: alignment.referenceFrom + letters(reference.slice(0, first)),
    rows,
  };
}

function scoreRows({ reference, observed }: Alignment["rows"]): number {
  let score = 0;
  for (let i = 0; i < reference.length; i += 1) {
    const gap = reference[i] === "-" ? reference : observed[i] === "-" ? observed : null;
    if (gap) score += EXTEND + (gap[i - 1] === "-" ? 0 : OPEN);
    else score += scoreOf(observed[i]!, CODE[reference[i]!]!);
  }
  return score;
}

/**
 * Slides an insertion or deletion as far towards the 3′ end as it can go
 * without changing the resulting sequence, which is where HGVS names it.
 */
export function shiftToThreePrime(
  letters: string,
  at: number,
  reference: string,
  observed: string,
): { at: number; reference: string; observed: string } {
  let position = at;
  let gone = reference;
  let added = observed;
  if (gone.length > 0 && added.length === 0) {
    while (position + gone.length < letters.length && letters[position + gone.length] === gone[0]) {
      gone = gone.slice(1) + gone[0];
      position += 1;
    }
  } else if (added.length > 0 && gone.length === 0) {
    while (position < letters.length && letters[position] === added[0]) {
      added = added.slice(1) + added[0];
      position += 1;
    }
  }
  return { at: position, reference: gone, observed: added };
}

/** Genomic position of a letter, from its place among the letters of a match. */
export function positionIn(runs: readonly Run[], index: number, strand: 1 | -1): number {
  const run = runs.findLast((item) => item.at <= index) ?? runs[0]!;
  return run.position + (index - run.at) * strand;
}

/** HGVS coding name of a change, from its place among reference letters in reading order. */
function nameChange(
  model: GeneModel,
  letters: string,
  runs: readonly Run[],
  at: number,
  reference: string,
  observed: string,
): string {
  const label = (index: number) =>
    describeLetter(model, positionIn(runs, index, model.strand)).label.replace(/^[cn]\./, "");
  const span = (from: number, to: number) => (from === to ? label(from) : `${label(from)}_${label(to)}`);
  const prefix = model.cds ? "c." : "n.";
  if (reference.length === 1 && observed.length === 1) {
    return `${prefix}${label(at)}${reference}>${observed}`;
  }
  if (observed.length === 0) return `${prefix}${span(at, at + reference.length - 1)}del`;
  if (reference.length === 0) {
    const before = letters.slice(at - observed.length, at);
    if (before === observed) return `${prefix}${span(at - observed.length, at - 1)}dup`;
    return `${prefix}${label(at - 1)}_${label(at)}ins${observed}`;
  }
  return `${prefix}${span(at, at + reference.length - 1)}delins${observed}`;
}

function differencesIn(match: Omit<Match, "differences">): Difference[] {
  const { reference, observed } = match.rows;
  const strand = match.gene.strand;
  const result: Difference[] = [];
  let at = 0;
  for (let column = 0; column < reference.length; ) {
    const expected = reference[column]!;
    const seen = observed[column]!;
    if (expected === seen || seen === "N") {
      at += 1;
      column += 1;
      continue;
    }
    if (expected !== "-" && seen !== "-" && AMBIGUOUS[seen]) {
      const others = AMBIGUOUS[seen]!.replace(expected, "");
      if (AMBIGUOUS[seen]!.includes(expected) && others.length === 1) {
        push(at, expected, others, true);
      }
      at += 1;
      column += 1;
      continue;
    }
    // Take neighbouring changed letters as one event.
    let gone = "";
    let added = "";
    let end = column;
    while (end < reference.length && reference[end] !== observed[end] && !AMBIGUOUS[observed[end]!] && observed[end] !== "N") {
      if (reference[end] !== "-") gone += reference[end];
      if (observed[end] !== "-") added += observed[end];
      end += 1;
    }
    push(at, gone, added, false);
    at += gone.length;
    column = end;
  }
  return result;

  function push(index: number, gone: string, added: string, mixed: boolean) {
    // Where two exons meet, a change stays in the exon it was found in.
    const run = match.runs.findLast((item) => item.at <= index) ?? match.runs[0]!;
    const placed = shiftToThreePrime(match.reference.slice(0, run.at + run.length), index, gone, added);
    result.push({
      at: placed.at,
      reference: placed.reference,
      observed: placed.observed,
      mixed,
      position: positionIn(match.runs, placed.at, strand),
      change: nameChange(match.gene, match.reference, match.runs, placed.at, placed.reference, placed.observed),
    });
  }
}

/** Longest stretch that is worth aligning in a browser without a pause. */
const LONGEST_DNA = 24_000;

/** Shortest leftover piece that is worth placing on its own. */
const SHORTEST_PIECE = 18;

/** Places pasted DNA among the bundled genes. Longest match first; empty when nothing fits. */
export function locate(reference: Reference, pasted: string): Match[] {
  const forward = pasted.slice(0, LONGEST_DNA);
  const backward = reverseComplement(forward);
  const total = forward.length;
  if (total < SHORTEST_PIECE) return [];
  const hits = findHits(reference, forward, backward);
  const matches: Match[] = [];
  const pieces: { from: number; to: number }[] = [{ from: 0, to: total }];

  while (pieces.length > 0 && matches.length < 40) {
    const { from, to } = pieces.shift()!;
    if (to - from < SHORTEST_PIECE) continue;
    let best: { seat: Seat; alignment: Alignment } | null = null;
    for (const seat of seats(hits, from, to, total)) {
      const start = seat.flipped ? total - to : from;
      const letters = (seat.flipped ? backward : forward).slice(start, start + to - from);
      const found = align(letters, seat.target.codes, seat.diagonal + start);
      const ends = seat.flipped ? { start: to === total, end: from === 0 } : { start: from === 0, end: to === total };
      const alignment = found && trim(found, letters.length, ends);
      if (alignment && (!best || alignment.score > best.alignment.score)) best = { seat, alignment };
    }
    // A chance match in a million letters scores about 28; ask for clearly more than that.
    if (!best || best.alignment.score < 32 || identityOf(best.alignment.rows) < 0.8) continue;
    const { queryFrom, queryTo } = best.alignment;
    const [first, last] = best.seat.flipped ? [to - queryTo, to - queryFrom] : [from + queryFrom, from + queryTo];
    matches.push(toMatch(best.seat, best.alignment, first, last));
    pieces.push({ from, to: first }, { from: last, to });
  }
  return matches.sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from);
}

function identityOf(rows: { reference: string; observed: string }): number {
  let same = 0;
  for (let i = 0; i < rows.reference.length; i += 1) {
    if (rows.reference[i] === rows.observed[i] || AMBIGUOUS[rows.observed[i]!]?.includes(rows.reference[i]!)) same += 1;
  }
  return same / rows.reference.length;
}

function toMatch({ target, flipped }: Seat, alignment: Alignment, from: number, to: number): Match {
  const { gene, kind } = target;
  const letters = alignment.rows.reference.replace(/-/g, "");
  const first = alignment.referenceFrom;
  const last = first + letters.length;
  const runs = target.runs
    .filter((run) => run.at < last && run.at + run.length > first)
    .map((run) => {
      const cut = Math.max(0, first - run.at);
      const end = Math.min(run.at + run.length, last);
      return { at: run.at + cut - first, position: run.position + cut * gene.strand, length: end - run.at - cut };
    });
  const match = { gene, kind, flipped, from, to, reference: letters, runs, rows: alignment.rows, identity: identityOf(alignment.rows) };
  return { ...match, differences: differencesIn(match) };
}
