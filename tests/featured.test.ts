/** The examples on the start page: what they promise has to be what their saved record says. */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { compose, letterFor, verdictOf } from "@/agents/compose";
import type { Timed } from "@/agents/facts";
import loci from "@/data/featured-loci.json";
import { FEATURED } from "@/data/featured";
import { parseQuery } from "@/genome/query";
import { plainReading } from "@/genome/reading";
import { endOfMonth, inMonth } from "@/genome/say";
import { begin, fold } from "@/ui/fold";
import { previewLocus } from "@/ui/preview";

import { loadReference } from "./helpers";

const reference = loadReference();
const open = (id: string) =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../public/readings/${id}.json`), "utf8")) as { saved: string; events: Timed[] };

describe.each(FEATURED)("$label", (item) => {
  const { saved, events } = open(item.id);
  const reading = events.reduce(fold, begin());
  const day = endOfMonth(item.since, saved);
  const verdict = verdictOf(reading.facts, day)!;

  it("has a whole saved copy", () => {
    expect(reading.status).toBe("done");
    expect(reading.agents.map((agent) => agent.state)).toEqual(reading.agents.map(() => "done"));
    expect(reading.facts.subject!.id).toBe(item.id);
  });

  it("said then and says now what the start page promises", () => {
    expect(verdict.after.band).toBe(item.now);
    expect((verdict.before ?? verdict.after).band).toBe(item.then);
    expect(plainReading(verdict.after.text)).toBe(item.is);
    expect(plainReading((verdict.before ?? verdict.after).text)).toBe(item.was);
  });

  it("looks the same while it is typed and once it is read", () => {
    const typed = previewLocus(reference, parseQuery(item.query))!;
    const { locus } = (loci as unknown as Record<string, { locus: NonNullable<typeof typed> }>)[item.id]!;
    const change = (from: typeof typed) => [from.start + from.at * from.strand, from.reference, from.observed];
    expect(change(typed)).toEqual(change(locus));
    expect(locus).toEqual(reading.facts.locus);
  });

  it("composes cards without a hole in any sentence", () => {
    const { cards, story } = compose(reading.facts, day, saved);
    expect(Object.keys(cards).length).toBeGreaterThanOrEqual(7);
    const sentences = Object.values(cards).flatMap((card) => [
      card.title,
      card.brief,
      card.lede,
      ...card.panels.flatMap((panel) => (panel.kind === "cautions" ? panel.items.flatMap((c) => [c.title, c.text]) : panel.kind === "questions" ? panel.items : [])),
    ]);
    const questions = Object.values(cards).flatMap((card) => card.panels.flatMap((panel) => (panel.kind === "questions" ? panel.items : [])));
    for (const sentence of [...sentences, ...Object.values(story!).filter((line) => line !== null), ...letterFor(reading.facts, verdict, questions, day, saved)]) {
      expect(sentence).not.toMatch(/undefined|null|NaN|\[object|\s{2,}|\.\.(?!\.)|^\s*$/);
    }
    // What labs did is counted from the day of the report, and the sentence has to say so.
    if (/ labs? (has|have) /.test(story!.why ?? "")) expect(story!.why).toContain(`Since ${inMonth(day)}, `);
  });
});
