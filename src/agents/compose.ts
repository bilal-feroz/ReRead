/**
 * Turns facts into what the reader sees: a verdict, one card per agent, the
 * panels each card needs, and the questions worth asking.
 *
 * It is a pure function of the facts and a day, so moving the report date
 * rewrites everything at once. It never decides a reading, it only compares
 * the ones ClinVar published.
 */

import { AMINO_ACIDS, type AminoAcid } from "@/genome/dna";
import type { CodonChange, FrameChange } from "@/genome/effect";
import { describeExtent, type Extent } from "@/genome/extent";
import { readingOn, type Period } from "@/genome/history";
import { positionAt, type Locus } from "@/genome/locus";
import { describeLetter, nearestJunction, outsideBy, type GeneModel } from "@/genome/model";
import { BAND_LABEL, bandOf, moveBetween, plainReading, shortReading, whatItMeans, type Band, type Move } from "@/genome/reading";
import { capital, count, daysBetween, duration, inMonth, list, number, oneIn, onChromosome, onDay, withArticle } from "@/genome/say";
import type { PanelReview } from "@/sources/clingen";
import type { Frequency } from "@/sources/gnomad";
import type { Paper } from "@/sources/pubmed";
import type { ProteinMap, ProteinPart } from "@/sources/uniprot";

import { QUESTION, type AgentId, type Edit, type Facts, type Neighbour, type Neighbours, type Snapshot, type Subject } from "./facts";
import { followLabs, hasReading, isPanel, newestOfEachLab, tellingExplanation, type Explanation, type LabRow } from "./labs";
import { readRule, type Rule } from "./rules";

/** People in gnomAD v4.1: 730,947 exomes and 76,215 genomes. */
const GNOMAD_PEOPLE = 807_162;

/**
 * Even a letter that only its whole genomes cover is read in more than 100,000
 * gene copies. Far fewer means that the spot itself is hard to read.
 */
const FEW_COPIES = 75_000;

export interface Reading {
  text: string;
  band: Band;
}

export interface Verdict {
  kind: "moved" | "refined" | "same" | "later" | "unfiled";
  before: Reading | null;
  after: Reading;
  move: Move;
  /** First day of the reading in force now. */
  since: string | null;
  /** First day on today's side, if only the words have changed since. */
  crossed?: string;
  /** Nothing has moved between that day and today, not even for a while. */
  steady?: boolean;
  lines: string[];
}

export interface Prediction {
  name: string;
  /** Where it falls between "no effect" (0) and "damaging" (1), for drawing. */
  place: number;
  value: string;
  side: "harm" | "harmless" | "between";
  call: string;
  /** The stretch of the scale where the tool itself does not take a side. */
  unsure: readonly [number, number] | null;
}

export type Panel =
  | { kind: "address"; locus: Locus; gene: string | null; chr: string; position: number }
  | { kind: "extent"; extent: Extent; model: GeneModel }
  /** With the day of the report, if the reader knew it. */
  | { kind: "periods"; periods: Period[]; day: string | null }
  | { kind: "labs"; rows: LabRow[]; before: Snapshot | null; after: Snapshot; /** The day `before` is from. */ day: string }
  | { kind: "redline"; explanation: Explanation }
  | { kind: "quotes"; items: Edit["reasons"]; model: string }
  | { kind: "rules"; review: PanelReview; rules: Rule[] }
  | { kind: "codon"; codon: CodonChange; from: AminoAcid | null; to: AminoAcid | null }
  | { kind: "frame"; frame: FrameChange }
  | { kind: "splice"; locus: Locus; exon: number; side: "start" | "end"; distance: number }
  | { kind: "protein"; map: ProteinMap; residue: number; until: number | null }
  | { kind: "predictions"; items: Prediction[]; missing: string | null }
  | { kind: "people"; frequency: Frequency }
  | { kind: "nearby"; neighbours: Neighbours; same: Neighbour[] }
  | { kind: "papers"; /** All that are cited; `items` can be fewer. */ total: number; items: (Paper & { fresh: boolean; labs: number })[]; /** The reader knew the day of the report. */ dated: boolean }
  | { kind: "cautions"; items: Caution[] }
  | { kind: "questions"; items: string[] };

export interface Caution {
  title: string;
  text: string;
}

export interface Card {
  id: AgentId;
  /** The question this agent answers. */
  title: string;
  /** Its answer in a few words, for the list of agents. */
  brief: string;
  lede: string;
  panels: Panel[];
}

/** The whole reading in four sentences, for someone who reads nothing else. */
export interface Story {
  headline: string;
  changed: string;
  why: string | null;
  means: string;
  next: string;
}

export interface Composition {
  verdict: Verdict | null;
  story: Story | null;
  cards: Partial<Record<AgentId, Card>>;
}

const HARMFUL: readonly Band[] = ["pathogenic"];

/** `guessed` says that the reader was not sure of the date, so the day is one ReRead picked. */
export function compose(facts: Partial<Facts>, day: string, today: string, edit: Edit | null = null, guessed = false): Composition {
  const cards: Composition["cards"] = {};
  const verdict = verdictOf(facts, day);
  const rows = facts.history ? followLabs(pastOf(facts), facts.history.now) : [];
  const add = (card: Card | null) => {
    if (card) cards[card.id] = card;
  };
  add(locateCard(facts));
  add(historyCard(facts, guessed ? null : day));
  add(reasonsCard(facts, rows, day, edit));
  add(effectCard(facts));
  add(populationCard(facts));
  add(neighboursCard(facts));
  add(papersCard(facts, !guessed));
  add(checkCard(facts, rows, verdict, day, today));
  add(writeCard(facts, verdict, rows, day, edit));
  return { verdict, story: verdict && tellStory(facts, verdict, rows, day, guessed), cards };
}

/** The past version, if one could be read. */
function pastOf(facts: Partial<Facts>): Snapshot | null {
  return facts.past?.snapshot ?? null;
}

/* -- Verdict --------------------------------------------------------------- */

export function verdictOf(facts: Partial<Facts>, day: string): Verdict | null {
  const verdict = readVerdict(facts, day);
  const hidden = behindLabel(facts);
  if (verdict && hidden) verdict.lines.push(hidden);
  return verdict;
}

/**
 * ClinVar's label repeats the filing with the most stars. When that one is not
 * about disease, as with a panel's word on medicines, the label hides what the
 * labs say about disease. This puts it back.
 */
function behindLabel({ history }: Partial<Facts>): string | null {
  const now = history?.now;
  if (now?.band !== "other") return null;
  const bands = newestOfEachLab(followLabs(null, now)).map((row) => row.after!.band);
  const share = (band: Band) => bands.filter((item) => item === band).length;
  const most = [...bands].sort((a, b) => share(b) - share(a))[0];
  if (!most) return null;
  const labs = bands.length === 1 ? "The one lab that reads" : `Of ${number(bands.length)} labs that read`;
  const say = bands.length === 1 ? " says" : `, ${number(share(most))} say`;
  return `That label is ${/drug response/i.test(now.description) ? "about medicines" : "not about disease"}. ${labs} the change for disease${say} ${BAND_LABEL[most].toLowerCase()}.`;
}

function readVerdict({ subject, history }: Partial<Facts>, day: string): Verdict | null {
  if (!subject) return null;
  if (!history) {
    if (subject.id !== null) return null;
    return {
      kind: "unfiled",
      before: null,
      after: { text: "Nobody has filed this change", band: "none" },
      move: "none",
      since: null,
      lines: ["ClinVar has no record of it. That is common: most possible changes have never been reported."],
    };
  }
  const { periods } = history;
  const now = periods[periods.length - 1]!;
  if (periods.every((period) => period.band === "none")) {
    const { tumour } = history.now;
    return {
      kind: "unfiled",
      before: null,
      after: { text: "No reading yet", band: "none" },
      move: "none",
      since: null,
      lines: [
        tumour
          ? `ClinVar reads this change as “${tumour.toLowerCase()}” in tumours. No lab has read it as something people are born with.`
          : "ClinVar lists this change, but no lab has given a reading of it.",
      ],
    };
  }
  const after = { text: shortReading(now.description), band: now.band };
  const then = readingOn(periods, day);
  if (!then) {
    return {
      kind: "later",
      before: null,
      after,
      move: "other",
      since: now.from,
      lines: [`ClinVar had no record of this change on ${onDay(day)}. The first was opened on ${onDay(periods[0]!.from)}.`],
    };
  }
  if (then.band === "none" && now.band !== "none") {
    return {
      kind: "later",
      before: null,
      after,
      move: "other",
      since: now.from,
      lines: [`ClinVar listed this change on ${onDay(day)}, but no lab had given a reading yet. The first came on ${onDay(periods.find((period) => period.band !== "none")!.from)}.`],
    };
  }
  const before = { text: shortReading(then.description), band: then.band };
  const move = moveBetween(then.description, now.description);
  if (move === "none") {
    const otherwise = periods.some((period) => period.from > then.from && period.band !== now.band);
    return {
      kind: "same",
      before: null,
      after,
      move,
      since: now.from,
      steady: then === now,
      lines: [
        then === now
          ? `ClinVar has said the same since ${onDay(now.from)}.`
          : `ClinVar says the same today as it did on ${onDay(day)}, though ${otherwise ? "it said otherwise" : "its wording changed"} in between.`,
      ],
    };
  }
  const last = periods.findLastIndex(({ band }) => band !== now.band && band !== "none");
  const crossing = then.band === now.band ? now : periods.slice(last + 1).find(({ band }) => band === now.band)!;
  const lines = [
    crossing === now
      ? `ClinVar changed its reading on ${onDay(now.from)}.`
      : `ClinVar changed its reading on ${onDay(crossing.from)}, and has used today's wording since ${onDay(now.from)}.`,
  ];
  const between = periods.filter((period) => period.from > then.from && period.from < crossing.from && period.band !== then.band);
  if (between.length > 0) {
    const doubt = between.filter((period) => period.band === "conflicting");
    if (doubt.length > 0 && doubt.length === between.length) {
      lines.push(`Before that, labs disagreed for ${duration(doubt[0]!.from, doubt[doubt.length - 1]!.to!)}.`);
    }
  }
  const crossed = crossing === now ? undefined : crossing.from;
  return { kind: move === "same-side" ? "refined" : "moved", before, after, move, since: now.from, crossed, lines };
}

/* -- In short -------------------------------------------------------------- */

const HEADLINE: Readonly<Record<Verdict["kind"], string>> = {
  moved: "This result has changed",
  refined: "Same answer, new wording",
  same: "This result still stands",
  later: "Now there is an answer",
  unfiled: "No answer on file yet",
};

const ONCE: Readonly<Record<Band, string>> = {
  pathogenic: "this change was called harmful",
  benign: "this change was called harmless",
  uncertain: "nobody could say whether this change is harmful",
  conflicting: "labs disagreed about this change",
  other: "this change was described in other terms",
  none: "nobody had given an answer",
};

const NEXT: Readonly<Record<Verdict["kind"], string>> = {
  moved: "Show this to the clinic that ordered the test, and ask whether its own answer has changed too.",
  refined: "The clinic that ordered the test can say whether the new wording matters.",
  same: "Nothing new to ask about. The clinic can confirm that its own answer is the same.",
  later: "Ask the clinic that ordered the test whether its own answer fits this one.",
  unfiled: "Ask the lab that found this change what it makes of it.",
};

export function tellStory(facts: Partial<Facts>, verdict: Verdict, rows: readonly LabRow[], day: string, guessed: boolean): Story {
  const { kind, before, after } = verdict;
  const parts: string[] = [];
  if (before && kind === "moved") {
    // A day that ReRead picked is the last one on which the answer was another.
    parts.push(`${guessed ? "Until" : "In"} ${inMonth(day)}, ${ONCE[before.band]}.`);
    const count = facts.past ? headCount(rows, after) : null;
    parts.push(count ?? (after.band === "conflicting" ? "Today labs disagree about it." : `Today it is called ${plainReading(after.text).toLowerCase()}.`));
  } else if (kind === "same" && verdict.steady && verdict.since) {
    parts.push(`It was called ${plainReading(after.text).toLowerCase()} then, and it is called the same today. That has stood since ${inMonth(verdict.since)}.`);
  } else {
    parts.push(...verdict.lines);
  }
  return {
    headline: HEADLINE[kind],
    changed: parts.join(" "),
    why: kind === "unfiled" ? null : reasonInShort(facts, rows, after.band, day),
    means: whatItMeans(kind === "unfiled" ? "" : after.text),
    next: NEXT[kind],
  };
}

/** "Today an expert panel calls it likely harmful, and 6 of 8 labs agree." */
function headCount(rows: readonly LabRow[], after: Reading): string | null {
  const filings = newestOfEachLab(rows);
  const labs = filings.filter((row) => !row.panel);
  const share = (band: Band) => labs.filter((row) => row.after!.band === band).length;
  if (after.band === "conflicting") {
    const sides = (["pathogenic", "uncertain", "benign"] as const).filter((band) => share(band) > 0);
    if (sides.length < 2) return null;
    return `Today labs disagree: ${list(sides.map((band) => `${number(share(band))} say ${BAND_LABEL[band].toLowerCase()}`))}.`;
  }
  const word = plainReading(after.text).toLowerCase();
  const agree = share(after.band);
  const all = labs.length === 1 ? "one lab" : labs.length === 2 ? "both labs" : `all ${number(labs.length)} labs`;
  if (filings.some((row) => row.panel && row.after!.band === after.band)) {
    if (labs.length === 0) return `Today an expert panel calls it ${word}.`;
    // The panel's word is the one ClinVar shows, however many labs still say otherwise.
    if (agree < labs.length / 2) return `Today an expert panel calls it ${word}. Its word counts over that of single labs, and most of them have yet to follow.`;
    return `Today an expert panel calls it ${word}, and ${agree === labs.length ? all : `${number(agree)} of ${number(labs.length)} labs`} ${agree === 1 ? "agrees" : "agree"}.`;
  }
  if (agree === 0) return null;
  return agree === labs.length
    ? `Today ${labs.length === 1 ? "the one lab on file calls" : `${all} on file call`} it ${word}.`
    : `Today ${number(agree)} of ${number(labs.length)} labs call it ${word}.`;
}

const WEIGHT: readonly Rule["weight"][] = ["stand-alone", "very strong", "strong", "moderate", "supporting"];
/** Codes that only pass on what others have said, or only rest on a computer. */
const HEARSAY = new Set(["PP3", "BP4", "PP5", "BP6"]);

/** The strongest thing an expert panel wrote down, or else what the labs did. */
function reasonInShort({ reviews, past }: Partial<Facts>, rows: readonly LabRow[], band: Band, day: string): string | null {
  const side = band === "pathogenic" ? "harm" : band === "benign" ? "harmless" : null;
  const met = (reviews ?? [])
    .flatMap((review) => review.met.map(readRule))
    .filter((rule): rule is Rule => rule !== null && rule.side === side)
    .sort((a, b) => Number(HEARSAY.has(a.code)) - Number(HEARSAY.has(b.code)) || WEIGHT.indexOf(a.weight) - WEIGHT.indexOf(b.weight));
  if (met[0]) return `The expert panel's strongest evidence: ${met[0].text.charAt(0).toLowerCase()}${met[0].text.slice(1)}.`;
  if (!past?.snapshot) return null;
  const did = (move: LabRow["move"]) => rows.filter((row) => row.move === move && !row.panel).length;
  const [joined, moved] = [did("joined"), did("moved")];
  const steps = [
    joined > 0 ? `${count(joined, "more lab")} ${joined === 1 ? "has" : "have"} given ${joined === 1 ? "its" : "their"} answer` : "",
    moved > 0 ? `${number(moved)} ${joined > 0 ? "" : moved === 1 ? "lab " : "labs "}${moved === 1 ? "has changed its mind" : "have changed their minds"}` : "",
  ].filter(Boolean);
  // Named in full: "since then" could be taken for the day the answer was first given.
  const from = past.approximate ? past.snapshot.updated : day;
  return steps.length > 0 ? `Since ${inMonth(from)}, ${list(steps)}.` : null;
}

/* -- Where it is ----------------------------------------------------------- */

function locateCard({ subject, locus, extent }: Partial<Facts>): Card | null {
  if (!subject) return null;
  const title = QUESTION.locate;
  if (!locus) {
    // The letters are still on their way or could not be had, and then the agent itself says so.
    if (!extent && (subject.place || subject.span)) return null;
    if (!extent) return { id: "locate", title, brief: "Exact position unknown", lede: `ClinVar gives no exact position for ${subject.name}.`, panels: [] };
    const { model } = extent;
    return { id: "locate", title, brief: subject.gene ? `A large change in ${subject.gene}` : "A large change", lede: describeExtent(extent), panels: model ? [{ kind: "extent", extent, model }] : [] };
  }
  const { model, at, reference, observed } = locus;
  const position = positionAt(locus, at);
  const gene = subject.gene ?? "the genome";
  const first = model ? describeLetter(model, position) : null;
  const exons = model?.exons.length ?? 0;
  const brief =
    model && first?.exon
      ? `${gene}, exon ${first.exon} of ${exons}`
      : model && nearestJunction(model, position) && outsideBy(model, position) === 0
        ? `${gene}, beside exon ${nearestJunction(model, position)!.exon}`
        : subject.gene
          ? `In or near ${subject.gene}`
          : capital(onChromosome(locus.chr));
  const place = (() => {
    if (locus.chr === "MT" && subject.gene) return `in ${subject.gene}, part of the mitochondrial DNA`;
    if (!model || !first) return onChromosome(locus.chr);
    if (first.exon) return `in exon ${first.exon} of ${exons} in ${gene}`;
    const outside = outsideBy(model, position);
    if (outside !== 0) return `${count(Math.abs(outside), "letter")} ${outside < 0 ? "before the start" : "after the end"} of ${gene}`;
    const junction = nearestJunction(model, position);
    if (!junction) return `in ${gene}`;
    const letters = count(Math.abs(junction.distance), "letter");
    return junction.side === "start"
      ? `${letters} before exon ${junction.exon} of ${gene}`
      : `${letters} after exon ${junction.exon} of ${gene}`;
  })();

  let lede: string;
  if (reference.length === 1 && observed.length === 1) {
    lede = `One letter, ${place}. The reference genome has ${reference} there; this change makes it ${observed}.`;
  } else if (observed.length === 0) {
    lede = `${count(reference.length, "letter")}, ${reference}, ${reference.length === 1 ? "is" : "are"} missing ${place}.`;
  } else if (reference.length === 0) {
    lede = `${count(observed.length, "extra letter")}, ${observed}, ${place}.`;
  } else {
    lede = `${reference} is replaced by ${observed} ${place}.`;
  }
  const { alias, geneAsked } = subject;
  if (geneAsked) lede += ` ${geneAsked} is officially called ${subject.gene}.`;
  if (alias) {
    const here = alias.coding.startsWith("p.") ? subject.protein : subject.coding;
    lede += ` The name ${alias.coding} counts along ${alias.transcript}; on ${subject.transcript}, the transcript used here, the same change is ${here}.`;
  }
  return {
    id: "locate",
    title,
    brief,
    lede,
    panels: [{ kind: "address", locus, gene: subject.gene, chr: locus.chr, position }],
  };
}

/* -- What the record said -------------------------------------------------- */

function historyCard({ history }: Partial<Facts>, day: string | null): Card | null {
  if (!history) return null;
  const { periods, created } = history;
  const changes = periods.length - 1;
  const now = periods[periods.length - 1]!;
  const opened = `ClinVar opened this record in ${inMonth(created)}`;
  const lede =
    changes > 0
      ? `${opened}. Its reading has changed ${changes === 1 ? "once," : `${times(changes)}, most recently`} on ${onDay(now.from)}.`
      : now.band === "none"
        ? `${opened}, but no lab has given a reading since.`
        : `${opened} and has never changed its reading.`;
  const brief = changes > 0 ? `Changed ${times(changes)}, ${changes === 1 ? "in" : "last in"} ${inMonth(now.from)}` : now.band === "none" ? "No answer so far" : "Never changed";
  return { id: "history", title: QUESTION.history, brief, lede, panels: [{ kind: "periods", periods, day }] };
}

function times(value: number): string {
  return value === 1 ? "once" : value === 2 ? "twice" : `${value} times`;
}

/* -- Why the labs moved ---------------------------------------------------- */

function reasonsCard(facts: Partial<Facts>, rows: LabRow[], day: string, edit: Edit | null): Card | null {
  const { history, past, reviews } = facts;
  if (!history || !past) return null;
  const before = past.snapshot;
  const now = history.now;
  const labs = rows.filter((row) => row.after);
  const joined = rows.filter((row) => row.move === "joined");
  const moved = rows.filter((row) => row.move === "moved");
  const left = rows.filter((row) => row.move === "left");
  const parts: string[] = [];
  /** The day the old filings are from. */
  const when = before && past.approximate ? before.updated : day;

  if (rows.length === 0) {
    parts.push(now.band === "other" ? "No lab has filed a reading of it for disease." : "No lab has filed a reading of it.");
  } else if (!before) {
    parts.push(
      day < history.created
        ? `${capital(count(labs.length, "lab filing"))} ${labs.length === 1 ? "has" : "have"} come in since ${onDay(day)}.`
        : `ClinVar could not serve the version from ${onDay(day)}, so only today's ${count(labs.length, "filing")} can be shown.`,
    );
  } else {
    const then = rows.filter((row) => row.before).length;
    const changes: string[] = [];
    if (joined.length > 0) changes.push(`${number(joined.length)} joined`);
    if (moved.length > 0) changes.push(`${number(moved.length)} changed ${moved.length === 1 ? "its" : "their"} reading`);
    if (left.length > 0) changes.push(`${number(left.length)} withdrew`);
    parts.push(
      changes.length === 0
        ? labs.length === 1
          ? `The record rests on the same single filing as on ${onDay(when)}, and its reading has not changed.`
          : `The record rests on the same ${number(labs.length)} filings as on ${onDay(when)}, and none of them has changed its reading.`
        : `On ${onDay(when)} the record held ${count(then, "filing")} from labs. Today it holds ${number(labs.length)}: ${list(changes)}.`,
    );
  }
  const panel = rows.find((row) => row.panel && row.after);
  if (panel?.after?.evaluated) {
    parts.push(
      `${capital(panelName(panel.lab))} reviewed it on ${onDay(panel.after.evaluated)}, and an expert panel's reading counts over any single lab's.`,
    );
  }
  if (edit?.summary) parts.unshift(edit.summary);

  const panels: Panel[] = [];
  if (edit && edit.reasons.length > 0) panels.push({ kind: "quotes", items: edit.reasons, model: edit.model });
  const explanation = tellingExplanation(rows, now.band);
  if (explanation) panels.push({ kind: "redline", explanation });
  const review = reviews?.find((item) => item.met.length > 0);
  if (review) {
    const met = review.met.map(readRule).filter((rule): rule is Rule => rule !== null);
    if (met.length > 0) panels.push({ kind: "rules", review, rules: met });
  }
  if (rows.length > 0) panels.push({ kind: "labs", rows, before, after: now, day: when });
  const steps = before
    ? [
        joined.length > 0 ? `${count(joined.length, "lab")} joined` : "",
        moved.length > 0 ? `${number(moved.length)} changed ${moved.length === 1 ? "its mind" : "their minds"}` : "",
        left.length > 0 ? `${number(left.length)} withdrew` : "",
      ].filter(Boolean)
    : [];
  const brief =
    rows.length === 0
      ? "No lab has judged it"
      : steps.length > 0
        ? capital(list(steps))
        : `${count(labs.length, "answer")} on file, none of them new`;
  return { id: "reasons", title: QUESTION.reasons, brief, lede: parts.join(" "), panels };
}

/* -- What it does ---------------------------------------------------------- */

/** Side chains with a trait of their own that matters more than size or charge. */
const SPECIAL: Readonly<Record<string, string>> = {
  P: "puts a stiff bend in the chain",
  G: "is the smallest of all and lets the chain bend freely",
  C: "can bond to another cysteine and hold the protein in shape",
};

/** What swapping one amino acid for another changes, in physical terms. */
function compareAminoAcids(from: AminoAcid, to: AminoAcid): string {
  const ratio = to.volume / from.volume;
  const size =
    ratio > 1.4 ? "much bigger" : ratio > 1.12 ? "bigger" : ratio < 0.65 ? "much smaller" : ratio < 0.89 ? "smaller" : "about the same size";
  const name = capital(to.name);
  const [own, other] = [SPECIAL[to.letter], SPECIAL[from.letter]];
  const special = own ? ` It ${own}.` : other ? ` ${capital(from.name)} ${other}.` : "";
  return `${name} is ${size}${chemistry(from, to)}.${special}`;
}

function chemistry(from: AminoAcid, to: AminoAcid): string {
  const charge = (acid: AminoAcid) => (acid.nature === "positive" ? "positive" : acid.nature === "negative" ? "negative" : null);
  const [before, after] = [charge(from), charge(to)];
  // At body pH only some of the histidines in a protein are charged.
  const carries = (acid: AminoAcid) => (acid.letter === "H" ? "can carry" : "carries");
  if (before && before === after) {
    if (to.letter === "H") return `, and only sometimes carries the ${before} charge that ${from.name} always has`;
    if (from.letter === "H") return `, and always carries the ${before} charge that ${from.name} has only sometimes`;
    return " and has the same charge";
  }
  if (before && after) {
    return from.letter === "H" || to.letter === "H"
      ? `, and ${carries(to)} a ${after} charge where ${from.name} ${carries(from)} a ${before} one`
      : `, and turns a ${before} charge into a ${after} one`;
  }
  if (before) return `, and has no charge where ${from.name} ${carries(from)} a ${before} one`;
  if (after) return `, and ${carries(to)} a ${after} charge that ${from.name} lacks`;
  // Glycine has no side chain to speak of, so there is nothing to compare.
  if (from.letter === "G" || to.letter === "G") return "";
  if (from.nature === to.nature) return from.nature === "nonpolar" ? " and repels water just the same" : " and mixes with water just the same";
  return to.nature === "polar" ? `, and mixes with water where ${from.name} repels it` : `, and repels water where ${from.name} mixes with it`;
}

function effectCard({ subject, locus, effect }: Partial<Facts>): Card | null {
  if (!subject || !effect) return null;
  const { predictions, codon, frame, protein, decays } = effect;
  const gene = subject.gene ?? "the gene";
  const panels: Panel[] = [];
  const title = QUESTION.effect;
  let brief = "";
  let lede = "";

  const junction = locus?.model ? nearestJunction(locus.model, positionAt(locus, locus.at)) : null;
  const atSplice = Boolean(junction && junction.distance > 0 && junction.distance <= 2);
  const total = protein?.length ?? frame?.total ?? null;

  if (frame && frame.untilStop !== null && locus && (locus.observed.length - locus.reference.length) % 3 !== 0) {
    brief = "It scrambles the protein from there on";
    const by = locus.observed.length - locus.reference.length;
    const amount = Math.abs(by);
    lede =
      `Cells read a gene three letters at a time. ${by > 0 ? `${capital(count(amount, "extra letter"))} ${amount === 1 ? "shifts" : "shift"}` : `Losing ${count(amount, "letter")} shifts`} ` +
      `every codon that follows, and ${frame.untilStop === 0 ? "the next one is a stop" : `a stop comes ${count(frame.untilStop, "residue")} later`}. ` +
      `${number(frame.kept)} of ${number(frame.total)} residues are still made as usual.`;
    if (decays) lede += " Because the stop comes so early in the message, cells usually destroy it before making any protein.";
    panels.push({ kind: "frame", frame });
    if (protein) panels.push({ kind: "protein", map: protein, residue: frame.residue, until: frame.residue + frame.untilStop });
  } else if (atSplice && junction && locus) {
    brief = "It breaks a splice site, a cutting mark in the gene";
    lede =
      `Before a cell reads ${gene}, it cuts out the stretches between exons. The two letters ${junction.side === "start" ? "just before" : "just after"} an exon mark where to cut, ` +
      `and they are almost always ${junction.side === "start" ? "AG" : "GT"}. This change breaks that mark at exon ${junction.exon}.`;
    panels.push({ kind: "splice", locus, ...junction });
  } else if (codon) {
    const from = AMINO_ACIDS[codon.from] ?? null;
    const to = AMINO_ACIDS[codon.to] ?? null;
    const home = homeOf(protein, codon.number);
    brief =
      codon.to === "*"
        ? "It ends the protein too early"
        : codon.number === 1
          ? "It breaks the start signal"
          : codon.from === codon.to
            ? "The protein stays the same"
            : codon.from === "*"
              ? "The protein runs on too long"
              : from && to
                ? `Swaps ${from.name} for ${to.name} in the protein`
                : "It changes the protein";
    if (codon.to === "*") {
      lede = `Codon ${number(codon.number)} changes from ${codon.before} to ${codon.after}, which means stop. `;
      lede += total
        ? `The protein ends there, ${count(total - codon.number + 1, "residue")} short of its usual ${number(total)}.`
        : "The protein ends there.";
      if (decays) lede += " Because the stop comes so early in the message, cells usually destroy it before making any protein.";
    } else if (codon.number === 1) {
      lede = `Codon 1 is ATG, the signal to start building the protein. This change makes it ${codon.after}, so the cell may start in the wrong place or not at all.`;
    } else if (codon.from === codon.to) {
      lede = `${codon.before} and ${codon.after} both mean ${from?.name ?? "the same amino acid"}, so the protein stays the same.`;
    } else if (codon.from === "*") {
      lede = `Codon ${number(codon.number)} is where the protein should stop. ${codon.after} means ${to?.name}, so the cell reads on past the end.`;
    } else if (from && to) {
      lede =
        `Codon ${number(codon.number)} changes from ${codon.before} to ${codon.after}, so the protein gets ${to.name} where it usually has ${from.name}. ` +
        compareAminoAcids(from, to);
      if (home && home.end > home.start) lede += ` The spot lies in ${partName(home.name)}.`;
    }
    panels.push({ kind: "codon", codon, from, to });
    if (protein) {
      panels.push({ kind: "protein", map: protein, residue: codon.number, until: codon.to === "*" ? codon.number : null });
    }
  } else if (frame) {
    const stop = frame.swap?.gained.indexOf("*") ?? -1;
    lede = inStep(frame);
    brief = stop >= 0 ? "It ends the protein too early" : frame.swap && !frame.swap.lost && !frame.swap.gained ? "The protein stays the same" : "It changes a few building blocks of the protein";
    if (decays) lede += " Because the stop comes so early in the message, cells usually destroy it before making any protein.";
    panels.push({ kind: "frame", frame });
    if (protein) panels.push({ kind: "protein", map: protein, residue: frame.residue, until: stop < 0 ? null : frame.residue + stop });
  } else {
    lede = elsewhere(subject, locus, predictions?.consequence ?? null);
    brief = "It lies outside the protein's code";
    if (!locus?.model || lede.includes("could not be read")) brief = "The effect could not be worked out";
    else if (!locus.model.cds) brief = "It is in a gene that makes RNA, not protein";
    else if (lede.startsWith("The change crosses")) brief = "It crosses the edge of an exon";
    if (junction && locus && Math.abs(junction.distance) <= 20) panels.push({ kind: "splice", locus, ...junction });
  }

  const items = predictionsOf(effect.predictions);
  if (items.length > 0 || effect.missing) panels.push({ kind: "predictions", items, missing: effect.missing ?? null });
  return { id: "effect", title, brief, lede: lede.trim(), panels };
}

/** A change of several letters that leaves the rest of the protein in step. */
function inStep({ residue, total, swap }: FrameChange): string {
  const at = `at residue ${number(residue)}`;
  if (!swap) return `The protein differs from residue ${number(residue)} on.`;
  const { lost, gained } = swap;
  const named = (letters: string) => (letters.length === 1 ? AMINO_ACIDS[letters]?.name : null) ?? count(letters.length, "amino acid");
  if (gained.includes("*")) {
    const end = residue + gained.indexOf("*");
    return `The new letters spell a stop at codon ${number(end)}. The protein ends there, ${count(total - end + 1, "residue")} short of its usual ${number(total)}.`;
  }
  if (!lost && !gained) return "The new letters spell the same amino acids, so the protein stays the same.";
  if (!gained) return `The missing letters come in threes, so the rest of the protein is still read correctly. It loses ${named(lost)} ${at}.`;
  if (!lost) return `The extra letters come in threes, so the rest of the protein is still read correctly. It gains ${named(gained)} ${at}.`;
  const [from, to] = [AMINO_ACIDS[lost], AMINO_ACIDS[gained]];
  if (from && to) return `Only one amino acid changes: the protein gets ${to.name} ${at}, where it usually has ${from.name}. ${compareAminoAcids(from, to)}`;
  return `The rest of the protein is still read correctly. ${capital(count(lost.length, "amino acid"))} ${at} ${lost.length === 1 ? "gives" : "give"} way to ${count(gained.length, "other")}.`;
}

/** What can be said when no codon and no reading frame could be worked out. */
function elsewhere({ gene, consequence: filed }: Subject, locus: Locus | null | undefined, predicted: string | null): string {
  const called = predicted ? ` Ensembl calls it ${withArticle(predicted)}.` : filed ? ` ClinVar lists it as ${withArticle(filed)}.` : "";
  if (!locus?.model) return `The gene's own letters could not be read, so this rests on others.${called}`;
  const { model, at, reference } = locus;
  if (!model.cds) return `${gene} does not spell a protein. What it makes is used as RNA.${called}`;
  const [first, last] = [at, at + Math.max(reference.length, 1) - 1].map((index) => describeLetter(model, positionAt(locus, index)));
  if (first!.exon !== last!.exon) {
    return `The change crosses the edge of exon ${first!.exon ?? last!.exon} of ${gene}, where the cell cuts its copy of the gene and joins the pieces.${called}`;
  }
  return first!.codon
    ? `The change falls in codon ${number(first!.codon.number)} of ${gene}, but the letters of the protein's code could not be read.${called}`
    : `The change lies outside the part of ${gene} that spells the protein.${called}`;
}

/** The part of the protein a residue belongs to: a folded domain says more than a stretch that binds something. */
function homeOf(map: ProteinMap | null, residue: number): ProteinPart | undefined {
  const rank = (part: ProteinPart) => (part.kind === "domain" || part.name === "DNA binding" ? 0 : 1);
  return map?.parts
    .filter((part) => residue >= part.start && residue <= part.end)
    .sort((a, b) => rank(a) - rank(b) || a.end - a.start - (b.end - b.start))[0];
}

function partName(name: string): string {
  // UniProt writes "8 X 22 AA approximate tandem repeats".
  const [, many, long, kind] = /^(\d+) X (\d+) AA (.+)$/.exec(name) ?? [];
  if (kind) return `a stretch of ${many} ${kind}, each ${long} residues long`;
  if (/^(interaction with|required for|disordered)/i.test(name)) {
    return `the region for ${name.replace(/^required for /i, "").replace(/^interaction with/i, "binding")}`;
  }
  // "Protein kinase" is an ordinary word at the start of a line there, "Tudor" is a name.
  const plain = /^(?!Tudor|Rieske|Kunitz|Rossmann)[A-Z][a-z]{4,}(?= |$)/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
  return `the ${plain} domain`.replace(/domain domain$/i, "domain");
}

/** Computer predictions on one scale, using each tool's own published cut-offs. */
function predictionsOf(predictions: NonNullable<Facts["effect"]["predictions"]> | null): Prediction[] {
  if (!predictions) return [];
  const { alphaMissense, sift, polyphen, cadd, splice } = predictions;
  const items: Prediction[] = [];
  if (alphaMissense) {
    const { score } = alphaMissense;
    items.push({
      name: "AlphaMissense",
      place: score,
      value: score.toFixed(2),
      side: score > 0.564 ? "harm" : score < 0.34 ? "harmless" : "between",
      call: alphaMissense.call,
      unsure: [0.34, 0.564],
    });
  }
  if (sift) {
    // SIFT runs the other way: low scores mean damaging, with the line at 0.05.
    const harm = sift.call.startsWith("deleterious");
    items.push({
      name: "SIFT",
      place: harm ? 1 - Math.min(1, sift.score / 0.05) * 0.4 : 0.6 - (Math.max(0, sift.score - 0.05) / 0.95) * 0.6,
      value: sift.score.toFixed(2),
      side: harm ? "harm" : "harmless",
      call: sift.call,
      unsure: null,
    });
  }
  if (polyphen) {
    const side = /probably/.test(polyphen.call) ? "harm" : /possibly/.test(polyphen.call) ? "between" : "harmless";
    items.push({ name: "PolyPhen-2", place: polyphen.score, value: polyphen.score.toFixed(2), side, call: polyphen.call, unsure: [0.446, 0.908] });
  }
  if (cadd !== null) {
    items.push({
      name: "CADD",
      place: Math.min(1, cadd / 40),
      value: cadd.toFixed(1),
      side: cadd >= 25.3 ? "harm" : cadd <= 22.7 ? "harmless" : "between",
      call: `top ${(100 * 10 ** (-cadd / 10)).toFixed(cadd >= 20 ? 1 : 0)}% of all changes`,
      unsure: [22.7 / 40, 25.3 / 40],
    });
  }
  if (splice && splice.score >= 0.1) {
    items.push({
      name: "SpliceAI",
      place: splice.score,
      value: splice.score.toFixed(2),
      side: splice.score >= 0.5 ? "harm" : splice.score >= 0.2 ? "between" : "harmless",
      call: splice.effect,
      unsure: [0.2, 0.5],
    });
  }
  return items;
}

/* -- Who carries it -------------------------------------------------------- */

/** Whether gnomAD read far fewer copies than it does elsewhere. Y chromosomes are fewer to begin with. */
function hardlyRead({ population, subject }: Partial<Facts>): boolean {
  return population !== undefined && population !== "absent" && population.total < FEW_COPIES && subject?.place?.chr !== "Y";
}

function populationCard(facts: Partial<Facts>): Card | null {
  const { population, subject } = facts;
  if (!population) return null;
  const title = QUESTION.population;
  if (population === "absent") {
    return {
      id: "population",
      title,
      brief: `Not seen in ${number(GNOMAD_PEOPLE)} people`,
      lede: `Nobody in gnomAD, a collection of DNA from ${number(GNOMAD_PEOPLE)} people, is known to carry it. Harmful changes are nearly always rare, but most rare changes are harmless.`,
      panels: [],
    };
  }
  const { count: hits, total, homozygotes, hemizygotes = 0, ancestries } = population;
  const top = ancestries.filter((item) => item.count >= 5)[0];
  let lede = `gnomAD found it in ${number(hits)} of ${number(total)} gene copies, about ${oneIn(hits, total)}.`;
  if (top && top.id !== "remaining" && top.count / top.total > (2 * hits) / total) {
    lede += ` It is most common in people of ${top.label} ancestry, at ${oneIn(top.count, top.total)}.`;
  }
  if (homozygotes > 0) lede += ` ${capital(count(homozygotes, "person", "people"))} ${homozygotes === 1 ? "carries" : "carry"} two copies.`;
  if (hemizygotes > 0 && subject?.place?.chr === "X") {
    lede += ` ${capital(count(hemizygotes, "person", "people"))} with only one X chromosome ${hemizygotes === 1 ? "has" : "have"} it on that one.`;
  }
  if (hardlyRead(facts)) lede += " Elsewhere it reads more than 100,000 copies, so this spot is hard to read and the number says little.";
  const brief = hardlyRead(facts) ? "Hard to tell at this spot" : hits === 0 ? "Not seen" : `${capital(oneIn(hits, total))} gene copies`;
  return { id: "population", title, brief, lede, panels: [{ kind: "people", frequency: population }] };
}

/* -- What is known next door ----------------------------------------------- */

/** Other changes to the same amino acid. */
function sameResidue(neighbours: Neighbours, residue: number | null): Neighbour[] {
  if (residue === null) return [];
  return neighbours.items.filter((item) => {
    const number = /^p\.\(?[A-Z][a-z]{2}(\d+)(?!\d)(?!fs|=|_)/.exec(item.protein ?? "")?.[1];
    return number !== undefined && Number(number) === residue && !item.protein!.endsWith("=");
  });
}

function neighboursCard({ subject, neighbours, effect }: Partial<Facts>): Card | null {
  if (!neighbours || !subject) return null;
  const title = QUESTION.neighbours;
  const { items } = neighbours;
  const letters = neighbours.to - neighbours.from + 1;
  if (items.length === 0) {
    return { id: "neighbours", title, brief: "No other change on file", lede: `ClinVar lists no other change in the ${number(letters)} letters around it.`, panels: [] };
  }
  const harmful = items.filter((item) => HARMFUL.includes(item.band)).length;
  const uncertain = items.filter((item) => item.band === "uncertain" || item.band === "conflicting").length;
  const some = (value: number, none: string) => (value === 0 ? `${none} is` : `${number(value)} ${value === 1 ? "is" : "are"}`);
  let lede = `ClinVar lists ${count(items.length, "other change")} in the ${number(letters)} letters around it. ${some(harmful, "None")} read as harmful and ${some(uncertain, "none")} still unsettled.`;
  const same = effect?.codon && effect.codon.from !== effect.codon.to ? sameResidue(neighbours, effect.codon.number) : [];
  if (same.length > 0) {
    const bad = same.filter((item) => HARMFUL.includes(item.band)).length;
    lede += ` ${capital(count(same.length, "of them hits", "of them hit"))} the same amino acid`;
    lede +=
      same.length === 1
        ? `, and it is ${bad === 1 ? "" : "not "}read as harmful.`
        : `, ${bad === 0 ? "none" : bad === same.length ? "all" : number(bad)} read as harmful.`;
  }
  const brief = `${count(items.length, "other change")}, ${harmful === 0 ? "none" : number(harmful)} harmful`;
  return { id: "neighbours", title, brief, lede, panels: [{ kind: "nearby", neighbours, same }] };
}

/* -- What the labs cite ---------------------------------------------------- */

function papersCard({ papers, past, history, reviews }: Partial<Facts>, dated: boolean): Card | null {
  if (!papers || !history) return null;
  const title = QUESTION.papers;
  if (papers.items.length === 0) {
    return { id: "papers", title, brief: "None cited", lede: "No lab has cited a published study for this change.", panels: [] };
  }
  const before = past?.snapshot ? new Set(past.snapshot.pmids) : null;
  const items = papers.items
    .map((paper) => ({ ...paper, fresh: before ? !before.has(paper.id) : false, labs: papers.citedBy[paper.id] ?? 0 }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || b.labs - a.labs || b.published.localeCompare(a.published));
  const all = new Set([...history.now.pmids, ...(reviews ?? []).flatMap((review) => review.pmids)]);
  const fresh = before ? [...all].filter((id) => !before.has(id)).length : 0;
  let lede = `The filings cite ${count(papers.total, "study", "studies")}.`;
  if (before && past?.snapshot) {
    const when = onDay(past.approximate ? past.snapshot.updated : past.day);
    lede +=
      fresh === 0
        ? ` ${papers.total === 1 ? "It was" : "All of them were"} already cited on ${when}.`
        : ` ${number(fresh)} ${fresh === 1 ? "was" : "were"} not in the record on ${when}.`;
  }
  const brief = `${count(papers.total, "study", "studies")}${fresh > 0 ? `, ${number(fresh)} new` : ""}`;
  return { id: "papers", title, brief, lede, panels: [{ kind: "papers", total: papers.total, items, dated }] };
}

/* -- What doesn't fit ------------------------------------------------------ */

function checkCard(
  facts: Partial<Facts>,
  rows: LabRow[],
  verdict: Verdict | null,
  day: string,
  today: string,
): Card | null {
  if (!verdict || !facts.subject) return null;
  const items = cautionsFor(facts, rows, verdict, day, today);
  return {
    id: "check",
    title: QUESTION.check,
    brief: items.length === 0 ? "Nothing found" : `${capital(count(items.length, "thing"))} to keep in mind`,
    lede:
      items.length === 0
        ? "Nothing in these records contradicts the reading."
        : `${capital(count(items.length, "thing"))} to keep in mind before leaning on this reading.`,
    panels: items.length > 0 ? [{ kind: "cautions", items }] : [],
  };
}

export function cautionsFor(
  facts: Partial<Facts>,
  rows: readonly LabRow[],
  verdict: Verdict,
  day: string,
  today: string,
): Caution[] {
  const { history, past, effect, population } = facts;
  const items: Caution[] = [];
  const now = history?.now;
  if (now) {
    const filings = newestOfEachLab(rows);
    const against = filings.filter((row) => row.after!.band !== now.band && !row.panel);
    const panel = filings.find((row) => row.panel);
    if (panel && against.length > 0) {
      const groups = groupByReading(against);
      items.push({
        title: `${count(against.length, "lab still differs", "labs still differ")}`,
        text: `${groups}. The expert panel's reading takes precedence, but the evidence is not seen the same way everywhere.`,
      });
    }
    if (now.band === "conflicting") {
      const groups = groupByReading(filings);
      items.push({
        title: "The labs do not agree",
        text: `${groups}. ClinVar does not pick a side, and neither does ReRead.`,
      });
    } else if (now.stars === 1 && filings.length <= 2) {
      items.push({
        title: "This rests on one lab",
        text: `Only ${filings[0]?.lab ?? "one lab"} has filed a reading with its criteria. A second opinion could change it.`,
      });
    } else if (now.stars === 0 && filings.length > 0) {
      items.push({
        title: "No criteria were given",
        text: "The filings behind this reading do not say which rules were used, so ClinVar gives it no stars.",
      });
    }
    const changed = verdict.crossed ?? verdict.since;
    if (changed && verdict.kind !== "same" && daysBetween(changed, today) < 120) {
      items.push({
        title: "The reading is new",
        text: `It changed ${duration(changed, today)} ago. Labs that disagree may not have responded yet.`,
      });
    }
    const latest = now.submissions.filter((item) => hasReading(item) && item.evaluated).map((item) => item.evaluated!).sort().at(-1);
    if (latest && daysBetween(latest, today) > 4 * 365) {
      items.push({
        title: "Nobody has looked at it lately",
        text: `The newest filing was evaluated in ${inMonth(latest)}. Evidence published since then is not in it.`,
      });
    }
    const special = /low penetrance|risk (allele|factor)|drug response|affects|association|protective/i.exec(now.description);
    if (now.band === "other" && filings.length > 0) {
      items.push({
        title: "The label is not the whole story",
        text: `ClinVar shows “${now.description}” because that filing has the most stars, and it is not about disease. About disease, ${groupByReading(filings)}.`,
      });
    } else if (now.band === "other") {
      items.push({
        title: "The reading is not about disease",
        text: `ClinVar's wording is “${now.description}”. It does not say that the change causes a disease, or that it is harmless.`,
      });
    } else if (special) {
      items.push({
        title: "The reading comes with a qualifier",
        text: `ClinVar's full wording is “${now.description}”. The part about ${special[0].toLowerCase()} changes what it means for a person, and is worth asking about.`,
      });
    }
  }

  const predictions = predictionsOf(effect?.predictions ?? null).filter((item) => item.name !== "SpliceAI");
  const harm = predictions.filter((item) => item.side === "harm");
  const harmless = predictions.filter((item) => item.side === "harmless");
  if (harm.length > 0 && harmless.length > 0) {
    items.push({
      title: "The computer predictions disagree",
      text: `${list(harm.map((item) => item.name))} ${harm.length === 1 ? "points" : "point"} to harm, ${list(harmless.map((item) => item.name))} to no effect. Labs count such predictions as weak evidence either way.`,
    });
  }
  const splice = effect?.predictions?.splice;
  if (splice && splice.score >= 0.2 && effect?.codon) {
    items.push({
      title: "It may also disturb splicing",
      text: `SpliceAI gives ${withArticle(splice.effect)} score of ${splice.score.toFixed(2)}, ${count(Math.abs(splice.distance), "letter")} away. Scores from 0.2 up are worth a closer look, so ${effect.codon.from === effect.codon.to ? "it may matter even though it leaves the protein's code alone" : "what it does to the protein may not be the whole story"}.`,
    });
  }
  if (hardlyRead(facts) && population && population !== "absent") {
    items.push({
      title: "gnomAD could hardly read this spot",
      text: `It got a clear view of only ${number(population.total)} gene copies here, against more than 100,000 almost everywhere else. Spots like this also produce false finds, so how common the change is remains open.`,
    });
  } else if (population && population !== "absent") {
    const share = population.count / population.total;
    if (now && now.band === "pathogenic" && share > 0.001) {
      items.push({
        title: "It is common for a harmful change",
        text: `At ${oneIn(population.count, population.total)} gene copies, it would be too common for a severe disease caused by a single copy. Changes this frequent usually matter only when both copies carry one, or raise a risk without deciding it.`,
      });
    }
    const european = population.ancestries.find((item) => item.id === "nfe");
    if (european && european.total / population.total > 0.6 && share < 0.0001) {
      items.push({
        title: "Rarity is less certain outside Europe",
        text: `${Math.round((100 * european.total) / population.total)}% of the gene copies behind this count come from people of European ancestry. A change can look rare simply because few people from its home population were sequenced.`,
      });
    }
  }
  if (past?.approximate && past.snapshot && past.day === day) {
    items.push({
      title: "The past version is the nearest one, not the exact one",
      text: `ClinVar could not serve the version from ${onDay(day)}. The labs are compared with version ${past.snapshot.version}, of ${onDay(past.snapshot.updated)}. The reading itself comes from ClinVar's own list of dates and is exact.`,
    });
  }
  if (facts.subject?.place?.chr === "MT") {
    items.push({
      title: "It matters how many mitochondria carry it",
      text: "A cell holds hundreds to thousands of copies of this DNA, and the change can be in all of them or in a few. That share can differ between blood and muscle, and it decides much of what the change does.",
    });
  }
  if (verdict.kind === "unfiled" || now?.band === "none") {
    items.push({
      title: "No reading is not good news or bad news",
      text: "It only means no lab has published one. If it was found in a test, the lab that found it has its own reading and can be asked for it.",
    });
  }
  return items;
}

/** "the ENIGMA expert panel", but plain "CFTR2". */
function panelName(lab: string): string {
  return /panel$/i.test(lab) ? `the ${lab.replace(/^the /i, "")}` : lab;
}

/** "Fulgent Genetics and Ambry Genetics say uncertain significance; OMIM says pathogenic" */
function groupByReading(rows: readonly LabRow[]): string {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const reading = shortReading(row.after!.description).toLowerCase();
    groups.set(reading, [...(groups.get(reading) ?? []), row.lab]);
  }
  return [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([reading, labs]) => {
      const names = [...new Set(labs)];
      const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
      return `${list(shown)} ${names.length === 1 ? "says" : "say"} ${reading}`;
    })
    .join("; ");
}

/* -- What to ask ----------------------------------------------------------- */

export function questionsFor(facts: Partial<Facts>, verdict: Verdict, rows: readonly LabRow[], day: string): string[] {
  const { subject } = facts;
  const change = [subject?.gene, subject?.coding].filter(Boolean).join(" ");
  const panel = rows.find((row) => row.panel && row.after);
  switch (verdict.kind) {
    case "unfiled":
      return [
        `Which lab found ${change}, and how does it read the change?`,
        "Will that lab file its reading in ClinVar, so that others can add what they know?",
        "Would testing my relatives show whether it travels with the disease in my family?",
      ];
    case "later":
    case "same": {
      const settled = verdict.after.band === "pathogenic" || verdict.after.band === "benign";
      if (settled) {
        const later = verdict.kind === "later";
        return [
          `ClinVar ${later ? "now" : "still"} reads ${change} as ${verdict.after.text.toLowerCase()}. Does your lab agree?`,
          `Has what you would recommend for this change moved on since my report${later ? "" : ", even though the reading has not"}?`,
          "How would you tell me if the reading ever changed?",
        ];
      }
      return [
        `When will ${change} be looked at again, and how will I hear about it?`,
        "Would testing my relatives, or another kind of test, help settle what it means?",
        "Until it is settled, should my care be based on my family history instead?",
      ];
    }
    default: {
      // A day that ReRead picked because the reading changed on the next one.
      const lastDay = facts.past?.chosen === "last-change" && facts.past.day === day;
      const earlier = !lastDay ? `on ${onDay(day)}` : verdict.crossed ? `until ${onDay(day)}` : "before that";
      const first = `ClinVar has read ${change} as ${verdict.after.text.toLowerCase()} since ${verdict.since ? onDay(verdict.since) : "recently"}, and as ${verdict.before?.text.toLowerCase()} ${earlier}. Has your lab changed its reading too?`;
      const evidence = panel
        ? `Do you follow ${panelName(panel.lab)}, or do you weigh the evidence differently?`
        : "Which new evidence do you find most convincing, and which least?";
      if (verdict.after.band === "pathogenic") {
        return [
          first,
          evidence,
          "Does this change which checks or treatments I should be offered?",
          "Should my relatives be offered a test for this exact change?",
        ];
      }
      if (verdict.after.band === "benign") {
        return [
          first,
          evidence,
          "Were any of my checks or treatments chosen because of the earlier reading?",
          "If this change is harmless, is there still an unexplained risk in my family?",
        ];
      }
      return [
        first,
        evidence,
        "Were any decisions about my care based on the earlier reading, and do they still stand?",
        "Has anyone in my family been tested or advised because of it?",
      ];
    }
  }
}

function writeCard(
  facts: Partial<Facts>,
  verdict: Verdict | null,
  rows: LabRow[],
  day: string,
  edit: Edit | null,
): Card | null {
  if (!verdict || !facts.subject) return null;
  const lede =
    verdict.kind === "moved" || verdict.kind === "refined"
      ? "Nobody is sure to tell you when a reading changes: labs and clinics each have their own rules for it. These are fair questions for the clinic that ordered the test, or for a genetic counsellor."
      : "These are fair questions for the clinic that ordered the test, or for a genetic counsellor.";
  const items = edit?.questions.length ? edit.questions : questionsFor(facts, verdict, rows, day);
  return { id: "write", title: QUESTION.write, brief: `${capital(count(items.length, "question"))} and a letter`, lede, panels: [{ kind: "questions", items }] };
}

/** A letter someone can print, complete and send. `day` is null when the date of the report is not known. */
export function letterFor(facts: Partial<Facts>, verdict: Verdict, questions: readonly string[], day: string | null, today: string): string[] {
  const { subject, history } = facts;
  if (!subject) return [];
  const gene = subject.geneAsked ? `${subject.geneAsked} (officially ${subject.gene})` : subject.gene;
  const change = [gene, subject.coding].filter(Boolean).join(" ");
  const protein = subject.protein ? ` (${subject.protein})` : "";
  const lines = [
    onDay(today),
    "To the laboratory or clinic that issued my genetic test report",
    subject.alias
      ? `My report${day ? `, dated around ${inMonth(day)},` : ""} lists the variant ${gene} ${subject.alias.coding}. On transcript ${subject.transcript} the same change is ${subject.coding}${protein}.`
      : `My report${day ? `, dated around ${inMonth(day)},` : ""} lists the variant ${change}${protein}, on transcript ${subject.transcript ?? "not stated"}.`,
  ];
  if (history) {
    const { before, after } = verdict;
    const since = verdict.since ? onDay(verdict.since) : null;
    const source = `(record ${subject.accession}.${history.now.version}, review status: ${history.now.reviewStatus})`;
    if (verdict.kind === "unfiled") lines.push(`The public database ClinVar lists this variant ${source}, but gives no reading of it for inherited disease.`);
    else if (!before) lines.push(`The public database ClinVar reads this variant as “${after.text}” ${source}.`);
    else if (day) {
      lines.push(`At that time the public database ClinVar read this variant as “${before.text}”. Since ${since ?? "then"} it has read it as “${after.text}” ${source}.`);
    } else {
      const now = since ? `Since ${since} it has read it` : "Now it reads it";
      lines.push(`The public database ClinVar used to read this variant as “${before.text}”. ${now} as “${after.text}” ${source}.`);
    }
  } else {
    lines.push("I could not find this variant in the public database ClinVar.");
  }
  lines.push("Please tell me whether your own classification has changed, and send me an amended report if it has. I would also like to ask:");
  // By now the letter has said what ClinVar reads, and has asked for the lab's own reading.
  const rest = questions.filter((question) => !question.startsWith("ClinVar "));
  lines.push(...rest.map((question, index) => `${index + 1}. ${question}`));
  lines.push("Thank you.");
  return lines;
}

/* -- Colour of a letter in time -------------------------------------------- */

/** The band the change had on a day, for painting it on the molecule. */
export function bandOn(facts: Partial<Facts>, day: string): Band {
  if (!facts.history) return "none";
  return readingOn(facts.history.periods, day)?.band ?? "none";
}

export { bandOf, isPanel };
