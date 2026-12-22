/**
 * ClinVar, read at the source: the full record of a variant, any past version
 * of it, and searches by name, place or dbSNP number.
 */

import { XMLParser } from "fast-xml-parser";

import { readName } from "@/genome/name";
import { bandOf, starsOf, type Band } from "@/genome/reading";

import { ask, askJson, SourceError } from "./http";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const TOOL = "tool=reread";

export interface Submission {
  /** SCV number without version: the same filing keeps it for life. */
  id: string;
  version: number;
  lab: string;
  description: string;
  band: Band;
  stars: number;
  /** When the lab last weighed the evidence. */
  evaluated: string | null;
  /** When this filing first appeared in ClinVar. */
  first: string | null;
  /** The lab's own explanation, if it gave one. */
  comment: string | null;
  pmids: string[];
  /** True for the filings the overall reading is based on: all of them, or only the expert panel's. */
  counted: boolean;
}

export interface PastReading {
  description: string;
  /** Last day this description was in place. */
  until: string;
}

export interface VariantRecord {
  id: string;
  accession: string;
  version: number;
  updated: string;
  created: string;
  name: string;
  type: string;
  gene: string | null;
  geneName: string | null;
  strand: 1 | -1 | null;
  transcript: string | null;
  /** "c.5056C>T" on the transcript above. */
  coding: string | null;
  /** "p.His1686Tyr", when it changes a protein. */
  protein: string | null;
  consequence: string | null;
  rsid: string | null;
  place: { chr: string; position: number; ref: string; alt: string } | null;
  /**
   * GRCh38 span, present even for changes too large to spell out. Some of those
   * are only known to be at least, or at most, this long.
   */
  span: { chr: string; start: number; stop: number; bound?: "least" | "most" } | null;
  description: string;
  band: Band;
  reviewStatus: string;
  stars: number;
  evaluated: string | null;
  past: PastReading[];
  submissions: Submission[];
  /** PubMed numbers cited for the reading, by ClinVar or by any lab. */
  pmids: string[];
}

/* -- Reading the XML ------------------------------------------------------- */

const LISTS = new Set([
  "ClinicalAssertion",
  "Citation",
  "ID",
  "Comment",
  "DescriptionHistory",
  "HGVS",
  "Gene",
  "SequenceLocation",
  "XRef",
  "MolecularConsequence",
  "VariationArchive",
]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  textNodeName: "text",
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => LISTS.has(name),
  // Records quote other pages' markup; entities are plain text here, never expanded further.
  processEntities: true,
  stopNodes: ["*.RCVList", "*.TraitMappingList", "*.ObservedInList", "*.OtherNameList"],
});

type Node = Record<string, unknown>;

const node = (value: unknown): Node => (value && typeof value === "object" ? (value as Node) : {});
const list = (value: unknown): Node[] => (Array.isArray(value) ? value.map(node) : value ? [node(value)] : []);
const text = (value: unknown): string | null => {
  if (typeof value === "string") return value.trim() || null;
  if (Array.isArray(value)) return text(value[0]);
  if (value && typeof value === "object") return text((value as Node).text);
  return null;
};
const day = (value: unknown): string | null => text(value)?.slice(0, 10) ?? null;

function pubmedIn(citations: unknown): string[] {
  return list(citations)
    .flatMap((citation) => list(citation.ID))
    .filter((id) => id.Source === "PubMed")
    .map((id) => text(id))
    .filter((id): id is string => Boolean(id && /^\d+$/.test(id)));
}

function commentOf(classification: Node): string | null {
  const parts = Array.isArray(classification.Comment) ? classification.Comment : [];
  const joined = parts
    .map((part) => text(part))
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return joined || null;
}

function submissionFrom(assertion: Node): Submission {
  const accession = node(assertion.ClinVarAccession);
  const classification = node(assertion.Classification);
  const description =
    (text(classification.GermlineClassification) ?? text(classification.NoClassification) ?? "not provided").replace(
      /^evidence_only$/i,
      "evidence only",
    );
  return {
    id: text(accession.Accession) ?? "",
    version: Number(accession.Version ?? 0),
    lab: shortLab(text(accession.SubmitterName) ?? "Unnamed submitter"),
    description,
    band: bandOf(description),
    stars: starsOf(text(classification.ReviewStatus)),
    evaluated: day(classification.DateLastEvaluated),
    first: day(accession.DateCreated) ?? day(assertion.DateCreated),
    comment: commentOf(classification),
    pmids: [...new Set(pubmedIn(classification.Citation))],
    counted: assertion.ContributesToAggregateClassification !== "false",
  };
}

const GENERIC_UNIT =
  /^(the )?(department|division|section|institute|cent(er|re)|laborator(y|ies)|lab|clinical|medical|molecular|human|genetics?|genomics?|diagnostics?|pathology|services?)\b/i;

/**
 * Submitters file under names like "ARUP Laboratories, Molecular Genetics and
 * Genomics, ARUP Laboratories". This keeps the part people know them by.
 */
export function shortLab(full: string): string {
  const parts = full
    .split(/\s*,\s*/)
    .map((part) => part.trim())
    .filter((part) => part && !/^(inc\.?|llc.*|ltd\.?|gmbh|part of .*)$/i.test(part));
  const first = parts[0] ?? full;
  const panel = /^ClinGen (.+?) (?:Variant Curation )?Expert Panel$/i.exec(first);
  if (panel) return `${panel[1]!.replace(/ Variant Curation$/, "")} expert panel`;
  const second = parts.slice(1).find((part) => part.toLowerCase() !== first.toLowerCase());
  return GENERIC_UNIT.test(first) && second ? `${first}, ${second}` : first;
}

export function parseRecord(xml: string): VariantRecord | null {
  return parseRecords(xml)[0] ?? null;
}

/** Reads one or more `VariationArchive` records from an efetch answer. */
function parseRecords(xml: string): VariantRecord[] {
  let tree: Node;
  try {
    tree = node(parser.parse(xml));
  } catch {
    throw new SourceError("ClinVar", "unreadable");
  }
  const root = node(tree["ClinVarResult-Set"] ?? tree.ClinVarVariationRelease ?? tree);
  return list(root.VariationArchive).filter((archive) => archive.VariationID).map(recordFrom);
}

function spanOf(location: Node): VariantRecord["span"] {
  const chr = String(location.Chr);
  const between = (start: unknown, stop: unknown) => ({ chr, start: Number(start), stop: Number(stop) });
  if (location.start) return between(location.start, location.stop ?? location.start);
  if (location.innerStart && location.innerStop) return { ...between(location.innerStart, location.innerStop), bound: "least" };
  if (location.outerStart && location.outerStop) return { ...between(location.outerStart, location.outerStop), bound: "most" };
  return null;
}

function recordFrom(archive: Node): VariantRecord {
  const record = node(archive.ClassifiedRecord ?? archive.IncludedRecord ?? archive.InterpretedRecord);
  const allele = node(record.SimpleAllele ?? node(record.Haplotype).SimpleAllele);
  const germline = node(node(record.Classifications).GermlineClassification);
  const description = text(germline.Description) ?? "";
  const reviewStatus = text(germline.ReviewStatus) ?? "";
  const submissions = list(node(record.ClinicalAssertionList).ClinicalAssertion)
    .filter((assertion) => {
      const classification = node(assertion.Classification);
      return Boolean(classification.GermlineClassification ?? classification.NoClassification);
    })
    .map(submissionFrom);

  const name = text(archive.VariationName) ?? text(allele.Name) ?? "";
  const names = readName(name);
  const expressions = list(node(allele.HGVSlist).HGVS);
  const onMane = expressions.filter((hgvs) => node(hgvs.NucleotideExpression).MANESelect === "true");
  // A deletion can be written in several ways. The one in the record's title is the one people know.
  const chosen =
    onMane.find((hgvs) => node(hgvs.NucleotideExpression).change === names.coding) ??
    onMane[0] ??
    expressions.find((hgvs) => node(hgvs.NucleotideExpression).sequenceAccessionVersion === names.transcript) ??
    expressions.find((hgvs) => /^NM_/.test(String(node(hgvs.NucleotideExpression).sequenceAccessionVersion)));
  const nucleotide = node(chosen?.NucleotideExpression);
  const titled = names.transcript !== null && names.transcript === text(nucleotide.sequenceAccessionVersion);

  const genes = list(node(allele.GeneList).Gene);
  const locations = list(node(allele.Location).SequenceLocation);
  const here = locations.find((location) => location.Assembly === "GRCh38");
  // A large change can cover many genes. It belongs to one only if no other named gene is in it.
  const others = genes.filter((candidate) => !/^LOC\d/.test(String(candidate.Symbol)));
  const only = here?.positionVCF || others.length === 1 ? (others[0] ?? genes[0]) : undefined;
  const gene = genes.find((candidate) => candidate.Symbol === names.gene) ?? only ?? {};
  const strand = list(node(gene.Location).SequenceLocation).find((location) => location.Strand)?.Strand;

  const past = list(germline.DescriptionHistory)
    .map((entry) => ({ description: text(entry.Description) ?? "", until: day(entry.Dated) ?? "" }))
    .filter((entry) => entry.description && entry.until)
    .sort((a, b) => a.until.localeCompare(b.until));

  return {
    id: String(archive.VariationID),
    accession: String(archive.Accession ?? ""),
    version: Number(archive.Version ?? 0),
    updated: day(archive.DateLastUpdated) ?? "",
    created: day(archive.DateCreated) ?? "",
    name,
    type: text(archive.VariationType) ?? text(allele.VariantType) ?? "",
    gene: text(gene.Symbol) ?? names.gene,
    geneName: text(gene.FullName),
    strand: strand === "-" ? -1 : strand === "+" ? 1 : null,
    transcript: text(nucleotide.sequenceAccessionVersion) ?? names.transcript,
    coding: (titled ? names.coding : null) ?? text(nucleotide.change) ?? names.coding,
    protein: text(node(chosen?.ProteinExpression).change) ?? names.protein,
    consequence: text(list(chosen?.MolecularConsequence)[0]?.Type),
    rsid: (() => {
      const entry = list(node(allele.XRefList).XRef).find((xref) => xref.DB === "dbSNP" && xref.ID);
      return entry ? `rs${String(entry.ID).replace(/^rs/, "")}` : null;
    })(),
    place:
      here?.positionVCF && here.referenceAlleleVCF && here.alternateAlleleVCF
        ? {
            chr: String(here.Chr),
            position: Number(here.positionVCF),
            ref: String(here.referenceAlleleVCF),
            alt: String(here.alternateAlleleVCF),
          }
        : null,
    span: here ? spanOf(here) : null,
    description,
    band: bandOf(description),
    reviewStatus,
    stars: starsOf(reviewStatus),
    evaluated: day(germline.DateLastEvaluated),
    past,
    submissions,
    pmids: [...new Set([...pubmedIn(germline.Citation), ...submissions.flatMap((submission) => submission.pmids)])],
  };
}

/* -- Requests -------------------------------------------------------------- */

/** The record as it stands today. */
export async function currentRecord(id: string, signal?: AbortSignal): Promise<VariantRecord | null> {
  const xml = await ask({
    source: "ClinVar",
    url: `${EUTILS}/efetch.fcgi?db=clinvar&rettype=vcv&is_variationid&id=${id}&${TOOL}`,
    timeout: 15_000,
    signal,
  });
  return parseRecord(xml);
}

/** Many current records in one request. */
export async function currentRecords(ids: readonly string[], signal?: AbortSignal): Promise<VariantRecord[]> {
  const xml = await ask({
    source: "ClinVar",
    url: `${EUTILS}/efetch.fcgi?db=clinvar&rettype=vcv&is_variationid&id=${ids.join(",")}&${TOOL}`,
    timeout: 45_000,
    signal,
  });
  return parseRecords(xml);
}

/**
 * The record exactly as an earlier version had it. Old versions never change,
 * so they are kept for a day. ClinVar often cannot serve the first few versions
 * of a busy record, so those get less time to answer.
 */
export async function pastVersion(
  accession: string,
  version: number,
  signal?: AbortSignal,
): Promise<VariantRecord | null> {
  const xml = await ask({
    source: "ClinVar",
    url: `${EUTILS}/efetch.fcgi?db=clinvar&rettype=vcv&id=${accession}.${version}&${TOOL}`,
    timeout: version <= 3 ? 6_000 : 11_000,
    retries: 1,
    keep: 86_400,
    signal,
  });
  const record = parseRecord(xml);
  return record && record.version === version ? record : null;
}

export async function search(term: string, limit = 40, signal?: AbortSignal): Promise<string[]> {
  const answer = await askJson<{ esearchresult?: { idlist?: string[] } }>({
    source: "ClinVar",
    url: `${EUTILS}/esearch.fcgi?db=clinvar&retmode=json&retmax=${limit}&term=${encodeURIComponent(term)}&${TOOL}`,
    signal,
  });
  return answer.esearchresult?.idlist ?? [];
}

export interface Summary {
  id: string;
  name: string;
  gene: string | null;
  coding: string | null;
  protein: string | null;
  type: string;
  description: string;
  band: Band;
  stars: number;
  span: { chr: string; start: number; stop: number } | null;
  /** The change on the forward strand, 1-based, when ClinVar spells it out. */
  spdi: { position: number; ref: string; alt: string } | null;
}

interface RawSummary {
  uid: string;
  title?: string;
  obj_type?: string;
  gene_sort?: string;
  germline_classification?: { description?: string; review_status?: string };
  variation_set?: {
    cdna_change?: string;
    canonical_spdi?: string;
    variation_loc?: { assembly_name?: string; chr?: string; start?: string; stop?: string }[];
  }[];
}

/** Short descriptions of many variants at once. */
export async function summaries(ids: readonly string[], signal?: AbortSignal): Promise<Summary[]> {
  if (ids.length === 0) return [];
  const answer = await askJson<{ result?: Record<string, RawSummary> & { uids?: string[] } }>({
    source: "ClinVar",
    url: `${EUTILS}/esummary.fcgi?db=clinvar&retmode=json&id=${ids.join(",")}&${TOOL}`,
    timeout: 15_000,
    signal,
  });
  const result = answer.result;
  if (!result) throw new SourceError("ClinVar", "unreadable");
  return (result.uids ?? []).map((uid) => {
    const raw = result[uid]!;
    const names = readName(raw.title ?? "");
    const place = raw.variation_set?.[0]?.variation_loc?.find((loc) => loc.assembly_name === "GRCh38");
    const description = raw.germline_classification?.description ?? "";
    const spdi = /^[^:]+:(\d+):([ACGT]*):([ACGT]*)$/.exec(raw.variation_set?.[0]?.canonical_spdi ?? "");
    return {
      id: raw.uid,
      name: raw.title ?? "",
      gene: names.gene ?? raw.gene_sort ?? null,
      coding: names.coding ?? raw.variation_set?.[0]?.cdna_change ?? null,
      protein: names.protein,
      type: raw.obj_type ?? "",
      description,
      band: bandOf(description),
      stars: starsOf(raw.germline_classification?.review_status),
      span: place?.chr && place.start
        ? { chr: place.chr, start: Number(place.start), stop: Number(place.stop || place.start) }
        : null,
      spdi: spdi ? { position: Number(spdi[1]) + 1, ref: spdi[2]!, alt: spdi[3]! } : null,
    };
  });
}
