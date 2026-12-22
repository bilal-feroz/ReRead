/**
 * The life of a reading: what a ClinVar record said, from when until when, and
 * what a past version says that today's does not.
 */

import { bandOf, sameReading, type Band } from "./reading";

export interface Period {
  description: string;
  band: Band;
  /** First day, as YYYY-MM-DD. */
  from: string;
  /** Last day, or null for the reading in force today. */
  to: string | null;
}

/**
 * Lays a record's past readings end to end. ClinVar stores each with the last
 * day it was in place, so each one starts where the one before it stopped. A
 * reading that was only written down differently carries on.
 */
export function periodsOf(record: {
  created: string;
  description: string;
  past: readonly { description: string; until: string }[];
}): Period[] {
  const periods: Period[] = [];
  const add = (description: string, from: string, to: string | null) => {
    const last = periods.at(-1);
    if (last && sameReading(last.description, description)) Object.assign(last, { description, to });
    else periods.push({ description, band: bandOf(description), from, to });
  };
  let from = record.created;
  for (const { description, until } of record.past) {
    // Some records carry a reading dated before the record itself; the record's date wins.
    if (until < from) continue;
    add(description, from, until);
    from = dayAfter(until);
  }
  add(record.description, from, null);
  return periods;
}

function dayAfter(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** The reading in force on a day, or null if the variant was not in ClinVar yet. */
export function readingOn(periods: readonly Period[], day: string): Period | null {
  if (periods.length === 0 || day < periods[0]!.from) return null;
  return periods.find((period) => period.to === null || day <= period.to) ?? null;
}

/** How far back to look when no date was given and the reading never changed. */
const YEARS_BACK = 3;

/** The day to compare today with when nobody gave one: the last that differed, or one a few years ago. */
export function dayToCompare(periods: readonly Period[], today: string): { day: string; chosen: "last-change" | "some-years" } {
  const differed = lastDayItDiffered(periods);
  if (differed) return { day: differed, chosen: "last-change" };
  const back = new Date(`${today}T00:00:00Z`);
  back.setUTCFullYear(back.getUTCFullYear() - YEARS_BACK);
  const earlier = back.toISOString().slice(0, 10);
  const first = periods[0]?.from ?? today;
  return { day: earlier > first ? earlier : first, chosen: "some-years" };
}

/**
 * The most recent day on which the record stood on another side than today, if
 * there ever was one. Times when no lab had given a reading do not count.
 */
export function lastDayItDiffered(periods: readonly Period[]): string | null {
  const today = periods[periods.length - 1];
  if (!today) return null;
  for (let i = periods.length - 2; i >= 0; i -= 1) {
    const { band, to } = periods[i]!;
    if (band !== today.band && band !== "none") return to;
  }
  return null;
}
