import { describe, expect, it } from "vitest";

import { readName } from "@/genome/name";
import { count, duration, endOfMonth, inMonth, list, onDay, oneIn, shortDay } from "@/genome/say";

describe("dates and numbers in words", () => {
  it("writes days and months", () => {
    expect([onDay("2023-02-02"), shortDay("2023-02-02"), inMonth("2023-02-02")]).toEqual(["2 February 2023", "2 Feb 2023", "February 2023"]);
  });

  it("takes the last day of a month, but never a day to come", () => {
    expect(endOfMonth("2024-02", "2026-12-22")).toBe("2024-02-29");
    expect(endOfMonth("2026-12", "2026-12-22")).toBe("2026-12-22");
  });

  it("counts time", () => {
    expect(duration("2024-01-01", "2024-01-13")).toBe("12 days");
    expect(duration("2024-01-01", "2024-06-01")).toBe("5 months");
    expect(duration("2022-01-01", "2025-03-01")).toBe("3 years and 2 months");
    expect(duration("2022-01-01", "2023-01-01")).toBe("1 year");
  });

  it("counts things", () => {
    expect([count(1, "lab"), count(1204, "lab"), count(2, "study", "studies")]).toEqual(["1 lab", "1,204 labs", "2 studies"]);
    expect([list([]), list(["a"]), list(["a", "b"]), list(["a", "b", "c"])]).toEqual(["", "a", "a and b", "a, b and c"]);
    expect(oneIn(3, 1130)).toBe("1 in 377");
  });
});

describe("names of variants", () => {
  it.each([
    ["NM_007294.4(BRCA1):c.5056C>T (p.His1686Tyr)", ["NM_007294.4", "BRCA1", "c.5056C>T", "p.His1686Tyr"]],
    ["NM_000256.3(MYBPC3):c.26-2A>G", ["NM_000256.3", "MYBPC3", "c.26-2A>G", null]],
    ["NM_000518.5(HBB):c.20A>T (p.Glu7Val)", ["NM_000518.5", "HBB", "c.20A>T", "p.Glu7Val"]],
    ["GRCh38/hg38 17q21.31(chr17:43044295-43125483)x1", [null, null, null, null]],
  ])("%s", (name, [transcript, gene, coding, protein]) => {
    expect(readName(name)).toEqual({ transcript, gene, coding, protein });
  });
});
