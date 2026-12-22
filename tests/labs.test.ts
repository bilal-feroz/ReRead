import { describe, expect, it } from "vitest";

import type { Snapshot } from "@/agents/facts";
import { followLabs, newestOfEachLab, tellingExplanation } from "@/agents/labs";
import { amountChanged, redline, sentences } from "@/agents/redline";
import { readRule, rulesIn } from "@/agents/rules";
import type { Submission } from "@/sources/clinvar";

import { filing } from "./filing";

const snapshot = (submissions: Submission[]) => ({ submissions }) as Snapshot;

describe("following labs", () => {
  const then = snapshot([
    filing("SCV1", "Ambry", "Uncertain significance"),
    filing("SCV2", "Invitae", "Uncertain significance"),
    filing("SCV3", "GeneDx", "Uncertain significance"),
    filing("SCV4", "Counsyl", "Uncertain significance"),
  ]);
  const now = snapshot([
    filing("SCV1", "Ambry", "Likely pathogenic", { evaluated: "2025-01-01" }),
    filing("SCV2", "Invitae", "Uncertain Significance"),
    filing("SCV3", "GeneDx", "Uncertain significance", { evaluated: "2024-05-05" }),
    filing("SCV5", "ENIGMA expert panel", "Pathogenic", { stars: 3 }),
    filing("SCV6", "Some lab", "not provided"),
  ]);

  it("tells who moved, joined, left, looked again or stayed", () => {
    const moves = Object.fromEntries(followLabs(then, now).map((row) => [row.lab, row.move]));
    expect(moves).toEqual({
      "ENIGMA expert panel": "joined",
      Ambry: "moved",
      Counsyl: "left",
      GeneDx: "reviewed",
      Invitae: "stayed",
    });
  });

  it("puts the expert panel first and leaves out filings without a reading", () => {
    const rows = followLabs(then, now);
    expect(rows[0]!.lab).toBe("ENIGMA expert panel");
    expect(rows.some((row) => row.lab === "Some lab")).toBe(false);
  });

  it("lets a lab that filed twice speak once, with its later filing", () => {
    const rows = followLabs(
      null,
      snapshot([
        filing("SCV1", "Ambry", "Uncertain significance", { evaluated: "2019-01-01" }),
        filing("SCV2", "Ambry", "Pathogenic", { evaluated: "2025-01-01" }),
      ]),
    );
    expect(newestOfEachLab(rows).map((row) => row.after!.description)).toEqual(["Pathogenic"]);
  });

  it("explains a move with the text of a lab that changed its mind", () => {
    const old = "This variant is rare. Its effect on the protein is unknown.";
    const fresh = "This variant is rare. Experiments show that the protein no longer works.";
    const rows = followLabs(
      snapshot([filing("SCV1", "Ambry", "Uncertain significance", { comment: old })]),
      snapshot([
        filing("SCV1", "Ambry", "Pathogenic", { comment: fresh }),
        filing("SCV2", "GeneDx", "Pathogenic", { comment: "Something else entirely." }),
      ]),
    );
    const told = tellingExplanation(rows, "pathogenic")!;
    expect(told.row.lab).toBe("Ambry");
    expect(told.revised).toBe(true);
    expect(told.passages[0]).toEqual({ kind: "same", text: "This variant is rare." });
  });
});

describe("proof marks", () => {
  it("does not break sentences at names of changes, decimals or initials", () => {
    const text = "The p.His1686Tyr change (c.5056C>T) scores 0.99. It was reported by J. Smith et al. in 2019. No carriers were found.";
    expect(sentences(text)).toHaveLength(3);
  });

  it("strikes and inserts words inside a sentence that was reworded", () => {
    const [passage] = redline(
      "This variant has not been reported in people with breast cancer.",
      "This variant has been reported in several people with breast cancer.",
    );
    expect(passage!.kind).toBe("edited");
    const runs = passage!.kind === "edited" ? passage!.runs : [];
    const read = (skip: string) => runs.filter((run) => run.mark !== skip).map((run) => run.text).join("").replace(/\s+/g, " ").trim();
    expect(read("add")).toBe("This variant has not been reported in people with breast cancer.");
    expect(read("cut")).toBe("This variant has been reported in several people with breast cancer.");
  });

  it("measures nothing in a text that did not change", () => {
    const text = "One sentence. Another one.";
    expect(amountChanged(redline(text, text))).toBe(0);
    expect(amountChanged(redline("", text))).toBe(1);
  });
});

describe("evidence codes", () => {
  it("reads codes with and without a changed weight", () => {
    expect(rulesIn("Criteria applied: PVS1, PM2_Supporting, PS3_Moderate, BP4").map(({ code, weight, side }) => [code, weight, side])).toEqual([
      ["PVS1", "very strong", "harm"],
      ["PM2", "supporting", "harm"],
      ["PS3", "moderate", "harm"],
      ["BP4", "supporting", "harmless"],
    ]);
  });

  it("does not see codes where there are none", () => {
    expect(rulesIn("The PMID 25741868 and exon PS5 or BP9 are not codes")).toEqual([]);
    expect(readRule("nothing")).toBeNull();
  });
});
