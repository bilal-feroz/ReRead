import { describe, expect, it } from "vitest";

import { spread, versionOn } from "@/agents/versions";
import type { VariantRecord } from "@/sources/clinvar";

/** A record with one version per month from January 2018, of which ClinVar can only serve some. */
function archive(total: number, refused: (version: number) => boolean = () => false) {
  const updated = (version: number) => {
    const month = version - 1;
    return `${2018 + Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, "0")}-10`;
  };
  const asked: number[] = [];
  const make = (version: number) => ({ version, updated: updated(version), submissions: [], pmids: [] }) as unknown as VariantRecord;
  const now = { ...make(total), created: "2018-01-10", snapshot: make(total) };
  const fetch = async (version: number) => {
    asked.push(version);
    if (refused(version)) throw new Error("not served");
    return make(version);
  };
  return { now, fetch, asked };
}

describe("finding the version of a day", () => {
  it("finds the exact one among many with few requests", async () => {
    const { now, fetch, asked } = archive(90);
    const { snapshot, approximate } = await versionOn(now as never, "2021-06-30", fetch);
    expect(snapshot!.updated).toBe("2021-06-10");
    expect(approximate).toBe(false);
    expect(asked.length).toBeLessThanOrEqual(20);
    expect(new Set(asked).size).toBe(asked.length);
  });

  it("asks for nothing when today's version was already live", async () => {
    const { now, fetch, asked } = archive(12);
    const { snapshot, approximate } = await versionOn(now as never, "2026-01-01", fetch);
    expect([snapshot!.version, approximate, asked.length]).toEqual([12, false, 0]);
  });

  it("has nothing for a day before the record was made", async () => {
    const { now, fetch } = archive(12);
    expect((await versionOn(now as never, "2017-01-01", fetch)).snapshot).toBeNull();
  });

  it("takes the nearest one and says so when the right one cannot be served", async () => {
    const { now, fetch } = archive(20, (version) => version < 8);
    const { snapshot, approximate } = await versionOn(now as never, "2018-03-30", fetch);
    expect(snapshot!.version).toBe(8);
    expect(approximate).toBe(true);
  });

  it("says so when none can be served", async () => {
    const { now, fetch } = archive(6, () => true);
    expect(await versionOn(now as never, "2018-03-30", fetch)).toMatchObject({ snapshot: null, approximate: true });
  });

  it("is not misled by a version that carries an earlier date than the one before it", async () => {
    // A lab filed for version 3 and withdrew again, so version 4 is dated by an older filing.
    const dates = ["2019-01-10", "2020-01-10", "2021-02-10", "2020-01-10", "2021-08-10", "2022-06-10"];
    const make = (version: number) => ({ version, updated: dates[version - 1], submissions: [], pmids: [] }) as unknown as VariantRecord;
    const now = { ...make(6), created: "2019-01-10", snapshot: make(6) };
    const found = await versionOn(now as never, "2020-12-31", async (version) => make(version));
    expect([found.snapshot!.version, found.approximate]).toEqual([2, false]);
  });

  it("spreads its first look evenly", () => {
    expect(spread([1, 2, 3], 5)).toEqual([1, 2, 3]);
    const picked = spread(Array.from({ length: 50 }, (_, i) => i), 5);
    expect(picked).toEqual([5, 15, 25, 35, 45]);
  });
});
