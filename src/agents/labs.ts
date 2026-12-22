/** Follows each lab's filing from one version of the record to another. */

import { bandOf, sameReading, type Band } from "@/genome/reading";
import type { Submission } from "@/sources/clinvar";

import type { Snapshot } from "./facts";
import { amountChanged, redline, type Passage } from "./redline";

export type LabMove = "joined" | "left" | "moved" | "reviewed" | "stayed";

export interface LabRow {
  id: string;
  lab: string;
  move: LabMove;
  before: Submission | null;
  after: Submission | null;
  panel: boolean;
}

const ORDER: readonly LabMove[] = ["moved", "joined", "left", "reviewed", "stayed"];

export function isPanel(submission: Pick<Submission, "stars">): boolean {
  return submission.stars >= 3;
}

/** Whether a filing states a reading at all; some only carry evidence. */
export function hasReading(submission: Submission): boolean {
  return bandOf(submission.description) !== "none" && submission.band !== "other";
}

export function followLabs(before: Snapshot | null, after: Snapshot): LabRow[] {
  const old = new Map((before?.submissions ?? []).map((submission) => [submission.id, submission]));
  const rows: LabRow[] = after.submissions.map((now) => {
    const then = old.get(now.id) ?? null;
    old.delete(now.id);
    let move: LabMove = "joined";
    if (then) {
      if (!sameReading(then.description, now.description)) move = "moved";
      else if (then.evaluated !== now.evaluated) move = "reviewed";
      else move = "stayed";
    }
    return { id: now.id, lab: now.lab, move, before: then, after: now, panel: isPanel(now) };
  });
  for (const gone of old.values()) {
    rows.push({ id: gone.id, lab: gone.lab, move: "left", before: gone, after: null, panel: isPanel(gone) });
  }
  return rows
    .filter((row) => (row.after && hasReading(row.after)) || (row.before && hasReading(row.before)))
    .sort(
      (a, b) =>
        Number(b.panel) - Number(a.panel) ||
        ORDER.indexOf(a.move) - ORDER.indexOf(b.move) ||
        (b.after?.evaluated ?? "").localeCompare(a.after?.evaluated ?? ""),
    );
}

/** Each lab's newest filing. A lab that filed twice speaks with the later one. */
export function newestOfEachLab(rows: readonly LabRow[]): LabRow[] {
  const newest = new Map<string, LabRow>();
  for (const row of rows) {
    if (!row.after || !hasReading(row.after)) continue;
    const known = newest.get(row.lab);
    if (!known || (row.after.evaluated ?? "") > (known.after!.evaluated ?? "")) newest.set(row.lab, row);
  }
  return [...newest.values()];
}

export interface Explanation {
  row: LabRow;
  passages: Passage[];
  /** True when the lab has rewritten its own text, false when all of it is new. */
  revised: boolean;
}

/**
 * Picks the explanation that says most about why the reading is what it is: a
 * lab that changed its mind and its text, or else the newest filing that agrees
 * with today's reading.
 */
export function tellingExplanation(rows: readonly LabRow[], now: Band): Explanation | null {
  let best: { score: number; explanation: Explanation } | null = null;
  for (const row of rows) {
    const [then, today] = [row.before?.comment, row.after?.comment];
    if (!then || !today || then === today) continue;
    const passages = redline(then, today);
    const amount = amountChanged(passages);
    if (amount < 0.02) continue;
    const score =
      (row.before!.band !== row.after!.band ? 4 : 0) +
      (row.after!.band === now ? 1 : 0) +
      (passages.some((passage) => passage.kind === "same" || passage.kind === "edited") ? 1 : 0) +
      Math.min(amount, 0.6);
    if (!best || score > best.score) best = { score, explanation: { row, passages, revised: true } };
  }
  if (best && best.score >= 4) return best.explanation;

  const joined = rows
    .filter((row) => row.move === "joined" && row.after?.comment && row.after.band === now)
    .sort((a, b) => Number(b.panel) - Number(a.panel) || (b.after!.evaluated ?? "").localeCompare(a.after!.evaluated ?? ""));
  const fresh = joined[0];
  if (fresh) {
    return {
      row: fresh,
      passages: redline("", fresh.after!.comment!),
      revised: false,
    };
  }
  return best?.explanation ?? null;
}
