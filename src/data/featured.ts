/**
 * Real variants to start from, each with a plausible report date. A copy of
 * each reading ships with the app, so the examples work even when a public
 * database is down; the copy says when it was made.
 */
import type { Band } from "@/genome/reading";

export interface Featured {
  /** ClinVar variation number, also the name of the saved copy. */
  id: string;
  query: string;
  /** Month of the imagined report. */
  since: string;
  label: string;
  story: string;
  /** Its reading in that month, and today. */
  then: Band;
  now: Band;
}

export const FEATURED: readonly Featured[] = [
  { id: "531444", query: "BRCA1 c.5056C>T", since: "2022-03", label: "BRCA1 c.5056C>T", story: "Uncertain, now likely harmful", then: "uncertain", now: "pathogenic" },
  { id: "141228", query: "TP53 c.784G>A", since: "2022-06", label: "TP53 c.784G>A", story: "Uncertain, now likely harmless", then: "uncertain", now: "benign" },
  { id: "42644", query: "MYBPC3 c.26-2A>G", since: "2022-06", label: "MYBPC3 c.26-2A>G", story: "Harmful, now uncertain", then: "pathogenic", now: "uncertain" },
  { id: "52865", query: "BRCA2 c.9538C>T", since: "2022-06", label: "BRCA2 c.9538C>T", story: "Read four ways in 11 years", then: "uncertain", now: "benign" },
  { id: "17677", query: "BRCA1 c.5266dup", since: "2022-06", label: "BRCA1 5382insC", story: "One extra letter, still harmful", then: "pathogenic", now: "pathogenic" },
  { id: "15333", query: "HBB c.20A>T", since: "2022-06", label: "Sickle cell, HBB", story: "Labs disagreed, now harmful", then: "conflicting", now: "pathogenic" },
];
