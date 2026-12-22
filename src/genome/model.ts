/**
 * A gene as its reference transcript sees it: where the exons are, where the
 * protein starts and stops, and what each letter of the genome is called.
 */

export interface GeneModel {
  gene: string;
  /** RefSeq accession of the MANE Select transcript, e.g. NM_007294.4. */
  transcript: string;
  chr: string;
  strand: 1 | -1;
  /** Genomic start and end of each exon, both included, in reading order. */
  exons: readonly (readonly [number, number])[];
  /** Genomic start and end of the coding part, both included; null for non-coding genes. */
  cds: readonly [number, number] | null;
}

/** A gene that was looked up, with its full name and Ensembl's name for the same transcript. */
export interface KnownModel extends GeneModel {
  name?: string;
  ensembl: string;
}

export interface Letter {
  /** "c.5056", "c.26-2", "c.*97". */
  label: string;
  /** 1-based exon number, or null inside an intron. */
  exon: number | null;
  /** 1-based codon number and place within it (0, 1 or 2), for coding letters. */
  codon: { number: number; phase: 0 | 1 | 2 } | null;
}

/** Length of coding sequence before each exon, and of all coding sequence. */
function codingOffsets(model: GeneModel): { before: number[]; total: number } {
  const before: number[] = [];
  let total = 0;
  for (const exon of model.exons) {
    before.push(total);
    const part = codingPart(model, exon);
    if (part) total += part[1] - part[0] + 1;
  }
  return { before, total };
}

function codingPart(model: GeneModel, [start, end]: readonly [number, number]): [number, number] | null {
  if (!model.cds) return null;
  const from = Math.max(start, model.cds[0]);
  const to = Math.min(end, model.cds[1]);
  return from <= to ? [from, to] : null;
}

/** Number of transcript letters from the start of the transcript to a letter inside an exon. */
function alongTranscript(model: GeneModel, position: number): number | null {
  let before = 0;
  for (const [start, end] of model.exons) {
    if (position >= start && position <= end) {
      return before + (model.strand === 1 ? position - start : end - position);
    }
    before += end - start + 1;
  }
  return null;
}

/** Coding number of a letter inside an exon: 1 is the A of the start codon, there is no 0. */
function codingNumber(model: GeneModel, position: number): string {
  const here = alongTranscript(model, position)!;
  if (!model.cds) return `${here + 1}`;
  const first = alongTranscript(model, model.strand === 1 ? model.cds[0] : model.cds[1])!;
  const last = alongTranscript(model, model.strand === 1 ? model.cds[1] : model.cds[0])!;
  if (here < first) return `-${first - here}`;
  if (here > last) return `*${here - last}`;
  return `${here - first + 1}`;
}

/** The first and the last letter of the transcript, in reading order. */
function endsOf(model: GeneModel): [number, number] {
  const [first, last] = [model.exons[0]!, model.exons[model.exons.length - 1]!];
  return model.strand === 1 ? [first[0], last[1]] : [first[1], last[0]];
}

/** Letters between a position and the gene's transcript: negative before its start, positive after its end, 0 inside. */
export function outsideBy(model: GeneModel, position: number): number {
  const [start, end] = endsOf(model);
  return Math.min(0, (position - start) * model.strand) || Math.max(0, (position - end) * model.strand);
}

/** Names a genomic position the way a report would. */
export function describeLetter(model: GeneModel, position: number): Letter {
  const prefix = model.cds ? "c." : "n.";
  const exon = model.exons.findIndex(([start, end]) => position >= start && position <= end);
  if (exon >= 0) {
    const label = codingNumber(model, position);
    const plain = /^\d+$/.test(label) && model.cds ? Number(label) : null;
    return {
      label: prefix + label,
      exon: exon + 1,
      codon: plain
        ? { number: Math.floor((plain - 1) / 3) + 1, phase: ((plain - 1) % 3) as 0 | 1 | 2 }
        : null,
    };
  }

  // Before the start and after the end, the count simply goes on.
  const outside = outsideBy(model, position);
  if (outside !== 0) {
    const [start, end] = endsOf(model);
    const [, side, value] = /^([-*]?)(\d+)$/.exec(codingNumber(model, outside < 0 ? start : end))!;
    const more = (side ? Number(value) : 0) + Math.abs(outside);
    return { label: `${prefix}${outside < 0 ? "-" : "*"}${more}`, exon: null, codon: null };
  }

  // Inside an intron, letters count away from the nearer exon.
  let best: { distance: number; label: string } | null = null;
  for (const [start, end] of model.exons) {
    const firstOf = model.strand === 1 ? start : end;
    const lastOf = model.strand === 1 ? end : start;
    const after = (position - lastOf) * model.strand;
    const before = (firstOf - position) * model.strand;
    if (after > 0 && (!best || after < best.distance)) {
      best = { distance: after, label: `${codingNumber(model, lastOf)}+${after}` };
    }
    if (before > 0 && (!best || before < best.distance)) {
      best = { distance: before, label: `${codingNumber(model, firstOf)}-${before}` };
    }
  }
  return { label: prefix + (best?.label ?? "?"), exon: null, codon: null };
}

/** Genomic position of a letter named the way reports do: "5056", "26-2", "*97", "-20". */
export function positionOf(model: GeneModel, label: string): number | null {
  const parts = /^([*-]?)(\d+)(?:([+-])(\d+))?$/.exec(label.replace(/^[cn]\./, ""));
  if (!parts) return null;
  const value = Number(parts[2]);
  let along = value - 1;
  if (model.cds) {
    const first = alongTranscript(model, model.strand === 1 ? model.cds[0] : model.cds[1])!;
    const last = alongTranscript(model, model.strand === 1 ? model.cds[1] : model.cds[0])!;
    along = parts[1] === "-" ? first - value : parts[1] === "*" ? last + value : first + value - 1;
    if (!parts[1] && along > last) return null;
  }
  const [firstLetter, lastLetter] = endsOf(model);
  // Names of letters before the start of the transcript, and after its end, are common in reports on promoters.
  if (along < 0) return parts[1] === "-" && !parts[3] ? firstLetter + along * model.strand : null;
  for (const [start, end] of model.exons) {
    const length = end - start + 1;
    if (along < length) {
      const position = model.strand === 1 ? start + along : end - along;
      const offset = Number(parts[4] ?? 0) * (parts[3] === "-" ? -1 : 1);
      return position + offset * model.strand;
    }
    along -= length;
  }
  return parts[1] === "*" && !parts[3] ? lastLetter + (along + 1) * model.strand : null;
}

export function codonCount(model: GeneModel): number {
  return Math.floor(codingOffsets(model).total / 3);
}

/**
 * Whether cells would usually destroy a message whose protein stops at this
 * coding letter (counted from 0). They do when the stop comes more than about
 * 50 letters before the last place where two exons were joined.
 */
export function messageDecays(model: GeneModel, stopAt: number): boolean {
  if (!model.cds || model.exons.length < 2) return false;
  const lengths = model.exons.map(([start, end]) => end - start + 1);
  const lastJunction = lengths.slice(0, -1).reduce((sum, length) => sum + length, 0);
  const codingStart = alongTranscript(model, model.strand === 1 ? model.cds[0] : model.cds[1])!;
  return codingStart + stopAt + 3 < lastJunction - 50;
}

/** Which exon ends or begins within `reach` letters of a position, if any. */
export function nearestJunction(
  model: GeneModel,
  position: number,
): { exon: number; side: "start" | "end"; distance: number } | null {
  let best: { exon: number; side: "start" | "end"; distance: number } | null = null;
  model.exons.forEach(([start, end], index) => {
    const first = model.strand === 1 ? start : end;
    const last = model.strand === 1 ? end : start;
    // The ends of the transcript are not splice junctions.
    if (index > 0) consider(index + 1, "start", (first - position) * model.strand);
    if (index < model.exons.length - 1) consider(index + 1, "end", (position - last) * model.strand);
  });
  return best;

  function consider(exon: number, side: "start" | "end", distance: number) {
    if (!best || Math.abs(distance) < Math.abs(best.distance)) best = { exon, side, distance };
  }
}
