import { bandOf } from "@/genome/reading";
import type { Submission } from "@/sources/clinvar";

/** One lab's entry in a record, with everything a test does not care about filled in. */
export function filing(id: string, lab: string, description: string, more: Partial<Submission> = {}): Submission {
  return {
    id,
    version: 1,
    lab,
    description,
    band: bandOf(description),
    stars: 1,
    evaluated: "2022-01-01",
    first: "2020-01-01",
    comment: null,
    pmids: [],
    counted: true,
    ...more,
  };
}
