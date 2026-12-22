"use client";

/** Compares pasted DNA with the bundled genes, then asks ClinVar about the names of the differences. */

import { useEffect, useMemo, useState } from "react";

import type { Choice } from "@/agents/facts";
import { locate, type Difference, type Match, type Reference } from "@/genome/align";
import { effectOf, type Effect } from "@/genome/compare";
import type { Band } from "@/genome/reading";

import { loadReference } from "./preview";

export interface Found {
  /** "BRCA1 c.5056C>T": also what to ask for to open its reading. */
  name: string;
  match: Match;
  /** Which of the match's differences this is. */
  change: number;
  difference: Difference;
  effect: Effect;
}

export interface Comparison {
  reference: Reference;
  matches: Match[];
  found: Found[];
  /** Letters that fit somewhere, and how many of those are the same as in the reference. */
  placed: number;
  same: number;
  /** Milliseconds the comparison took. */
  took: number;
}

/** Below this share of equal letters, the DNA probably comes from a related gene or another species. */
export const LOOSE = 0.96;
/** Differences that are looked up; each request takes twelve. */
export const MOST_ASKED = 36;
const PER_REQUEST = 12;

export function compareDna(reference: Reference, letters: string): Comparison {
  const started = performance.now();
  const matches = locate(reference, letters);
  const found = matches.flatMap((match) =>
    match.differences.map((difference, change) => ({
      name: `${match.gene.gene} ${difference.change}`,
      match,
      change,
      difference,
      effect: effectOf(reference, match.gene, difference),
    })),
  );
  const placed = matches.reduce((sum, match) => sum + match.to - match.from, 0);
  const same = matches.reduce((sum, match) => {
    const { reference: usual, observed } = match.rows;
    let equal = 0;
    for (let i = 0; i < usual.length; i += 1) if (usual[i] === observed[i]) equal += 1;
    return sum + equal;
  }, 0);
  return { reference, matches, found, placed, same, took: performance.now() - started };
}

export function useComparison(letters: string): { state: "looking" | "failed" | Comparison; again: () => void } {
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}:${letters}`;
  const [answer, setAnswer] = useState<{ key: string; state: "failed" | Comparison } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = true;
    loadReference().then(
      (reference) => {
        // Let the page draw first: the longest pieces take about half a second.
        if (current) timer = setTimeout(() => setAnswer({ key, state: compareDna(reference, letters) }), 40);
      },
      () => current && setAnswer({ key, state: "failed" }),
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, letters]);
  return { state: answer?.key === key ? answer.state : "looking", again: () => setAttempt((value) => value + 1) };
}

/** What ClinVar has on each difference: a record, null for none, or nothing yet. */
export type Known = ReadonlyMap<string, Choice | null | "failed">;

export function useKnown(found: readonly Found[]): Known {
  const asked = useMemo(() => found.slice(0, MOST_ASKED), [found]);
  const [answers, setAnswers] = useState<{ for: readonly Found[]; known: Known }>({ for: asked, known: new Map() });
  useEffect(() => {
    if (asked.length === 0) return;
    const stop = new AbortController();
    const known = new Map<string, Choice | null | "failed">();
    void (async () => {
      for (const gene of new Set(asked.map((item) => item.match.gene.gene))) {
        const names = asked.filter((item) => item.match.gene.gene === gene).map((item) => item.difference.change);
        for (let from = 0; from < names.length; from += PER_REQUEST) {
          const batch = names.slice(from, from + PER_REQUEST);
          const query = new URLSearchParams([["gene", gene], ...batch.map((change) => ["change", change])]);
          const answer = await fetch(`/api/changes?${query}`, { signal: stop.signal })
            .then((response) => (response.ok ? (response.json() as Promise<Record<string, Choice | null>>) : null))
            .catch(() => null);
          if (stop.signal.aborted) return;
          for (const change of batch) known.set(`${gene} ${change}`, answer ? (answer[change] ?? null) : "failed");
          setAnswers({ for: asked, known: new Map(known) });
        }
      }
    })();
    return () => stop.abort();
  }, [asked]);
  return answers.for === asked ? answers.known : NOTHING;
}

const NOTHING: Known = new Map();

export function bandKnown(known: Known, name: string): Band {
  const answer = known.get(name);
  return answer && answer !== "failed" ? answer.band : "none";
}
