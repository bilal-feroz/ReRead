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
  /** What the gene is, for someone who has never heard its name. */
  gene: string;
  what: string;
  /** Its reading in that month and today, and both in plain words. */
  then: Band;
  now: Band;
  was: string;
  is: string;
}

/** The start page shows the first four. */
export const FEATURED: readonly Featured[] = [
  { id: "531444", query: "BRCA1 c.5056C>T", since: "2022-03", label: "BRCA1 c.5056C>T", gene: "BRCA1", what: "Breast cancer gene", then: "uncertain", now: "pathogenic", was: "Uncertain", is: "Likely harmful" },
  { id: "141228", query: "TP53 c.784G>A", since: "2022-06", label: "TP53 c.784G>A", gene: "TP53", what: "Tumour suppressor gene", then: "uncertain", now: "benign", was: "Uncertain", is: "Likely harmless" },
  { id: "42644", query: "MYBPC3 c.26-2A>G", since: "2022-06", label: "MYBPC3 c.26-2A>G", gene: "MYBPC3", what: "Heart muscle gene", then: "pathogenic", now: "uncertain", was: "Harmful", is: "Uncertain" },
  { id: "15333", query: "HBB c.20A>T", since: "2022-06", label: "Sickle cell, HBB", gene: "HBB", what: "Sickle cell gene", then: "conflicting", now: "pathogenic", was: "Labs disagree", is: "Harmful" },
  { id: "52865", query: "BRCA2 c.9538C>T", since: "2022-06", label: "BRCA2 c.9538C>T", gene: "BRCA2", what: "Breast cancer gene", then: "uncertain", now: "benign", was: "Uncertain", is: "Harmless" },
  { id: "17677", query: "BRCA1 c.5266dup", since: "2022-06", label: "BRCA1 5382insC", gene: "BRCA1", what: "Breast cancer gene", then: "pathogenic", now: "pathogenic", was: "Harmful", is: "Harmful" },
];
