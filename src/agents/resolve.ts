/** From what someone typed to one variant, a short list to pick from, or an honest no. */

import { codonCount, positionOf } from "@/genome/model";
import type { Query } from "@/genome/query";
import { currentRecord, search, summaries, type Summary, type VariantRecord } from "@/sources/clinvar";
import { predict, type Predictions } from "@/sources/ensembl";
import { SourceError } from "@/sources/http";
import { bundledLetters, bundledModel, modelOf, type KnownModel } from "@/sources/reference";

import type { Choice, Subject } from "./facts";

export type Resolved =
  | { kind: "record"; record: VariantRecord }
  /** A real change in a real gene that nobody has filed in ClinVar. */
  | { kind: "unfiled"; subject: Subject; predictions: Predictions }
  | { kind: "choices"; items: Choice[] }
  | { kind: "none"; message: string };

/** Reports each request to a source while it runs. */
export type Call = <T>(source: "ClinVar" | "Ensembl", what: string, work: () => Promise<T>, url?: string) => Promise<T>;

export async function resolve(query: Query, call: Call, signal?: AbortSignal): Promise<Resolved> {
  switch (query.kind) {
    case "variation":
      return byId(query.id);
    case "rsid":
      return pick(await find(query.id, `variants with ${query.id}`), `ClinVar has nothing filed under ${query.id}.`);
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

  async function find(term: string, what: string): Promise<Summary[]> {
    const ids = await call("ClinVar", what, () => search(term, 40, signal));
    if (ids.length === 0) return [];
    return call("ClinVar", ids.length === 1 ? "1 record found" : `${ids.length} records found`, () =>
      summaries(ids, signal),
    );
  }

  async function pick(found: Summary[], message: string): Promise<Resolved> {
    if (found.length === 0) return { kind: "none", message };
    if (found.length === 1) return byId(found[0]!.id);
    return { kind: "choices", items: found.slice(0, 24).map(toChoice) };
  }

  async function byPosition(at: Extract<Query, { kind: "position" }>): Promise<Resolved> {
    const place = `chromosome ${at.chr}, position ${at.start.toLocaleString("en-US")}`;
    const range = at.stop > at.start ? `${at.start}:${at.stop}` : `${at.start}`;
    const found = await find(`${at.chr}[chr] AND ${range}[chrpos38]`, `variants at ${place}`);
    const small = found.filter((item) => item.span && item.span.stop - item.span.start < 50);
    if (!at.ref || !at.alt) return pick(small, `ClinVar has nothing filed at ${place}.`);
    const same = small.filter((item) => item.spdi && sameChange(item.spdi, { position: at.start, ref: at.ref!, alt: at.alt! }));
    if (same.length > 0) return pick(same, "");
    return unfiled(`${at.chr}:g.${at.start}${at.ref}>${at.alt}`, `${place}, ${at.ref} to ${at.alt}`);
  }

  async function byChange(asked: Extract<Query, { kind: "change" }>): Promise<Resolved> {
    const { change } = asked;
    const known = bundledModel(asked.gene, asked.transcript);
    const gene = asked.gene ?? known?.gene ?? null;
    const shown = `${gene ?? asked.transcript} ${change}`;
    const isProtein = change.startsWith("p.");
    const scope = gene ? `${gene}[gene] AND ` : "";
    const name = gene ? change : `${asked.transcript}:${change}`;
    const found = await find(`${scope}"${name}"`, shown);

    const named = found.filter((item) => {
      if (isProtein) return item.protein === change || (change.endsWith("fs") && item.protein?.startsWith(change));
      return item.coding === change;
    });
    if (named.length > 0) return pick(named, "");
    // ClinVar may title a record by another transcript than the one in the report.
    const single = found.filter((item) => item.gene === gene);
    if (single.length === 1) return byId(single[0]!.id);

    if (isProtein) {
      return {
        kind: "none",
        message: `ClinVar has nothing filed for ${shown}. Try the coding name, which starts with “c.” and is usually printed beside it.`,
      };
    }
    const misfit = known && sameTranscript(asked.transcript, known) ? await misfitIn(known, change) : null;
    if (misfit) return { kind: "none", message: misfit };
    const model = known ?? (gene ? await call("Ensembl", `${gene}, gene model`, () => modelOf(gene, signal)).catch(() => null) : null);
    const transcript = asked.transcript ?? model?.transcript;
    if (!transcript) return { kind: "none", message: `ReRead could not find a gene called ${gene}.` };
    return unfiled(`${transcript}:${change}`, shown);
  }

  async function unfiled(hgvs: string, shown: string): Promise<Resolved> {
    let predictions: Predictions | null;
    try {
      predictions = await call("Ensembl", `the place of ${shown}`, () => predict(hgvs, signal));
    } catch (error) {
      if (error instanceof SourceError && error.reason === "refused") {
        return {
          kind: "none",
          message: `${shown} does not match the reference genome: the letter it starts from is not the one found there. Check the name against the report.`,
        };
      }
      throw error;
    }
    if (!predictions?.span) return { kind: "none", message: `Nothing could be found for ${shown}.` };
    const { span } = predictions;
    const [ref = "", alt = ""] = span.alleles.split("/").map((part) => part.replace("-", ""));
    const model = predictions.gene ? bundledModel(predictions.gene) : null;
    return {
      kind: "unfiled",
      predictions,
      subject: {
        id: null,
        accession: null,
        name: `${predictions.transcript}(${predictions.gene ?? "?"}):${predictions.coding ?? hgvs.split(":")[1]}`,
        gene: predictions.gene,
        geneName: (model as { name?: string } | null)?.name ?? null,
        transcript: predictions.transcript,
        coding: predictions.coding ?? hgvs.split(":")[1] ?? null,
        protein: predictions.protein,
        type: ref.length === 1 && alt.length === 1 ? "single nucleotide variant" : "small change",
        consequence: predictions.consequence,
        rsid: null,
        place: { chr: span.chr, position: span.start, ref, alt },
        span: { chr: span.chr, start: span.start, stop: span.stop },
      },
    };
  }
}

function toChoice(item: Summary): Choice {
  const { id, name, gene, coding, protein, description, band } = item;
  return { id, name, gene, coding, protein, description, band };
}

function sameTranscript(asked: string | null, model: KnownModel): boolean {
  return !asked || asked.split(".")[0] === model.transcript.split(".")[0];
}

/** Why a change cannot be in this gene, or null if it can: the bundled letters tell without asking anyone. */
async function misfitIn(model: KnownModel, change: string): Promise<string | null> {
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
  const found = await bundledLetters({ gene: model.gene, strand: model.strand, first: position, last: position });
  if (!found || found === expected) return null;
  return `${model.gene} has ${found} at c.${first}, not ${expected}. Check the name against the report. Some older reports count the letters from another starting point.`;
}

/** Compares two spellings of a change on the forward strand after removing letters they share at either end. */
function sameChange(
  a: { position: number; ref: string; alt: string },
  b: { position: number; ref: string; alt: string },
): boolean {
  const [x, y] = [a, b].map(({ position, ref, alt }) => {
    let from = 0;
    while (from < ref.length && from < alt.length && ref[from] === alt[from]) from += 1;
    let end = 0;
    while (end < ref.length - from && end < alt.length - from && ref.at(-1 - end) === alt.at(-1 - end)) end += 1;
    return `${position + from}:${ref.slice(from, ref.length - end)}:${alt.slice(from, alt.length - end)}`;
  });
  return x === y;
}
