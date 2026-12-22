/**
 * Works out what someone typed. Reports, papers and lab portals write the same
 * variant in many ways; this turns them into one.
 */

import { aminoAcid, readPastedDna, type PastedDna } from "./dna";
import { capital, chromosome, number } from "./say";

export type Query =
  | { kind: "empty" }
  | { kind: "variation"; id: string }
  | { kind: "rsid"; id: string }
  | { kind: "change"; gene: string | null; transcript: string | null; change: string }
  | { kind: "position"; chr: string; start: number; stop: number; ref: string | null; alt: string | null }
  | { kind: "gene"; symbol: string }
  | { kind: "dna"; dna: PastedDna }
  | { kind: "unclear"; text: string };

/** Fewest letters that can be placed in the genome with any confidence. */
export const SHORTEST_DNA = 20;

/** Names that predate today's nomenclature but still turn up in reports and conversation. */
const OLD_NAMES: readonly (readonly [RegExp, string, string])[] = [
  [/^(?:brca1[\s:]*)?185\s*del\s*ag$/i, "BRCA1", "c.68_69del"],
  [/^(?:brca1[\s:]*)?5382\s*ins\s*c$/i, "BRCA1", "c.5266dup"],
  [/^(?:brca2[\s:]*)?6174\s*del\s*t$/i, "BRCA2", "c.5946del"],
  [/^(?:cftr[\s:]*)?(?:p\.)?(?:(?:delta|δ|∆|Δ)\s*-?\s*f508|(?:phe|f)508\s*del)$/i, "CFTR", "c.1521_1523del"],
  [/^(?:f5\s*)?factor\s*v\s*leiden$/i, "F5", "c.1601G>A"],
  [/^(?:hbb\s*)?(?:sickle[\s-]*cell.*|hbs|hemoglobin s|haemoglobin s)$/i, "HBB", "c.20A>T"],
  [/^(?:hfe\s*)?c282y$/i, "HFE", "c.845G>A"],
  [/^(?:hfe\s*)?h63d$/i, "HFE", "c.187C>G"],
];

const TRANSCRIPT = /\b(N[MR]_\d+(?:\.\d+)?)\b/i;
const GENE_SYMBOL = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/;
const CHROMOSOME = "(?:chr)?(1\\d|2[0-2]|[1-9]|x|y|m|mt)";

/**
 * Tidies a coding or protein change into the current HGVS spelling: no spaces,
 * `c.` or `p.` in front, no letters after `del` or `dup`, three-letter residues.
 */
export function normaliseChange(raw: string): string | null {
  let text = raw
    .replace(/\s+/g, "")
    .replace(/[→⟶➔]|->|&gt;/g, ">")
    .replace(/[–—−]/g, "-")
    .replace(/^\(|\)$/g, "");
  if (/^p\./i.test(text) || /^[a-z]{3}\d/i.test(text) || /^[a-z]\d+(?:[a-z*]|[a-z]?fs.*)$/i.test(text)) {
    return normaliseProtein(text);
  }
  text = text.replace(/^c\.?/i, "");
  const substitution = /^([*-]?\d+(?:[+-]\d+)?)([acgtu])>([acgtu])$/i.exec(text);
  if (substitution) {
    return `c.${substitution[1]}${letter(substitution[2]!)}>${letter(substitution[3]!)}`;
  }
  const range = "([*-]?\\d+(?:[+-]\\d+)?(?:_[*-]?\\d+(?:[+-]\\d+)?)?)";
  const removal = new RegExp(`^${range}(del|dup|inv)[acgtu\\d]*$`, "i").exec(text);
  if (removal) return `c.${removal[1]}${removal[2]!.toLowerCase()}`;
  const swap = new RegExp(`^${range}del[acgtu]*ins([acgtu]+)$`, "i").exec(text);
  if (swap) return `c.${swap[1]}delins${letter(swap[2]!)}`;
  const insertion = new RegExp(`^${range}ins([acgtu]+)$`, "i").exec(text);
  if (insertion) return `c.${insertion[1]}ins${letter(insertion[2]!)}`;
  return null;
}

function letter(text: string): string {
  return text.toUpperCase().replace(/U/g, "T");
}

function normaliseProtein(raw: string): string | null {
  const text = raw.replace(/^p\.?/i, "").replace(/[()]/g, "");
  const change = /^([a-z]{3}|[a-z])(\d+)(.+)$/i.exec(text);
  if (!change) return null;
  const from = aminoAcid(change[1]!);
  if (!from) return null;
  const to = change[3]!;
  if (/^(?:[a-z]{3}|[a-z])?fs/i.test(to)) return `p.${from.code}${change[2]}fs`;
  if (/^(del|dup)$/i.test(to)) return `p.${from.code}${change[2]}${to.toLowerCase()}`;
  if (to === "=") return `p.${from.code}${change[2]}=`;
  if (/^(\*|x|ter)$/i.test(to)) return `p.${from.code}${change[2]}Ter`;
  const after = aminoAcid(to);
  return after ? `p.${from.code}${change[2]}${after.code}` : null;
}

export function parseQuery(input: string): Query {
  const text = input.trim();
  if (!text) return { kind: "empty" };

  for (const [pattern, gene, change] of OLD_NAMES) {
    if (pattern.test(text)) return { kind: "change", gene, transcript: null, change };
  }

  const variation = /^(?:vcv\s*0*|variation\s*(?:id)?[\s:#]*)?(\d{2,9})(?:\.\d+)?$/i.exec(text);
  if (variation) return { kind: "variation", id: variation[1]!.replace(/^0+/, "") };
  const link = /clinvar\/variation\/(\d+)/i.exec(text);
  if (link) return { kind: "variation", id: link[1]! };

  const rsid = /^rs\s*(\d{2,12})$/i.exec(text);
  if (rsid) return { kind: "rsid", id: `rs${rsid[1]}` };

  const position = parsePosition(text);
  if (position) return position;

  const change = parseChange(text);
  if (change) return change;

  const dna = readPastedDna(text);
  if (dna && (dna.letters.length >= SHORTEST_DNA || text.startsWith(">"))) return { kind: "dna", dna };

  const symbol = text.replace(/\s*gene$/i, "").toUpperCase();
  if (symbol.length <= 12 && GENE_SYMBOL.test(symbol) && !/\s/.test(symbol)) {
    // Eight or more letters of pure ACGT are far likelier to be a scrap of DNA than a gene.
    if (dna && symbol.length >= 8) return { kind: "dna", dna };
    return { kind: "gene", symbol };
  }
  return { kind: "unclear", text };
}

function parsePosition(text: string): Query | null {
  const genomic = new RegExp(`^${CHROMOSOME}:g\\.(\\d+)(?:_(\\d+))?(?:([acgt]+)>([acgt]+))?$`, "i");
  const accession = /^NC_0*(\d+)\.\d+:g\.(\d+)(?:_(\d+))?(?:([acgt]+)>([acgt]+))?$/i;
  const dashed = new RegExp(`^${CHROMOSOME}[-:\\s]([\\d,]+)[-:\\s]+([acgt]+)[-:\\s>/]+([acgt]+)$`, "i");
  const plain = new RegExp(`^${CHROMOSOME}:([\\d,]+)(?:-([\\d,]+))?$`, "i");
  // "MT-TL1 m.3243A>G": the position is enough, whatever stands before it.
  const mitochondrial = /^(?:[a-z0-9_.()-]+[\s:]+)?m\.(\d+)([acgt])>([acgt])$/i;
  const digits = (value: string) => Number(value.replace(/,/g, ""));

  const named = accession.exec(text);
  if (named) {
    const index = Number(named[1]);
    const chr = index === 23 ? "X" : index === 24 ? "Y" : String(index);
    return at(chr, digits(named[2]!), named[3], named[4], named[5]);
  }
  const g = genomic.exec(text);
  if (g) return at(g[1]!, digits(g[2]!), g[3], g[4], g[5]);
  const m = mitochondrial.exec(text);
  if (m) return at("MT", Number(m[1]), undefined, m[2], m[3]);
  const d = dashed.exec(text);
  if (d) return at(d[1]!, digits(d[2]!), undefined, d[3], d[4]);
  const p = plain.exec(text);
  if (p) return at(p[1]!, digits(p[2]!), p[3], undefined, undefined);
  return null;

  function at(chr: string, start: number, stop?: string, ref?: string, alt?: string): Query {
    return {
      kind: "position",
      chr: chr.toUpperCase().replace(/^M$/, "MT"),
      start,
      stop: stop ? digits(stop) : start + Math.max(0, (ref?.length ?? 1) - 1),
      ref: ref?.toUpperCase() ?? null,
      alt: alt?.toUpperCase() ?? null,
    };
  }
}

function parseChange(text: string): Query | null {
  const transcript = TRANSCRIPT.exec(text)?.[1]?.toUpperCase() ?? null;
  let rest = text.replace(TRANSCRIPT, " ");

  // "NM_007294.4(BRCA1):c.…" carries the gene in brackets.
  let gene = /\(([A-Za-z][A-Za-z0-9-]{1,11})\)\s*:/.exec(rest)?.[1] ?? null;
  if (gene) rest = rest.replace(`(${gene})`, " ");
  rest = rest.replace(/^[\s:,]+/, "");

  // Keep the coding change; a protein change in brackets after it only repeats it.
  const coding = /c\.\s*[*-]?\s*\d[^()\s,;]*(?:\s*[ACGTacgt]?\s*(?:>|→|->|&gt;)\s*[ACGTacgt])?/.exec(rest)?.[0];
  const words = rest.replace(/[:,;]/g, " ").split(/\s+/).filter(Boolean);
  if (!gene) {
    gene = words.find((word) => GENE_SYMBOL.test(word.toUpperCase()) && !normaliseChange(word)) ?? null;
  }
  const remainder = words.filter((word) => word !== gene);
  const candidates = [coding, remainder.join(""), ...remainder].filter((part): part is string => Boolean(part));
  for (const candidate of candidates) {
    const change = normaliseChange(candidate);
    if (change && (gene || transcript)) {
      return { kind: "change", gene: gene?.toUpperCase() ?? null, transcript, change };
    }
  }
  return null;
}

/** What the lookup field tells someone it understood, in a few words. */
export function describeQuery(query: Query): string | null {
  switch (query.kind) {
    case "empty":
      return null;
    case "variation":
      return `ClinVar variation ${query.id}`;
    case "rsid":
      return `dbSNP ${query.id}`;
    case "change":
      return [query.gene ?? query.transcript, query.change].filter(Boolean).join(" ");
    case "position":
      return `${capital(chromosome(query.chr))}, position ${number(query.start)}`;
    case "gene":
      return `${query.symbol}, a gene`;
    case "dna":
      return query.dna.letters.length < SHORTEST_DNA
        ? `DNA, ${query.dna.letters.length} letters: paste at least ${SHORTEST_DNA}`
        : `DNA, ${query.dna.letters.length.toLocaleString("en-US")} letters`;
    case "unclear":
      return null;
  }
}
