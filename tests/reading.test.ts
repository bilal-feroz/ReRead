import { describe, expect, it } from "vitest";

import { bandOf, moveBetween, plainReading, sameReading, shortReading, starsOf, whatItMeans } from "@/genome/reading";

describe("bandOf", () => {
  it.each([
    ["Pathogenic", "pathogenic"],
    ["Likely pathogenic", "pathogenic"],
    ["Pathogenic/Likely pathogenic", "pathogenic"],
    ["Pathogenic/Likely pathogenic/Pathogenic, low penetrance", "pathogenic"],
    ["Pathogenic; drug response", "pathogenic"],
    ["Likely pathogenic/Likely risk allele", "pathogenic"],
    ["Uncertain significance", "uncertain"],
    ["Uncertain significance/Uncertain risk allele", "uncertain"],
    ["Uncertain significance; association", "uncertain"],
    ["Benign", "benign"],
    ["Benign/Likely benign; other", "benign"],
    ["Conflicting classifications of pathogenicity", "conflicting"],
    ["Conflicting interpretations of pathogenicity", "conflicting"],
    ["Conflicting classifications of pathogenicity; risk factor", "conflicting"],
    ["Pathogenic; Benign", "conflicting"],
    ["drug response", "other"],
    ["risk factor", "other"],
    ["not provided", "none"],
    ["no classification for the single variant", "none"],
    ["no classifications from unflagged records", "none"],
    ["", "none"],
    [null, "none"],
  ])("reads %j as %s", (text, band) => {
    expect(bandOf(text)).toBe(band);
  });
});

describe("plainReading", () => {
  it.each([
    ["Pathogenic", "Harmful"],
    ["Likely pathogenic", "Likely harmful"],
    ["Pathogenic/Likely pathogenic", "Harmful or likely harmful"],
    ["Pathogenic, low penetrance", "Harmful, low penetrance"],
    ["Uncertain significance", "Uncertain"],
    ["Conflicting classifications of pathogenicity", "Labs disagree"],
    ["Conflicting classifications of pathogenicity; risk factor", "Labs disagree, risk factor"],
    ["Benign/Likely benign", "Harmless or likely harmless"],
    ["drug response", shortReading("drug response")],
  ])("puts %j as %j, without softening it", (official, plain) => {
    expect(plainReading(official)).toBe(plain);
  });

  it("claims 90% only for the likely ones", () => {
    expect(whatItMeans("Likely pathogenic")).toContain("90%");
    expect(whatItMeans("Likely benign")).toContain("90%");
    for (const other of ["Pathogenic", "Benign", "Pathogenic/Likely pathogenic", "Uncertain significance"]) expect(whatItMeans(other)).not.toContain("90%");
  });
});

describe("starsOf", () => {
  it.each([
    ["practice guideline", 4],
    ["reviewed by expert panel", 3],
    ["criteria provided, multiple submitters, no conflicts", 2],
    ["criteria provided, conflicting classifications", 1],
    ["criteria provided, single submitter", 1],
    ["no assertion criteria provided", 0],
    ["no classification provided", 0],
    [undefined, 0],
  ])("gives %j %i stars", (text, stars) => {
    expect(starsOf(text)).toBe(stars);
  });
});

describe("moveBetween", () => {
  it.each([
    ["Uncertain significance", "Likely pathogenic", "towards-harm"],
    ["Uncertain significance", "Benign", "towards-harmless"],
    ["Pathogenic", "Uncertain significance", "into-doubt"],
    ["Pathogenic", "Conflicting classifications of pathogenicity", "into-conflict"],
    ["Conflicting classifications of pathogenicity", "Uncertain significance", "out-of-conflict"],
    ["Likely pathogenic", "Pathogenic", "same-side"],
    ["Pathogenic", "Pathogenic", "none"],
    ["Pathogenic", "not provided", "other"],
  ])("from %s to %s is %s", (before, after, move) => {
    expect(moveBetween(before, after)).toBe(move);
  });
});

it("shortens only the wording that repeats itself", () => {
  expect(shortReading("Conflicting classifications of pathogenicity")).toBe("Conflicting classifications");
  expect(shortReading("Pathogenic/Likely pathogenic")).toBe("Pathogenic/likely pathogenic");
  expect(shortReading("Uncertain significance")).toBe("Uncertain significance");
  expect(shortReading("Conflicting classifications of pathogenicity; risk factor")).toBe("Conflicting classifications, risk factor");
  expect(shortReading("Pathogenic; Benign")).toBe("Conflicting classifications");
});

describe("sameReading", () => {
  it.each([
    ["Conflicting classifications of pathogenicity, risk factor", "Conflicting classifications of pathogenicity; risk factor", true],
    ["Conflicting interpretations of pathogenicity", "Conflicting classifications of pathogenicity", true],
    ["Conflicting classifications of pathogenicity, not provided", "Conflicting classifications of pathogenicity", true],
    ["Likely pathogenic", "likely pathogenic", true],
    ["Conflicting classifications of pathogenicity", "Conflicting classifications of pathogenicity; risk factor", false],
    ["Pathogenic", "Pathogenic, low penetrance", false],
    ["Pathogenic", "Pathogenic/Likely pathogenic", false],
    ["not provided", "Benign", false],
  ])("%s and %s: %s", (one, other, same) => {
    expect(sameReading(one, other)).toBe(same);
    expect(sameReading(other, one)).toBe(same);
  });
});
