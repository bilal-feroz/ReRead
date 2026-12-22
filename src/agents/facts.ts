/**
 * What the agents hand over. Everything the interface shows is built from these
 * facts, on the reader's machine, by ordinary code; the server never sends
 * finished sentences about a person's variant that cannot be traced to one.
 */

import type { CodonChange, FrameChange } from "@/genome/effect";
import type { Extent } from "@/genome/extent";
import type { Period } from "@/genome/history";
import type { Locus } from "@/genome/locus";
import type { Band } from "@/genome/reading";
import type { PanelReview } from "@/sources/clingen";
import type { Submission } from "@/sources/clinvar";
import type { Predictions } from "@/sources/ensembl";
import type { Frequency } from "@/sources/gnomad";
import type { SourceName } from "@/sources/http";
import type { Paper } from "@/sources/pubmed";
import type { ProteinMap } from "@/sources/uniprot";

export type AgentId =
  | "locate"
  | "history"
  | "reasons"
  | "effect"
  | "population"
  | "neighbours"
  | "papers"
  | "check"
  | "write";

/** The one question each agent answers. */
export const QUESTION: Readonly<Record<AgentId, string>> = {
  locate: "Where is it?",
  history: "What did it say before?",
  reasons: "Why do labs say so?",
  effect: "What does it do?",
  population: "How common is it?",
  neighbours: "What is known nearby?",
  papers: "Which studies back it?",
  check: "What doesn’t fit?",
  write: "What should I ask?",
};

export interface Subject {
  /** ClinVar variation number, or null when nobody has filed this change. */
  id: string | null;
  accession: string | null;
  name: string;
  gene: string | null;
  geneName: string | null;
  transcript: string | null;
  coding: string | null;
  protein: string | null;
  type: string;
  consequence: string | null;
  rsid: string | null;
  /** The name it was asked for by, when that counts along another transcript. */
  alias?: { coding: string; transcript: string } | null;
  /** The gene's name in the question, when its official one is another: old reports say GBA for GBA1. */
  geneAsked?: string | null;
  place: { chr: string; position: number; ref: string; alt: string } | null;
  span: { chr: string; start: number; stop: number; bound?: "least" | "most" } | null;
}

/** One version of the ClinVar record. */
export interface Snapshot {
  version: number;
  updated: string;
  description: string;
  band: Band;
  reviewStatus: string;
  stars: number;
  evaluated: string | null;
  /** What the record says about the change in tumours, when it says something. */
  tumour?: string | null;
  submissions: Submission[];
  pmids: string[];
}

export interface History {
  created: string;
  periods: Period[];
  now: Snapshot;
}

export interface Past {
  /** The day that was asked about. */
  day: string;
  /** Why that day: it was asked for, it is the last day the reading was different, or it is a few years back. */
  chosen: "asked" | "last-change" | "some-years";
  /** The version in force that day. Null when ClinVar cannot serve it. */
  snapshot: Snapshot | null;
  /** True when the nearest version ClinVar could serve is not the one in force that day. */
  approximate: boolean;
  /** Versions that were opened to find it. */
  read: { version: number; updated: string }[];
}

export interface Effect {
  predictions: Predictions | null;
  /** Why the predictions are missing, when Ensembl was asked and did not deliver. */
  missing?: string;
  /** The codon before and after, when one letter changes inside the coding part. */
  codon: CodonChange | null;
  frame: FrameChange | null;
  /**
   * Whether the new stop comes early enough that cells usually destroy the
   * message instead of making a short protein. Null when there is no new stop.
   */
  decays: boolean | null;
  protein: ProteinMap | null;
}

export interface Neighbour {
  id: string;
  name: string;
  coding: string | null;
  protein: string | null;
  band: Band;
  stars: number;
  /** First and last changed letter, as places in the locus letters. */
  first: number;
  last: number;
}

export interface Neighbours {
  /** First and last place among the locus letters that was looked up. */
  from: number;
  to: number;
  total: number;
  items: Neighbour[];
}

export interface Papers {
  /** How many studies are cited altogether; `items` holds the most telling ones. */
  total: number;
  items: Paper[];
  /** For each paper, how many labs cite it today. */
  citedBy: Record<string, number>;
}

export interface Facts {
  subject: Subject;
  locus: Locus | null;
  /** Stands in for the locus when the change is too long to draw letter by letter. */
  extent: Extent;
  history: History | null;
  past: Past;
  reviews: PanelReview[];
  effect: Effect;
  population: Frequency | "absent";
  neighbours: Neighbours;
  papers: Papers;
}

export interface Choice {
  id: string;
  name: string;
  gene: string | null;
  coding: string | null;
  protein: string | null;
  description: string;
  band: Band;
  /** The transcripts along which the record has the name in the question, when its title has another. */
  along?: string[];
}

/** The change a name means on its gene's main transcript, when nobody has filed that one. */
export interface MainName {
  gene: string;
  transcript: string;
  change: string;
}

/** Claude's contribution, when a key is set: wording and emphasis, never a reading. */
export interface Edit {
  summary: string;
  reasons: { text: string; quote: string; lab: string; submission: string }[];
  questions: string[];
  model: string;
}

type FactEvent = { [K in keyof Facts]: { type: "fact"; key: K; value: Facts[K] } }[keyof Facts];

export type ReadEvent =
  | { type: "plan"; agents: { id: AgentId; task: string }[]; mode: "rules" | "claude" }
  | { type: "agent"; id: AgentId; state: "working" | "done" | "failed"; note: string }
  | {
      type: "call";
      call: number;
      agent: AgentId;
      source: SourceName;
      what: string;
      url: string | null;
      state: "open" | "ok" | "failed";
      ms: number;
    }
  | FactEvent
  | { type: "choices"; asked: string; items: Choice[]; main?: MainName }
  | { type: "edit"; edit: Edit }
  | { type: "stop"; reason: "not-found" | "failed"; message: string }
  | { type: "end"; ms: number };

/** An event with the moment it happened, in milliseconds from the start. */
export type Timed = ReadEvent & { t: number };
