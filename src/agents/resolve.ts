/** From what someone typed to one variant, a short list to pick from, or an honest no. */

import { aminoAcid, CODONS, reverseComplement } from "@/genome/dna";
import { codonCount, positionOf, type KnownModel } from "@/genome/model";
import { genomicName, placeAt, placeOf, sameChange, type Letters, type Place } from "@/genome/place";
import type { Query } from "@/genome/query";
import { capital, chromosome, number } from "@/genome/say";
import { currentRecord, currentRecords, sameAccession, search, summaries, type Summary, type VariantRecord } from "@/sources/clinvar";
import { predict, type Predictions } from "@/sources/ensembl";
import { SourceError } from "@/sources/http";
import { bundledModel } from "@/sources/reference";

import type { Choice, MainName, Subject } from "./facts";
import { forwardLetters, geneNamed, messageOf, type Call } from "./genome";

export type Resolved =
  /** `geneAsked` is the gene's name in the question, when its official one is another. */
  | { kind: "record"; record: VariantRecord; geneAsked?: string }
  /** A real change in a real gene that nobody has filed in ClinVar. */
  | { kind: "unfiled"; subject: Subject }
  /** With `main`, the name also means a change that nobody has filed, so ReRead cannot tell which one is asked about. */
  | { kind: "choices"; items: Choice[]; main?: MainName }
  | { kind: "none"; message: string };

/** Most records opened to see whether they know the change by the name in the question. */
const MOST_OPENED = 6;

/** Most choices offered. */
const MOST_OFFERED = 24;

/** Said whenever a position leads nowhere: the likeliest reason is a report that counts along the older genome. */
const COUNTED_ON = "ReRead counts on GRCh38. Older reports often count on GRCh37, where the same letter has another number.";

/** Letters searched on both sides of a longer change, which ClinVar may have filed at the other end of a repeat. */
const REPEAT = 30;

export async function resolve(query: Query, call: Call, signal?: AbortSignal): Promise<Resolved> {
  switch (query.kind) {
    case "variation":
      return byId(query.id);
    case "rsid":
      return byRsid(query.id);
    case "position":
      return byPosition(query);
    case "change":
      return byChange(query);
    default:
      return { kind: "none", message: "ReRead needs one variant to look up." };
  }

  async function byId(id: string): Promise<Resolved> {
    const record = await call("ClinVar", `record ${id}`, () => currentRecord(id, signal));
    return record
      ? { kind: "record", record }
      : { kind: "none", message: `ClinVar has no variation numbered ${id}. It may have been merged or withdrawn.` };
  }

  async function find(term: string, what: string, limit = 40): Promise<Summary[]> {
    const ids = await call("ClinVar", what, () => search(term, limit, signal));
    if (ids.length === 0) return [];
    return call("ClinVar", ids.length === 1 ? "1 matching record" : `${ids.length} matching records`, () =>
      summaries(ids, signal),
    );
  }

  async function pick(found: readonly Summary[], message = ""): Promise<Resolved> {
    const items = plain(found);
    if (items.length === 0) return { kind: "none", message };
    if (items.length === 1) return byId(items[0]!.id);
    return { kind: "choices", items: items.slice(0, MOST_OFFERED).map(toChoice) };
  }

  /** Records can mention a number that belongs to another change, so the one it belongs to has to carry it. */
  async function byRsid(rsid: string): Promise<Resolved> {
    const found = await find(rsid, `variants with ${rsid}`);
    return pick(found.filter((item) => item.rsids.includes(rsid)), `ClinVar has nothing filed under ${rsid}.`);
  }

  async function byPosition(at: Extract<Query, { kind: "position" }>): Promise<Resolved> {
    const { chr, start, stop, ref, alt } = at;
    const where = `${chromosome(chr)}, position ${number(start)}`;
    if (!ref || !alt) {
      const found = await find(`${chr}[chr] AND ${stop > start ? `${start}:${stop}` : start}[chrpos38]`, `variants at ${where}`);
      return pick(
        found.filter((item) => item.span && item.span.stop - item.span.start < 50),
        `ClinVar has nothing filed at ${where}. ${COUNTED_ON}`,
      );
    }
    const place = await placeAt(chr, { position: start, ref, alt }, forwardLetters(chr, call, signal));
    if (!place) return { kind: "none", message: `${ref} to ${alt} is not a change.` };
    const same = await filedAt(place);
    return same.length > 0 ? pick(same) : byEnsembl(genomicName(chr, place), `${where}, ${ref} to ${alt}`, place);
  }

  /** The records of exactly this change, whatever name they carry. */
  async function filedAt({ chr, position, ref, alt }: Place): Promise<Summary[]> {
    const margin = ref.length === 1 && alt.length === 1 ? 0 : REPEAT;
    const [low, high] = [position - margin, position + ref.length - 1 + margin];
    const found = await find(
      `${chr}[chr] AND ${high > low ? `${low}:${high}` : low}[chrpos38]`,
      `records at position ${number(position)} of ${chromosome(chr)}`,
      300,
    );
    return found.filter((item) => item.single && item.spdi && sameChange(item.spdi, { position, ref, alt }));
  }

  async function byChange(asked: Extract<Query, { kind: "change" }>): Promise<Resolved> {
    const { change } = asked;
    const known = bundledModel(asked.gene, asked.transcript);
    const gene = known?.gene ?? asked.gene;
    const shown = `${gene ?? asked.transcript} ${change}`;
    const found = await find(gene ? `${gene}[gene] AND "${change}"` : `"${asked.transcript}:${change}"`, shown);

    // ClinVar files a gene under its official name only, and reports are full of older ones.
    const named = !known && gene && found.length === 0 ? await geneNamed(gene, call, signal) : null;
    if (gene && named && named.gene !== gene) return renamed(gene, await byChange({ ...asked, gene: named.gene }));

    // Genes can overlap, and then a record of the other one is found too.
    const inGene = found.filter((item) => item.gene === gene);
    const items = plain(inGene.length > 0 ? inGene : found);
    const isProtein = change.startsWith("p.");
    const transcript = asked.transcript ?? known?.transcript ?? null;
    const titled = items.filter((item) =>
      isProtein
        ? means(item.protein, change)
        : item.coding === change && (!transcript || !item.transcript || sameAccession(item.transcript, transcript)),
    );
    if (titled.length > 0) return pick(titled);

    // No title has it. A name without a transcript counts along the gene's main one,
    // where its place in the genome settles whether the change is filed under another name.
    const model = known ?? named ?? (gene && found.length > 0 ? await geneNamed(gene, call, signal) : null);
    const main = model && (!asked.transcript || sameAccession(asked.transcript, model.transcript)) ? model : null;
    let misfit: string | null = null;
    let place: Place | null = null;
    if (main && !isProtein) {
      const letters = forwardLetters(main.chr, call, signal);
      misfit = await misfitIn(main, change, letters);
      if (!misfit) place = await placeOf(main, change, letters);
      const same = place ? await filedAt(place) : [];
      if (same.length > 0) return pick(same);
    }

    // The report may also count along another transcript. The records themselves list every name.
    const called = await calledSo(items, change, asked.transcript);
    const own = called.filter(({ record, along }) =>
      isProtein
        ? sameAccession(record.transcript, main?.transcript ?? null) && means(record.protein, change)
        : along.some((transcript) => sameAccession(transcript, main?.transcript ?? null)),
    );
    const others = own.length > 0 ? own : called;
    if (main && others.length > 0 && own.length === 0 && (place || (isProtein && (await fitsProtein(main, change))))) {
      const { gene, transcript } = main;
      const choices = others.map(({ record, along }) => ({ ...toChoice(items.find((item) => item.id === record.id)!), along }));
      return { kind: "choices", items: choices, main: { gene, transcript, change } };
    }
    if (others.length === 1) return { kind: "record", record: others[0]!.record };
    if (others.length > 1) return pick(items.filter((item) => others.some(({ record }) => record.id === item.id)));

    if (main && place) return { kind: "unfiled", subject: subjectIn(main, change, place) };
    if (misfit) return { kind: "none", message: misfit };
    if (isProtein) {
      return {
        kind: "none",
        message: `ClinVar has nothing filed for ${shown}. Try the coding name, which starts with “c.” and is usually printed beside it.`,
      };
    }
    const on = asked.transcript ?? model?.transcript;
    return on
      ? byEnsembl(`${on}:${change}`, shown)
      : { kind: "none", message: `ReRead knows no gene for a protein called ${gene}.` };
  }

  /** The records that list a name, and the transcripts they list it for. */
  async function calledSo(items: readonly Summary[], change: string, transcript: string | null) {
    if (items.length === 0) return [];
    const ids = items.slice(0, MOST_OPENED).map((item) => item.id);
    const records = await call("ClinVar", "the other names of these records", () => currentRecords(ids, signal));
    return records.flatMap((record) => {
      const along = record.names
        .map((name) => name.split(":"))
        .filter(([on, said = ""]) => means(said, change) && (change.startsWith("p.") || !transcript || sameAccession(on, transcript)))
        .map(([on]) => on!);
      return along.length > 0 ? [{ record, along }] : [];
    });
  }

  /** Whether a gene's main protein has the amino acid that a protein name starts from. */
  async function fitsProtein(model: KnownModel, change: string): Promise<boolean> {
    const [, from = "", residue] = /^p\.\(?([A-Z][a-z]{2})(\d+)/.exec(change) ?? [];
    const message = residue ? await messageOf(model, call, signal) : null;
    const codon = message?.slice(3 * Number(residue) - 3, 3 * Number(residue));
    return Boolean(codon && CODONS[codon] === aminoAcid(from)?.letter);
  }

  /** Ensembl knows every transcript, and which gene lies at a position. */
  async function byEnsembl(name: string, shown: string, known?: Place): Promise<Resolved> {
    let found: Predictions | null;
    try {
      found = await call("Ensembl", `the place of ${shown}`, () => predict(name, signal));
    } catch (error) {
      if (error instanceof SourceError && error.reason === "refused") {
        const why = /does not match reference allele/i.test(error.said)
          ? `${capital(shown)} does not match the reference genome: the letter it starts from is not the one found there.`
          : `ReRead could not find the place of ${shown}.`;
        return { kind: "none", message: `${why} ${known ? COUNTED_ON : "Check the name against the report."}` };
      }
      throw error;
    }
    const place = known ?? (found?.span ? await placeOn(found.span) : null);
    if (!found || !place) {
      const message = known
        ? `ClinVar has nothing filed for ${shown}, and no gene is known there. ${COUNTED_ON}`
        : `Nothing could be found for ${shown}.`;
      return { kind: "none", message };
    }
    const same = known ? [] : await filedAt(place);
    if (same.length > 0) return pick(same);
    const { transcript, gene, protein, consequence } = found;
    const coding = found.coding ?? name.split(":")[1]!;
    return {
      kind: "unfiled",
      subject: {
        ...unfiledAt(place),
        name: `${transcript}(${gene ?? "?"}):${coding}`,
        gene,
        geneName: bundledModel(gene)?.name ?? null,
        transcript,
        coding,
        protein,
        consequence,
      },
    };
  }

  async function placeOn({ chr, start, stop, alleles }: NonNullable<Predictions["span"]>): Promise<Place | null> {
    const [ref = "", alt = ""] = alleles.split("/").map((letters) => letters.replace("-", ""));
    // For letters that are put in, Ensembl gives the two between which they go.
    const position = ref ? start : stop;
    return placeAt(chr, { position, ref, alt }, forwardLetters(chr, call, signal));
  }
}

/** Keeps the name the reader knows the gene by. */
function renamed(geneAsked: string, answer: Resolved): Resolved {
  if (answer.kind === "record") return { ...answer, geneAsked };
  return answer.kind === "unfiled" ? { ...answer, subject: { ...answer.subject, geneAsked } } : answer;
}

/** Only the records of one change at one place, if there are any. */
function plain(items: readonly Summary[]): Summary[] {
  const single = items.filter((item) => item.single);
  return single.length > 0 ? single : [...items];
}

/** Whether a name says the same as the one in the question, which may cut a frameshift short. */
function means(name: string | null, asked: string): boolean {
  if (name === asked) return true;
  const start = asked.slice(0, -2);
  return asked.endsWith("fs") && Boolean(name?.startsWith(start)) && /^(?:[A-Z][a-z]{2})?fs/.test(name!.slice(start.length));
}

function toChoice(item: Summary): Choice {
  const { id, name, gene, coding, protein, description, band } = item;
  return { id, name, gene, coding, protein, description, band };
}

/** What is known of a change that has no record, from its place alone. */
function unfiledAt(place: Place) {
  const { chr, position, ref, alt } = place;
  return {
    id: null,
    accession: null,
    type: ref.length === 1 && alt.length === 1 ? "single nucleotide variant" : "small change",
    rsid: null,
    place,
    span: { chr, start: position, stop: position + ref.length - 1 },
  };
}

function subjectIn(model: KnownModel, change: string, place: Place): Subject {
  return {
    ...unfiledAt(place),
    name: `${model.transcript}(${model.gene}):${change}`,
    gene: model.gene,
    geneName: model.name ?? null,
    transcript: model.transcript,
    coding: change,
    // Worked out from the letters a moment later.
    protein: null,
    consequence: null,
  };
}

/** Why a change cannot be in this gene, or null if it can. */
async function misfitIn(model: KnownModel, change: string, letters: Letters): Promise<string | null> {
  const parts = /^c\.([*-]?\d+(?:[+-]\d+)?)(?:_([*-]?\d+(?:[+-]\d+)?))?(?:([ACGT])>[ACGT]$)?/.exec(change);
  if (!parts) return null;
  const [, first, last, expected] = parts;
  for (const label of [first, last]) {
    if (label && positionOf(model, label) === null) {
      return `${model.gene} has no letter c.${label}. Its protein code ends at c.${codonCount(model) * 3}.`;
    }
  }
  if (!expected) return null;
  const position = positionOf(model, first!)!;
  const there = await letters(position, position);
  const found = model.strand === 1 ? there : reverseComplement(there);
  if (found === expected) return null;
  return `${model.gene} has ${found} at c.${first}, not ${expected}. Check the name against the report. Some older reports count the letters from another starting point.`;
}
