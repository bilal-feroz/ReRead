import { describe, expect, it } from "vitest";

import { cautionsFor, compose, letterFor, questionsFor, verdictOf } from "@/agents/compose";
import type { Facts } from "@/agents/facts";
import { followLabs } from "@/agents/labs";
import { periodsOf } from "@/genome/history";

import { filing } from "./filing";

function record(created: string, description: string, past: [string, string][] = []): Partial<Facts> {
  const periods = periodsOf({ created, description, past: past.map(([text, until]) => ({ description: text, until })) });
  return {
    subject: { id: "1", name: "a variant" } as Facts["subject"],
    history: { created, periods, now: { description, band: periods.at(-1)!.band } as NonNullable<Facts["history"]>["now"] },
  };
}

describe("the verdict", () => {
  it("says what the reading was and what it is when it changed sides", () => {
    const facts = record("2018-03-26", "Likely pathogenic", [["Uncertain significance", "2024-02-25"]]);
    const verdict = verdictOf(facts, "2022-03-31")!;
    expect(verdict).toMatchObject({ kind: "moved", since: "2024-02-26", before: { band: "uncertain" }, after: { band: "pathogenic" } });
    expect(verdict.lines[0]).toBe("ClinVar changed its reading on 26 February 2024.");
  });

  it("mentions a time of disagreement in between", () => {
    const facts = record("2018-03-26", "Benign", [
      ["Uncertain significance", "2023-01-01"],
      ["Conflicting classifications of pathogenicity", "2025-01-01"],
    ]);
    expect(verdictOf(facts, "2022-03-31")!.lines[1]).toBe("Before that, labs disagreed for 2 years.");
  });

  it("tells the day a reading crossed over from the day it got today's words", () => {
    // BRCA1 c.5096G>A, as ClinVar lists it.
    const facts = record("2014-04-01", "Pathogenic", [
      ["Conflicting classifications of pathogenicity", "2019-08-13"],
      ["Pathogenic/Likely pathogenic", "2020-02-09"],
    ]);
    const verdict = verdictOf(facts, "2019-03-31")!;
    expect(verdict).toMatchObject({ kind: "moved", since: "2020-02-10", crossed: "2019-08-14" });
    expect(verdict.lines).toEqual(["ClinVar changed its reading on 14 August 2019, and has used today's wording since 10 February 2020."]);
    const question = (chosen: "asked" | "last-change", day: string) =>
      questionsFor({ ...facts, past: { day, chosen, snapshot: null, approximate: true, read: [] } }, verdict, [], day)[0];
    expect(question("asked", "2019-03-31")).toContain("as pathogenic since 10 February 2020, and as conflicting classifications on 31 March 2019.");
    expect(question("last-change", "2019-08-13")).toContain("and as conflicting classifications until 13 August 2019.");
    const direct = record("2018-03-26", "Benign", [["Uncertain significance", "2024-02-25"]]);
    direct.past = { day: "2024-02-25", chosen: "last-change", snapshot: null, approximate: true, read: [] };
    expect(questionsFor(direct, verdictOf(direct, "2024-02-25")!, [], "2024-02-25")[0]).toContain("as benign since 26 February 2024, and as uncertain significance before that.");
  });

  it("does not call a change of wording a move", () => {
    const facts = record("2018-03-26", "Pathogenic", [["Likely pathogenic", "2024-02-25"]]);
    expect(verdictOf(facts, "2022-03-31")!.kind).toBe("refined");
  });

  it("says when nothing changed, and when it changed back", () => {
    expect(verdictOf(record("2018-03-26", "Pathogenic"), "2022-03-31")).toMatchObject({ kind: "same", before: null });
    const back = record("2018-03-26", "Pathogenic", [
      ["Pathogenic", "2023-01-01"],
      ["Uncertain significance", "2024-01-01"],
    ]);
    const verdict = verdictOf(back, "2022-03-31")!;
    expect(verdict.kind).toBe("same");
    expect(verdict.lines[0]).toContain("though it said otherwise in between");
  });

  it("tells a remark that came and went from another reading", () => {
    const conflict = "Conflicting classifications of pathogenicity";
    const facts = record("2013-04-04", `${conflict}; risk factor`, [
      [`${conflict}, risk factor`, "2019-08-13"],
      [conflict, "2020-06-12"],
    ]);
    const verdict = verdictOf(facts, "2019-03-31")!;
    expect(verdict).toMatchObject({ kind: "same", before: null });
    expect(verdict.lines[0]).toContain("though its wording changed in between");
    expect(verdictOf(facts, "2020-01-31")).toMatchObject({
      kind: "refined",
      before: { text: "Conflicting classifications" },
      after: { text: "Conflicting classifications, risk factor" },
    });
  });

  it("does not make up a reading for a day before there was one", () => {
    const early = verdictOf(record("2020-01-01", "Pathogenic"), "2019-01-01")!;
    expect(early).toMatchObject({ kind: "later", before: null });
    const silent = verdictOf(record("2018-01-01", "Pathogenic", [["not provided", "2021-05-31"]]), "2020-01-01")!;
    expect(silent).toMatchObject({ kind: "later", before: null });
    expect(silent.lines[0]).toContain("1 June 2021");
  });

  it("says nothing as long as the record has not arrived", () => {
    const { subject } = record("2020-01-01", "Pathogenic");
    expect(verdictOf({ subject }, "2022-01-01")).toBeNull();
    expect(verdictOf({}, "2022-01-01")).toBeNull();
  });

  it("does not let a word on medicines hide what the labs say", () => {
    // As in the record of factor V Leiden, where a panel's "drug response" has the most stars.
    const facts = record("2017-04-28", "drug response", [["Pathogenic; risk factor", "2023-05-20"]]);
    const now = [
      { ...filing("a", "ClinPGx", "drug response"), stars: 3 },
      filing("b", "Lab B", "Pathogenic"),
      filing("c", "Lab C", "Pathogenic"),
      filing("d", "Lab D", "Benign"),
    ];
    facts.history!.now = { ...facts.history!.now, submissions: now, pmids: [], stars: 3 };
    const verdict = verdictOf(facts, "2022-03-31")!;
    expect(verdict.lines).toEqual([
      "ClinVar changed its reading on 21 May 2023.",
      "That label is about medicines. Of 3 labs that read the change for disease, 2 say harmful.",
    ]);
    const cautions = cautionsFor(facts, followLabs(null, facts.history!.now), verdict, "2022-03-31", "2026-12-22");
    expect(cautions).toContainEqual({
      title: "The label is not the whole story",
      text: "ClinVar shows “drug response” because that filing has the most stars, and it is not about disease. About disease, Lab B and Lab C say pathogenic; Lab D says benign.",
    });
  });

  it("does not call an empty record a reading", () => {
    const facts = record("2017-03-08", "");
    facts.history!.now = { ...facts.history!.now, submissions: [], pmids: [], stars: 0 };
    facts.past = { day: "2023-12-22", chosen: "some-years", snapshot: null, approximate: true, read: [] };
    const { verdict, cards } = compose(facts, "2023-12-22", "2026-12-22");
    expect(verdict).toMatchObject({ kind: "unfiled", after: { text: "No reading yet" }, lines: ["ClinVar lists this change, but no lab has given a reading of it."] });
    expect(questionsFor(facts, verdict!, [], "2023-12-22")[0]).toMatch(/^Which lab found/);
    expect(letterFor(facts, verdict!, [], null, "2026-12-22").join(" ")).toMatch(/ClinVar lists this variant \(record .+\), but gives no reading of it for inherited disease\./);
    expect(cards.history!.lede).toBe("ClinVar opened this record in March 2017, but no lab has given a reading since.");
    expect(cards.reasons!.lede).toBe("No lab has filed a reading of it.");
    expect(cautionsFor(facts, [], verdict!, "2023-12-22", "2026-12-22").map((item) => item.title)).toEqual(["No reading is not good news or bad news"]);
    facts.history!.now.tumour = "Oncogenic";
    expect(verdictOf(facts, "2023-12-22")!.lines[0]).toBe("ClinVar reads this change as “oncogenic” in tumours. No lab has read it as something people are born with.");
  });

  it("does not take a missing record for good news", () => {
    const verdict = verdictOf({ subject: { id: null, name: "x" } as Facts["subject"] }, "2022-01-01")!;
    expect(verdict).toMatchObject({ kind: "unfiled", after: { band: "none" } });
  });
});

describe("the count of labs", () => {
  it("is the same in the sentence, the squares and the table", () => {
    const facts = record("2018-03-26", "Pathogenic", [["Uncertain significance", "2024-02-25"]]);
    const then = [filing("a", "Lab A", "Pathogenic"), filing("b", "Lab B", "Pathogenic"), filing("c", "Lab C", "Uncertain significance"), filing("d", "Lab D", "Benign")];
    const now = [
      filing("a", "Lab A", "Established risk allele"),
      filing("b", "Lab B", "Likely pathogenic"),
      filing("c", "Lab C", "Uncertain significance"),
      filing("e", "Lab E", "Pathogenic"),
      filing("f", "Lab F", "not provided"),
    ];
    const snapshot = { version: 1, updated: "2022-03-30", description: "Uncertain significance", band: "uncertain", reviewStatus: "", stars: 1, evaluated: null, pmids: [] } as const;
    facts.history!.now = { ...snapshot, submissions: now, pmids: [] };
    facts.past = { day: "2022-03-31", chosen: "asked", snapshot: { ...snapshot, submissions: then, pmids: [] }, approximate: false, read: [] };
    const card = compose(facts, "2022-03-31", "2026-12-22").cards.reasons!;
    expect(card.lede).toBe("On 31 March 2022 the record held 4 filings from labs. Today it holds 4: 1 joined, 2 changed their reading and 1 withdrew.");
    const labs = card.panels.find((panel) => panel.kind === "labs")!;
    expect(labs.kind === "labs" && labs.rows.map((row) => `${row.lab} ${row.move}`)).toEqual(["Lab A moved", "Lab B moved", "Lab E joined", "Lab D left", "Lab C stayed"]);
  });

  it("names the day the old filings are from when they are not from the day of the report", () => {
    const facts = record("2018-03-26", "Pathogenic", []);
    const snapshot = { version: 4, updated: "2019-08-14", description: "Pathogenic", band: "pathogenic", reviewStatus: "", stars: 1, evaluated: null, pmids: [] } as const;
    const [a, b] = [filing("a", "Lab A", "Pathogenic"), filing("b", "Lab B", "Pathogenic")];
    facts.history!.now = { ...snapshot, version: 9, submissions: [a, b], pmids: [] };
    facts.past = { day: "2018-12-31", chosen: "asked", snapshot: { ...snapshot, submissions: [a], pmids: [] }, approximate: true, read: [] };
    const { cards, story } = compose(facts, "2018-12-31", "2026-12-22");
    expect(cards.reasons!.lede).toBe("On 14 August 2019 the record held 1 filing from labs. Today it holds 2: 1 joined.");
    expect(cards.reasons!.panels.find((panel) => panel.kind === "labs")).toMatchObject({ day: "2019-08-14" });
    expect(story!.why).toBe("Since August 2019, 1 more lab has given its answer.");
  });
});

describe("the date of the report", () => {
  it("is only marked in the record when the reader knew it", () => {
    const { history } = record("2018-03-26", "Likely pathogenic", [["Uncertain significance", "2024-02-25"]]);
    const facts: Partial<Facts> = { history: { ...history!, now: { ...history!.now, submissions: [] } } };
    const marked = (guessed: boolean) => compose(facts, "2022-03-31", "2026-12-22", null, guessed).cards.history!.panels[0];
    expect(marked(false)).toMatchObject({ kind: "periods", day: "2022-03-31" });
    expect(marked(true)).toMatchObject({ kind: "periods", day: null });
  });
});

describe("the computer predictions", () => {
  const effect = (missing?: string): Partial<Facts> => ({
    subject: { id: "1", name: "a variant" } as Facts["subject"],
    effect: { predictions: null, missing, protein: null, codon: null, frame: null, decays: null },
  });
  const shown = (facts: Partial<Facts>) => compose(facts, "2022-03-31", "2026-12-22").cards.effect!.panels;

  it("are said to be missing when the source did not answer", () => {
    expect(shown(effect("Ensembl did not answer in time"))).toEqual([
      { kind: "predictions", items: [], missing: "Ensembl did not answer in time" },
    ]);
  });

  it("are left out when there are none to be had", () => {
    expect(shown(effect())).toEqual([]);
  });
});

describe("the letter", () => {
  it("does not ask twice whether the lab has changed its reading", () => {
    const facts = record("2018-03-26", "Likely pathogenic", [["Uncertain significance", "2024-02-25"]]);
    const verdict = verdictOf(facts, "2022-03-31")!;
    const questions = questionsFor(facts, verdict, followLabs(null, { submissions: [] } as never), "2022-03-31");
    const letter = letterFor(facts, verdict, questions, "2022-03-31", "2026-12-22");
    expect(questions[0]).toContain("Has your lab changed its reading too?");
    expect(letter.filter((line) => /^\d\. /.test(line))).toHaveLength(questions.length - 1);
    expect(letter.some((line) => line.startsWith("1. Which new evidence"))).toBe(true);
    expect(letter.join(" ")).not.toContain("too?");
  });

  it("names a date only when the reader knew it", () => {
    const facts = record("2018-03-26", "Likely pathogenic", [["Uncertain significance", "2024-02-25"]]);
    const write = (day: string | null) => letterFor(facts, verdictOf(facts, "2022-03-31")!, [], day, "2026-12-22").join(" ");
    expect(write("2022-03-31")).toContain("My report, dated around March 2022, lists the variant");
    expect(write("2022-03-31")).toContain("At that time the public database ClinVar read this variant as “Uncertain significance”. Since 26 February 2024");
    expect(write(null)).toContain("My report lists the variant");
    expect(write(null)).toContain("ClinVar used to read this variant as “Uncertain significance”. Since 26 February 2024 it has read it as “Likely pathogenic”");
  });
});
