/**
 * Marks up what a lab changed in its own explanation, the way an editor would:
 * what was struck out, what was written in, and what stayed.
 */

export type Mark = "keep" | "cut" | "add";

export interface Run {
  mark: Mark;
  text: string;
}

export type Passage =
  /** A sentence that stayed as it was. */
  | { kind: "same"; text: string }
  /** A sentence that was reworded. */
  | { kind: "edited"; runs: Run[] }
  | { kind: "cut"; text: string }
  | { kind: "added"; text: string };

/** Splits prose into sentences, without breaking on initials, decimals or "p." and "c." names. */
export function sentences(text: string): string[] {
  // Some filings lose the space between sentences: "disease-causing.In summary".
  const clean = text.replace(/([a-z]{3}|\))\.(?=[A-Z][a-z]*\s)/g, "$1. ").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const result: string[] = [];
  let start = 0;
  for (let i = 0; i < clean.length - 1; i += 1) {
    if (!/[.!?]/.test(clean[i]!) || clean[i + 1] !== " ") continue;
    const before = clean.slice(start, i + 1);
    const after = clean.slice(i + 2, i + 4);
    if (/\b(?:p|c|g|e\.g|i\.e|al|vs|approx|no|fig|ref|dr|[A-Z])\.$/i.test(before) || !/^["'([]?[A-Z0-9]/.test(after)) continue;
    result.push(before.trim());
    start = i + 2;
  }
  const rest = clean.slice(start).trim();
  if (rest) result.push(rest);
  return result;
}

/** Words with the space after them, and punctuation on its own, so small edits stay small. */
function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}_*>.\-/:]*[\p{L}\p{N}_*>]\s*|[^\p{L}\p{N}\s]\s*|\s+/gu) ?? [];
}

const plain = (word: string) => word.trim().toLowerCase();

/** Share of words two sentences have in common, from 0 to 1. */
function likeness(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const word of a) counts.set(plain(word), (counts.get(plain(word)) ?? 0) + 1);
  let shared = 0;
  for (const word of b) {
    const left = counts.get(plain(word)) ?? 0;
    if (left > 0) {
      shared += 1;
      counts.set(plain(word), left - 1);
    }
  }
  return (2 * shared) / (a.length + b.length);
}

/** Best order-preserving pairing of two lists under a score; 0 means "do not pair". */
function pair<T>(a: readonly T[], b: readonly T[], score: (x: T, y: T) => number): [number, number][] {
  const table = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1));
  const scores = a.map((x) => b.map((y) => score(x, y)));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const together = scores[i]![j]! > 0 ? scores[i]![j]! + table[i + 1]![j + 1]! : 0;
      table[i]![j] = Math.max(table[i + 1]![j]!, table[i]![j + 1]!, together);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const here = scores[i]![j]!;
    if (here > 0 && Math.abs(table[i]![j]! - (here + table[i + 1]![j + 1]!)) < 1e-9) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return pairs;
}

function editSentence(before: readonly string[], after: readonly string[]): Run[] {
  const pairs = pair(before, after, (x, y) => (plain(x) === plain(y) ? (x.trim().length > 2 ? 1.2 : 1) : 0));
  const runs: Run[] = [];
  const push = (mark: Mark, text: string) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last?.mark === mark) last.text += text;
    else runs.push({ mark, text });
  };
  let i = 0;
  let j = 0;
  for (const [x, y] of [...pairs, [before.length, after.length] as [number, number]]) {
    push("cut", before.slice(i, x).join(""));
    push("add", after.slice(j, y).join(""));
    if (y < after.length) push("keep", after[y]!);
    i = x + 1;
    j = y + 1;
  }
  return settle(runs);
}

/** Folds lone kept words between two edits into the edits, which reads better than a stutter. */
function settle(runs: Run[]): Run[] {
  const result: Run[] = [];
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i]!;
    const lone = run.mark === "keep" && i > 0 && i < runs.length - 1 && run.text.trim().length <= 3;
    if (!lone) {
      result.push({ ...run });
      continue;
    }
    result.push({ mark: "cut", text: run.text }, { mark: "add", text: run.text });
  }
  // Bring neighbouring strikes together, then neighbouring insertions.
  const grouped: Run[] = [];
  for (let i = 0; i < result.length; ) {
    if (result[i]!.mark === "keep") {
      grouped.push(result[i]!);
      i += 1;
      continue;
    }
    let cut = "";
    let add = "";
    while (i < result.length && result[i]!.mark !== "keep") {
      if (result[i]!.mark === "cut") cut += result[i]!.text;
      else add += result[i]!.text;
      i += 1;
    }
    if (cut) grouped.push({ mark: "cut", text: cut });
    if (add) grouped.push({ mark: "add", text: add });
  }
  return grouped;
}

export function redline(before: string, after: string): Passage[] {
  const old = sentences(before).map((text) => ({ text, words: words(text) }));
  const fresh = sentences(after).map((text) => ({ text, words: words(text) }));
  const pairs = pair(old, fresh, (x, y) => {
    if (x.text === y.text) return 2;
    const score = likeness(x.words, y.words);
    return score >= 0.55 ? score : 0;
  });
  const passages: Passage[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...pairs, [old.length, fresh.length] as [number, number]]) {
    for (; i < x; i += 1) passages.push({ kind: "cut", text: old[i]!.text });
    for (; j < y; j += 1) passages.push({ kind: "added", text: fresh[j]!.text });
    if (x < old.length && y < fresh.length) {
      passages.push(
        plain(old[x]!.text) === plain(fresh[y]!.text)
          ? { kind: "same", text: fresh[y]!.text }
          : { kind: "edited", runs: editSentence(old[x]!.words, fresh[y]!.words) },
      );
    }
    i = x + 1;
    j = y + 1;
  }
  return passages;
}

/** How much of the text was touched, from 0 to 1. */
export function amountChanged(passages: readonly Passage[]): number {
  let touched = 0;
  let total = 0;
  for (const passage of passages) {
    if (passage.kind === "edited") {
      for (const run of passage.runs) {
        total += run.text.length;
        if (run.mark !== "keep") touched += run.text.length;
      }
    } else {
      total += passage.text.length;
      if (passage.kind !== "same") touched += passage.text.length;
    }
  }
  return total === 0 ? 0 : touched / total;
}
