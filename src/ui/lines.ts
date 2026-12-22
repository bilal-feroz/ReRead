/** Lays pasted DNA out as lines of text, with every difference from the reference kept as a correction. */

import { positionIn, type Match } from "@/genome/align";
import { describeLetter } from "@/genome/model";

export type Piece =
  | { kind: "same"; text: string }
  /** `change` counts the differences of the match; `was` is what the reference has there. */
  | { kind: "change"; change: number; was: string; now: string };

export interface Line {
  /** Name of the first letter, such as "c.4801". */
  label: string;
  pieces: Piece[];
  changed: boolean;
}

/** Letters shown for one long difference before it is cut short. */
const LONGEST = 10;

const shorten = (letters: string) => (letters.length > LONGEST ? `${letters.slice(0, LONGEST - 3)}…` : letters);

export function linesOf(match: Match, width: number): Line[] {
  const { reference, differences, gene, runs } = match;
  const unread = unreadLetters(match);
  const lines: Line[] = [];
  let line: Line | null = null;
  let room = 0;
  const start = (index: number) => {
    line = { label: describeLetter(gene, positionIn(runs, Math.min(index, reference.length - 1), gene.strand)).label, pieces: [], changed: false };
    lines.push(line);
    room = width;
  };

  let next = 0;
  for (let index = 0; index <= reference.length; ) {
    const difference = differences[next];
    if (difference && difference.at <= index) {
      const now = shorten(difference.mixed ? `${difference.reference}/${difference.observed}` : difference.observed);
      const size = Math.max(1, now.length);
      if (!line || room < size) start(index);
      line!.pieces.push({ kind: "change", change: next, was: shorten(difference.reference), now });
      line!.changed = true;
      room -= size;
      index += difference.reference.length;
      next += 1;
      continue;
    }
    if (index >= reference.length) break;
    if (!line || room < 1) start(index);
    const letter = unread.get(index) ?? reference[index]!;
    const last = line!.pieces.at(-1);
    if (last?.kind === "same") last.text += letter;
    else line!.pieces.push({ kind: "same", text: letter });
    room -= 1;
    index += 1;
  }
  return lines;
}

/** Letters the sequencer could not read, by their place among the reference letters. */
export function unreadLetters({ rows, differences }: Pick<Match, "rows" | "differences">): Map<number, string> {
  const known = new Set(differences.filter((item) => item.mixed).map((item) => item.at));
  const unread = new Map<number, string>();
  let index = 0;
  for (let column = 0; column < rows.reference.length; column += 1) {
    if (rows.reference[column] === "-") continue;
    const seen = rows.observed[column]!;
    if (!"ACGT-".includes(seen) && !known.has(index)) unread.set(index, seen.toLowerCase());
    index += 1;
  }
  return unread;
}
