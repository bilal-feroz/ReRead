/**
 * Checks that ReRead finds the right place in the genome for a change it only
 * knows by name. That is how it tells a change nobody has filed from one that
 * ClinVar has under another name.
 *
 *   npm run data:places
 *
 * For every bundled gene it takes up to 60 swapped letters and 60 other small
 * changes from ClinVar, works out each place from the name and the letters of
 * the gene alone, and compares it with the place ClinVar has on file. Where the
 * two differ, Ensembl is asked where it would put the same name.
 */

import { writeFileSync } from "node:fs";

import genes from "../src/data/genes.json";
import { reverseComplement } from "../src/genome/dna";
import { placeAt, placeOf, sameChange, type Change, type Letters, type Place } from "../src/genome/place";
import { normaliseChange } from "../src/genome/query";
import { search, summaries } from "../src/sources/clinvar";
import { bundledLetters, bundledModel } from "../src/sources/reference";

const EACH = 60;
const AT_ONCE = 4;

/** Some names lie so deep in an intron that the bundle has no letters for them. */
class Beyond extends Error {}

const KINDS = {
  swaps: `"single nucleotide variant"[VRTP]`,
  others: `1:50[VLEN] NOT "single nucleotide variant"[VRTP]`,
} as const;
type Kind = keyof typeof KINDS;

const tally = { swaps: { right: 0, of: 0 }, others: { right: 0, of: 0 } };
const beyond: string[] = [];
const differ: { name: string; asked: string; chr: string; clinvar: Change; place: Place | null }[] = [];

const lettersOn = (chr: string): Letters => async (low, high) => {
  const read = await bundledLetters({ chr, strand: 1 }, low, high);
  if (read === null) throw new Beyond();
  return read;
};

async function check(gene: string, kind: Kind): Promise<void> {
  const model = bundledModel(gene)!;
  const letters = lettersOn(model.chr);
  const ids = await search(`${gene}[gene] AND ${KINDS[kind]}`, EACH);
  for (const item of await summaries(ids)) {
    const change = item.coding && normaliseChange(item.coding);
    // Another version of the transcript may count its letters from elsewhere.
    if (!change || !item.single || !item.spdi || item.transcript !== model.transcript) continue;
    try {
      const place = await placeOf(model, change, letters);
      tally[kind].of += 1;
      if (place && sameChange(item.spdi, place)) tally[kind].right += 1;
      else differ.push({ name: item.name, asked: `${model.transcript.split(".")[0]}:${change}`, chr: model.chr, clinvar: item.spdi, place });
    } catch (error) {
      if (!(error instanceof Beyond)) throw error;
      beyond.push(item.name);
    }
  }
}

const jobs = genes.flatMap(({ gene }) => (Object.keys(KINDS) as Kind[]).map((kind) => () => check(gene, kind)));
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }),
);

interface Answer {
  input: string;
  start: number;
  strand: 1 | -1;
  allele_string: string;
}

/** Whose place Ensembl gives a name that ClinVar and ReRead put in different ones. */
async function referee(): Promise<{ name: string; ensembl: "ReRead" | "ClinVar" | "neither" | "no answer" }[]> {
  const response = await fetch("https://rest.ensembl.org/vep/human/hgvs?refseq=1", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "reread/1.0" },
    body: JSON.stringify({ hgvs_notations: differ.map(({ asked }) => asked) }),
    signal: AbortSignal.timeout(110_000),
  }).catch(() => null);
  const answers = response?.ok ? ((await response.json()) as Answer[]) : [];
  return Promise.all(
    differ.map(async ({ name, asked, chr, clinvar, place }) => {
      const answer = answers.find(({ input }) => input === asked);
      if (!answer) return { name, ensembl: "no answer" as const };
      const [ref, alt] = answer.allele_string
        .split("/")
        .map((text) => (text === "-" ? "" : answer.strand === 1 ? text : reverseComplement(text))) as [string, string];
      const theirs = await placeAt(chr, { position: answer.start, ref, alt }, lettersOn(chr));
      const agrees = (other: Change | null) => Boolean(theirs && other && sameChange(other, theirs));
      return { name, ensembl: agrees(place) ? ("ReRead" as const) : agrees(clinvar) ? ("ClinVar" as const) : ("neither" as const) };
    }),
  );
}

differ.sort((a, b) => (a.name < b.name ? -1 : 1));
const result = {
  run: new Date().toISOString().slice(0, 10),
  genes: genes.length,
  ...tally,
  beyond: beyond.length,
  differ: await referee(),
};
writeFileSync("src/data/places.json", `${JSON.stringify(result, null, 1)}\n`);
console.log(JSON.stringify(result, null, 1));
