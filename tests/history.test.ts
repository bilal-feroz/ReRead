import { describe, expect, it } from "vitest";

import { dayToCompare, lastDayItDiffered, periodsOf, readingOn } from "@/genome/history";

const periods = periodsOf({
  created: "2018-03-26",
  description: "Uncertain significance",
  past: [
    { description: "Pathogenic", until: "2019-02-17" },
    { description: "Pathogenic/Likely pathogenic", until: "2026-05-07" },
  ],
});

describe("the life of a reading", () => {
  it("lays past readings end to end, without a gap or an overlap", () => {
    expect(periods.map(({ from, to, band }) => [from, to, band])).toEqual([
      ["2018-03-26", "2019-02-17", "pathogenic"],
      ["2019-02-18", "2026-05-07", "pathogenic"],
      ["2026-05-08", null, "uncertain"],
    ]);
  });

  it("gives the reading of a day, including the first and the last day of each", () => {
    expect(readingOn(periods, "2018-03-25")).toBeNull();
    expect(readingOn(periods, "2018-03-26")?.description).toBe("Pathogenic");
    expect(readingOn(periods, "2019-02-17")?.description).toBe("Pathogenic");
    expect(readingOn(periods, "2019-02-18")?.description).toBe("Pathogenic/Likely pathogenic");
    expect(readingOn(periods, "2026-05-08")?.band).toBe("uncertain");
    expect(readingOn(periods, "2030-01-01")?.band).toBe("uncertain");
  });

  it("compares with the last day that differed, or else with one a few years ago", () => {
    expect(dayToCompare(periods, "2026-12-22")).toEqual({ day: "2026-05-07", chosen: "last-change" });
    const steady = (created: string) => periodsOf({ created, description: "Benign", past: [] });
    expect(dayToCompare(steady("2015-06-29"), "2026-12-22")).toEqual({ day: "2023-12-22", chosen: "some-years" });
    expect(dayToCompare(steady("2025-11-02"), "2026-12-22").day).toBe("2025-11-02");
    expect(dayToCompare(steady("2015-06-29"), "2028-02-29").day).toBe("2025-03-01");
  });

  it("starts a leap day right", () => {
    const [, second] = periodsOf({ created: "2020-01-01", description: "Benign", past: [{ description: "Likely benign", until: "2020-02-28" }] });
    expect(second!.from).toBe("2020-02-29");
  });

  it("ignores a past reading that ended before the record was made", () => {
    const only = periodsOf({ created: "2020-01-01", description: "Benign", past: [{ description: "Pathogenic", until: "2019-01-01" }] });
    expect(only).toHaveLength(1);
  });

  it("carries on when ClinVar only writes the same reading differently", () => {
    // CHEK2 c.470T>C, as ClinVar lists it.
    const conflict = "Conflicting classifications of pathogenicity";
    const chek2 = periodsOf({
      created: "2013-04-04",
      description: `${conflict}; risk factor`,
      past: [
        { description: `${conflict}, not provided, risk factor`, until: "2017-06-30" },
        { description: `${conflict}, risk factor`, until: "2019-08-13" },
        { description: conflict, until: "2020-06-12" },
        { description: `${conflict}, risk factor`, until: "2022-03-16" },
      ],
    });
    expect(chek2.map(({ from, to }) => [from, to])).toEqual([
      ["2013-04-04", "2019-08-13"],
      ["2019-08-14", "2020-06-12"],
      ["2020-06-13", null],
    ]);
    expect(chek2[2]!.description).toBe(`${conflict}; risk factor`);
  });

  it("finds the last day the record stood on another side", () => {
    expect(lastDayItDiffered(periods)).toBe("2026-05-07");
  });

  it("does not count a change of wording, or a time without any reading, as another side", () => {
    const steady = periodsOf({
      created: "2015-01-01",
      description: "Pathogenic",
      past: [
        { description: "not provided", until: "2016-01-01" },
        { description: "Likely pathogenic", until: "2020-01-01" },
      ],
    });
    expect(lastDayItDiffered(steady)).toBeNull();
  });
});
