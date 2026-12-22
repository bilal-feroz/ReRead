/** Nothing a language model writes reaches the page unless the record bears it out. */
import { describe, expect, it } from "vitest";

import { checkDraft, materialFor, type Draft } from "@/agents/editor";
import type { Facts } from "@/agents/facts";
import { periodsOf } from "@/genome/history";

import { filing } from "./filing";

const NOTE = "Experiments show that this variant removes 92% of the protein's repair activity (PMID: 30209399). It is rare.";
const facts: Partial<Facts> = {
  subject: { id: "1", name: "NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)", gene: "BRCA1" } as Facts["subject"],
  history: {
    created: "2018-01-01",
    periods: periodsOf({ created: "2018-01-01", description: "Likely pathogenic", past: [{ description: "Uncertain significance", until: "2024-01-01" }] }),
    now: {
      band: "pathogenic",
      submissions: [
        filing("SCV1", "Ambry Genetics", "Likely pathogenic", { comment: NOTE }),
        filing("SCV2", "GeneDx", "Likely pathogenic", { comment: "This variant was seen in 3 families with breast cancer." }),
      ],
    } as NonNullable<Facts["history"]>["now"],
  },
};
const material = JSON.stringify(materialFor(facts, "2022-03-31", "2026-12-22"));
const check = (draft: Partial<Draft>) => checkDraft({ summary: "", reasons: [], questions: [], ...draft }, facts, material);

const good = {
  text: "A lab test showed that the changed protein can hardly repair DNA.",
  quote: "this variant removes 92% of the protein's repair activity",
  submission: "SCV1",
};

describe("checking Claude's text against the record", () => {
  it("keeps a reason whose quote stands word for word in the note, and names the lab itself", () => {
    expect(check({ reasons: [good] })!.reasons).toEqual([{ ...good, lab: "Ambry Genetics" }]);
  });

  it.each([
    ["a quote that was touched up", { ...good, quote: "this variant removes 95% of the protein's repair activity" }],
    ["a quote credited to another lab", { ...good, submission: "SCV2" }],
    ["a quote too short to mean anything", { ...good, quote: "It is rare." }],
    ["a number that is in no fact", { ...good, text: "It was tested in 417 cell lines." }],
    ["a reading the record never had", { ...good, text: "Labs now see it as benign." }],
    ["advice to the reader", { ...good, text: "You should have surgery." }],
  ])("drops %s", (_, reason) => {
    expect(check({ summary: "New lab evidence came in.", reasons: [reason] })!.reasons).toEqual([]);
  });

  it("drops a summary with a made-up number, and the whole draft when nothing is left", () => {
    expect(check({ summary: "Two labs tested 5,000 people." })).toBeNull();
  });

  it("only keeps questions that are questions, and only if enough are left", () => {
    const questions = ["Which lab read my sample?", "Has it been reread since 2022?", "Who tells my family?"];
    const summary = "New lab evidence came in.";
    expect(check({ summary, questions })!.questions).toEqual(questions);
    expect(check({ summary, questions: [...questions.slice(0, 2), "Talk to a doctor."] })!.questions).toEqual([]);
  });
});
